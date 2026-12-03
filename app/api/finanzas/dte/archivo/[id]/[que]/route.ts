import { NextResponse } from "next/server";
import { contextoFinApi } from "@/lib/fin/datos";
import { filaDelArchivo, refArchivo } from "@/lib/fin/dte/archivo";
import { pdfResumenSii } from "@/lib/fin/dte/resumen-pdf";
import { abrirDeSharePoint } from "@/lib/archivos/sharepoint-core";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";

/**
 * PDF o XML archivado en SharePoint: /api/finanzas/dte/archivo/<fila>/pdf o /xml. Solo de la empresa activa.
 * Si el documento no tiene PDF (llegó del SII solo con los montos), /pdf entrega un RESUMEN armado con esos montos,
 * marcado como tal. También acepta r-<id> para un recibido de la bandeja que todavía no está en el archivo.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; que: string }> }) {
  const { id, que } = await params;
  const ctx = await contextoFinApi();
  if (!ctx) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const deBandeja = id.startsWith("r-");
  const uuid = deBandeja ? id.slice(2) : id;
  if (!/^[0-9a-f-]{36}$/.test(uuid) || (que !== "pdf" && que !== "xml")) return NextResponse.json({ error: "No existe" }, { status: 404 });
  const r = deBandeja ? null : await refArchivo(ctx.empresa.id, uuid, que);
  if (!r) {
    if (que === "xml") return NextResponse.json({ error: "Este documento no tiene XML: el SII informa solo los montos. Pídeselo al proveedor y súbelo con «Subir documento»." }, { status: 404 });
    return resumen(ctx.empresa, uuid, deBandeja);
  }
  try {
    const a = await abrirDeSharePoint(r.ref);
    const nombre = encodeURIComponent(r.nombre);
    const descargar = que === "xml" || new URL(req.url).searchParams.get("descargar") === "1";
    return new NextResponse(a.respuesta.body, {
      headers: {
        "Content-Type": que === "pdf" ? "application/pdf" : "application/xml",
        "Content-Disposition": `${descargar ? "attachment" : "inline"}; filename*=UTF-8''${nombre}`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se pudo abrir el archivo." }, { status: 502 });
  }
}

async function resumen(empresa: { id: string; nombre: string }, id: string, deBandeja: boolean) {
  let d: Parameters<typeof pdfResumenSii>[0] | null = null;
  const propia = { nombre: empresa.nombre, rut: (empresa as { rut?: string | null }).rut ?? null };
  if (deBandeja) {
    const { data: b } = await supabaseAdmin.from("fin_dte_recibidos").select("*").eq("id", id).eq("empresa_id", empresa.id).maybeSingle();
    if (b) d = { clase: "recibido", tipoDte: b.tipo_dte, folio: String(b.folio), fecha: b.fecha_emision, rut: b.rut_emisor, nombre: b.razon_social, neto: b.neto, iva: b.iva, exento: b.exento, total: b.total, empresa: propia };
  } else {
    const f = await filaDelArchivo(empresa.id, id);
    if (f) d = { clase: f.clase === "emitido" ? "emitido" : "recibido", tipoDte: f.tipoDte, folio: f.folio, fecha: f.fecha, rut: f.rut, nombre: f.nombre, neto: f.neto, iva: f.iva, exento: f.exento, total: f.total, empresa: propia };
  }
  if (!d) return NextResponse.json({ error: "Ese documento no existe." }, { status: 404 });
  const pdf = await pdfResumenSii(d);
  return new NextResponse(Buffer.from(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(`Resumen SII ${d.folio ?? ""} ${d.nombre ?? ""}.pdf`)}`, "Cache-Control": "private, no-store" },
  });
}
