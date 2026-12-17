import { NextRequest, NextResponse } from "next/server";
import { bearerCoincide } from "@/lib/cron-bearer";
import { horaEnSantiago, hoyEnSantiago } from "@/lib/graph-calendario";
import { correrAvisosCorreo } from "@/lib/avisos/correr";
import { correrSeguimientoCotizaciones } from "@/lib/fin/seguimiento-cotizaciones";

export const maxDuration = 300;

// Avisos por correo de cobranza, acreditación, flota y fondos por rendir (lib/avisos). Igual que los de arriendo: una
// vez al día, a las 8 de Chile. Vercel agenda en UTC fijo y Chile cambia de huso, así que hay dos corridas (11:10 y
// 12:10 UTC); la que cae a las 7 queda fuera de la ventana y la otra no repite nada, porque cada aviso se anota antes
// de enviarse. `?ahora=1` salta la ventana; `?simular=1` devuelve lo que tocaría sin enviar nada.
const HORA_DESDE = 8;
const HORA_HASTA = 18;

export async function GET(request: NextRequest) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || !bearerCoincide(request.headers.get("authorization"), secreto)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const sp = request.nextUrl.searchParams;
  const simular = sp.get("simular") === "1";
  const hora = horaEnSantiago();
  if (!simular && sp.get("ahora") !== "1" && (hora < HORA_DESDE || hora >= HORA_HASTA)) {
    return NextResponse.json({ ok: true, omitido: `En Chile son las ${hora}:00, fuera de la ventana de ${HORA_DESDE} a ${HORA_HASTA}.` });
  }
  try {
    const resultado = await correrAvisosCorreo(hoyEnSantiago().iso, { simular });
    for (const r of resultado) if (r.errores.length) console.error("[avisos-correo]", r.tipo, r.empresa, r.errores.slice(0, 20));
    // Las tareas de seguimiento de cotizaciones sin respuesta (lib/fin/seguimiento-cotizaciones.ts). Si fallan, los
    // avisos ya salieron igual.
    let seguimiento: Awaited<ReturnType<typeof correrSeguimientoCotizaciones>> | { error: string };
    try {
      seguimiento = await correrSeguimientoCotizaciones(hoyEnSantiago().iso, { simular });
      if (seguimiento.errores.length) console.error("[seguimiento-cotizaciones]", seguimiento.errores.slice(0, 20));
    } catch (e) {
      seguimiento = { error: e instanceof Error ? e.message : String(e) };
      console.error("[seguimiento-cotizaciones] falló:", seguimiento.error);
    }
    return NextResponse.json({ ok: true, simular, resultado, seguimiento });
  } catch (e) {
    console.error("[avisos-correo] la corrida falló:", e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
