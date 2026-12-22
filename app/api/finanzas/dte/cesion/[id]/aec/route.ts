import { NextResponse } from "next/server";
import { contextoFinApi } from "@/lib/fin/datos";
import { exigirRol } from "@/lib/fin/flujos";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";

/** El AEC guardado de una cesión cargada desde otra plataforma (solo de la empresa activa). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await contextoFinApi();
  if (!ctx) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: "No existe" }, { status: 404 });
  try {
    await exigirRol(ctx, "tesoreria_factoring", { accion: "descargar el AEC" });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No autorizado" }, { status: 403 });
  }
  const { data } = await supabaseAdmin.from("fin_dte_cesiones").select("folio, respuesta").eq("id", id).eq("empresa_id", ctx.empresa.id).maybeSingle();
  const fila = data as { folio: string; respuesta: { aec?: string } | null } | null;
  const xml = fila?.respuesta?.aec;
  if (!xml) return NextResponse.json({ error: "Esta cesión no tiene un AEC guardado." }, { status: 404 });
  return new NextResponse(Buffer.from(xml, "latin1"), {
    headers: { "Content-Type": "application/xml; charset=ISO-8859-1", "Content-Disposition": `attachment; filename="AEC-factura-${fila?.folio}.xml"`, "Cache-Control": "private, no-store" },
  });
}
