import "server-only";
import { boletasRecibidas } from "./dte/simplefactura";
import { proveedorDe } from "./dte/servicio";
import { boletasEntendidas, camposDe, mapearBoleta, type BoletaHonorarios } from "./honorarios-mapeo";
import { finDeMes } from "./reglas";

export type ResultadoHonorarios =
  | { ok: true; boletas: BoletaHonorarios[]; campos: string[] | null; aviso: string | null; sinImportar: boolean }
  | { ok: false; error: string };

/** Las boletas de honorarios recibidas en un mes («2026-11»), consultadas en el momento con la cuenta de SimpleFactura de la empresa. */
export async function boletasDelMes(empresaId: string, mes: string): Promise<ResultadoHonorarios> {
  try {
    const { cfg, cuenta } = await proveedorDe(empresaId, "consulta");
    const r = await boletasRecibidas(cuenta, cfg.emisor, `${mes}-01`, finDeMes(`${mes}-01`));
    const boletas = r.filas.map(mapearBoleta).sort((a, b) => (b.fecha ?? "").localeCompare(a.fecha ?? "") || a.folio.localeCompare(b.folio));
    return { ok: true, boletas, campos: boletasEntendidas(boletas) ? null : camposDe(r.filas), aviso: r.aviso, sinImportar: r.sinImportar };
  } catch (e) {
    console.error("[honorarios]", e instanceof Error ? e.message : e);
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo consultar SimpleFactura." };
  }
}
