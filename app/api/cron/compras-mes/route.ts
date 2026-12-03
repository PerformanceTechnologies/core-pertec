import { NextRequest, NextResponse } from "next/server";
import { bearerCoincide } from "@/lib/cron-bearer";
import { hoyEnSantiago } from "@/lib/graph-calendario";
import { correrComprasDelMes } from "@/lib/fin/automatizaciones/compras-mes";

export const maxDuration = 300;

// Una vez al día (13:00 UTC = 9 o 10 de la mañana en Chile). Cada empresa con el envío activo manda el Excel de
// compras del mes anterior el día del mes que eligió en Configuración › Automatizaciones (si ese día falló, el
// siguiente). El período enviado se anota, así que correrlo de nuevo no repite nada.
export async function GET(request: NextRequest) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || !bearerCoincide(request.headers.get("authorization"), secreto)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  try {
    const resultado = await correrComprasDelMes(hoyEnSantiago().iso);
    for (const r of resultado) if (r.error) console.error("[compras-mes]", r.empresa, r.error);
    return NextResponse.json({ ok: true, resultado });
  } catch (e) {
    console.error("[compras-mes] la corrida falló:", e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
