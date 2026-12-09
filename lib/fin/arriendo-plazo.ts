import "server-only";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditar, registrarEvento, revienta, siguienteNumero, type ContextoFin } from "./datos";
import type { DescuentoGeneral, LineaCotizacion } from "./modelo";
import { cotizacionDeExtension, type CotizacionDeExtension } from "./arriendo-extension-cotizacion";
import { cobroExtension, plazoCotizado, sumarDias, tarifaPorUnidad, terminoDePlazo, type UnidadArriendo } from "./arriendo-plazo-modelo";

// Fechas y extensión de un arriendo (ver arriendo-plazo-modelo.ts y supabase/fin/0027_arriendo_extension.sql).

export const MIGRACION_EXTENSION = "supabase/fin/0027_arriendo_extension.sql";
const FALTA_COLUMNA = /column .*extension_de.* does not exist|extension_de.*schema cache|could not find .*extension_de/i;

export interface ExtensionVista { id: string; codigo: string; desde: string | null; hasta: string | null; neto: number; estadoTrabajo: string | null }

export interface PlazoVista {
  hitoId: string;
  desde: string | null;
  /** Término del hito del arriendo (sin contar extensiones). */
  hasta: string | null;
  /** Término que vale: el último entre el del hito y el de sus extensiones; si no hay ninguno, el estimado. */
  hastaEfectivo: string | null;
  /** El término no se registró: se calculó con el inicio y el plazo de la cotización. */
  estimado: boolean;
  unidad: UnidadArriendo;
  plazoCotizado: number | null;
  /** Lo que vale un día o un mes de arriendo, según la cotización. null si no se pudo calcular. */
  tarifa: { neto: number; exento: number } | null;
  extensiones: ExtensionVista[];
  /** Falta correr el SQL de extensiones: se ve el contador, pero no se puede extender. */
  faltaMigracion: boolean;
  /** El hito es a su vez una extensión de otro: no lleva fechas propias que editar acá. */
  esExtensionDe: { id: string; codigo: string } | null;
  /** Solo en una extensión: su cotización vigente (si ya se hizo) y si falta correr el SQL 0028. */
  cotizacionExtension: CotizacionDeExtension | null;
  /** Monto neto del hito (para el formulario de ajuste de una extensión). */
  extensionNeto: number;
  cotizacionExtensionFaltaMigracion: boolean;
}

/**
 * Las extensiones de todos los arriendos: por hito extendido, y el conjunto de hitos que son extensión (para no
 * mostrarlos como otro arriendo). Si todavía no se corre el SQL, devuelve vacío y todo sigue como antes.
 */
export async function extensionesDeArriendos(empresaId?: string): Promise<{ porHito: Map<string, ExtensionVista[]>; ids: Set<string>; faltaMigracion: boolean }> {
  let q = supabaseAdmin.from("fin_hitos").select("id, codigo, extension_de, periodo_desde, periodo_hasta, neto, estado_trabajo, anulado").not("extension_de", "is", null).limit(2000);
  if (empresaId) q = q.eq("empresa_id", empresaId);
  const { data, error } = await q;
  if (error) {
    if (FALTA_COLUMNA.test(error.message)) return { porHito: new Map(), ids: new Set(), faltaMigracion: true };
    revienta("leer las extensiones de los arriendos", error);
  }
  const porHito = new Map<string, ExtensionVista[]>();
  const ids = new Set<string>();
  for (const e of data ?? []) {
    ids.add(e.id as string);
    if (e.anulado) continue;
    const padre = e.extension_de as string;
    porHito.set(padre, [...(porHito.get(padre) ?? []), {
      id: e.id as string, codigo: e.codigo as string, desde: (e.periodo_desde as string | null) ?? null, hasta: (e.periodo_hasta as string | null) ?? null,
      neto: Number(e.neto ?? 0), estadoTrabajo: (e.estado_trabajo as string | null) ?? null,
    }]);
  }
  for (const xs of porHito.values()) xs.sort((a, b) => (a.desde ?? "").localeCompare(b.desde ?? ""));
  return { porHito, ids, faltaMigracion: false };
}

/** El término que vale para un hito: el último entre el suyo y el de sus extensiones. */
export function terminoEfectivo(hasta: string | null, extensiones: ExtensionVista[] | undefined): string | null {
  return [hasta, ...(extensiones ?? []).map((e) => e.hasta)].filter((x): x is string => !!x).sort().at(-1) ?? null;
}

interface CotizacionArriendo { unidad: UnidadArriendo; lineas: LineaCotizacion[]; general: DescuentoGeneral | null }

async function cotizacionDe(cotizacionId: string | null): Promise<CotizacionArriendo | null> {
  if (!cotizacionId) return null;
  const [{ data: c }, { data: ls }] = await Promise.all([
    supabaseAdmin.from("fin_cotizaciones").select("arriendo_unidad, descuento_general_tipo, descuento_general_valor").eq("id", cotizacionId).maybeSingle(),
    supabaseAdmin.from("fin_cotizacion_lineas").select("producto_id, descripcion, cantidad, unidad, precio_unitario, descuento_pct, exento, meses").eq("cotizacion_id", cotizacionId),
  ]);
  if (!c) return null;
  const tipoDesc = c.descuento_general_tipo as string | null;
  return {
    unidad: c.arriendo_unidad === "dia" ? "dia" : "mes",
    general: (tipoDesc === "pct" || tipoDesc === "monto") && Number(c.descuento_general_valor) > 0 ? { tipo: tipoDesc, valor: Number(c.descuento_general_valor) } : null,
    lineas: (ls ?? []).map((l) => ({
      productoId: (l.producto_id as string | null) ?? null, descripcion: String(l.descripcion ?? ""), cantidad: Number(l.cantidad ?? 0), unidad: (l.unidad as string | null) ?? null,
      precioUnitario: Number(l.precio_unitario ?? 0), descuentoPct: Number(l.descuento_pct ?? 0), exento: Boolean(l.exento), meses: l.meses === null || l.meses === undefined ? null : Number(l.meses),
    })),
  };
}

/** Todo lo que muestra el contador y la ventana de extender, para un hito de arriendo. */
export async function plazoDeHito(hitoId: string): Promise<PlazoVista> {
  const { data: h, error } = await supabaseAdmin.from("fin_hitos").select("*").eq("id", hitoId).maybeSingle();
  revienta("leer el hito", error);
  if (!h) throw new Error("[fin] Ese hito no existe.");
  const [cot, ext] = await Promise.all([cotizacionDe(h.cotizacion_id as string | null), extensionesDeArriendos(h.empresa_id as string)]);
  const padreId = (h.extension_de as string | null | undefined) ?? null;
  let esExtensionDe: PlazoVista["esExtensionDe"] = null;
  if (padreId) {
    const { data: p } = await supabaseAdmin.from("fin_hitos").select("id, codigo").eq("id", padreId).maybeSingle();
    esExtensionDe = p ? { id: p.id as string, codigo: p.codigo as string } : null;
  }
  const cotExt = padreId ? await cotizacionDeExtension(hitoId) : { cotizacion: null, faltaMigracion: false };
  const desde = (h.periodo_desde as string | null) ?? null;
  const hasta = (h.periodo_hasta as string | null) ?? null;
  const unidad = cot?.unidad ?? "mes";
  const plazo = cot ? plazoCotizado(cot.lineas) : null;
  const extensiones = ext.porHito.get(hitoId) ?? [];
  const real = terminoEfectivo(hasta, extensiones);
  const estimadoHasta = !real && desde && plazo ? terminoDePlazo(desde, plazo, unidad) : null;
  const tarifa = cot ? tarifaPorUnidad(cot.lineas, cot.general) : null;
  return {
    hitoId, desde, hasta, hastaEfectivo: real ?? estimadoHasta, estimado: !real && !!estimadoHasta, unidad, plazoCotizado: plazo,
    tarifa: tarifa && tarifa.neto > 0 ? tarifa : null, extensiones, faltaMigracion: ext.faltaMigracion, esExtensionDe,
    cotizacionExtension: cotExt.cotizacion, extensionNeto: Number(h.neto ?? 0), cotizacionExtensionFaltaMigracion: cotExt.faltaMigracion,
  };
}

async function hitoDeArriendoAbierto(ctx: ContextoFin, hitoId: string) {
  const { data: h, error } = await supabaseAdmin.from("fin_hitos").select("*").eq("id", hitoId).maybeSingle();
  revienta("leer el hito", error);
  if (!h || h.empresa_id !== ctx.empresa.id) throw new Error("[fin] Ese hito no existe o es de otra empresa.");
  if (h.tipo !== "arriendo") throw new Error("[fin] Solo un hito de arriendo tiene plazo.");
  if (h.anulado) throw new Error("[fin] El hito está anulado.");
  return h as Record<string, unknown>;
}

/** Corrige a mano el inicio y el término del arriendo (el hito). Queda auditado con las fechas anteriores. */
export async function cambiarFechasArriendo(ctx: ContextoFin, hitoId: string, desde: string | null, hasta: string | null): Promise<void> {
  const h = await hitoDeArriendoAbierto(ctx, hitoId);
  if (h.extension_de) throw new Error("[fin] Este hito es una extensión: sus fechas son las del período extra que se cobra.");
  if (desde && hasta && hasta < desde) throw new Error("[fin] El término no puede ser antes del inicio.");
  const { porHito } = await extensionesDeArriendos(ctx.empresa.id);
  const primera = (porHito.get(hitoId) ?? []).map((e) => e.desde).filter((x): x is string => !!x).sort()[0];
  if (primera && hasta && hasta >= primera) throw new Error(`[fin] El arriendo ya tiene una extensión desde el ${primera.split("-").reverse().join("-")}: el término tiene que ser antes.`);
  const antes = { periodo_desde: h.periodo_desde ?? null, periodo_hasta: h.periodo_hasta ?? null };
  const despues = { periodo_desde: desde, periodo_hasta: hasta };
  if (antes.periodo_desde === desde && antes.periodo_hasta === hasta) return;
  const { error } = await supabaseAdmin.from("fin_hitos").update(despues).eq("id", hitoId);
  revienta("cambiar las fechas del arriendo", error);
  const f = (x: unknown) => (x ? String(x).split("-").reverse().join("-") : "sin fecha");
  await auditar(ctx, "fin_hitos", hitoId, "cambiar fechas del arriendo", `${h.codigo}: inicio ${f(desde)}, término ${f(hasta)}`, { antes, despues });
}

/**
 * Extiende el arriendo hasta `hasta`: crea un hito nuevo con el período extra (desde el día siguiente al término que
 * vale hoy) y el cobro indicado, en la misma cotización, proyecto y OC. El hito queda «en ejecución»: pasa a
 * facturarse cuando se marca terminado o cuando se valida la devolución que cierra el arriendo.
 */
export async function extenderArriendo(ctx: ContextoFin, hitoId: string, hasta: string, neto: number, nota: string | null): Promise<{ id: string; codigo: string }> {
  const h = await hitoDeArriendoAbierto(ctx, hitoId);
  if (h.extension_de) throw new Error("[fin] Este hito ya es una extensión: extiende el arriendo desde su hito original.");
  if (h.estado_trabajo === "terminado") throw new Error("[fin] El arriendo ya terminó: los equipos se devolvieron.");
  const plazo = await plazoDeHito(hitoId);
  if (plazo.faltaMigracion) throw new Error(`[fin] Falta correr la migración ${MIGRACION_EXTENSION} en la base.`);
  if (!plazo.hastaEfectivo) throw new Error("[fin] El arriendo no tiene término. Primero pon sus fechas (botón «Fechas»).");
  const desde = sumarDias(plazo.hastaEfectivo, 1);
  if (hasta < desde) throw new Error(`[fin] La nueva fecha tiene que ser desde el ${desde.split("-").reverse().join("-")}: antes ya está cubierto.`);
  if (!Number.isFinite(neto) || neto <= 0 || Math.round(neto) !== neto) throw new Error("[fin] Indica el monto neto de la extensión, en pesos.");
  // El exento, en la misma proporción que la tarifa de la cotización.
  const sugerido = plazo.tarifa ? cobroExtension(desde, hasta, plazo.unidad, plazo.tarifa) : null;
  const exento = sugerido && sugerido.neto > 0 ? Math.min(neto, Math.round((neto * sugerido.exento) / sugerido.neto)) : 0;
  const f = (x: string) => x.split("-").reverse().join("-");
  const codigo = await siguienteNumero(ctx.empresa.id, "hito", "V", 4);
  const { data: hermanos } = await supabaseAdmin.from("fin_hitos").select("orden").eq("cotizacion_id", h.cotizacion_id as string);
  const orden = Math.max(0, ...(hermanos ?? []).map((x) => Number(x.orden ?? 0))) + 1;
  const { data, error } = await supabaseAdmin.from("fin_hitos").insert({
    empresa_id: ctx.empresa.id, codigo, cotizacion_id: h.cotizacion_id, cliente_id: h.cliente_id, proyecto_id: h.proyecto_id,
    descripcion: nota ? `${h.descripcion} · ${nota}` : h.descripcion, tipo: "arriendo", periodo: `Extensión ${f(desde)} al ${f(hasta)}`,
    periodo_desde: desde, periodo_hasta: hasta, fecha_aceptacion: ctx.hoy, neto, exento,
    oc_cliente_numero: h.oc_cliente_numero ?? null, oc_cliente_fecha: h.oc_cliente_fecha ?? null, estado_trabajo: "en_curso",
    requiere_edp: h.requiere_edp ?? false, requiere_hes: h.requiere_hes ?? false, condicion_pago_dias: h.condicion_pago_dias ?? null,
    orden, creado_por: ctx.usuario.correo, extension_de: hitoId,
  }).select("id").single();
  revienta("crear el hito de la extensión", error);
  const id = data!.id as string;
  await auditar(ctx, "fin_hitos", id, "extender arriendo", `${codigo} extiende ${h.codigo} del ${f(desde)} al ${f(hasta)} por $${neto.toLocaleString("es-CL")} neto${sugerido ? ` (sugerido ${sugerido.neto.toLocaleString("es-CL")}: ${sugerido.detalle})` : ""}`);
  await registrarEvento(ctx, "arriendo_extendido", "hito", id, { de: hitoId, desde, hasta, neto });
  return { id, codigo };
}

/** Al cerrar el arriendo (devolución validada), sus extensiones abiertas terminan y quedan para facturar. */
export async function terminarExtensiones(ctx: ContextoFin, hitoId: string): Promise<void> {
  const { porHito, faltaMigracion } = await extensionesDeArriendos(ctx.empresa.id);
  if (faltaMigracion) return;
  for (const e of porHito.get(hitoId) ?? []) {
    if (e.estadoTrabajo === "terminado") continue;
    await supabaseAdmin.from("fin_hitos").update({ estado_trabajo: "terminado" }).eq("id", e.id);
    await registrarEvento(ctx, "hito_terminado", "hito", e.id);
  }
}
