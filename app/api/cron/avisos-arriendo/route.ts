import { NextRequest, NextResponse } from "next/server";
import { bearerCoincide } from "@/lib/cron-bearer";
import { horaEnSantiago, hoyEnSantiago } from "@/lib/graph-calendario";
import { correrAvisosArriendo } from "@/lib/fin/avisos-arriendo";

export const maxDuration = 300;

// Los avisos salen UNA vez al día, a las 8 de la mañana de Chile. Vercel agenda en UTC fijo y Chile cambia de huso
// (UTC-3 en verano, UTC-4 en invierno), así que hay dos corridas: 11:00 UTC (las 8 en verano) y 12:00 UTC (las 8 en
// invierno). La que cae a las 7 queda fuera de la ventana y no hace nada; la que cae a las 9 no repite nada, porque
// cada aviso se anota antes de enviarse (hito + tipo + día).
const HORA_DESDE = 8;
const HORA_HASTA = 18;

export async function GET(request: NextRequest) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || !bearerCoincide(request.headers.get("authorization"), secreto)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const hora = horaEnSantiago();
  if (request.nextUrl.searchParams.get("ahora") !== "1" && (hora < HORA_DESDE || hora >= HORA_HASTA)) {
    return NextResponse.json({ ok: true, omitido: `En Chile son las ${hora}:00, fuera de la ventana de ${HORA_DESDE} a ${HORA_HASTA}.` });
  }
  try {
    const resultado = await correrAvisosArriendo(hoyEnSantiago().iso);
    for (const r of resultado) if (r.errores.length) console.error("[avisos-arriendo]", r.empresa, r.errores.slice(0, 20));
    return NextResponse.json({ ok: true, resultado });
  } catch (e) {
    console.error("[avisos-arriendo] la corrida falló:", e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
