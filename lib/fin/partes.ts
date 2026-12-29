// Un cargo del banco dividido en partes (los pagos de una nómina), cada una con su categoría y proyecto.
//
// Puro: sin base ni red, para probarlo con `npm run probar-fin`. La regla: si un movimiento tiene partes, los totales usan
// las partes y NO la categoría del movimiento; lo que las partes no cubren sigue sin clasificar.

export interface ParteMovimiento {
  /** La línea de la nómina a la que corresponde. */
  idLinea: string;
  /** Positivo. */
  monto: number;
  categoriaId: string;
  subcategoriaId: string | null;
  proyectoId: string | null;
  categoriaNombre: string;
  subcategoriaNombre: string | null;
  proyectoNombre: string | null;
  /** El pago ligado a esta línea, si se le ligó una factura y ese pago sigue vigente. */
  pago: { id: string; numero: string } | null;
}

/** Lo del cargo que ninguna parte cubre. */
export const restoDe = (monto: number, partes: { monto: number }[]): number =>
  Math.max(0, Math.round(Math.abs(monto)) - partes.reduce((s, p) => s + Math.round(p.monto), 0));

interface Divisible {
  id: string;
  monto: number;
  categoriaId: string | null;
  subcategoriaId?: string | null;
  proyectoId: string | null;
  categoriaNombre?: string | null;
  subcategoriaNombre?: string | null;
  proyectoNombre?: string | null;
  partes?: ParteMovimiento[] | null;
}

/**
 * Los movimientos como hay que sumarlos: uno dividido se reemplaza por uno por parte (con su categoría y proyecto) más, si
 * queda algo, uno sin clasificar por el resto. Los demás pasan igual. La suma de montos no cambia.
 */
export function porPartes<T extends Divisible>(movimientos: T[]): T[] {
  return movimientos.flatMap((m) => {
    if (!m.partes?.length) return [m];
    const signo = m.monto < 0 ? -1 : 1;
    const salida: T[] = m.partes.map((p) => ({
      ...m, id: `${m.id}#${p.idLinea}`, monto: signo * p.monto, categoriaId: p.categoriaId, subcategoriaId: p.subcategoriaId, proyectoId: p.proyectoId,
      categoriaNombre: p.categoriaNombre, subcategoriaNombre: p.subcategoriaNombre, proyectoNombre: p.proyectoNombre, partes: null,
    }));
    const resto = restoDe(m.monto, m.partes);
    if (resto > 0) {
      salida.push({ ...m, id: `${m.id}#resto`, monto: signo * resto, categoriaId: null, subcategoriaId: null, proyectoId: null, categoriaNombre: null, subcategoriaNombre: null, proyectoNombre: null, partes: null });
    }
    return salida;
  });
}

/**
 * Para Remuneraciones: de un cargo dividido, lo que puede ser sueldo (las partes de sueldos y finiquitos y lo aún sin
 * clasificar). Lo marcado como otra cosa (un proveedor, un reembolso) se descuenta.
 */
export function sinOtrosGastos(monto: number, partes: ParteMovimiento[]): number {
  const otros = partes.filter((p) => !/remuneraci|sueldo|finiquito/i.test(p.subcategoriaNombre ?? p.categoriaNombre)).reduce((s, p) => s + p.monto, 0);
  return monto < 0 ? -Math.max(0, Math.round(Math.abs(monto)) - otros) : monto;
}

/** Lo que pide la pantalla para una línea. */
export interface PedidoParte {
  idLinea: string;
  categoriaId: string;
  subcategoriaId: string | null;
  proyectoId: string | null;
}

export interface EntradaDivision {
  montoCargo: number;
  /** Las líneas pagadas de la nómina: de acá sale el monto de cada parte, nunca de la pantalla. */
  lineas: { idLinea: string; monto: number }[];
  pedidos: PedidoParte[];
  categorias: { id: string; nombre: string; sentido: "ingreso" | "egreso" | "ambos"; requiereProyecto: boolean; activa: boolean }[];
  subcategorias: { id: string; categoriaId: string; activa: boolean }[];
  proyectos: Set<string>;
  /** Líneas que ya tienen un pago ligado: no pueden quedar sin clasificar. */
  ligadas: Set<string>;
}

export type Division = { ok: true; partes: (PedidoParte & { monto: number })[] } | { ok: false; error: string };

/** Revisa lo pedido contra la nómina y la lista vigente, y le pone a cada parte el monto de su línea. */
export function validarDivision(e: EntradaDivision): Division {
  const no = (error: string): Division => ({ ok: false, error });
  const linea = new Map(e.lineas.map((l) => [l.idLinea, Math.round(l.monto)]));
  const vistas = new Set<string>();
  const partes: (PedidoParte & { monto: number })[] = [];
  for (const p of e.pedidos) {
    const monto = linea.get(p.idLinea);
    if (monto === undefined) return no("Una de las líneas ya no está en la nómina: vuelve a abrir la ventana.");
    if (vistas.has(p.idLinea)) return no("Una línea está repetida.");
    vistas.add(p.idLinea);
    const c = e.categorias.find((x) => x.id === p.categoriaId);
    if (!c || !c.activa) return no("Una de las categorías ya no se usa: elige una de la lista vigente.");
    if (c.sentido === "ingreso") return no(`«${c.nombre}» es un ingreso y este movimiento es un cargo.`);
    const subs = e.subcategorias.filter((s) => s.categoriaId === c.id && s.activa);
    if (p.subcategoriaId && !e.subcategorias.some((s) => s.id === p.subcategoriaId && s.categoriaId === c.id)) return no("Una subcategoría no es de la categoría elegida.");
    if (!p.subcategoriaId && subs.length > 0) return no(`Elige la subcategoría de «${c.nombre}».`);
    if (p.proyectoId && !e.proyectos.has(p.proyectoId)) return no("Uno de los proyectos no existe.");
    if (c.requiereProyecto && !p.proyectoId) return no(`«${c.nombre}» pide el proyecto.`);
    if (monto <= 0) return no("Una línea no tiene monto.");
    partes.push({ idLinea: p.idLinea, categoriaId: c.id, subcategoriaId: p.subcategoriaId, proyectoId: p.proyectoId, monto });
  }
  for (const id of e.ligadas) if (!vistas.has(id)) return no("Una línea con factura ligada no puede quedar sin clasificar.");
  const total = partes.reduce((s, p) => s + p.monto, 0);
  if (total > Math.round(Math.abs(e.montoCargo))) return no("Las líneas elegidas suman más que el cargo del banco.");
  return { ok: true, partes };
}
