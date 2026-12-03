import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import ExcelJS from "exceljs";
import { supabaseAdmin } from "../../supabase-admin";
import { odooSearchRead } from "../../odoo/cliente";

// -----------------------------------------------------------------------------
//  Automatización «Compras del mes»: el Excel con todas las compras de un período, con la descripción de cada gasto.
//
//  · Filas: el Registro de Compras del SII del período (facturas_sii, estado «registro», facturas 33 y 34), más las
//    notas de crédito y otros documentos recibidos del archivo del Core con fecha en el mes (el RCV que lee el Core
//    solo trae 33 y 34).
//  · Descripción: las líneas de la factura en Odoo, resumidas en una frase con IA (Haiku), con la OC al final.
//  · Observación: «OK» si está en Odoo; «PENDIENTE: factura no ingresada en Odoo» si no; y si una nota de crédito del
//    mismo proveedor la anula por el mismo monto, «Anulada por NC …».
//  Formato igual al Excel que se armaba a mano (Compras_MM-AAAA_con_descripcion.xlsx).
// -----------------------------------------------------------------------------

/* eslint-disable @typescript-eslint/no-explicit-any */

const MODELO = "claude-haiku-5-5";
const PENDIENTE = "PENDIENTE: factura no ingresada en Odoo";
const soloRut = (r: string | null | undefined) => (r ?? "").replace(/[^0-9kK]/g, "").toUpperCase();
const numFolio = (f: unknown) => Number(String(f ?? "").replace(/\D/g, "")) || 0;
const clave = (tipo: number | string, folio: unknown, rut: string | null | undefined) => `${Number(tipo)}|${numFolio(folio)}|${soloRut(rut)}`;
const rutConGuion = (r: string | null | undefined) => {
  const s = soloRut(r);
  return s.length > 1 ? `${s.slice(0, -1)}-${s.slice(-1)}` : s;
};
const fechaCl = (iso: string | null | undefined) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");

export interface FilaCompra {
  tipo: number;
  rut: string;
  razonSocial: string;
  folio: number;
  fecha: string; // ISO
  orden: string; // para ordenar como el RCV (fecha de recepción)
  exento: number;
  neto: number;
  iva: number;
  total: number;
  descripcion: string;
  observacion: string;
  marca: "pendiente" | "anulada" | null;
}

interface MovOdoo {
  id: number;
  l10n_latam_document_type_id_code: string | false;
  l10n_latam_document_number: string | false;
  partner_id_vat: string | false;
  invoice_origin: string | false;
  ref: string | false;
  reversed_entry_id: [number, string] | false;
}

/** Período «AAAA-MM» → primer y último día. */
function limites(periodo: string): { desde: string; hasta: string; aaaamm: string } {
  const [a, m] = periodo.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return { desde: `${a}-${mm}-01`, hasta: `${a}-${mm}-${ultimo}`, aaaamm: `${a}${mm}` };
}

async function filasDelMes(empresaId: string, periodo: string): Promise<FilaCompra[]> {
  const { desde, hasta, aaaamm } = limites(periodo);
  const filas: FilaCompra[] = [];
  const vistas = new Set<string>();

  // 1) Registro de Compras del SII (33 y 34).
  for (let i = 0; ; i += 1000) {
    const { data, error } = await supabaseAdmin
      .from("facturas_sii")
      .select("codigo_dte, rut_contraparte, razon_social, folio, fecha_docto, fecha_recepcion, monto_exento, monto_neto, monto_iva_recuperable, monto_total")
      .eq("tipo_documento", "compra")
      .eq("periodo", aaaamm)
      .eq("estado", "registro")
      .range(i, i + 999);
    if (error) throw new Error(`No se pudo leer el Registro de Compras: ${error.message}`);
    for (const f of data ?? []) {
      const k = clave(f.codigo_dte, f.folio, f.rut_contraparte);
      if (vistas.has(k)) continue;
      vistas.add(k);
      filas.push({
        tipo: Number(f.codigo_dte), rut: rutConGuion(f.rut_contraparte), razonSocial: f.razon_social ?? "", folio: numFolio(f.folio),
        fecha: String(f.fecha_docto ?? "").slice(0, 10), orden: String(f.fecha_recepcion ?? f.fecha_docto ?? ""),
        exento: Math.round(Number(f.monto_exento ?? 0)), neto: Math.round(Number(f.monto_neto ?? 0)), iva: Math.round(Number(f.monto_iva_recuperable ?? 0)), total: Math.round(Number(f.monto_total ?? 0)),
        descripcion: "", observacion: "", marca: null,
      });
    }
    if ((data ?? []).length < 1000) break;
  }

  // 2) Notas de crédito y otros recibidos del archivo (sin guías de despacho), con fecha en el mes.
  const { data: otros, error } = await supabaseAdmin
    .from("fin_dte_archivo")
    .select("tipo_dte, folio, fecha, rut_contraparte, nombre_contraparte, neto, iva, exento, total")
    .eq("empresa_id", empresaId)
    .eq("clase", "recibido")
    .not("tipo_dte", "in", "(33,34,52)")
    .gte("fecha", desde)
    .lte("fecha", hasta);
  if (error) throw new Error(`No se pudo leer el archivo de recibidos: ${error.message}`);
  for (const f of otros ?? []) {
    const k = clave(f.tipo_dte, f.folio, f.rut_contraparte);
    if (vistas.has(k)) continue;
    vistas.add(k);
    const exento = Math.round(Number(f.exento ?? 0));
    // El afecto se saca del total (así cuadra aunque `neto` venga con el exento dentro).
    const neto = Math.max(0, Math.round(Number(f.total ?? 0)) - Math.round(Number(f.iva ?? 0)) - exento);
    filas.push({
      tipo: Number(f.tipo_dte), rut: rutConGuion(f.rut_contraparte), razonSocial: f.nombre_contraparte ?? "", folio: numFolio(f.folio),
      fecha: String(f.fecha ?? ""), orden: String(f.fecha ?? ""),
      exento, neto, iva: Math.round(Number(f.iva ?? 0)), total: Math.round(Number(f.total ?? 0)),
      descripcion: "", observacion: "", marca: null,
    });
  }

  // Como el RCV: por tipo de documento y, dentro, por fecha de recepción.
  filas.sort((a, b) => a.tipo - b.tipo || a.orden.localeCompare(b.orden) || a.folio - b.folio);
  return filas;
}

/** Las líneas de cada factura en Odoo, para describirla. */
async function datosDeOdoo(filas: FilaCompra[], desde: string): Promise<Map<string, { mov: MovOdoo; lineas: string[]; anula: string | null }>> {
  // Las facturas llegan hasta unos meses después de su fecha: se busca desde 6 meses antes del período.
  const d = new Date(`${desde}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 6);
  const movs = await odooSearchRead<MovOdoo>(
    "account.move",
    [["move_type", "in", ["in_invoice", "in_refund"]], ["state", "!=", "cancel"], ["invoice_date", ">=", d.toISOString().slice(0, 10)]],
    ["l10n_latam_document_type_id_code", "l10n_latam_document_number", "partner_id_vat", "invoice_origin", "ref", "reversed_entry_id"],
  );
  const porClave = new Map<string, MovOdoo>();
  for (const m of movs) {
    if (m.l10n_latam_document_type_id_code && m.l10n_latam_document_number && m.partner_id_vat) porClave.set(clave(m.l10n_latam_document_type_id_code, m.l10n_latam_document_number, m.partner_id_vat), m);
  }
  const usados = filas.map((f) => porClave.get(clave(f.tipo, f.folio, f.rut))).filter((m): m is MovOdoo => Boolean(m));
  const lineas = new Map<number, string[]>();
  for (let i = 0; i < usados.length; i += 200) {
    const ids = usados.slice(i, i + 200).map((m) => m.id);
    const ls = await odooSearchRead<{ move_id: [number, string]; name: string | false; display_type: string | false }>(
      "account.move.line",
      [["move_id", "in", ids], ["display_type", "=", "product"]],
      ["move_id", "name", "display_type"],
    );
    for (const l of ls) if (l.name) lineas.set(l.move_id[0], [...(lineas.get(l.move_id[0]) ?? []), String(l.name)]);
  }
  // El folio de la factura que anula cada nota de crédito.
  const porId = new Map(movs.map((m) => [m.id, m]));
  const r = new Map<string, { mov: MovOdoo; lineas: string[]; anula: string | null }>();
  for (const f of filas) {
    const m = porClave.get(clave(f.tipo, f.folio, f.rut));
    if (!m) continue;
    const original = m.reversed_entry_id ? porId.get(m.reversed_entry_id[0]) : null;
    r.set(clave(f.tipo, f.folio, f.rut), { mov: m, lineas: lineas.get(m.id) ?? [], anula: original?.l10n_latam_document_number ? String(original.l10n_latam_document_number) : null });
  }
  return r;
}

const INSTRUCCIONES = `Describes gastos de una empresa chilena para un Excel de compras del mes. Por cada documento recibes el tipo, el proveedor y las líneas de la factura tal como están en el ERP.
Escribe UNA frase en español, de menos de 120 caracteres, que diga qué se compró o qué servicio se pagó. Estilo:
- «Insumos de vulcanizado: goma de ligazón VF58, goma de cobertura VFC73 y papel separador»
- «Servicio de transporte de pallet con placas calefactoras»
- «Combustible – petróleo diésel»
- Notas de crédito: «Nota de crédito: anula factura 117329 (goma protección P-53)»
Sin el nombre del proveedor, sin montos, sin códigos internos largos. No inventes: si las líneas no dicen nada útil, describe con lo que hay (por ejemplo el giro evidente del proveedor).`;

const ESQUEMA = {
  type: "object",
  properties: { items: { type: "array", items: { type: "object", properties: { i: { type: "integer" }, d: { type: "string" } }, required: ["i", "d"], additionalProperties: false } } },
  required: ["items"],
  additionalProperties: false,
} as const;

async function describirConIa(pedidos: { i: number; texto: string }[]): Promise<Map<number, string>> {
  const r = new Map<number, string>();
  if (!pedidos.length || !process.env.ANTHROPIC_API_KEY) return r;
  const ia = new Anthropic();
  const lotes: { i: number; texto: string }[][] = [];
  for (let i = 0; i < pedidos.length; i += 40) lotes.push(pedidos.slice(i, i + 40));
  await Promise.all(
    lotes.map(async (lote) => {
      try {
        const resp = await ia.messages.create({
          model: MODELO,
          max_tokens: 8000,
          system: [{ type: "text", text: INSTRUCCIONES, cache_control: { type: "ephemeral" } }],
          output_config: { format: { type: "json_schema", schema: ESQUEMA } },
          messages: [{ role: "user", content: lote.map((p) => `#${p.i}\n${p.texto}`).join("\n\n") }],
        } as any);
        const bloque = resp.content.find((b) => b.type === "text");
        if (!bloque || bloque.type !== "text") return;
        for (const it of (JSON.parse(bloque.text).items ?? []) as { i: number; d: string }[]) if (it.d?.trim()) r.set(it.i, it.d.trim());
      } catch (e) {
        console.error("[compras-mes] la IA no describió un lote:", e);
      }
    }),
  );
  return r;
}

export async function comprasDelMes(empresaId: string, periodo: string): Promise<FilaCompra[]> {
  const { desde } = limites(periodo);
  const filas = await filasDelMes(empresaId, periodo);
  if (!filas.length) return filas;
  const odoo = await datosDeOdoo(filas, desde);

  // Descripción.
  const pedidos: { i: number; texto: string }[] = [];
  const respaldo = new Map<number, string>();
  filas.forEach((f, i) => {
    const o = odoo.get(clave(f.tipo, f.folio, f.rut));
    if (!o) return;
    const lineas = o.lineas.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 15);
    respaldo.set(i, lineas.slice(0, 3).join("; ").slice(0, 150));
    pedidos.push({
      i,
      texto: [`Tipo ${f.tipo === 61 ? "nota de crédito" : f.tipo === 34 ? "factura exenta" : f.tipo === 914 ? "declaración de importación" : "factura"} · proveedor ${f.razonSocial}`,
        o.anula ? `Anula la factura ${o.anula}` : "", o.mov.ref ? `Referencia: ${o.mov.ref}` : "", ...lineas.map((l) => `- ${l}`)].filter(Boolean).join("\n"),
    });
  });
  const ia = await describirConIa(pedidos);
  filas.forEach((f, i) => {
    const o = odoo.get(clave(f.tipo, f.folio, f.rut));
    if (!o) return;
    const base = ia.get(i) ?? respaldo.get(i) ?? "";
    const oc = o.mov.invoice_origin ? String(o.mov.invoice_origin) : "";
    f.descripcion = oc && /^P\d+/.test(oc) && !base.includes(oc) ? `${base} (OC ${oc})`.trim() : base;
  });

  // Observación.
  for (const f of filas) {
    const enOdoo = odoo.has(clave(f.tipo, f.folio, f.rut));
    f.observacion = enOdoo ? "OK" : PENDIENTE;
    f.marca = enOdoo ? null : "pendiente";
  }
  // Facturas anuladas por una nota de crédito del mismo proveedor y el mismo monto.
  const anuladas: FilaCompra[] = [];
  for (const nc of filas.filter((f) => f.tipo === 61)) {
    const anula = odoo.get(clave(nc.tipo, nc.folio, nc.rut))?.anula;
    const fac = filas.find((f) => f.tipo !== 61 && soloRut(f.rut) === soloRut(nc.rut) && f.total === nc.total && (!anula || numFolio(anula) === f.folio) && f.marca !== "anulada");
    if (!fac) continue;
    fac.observacion = `${fac.tipo === 34 ? "Anulado" : "Anulada"} por NC ${nc.folio} por el mismo monto`;
    fac.marca = "anulada";
    anuladas.push(fac);
  }
  // Si su OC está cancelada en Odoo, se dice.
  const ocs = anuladas.map((f) => /\(OC (P\d+)\)/.exec(f.descripcion)?.[1]).filter((x): x is string => Boolean(x));
  if (ocs.length) {
    const canceladas = new Set(
      (await odooSearchRead<{ name: string }>("purchase.order", [["name", "in", ocs], ["state", "=", "cancel"]], ["name"]).catch(() => [])).map((o) => o.name),
    );
    for (const f of anuladas) {
      const oc = /\(OC (P\d+)\)/.exec(f.descripcion)?.[1];
      if (oc && canceladas.has(oc)) f.observacion += "; la OC está cancelada en Odoo";
    }
  }
  return filas;
}

const NUM = '#,##0;\\-#,##0;"-"';

export async function excelComprasDelMes(empresaId: string, periodo: string): Promise<{ buffer: Buffer; nombre: string; filas: number }> {
  const filas = await comprasDelMes(empresaId, periodo);
  const [a, m] = periodo.split("-");
  const titulo = `Compras ${m}-${a}`;
  const libro = new ExcelJS.Workbook();
  const hoja = libro.addWorksheet(titulo);
  hoja.columns = [
    { header: "Tipo Doc", width: 8 },
    { header: "RUT Proveedor", width: 13 },
    { header: "Razon Social", width: 40 },
    { header: "Folio", width: 12 },
    { header: "Fecha Docto", width: 11 },
    { header: "Monto Exento", width: 11, style: { numFmt: NUM } },
    { header: "Monto Neto", width: 13, style: { numFmt: NUM } },
    { header: "Monto IVA Recuperable", width: 14, style: { numFmt: NUM } },
    { header: "Monto Total", width: 11, style: { numFmt: NUM } },
    { header: "Descripción / Concepto del gasto", width: 60 },
    { header: "Observación", width: 45 },
  ];
  const fuente = { name: "Arial", size: 10 };
  const borde = { style: "thin" as const };
  const bordes = { top: borde, left: borde, bottom: borde, right: borde };
  const encabezado = hoja.getRow(1);
  encabezado.height = 26.4;
  encabezado.eachCell((c) => {
    c.font = { ...fuente, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4E78" } };
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    c.border = bordes;
  });
  for (const f of filas) {
    const fila = hoja.addRow([f.tipo, f.rut, f.razonSocial, f.folio, fechaCl(f.fecha), f.exento, f.neto, f.iva, f.total, f.descripcion || null, f.observacion]);
    fila.eachCell({ includeEmpty: true }, (c, col) => {
      c.font = fuente;
      c.border = bordes;
      c.alignment = { vertical: "top", wrapText: col >= 10 };
      if (col >= 6 && col <= 9) c.numFmt = NUM;
    });
    if (f.marca) fila.getCell(11).fill = { type: "pattern", pattern: "solid", fgColor: { argb: f.marca === "pendiente" ? "FFF8CBAD" : "FFFFF2CC" } };
  }
  hoja.views = [{ state: "frozen", ySplit: 1 }];
  hoja.autoFilter = { from: "A1", to: `K${Math.max(1, filas.length + 1)}` };
  const buffer = Buffer.from(await libro.xlsx.writeBuffer());
  return { buffer, nombre: `Compras_${m}-${a}_con_descripcion.xlsx`, filas: filas.length };
}
