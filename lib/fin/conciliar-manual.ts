import "server-only";
import { supabaseAdmin } from "../supabase-admin";
import { auditar, cargarVista, clasificacionHeredada, conciliarConMovimiento, periodoCerrado, registrarEvento, revienta, siguienteNumero, type ContextoFin } from "./datos";
import { documentosParaCalce, etiquetaDoc, resolverPagoProgramado } from "./conciliacion-auto";
import { rutComparable } from "./reglas";
import type { AntesMovimiento } from "./conciliar-abonos";

// -----------------------------------------------------------------------------
//  Conciliar A MANO un movimiento del banco con los documentos que la persona eligió en la ventana «Conciliar con documentos»
//  (a diferencia de conciliar-abonos.ts / conciliar-cargos.ts, que solo aplican lo que el motor calza exacto).
//
//  Un abono se concilia con facturas EMITIDAS (nace el cobro) y un cargo con RECIBIDAS (nace el pago, ya pagado), ligado al
//  movimiento. A cada factura se le aplica lo que se eligió (hasta lo que le queda; una «por conciliar» va completa). El total
//  no puede pasar del monto del banco; si queda menos, la diferencia se avisa. El servidor vuelve a comprobar todo: aunque el
//  navegador mande otra cosa, no se concilia un movimiento ya ligado, ni un período cerrado, ni una factura que ya no debe.
//
//  Queda anotado como una tanda de una sola conciliación en la auditoría, con la misma forma que las de conciliar-abonos.ts
//  («conciliar_lote») y conciliar-cargos.ts («conciliar_lote_pagos»): así el botón «Deshacer» de Tesorería sirve para esta también.
// -----------------------------------------------------------------------------

export interface AplicacionManual {
  documentoId: string;
  monto: number;
}

/** Hasta cuántas facturas se juntan en una sola conciliación a mano. */
export const MAX_DOCUMENTOS_A_MANO = 30;

export type ResultadoManual = { ok: true; mensaje: string } | { ok: false; error: string };

const falla = (error: string): ResultadoManual => ({ ok: false, error });

export async function conciliarConDocumentos(ctx: ContextoFin, movimientoId: string, pedidas: AplicacionManual[]): Promise<ResultadoManual> {
  const vista = await cargarVista();
  const m = vista.movimientos.find((x) => x.id === movimientoId);
  if (!m) return falla("Ese movimiento no existe.");
  if (m.conciliaciones > 0) return falla("Ese movimiento ya está ligado a un documento.");
  if (m.partes) return falla("Este cargo está dividido: liga sus facturas desde «Dividir el cargo».");
  if (!m.monto) return falla("El movimiento no tiene monto.");
  const abono = m.monto > 0;
  const objetivo = Math.round(Math.abs(m.monto));

  // Lo pedido, sin repetidos y con montos enteros.
  const porDoc = new Map<string, number>();
  for (const a of pedidas) {
    if (porDoc.has(a.documentoId)) return falla("Una factura está repetida.");
    porDoc.set(a.documentoId, Math.round(Number(a.monto)));
  }
  if (porDoc.size === 0) return falla("Elige al menos un documento.");
  if (porDoc.size > MAX_DOCUMENTOS_A_MANO) return falla(`Se concilian hasta ${MAX_DOCUMENTOS_A_MANO} documentos a la vez.`);

  const abiertos = new Map(documentosParaCalce(vista.documentos).map((d) => [d.id, d]));
  const elegidos: { d: NonNullable<ReturnType<typeof abiertos.get>>; monto: number }[] = [];
  for (const [id, monto] of porDoc) {
    const d = abiertos.get(id);
    if (!d) return falla("Uno de los documentos ya no tiene nada pendiente (puede que alguien lo haya cobrado o pagado).");
    if (d.direccion !== (abono ? "emitido" : "recibido")) return falla(abono ? "Un abono se concilia con facturas emitidas." : "Un cargo se concilia con facturas recibidas.");
    if (!Number.isFinite(monto) || monto <= 0) return falla(`Indica cuánto se aplica a ${etiquetaDoc(d)}.`);
    const pendiente = Math.round(d.pendiente);
    if (monto > pendiente) return falla(`A ${etiquetaDoc(d)} le quedan ${pendiente}: no se le puede aplicar más.`);
    if (d.porConciliar && monto !== pendiente) return falla(`${etiquetaDoc(d)} está «por conciliar»: se concilia completa (${pendiente}).`);
    elegidos.push({ d, monto });
  }
  if (new Set(elegidos.map((e) => rutComparable(e.d.rutContraparte))).size !== 1) return falla(abono ? "Las facturas son de distintos clientes." : "Las facturas son de distintos proveedores.");
  const total = elegidos.reduce((s, e) => s + e.monto, 0);
  if (total > objetivo) return falla(`Las facturas suman ${total} y el ${abono ? "abono" : "cargo"} es ${objetivo}: no se puede aplicar más de lo que movió el banco.`);

  // Un cargo cuya factura ya tiene un pago programado: si cubre justo esto se liga ese; si no, no se crea un segundo pago.
  const pagoExistente = abono ? ({ tipo: "nuevo" } as const) : resolverPagoProgramado(elegidos.map((e) => ({ id: e.d.id, pendiente: e.monto })), m.monto, vista.pagos);
  if (pagoExistente.tipo === "choca") {
    return falla(`Una de las facturas ya tiene el pago programado ${pagoExistente.numero} que no calza igual con lo que eliges: lígalo desde «Ya registrados» o anúlalo en Compras y pagos.`);
  }

  // La vista puede tener unos segundos: se revisa en la base que nadie ligó este movimiento mientras tanto.
  const { data: ya, error: eYa } = await supabaseAdmin.from("fin_conciliaciones").select("id").eq("empresa_id", ctx.empresa.id).eq("movimiento_id", m.id).limit(1);
  revienta("revisar el movimiento", eYa);
  if (ya?.length) return falla("Ese movimiento ya está ligado a un documento.");
  const cerrado = await periodoCerrado(ctx.empresa.id, m.fecha);
  if (cerrado) return falla(cerrado);

  const { data: fila } = await supabaseAdmin
    .from("fin_movimientos")
    .select("id, cuenta_id, categoria_id, subcategoria_id, clasificado_por, proyecto_id, tiene_respaldo, regla_id, ia_resultado")
    .eq("id", m.id)
    .eq("empresa_id", ctx.empresa.id)
    .maybeSingle();
  if (!fila) return falla("El movimiento ya no existe.");
  const antes: AntesMovimiento = {
    id: m.id, categoriaId: fila.categoria_id ?? null, subcategoriaId: fila.subcategoria_id ?? null, clasificadoPor: fila.clasificado_por ?? null,
    proyectoId: fila.proyecto_id ?? null, tieneRespaldo: Boolean(fila.tiene_respaldo), reglaId: fila.regla_id ?? null, iaResultado: fila.ia_resultado ?? null,
  };
  const aplicaciones = elegidos.map((e) => ({ documentoId: e.d.id, monto: e.monto }));
  const porConciliarIds = elegidos.filter((e) => e.d.porConciliar).map((e) => e.d.id);
  const documentoIds = elegidos.map((e) => e.d.id);
  const textoFacturas = elegidos.map((e) => etiquetaDoc(e.d)).join(", ");
  const contraparteId = vista.documentos.find((x) => x.id === documentoIds[0])?.contraparteId ?? null;

  let entidadId: string;
  let numero: string;
  let modo: "nuevo" | "liga" = "nuevo";
  let antesPago: { fechaPago: string | null; cuentaId: string | null } | null = null;

  if (abono) {
    numero = await siguienteNumero(ctx.empresa.id, "cobro", "COB");
    const { data: cobro, error } = await supabaseAdmin
      .from("fin_cobros")
      .insert({
        empresa_id: ctx.empresa.id, numero, cliente_id: contraparteId, fecha: m.fecha, monto: total, medio: "transferencia", cuenta_id: fila.cuenta_id ?? null, movimiento_id: m.id,
        referencia: `Conciliado a mano desde el banco: ${textoFacturas}`.slice(0, 200), creado_por: ctx.usuario.correo,
      })
      .select("id")
      .single();
    revienta("registrar el cobro", error);
    entidadId = cobro!.id as string;
    const { error: eApl } = await supabaseAdmin.from("fin_cobro_aplicaciones").insert(aplicaciones.map((a) => ({ cobro_id: entidadId, documento_id: a.documentoId, monto: a.monto })));
    if (eApl) {
      await supabaseAdmin.from("fin_cobros").delete().eq("id", entidadId);
      revienta("aplicar el cobro a las facturas", eApl);
    }
  } else if (pagoExistente.tipo === "liga") {
    const { data: previo } = await supabaseAdmin.from("fin_pagos").select("id, estado, fecha_pago, cuenta_id, movimiento_id").eq("id", pagoExistente.pagoId).eq("empresa_id", ctx.empresa.id).maybeSingle();
    if (!previo || previo.estado !== "programado" || previo.movimiento_id) return falla(`El pago ${pagoExistente.numero} ya no está programado.`);
    antesPago = { fechaPago: (previo.fecha_pago as string | null) ?? null, cuentaId: (previo.cuenta_id as string | null) ?? null };
    const { data: tocado, error } = await supabaseAdmin
      .from("fin_pagos")
      .update({ estado: "pagado", fecha_pago: m.fecha, cuenta_id: fila.cuenta_id ?? null, movimiento_id: m.id })
      .eq("id", pagoExistente.pagoId)
      .eq("empresa_id", ctx.empresa.id)
      .eq("estado", "programado")
      .select("id");
    revienta("marcar el pago", error);
    if (!tocado?.length) return falla(`El pago ${pagoExistente.numero} ya no está programado.`);
    entidadId = pagoExistente.pagoId;
    numero = pagoExistente.numero;
    modo = "liga";
  } else {
    numero = await siguienteNumero(ctx.empresa.id, "pago", "PAG");
    const { data: pago, error } = await supabaseAdmin
      .from("fin_pagos")
      .insert({
        empresa_id: ctx.empresa.id, numero, proveedor_id: contraparteId, fecha_programada: m.fecha, fecha_pago: m.fecha, monto: total, estado: "pagado", cuenta_id: fila.cuenta_id ?? null,
        movimiento_id: m.id, medio: "transferencia", referencia: `Conciliado a mano desde el banco: ${textoFacturas}`.slice(0, 200), creado_por: ctx.usuario.correo,
      })
      .select("id")
      .single();
    revienta("registrar el pago", error);
    entidadId = pago!.id as string;
    const { error: eApl } = await supabaseAdmin.from("fin_pago_aplicaciones").insert(aplicaciones.map((a) => ({ pago_id: entidadId, documento_id: a.documentoId, monto: a.monto })));
    if (eApl) {
      await supabaseAdmin.from("fin_pagos").delete().eq("id", entidadId);
      revienta("aplicar el pago a las facturas", eApl);
    }
  }

  // Desde acá el cobro o pago ya existe y está ligado: lo que falle después no lo deja sin tanda para deshacer.
  try {
    await conciliarConMovimiento(ctx.empresa.id, m.id, abono ? "cobro" : "pago", entidadId, objetivo, clasificacionHeredada(vista, abono ? "cobro" : "pago", entidadId, aplicaciones));
    if (porConciliarIds.length) {
      const { error } = await supabaseAdmin.from("fin_documentos").update({ por_conciliar: false }).in("id", porConciliarIds).eq("empresa_id", ctx.empresa.id);
      revienta("quitar «por conciliar»", error);
    }
    await auditar(
      ctx, abono ? "fin_cobros" : "fin_pagos", entidadId, abono ? "crear" : modo === "liga" ? "pagar" : "crear",
      `${abono ? "Cobro" : "Pago"} ${numero} por ${total}, conciliado a mano desde el banco con ${textoFacturas}${modo === "liga" ? " (era un pago programado)" : ""}`,
    );
    await registrarEvento(ctx, abono ? "cobro_registrado" : "pago_registrado", abono ? "cobro" : "pago", entidadId, { monto: total });
  } finally {
    const { error } = await supabaseAdmin.from("fin_auditoria").insert(
      abono
        ? {
            empresa_id: ctx.empresa.id, tabla: "fin_cobros", registro_id: null, accion: "conciliar_lote", usuario: ctx.usuario.correo,
            detalle: "1 abono conciliado a mano con sus facturas desde el banco", antes: { movs: [antes] },
            despues: { items: [{ movimientoId: m.id, cobroId: entidadId, documentoIds, porConciliarIds }] },
          }
        : {
            empresa_id: ctx.empresa.id, tabla: "fin_pagos", registro_id: null, accion: "conciliar_lote_pagos", usuario: ctx.usuario.correo,
            detalle: "1 cargo conciliado a mano con sus facturas recibidas desde el banco", antes: { movs: [antes] },
            despues: { items: [{ movimientoId: m.id, pagoId: entidadId, modo, documentoIds, porConciliarIds, antesPago }] },
          },
    );
    if (error) console.warn("[fin] auditoría de la conciliación a mano:", error.message);
  }
  const diferencia = objetivo - total;
  return { ok: true, mensaje: diferencia === 0 ? "Conciliado." : `Conciliado. Del ${abono ? "abono" : "cargo"} quedaron ${diferencia.toLocaleString("es-CL")} pesos sin explicar.` };
}
