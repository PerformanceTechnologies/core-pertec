import "server-only";
import { supabaseAdmin } from "../supabase-admin";
import { auditar, cargarVista, clasificacionHeredada, conciliarConMovimiento, periodoCerrado, registrarEvento, revienta, siguienteNumero, type ContextoFin } from "./datos";
import { documentosParaCalce, etiquetaDoc, motivoParaNoAplicar, movimientosParaCalce, resolverPagoProgramado, sugerenciasDeCargos } from "./conciliacion-auto";
import { sugerenciasDeCargosPorNombre } from "./calce-por-nombre";
import { restaurarMovimiento, type AntesMovimiento, type PedidoConciliar, type ResultadoConciliar } from "./conciliar-abonos";

// -----------------------------------------------------------------------------
//  Conciliar cargos del banco con las facturas RECIBIDAS que pagan (lo mismo que conciliar-abonos.ts, del lado de las compras).
//  La regla de qué calza vive en conciliacion-auto.ts. Acá solo se APLICA, y solo lo que el motor propone hoy: aunque el
//  navegador mande otra cosa, la acción vuelve a calzar con los datos de ahora y descarta lo que ya no coincide.
//
//  Un calce aplicado hace lo mismo que «Paga facturas por conciliar…» a mano: crea el pago (ya pagado) con su aplicación a cada
//  factura, lo liga al cargo del banco y, si la factura estaba «por conciliar», le quita esa marca. Si la factura ya tenía un
//  pago PROGRAMADO que cubre justo esas facturas y ese monto, no se crea otro: ese pago se marca pagado y se liga al cargo
//  (si no, quedaría un pago programado duplicado esperando a que alguien pague dos veces). Si el pago programado no calza igual,
//  el cargo no se concilia solo.
//  Cada tanda queda en la auditoría («conciliar_lote_pagos») con lo de antes, para poder deshacerla. La tanda se anota aunque
//  algo falle a medias: lo que ya se aplicó siempre se puede deshacer.
// -----------------------------------------------------------------------------

/** Cómo estaba un pago programado antes de ligarlo al cargo (para devolverlo al deshacer). */
interface AntesPago {
  fechaPago: string | null;
  cuentaId: string | null;
  referencia?: string | null;
}

interface Hecho {
  movimientoId: string;
  pagoId: string;
  /** «nuevo»: el pago nació con la conciliación (al deshacer se anula). «liga»: ya existía, programado (al deshacer vuelve a estarlo). */
  modo: "nuevo" | "liga";
  documentoIds: string[];
  /** Las que estaban «por conciliar»: al deshacer vuelven a estarlo. */
  porConciliarIds: string[];
  antes: AntesMovimiento;
  antesPago: AntesPago | null;
}

/** Concilia los cargos pedidos con sus facturas recibidas, si todavía calzan exacto. Registra una tanda para poder deshacerla. */
export async function conciliarCargos(ctx: ContextoFin, pedidos: PedidoConciliar[]): Promise<ResultadoConciliar> {
  const vista = await cargarVista();
  const movs = movimientosParaCalce(vista.movimientos);
  const docs = documentosParaCalce(vista.documentos);
  // Lo que el motor propone hoy: por RUT y, para los cargos sin RUT, por el nombre del proveedor en la glosa.
  const porRut = sugerenciasDeCargos(movs, docs);
  const porNombre = sugerenciasDeCargosPorNombre(movs, docs, new Set(porRut.flatMap((s) => s.documentoIds)));
  const hoy = new Map([...porRut, ...porNombre].map((s) => [s.movimientoId, s]));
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
    const monto = delCalce.reduce((s, d) => s + Math.round(d.pendiente), 0);
    // ¿Alguna ya tiene un pago programado? Si cubre justo esto se liga ese; si no calza igual, lo decide una persona.
    const pagoExistente = resolverPagoProgramado(delCalce, mov.monto, vista.pagos);
    if (pagoExistente.tipo === "choca") return omitir(`una de las facturas ya tiene el pago programado ${pagoExistente.numero} que no calza igual con el cargo: lígalo a mano`);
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
    const porConciliarIds = delCalce.filter((d) => d.porConciliar).map((d) => d.id);
    const textoFacturas = delCalce.map(etiquetaDoc).join(", ");

    let pagoId: string;
    let numero: string;
    let modo: Hecho["modo"];
    let antesPago: AntesPago | null = null;
    if (pagoExistente.tipo === "liga") {
      // El pago programado de estas facturas: se marca pagado con la fecha del banco y se liga al cargo.
      const { data: previo } = await supabaseAdmin.from("fin_pagos").select("id, estado, fecha_pago, cuenta_id, movimiento_id").eq("id", pagoExistente.pagoId).eq("empresa_id", ctx.empresa.id).maybeSingle();
      if (!previo || previo.estado !== "programado" || previo.movimiento_id) return omitir(`el pago ${pagoExistente.numero} ya no está programado`);
      antesPago = { fechaPago: (previo.fecha_pago as string | null) ?? null, cuentaId: (previo.cuenta_id as string | null) ?? null };
      const { data: tocado, error: ePago } = await supabaseAdmin
        .from("fin_pagos")
        .update({ estado: "pagado", fecha_pago: mov.fecha, cuenta_id: fila.cuenta_id ?? null, movimiento_id: mov.id })
        .eq("id", pagoExistente.pagoId)
        .eq("empresa_id", ctx.empresa.id)
        .eq("estado", "programado")
        .select("id");
      revienta("marcar el pago", ePago);
      if (!tocado?.length) return omitir(`el pago ${pagoExistente.numero} ya no está programado`);
      pagoId = pagoExistente.pagoId;
      numero = pagoExistente.numero;
      modo = "liga";
    } else {
      const proveedorId = documentoCompleto.get(delCalce[0].id)?.contraparteId ?? null;
      numero = await siguienteNumero(ctx.empresa.id, "pago", "PAG");
      const { data: pago, error: ePago } = await supabaseAdmin
        .from("fin_pagos")
        .insert({
          empresa_id: ctx.empresa.id, numero, proveedor_id: proveedorId, fecha_programada: mov.fecha, fecha_pago: mov.fecha, monto, estado: "pagado", cuenta_id: fila.cuenta_id ?? null,
          movimiento_id: mov.id, medio: "transferencia", referencia: `Conciliado desde el banco: ${textoFacturas}`.slice(0, 200), creado_por: ctx.usuario.correo,
        })
        .select("id")
        .single();
      revienta("registrar el pago", ePago);
      pagoId = pago!.id as string;
      const { error: eApl } = await supabaseAdmin.from("fin_pago_aplicaciones").insert(aplicaciones.map((a) => ({ pago_id: pagoId, documento_id: a.documentoId, monto: a.monto })));
      if (eApl) {
        // Sin sus aplicaciones el pago no sirve: se retira para no dejar nada a medias.
        await supabaseAdmin.from("fin_pagos").delete().eq("id", pagoId);
        revienta("aplicar el pago a las facturas", eApl);
      }
      modo = "nuevo";
    }

    await conciliarConMovimiento(ctx.empresa.id, mov.id, "pago", pagoId, Math.abs(mov.monto), clasificacionHeredada(vista, "pago", pagoId, aplicaciones));
    // Desde acá el pago ya existe y está ligado: se anota en la tanda ANTES de seguir, para poder deshacerlo aunque algo falle después.
    hechos.push({ movimientoId: mov.id, pagoId, modo, documentoIds: delCalce.map((d) => d.id), porConciliarIds, antes, antesPago });
    if (porConciliarIds.length) {
      const { error } = await supabaseAdmin.from("fin_documentos").update({ por_conciliar: false }).in("id", porConciliarIds).eq("empresa_id", ctx.empresa.id);
      revienta("quitar «por conciliar»", error);
    }
    await auditar(ctx, "fin_pagos", pagoId, modo === "liga" ? "pagar" : "crear", `Pago ${numero} por ${monto}, conciliado desde el banco con ${textoFacturas}${modo === "liga" ? " (era un pago programado)" : ""}`);
    await registrarEvento(ctx, "pago_registrado", "pago", pagoId, { monto });
  };

  let loteId: string | null = null;
  try {
    for (const p of pedidos) await aplicarPedido(p);
  } finally {
    if (hechos.length) {
      const { data, error } = await supabaseAdmin
        .from("fin_auditoria")
        .insert({
          empresa_id: ctx.empresa.id, tabla: "fin_pagos", registro_id: null, accion: "conciliar_lote_pagos", usuario: ctx.usuario.correo,
          detalle: `${hechos.length} cargo(s) conciliado(s) con sus facturas recibidas desde el banco`,
          antes: { movs: hechos.map((h) => h.antes) },
          despues: { items: hechos.map((h) => ({ movimientoId: h.movimientoId, pagoId: h.pagoId, modo: h.modo, documentoIds: h.documentoIds, porConciliarIds: h.porConciliarIds, antesPago: h.antesPago })) },
        })
        .select("id")
        .single();
      if (error) console.warn("[fin] auditoría del lote de conciliación de cargos:", error.message);
      loteId = (data?.id as string | undefined) ?? null;
    }
  }
  return { aplicados: hechos.length, omitidos, motivos: [...motivos], loteId };
}

/**
 * Deshace una tanda de cargos: el pago que nació con la conciliación se anula; el pago programado que se ligó vuelve a estar
 * programado; cada cargo del banco queda suelto, las facturas que estaban «por conciliar» vuelven a estarlo y el movimiento
 * recupera la clasificación de antes (solo si sigue como la dejó la conciliación). Lo que cambió después a mano o está en un
 * período cerrado no se toca: se informa cuántos quedaron así.
 */
export async function deshacerConciliacionCargos(ctx: ContextoFin, loteId: string): Promise<{ revertidos: number; omitidos: number }> {
  const { data: lote } = await supabaseAdmin.from("fin_auditoria").select("id, antes, despues").eq("id", loteId).eq("empresa_id", ctx.empresa.id).eq("accion", "conciliar_lote_pagos").maybeSingle();
  if (!lote) throw new Error("[fin] Esa conciliación no existe.");
  const { data: ya } = await supabaseAdmin.from("fin_auditoria").select("id").eq("empresa_id", ctx.empresa.id).eq("accion", "deshacer_conciliar_lote_pagos").eq("registro_id", loteId).limit(1);
  if (ya?.length) throw new Error("[fin] Esa conciliación ya se deshizo.");

  type Item = { movimientoId: string; pagoId: string; modo: "nuevo" | "liga"; documentoIds: string[]; porConciliarIds: string[]; antesPago: AntesPago | null };
  const items = (lote.despues as { items?: Item[] } | null)?.items ?? [];
  const antes = new Map(((lote.antes as { movs?: AntesMovimiento[] } | null)?.movs ?? []).map((m) => [m.id, m]));
  let revertidos = 0;
  for (const it of items) {
    const { data: pago } = await supabaseAdmin.from("fin_pagos").select("id, estado, fecha_pago, numero, movimiento_id").eq("id", it.pagoId).eq("empresa_id", ctx.empresa.id).maybeSingle();
    // Ya anulado, o ligado ahora a otro movimiento: alguien lo cambió después, no se toca.
    if (!pago || pago.estado === "anulado" || pago.movimiento_id !== it.movimientoId) continue;
    if (await periodoCerrado(ctx.empresa.id, String(pago.fecha_pago ?? ""))) continue;
    if (it.modo === "liga") {
      const { error } = await supabaseAdmin
        .from("fin_pagos")
        .update({
          estado: "programado", fecha_pago: it.antesPago?.fechaPago ?? null, cuenta_id: it.antesPago?.cuentaId ?? null, movimiento_id: null,
          // Solo las tandas que cambiaron la referencia (un factoring) la traen.
          ...(it.antesPago?.referencia !== undefined ? { referencia: it.antesPago.referencia } : {}),
        })
        .eq("id", it.pagoId)
        .eq("empresa_id", ctx.empresa.id);
      revienta("devolver el pago a programado", error);
    } else {
      const { error } = await supabaseAdmin.from("fin_pagos").update({ estado: "anulado" }).eq("id", it.pagoId).eq("empresa_id", ctx.empresa.id);
      revienta("anular el pago", error);
    }
    await supabaseAdmin.from("fin_conciliaciones").delete().eq("empresa_id", ctx.empresa.id).eq("entidad_tipo", "pago").eq("entidad_id", it.pagoId);
    if (it.porConciliarIds?.length) await supabaseAdmin.from("fin_documentos").update({ por_conciliar: true }).in("id", it.porConciliarIds).eq("empresa_id", ctx.empresa.id);
    const a = antes.get(it.movimientoId);
    if (a) await restaurarMovimiento(ctx.empresa.id, a);
    await auditar(ctx, "fin_pagos", it.pagoId, it.modo === "liga" ? "desligar" : "anular", `Pago ${pago.numero} ${it.modo === "liga" ? "vuelve a programado" : "anulado"} al deshacer la conciliación`);
    revertidos++;
  }
  await supabaseAdmin.from("fin_auditoria").insert({
    empresa_id: ctx.empresa.id, tabla: "fin_pagos", registro_id: loteId, accion: "deshacer_conciliar_lote_pagos", usuario: ctx.usuario.correo,
    detalle: `Deshecha la conciliación de ${items.length} cargo(s): ${revertidos} volvieron a estar sin ligar`,
  });
  return { revertidos, omitidos: items.length - revertidos };
}

export interface ConciliacionDeCargosEnLote {
  id: string;
  /** Cuántos cargos del banco se concilian en la tanda. */
  cargos: number;
  /** Cuántos pagos nacieron (más que los cargos cuando un cargo es una nómina que paga a varios proveedores). */
  pagos: number;
  usuario: string | null;
  creadoEn: string;
}

/** La última tanda de cargos conciliados de la empresa, si fue en los últimos 7 días y no se deshizo. */
export async function ultimaConciliacionDeCargosEnLote(empresaId: string): Promise<ConciliacionDeCargosEnLote | null> {
  const desde = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const { data } = await supabaseAdmin
    .from("fin_auditoria")
    .select("id, usuario, creado_en, despues")
    .eq("empresa_id", empresaId)
    .eq("accion", "conciliar_lote_pagos")
    .gte("creado_en", desde)
    .order("creado_en", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const { data: deshecho } = await supabaseAdmin.from("fin_auditoria").select("id").eq("empresa_id", empresaId).eq("accion", "deshacer_conciliar_lote_pagos").eq("registro_id", data.id).limit(1);
  if (deshecho?.length) return null;
  const items = ((data.despues as { items?: { movimientoId?: string }[] } | null)?.items ?? []);
  const cargos = new Set(items.map((i) => i.movimientoId ?? "")).size;
  return cargos ? { id: data.id as string, cargos, pagos: items.length, usuario: (data.usuario as string | null) ?? null, creadoEn: data.creado_en as string } : null;
}
