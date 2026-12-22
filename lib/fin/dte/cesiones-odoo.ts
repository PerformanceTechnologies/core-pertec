import "server-only";
import { supabaseAdmin } from "../../supabase-admin";
import { odooSearchRead } from "../../odoo/cliente";
import { normalizarRut } from "../../contratos/rut";
import { auditar, revienta, type ContextoFin } from "../datos";
import { cobrarCedidasPendientes } from "./cesiones-cobro";

// Las facturas que PERTEC cedió cuando facturaba con Odoo. Allá cada cesión es un asiento «Cesión de factura: FAC 000239»
// (cuenta 110315 Factoring Receivable, con el banco como contraparte) ligado a la factura. Acá se leen (solo lectura) y se
// dejan en la lista de Cesiones con la fecha y la marca «Hecha en Odoo». Se puede repetir sin duplicar: cada asiento
// de Odoo tiene su propia clave.

interface AsientoOdoo { id: number; name: string; date: string; amount_total: number; l10n_cl_yielded_invoice_id: [number, string] | false }
interface LineaOdoo { move_id: [number, string]; partner_id: [number, string] | false; debit: number; date_maturity: string | false }
interface FacturaOdoo { id: number; name: string; l10n_latam_document_number: string | false; amount_total: number }
interface SocioOdoo { id: number; name: string; vat: string | false; email: string | false; street: string | false; city: string | false }

export interface ResumenCesionesOdoo { revisadas: number; nuevas: number; yaEstaban: number; sinFactura: number; cobradas: number }

export async function traerCesionesDeOdoo(ctx: ContextoFin): Promise<ResumenCesionesOdoo> {
  const asientos = await odooSearchRead<AsientoOdoo>(
    "account.move",
    [["l10n_cl_yielded_invoice_id", "!=", false], ["state", "=", "posted"]],
    ["name", "date", "amount_total", "l10n_cl_yielded_invoice_id"],
    { order: "date asc", limit: 2000 },
  );
  if (asientos.length === 0) return { revisadas: 0, nuevas: 0, yaEstaban: 0, sinFactura: 0, cobradas: await cobrarCedidasPendientes(ctx) };

  const asientoIds = asientos.map((a) => a.id);
  const facturaDeAsiento = (a: AsientoOdoo) => (a.l10n_cl_yielded_invoice_id ? a.l10n_cl_yielded_invoice_id[0] : 0);
  const facturaIds = asientos.map(facturaDeAsiento);
  const [lineas, facturas] = await Promise.all([
    odooSearchRead<LineaOdoo>("account.move.line", [["move_id", "in", asientoIds], ["debit", ">", 0]], ["move_id", "partner_id", "debit", "date_maturity"], { limit: 5000 }),
    odooSearchRead<FacturaOdoo>("account.move", [["id", "in", facturaIds]], ["name", "l10n_latam_document_number", "amount_total"], { limit: 2000 }),
  ]);
  const socioIds = [...new Set(lineas.map((l) => (l.partner_id ? l.partner_id[0] : 0)).filter(Boolean))];
  const socios = new Map(
    (socioIds.length ? await odooSearchRead<SocioOdoo>("res.partner", [["id", "in", socioIds]], ["name", "vat", "email", "street", "city"]) : []).map((s) => [s.id, s]),
  );
  const lineaDe = new Map(lineas.map((l) => [l.move_id[0], l]));
  const facturaDe = new Map(facturas.map((f) => [f.id, f]));

  const folios = [...new Set(facturas.map((f) => String(Number(f.l10n_latam_document_number || "0"))).filter((f) => f !== "0"))];
  const [{ data: docs }, { data: previas }, { data: vigentes }] = await Promise.all([
    supabaseAdmin.from("fin_documentos").select("id, folio, total").eq("empresa_id", ctx.empresa.id).eq("direccion", "emitido").eq("tipo_dte", 33).in("folio", folios),
    supabaseAdmin.from("fin_dte_cesiones").select("clave_idempotencia").eq("empresa_id", ctx.empresa.id).in("clave_idempotencia", asientoIds.map((id) => `odoo:${id}`)),
    supabaseAdmin.from("fin_dte_cesiones").select("documento_id").eq("empresa_id", ctx.empresa.id).in("estado", ["enviando", "cedida"]).not("documento_id", "is", null),
  ]);
  const yaClave = new Set(((previas ?? []) as { clave_idempotencia: string }[]).map((p) => p.clave_idempotencia));
  const yaCedidas = new Set(((vigentes ?? []) as { documento_id: string }[]).map((v) => v.documento_id));
  const docsDeFolio = new Map<string, { id: string; total: number }[]>();
  for (const d of (docs ?? []) as { id: string; folio: string; total: number | string }[]) docsDeFolio.set(d.folio, [...(docsDeFolio.get(d.folio) ?? []), { id: d.id, total: Number(d.total) }]);

  let nuevas = 0;
  let yaEstaban = 0;
  let sinFactura = 0;
  for (const a of asientos) {
    const clave = `odoo:${a.id}`;
    if (yaClave.has(clave)) { yaEstaban += 1; continue; }
    const fOdoo = facturaDe.get(facturaDeAsiento(a));
    const folio = String(Number(fOdoo?.l10n_latam_document_number || "0"));
    if (!fOdoo || folio === "0") { sinFactura += 1; continue; }
    const monto = Math.round(a.amount_total);
    const candidatos = docsDeFolio.get(folio) ?? [];
    const doc = candidatos.find((d) => d.total === monto) ?? (candidatos.length === 1 ? candidatos[0] : undefined);
    // Si esa factura ya figura cedida (p. ej. traída de SimpleFactura), no se duplica.
    if (doc && yaCedidas.has(doc.id)) { yaEstaban += 1; continue; }
    const linea = lineaDe.get(a.id);
    const socioId = linea && linea.partner_id ? linea.partner_id[0] : 0;
    const socio = socioId ? socios.get(socioId) : undefined;
    const { error } = await supabaseAdmin.from("fin_dte_cesiones").insert({
      empresa_id: ctx.empresa.id, ambiente: "produccion", documento_id: doc?.id ?? null, tipo_dte: 33, folio, monto,
      cesionario_rut: socio?.vat ? normalizarRut(socio.vat) : "—", cesionario_nombre: socio?.name ?? (linea && linea.partner_id ? linea.partner_id[1] : "Cesionario (Odoo)"),
      cesionario_direccion: socio?.street ? `${socio.street}${socio.city ? `, ${socio.city}` : ""}` : null, cesionario_correo: socio?.email || null,
      vencimiento: linea?.date_maturity || null, estado: "cedida",
      respuesta: { origen: "odoo", odooAsiento: a.name, odooAsientoId: a.id, odooFacturaId: fOdoo.id, odooFactura: fOdoo.name, fechaCesion: a.date },
      clave_idempotencia: clave, creado_por: "Odoo", creado_en: `${a.date}T15:00:00Z`, actualizado_en: new Date().toISOString(),
    });
    revienta(`registrar la cesión de la factura ${folio} (Odoo)`, error);
    nuevas += 1;
    if (doc) await auditar(ctx, "fin_dte_cesiones", doc.id, "ceder_odoo", `Cesión de la factura ${folio} hecha en Odoo el ${a.date}`);
    else sinFactura += 1;
  }
  const cobradas = await cobrarCedidasPendientes(ctx);
  return { revisadas: asientos.length, nuevas, yaEstaban, sinFactura, cobradas };
}
