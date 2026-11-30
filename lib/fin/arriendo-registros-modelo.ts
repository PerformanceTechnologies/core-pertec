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

/** Un arriendo «sin entrega registrada»: nada validado ni pendiente de validar. El seguimiento no sabe que hay equipos afuera. */
export function sinEntregaRegistrada(registros: { tipo: TipoRegistro }[]): boolean {
  return !registros.some((r) => r.tipo === "entrega");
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

/**
 * Qué le hace una devolución validada al inventario:
 *  · buen estado → entra al stock de la bodega;
 *  · dañado      → entra a la ubicación «No operativo» de la bodega (no cuenta como stock disponible);
 *  · no devuelto → no entra a ningún lado: sigue con el cliente y queda anotado en el hito para cobrarlo.
 */
export function efectosDeDevolucion(lineas: LineaRegistro[]): {
  aStock: { productoId: string; cantidad: number }[];
  aNoOperativo: { productoId: string; cantidad: number }[];
  noDevueltos: { productoId: string; cantidad: number }[];
} {
  const juntar = (resultado: ResultadoDevolucion) => {
    const m = new Map<string, number>();
    for (const l of lineas) if (l.resultado === resultado) m.set(l.productoId, redondear((m.get(l.productoId) ?? 0) + l.cantidad));
    return [...m].map(([productoId, cantidad]) => ({ productoId, cantidad }));
  };
  return { aStock: juntar("ok"), aNoOperativo: juntar("danado"), noDevueltos: juntar("no_devuelto") };
}

/**
 * ¿Hay que marcar el PRODUCTO como «no operativo»? Solo cuando no queda ninguna unidad buena: ni en stock ni
 * todavía en manos del cliente. Con una dañada y dos buenas, el producto sigue operativo: lo dañado vive aparte.
 */
export function productoSinUnidadesBuenas(stockBueno: number, pendiente: number): boolean {
  return stockBueno <= 0 && pendiente <= 0;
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

// ---------- Aviso de devolución ----------------------------------------------------------------

/** Días de calendario de `hoy` a `fecha` (ambas AAAA-MM-DD). Negativo = ya pasó. */
export function diasHastaFecha(hoy: string, fecha: string): number {
  return Math.round((Date.parse(`${fecha}T00:00:00Z`) - Date.parse(`${hoy}T00:00:00Z`)) / 86_400_000);
}

/** «hoy», «mañana», «en 3 días» o «atrasada 2 días»: cuándo llegan los equipos. */
export function etiquetaDevolucion(dias: number): string {
  if (dias === 0) return "hoy";
  if (dias === 1) return "mañana";
  if (dias > 1) return `en ${dias} días`;
  return `atrasada ${-dias} ${-dias === 1 ? "día" : "días"}`;
}

/**
 * Ordena los arriendos abiertos por urgencia de devolución: primero los que tienen aviso de devolución, por su fecha
 * (los atrasados al principio); luego los que no, por su fecha de vencimiento; al final los que no tienen ninguna fecha.
 */
export function ordenarArriendosPorDevolucion<T extends { fechaAviso: string | null; vence: string | null; codigo: string }>(items: T[]): T[] {
  const grupo = (x: T) => (x.fechaAviso ? 0 : x.vence ? 1 : 2);
  return [...items].sort((a, b) => grupo(a) - grupo(b) || (a.fechaAviso ?? a.vence ?? "").localeCompare(b.fechaAviso ?? b.vence ?? "") || a.codigo.localeCompare(b.codigo));
}
