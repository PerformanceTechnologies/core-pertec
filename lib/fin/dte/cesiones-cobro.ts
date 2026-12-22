import "server-only";
import { supabaseAdmin } from "../../supabase-admin";
import { auditar, cargarVistaDe, revienta, type ContextoFin } from "../datos";

/**
 * Una factura cedida (factoring) ya se cobró: el factor la pagó. Por eso, cuando una cesión queda «cedida» (hecha en el Core,
 * traída de SimpleFactura o de Odoo, o cargada desde su AEC), su factura pasa a «Cobrado · por conciliar» —la misma marca de
 * «Marcar cobrado»—, hasta que el abono aparezca en el banco y se concilie.
 *
 * Se hace UNA vez por cesión (queda anotado en la cesión): si después alguien la devuelve a «Pendiente» a mano, no se vuelve
 * a marcar sola. No toca facturas que ya tienen un cobro aplicado, ni anuladas.
 */
export async function cobrarCedidasPendientes(ctx: ContextoFin): Promise<number> {
  const { data, error } = await supabaseAdmin
    .from("fin_dte_cesiones")
    .select("id, documento_id, respuesta")
    .eq("empresa_id", ctx.empresa.id)
    .eq("estado", "cedida")
    .not("documento_id", "is", null);
  revienta("leer las cesiones", error);
  const filas = (data ?? []) as { id: string; documento_id: string; respuesta: Record<string, unknown> | null }[];
  const pendientes = filas.filter((c) => c.respuesta?.cobradoPorCesion !== true);
  if (pendientes.length === 0) return 0;

  const vista = await cargarVistaDe(ctx);
  const docs = new Map(vista.documentos.map((d) => [d.id, d]));
  const aMarcar = new Map<string, string>();
  for (const c of pendientes) {
    const d = docs.get(c.documento_id);
    if (d && d.direccion === "emitido" && d.estado === "vigente" && !d.porConciliar && d.aplicado === 0 && d.saldo > 0) aMarcar.set(d.id, d.folio);
  }
  if (aMarcar.size > 0) {
    const { error: e2 } = await supabaseAdmin.from("fin_documentos").update({ por_conciliar: true }).in("id", [...aMarcar.keys()]).eq("empresa_id", ctx.empresa.id);
    revienta("marcar las facturas cedidas como cobradas", e2);
    for (const [id, folio] of aMarcar) await auditar(ctx, "fin_documentos", id, "marcar_por_conciliar", `Factura ${folio} cedida: cobrada, por conciliar`);
  }
  for (const c of pendientes) {
    await supabaseAdmin.from("fin_dte_cesiones").update({ respuesta: { ...(c.respuesta ?? {}), cobradoPorCesion: true } }).eq("id", c.id);
  }
  return aMarcar.size;
}
