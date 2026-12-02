import { NextResponse } from "next/server";
import { contextoFinApi } from "@/lib/fin/datos";
import { exigirRol } from "@/lib/fin/flujos";
import { enviarDocumento, prepararEnvio, type FuenteDte } from "@/lib/fin/dte/envio-correo";

export const runtime = "nodejs";
export const maxDuration = 120;

const UUID = /^[0-9a-f-]{36}$/;

function fuenteDe(emisionId: string | null, archivoId: string | null): FuenteDte | null {
  if (emisionId && UUID.test(emisionId)) return { emisionId };
  if (archivoId && UUID.test(archivoId)) return { archivoId };
  return null;
}

const msg = (e: unknown, por = "No se pudo completar.") => (e instanceof Error ? e.message.replace(/^\[[^\]]+\]\s*/, "") : por);

/** Lo que el diálogo necesita antes de enviar: destinatario, asunto, mensaje y qué archivos hay. */
export async function GET(request: Request) {
  const ctx = await contextoFinApi();
  if (!ctx) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const u = new URL(request.url);
  const fuente = fuenteDe(u.searchParams.get("emision"), u.searchParams.get("archivo"));
  if (!fuente) return NextResponse.json({ error: "Documento inválido." }, { status: 400 });
  try {
    await exigirRol(ctx, "ventas_facturador", { accion: "enviar documentos al cliente" });
    return NextResponse.json({ ok: true, envio: await prepararEnvio(ctx, fuente) });
  } catch (e) {
    return NextResponse.json({ error: msg(e) }, { status: 409 });
  }
}

/** Envía el documento (multipart: campos de texto + archivos extra en «extras»). */
export async function POST(request: Request) {
  const ctx = await contextoFinApi();
  if (!ctx) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const fd = await request.formData().catch(() => null);
  if (!fd) return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  const texto = (k: string) => String(fd.get(k) ?? "");
  const fuente = fuenteDe(texto("emision") || null, texto("archivo") || null);
  if (!fuente) return NextResponse.json({ error: "Documento inválido." }, { status: 400 });
  try {
    await exigirRol(ctx, "ventas_facturador", { accion: "enviar documentos al cliente" });
  } catch (e) {
    return NextResponse.json({ error: msg(e, "No autorizado") }, { status: 403 });
  }
  const extras = await Promise.all(
    fd.getAll("extras").filter((x): x is File => x instanceof File && x.size > 0).map(async (x) => ({
      nombre: x.name.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 120) || "adjunto",
      tipo: x.type || "application/octet-stream",
      contenido: Buffer.from(await x.arrayBuffer()),
    })),
  );
  try {
    const r = await enviarDocumento(ctx, fuente, {
      destinatarios: texto("destinatarios"), copias: texto("copias"), asunto: texto("asunto"), mensaje: texto("mensaje"),
      incluirPdf: texto("incluirPdf") === "1", incluirXml: texto("incluirXml") === "1", extras,
    });
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    console.error("[dte] no se pudo enviar el documento:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: msg(e, "No se pudo enviar el correo.") }, { status: 502 });
  }
}
