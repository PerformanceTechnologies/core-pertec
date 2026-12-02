import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { contextoFinApi, RUTA_FIN } from "@/lib/fin/datos";
import { migrarComprasDesdeOdoo, type AvanceCompras } from "@/lib/migracion-odoo-compras";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Se deja de bajar archivos e imprimir PDFs a los 4 minutos y medio: lo que falte sigue al recargar. */
const PRESUPUESTO_MS = 270_000;

const esc = (t: unknown) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const ESTILO = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Compras desde Odoo</title>
<style>body{font:14px/1.45 system-ui,sans-serif;margin:24px;color:#1f1f1f;background:#fafafa}h1{font-size:18px;margin:0 0 4px}
.l{font:12px/1.5 ui-monospace,monospace;padding:1px 0}.creada,.se{color:#0a7a3d}.ya{color:#777}.error{color:#c0262d}.mano{color:#b26b00}.arch{color:#1f5f99}
.aviso{padding:10px 14px;border-radius:10px;background:#fff6e0;border:1px solid #f0d9a0;margin:10px 0}
.fin{margin-top:16px;padding:14px;border-radius:10px;background:#fff;border:1px solid #ddd}pre{white-space:pre-wrap;font-size:12px}</style></head><body>`;

/**
 * Trae las órdenes de compra de Odoo a Compras del Core. Solo administradores. Por omisión SOLO SIMULA:
 *   /api/finanzas/migrar-odoo-compras                       → dice qué haría, sin grabar nada
 *   /api/finanzas/migrar-odoo-compras?grabar=1              → crea las compras y guarda sus archivos
 *   &corte=2026-11-01                                       → antes de esa fecha quedan «Histórica (Odoo)»
 * Se puede repetir: lo que ya está no se vuelve a crear ni a subir. Ver lib/migracion-odoo-compras.ts.
 */
export async function GET(request: NextRequest) {
  const ctx = await contextoFinApi();
  if (!ctx || ctx.usuario.rol !== "admin") return NextResponse.json({ error: "Solo administradores." }, { status: 403 });

  const q = request.nextUrl.searchParams;
  const simular = q.get("grabar") !== "1";
  const corte = /^\d{4}-\d{2}-\d{2}$/.test(q.get("corte") ?? "") ? q.get("corte")! : "2026-11-01";
  const hasta = Date.now() + PRESUPUESTO_MS;

  const cod = new TextEncoder();
  const flujo = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const escribir = (html: string) => ctrl.enqueue(cod.encode(html));
      escribir(`${ESTILO}<!-- ${" ".repeat(2048)} -->`);
      escribir(`<h1>Compras desde Odoo · ${esc(ctx.empresa.nombre)}</h1>`);
      escribir(simular
        ? `<div class="aviso"><b>Simulación:</b> no se graba nada. Revisa la lista y, si está bien, abre este mismo enlace con <code>&amp;grabar=1</code>.</div>`
        : `<p>Grabando. No cierres esta pestaña hasta que aparezca el resumen al final.</p>`);
      escribir(`<p>Antes del ${esc(corte.split("-").reverse().join("-"))} quedan «Histórica (Odoo)»; desde esa fecha, activas.</p><div class="l">Leyendo Odoo…</div>`);
      try {
        const r = await migrarComprasDesdeOdoo({
          ctx, corte, simular, hasta,
          alAvanzar: (a: AvanceCompras) => {
            const clase = a.estado === "creada" ? "creada" : a.estado === "se crearía" ? "se" : a.estado === "ya estaba" ? "ya" : a.estado === "cargada a mano" ? "mano" : a.estado === "archivos" ? "arch" : "error";
            escribir(`<div class="l ${clase}">[${a.n}/${a.total}] ${esc(a.oc)} — ${esc(a.estado)}${a.detalle ? `: ${esc(a.detalle)}` : ""}</div>`);
          },
        });
        if (!simular) revalidatePath(RUTA_FIN, "layout");
        const titulo = r.pendientes > 0
          ? `⏳ Faltan los archivos de ${r.pendientes} compra(s): se acabó el tiempo. Recarga esta página para seguir (lo hecho no se repite).`
          : r.errores.length > 0 ? `⚠️ Terminó con ${r.errores.length} error(es).` : simular ? "✅ Simulación lista." : "✅ Listo, todo importado.";
        escribir(`<div class="fin"><b>${esc(titulo)}</b><p>
          En Odoo ${r.encontradas} · ${simular ? "se crearían" : "creadas"} ${simular ? r.historicas + r.activas + r.anuladas : r.creadas}
          (${r.historicas} históricas, ${r.activas} activas, ${r.anuladas} anuladas) · ya estaban ${r.yaEstaban} · cargadas a mano antes ${r.cargadasAMano}<br>
          Facturas ligadas ${r.facturasLigadas} · no encontradas en el Core ${r.facturasNoEncontradas.length} · proveedores ${simular ? "por crear" : "nuevos"} ${r.proveedoresNuevos}
          ${simular ? "" : `<br>Archivos: ${r.archivos.deOdoo} de Odoo, ${r.archivos.pdfArmados} PDF de OC, ${r.archivos.yaEstaban} ya estaban`}</p>
          <pre>${esc(JSON.stringify(r, null, 2))}</pre></div>`);
      } catch (e) {
        escribir(`<div class="fin error"><b>Falló:</b> ${esc(e instanceof Error ? e.message : String(e))}</div>`);
      }
      escribir("</body></html>");
      ctrl.close();
    },
  });
  return new Response(flujo, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
