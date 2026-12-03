import "server-only";
import { supabaseAdmin } from "../supabase-admin";
import { auditar, cargarVista, clasificacionHeredada, conciliarConMovimiento, periodoCerrado, registrarEvento, revienta, siguienteNumero, type ContextoFin } from "./datos";
import { documentosParaCalce, etiquetaDoc, motivoParaNoAplicar, movimientosParaCalce, sugerenciasDeAbonos } from "./conciliacion-auto";

// -----------------------------------------------------------------------------
//  Conciliar abonos del banco con las facturas que pagan (lo que la bandeja del banco ofrece de un clic y en bloque).
//  La regla de qué calza vive en conciliacion-auto.ts. Acá solo se APLICA, y solo lo que el motor propone hoy:
//  aunque el navegador mande otra cosa, la acción vuelve a calzar con los datos de ahora y descarta lo que ya no coincide.
//
//  Un calce aplicado hace lo mismo que «Es un cobro de…» y «Cobra facturas por conciliar…» a mano: crea el cobro con
//  su aplicación a cada factura, lo liga al movimiento del banco y, si la factura estaba «por conciliar», le quita esa marca.
//  Cada tanda queda en la auditoría («conciliar_lote») con lo de antes, para poder deshacerla. La tanda se anota aunque
//  algo falle a medias: lo que ya se aplicó siempre se puede deshacer.
// -----------------------------------------------------------------------------

export interface PedidoConciliar {
  movimientoId: string;
  documentoIds: string[];
}

export interface ResultadoConciliar {
  aplicados: number;
  omitidos: number;
  /** Por qué se omitieron (sin repetir). */
  motivos: string[];
  loteId: string | null;
}

/** Cómo estaba la clasificación del movimiento antes de conciliarlo (para devolverla al deshacer). */
export interface AntesMovimiento {
  id: string;
  categoriaId: string | null;
  subcategoriaId: string | null;
  clasificadoPor: string | null;
  proyectoId: string | null;
  tieneRespaldo: boolean;
  reglaId: string | null;
  iaResultado: string | null;
}

interface Hecho {
  movimientoId: string;
  cobroId: string;
  documentoIds: string[];
  /** Las que estaban «por conciliar»: al deshacer vuelven a estarlo. */
  porConciliarIds: string[];
  antes: AntesMovimiento;
}

/** Concilia los abonos pedidos con sus facturas, si todavía calzan exacto. Registra una tanda para poder deshacerla. */
export async function conciliarAbonos(ctx: ContextoFin, pedidos: PedidoConciliar[]): Promise<ResultadoConciliar> {
  const vista = await cargarVista();
  const movs = movimientosParaCalce(vista.movimientos);
  const docs = documentosParaCalce(vista.documentos);
  const hoy = new Map(sugerenciasDeAbonos(movs, docs).map((s) => [s.movimientoId, s]));
  const movPorId = new Map(movs.map((m) => [m.id, m]));
  const docPorId = new Map(docs.map((d) => [d.id, d]));
  const documentoCompleto = new Map(vista.documentos.map((d) => [d.id, d]));

  const hechos: Hecho[] = [];
  const motivos = new Set<string>();
  let omitidos = 0;
  const omitir = (porQue: string) => {
    omitidos++;
    motivos.add(porQue);
  };

  const aplicarPedido = async (p: PedidoConciliar): Promise<void> => {
    const sugerida = hoy.get(p.movimientoId);
    const mov = movPorId.get(p.movimientoId);
    if (!sugerida || !mov || [...new Set(p.documentoIds)].sort().join() !== [...sugerida.documentoIds].sort().join()) return omitir("ya no calza igual (alguien lo cambió)");
    const delCalce = sugerida.documentoIds.map((id) => docPorId.get(id)).filter((d): d is NonNullable<typeof d> => Boolean(d));
    const malo = delCalce.length !== sugerida.documentoIds.length ? "falta una factura" : motivoParaNoAplicar(mov, delCalce);
    if (malo) return omitir(malo);
    // La vista puede tener unos segundos: se revisa en la base que nadie ligó este movimiento mientras tanto.
    const { data: ya, error: eYa } = await supabaseAdmin.from("fin_conciliaciones").select("id").eq("empresa_id", ctx.empresa.id).eq("movimiento_id", mov.id).limit(1);
    revienta("revisar el movimiento", eYa);
    if (ya?.length) return omitir("el movimiento ya está ligado");
    const cerrado = await periodoCerrado(ctx.empresa.id, mov.fecha);
    if (cerrado) return omitir(cerrado);

    const { data: fila } = await supabaseAdmin
      .from("fin_movimientos")
      .select("id, cuenta_id, categoria_id, subcategoria_id, clasificado_por, proyecto_id, tiene_respaldo, regla_id, ia_resultado")
      .eq("id", mov.id)
      .eq("empresa_id", ctx.empresa.id)
      .maybeSingle();
    if (!fila) return omitir("el movimiento ya no existe");
    const antes: AntesMovimiento = {
      id: mov.id, categoriaId: fila.categoria_id ?? null, subcategoriaId: fila.subcategoria_id ?? null, clasificadoPor: fila.clasificado_por ?? null,
      proyectoId: fila.proyecto_id ?? null, tieneRespaldo: Boolean(fila.tiene_respaldo), reglaId: fila.regla_id ?? null, iaResultado: fila.ia_resultado ?? null,
    };

    const aplicaciones = delCalce.map((d) => ({ documentoId: d.id, monto: Math.round(d.pendiente) }));
    const monto = aplicaciones.reduce((s, a) => s + a.monto, 0);
    const clienteId = documentoCompleto.get(delCalce[0].id)?.contraparteId ?? null;
    const numero = await siguienteNumero(ctx.empresa.id, "cobro", "COB");
    const { data: cobro, error: eCobro } = await supabaseAdmin
      .from("fin_cobros")
      .insert({
        empresa_id: ctx.empresa.id, numero, cliente_id: clienteId, fecha: mov.fecha, monto, medio: "transferencia", cuenta_id: fila.cuenta_id ?? null, movimiento_id: mov.id,
        referencia: `Conciliado desde el banco: ${delCalce.map(etiquetaDoc).join(", ")}`.slice(0, 200), creado_por: ctx.usuario.correo,
      })
      .select("id")
      .single();
    revienta("registrar el cobro", eCobro);
    const cobroId = cobro!.id as string;
    const { error: eApl } = await supabaseAdmin.from("fin_cobro_aplicaciones").insert(aplicaciones.map((a) => ({ cobro_id: cobroId, documento_id: a.documentoId, monto: a.monto })));
    if (eApl) {
      // Sin sus aplicaciones el cobro no sirve: se retira para no dejar nada a medias.
      await supabaseAdmin.from("fin_cobros").delete().eq("id", cobroId);
      revienta("aplicar el cobro a las facturas", eApl);
    }
    await conciliarConMovimiento(ctx.empresa.id, mov.id, "cobro", cobroId, Math.abs(mov.monto), clasificacionHeredada(vista, "cobro", cobroId, aplicaciones));
    const porConciliarIds = delCalce.filter((d) => d.porConciliar).map((d) => d.id);
    // Desde acá el cobro ya existe y está ligado: se anota en la tanda ANTES de seguir, para poder deshacerlo aunque algo falle después.
    hechos.push({ movimientoId: mov.id, cobroId, documentoIds: delCalce.map((d) => d.id), porConciliarIds, antes });
    if (porConciliarIds.length) {
      const { error } = await supabaseAdmin.from("fin_documentos").update({ por_conciliar: false }).in("id", porConciliarIds).eq("empresa_id", ctx.empresa.id);
      revienta("quitar «por conciliar»", error);
    }
    await auditar(ctx, "fin_cobros", cobroId, "crear", `Cobro ${numero} por ${monto}, conciliado desde el banco con ${delCalce.map(etiquetaDoc).join(", ")}`);
    await registrarEvento(ctx, "cobro_registrado", "cobro", cobroId, { monto });
  };

  let loteId: string | null = null;
  try {
    for (const p of pedidos) await aplicarPedido(p);
  } finally {
    if (hechos.length) {
      const { data, error } = await supabaseAdmin
        .from("fin_auditoria")
        .insert({
          empresa_id: ctx.empresa.id, tabla: "fin_cobros", registro_id: null, accion: "conciliar_lote", usuario: ctx.usuario.correo,
          detalle: `${hechos.length} abono(s) conciliado(s) con sus facturas desde el banco`,
          antes: { movs: hechos.map((h) => h.antes) },
          despues: { items: hechos.map((h) => ({ movimientoId: h.movimientoId, cobroId: h.cobroId, documentoIds: h.documentoIds, porConciliarIds: h.porConciliarIds })) },
        })
        .select("id")
        .single();
      if (error) console.warn("[fin] auditoría del lote de conciliación:", error.message);
      loteId = (data?.id as string | undefined) ?? null;
    }
  }
  return { aplicados: hechos.length, omitidos, motivos: [...motivos], loteId };
}

/**
 * Devuelve al movimiento la clasificación de antes de conciliarlo. Solo si sigue como la dejó la conciliación (heredada):
 * lo que alguien cambió a mano se respeta. Si la conciliación no cambió la clasificación (el movimiento ya era manual, o no
 * había categoría que heredar), igual se quita el respaldo que ella puso.
 */
export async function restaurarMovimiento(empresaId: string, a: AntesMovimiento): Promise<void> {
  await supabaseAdmin
    .from("fin_movimientos")
    .update({
      categoria_id: a.categoriaId, subcategoria_id: a.subcategoriaId, clasificado_por: a.clasificadoPor, proyecto_id: a.proyectoId, tiene_respaldo: a.tieneRespaldo,
      regla_id: a.reglaId, ia_resultado: a.iaResultado, actualizado_en: new Date().toISOString(),
    })
    .eq("id", a.id)
    .eq("empresa_id", empresaId)
    .eq("clasificado_por", "heredado");
  if (!a.tieneRespaldo) {
    await supabaseAdmin
      .from("fin_movimientos")
      .update({ tiene_respaldo: false, actualizado_en: new Date().toISOString() })
      .eq("id", a.id)
      .eq("empresa_id", empresaId)
      .or("clasificado_por.is.null,clasificado_por.neq.heredado");
  }
}

/**
 * Deshace una tanda: cada cobro se anula y suelta su movimiento del banco, las facturas que estaban «por conciliar»
 * vuelven a estarlo, y el movimiento recupera la clasificación de antes (solo si sigue como la dejó la conciliación).
 * Lo que cambió después a mano o está en un período cerrado no se toca: se informa cuántos quedaron así.
 */
export async function deshacerConciliacion(ctx: ContextoFin, loteId: string): Promise<{ revertidos: number; omitidos: number }> {
  const { data: lote } = await supabaseAdmin.from("fin_auditoria").select("id, antes, despues").eq("id", loteId).eq("empresa_id", ctx.empresa.id).eq("accion", "conciliar_lote").maybeSingle();
  if (!lote) throw new Error("[fin] Esa conciliación no existe.");
  const { data: ya } = await supabaseAdmin.from("fin_auditoria").select("id").eq("empresa_id", ctx.empresa.id).eq("accion", "deshacer_conciliar_lote").eq("registro_id", loteId).limit(1);
  if (ya?.length) throw new Error("[fin] Esa conciliación ya se deshizo.");

  type Item = { movimientoId: string; cobroId: string; documentoIds: string[]; porConciliarIds: string[] };
  const items = (lote.despues as { items?: Item[] } | null)?.items ?? [];
  const antes = new Map(((lote.antes as { movs?: AntesMovimiento[] } | null)?.movs ?? []).map((m) => [m.id, m]));
  let revertidos = 0;
  for (const it of items) {
    const { data: cobro } = await supabaseAdmin.from("fin_cobros").select("id, estado, fecha, numero").eq("id", it.cobroId).eq("empresa_id", ctx.empresa.id).maybeSingle();
    if (!cobro || cobro.estado === "anulado") continue;
    if (await periodoCerrado(ctx.empresa.id, String(cobro.fecha ?? ""))) continue;
    const { error: eAnular } = await supabaseAdmin.from("fin_cobros").update({ estado: "anulado" }).eq("id", it.cobroId).eq("empresa_id", ctx.empresa.id);
    revienta("anular el cobro", eAnular);
    await supabaseAdmin.from("fin_conciliaciones").delete().eq("empresa_id", ctx.empresa.id).eq("entidad_tipo", "cobro").eq("entidad_id", it.cobroId);
    if (it.porConciliarIds?.length) await supabaseAdmin.from("fin_documentos").update({ por_conciliar: true }).in("id", it.porConciliarIds).eq("empresa_id", ctx.empresa.id);
    const a = antes.get(it.movimientoId);
    if (a) await restaurarMovimiento(ctx.empresa.id, a);
    await auditar(ctx, "fin_cobros", it.cobroId, "anular", `Cobro ${cobro.numero} anulado al deshacer la conciliación`);
    revertidos++;
  }
  await supabaseAdmin.from("fin_auditoria").insert({
    empresa_id: ctx.empresa.id, tabla: "fin_cobros", registro_id: loteId, accion: "deshacer_conciliar_lote", usuario: ctx.usuario.correo,
    detalle: `Deshecha la conciliación de ${items.length} abono(s): ${revertidos} volvieron a estar sin ligar`,
  });
  return { revertidos, omitidos: items.length - revertidos };
}

export interface ConciliacionEnLote {
  id: string;
  abonos: number;
  usuario: string | null;
  creadoEn: string;
}

/** La última tanda de conciliaciones de la empresa, si fue en los últimos 7 días y no se deshizo. */
export async function ultimaConciliacionEnLote(empresaId: string): Promise<ConciliacionEnLote | null> {
  const desde = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const { data } = await supabaseAdmin
    .from("fin_auditoria")
    .select("id, usuario, creado_en, despues")
    .eq("empresa_id", empresaId)
    .eq("accion", "conciliar_lote")
    .gte("creado_en", desde)
    .order("creado_en", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const { data: deshecho } = await supabaseAdmin.from("fin_auditoria").select("id").eq("empresa_id", empresaId).eq("accion", "deshacer_conciliar_lote").eq("registro_id", data.id).limit(1);
  if (deshecho?.length) return null;
  const abonos = ((data.despues as { items?: unknown[] } | null)?.items ?? []).length;
  return abonos ? { id: data.id as string, abonos, usuario: (data.usuario as string | null) ?? null, creadoEn: data.creado_en as string } : null;
}
