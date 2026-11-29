// Entrega y devolución de arriendos: reglas puras (sin base de datos) para que las usen el servidor, la
// pantalla y las pruebas. Ver supabase/fin/0023_arriendo_entrega_devolucion.sql.
//
// Solo cuentan los registros VALIDADOS: uno en borrador todavía no movió inventario ni cierra nada.

export type TipoRegistro = "entrega" | "devolucion";
export type ResultadoDevolucion = "ok" | "danado" | "no_devuelto";

export const ETIQUETA_RESULTADO: Record<ResultadoDevolucion, string> = {
  ok: "Buen estado",
  danado: "Dañado",
  no_devuelto: "No devuelto",
};

export interface LineaRegistro {
  productoId: string;
  cantidad: number;
  /** Solo en devoluciones. */
  resultado: ResultadoDevolucion | null;
}

export interface RegistroParaCuenta {
  tipo: TipoRegistro;
  estado: "borrador" | "validado";
  lineas: LineaRegistro[];
}

export interface CuentaDeProducto {
  entregado: number;
  /** Lo que ya volvió o se dio por no devuelto (todo lo resuelto). */
  resuelto: number;
  devueltoBueno: number;
  devueltoDanado: number;
  noDevuelto: number;
  /** Lo que sigue en manos del cliente. */
  pendiente: number;
}

const redondear = (n: number) => Math.round(n * 10_000) / 10_000;

/** Por producto: cuánto salió, cuánto se resolvió y cuánto sigue pendiente. Solo registros validados. */
export function cuentaPorProducto(registros: RegistroParaCuenta[]): Map<string, CuentaDeProducto> {
  const m = new Map<string, CuentaDeProducto>();
  const de = (id: string) => {
    let c = m.get(id);
    if (!c) m.set(id, (c = { entregado: 0, resuelto: 0, devueltoBueno: 0, devueltoDanado: 0, noDevuelto: 0, pendiente: 0 }));
    return c;
  };
  for (const r of registros) {
    if (r.estado !== "validado") continue;
    for (const l of r.lineas) {
      const c = de(l.productoId);
      if (r.tipo === "entrega") c.entregado += l.cantidad;
      else if (l.resultado === "ok") c.devueltoBueno += l.cantidad;
      else if (l.resultado === "danado") c.devueltoDanado += l.cantidad;
      else if (l.resultado === "no_devuelto") c.noDevuelto += l.cantidad;
    }
  }
  for (const c of m.values()) {
    c.entregado = redondear(c.entregado);
    c.resuelto = redondear(c.devueltoBueno + c.devueltoDanado + c.noDevuelto);
    c.pendiente = redondear(Math.max(0, c.entregado - c.resuelto));
  }
  return m;
}

/** El arriendo está cerrado cuando salió algo y no queda nada pendiente. */
export function arriendoCerrado(cuenta: Map<string, CuentaDeProducto>): boolean {
  const filas = [...cuenta.values()];
  return filas.some((c) => c.entregado > 0) && filas.every((c) => c.pendiente <= 0);
}

export interface EntradaDevolucion {
  productoId: string;
  ok: number;
  danado: number;
  noDevuelto: number;
}

/**
 * Valida lo que se anotó en el formulario de devolución contra lo pendiente y lo convierte en líneas:
 * una por producto y resultado, solo las de cantidad mayor a cero. Nada puede pasar de lo pendiente.
 */
export function lineasDeDevolucion(
  entrada: EntradaDevolucion[],
  cuenta: Map<string, CuentaDeProducto>,
): { ok: true; lineas: LineaRegistro[] } | { ok: false; error: string } {
  const lineas: LineaRegistro[] = [];
  for (const e of entrada) {
    for (const n of [e.ok, e.danado, e.noDevuelto]) {
      if (!Number.isFinite(n) || n < 0) return { ok: false, error: "Las cantidades tienen que ser números de 0 para arriba." };
    }
    const total = redondear(e.ok + e.danado + e.noDevuelto);
    if (total === 0) continue;
    const pendiente = cuenta.get(e.productoId)?.pendiente ?? 0;
    if (total > pendiente) return { ok: false, error: `Se anotaron ${total} y solo quedan ${pendiente} pendientes de devolver.` };
    if (e.ok > 0) lineas.push({ productoId: e.productoId, cantidad: e.ok, resultado: "ok" });
    if (e.danado > 0) lineas.push({ productoId: e.productoId, cantidad: e.danado, resultado: "danado" });
    if (e.noDevuelto > 0) lineas.push({ productoId: e.productoId, cantidad: e.noDevuelto, resultado: "no_devuelto" });
  }
  if (lineas.length === 0) return { ok: false, error: "Anota al menos un equipo que vuelve (o que no se devuelve)." };
  return { ok: true, lineas };
}

/** Qué le hace una devolución validada al inventario. */
export function efectosDeDevolucion(lineas: LineaRegistro[]): { reingresan: { productoId: string; cantidad: number }[]; noOperativos: string[] } {
  const reingreso = new Map<string, number>();
  const noOperativos = new Set<string>();
  for (const l of lineas) {
    // Bueno y dañado vuelven a la bodega; el no devuelto no está físicamente.
    if (l.resultado === "ok" || l.resultado === "danado") reingreso.set(l.productoId, redondear((reingreso.get(l.productoId) ?? 0) + l.cantidad));
    // Dañado o no devuelto: el producto queda «no operativo».
    if (l.resultado === "danado" || l.resultado === "no_devuelto") noOperativos.add(l.productoId);
  }
  return { reingresan: [...reingreso].map(([productoId, cantidad]) => ({ productoId, cantidad })), noOperativos: [...noOperativos] };
}

/** Valida las cantidades de una entrega: no puede pasar de lo cotizado menos lo ya entregado. */
export function lineasDeEntrega(
  entrada: { productoId: string; cantidad: number }[],
  tope: Map<string, number>,
): { ok: true; lineas: LineaRegistro[] } | { ok: false; error: string } {
  const lineas: LineaRegistro[] = [];
  for (const e of entrada) {
    if (!Number.isFinite(e.cantidad) || e.cantidad < 0) return { ok: false, error: "Las cantidades tienen que ser números de 0 para arriba." };
    if (e.cantidad === 0) continue;
    const max = tope.get(e.productoId);
    if (max === undefined) return { ok: false, error: "Ese producto no está en la cotización del arriendo." };
    if (e.cantidad > max) return { ok: false, error: `Se quieren entregar ${e.cantidad} y la cotización deja ${max} por entregar.` };
    lineas.push({ productoId: e.productoId, cantidad: e.cantidad, resultado: null });
  }
  if (lineas.length === 0) return { ok: false, error: "Anota al menos un equipo que sale." };
  return { ok: true, lineas };
}
