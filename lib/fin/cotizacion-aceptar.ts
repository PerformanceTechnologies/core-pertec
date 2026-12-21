import "server-only";
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "../supabase-admin";
import { RUTA_FIN, RUTA_LEADS, auditar, exigirDeEmpresa, fechaValida, montoDe, registrarEvento, revienta, siguienteNumero, type ContextoFin } from "./datos";
import { generarHitos, peso } from "./reglas";

// Aceptar una cotización: crea el proyecto si hace falta y los hitos, y la oportunidad pasa a Ganada. Lo usan el botón
// «Aceptar y generar hitos» del Core (acciones-ventas.ts) y el cliente desde el enlace del correo (cotizacion-enlace.ts).
// Movido tal cual desde aceptarCotizacionAction: la lógica no cambió.

export type ResultadoAceptar = { ok: true; id?: string } | { ok: false; error: string };

const refrescar = () => {
  revalidatePath(RUTA_FIN, "layout");
  revalidatePath(RUTA_LEADS, "layout");
};
const texto = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").replace(/\s+/g, " ").trim().slice(0, max) || null;
const uuid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/.test(v) ? v : null);
const ahora = () => new Date().toISOString();

/**
 * Aceptar: fecha, evidencia (opcional), N° OC del cliente (decide el camino con OC o sin OC) y el
 * generador de hitos. Crea el proyecto si hace falta y los hitos; la oportunidad pasa a Ganada.
 * `ctx` es quien acepta (en el Core, la sesión; desde el enlace, quien envió la cotización).
 */
export async function aceptarCotizacionCon(ctx: ContextoFin, id: string, fd: FormData): Promise<ResultadoAceptar> {
  const c = await exigirDeEmpresa("fin_cotizaciones", id, ctx.empresa.id);
  if (c.historica) return { ok: false, error: "Es una cotización histórica traída de Odoo: solo se consulta." };
  if (!["borrador", "enviada"].includes(String(c.estado))) return { ok: false, error: "Esta cotización ya no se puede aceptar." };
  const fecha = fechaValida(fd.get("fechaAceptacion"));
  if (!fecha) return { ok: false, error: "Indica la fecha de aceptación." };
  const oc = texto(fd, "ocCliente", 60);
  if (c.extension_hito_id) return aceptarExtension(ctx, c, fecha, oc);
  const neto = Number(c.neto);
  // La parte exenta se reparte entre los hitos en proporción a su neto (el último se lleva el redondeo).
  const exentoCot = Math.max(0, Math.min(neto, Number(c.exento ?? 0)));

  // Si la cotización ya tiene hitos (se devolvió a borrador para corregirla), no se crean otros: se confirman los que
  // hay con la fecha y la OC de ahora, y, cuando es uno solo y sin factura, se ajusta su monto a la cotización.
  const { data: existentes, error: ee } = await supabaseAdmin.from("fin_hitos").select("id, proyecto_id, neto").eq("cotizacion_id", id).eq("empresa_id", ctx.empresa.id).eq("anulado", false);
  revienta("revisar los hitos de la cotización", ee);
  if (existentes && existentes.length > 0) {
    const proyectoExistente = (existentes[0].proyecto_id as string | null) ?? (c.proyecto_id as string | null);
    for (const h of existentes) {
      const cambio: Record<string, unknown> = { fecha_aceptacion: fecha, ...(oc ? { oc_cliente_numero: oc, oc_cliente_fecha: fecha } : {}) };
      if (existentes.length === 1 && Number(h.neto) !== neto) {
        const { data: docs } = await supabaseAdmin.from("fin_documento_hitos").select("hito_id").eq("hito_id", h.id as string).limit(1);
        if (!docs || docs.length === 0) { cambio.neto = neto; cambio.exento = exentoCot; }
      }
      const { error: eu } = await supabaseAdmin.from("fin_hitos").update(cambio).eq("id", h.id as string);
      revienta("confirmar el hito", eu);
    }
    const { error: ec } = await supabaseAdmin.from("fin_cotizaciones").update({ estado: "aceptada", fecha_aceptacion: fecha, oc_cliente_numero: oc, proyecto_id: proyectoExistente, actualizado_en: ahora() }).eq("id", id);
    revienta("aceptar la cotización", ec);
    if (c.oportunidad_id) {
      await supabaseAdmin.from("fin_oportunidades").update({ etapa: "ganada", probabilidad: 100, proyecto_id: proyectoExistente, actualizado_en: ahora() }).eq("id", c.oportunidad_id as string);
    }
    await auditar(ctx, "fin_cotizaciones", id, "aceptar", `Aceptada de nuevo el ${fecha}: se mantienen los ${existentes.length} hito(s) que ya tenía${oc ? `, OC ${oc}` : ""}`);
    await registrarEvento(ctx, "cotizacion_aceptada", "cotizacion", id, { hitos: 0, reaceptada: true, neto });
    refrescar();
    return { ok: true, id: proyectoExistente ?? undefined };
  }

  let proyectoId = uuid(fd.get("proyectoId")) ?? (c.proyecto_id as string | null);
  if (!proyectoId) {
    let nombre = texto(fd, "nombreProyecto", 120) ?? String(c.titulo);
    const tipoProyecto = String(fd.get("tipoProyecto") ?? (c.tipo === "arriendo" ? "arriendo" : c.tipo === "venta" ? "venta" : "contrato"));
    if (tipoProyecto === "spot" && !/^spot\s*-/i.test(nombre)) nombre = `Spot - ${nombre}`;
    const codigo = await siguienteNumero(ctx.empresa.id, "proyecto", "PRY", 4);
    const { data, error } = await supabaseAdmin
      .from("fin_proyectos")
      .insert({ empresa_id: ctx.empresa.id, codigo, nombre, tipo: ["contrato", "spot", "arriendo", "venta", "interno"].includes(tipoProyecto) ? tipoProyecto : "contrato", mandante_id: c.cliente_id, creado_por: ctx.usuario.correo })
      .select("id")
      .single();
    revienta("crear el proyecto", error);
    proyectoId = data!.id;
  }

  const modo = String(fd.get("modo") ?? "unica");
  const generados =
    modo === "partes"
      ? generarHitos({ tipo: "partes", partes: Number(fd.get("partes")) || 2 }, neto)
      : modo === "mensual"
        ? generarHitos(
            {
              tipo: "mensual", desde: fechaValida(fd.get("desde")) ?? fecha, hasta: fechaValida(fd.get("hasta")) ?? fecha,
              prefijo: c.tipo === "arriendo" ? "Arriendo" : "EDP", montoMensual: montoDe(fd.get("montoMensual")) ?? undefined,
            },
            neto,
          )
        : generarHitos({ tipo: "unica" }, neto);
  if (generados.length === 0) return { ok: false, error: "El rango de meses no genera ningún hito." };

  const filas = [];
  let exentoRepartido = 0;
  for (const [i, g] of generados.entries()) {
    const exento = i === generados.length - 1 ? exentoCot - exentoRepartido : neto > 0 ? peso((g.neto * exentoCot) / neto) : 0;
    exentoRepartido += exento;
    filas.push({
      empresa_id: ctx.empresa.id, codigo: await siguienteNumero(ctx.empresa.id, "hito", "V", 4), cotizacion_id: id, cliente_id: c.cliente_id, proyecto_id: proyectoId,
      descripcion: String(c.titulo), tipo: c.tipo, periodo: g.periodo, periodo_desde: g.periodoDesde, periodo_hasta: g.periodoHasta, fecha_aceptacion: fecha,
      neto: g.neto, exento: Math.max(0, Math.min(g.neto, exento)), oc_cliente_numero: oc, oc_cliente_fecha: oc ? fecha : null, estado_trabajo: i === 0 && modo === "mensual" && g.periodoDesde && g.periodoDesde <= ctx.hoy ? "en_curso" : "pendiente",
      requiere_edp: c.requiere_edp, requiere_hes: c.requiere_hes, condicion_pago_dias: c.condicion_pago_dias, orden: i, creado_por: ctx.usuario.correo,
    });
  }
  const { error: eh } = await supabaseAdmin.from("fin_hitos").insert(filas);
  revienta("crear los hitos", eh);
  const { error } = await supabaseAdmin
    .from("fin_cotizaciones")
    .update({ estado: "aceptada", fecha_aceptacion: fecha, oc_cliente_numero: oc, proyecto_id: proyectoId, actualizado_en: ahora() })
    .eq("id", id);
  revienta("aceptar la cotización", error);
  if (c.oportunidad_id) {
    await supabaseAdmin.from("fin_oportunidades").update({ etapa: "ganada", probabilidad: 100, proyecto_id: proyectoId, actualizado_en: ahora() }).eq("id", c.oportunidad_id as string);
  }
  await auditar(ctx, "fin_cotizaciones", id, "aceptar", `Aceptada el ${fecha}: ${filas.length} hito(s)${oc ? `, OC ${oc}` : ", sin OC"}`);
  await registrarEvento(ctx, "cotizacion_aceptada", "cotizacion", id, { hitos: filas.length, neto });
  refrescar();
  return { ok: true, id: proyectoId ?? undefined };
}

/**
 * Aceptar la cotización de una extensión de arriendo: no crea proyecto ni hitos. Confirma el hito de la extensión
 * (que ya existe) y, si el cliente trae una OC nueva, la guarda en él; sin OC se sigue con la del arriendo original,
 * así no se duplica. Si el monto de la cotización cambió desde que se creó y el hito aún no tiene factura, el hito
 * toma el monto de la cotización.
 */
async function aceptarExtension(ctx: ContextoFin, c: Record<string, unknown>, fecha: string, oc: string | null): Promise<ResultadoAceptar> {
  const { data: h, error } = await supabaseAdmin.from("fin_hitos").select("*").eq("id", c.extension_hito_id as string).eq("empresa_id", ctx.empresa.id).maybeSingle();
  revienta("leer el hito de la extensión", error);
  if (!h || h.anulado) return { ok: false, error: "El hito de la extensión ya no existe o está anulado." };
  const { data: docs, error: ed } = await supabaseAdmin.from("fin_documento_hitos").select("hito_id").eq("hito_id", h.id as string).limit(1);
  revienta("revisar las facturas del hito", ed);
  const facturado = (docs ?? []).length > 0;
  const netoCot = Number(c.neto);
  const cambio: Record<string, unknown> = { fecha_aceptacion: fecha, actualizado_por: ctx.usuario.correo, actualizado_en: ahora() };
  if (oc) Object.assign(cambio, { oc_cliente_numero: oc, oc_cliente_fecha: fecha });
  const cambiaMonto = !facturado && netoCot > 0 && netoCot !== Number(h.neto);
  if (cambiaMonto) Object.assign(cambio, { neto: netoCot, exento: Math.max(0, Math.min(netoCot, Number(c.exento ?? 0))) });
  const { error: eh } = await supabaseAdmin.from("fin_hitos").update(cambio).eq("id", h.id as string);
  revienta("actualizar el hito de la extensión", eh);
  const ocFinal = oc ?? ((h.oc_cliente_numero as string | null) ?? null);
  const { error: ec } = await supabaseAdmin
    .from("fin_cotizaciones")
    .update({ estado: "aceptada", fecha_aceptacion: fecha, oc_cliente_numero: ocFinal, proyecto_id: (c.proyecto_id as string | null) ?? (h.proyecto_id as string | null), actualizado_en: ahora() })
    .eq("id", c.id as string);
  revienta("aceptar la cotización de la extensión", ec);
  await auditar(ctx, "fin_cotizaciones", c.id as string, "aceptar", `Extensión aceptada el ${fecha}: hito ${h.codigo}${oc ? `, OC nueva ${oc}` : ocFinal ? `, con la OC ${ocFinal} del arriendo` : ", sin OC"}${cambiaMonto ? `, monto del hito ajustado a la cotización` : ""}`);
  await registrarEvento(ctx, "cotizacion_aceptada", "cotizacion", c.id as string, { hitos: 0, extension: h.codigo, neto: netoCot });
  refrescar();
  return { ok: true, id: (h.proyecto_id as string | null) ?? undefined };
}
