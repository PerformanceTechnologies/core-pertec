import { NextResponse } from "next/server";
import { contextoFinApi } from "@/lib/fin/datos";
import { excelComprasDelMes } from "@/lib/fin/automatizaciones/compras-mes";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Excel de las compras del mes con su descripción: /api/finanzas/automatizaciones/compras-mes?periodo=AAAA-MM */
export async function GET(req: Request) {
  const ctx = await contextoFinApi();
  if (!ctx) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const periodo = new URL(req.url).searchParams.get("periodo") ?? "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)) return NextResponse.json({ error: "Período inválido (AAAA-MM)" }, { status: 400 });
  try {
    const { buffer, nombre } = await excelComprasDelMes(ctx.empresa.id, periodo);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${nombre}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se pudo generar el Excel" }, { status: 500 });
  }
}
