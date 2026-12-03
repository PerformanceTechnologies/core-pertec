import "server-only";
import { supabaseAdmin } from "../../supabase-admin";
import { odooSearchRead } from "../../odoo/cliente";
import { archivarDte } from "./archivo";
import { proveedorDe } from "./servicio";

// -----------------------------------------------------------------------------
//  Completar con Odoo el PDF y el XML de los documentos RECIBIDOS del archivo (fin_dte_archivo) que llegaron sin
//  archivo (los que trae el Registro de Compras del SII vienen solo con los montos).
//
//  Odoo recibe el XML de cada factura de proveedor por correo. Se cruza por tipo + folio + RUT del emisor; si
//  calza, se guarda el XML y el PDF (el de Odoo o, si no tiene, uno armado desde el XML) en la carpeta de Recibidos
//  del Core y se anotan en la fila. Solo completa lo que falta: nunca reemplaza un archivo que ya estaba.
//  Solo para la empresa que factura en Odoo (PERTEC).
// -----------------------------------------------------------------------------

/* eslint-disable @typescript-eslint/no-explicit-any */

const soloRut = (r: string | null | undefined) => (r ?? "").replace(/[^0-9kK]/g, "").toUpperCase();
const RUT_ODOO = soloRut(process.env.SII_RUT_EMPRESA ?? "77590967-6");
const clave = (tipo: number | string, folio: string | number, rut: string | null | undefined) => `${Number(tipo)}|${Number(String(folio ?? "").replace(/\D/g, ""))}|${soloRut(rut)}`;

interface MovOdoo {
  id: number;
  l10n_latam_document_type_id_code: string | false;
  l10n_latam_document_number: string | false;
  partner_id_vat: string | false;
  l10n_cl_dte_file: [number, string] | false;
  invoice_pdf_report_id: [number, string] | false;
}

export interface ResultadoRecibidosOdoo {
  /** Recibidos del archivo sin PDF o sin XML, desde la fecha. */
  sinArchivo: number;
  /** De esos, los que Odoo tiene con XML. */
  enOdoo: number;
  completados: number;
  /** PDF originales traídos de SimpleFactura (los que Odoo no tiene). */
  deSimpleFactura: number;
  errores: string[];
  /** Se cortó por tiempo: falta completar algunos (se retoman en la próxima corrida). */
  pendientes: number;
}

export async function completarRecibidosDesdeOdoo(
  empresa: { id: string; nombre: string; rut: string | null },
  opciones: { desde: string; hasta?: number; alAvanzar?: (texto: string) => void },
): Promise<ResultadoRecibidosOdoo> {
  const r: ResultadoRecibidosOdoo = { sinArchivo: 0, enOdoo: 0, completados: 0, deSimpleFactura: 0, errores: [], pendientes: 0 };
  if (soloRut(empresa.rut) !== RUT_ODOO) return r;

  const filas: any[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await supabaseAdmin
      .from("fin_dte_archivo")
      .select("id, tipo_dte, folio, fecha, rut_contraparte, nombre_contraparte, neto, iva, exento, total, documento_id, origen, pdf_ref, xml_ref, actualizado_en")
      .eq("empresa_id", empresa.id)
      .eq("clase", "recibido")
      .gte("fecha", opciones.desde)
      .or("pdf_ref.is.null,xml_ref.is.null")
      .order("id")
      .range(i, i + 999);
    if (error) throw new Error(`No se pudo leer el archivo de recibidos: ${error.message}`);
    filas.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  r.sinArchivo = filas.length;
  if (filas.length === 0) return r;

  const movs = await odooSearchRead<MovOdoo>(
    "account.move",
    [["move_type", "in", ["in_invoice", "in_refund"]], ["state", "!=", "cancel"], ["invoice_date", ">=", opciones.desde], ["l10n_cl_dte_file", "!=", false]],
    ["l10n_latam_document_type_id_code", "l10n_latam_document_number", "partner_id_vat", "l10n_cl_dte_file", "invoice_pdf_report_id"],
  );
  const deOdoo = new Map<string, MovOdoo>();
  for (const m of movs) {
    if (m.l10n_latam_document_type_id_code && m.l10n_latam_document_number && m.partner_id_vat) deOdoo.set(clave(m.l10n_latam_document_type_id_code, m.l10n_latam_document_number, m.partner_id_vat), m);
  }
  const pares = filas.map((f) => ({ f, m: deOdoo.get(clave(f.tipo_dte, f.folio, f.rut_contraparte)) })).filter((x): x is { f: any; m: MovOdoo } => Boolean(x.m));
  r.enOdoo = pares.length;

  // De a 10: los adjuntos vienen en base64.
  for (let i = 0; i < pares.length; i += 10) {
    if (opciones.hasta && Date.now() > opciones.hasta) {
      r.pendientes = pares.length - i;
      break;
    }
    const lote = pares.slice(i, i + 10);
    const ids = lote.flatMap(({ m }) => [m.l10n_cl_dte_file ? m.l10n_cl_dte_file[0] : 0, m.invoice_pdf_report_id ? m.invoice_pdf_report_id[0] : 0]).filter(Boolean);
    const adjuntos = await odooSearchRead<{ id: number; datas: string | false }>("ir.attachment", [["id", "in", ids]], ["datas"]);
    const datos = new Map(adjuntos.map((a) => [a.id, a.datas]));
    for (const { f, m } of lote) {
      const etiqueta = `${f.tipo_dte === 34 ? "FEX" : f.tipo_dte === 61 ? "NC" : "FAC"} ${f.folio} ${f.nombre_contraparte ?? f.rut_contraparte}`;
      const xml = m.l10n_cl_dte_file ? datos.get(m.l10n_cl_dte_file[0]) : false;
      const pdf = m.invoice_pdf_report_id ? datos.get(m.invoice_pdf_report_id[0]) : false;
      if (!xml) {
        r.errores.push(`${etiqueta}: Odoo no entregó el XML`);
        continue;
      }
      // Con los datos de la fila tal cual (también su origen): archivarDte la completa sin cambiar montos, fecha ni enlace.
      const aviso = await archivarDte(empresa, {
        clase: "recibido", tipoDte: f.tipo_dte, folio: f.folio, fecha: f.fecha, rut: f.rut_contraparte || null, nombre: f.nombre_contraparte,
        neto: f.neto, iva: f.iva, exento: f.exento, total: f.total, documentoId: f.documento_id,
        xml: Buffer.from(xml, "base64"), pdf: pdf ? Buffer.from(pdf, "base64") : null, origen: f.origen ?? "sii_rcv",
      });
      const { data: despues } = await supabaseAdmin.from("fin_dte_archivo").select("pdf_ref, xml_ref").eq("id", f.id).maybeSingle();
      if (despues?.pdf_ref && despues?.xml_ref) {
        r.completados++;
        opciones.alAvanzar?.(`${etiqueta}: PDF y XML guardados${pdf ? " (PDF de Odoo)" : " (PDF armado desde el XML)"}`);
      } else {
        r.errores.push(`${etiqueta}: ${aviso ?? "no quedó con PDF y XML"}`);
      }
    }
  }
  // 2) Los que Odoo no tiene y siguen sin PDF: el PDF original desde SimpleFactura, si la cuenta está conectada.
  //    Primero los que hace más tiempo no se intentan (al fallar se marca la hora del intento, así cada corrida avanza
  //    con otros); la API admite 2 llamadas por segundo. El XML no lo entrega: queda pendiente.
  const enOdoo = new Set(pares.map((x) => x.f.id));
  const restantes = filas.filter((f) => !f.pdf_ref && !enOdoo.has(f.id)).sort((a, b) => String(a.actualizado_en ?? "").localeCompare(String(b.actualizado_en ?? "")));
  if (restantes.length && r.pendientes === 0) {
    const sf = await proveedorDe(empresa.id, "consulta").catch(() => null);
    if (sf?.prov.pdfRecibido) {
      for (let i = 0; i < restantes.length; i++) {
        if (opciones.hasta && Date.now() > opciones.hasta) {
          r.pendientes += restantes.length - i;
          break;
        }
        const f = restantes[i];
        const etiqueta = `${f.tipo_dte === 34 ? "FEX" : f.tipo_dte === 61 ? "NC" : "FAC"} ${f.folio} ${f.nombre_contraparte ?? f.rut_contraparte}`;
        const inicio = Date.now();
        const pdf = await sf.prov.pdfRecibido(sf.cfg.emisor, { tipoDte: f.tipo_dte, folio: String(f.folio), rutEmisor: f.rut_contraparte }).catch(() => null);
        if (pdf && pdf.length > 500 && pdf.subarray(0, 5).toString() === "%PDF-") {
          const aviso = await archivarDte(empresa, {
            clase: "recibido", tipoDte: f.tipo_dte, folio: f.folio, fecha: f.fecha, rut: f.rut_contraparte || null, nombre: f.nombre_contraparte,
            neto: f.neto, iva: f.iva, exento: f.exento, total: f.total, documentoId: f.documento_id, pdf, origen: f.origen ?? "sii_rcv",
          });
          if (aviso) r.errores.push(`${etiqueta}: ${aviso}`);
          else {
            r.deSimpleFactura++;
            opciones.alAvanzar?.(`${etiqueta}: PDF original de SimpleFactura`);
          }
        } else {
          await supabaseAdmin.from("fin_dte_archivo").update({ actualizado_en: new Date().toISOString() }).eq("id", f.id);
        }
        const espera = 550 - (Date.now() - inicio);
        if (espera > 0) await new Promise((ok) => setTimeout(ok, espera));
      }
    }
  }
  return r;
}
