import { NextResponse } from "next/server";
import { contextoFinApi } from "@/lib/fin/datos";
import { pdfHonorario } from "@/lib/fin/honorarios";

export const runtime = "nodejs";

/**
 * El PDF de una boleta de honorarios recibida. Lo entrega SimpleFactura en el momento (el Core no guarda copia).
 * Trae nombre y RUT de una persona: solo la administración, y de la empresa activa.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await contextoFinApi();
  if (!ctx || ctx.usuario.rol !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: "No existe" }, { status: 404 });
  try {
    const pdf = await pdfHonorario(ctx.empresa.id, id);
    if (!pdf) return NextResponse.json({ error: "No existe" }, { status: 404 });
    return new NextResponse(new Uint8Array(pdf.contenido), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(pdf.nombre)}.pdf`, "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    console.error("[honorarios] PDF", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se pudo obtener la boleta." }, { status: 502 });
  }
}
