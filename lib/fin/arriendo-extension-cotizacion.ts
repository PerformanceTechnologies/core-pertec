import "server-only";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditar, cargarVistaDe, exigirDeEmpresa, lineasDeCotizacion, prefijoCotizacion, revienta, siguienteNumero, type ContextoFin } from "./datos";
import { lineaNeta, totalesCotizacion, type DescuentoGeneral, type LineaCotizacion } from "./modelo";
import { cobroExtension, diasEntre, tarifaPorUnidad, type UnidadArriendo } from "./arriendo-plazo-modelo";

// Cotizar una extensión de arriendo (ver supabase/fin/0028_cotizacion_extension.sql) y ajustar sus fechas y monto.
// La cotización de la extensión cuelga del hito de la extensión: no crea proyecto ni hitos al aceptarla
// (ver cotizacion-aceptar.ts), así que no duplica la OC ni el cobro.

export const MIGRACION_COTIZACION_EXTENSION = "supabase/fin/0028_cotizacion_extension.sql";
const FALTA_COLUMNA = /extension_hito_id/i;
const ESTADOS_ABIERTOS = ["borrador", "enviada", "aceptada"];
const f = (x: string) => x.split("-").reverse().join("-");

export interface CotizacionDeExtension { id: string; numero: string; estado: string }

/** La cotización vigente (no anulada, rechazada ni reemplazada) de una extensión. `faltaMigracion` si aún no existe la columna. */
export async function cotizacionDeExtension(hitoId: string): Promise<{ cotizacion: CotizacionDeExtension | null; faltaMigracion: boolean }> {
  const { data, error } = await supabaseAdmin.from("fin_cotizaciones").select("id, numero, estado, version").eq("extension_hito_id", hitoId).in("estado", ESTADOS_ABIERTOS).order("version", { ascending: false }).limit(1);
  if (error) {
    if (FALTA_COLUMNA.test(error.message)) return { cotizacion: null, faltaMigracion: true };
    revienta("leer la cotización de la extensión", error);
  }
  const c = data?.[0];
  return { cotizacion: c ? { id: c.id as string, numero: c.numero as string, estado: c.estado as string } : null, faltaMigracion: false };
}

interface PeriodoExtension { desde: string; hasta: string; neto: number; exento: number }

/**
 * Las líneas y los totales de la cotización de una extensión. Camino 1: las líneas por tiempo de la cotización del
 * arriendo con los días de la extensión (solo si se cobra por día y el monto calza con el del hito). Camino 2: una
 * sola línea con el monto del hito (afecto y exento por separado si tiene de los dos): lo que se cotiza al cliente es
 * siempre lo que se va a cobrar.
 */
function lineasDeExtension(p: PeriodoExtension, original: LineaCotizacion[], unidad: UnidadArriendo, general: DescuentoGeneral | null, tasaIva: number) {
  const dias = diasEntre(p.desde, p.hasta) + 1;
  let lineas: LineaCotizacion[] = original.filter((l) => Number(l.meses) > 0).map((l) => ({ ...l, meses: dias }));
  let usaGeneral = general;
  let t = totalesCotizacion(lineas, tasaIva, general);
  if (unidad !== "dia" || lineas.length === 0 || t.neto + t.exento !== p.neto) {
    const tiempo = cobroExtension(p.desde, p.hasta, unidad, { neto: 1, exento: 0 }).detalle;
    const detalle = `Extensión del arriendo del ${f(p.desde)} al ${f(p.hasta)}${tiempo ? ` (${tiempo})` : ""}`;
    const afecto = p.neto - p.exento;
    lineas = [
      ...(afecto > 0 ? [{ productoId: null, descripcion: detalle, cantidad: 1, unidad: null, precioUnitario: afecto, descuentoPct: 0, exento: false, meses: null, nota: null } as LineaCotizacion] : []),
      ...(p.exento > 0 ? [{ productoId: null, descripcion: `${detalle} · exento de IVA`, cantidad: 1, unidad: null, precioUnitario: p.exento, descuentoPct: 0, exento: true, meses: null, nota: null } as LineaCotizacion] : []),
    ];
    usaGeneral = null;
    t = totalesCotizacion(lineas, tasaIva, null);
  }
  return { lineas, usaGeneral, t };
}

const notasDeExtension = (base: string, desde: string, hasta: string, oc: string | null) =>
  `Extensión del arriendo de la cotización ${base}, del ${f(desde)} al ${f(hasta)}.${oc ? ` Se factura con la OC N° ${oc} del arriendo.` : ""}`;

const filasDeLineas = (cotizacionId: string, lineas: LineaCotizacion[]) => lineas.map((l, i) => ({
  cotizacion_id: cotizacionId, orden: i, producto_id: l.productoId ?? null, descripcion: l.descripcion, cantidad: l.cantidad, unidad: l.unidad ?? null, precio_unitario: l.precioUnitario,
  descuento_pct: l.descuentoPct ?? 0, exento: Boolean(l.exento), meses: l.meses ? Math.round(Number(l.meses)) : null, neto_linea: lineaNeta(l),
  ...(l.nota?.trim() ? { nota: l.nota.trim() } : {}),
}));

async function hitoDeExtension(ctx: ContextoFin, hitoId: string) {
  const h = await exigirDeEmpresa("fin_hitos", hitoId, ctx.empresa.id);
  if (!h.extension_de) throw new Error("[fin] Ese hito no es la extensión de un arriendo.");
  if (h.anulado) throw new Error("[fin] El hito de la extensión está anulado.");
  if (!h.periodo_desde || !h.periodo_hasta) throw new Error("[fin] La extensión no tiene fechas.");
  return h;
}

const generalDe = (c: Record<string, unknown>): DescuentoGeneral | null => {
  const tipo = c.descuento_general_tipo as string | null;
  return (tipo === "pct" || tipo === "monto") && Number(c.descuento_general_valor) > 0 ? { tipo, valor: Number(c.descuento_general_valor) } : null;
};

async function tieneFactura(hitoId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin.from("fin_documento_hitos").select("hito_id").eq("hito_id", hitoId).limit(1);
  revienta("revisar las facturas del hito", error);
  return (data ?? []).length > 0;
}

/**
 * Crea (en borrador) la cotización de una extensión: las mismas líneas de la cotización del arriendo, con los días de
 * la extensión. Si el monto del hito no es el que dan esas líneas (se corrigió a mano), va una sola línea con el monto
 * del hito: lo que se cotiza al cliente es siempre lo que se va a cobrar. Si ya hay una vigente, devuelve esa.
 */
export async function cotizarExtension(ctx: ContextoFin, hitoId: string): Promise<{ id: string; numero: string; existente: boolean }> {
  const h = await hitoDeExtension(ctx, hitoId);
  const previa = await cotizacionDeExtension(hitoId);
  if (previa.faltaMigracion) throw new Error(`[fin] Falta correr la migración ${MIGRACION_COTIZACION_EXTENSION} en la base.`);
  if (previa.cotizacion) return { ...previa.cotizacion, existente: true };
  if (!h.cotizacion_id) throw new Error("[fin] El arriendo no tiene cotización de origen.");

  const c = await exigirDeEmpresa("fin_cotizaciones", h.cotizacion_id as string, ctx.empresa.id);
  const [original, vista] = await Promise.all([lineasDeCotizacion(c.id as string), cargarVistaDe(ctx)]);
  const desde = h.periodo_desde as string;
  const hasta = h.periodo_hasta as string;
  const unidad: UnidadArriendo = c.arriendo_unidad === "dia" ? "dia" : "mes";
  const general = generalDe(c);
  const { lineas, usaGeneral, t } = lineasDeExtension({ desde, hasta, neto: Number(h.neto), exento: Number(h.exento ?? 0) }, original, unidad, general, vista.p.tasaIva);

  const numero = await siguienteNumero(ctx.empresa.id, "cotizacion", await prefijoCotizacion(ctx.empresa.id));
  const oc = (h.oc_cliente_numero as string | null) ?? null;
  const base = `${c.numero}${Number(c.version) > 1 ? ` V${c.version}` : ""}`;
  const { data, error } = await supabaseAdmin.from("fin_cotizaciones").insert({
    empresa_id: ctx.empresa.id, numero, version: 1, estado: "borrador", extension_hito_id: hitoId,
    titulo: `Extensión de ${base}: ${String(c.titulo)}`.slice(0, 200), cliente_id: c.cliente_id, proyecto_id: c.proyecto_id ?? h.proyecto_id ?? null, oportunidad_id: null, tipo: "arriendo",
    fecha: ctx.hoy, validez_dias: c.validez_dias, condicion_pago_dias: c.condicion_pago_dias ?? null,
    requiere_oc: c.requiere_oc, requiere_edp: c.requiere_edp, requiere_hes: c.requiere_hes,
    atencion: c.atencion ?? null, correo_atencion: c.correo_atencion ?? null, forma_pago: c.forma_pago ?? null, plazo_entrega: `Extensión del ${f(desde)} al ${f(hasta)}`,
    notas: notasDeExtension(base, desde, hasta, oc),
    condiciones_generales: c.condiciones_generales ?? null, incluir_datos_pago: Boolean(c.incluir_datos_pago), arriendo_unidad: unidad,
    descuento_general_tipo: usaGeneral?.tipo ?? null, descuento_general_valor: usaGeneral?.valor ?? 0, descuento_general: t.descuento,
    neto: t.neto + t.exento, exento: t.exento, iva: t.iva, total: t.total, creado_por: ctx.usuario.correo,
  }).select("id").single();
  revienta("crear la cotización de la extensión", error);
  const id = data!.id as string;
  const { error: el } = await supabaseAdmin.from("fin_cotizacion_lineas").insert(filasDeLineas(id, lineas));
  revienta("guardar las líneas de la cotización de la extensión", el);
  await auditar(ctx, "fin_cotizaciones", id, "crear", `Cotización ${numero} de la extensión ${h.codigo} (${f(desde)} al ${f(hasta)})`);
  return { id, numero, existente: false };
}

/**
 * Ajusta una extensión ya creada: la fecha en que empieza y la en que termina (por ejemplo, el cliente devolvió antes o
 * el día de partida estaba mal) y el monto que se cobra. El monto sugerido sale de la tarifa de la cotización del
 * arriendo. No se toca si ya tiene factura. Si su cotización sigue en borrador, se rehace con las fechas y el monto
 * nuevos; si ya se envió o se aceptó, queda como estaba y se avisa.
 */
export async function ajustarExtension(ctx: ContextoFin, hitoId: string, desdeNuevo: string | null, hasta: string, neto: number): Promise<{ aviso: string | null }> {
  const h = await hitoDeExtension(ctx, hitoId);
  const desde = desdeNuevo ?? (h.periodo_desde as string);
  if (hasta < desde) throw new Error(`[fin] El término no puede ser antes del inicio de la extensión (${f(desde)}).`);
  if (!Number.isFinite(neto) || neto <= 0 || Math.round(neto) !== neto) throw new Error("[fin] Indica el monto neto de la extensión, en pesos.");
  if (await tieneFactura(hitoId)) throw new Error("[fin] La extensión ya tiene factura: corrígela con una nota de crédito.");

  // El exento, en la misma proporción que la tarifa de la cotización del arriendo.
  let exento = 0;
  const { data: cot } = await supabaseAdmin.from("fin_cotizaciones").select("*").eq("id", h.cotizacion_id as string).maybeSingle();
  const original = cot ? await lineasDeCotizacion(h.cotizacion_id as string) : [];
  if (cot) {
    const tarifa = tarifaPorUnidad(original, generalDe(cot));
    const s = tarifa.neto > 0 ? cobroExtension(desde, hasta, cot.arriendo_unidad === "dia" ? "dia" : "mes", tarifa) : null;
    exento = s && s.neto > 0 ? Math.min(neto, Math.round((neto * s.exento) / s.neto)) : 0;
  }
  const antes = { periodo_desde: h.periodo_desde, periodo_hasta: h.periodo_hasta, periodo: h.periodo, neto: h.neto, exento: h.exento };
  const despues = { periodo_desde: desde, periodo_hasta: hasta, periodo: `Extensión ${f(desde)} al ${f(hasta)}`, neto, exento, actualizado_por: ctx.usuario.correo, actualizado_en: new Date().toISOString() };
  const { error } = await supabaseAdmin.from("fin_hitos").update(despues).eq("id", hitoId);
  revienta("ajustar la extensión", error);
  await auditar(ctx, "fin_hitos", hitoId, "ajustar extensión", `${h.codigo}: ${f(desde)} al ${f(hasta)}, $${neto.toLocaleString("es-CL")} neto`, { antes, despues });

  const c = (await cotizacionDeExtension(hitoId)).cotizacion;
  if (!c) return { aviso: null };
  if (c.estado !== "borrador") {
    return { aviso: `La cotización ${c.numero} (${c.estado}) quedó con las fechas y el monto anteriores: ${c.estado === "enviada" ? "créale una nueva versión" : "la aceptación ya fue con esos valores"}.` };
  }
  // Borrador: se rehace con el período y el monto nuevos.
  const vista = await cargarVistaDe(ctx);
  const unidad: UnidadArriendo = cot?.arriendo_unidad === "dia" ? "dia" : "mes";
  const { lineas, usaGeneral, t } = lineasDeExtension({ desde, hasta, neto, exento }, original, unidad, cot ? generalDe(cot) : null, vista.p.tasaIva);
  const base = cot ? `${cot.numero}${Number(cot.version) > 1 ? ` V${cot.version}` : ""}` : "";
  const { error: ec } = await supabaseAdmin.from("fin_cotizaciones").update({
    plazo_entrega: `Extensión del ${f(desde)} al ${f(hasta)}`, notas: notasDeExtension(base, desde, hasta, (h.oc_cliente_numero as string | null) ?? null),
    descuento_general_tipo: usaGeneral?.tipo ?? null, descuento_general_valor: usaGeneral?.valor ?? 0, descuento_general: t.descuento,
    neto: t.neto + t.exento, exento: t.exento, iva: t.iva, total: t.total, actualizado_en: new Date().toISOString(),
  }).eq("id", c.id);
  revienta("actualizar la cotización de la extensión", ec);
  await supabaseAdmin.from("fin_cotizacion_lineas").delete().eq("cotizacion_id", c.id);
  const { error: el } = await supabaseAdmin.from("fin_cotizacion_lineas").insert(filasDeLineas(c.id, lineas));
  revienta("actualizar las líneas de la cotización de la extensión", el);
  await auditar(ctx, "fin_cotizaciones", c.id, "editar", `Cotización ${c.numero} actualizada a la extensión ${f(desde)} al ${f(hasta)}: total ${t.total}`);
  return { aviso: `La cotización ${c.numero} (borrador) se actualizó con las fechas y el monto nuevos.` };
}
