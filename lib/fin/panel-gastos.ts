// Panel de gastos para la gerencia: cuánto se gastó, dónde (proyecto) y en qué (categoría).
//
// Puro: sin base ni red, para probarlo con `npm run probar-fin`. «Gastado» es plata que ya salió, con las mismas reglas
// de Tesorería › Por categoría (así las dos pantallas cuadran):
//   · Salidas del banco clasificadas en una categoría que afecta el resultado. Financiamiento y Traspasos Internos no.
//   · Los fondos por rendir y sus reembolsos tampoco: ese gasto lo traen las boletas de los informes aprobados.
// Y además suma lo que el banco no muestra: las boletas sin tipo de gasto y el costo del factoring (el factor lo
// descuenta del anticipo, así que nunca aparece como salida).
// Boletas de honorarios pagadas: la transferencia trae solo el líquido, así que la retención se suma a su proyecto y se
// descuenta del F29 del mes siguiente a la boleta, que es donde se paga. El total no cambia y no se cuenta dos veces.

import { LISTA, type CategoriaLista, type GastoRendido, type Subcategoria } from "./clasificacion";
import type { Iso } from "./reglas";

export const SIN_PROYECTO = "sin-proyecto";
export const SIN_TIPO = "sin-tipo";

export type OrigenGasto = "banco" | "rendicion" | "factoring" | "honorarios";

/** Una boleta de honorarios ligada a su pago y con retención. */
export interface RetencionHonorario {
  id: string;
  folio: string;
  fechaBoleta: Iso;
  fechaPago: Iso;
  retencion: number;
  proyectoId: string | null;
  subcategoriaId: string | null;
}

const SUBCATEGORIAS_F29 = ["IVA Neto (F29)", "Retención Honorarios (F29)"];

const mesSiguiente = (f: Iso) => new Date(Date.UTC(Number(f.slice(0, 4)), Number(f.slice(5, 7)), 1)).toISOString().slice(0, 7);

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
  honorarios?: RetencionHonorario[];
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
  const f29 = new Set(e.subcategorias.filter((s) => SUBCATEGORIAS_F29.includes(s.nombre)).map((s) => s.id));
  /** Retención que ya se cuenta en un proyecto, por el mes en que se paga su F29. */
  const porDescontar = new Map<string, number>();
  for (const h of e.honorarios ?? []) porDescontar.set(mesSiguiente(h.fechaBoleta), (porDescontar.get(mesSiguiente(h.fechaBoleta)) ?? 0) + h.retencion);

  for (const m of e.movimientos) {
    if (!en(m.fecha) || !(m.monto < 0)) continue;
    const c = m.categoriaId ? categoria.get(m.categoriaId) : undefined;
    if (!c) {
      porClasificar.movimientos++;
      porClasificar.monto += -m.monto;
      continue;
    }
    if (!c.afectaResultado || (m.subcategoriaId && fondos.has(m.subcategoriaId))) continue;
    let monto = -m.monto;
    let detalle = m.cuentaNombre;
    if (m.subcategoriaId && f29.has(m.subcategoriaId)) {
      const mes = m.fecha.slice(0, 7);
      const descuento = Math.min(porDescontar.get(mes) ?? 0, monto);
      if (descuento > 0) {
        porDescontar.set(mes, porDescontar.get(mes)! - descuento);
        monto -= descuento;
        detalle += " · sin la retención de honorarios, contada en sus proyectos";
      }
    }
    if (monto <= 0) continue;
    items.push({
      id: `banco:${m.id}`, fecha: m.fecha, monto, origen: "banco", categoriaId: c.id, subcategoriaId: m.subcategoriaId ?? null,
      proyectoId: proyectoDe(m.proyectoId, c), texto: m.glosa, detalle, href: null,
    });
  }

  for (const h of e.honorarios ?? []) {
    if (!en(h.fechaPago) || !(h.retencion > 0)) continue;
    const s = h.subcategoriaId ? sub.get(h.subcategoriaId) : undefined;
    const c = s ? categoria.get(s.categoriaId) : undefined;
    items.push({
      id: `honorarios:${h.id}`, fecha: h.fechaPago, monto: h.retencion, origen: "honorarios", categoriaId: c?.id ?? SIN_TIPO, subcategoriaId: s?.id ?? null,
      proyectoId: proyectoDe(h.proyectoId, c), texto: `Retención de la boleta de honorarios N° ${h.folio}`, detalle: null, href: null,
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
