import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { borrarArchivos, leerArchivo } from "@/lib/archivos/almacen";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { esReferenciaSharePoint, vistaPreviaDeSharePoint } from "@/lib/archivos/sharepoint-core";
import { RUTA_FIN, RUTA_LEADS, auditar, contextoFinApi, contextoLeadsApi } from "@/lib/fin/datos";
import { TIPOS_FOTO, contextoArriendoApi } from "@/lib/fin/arriendo-registros";

export const runtime = "nodejs";

/**
 * Quien solo tiene Leads ve y quita la documentación de leads y cotizaciones; Finanzas, todo. Las fotos de la
 * entrega y devolución de un arriendo las ven también quienes tienen Inventario.
 */
async function documento(id: string) {
  const ctxFin = await contextoFinApi();
  const ctxLeads = ctxFin ? null : await contextoLeadsApi();
  const ctx = ctxFin ?? ctxLeads ?? (await contextoArriendoApi());
  if (!ctx || !/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data: a } = await supabaseAdmin.from("fin_adjuntos").select("*").eq("id", id).eq("empresa_id", ctx.empresa.id).maybeSingle();
  if (!a) return null;
  const fotoDeArriendo = (TIPOS_FOTO as readonly string[]).includes(a.entidad_tipo);
  if (!ctxFin && !(ctxLeads && ["cotizacion", "oportunidad"].includes(a.entidad_tipo)) && !fotoDeArriendo) return null;
  return { ctx, a };
}

/** El archivo para verlo en la ventana (inline, no como descarga). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const d = await documento((await params).id);
  if (!d) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  // ?vista=1: la vista previa de SharePoint (sirve para Word y archivos grandes).
  if (new URL(request.url).searchParams.get("vista") === "1") {
    const url = esReferenciaSharePoint(String(d.a.ruta)) ? await vistaPreviaDeSharePoint(String(d.a.ruta)) : null;
    return NextResponse.json({ url });
  }
  const contenido = await leerArchivo("finanzas", String(d.a.ruta));
  if (!contenido) return NextResponse.json({ error: "No se pudo leer el archivo." }, { status: 502 });
  // El MIME lo declaró quien subió el archivo. Un XML, HTML o SVG abierto en la ventana puede correr
  // scripts con la sesión del Core, así que esos se bajan en vez de mostrarse (igual que app/api/archivos).
  const mime = String(d.a.mime ?? "application/octet-stream");
  const peligroso = /html|svg|xml|javascript/i.test(mime);
  return new NextResponse(new Uint8Array(contenido), {
    headers: {
      "Content-Type": peligroso ? "application/octet-stream" : mime,
      "Content-Disposition": `${peligroso ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(String(d.a.nombre))}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** Quita el documento: el archivo (SharePoint o respaldo) y su registro. */
export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const d = await documento((await params).id);
  if (!d) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  await borrarArchivos("finanzas", [String(d.a.ruta)]);
  const { error } = await supabaseAdmin.from("fin_adjuntos").delete().eq("id", d.a.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await auditar(d.ctx, "fin_adjuntos", String(d.a.entidad_id), "quitar adjunto", String(d.a.nombre));
  revalidatePath(RUTA_FIN, "layout");
  revalidatePath(RUTA_LEADS, "layout");
  return NextResponse.json({ ok: true });
}
