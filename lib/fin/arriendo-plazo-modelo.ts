// Plazo de un arriendo: el contador de días, el término estimado y el cobro de una extensión. Lógica pura (sin base de
// datos) para que la usen el servidor y la pantalla. Ver supabase/fin/0027_arriendo_extension.sql.
//
// · Inicio: `periodo_desde` del hito (lo pone la primera entrega validada; se puede corregir a mano).
// · Término: `periodo_hasta` del hito (se puede corregir a mano). Si no tiene, se estima con el plazo de la cotización.
// · Extensión: un hito nuevo, enlazado al del arriendo (`extension_de`), con el período extra y su cobro. El término
//   que vale es el último entre el del hito y el de sus extensiones.

import { lineaNeta, type DescuentoGeneral, type LineaCotizacion } from "./modelo";

export type UnidadArriendo = "dia" | "mes";
type Iso = string;

const DIA = 86_400_000;
const ms = (iso: Iso) => Date.parse(`${iso}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Días de `desde` a `hasta` (0 si es el mismo día; negativo si `hasta` es anterior). */
export const diasEntre = (desde: Iso, hasta: Iso) => Math.round((ms(hasta) - ms(desde)) / DIA);
export const sumarDias = (f: Iso, n: number) => iso(ms(f) + n * DIA);

/** Suma meses de calendario: 31-01 + 1 mes = 28-02 (o 29), no 03-03. */
export function sumarMeses(f: Iso, n: number): Iso {
  const [a, m, d] = f.split("-").map(Number);
  const total = a * 12 + (m - 1) + n;
  const anio = Math.floor(total / 12);
  const mes = total % 12;
  const ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return iso(Date.UTC(anio, mes, Math.min(d, ultimo)));
}

/** Último día de un plazo de `n` unidades que parte en `desde` (los dos días cuentan): 30 días desde el 01 → el 30. */
export function terminoDePlazo(desde: Iso, n: number, unidad: UnidadArriendo): Iso {
  return unidad === "dia" ? sumarDias(desde, n - 1) : sumarDias(sumarMeses(desde, n), -1);
}

export interface EstadoPlazo {
  /** Día del arriendo en que va hoy (el de inicio es el día 1). null si todavía no empieza o no tiene inicio. */
  dia: number | null;
  /** Días que dura el plazo, contando inicio y término. */
  totalDias: number | null;
  /** Días que faltan para el término (0 = termina hoy). null si ya venció o no hay término. */
  faltan: number | null;
  /** Días que van pasado el término, sin devolución. 0 si no ha vencido. */
  sobrePlazo: number;
  /** Faltan días para que empiece. */
  porIniciar: boolean;
}

/** El contador del día: se calcula con la fecha de hoy, así que se actualiza solo cada día. */
export function estadoPlazo(desde: Iso | null, hasta: Iso | null, hoy: Iso): EstadoPlazo {
  const porIniciar = desde !== null && desde > hoy;
  const dia = desde && !porIniciar ? diasEntre(desde, hoy) + 1 : null;
  const totalDias = desde && hasta && hasta >= desde ? diasEntre(desde, hasta) + 1 : null;
  const sobrePlazo = hasta && hoy > hasta ? diasEntre(hasta, hoy) : 0;
  const faltan = hasta && hoy <= hasta ? diasEntre(hoy, hasta) : null;
  return { dia, totalDias, faltan, sobrePlazo, porIniciar };
}

/** Una línea corta para la pantalla: «Día 18 de 30 · faltan 12 días», «5 días sobre el plazo». */
export function textoPlazo(e: EstadoPlazo): string {
  if (e.porIniciar) return "Aún no empieza";
  const partes: string[] = [];
  if (e.dia !== null) partes.push(e.totalDias ? `Día ${e.dia} de ${e.totalDias}` : `Día ${e.dia}`);
  if (e.sobrePlazo > 0) partes.push(`${e.sobrePlazo} ${e.sobrePlazo === 1 ? "día" : "días"} sobre el plazo`);
  else if (e.faltan === 0) partes.push("termina hoy");
  else if (e.faltan !== null) partes.push(`faltan ${e.faltan} ${e.faltan === 1 ? "día" : "días"}`);
  return partes.join(" · ") || "Sin fechas";
}

/** El plazo cotizado: el mayor N° de días o meses de las líneas de arriendo. null si ninguna lo indica. */
export function plazoCotizado(lineas: Pick<LineaCotizacion, "meses">[]): number | null {
  const n = Math.max(0, ...lineas.map((l) => Number(l.meses) || 0));
  return n > 0 ? n : null;
}

/**
 * Cuánto vale UNA unidad de arriendo (un día o un mes) con las líneas de la cotización: cantidad × precio − descuento
 * de la línea, solo las líneas que se cobran por tiempo (las que tienen días o meses; un flete no se repite). El
 * descuento general se aplica si es un porcentaje (un monto fijo no se reparte por día).
 */
export function tarifaPorUnidad(lineas: LineaCotizacion[], general: DescuentoGeneral | null): { neto: number; exento: number } {
  const porTiempo = lineas.filter((l) => Number(l.meses) > 0);
  const factor = general?.tipo === "pct" ? 1 - Math.max(0, Math.min(100, Number(general.valor) || 0)) / 100 : 1;
  let total = 0;
  let exento = 0;
  for (const l of porTiempo) {
    const n = lineaNeta({ ...l, meses: 1 }) * factor;
    total += n;
    if (l.exento) exento += n;
  }
  // `neto` es el total del hito (como en fin_hitos: el exento va dentro).
  return { neto: Math.round(total), exento: Math.round(exento) };
}

export interface CobroExtension {
  /** Días del período extra, contando los dos extremos. */
  dias: number;
  /** Unidades cobradas: días, o meses (con la fracción de mes en días / 30). */
  unidades: number;
  neto: number;
  exento: number;
  /** «16 días × $12.000» o «1 mes y 10 días». */
  detalle: string;
}

/**
 * El cobro sugerido de una extensión del `desde` al `hasta` (los dos cuentan). Por día: días × tarifa. Por mes: meses
 * completos de calendario × tarifa, más los días que sobran a tarifa / 30. Se puede corregir antes de crear el hito.
 */
export function cobroExtension(desde: Iso, hasta: Iso, unidad: UnidadArriendo, tarifa: { neto: number; exento: number }): CobroExtension {
  const dias = diasEntre(desde, hasta) + 1;
  if (dias <= 0) return { dias: 0, unidades: 0, neto: 0, exento: 0, detalle: "" };
  let unidades = dias;
  let detalle = `${dias} ${dias === 1 ? "día" : "días"}`;
  if (unidad === "mes") {
    let meses = 0;
    while (sumarDias(sumarMeses(desde, meses + 1), -1) <= hasta) meses++;
    const resto = meses > 0 ? diasEntre(sumarMeses(desde, meses), hasta) + 1 : dias;
    unidades = meses + resto / 30;
    detalle = [meses ? `${meses} ${meses === 1 ? "mes" : "meses"}` : "", resto ? `${resto} ${resto === 1 ? "día" : "días"}${meses ? "" : " (a 1/30 del mes)"}` : ""].filter(Boolean).join(" y ");
  }
  return { dias, unidades, neto: Math.round(tarifa.neto * unidades), exento: Math.round(tarifa.exento * unidades), detalle };
}
