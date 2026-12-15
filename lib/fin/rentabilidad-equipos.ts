import { diasEntre, sumarDias, type Iso } from "./reglas";

// Rentabilidad de cada equipo de arriendo (producto del inventario): cuánto se ha facturado por él, cuántos días
// estuvo arrendado y cuánto falta para recuperar lo que costó. Puro (sin base de datos); la página está en
// app/(protegido)/inventario/rentabilidad.
//
// Ingresos: lo facturado de cada hito de arriendo, repartido entre los productos de su cotización según el valor de
// cada línea (las líneas sin producto, como el flete, se quedan con su parte y no cuentan para ningún equipo).
// Días: los períodos de los hitos (desde/hasta) por la cantidad arrendada.
// Inversión: costo del producto × unidades propias. No incluye mantenciones: el Core no las registra por equipo.

export interface ProductoRenta {
  id: string;
  nombre: string;
  sku: string | null;
  costo: number;
  /** Unidades propias: en bodega, no operativas y las que están arrendadas. */
  unidades: number;
}

/** Una línea de una cotización de arriendo aceptada. */
export interface LineaRenta {
  cotizacionId: string;
  productoId: string | null;
  cantidad: number;
  /** Neto de la línea (lineaNeta). */
  neto: number;
}

export interface HitoRenta {
  id: string;
  cotizacionId: string | null;
  /** Si es la extensión de otro hito: sus líneas son las de la cotización del original. */
  extensionDe: string | null;
  neto: number;
  anulado: boolean;
  aceptado: boolean;
  /** Fecha de la factura; null si aún no se factura. */
  facturaFecha: Iso | null;
  periodoDesde: Iso | null;
  periodoHasta: Iso | null;
}

export interface RentaEquipo {
  producto: ProductoRenta;
  inversion: number;
  /** Facturado desde siempre y en los últimos 12 meses (neto, sin IVA). */
  ingresosTotal: number;
  ingresos12: number;
  /** Aceptado y aún sin facturar. */
  porFacturar: number;
  /** Unidades × días arrendados en los últimos 12 meses. */
  diasUnidad12: number;
  /** diasUnidad12 / (unidades × 365), de 0 a 1. null sin unidades. */
  uso: number | null;
  /** ingresosTotal / inversión. null sin inversión (costo 0). */
  recuperado: number | null;
  /** Al ritmo de los últimos 12 meses. null si ya se pagó, si no hay inversión o si no factura. */
  mesesParaRecuperar: number | null;
  /** Lo que factura cada unidad al mes (promedio de 12 meses). */
  mensualPorUnidad: number | null;
  /** Cotizaciones de arriendo en que aparece. */
  arriendos: number;
  /** Último día arrendado (fin del último período) o, si no hay períodos, la última factura. */
  ultimoArriendo: Iso | null;
}

export interface ResumenRenta {
  equipos: RentaEquipo[];
  inversion: number;
  ingresos12: number;
  /** Uso promedio ponderado por unidades. */
  uso: number | null;
  /** Sin un solo día arrendado en 12 meses. */
  parados: RentaEquipo[];
  /** Facturado en 12 meses en arriendos cuyas líneas no tienen producto enlazado: no se le asigna a ningún equipo. */
  sinEnlace12: number;
}

const solape = (desde: Iso, hasta: Iso, ventanaDesde: Iso, ventanaHasta: Iso) => {
  const a = desde > ventanaDesde ? desde : ventanaDesde;
  const b = hasta < ventanaHasta ? hasta : ventanaHasta;
  return b < a ? 0 : diasEntre(a, b) + 1;
};

export function rentabilidadEquipos(productos: ProductoRenta[], lineas: LineaRenta[], hitos: HitoRenta[], hoy: Iso): ResumenRenta {
  const hace12 = sumarDias(hoy, -364);
  const lineasDe = new Map<string, LineaRenta[]>();
  for (const l of lineas) lineasDe.set(l.cotizacionId, [...(lineasDe.get(l.cotizacionId) ?? []), l]);
  const porId = new Map(hitos.map((h) => [h.id, h]));
  /** La cotización de un hito: la suya o, si es una extensión sin cotización propia con líneas, la del original. */
  const cotizacionDe = (h: HitoRenta): string | null => {
    let x: HitoRenta | undefined = h;
    for (let i = 0; x && i < 20; i++) {
      if (x.cotizacionId && lineasDe.has(x.cotizacionId)) return x.cotizacionId;
      x = x.extensionDe ? porId.get(x.extensionDe) : undefined;
    }
    return null;
  };

  const acc = new Map<string, { total: number; doce: number; porFacturar: number; dias: number; cots: Set<string>; ultimo: Iso | null }>();
  const de = (id: string) => {
    let a = acc.get(id);
    if (!a) acc.set(id, (a = { total: 0, doce: 0, porFacturar: 0, dias: 0, cots: new Set(), ultimo: null }));
    return a;
  };
  let sinEnlace12 = 0;

  for (const h of hitos) {
    if (h.anulado || !h.aceptado || h.neto <= 0) continue;
    const cot = cotizacionDe(h);
    if (!cot) continue;
    const ls = lineasDe.get(cot) ?? [];
    const totalLineas = ls.reduce((s, l) => s + Math.max(0, l.neto), 0);
    const conProducto = ls.filter((l) => l.productoId && l.neto > 0);
    if (!conProducto.length || totalLineas <= 0) {
      if (h.facturaFecha && h.facturaFecha >= hace12) sinEnlace12 += h.neto;
      continue;
    }
    for (const l of conProducto) {
      const a = de(l.productoId!);
      const parte = h.neto * (l.neto / totalLineas);
      a.cots.add(cot);
      if (h.facturaFecha) {
        a.total += parte;
        if (h.facturaFecha >= hace12) a.doce += parte;
      } else a.porFacturar += parte;
      if (h.periodoDesde && h.periodoHasta && h.periodoHasta >= h.periodoDesde) {
        a.dias += solape(h.periodoDesde, h.periodoHasta < hoy ? h.periodoHasta : hoy, hace12, hoy) * l.cantidad;
        const fin = h.periodoHasta < hoy ? h.periodoHasta : hoy;
        if (h.periodoDesde <= hoy && (!a.ultimo || fin > a.ultimo)) a.ultimo = fin;
      } else if (h.facturaFecha && (!a.ultimo || h.facturaFecha > a.ultimo)) a.ultimo = h.facturaFecha;
    }
  }

  const equipos: RentaEquipo[] = [];
  for (const p of productos) {
    const a = acc.get(p.id);
    if (!a) continue;
    const inversion = Math.max(0, p.costo) * Math.max(0, p.unidades);
    const ingresosTotal = Math.round(a.total);
    const ingresos12 = Math.round(a.doce);
    const uso = p.unidades > 0 ? Math.min(1, a.dias / (p.unidades * 365)) : null;
    equipos.push({
      producto: p,
      inversion,
      ingresosTotal,
      ingresos12,
      porFacturar: Math.round(a.porFacturar),
      diasUnidad12: Math.round(a.dias),
      uso,
      recuperado: inversion > 0 ? ingresosTotal / inversion : null,
      mesesParaRecuperar: inversion > ingresosTotal && ingresos12 > 0 ? Math.ceil((inversion - ingresosTotal) / (ingresos12 / 12)) : null,
      mensualPorUnidad: p.unidades > 0 ? Math.round(ingresos12 / 12 / p.unidades) : null,
      arriendos: a.cots.size,
      ultimoArriendo: a.ultimo,
    });
  }
  equipos.sort((x, y) => y.ingresos12 - x.ingresos12 || y.ingresosTotal - x.ingresosTotal);

  const conUnidades = equipos.filter((e) => e.uso !== null);
  const unidades = conUnidades.reduce((s, e) => s + e.producto.unidades, 0);
  return {
    equipos,
    inversion: equipos.reduce((s, e) => s + e.inversion, 0),
    ingresos12: equipos.reduce((s, e) => s + e.ingresos12, 0),
    uso: unidades > 0 ? conUnidades.reduce((s, e) => s + e.uso! * e.producto.unidades, 0) / unidades : null,
    parados: equipos.filter((e) => e.producto.unidades > 0 && e.diasUnidad12 === 0),
    sinEnlace12: Math.round(sinEnlace12),
  };
}
