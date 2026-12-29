// Panel de gastos para la gerencia: cuánto se gastó, dónde (proyecto) y en qué (categoría).
//
// Puro: sin base ni red, para probarlo con `npm run probar-fin`. «Gastado» es plata que ya salió, con las mismas reglas
// de Tesorería › Por categoría (así las dos pantallas cuadran):
//   · Salidas del banco clasificadas en una categoría que afecta el resultado. Financiamiento y Traspasos Internos no.
//   · Los fondos por rendir y sus reembolsos tampoco: ese gasto lo traen las boletas de los informes aprobados.
// Y además suma lo que el banco no muestra: las boletas sin tipo de gasto y el costo del factoring (el factor lo
// descuenta del anticipo, así que nunca aparece como salida).

import { LISTA, type CategoriaLista, type GastoRendido, type Subcategoria } from "./clasificacion";
import type { Iso } from "./reglas";

export const SIN_PROYECTO = "sin-proyecto";
export const SIN_TIPO = "sin-tipo";

export type OrigenGasto = "banco" | "rendicion" | "factoring";

export interface ItemGasto {
  id: string;
  fecha: Iso;
  /** Positivo: lo gastado. */
  monto: number;
  origen: OrigenGasto;
  /** SIN_TIPO cuando una boleta no dice qué tipo de gasto es. */
  categoriaId: string;
  subcategoriaId: string | null;
  /** SIN_PROYECTO cuando la categoría pide proyecto y no lo tiene. */
  proyectoId: string;
  texto: string;
  detalle: string | null;
  href: string | null;
}

export interface EntradaPanel {
  desde: Iso;
  hasta: Iso;
  movimientos: { id: string; fecha: Iso; monto: number; glosa: string; cuentaNombre: string; categoriaId: string | null; subcategoriaId?: string | null; proyectoId: string | null }[];
  boletas: GastoRendido[];
  factoring: { id: string; fecha: Iso | null; costo: number; factor: string; numero: string }[];
  categorias: CategoriaLista[];
  subcategorias: Subcategoria[];
  proyectoGeneralId: string | null;
}

export interface Gastos {
  items: ItemGasto[];
  /** Salidas del banco sin categoría: no están en las cifras (pueden ser gasto o un traspaso). */
  porClasificar: { movimientos: number; monto: number };
}

export function reunirGastos(e: EntradaPanel): Gastos {
  const en = (f: Iso | null | undefined): f is Iso => Boolean(f) && f! >= e.desde && f! <= e.hasta;
  const categoria = new Map(e.categorias.map((c) => [c.id, c]));
  const sub = new Map(e.subcategorias.map((s) => [s.id, s]));
  const fondos = new Set(e.subcategorias.filter((s) => s.nombre === LISTA.fondoPorRendir).map((s) => s.id));
  /** Sin proyecto: si la categoría lo pide, queda a la vista como faltante; si no (comisiones, impuestos…), es del general. */
  const proyectoDe = (proyectoId: string | null | undefined, c: CategoriaLista | undefined) =>
    proyectoId ?? (c && !c.requiereProyecto ? e.proyectoGeneralId ?? SIN_PROYECTO : SIN_PROYECTO);

  const items: ItemGasto[] = [];
  const porClasificar = { movimientos: 0, monto: 0 };

  for (const m of e.movimientos) {
    if (!en(m.fecha) || !(m.monto < 0)) continue;
    const c = m.categoriaId ? categoria.get(m.categoriaId) : undefined;
    if (!c) {
      porClasificar.movimientos++;
      porClasificar.monto += -m.monto;
      continue;
    }
    if (!c.afectaResultado || (m.subcategoriaId && fondos.has(m.subcategoriaId))) continue;
    items.push({
      id: `banco:${m.id}`, fecha: m.fecha, monto: -m.monto, origen: "banco", categoriaId: c.id, subcategoriaId: m.subcategoriaId ?? null,
      proyectoId: proyectoDe(m.proyectoId, c), texto: m.glosa, detalle: m.cuentaNombre, href: null,
    });
  }

  e.boletas.forEach((b, i) => {
    if (!en(b.fecha) || !(b.total > 0)) return;
    const s = b.subcategoriaId ? sub.get(b.subcategoriaId) : undefined;
    const c = s ? categoria.get(s.categoriaId) : undefined;
    if (c && !c.afectaResultado) return;
    items.push({
      id: `rendicion:${b.informeId ?? ""}:${i}`, fecha: b.fecha, monto: b.total, origen: "rendicion", categoriaId: c?.id ?? SIN_TIPO, subcategoriaId: s?.id ?? null,
      proyectoId: proyectoDe(b.proyectoId, c), texto: b.proveedor?.trim() || "Boleta sin proveedor", detalle: b.informeTitulo ?? null,
      href: b.informeId ? `/rendir-gastos/${b.informeId}` : null,
    });
  });

  const comision = e.subcategorias.find((s) => s.nombre === "Comisión Factoring");
  const costos = comision ? categoria.get(comision.categoriaId) : undefined;
  for (const f of e.factoring) {
    if (!en(f.fecha) || !(f.costo > 0)) continue;
    items.push({
      id: `factoring:${f.id}`, fecha: f.fecha, monto: f.costo, origen: "factoring", categoriaId: costos?.id ?? SIN_TIPO, subcategoriaId: costos ? comision!.id : null,
      proyectoId: e.proyectoGeneralId ?? SIN_PROYECTO, texto: `Costo de factoring · ${f.factor}`, detalle: `Operación ${f.numero}`, href: null,
    });
  }

  return { items, porClasificar };
}

export interface FiltroGastos {
  proyectoId?: string;
  categoriaId?: string;
  /** null = los de la categoría sin subcategoría. */
  subcategoriaId?: string | null;
}

export function filtrarGastos(items: ItemGasto[], f: FiltroGastos): ItemGasto[] {
  return items.filter(
    (i) =>
      (f.proyectoId === undefined || i.proyectoId === f.proyectoId) &&
      (f.categoriaId === undefined || i.categoriaId === f.categoriaId) &&
      (f.subcategoriaId === undefined || i.subcategoriaId === f.subcategoriaId),
  );
}

export const sumaDe = (items: ItemGasto[]) => items.reduce((s, i) => s + i.monto, 0);

/** El total de cada clave, de mayor a menor. */
export function totalesPor(items: ItemGasto[], clave: (i: ItemGasto) => string): { id: string; monto: number }[] {
  const m = new Map<string, number>();
  for (const i of items) m.set(clave(i), (m.get(clave(i)) ?? 0) + i.monto);
  return [...m].map(([id, monto]) => ({ id, monto })).sort((a, b) => b.monto - a.monto);
}
