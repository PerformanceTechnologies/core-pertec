import "server-only";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { arriendosVigentes, type ArriendoVigente, type HitoArriendo, type LineaArrendada } from "./arriendos-modelo";

/**
 * Arriendos vigentes por producto del inventario (ver `arriendos-modelo.ts` para la regla).
 * `excluirCotizacionId` deja fuera la cotización que se está mirando, para no avisarle de sí misma.
 */
export async function arriendosPorProducto(excluirCotizacionId?: string): Promise<Map<string, ArriendoVigente[]>> {
  const { data, error } = await supabaseAdmin
    .from("fin_cotizacion_lineas")
    .select("producto_id, cantidad, cotizacion_id, fin_cotizaciones!inner(numero, tipo, estado, cliente_id)")
    .not("producto_id", "is", null)
    .eq("fin_cotizaciones.tipo", "arriendo")
    .eq("fin_cotizaciones.estado", "aceptada")
    .limit(5000);
  if (error) throw new Error(`[fin] No se pudieron leer los arriendos: ${error.message}`);

  const lineas: LineaArrendada[] = (data ?? []).flatMap((r) => {
    const c = (Array.isArray(r.fin_cotizaciones) ? r.fin_cotizaciones[0] : r.fin_cotizaciones) as { numero: string; cliente_id: string | null } | null;
    if (!c || r.cotizacion_id === excluirCotizacionId) return [];
    return [{ productoId: r.producto_id as string, cantidad: Number(r.cantidad ?? 0), cotizacionId: r.cotizacion_id as string, numero: c.numero, clienteId: c.cliente_id }];
  });
  if (lineas.length === 0) return new Map();

  const cotIds = [...new Set(lineas.map((l) => l.cotizacionId))];
  const clienteIds = [...new Set(lineas.map((l) => l.clienteId).filter((x): x is string => !!x))];
  const [{ data: hs, error: eh }, { data: cs, error: ec }] = await Promise.all([
    supabaseAdmin.from("fin_hitos").select("cotizacion_id, estado_trabajo, periodo_desde, periodo_hasta").in("cotizacion_id", cotIds),
    clienteIds.length ? supabaseAdmin.from("finanzas_contactos").select("id, razon_social").in("id", clienteIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (eh) throw new Error(`[fin] No se pudieron leer los hitos de los arriendos: ${eh.message}`);
  if (ec) throw new Error(`[fin] No se pudieron leer los clientes de los arriendos: ${ec.message}`);

  const hitos: HitoArriendo[] = (hs ?? []).map((h) => ({
    cotizacionId: h.cotizacion_id as string,
    estadoTrabajo: (h.estado_trabajo as HitoArriendo["estadoTrabajo"]) ?? null,
    periodoDesde: (h.periodo_desde as string | null) ?? null,
    periodoHasta: (h.periodo_hasta as string | null) ?? null,
  }));
  const nombres = new Map((cs ?? []).map((c) => [c.id as string, c.razon_social as string]));
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" });
  return arriendosVigentes(lineas, hitos, (id) => nombres.get(id) ?? null, hoy);
}

/** Lo mismo como objeto simple, listo para pasarlo a un componente de cliente. */
export async function arriendosParaCliente(excluirCotizacionId?: string): Promise<Record<string, ArriendoVigente[]>> {
  return Object.fromEntries(await arriendosPorProducto(excluirCotizacionId));
}
