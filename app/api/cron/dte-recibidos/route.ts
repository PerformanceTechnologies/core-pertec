import { NextRequest, NextResponse } from "next/server";
import { bearerCoincide } from "@/lib/cron-bearer";
import { sincronizarRecibidosAutomatico } from "@/lib/fin/dte/servicio";
import { completarRecibidosDesdeOdoo } from "@/lib/fin/dte/recibidos-odoo";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const maxDuration = 300;

/**
 * Una vez al día: trae de SimpleFactura los documentos recibidos de los últimos 30 días para cada empresa con su cuenta
 * cargada (Administración › Integraciones). Sin cuenta, no hace nada. Después, a los recibidos de los últimos 60 días que
 * siguen sin PDF o XML les busca el archivo en Odoo (solo la empresa que factura en Odoo). Protegido con CRON_SECRET.
 */
export async function GET(request: NextRequest) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || !bearerCoincide(request.headers.get("authorization"), secreto)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const inicio = Date.now();
  const resultado = await sincronizarRecibidosAutomatico();

  const desde = new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10);
  const odoo: { empresa: string; completados?: number; enOdoo?: number; errores?: number; error?: string }[] = [];
  const { data: empresas } = await supabaseAdmin.from("empresas").select("id, nombre, rut");
  for (const e of empresas ?? []) {
    try {
      const r = await completarRecibidosDesdeOdoo({ id: e.id as string, nombre: e.nombre as string, rut: (e.rut as string | null) ?? null }, { desde, hasta: inicio + 270_000 });
      if (r.enOdoo > 0) odoo.push({ empresa: e.nombre as string, completados: r.completados, enOdoo: r.enOdoo, errores: r.errores.length });
    } catch (err) {
      odoo.push({ empresa: e.nombre as string, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return NextResponse.json({ ok: true, resultado, odoo });
}
