import { NextRequest, NextResponse } from "next/server";
import { contextoFinApi } from "@/lib/fin/datos";
import { completarRecibidosDesdeOdoo } from "@/lib/fin/dte/recibidos-odoo";

export const runtime = "nodejs";
export const maxDuration = 300;

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Completa con Odoo el PDF y el XML de los recibidos que están «Sin archivo» en Facturación › Recibidos.
 * Solo administradores, para la empresa activa. Lo usa el botón «Traer de Odoo» de Recibidos (con &formato=json). Se puede repetir: lo que ya tiene archivo no se toca.
 *   /api/finanzas/dte/recibidos-odoo?desde=2026-11-01
 * Lo mismo corre cada día con el cron de recibidos (últimos 60 días).
 */
export async function GET(request: NextRequest) {
  const ctx = await contextoFinApi();
  if (!ctx || ctx.usuario.rol !== "admin") return NextResponse.json({ error: "Solo administradores." }, { status: 403 });
  const d = request.nextUrl.searchParams.get("desde") ?? "";
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : "2026-01-01";
  const empresa = { id: ctx.empresa.id, nombre: ctx.empresa.nombre, rut: (ctx.empresa as { rut?: string | null }).rut ?? null };

  if (request.nextUrl.searchParams.get("formato") === "json") {
    try {
      return NextResponse.json(await completarRecibidosDesdeOdoo(empresa, { desde, hasta: Date.now() + 270_000 }));
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
    }
  }

  const cod = new TextEncoder();
  const flujo = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const escribir = (html: string) => ctrl.enqueue(cod.encode(html));
      escribir(`<!doctype html><meta charset="utf-8"><title>Recibidos desde Odoo</title><body style="font:13px/1.5 system-ui;margin:24px"><!-- ${" ".repeat(2048)} -->`);
      escribir(`<h3>Recibidos sin archivo: PDF y XML desde Odoo (desde ${esc(desde)})</h3>`);
      try {
        const r = await completarRecibidosDesdeOdoo(empresa, { desde, hasta: Date.now() + 270_000, alAvanzar: (t) => escribir(`<div>${esc(t)}</div>`) });
        const titulo = r.pendientes > 0 ? `⏳ Faltan ${r.pendientes}: recarga para seguir.` : r.errores.length ? `⚠️ Terminó con ${r.errores.length} errores.` : "✅ Listo.";
        escribir(`<p><b>${esc(titulo)}</b></p><p>Sin archivo ${r.sinArchivo} · en Odoo ${r.enOdoo} · completados desde Odoo ${r.completados} · PDF de SimpleFactura ${r.deSimpleFactura}</p>${r.errores.map((e) => `<div style="color:#c0262d">${esc(e)}</div>`).join("")}<pre>${esc(JSON.stringify(r))}</pre>`);
      } catch (e) {
        escribir(`<p style="color:#c0262d"><b>Falló:</b> ${esc(e instanceof Error ? e.message : String(e))}</p>`);
      }
      ctrl.close();
    },
  });
  return new Response(flujo, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
