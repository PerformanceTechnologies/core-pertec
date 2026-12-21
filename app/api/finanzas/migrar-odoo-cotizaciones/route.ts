import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { contextoLeads, RUTA_LEADS } from "@/lib/fin/datos";
import { migrarCotizacionesDesdeOdoo, type AvanceCotizaciones } from "@/lib/migracion-odoo-cotizaciones";

export const runtime = "nodejs";
export const maxDuration = 300;

const esc = (t: unknown) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const ESTILO = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cotizaciones desde Odoo</title>
<style>body{font:14px/1.45 system-ui,sans-serif;margin:24px;color:#1f1f1f;background:#fafafa}h1{font-size:18px;margin:0 0 4px}
.l{font:12px/1.5 ui-monospace,monospace;padding:1px 0}.creada,.se{color:#0a7a3d}.ya{color:#777}.error{color:#c0262d}
.aviso{padding:10px 14px;border-radius:10px;background:#fff6e0;border:1px solid #f0d9a0;margin:10px 0}
.fin{margin-top:16px;padding:14px;border-radius:10px;background:#fff;border:1px solid #ddd}</style></head><body>`;

/**
 * Trae las cotizaciones de Odoo a Leads como «Históricas (Odoo)». Solo administradores. Por omisión SOLO SIMULA:
 *   /api/finanzas/migrar-odoo-cotizaciones            → dice qué haría, sin grabar nada
 *   /api/finanzas/migrar-odoo-cotizaciones?grabar=1   → crea las cotizaciones históricas
 * Se puede repetir: lo que ya está no se vuelve a crear. Ver lib/migracion-odoo-cotizaciones.ts.
 */
export async function GET(request: NextRequest) {
  const ctx = await contextoLeads().catch(() => null);
  if (!ctx || ctx.usuario.rol !== "admin") return NextResponse.json({ error: "Solo administradores." }, { status: 403 });
  const simular = request.nextUrl.searchParams.get("grabar") !== "1";

  const cod = new TextEncoder();
  const flujo = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const escribir = (html: string) => ctrl.enqueue(cod.encode(html));
      escribir(`${ESTILO}<!-- ${" ".repeat(2048)} -->`);
      escribir(`<h1>Cotizaciones desde Odoo · ${esc(ctx.empresa.nombre)}</h1>`);
      escribir(simular
        ? `<div class="aviso"><b>Simulación:</b> no se graba nada. Revisa la lista y, si está bien, abre este mismo enlace con <code>?grabar=1</code>.</div>`
        : `<p>Grabando. No cierres esta pestaña hasta que aparezca el resumen al final.</p>`);
      escribir(`<p>Todas quedan como «Históricas (Odoo)»: solo se consultan y no cuentan en indicadores ni avisos.</p><div class="l">Leyendo Odoo…</div>`);
      try {
        const r = await migrarCotizacionesDesdeOdoo({
          ctx, simular,
          alAvanzar: (a: AvanceCotizaciones) => {
            const clase = a.estado === "creada" ? "creada" : a.estado === "se crearía" ? "se" : a.estado === "ya estaba" ? "ya" : "error";
            escribir(`<div class="l ${clase}">[${a.n}/${a.total}] ${esc(a.cotizacion)} — ${esc(a.estado)}${a.detalle ? `: ${esc(a.detalle)}` : ""}</div>`);
          },
        });
        if (!simular) revalidatePath(RUTA_LEADS, "layout");
        const estados = Object.entries(r.porEstado).map(([e, n]) => `${n} ${e}`).join(", ") || "ninguna nueva";
        const titulo = r.errores.length ? `⚠️ Terminó con ${r.errores.length} error(es).` : simular ? "✅ Simulación lista." : "✅ Listo, todo importado.";
        escribir(`<div class="fin"><b>${esc(titulo)}</b><p>
          En Odoo ${r.encontradas} · ${simular ? "se crearían" : "creadas"} ${simular ? r.encontradas - r.yaEstaban : r.creadas} (${esc(estados)}) · ya estaban ${r.yaEstaban}<br>
          Clientes ${simular ? "por agregar" : "agregados"} ${r.clientesNuevos}${r.sinCliente ? ` · sin cliente en el Core ${r.sinCliente}` : ""}</p>
          ${r.errores.length ? `<p class="error">${r.errores.map(esc).join("<br>")}</p>` : ""}</div>`);
      } catch (e) {
        escribir(`<div class="fin error"><b>Falló:</b> ${esc(e instanceof Error ? e.message : String(e))}</div>`);
      }
      escribir("</body></html>");
      ctrl.close();
    },
  });
  return new Response(flujo, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
