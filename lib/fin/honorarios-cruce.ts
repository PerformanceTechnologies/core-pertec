// Qué pago del banco corresponde a cada boleta de honorarios. Puro: sin base ni red (`npm run probar-fin`).

import { rutComparable, type Iso } from "./reglas";

export type ModoEnlace = "linea" | "cargo" | "dentro";

export interface CargoBanco {
  id: string;
  fecha: Iso;
  glosa: string;
  /** Positivo. */
  monto: number;
  categoriaId: string | null;
  partes: { idLinea: string; monto: number; conPago: boolean }[] | null;
  /** Ligado a facturas. */
  conciliado: boolean;
  /** Las líneas de su nómina; null si el cargo no trae detalle. */
  lineas: { idLinea: string; rut: string; monto: number; pagada: boolean }[] | null;
}

export interface Candidato {
  movimientoId: string;
  /** null = el cargo entero. */
  idLinea: string | null;
  modo: ModoEnlace;
  fecha: Iso;
  glosa: string;
  /** Lo que se pagó por esta boleta. */
  monto: number;
  diferencia: number;
  /** El RUT y el monto calzan. */
  exacto: boolean;
}

export interface BoletaCruce {
  id: string;
  rut: string;
  fecha: Iso;
  liquido: number;
}

export const claveEnlace = (movimientoId: string, idLinea: string | null) => `${movimientoId}|${idLinea ?? ""}`;

const dias = (desde: Iso, hasta: Iso) => Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86_400_000);

/** Los pagos posibles de una boleta, los exactos primero y después los más cercanos en fecha. `usados` son los de otras boletas. */
export function candidatosDe(b: BoletaCruce, cargos: CargoBanco[], usados: Set<string>): Candidato[] {
  const rut = rutComparable(b.rut);
  const salida: Candidato[] = [];
  for (const c of cargos) {
    const d = dias(b.fecha, c.fecha);
    // Se paga a veces antes de que llegue la boleta.
    if (d < -45 || d > 90) continue;
    const enteroClasificado = Boolean(c.categoriaId) && !c.partes;
    const base = { movimientoId: c.id, fecha: c.fecha, glosa: c.glosa };
    if (c.lineas) {
      // Con el cargo clasificado entero, separar una línea dejaría el resto sin clasificar: no se ofrece.
      if (enteroClasificado || (c.conciliado && !c.partes)) continue;
      for (const l of c.lineas) {
        const diferencia = Math.round(l.monto) - b.liquido;
        if (!l.pagada || rutComparable(l.rut) !== rut || Math.abs(diferencia) > Math.max(2000, b.liquido * 0.01)) continue;
        if (c.partes?.some((p) => p.idLinea === l.idLinea && p.conPago) || usados.has(claveEnlace(c.id, l.idLinea))) continue;
        salida.push({ ...base, idLinea: l.idLinea, modo: "linea", monto: Math.round(l.monto), diferencia, exacto: diferencia === 0 });
      }
    } else if (c.monto === b.liquido && !c.partes) {
      if (c.conciliado || usados.has(claveEnlace(c.id, null))) continue;
      const cuerpo = rut.slice(0, -1);
      salida.push({ ...base, idLinea: null, modo: "cargo", monto: c.monto, diferencia: 0, exacto: cuerpo.length >= 7 && c.glosa.replace(/\D/g, "").includes(cuerpo) });
    } else if (c.monto > b.liquido && !enteroClasificado && !c.conciliado && /n[oó]mina/i.test(c.glosa) && d >= -10 && d <= 45) {
      const resto = c.monto - (c.partes ?? []).reduce((s, p) => s + p.monto, 0);
      if (resto >= b.liquido) salida.push({ ...base, idLinea: `bhe:${b.id}`, modo: "dentro", monto: b.liquido, diferencia: 0, exacto: false });
    }
  }
  return salida.sort((x, y) => Number(y.exacto) - Number(x.exacto) || Number(x.modo === "dentro") - Number(y.modo === "dentro") || Math.abs(dias(b.fecha, x.fecha)) - Math.abs(dias(b.fecha, y.fecha)));
}

/** Las que se pueden ligar de un clic: un solo pago exacto, que además no sirve para ninguna otra boleta. */
export function exactosSinDuda(boletas: BoletaCruce[], cargos: CargoBanco[], usados: Set<string>): { boletaId: string; candidato: Candidato }[] {
  const exactos = boletas.map((b) => ({ boletaId: b.id, c: candidatosDe(b, cargos, usados).filter((c) => c.exacto) }));
  const veces = new Map<string, number>();
  for (const x of exactos) for (const c of x.c) veces.set(claveEnlace(c.movimientoId, c.idLinea), (veces.get(claveEnlace(c.movimientoId, c.idLinea)) ?? 0) + 1);
  return exactos.filter((x) => x.c.length === 1 && veces.get(claveEnlace(x.c[0].movimientoId, x.c[0].idLinea)) === 1).map((x) => ({ boletaId: x.boletaId, candidato: x.c[0] }));
}

/** El enlace guardado sigue en pie: el pago puede haberse desclasificado o dividido de nuevo en Tesorería. */
export function enlaceVigente(e: { movimientoId: string; idLinea: string | null; modo: ModoEnlace }, cargo: CargoBanco | undefined): boolean {
  if (!cargo) return false;
  if (e.modo === "cargo") return Boolean(cargo.categoriaId) && !cargo.partes;
  return Boolean(cargo.partes?.some((p) => p.idLinea === e.idLinea));
}
