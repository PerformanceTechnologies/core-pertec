import "server-only";
import { supabaseAdmin } from "./supabase-admin";
import { actualizarProducto, crearTransferencia, validarTransferencia } from "./inventario";

// -----------------------------------------------------------------------------
//  Ubicación «No operativo» de cada bodega (supabase/inventario/0013_ubicacion_no_operativo.sql).
//
//  Es de un tipo propio, no «interna»: como todo el Inventario cuenta solo las internas, lo que está
//  ahí no suma al stock ni a la disponibilidad. Igual que con la merma, el saldo se calcula con los
//  movimientos hechos (entró menos salió), porque la base solo guarda cantidades de las internas.
// -----------------------------------------------------------------------------

export const MIGRACION_NO_OPERATIVO = "supabase/inventario/0013_ubicacion_no_operativo.sql";

/** La ubicación «No operativo» de una bodega, o null si todavía no existe (falta la migración). */
export async function ubicacionNoOperativa(almacenId: string): Promise<string | null> {
  const { data } = await supabaseAdmin.from("inv_ubicaciones").select("id").eq("tipo", "no_operativo").eq("almacen_id", almacenId).eq("activo", true).limit(1).maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

export interface UnidadesNoOperativas { almacenId: string; almacen: string; ubicacionId: string; cantidad: number }

/** Cuántas unidades de un producto hay en «No operativo», por bodega. Solo las que tienen saldo. */
export async function noOperativasDeProducto(productoId: string): Promise<UnidadesNoOperativas[]> {
  const { data: ubis } = await supabaseAdmin.from("inv_ubicaciones").select("id, almacen_id").eq("tipo", "no_operativo");
  const ids = (ubis ?? []).map((u) => u.id as string);
  if (ids.length === 0) return [];
  const [entran, salen, { data: als }] = await Promise.all([
    supabaseAdmin.from("inv_movimientos").select("ubicacion_destino_id, cantidad").eq("producto_id", productoId).eq("estado", "hecho").in("ubicacion_destino_id", ids),
    supabaseAdmin.from("inv_movimientos").select("ubicacion_origen_id, cantidad").eq("producto_id", productoId).eq("estado", "hecho").in("ubicacion_origen_id", ids),
    supabaseAdmin.from("inv_almacenes").select("id, nombre"),
  ]);
  const saldo = new Map<string, number>();
  for (const m of entran.data ?? []) saldo.set(m.ubicacion_destino_id as string, (saldo.get(m.ubicacion_destino_id as string) ?? 0) + Number(m.cantidad));
  for (const m of salen.data ?? []) saldo.set(m.ubicacion_origen_id as string, (saldo.get(m.ubicacion_origen_id as string) ?? 0) - Number(m.cantidad));
  const nombre = new Map((als ?? []).map((a) => [a.id as string, a.nombre as string]));
  return (ubis ?? [])
    .map((u) => ({ almacenId: u.almacen_id as string, almacen: nombre.get(u.almacen_id as string) ?? "Bodega", ubicacionId: u.id as string, cantidad: Math.round((saldo.get(u.id as string) ?? 0) * 1e4) / 1e4 }))
    .filter((u) => u.cantidad > 1e-9);
}

/** Las unidades buenas de un producto: lo que hay en ubicaciones internas, en todas las bodegas. */
export async function stockBueno(productoId: string): Promise<number> {
  const [{ data: internas }, { data: quants }] = await Promise.all([
    supabaseAdmin.from("inv_ubicaciones").select("id").eq("tipo", "interna"),
    supabaseAdmin.from("inv_quants").select("ubicacion_id, cantidad").eq("producto_id", productoId),
  ]);
  const ok = new Set((internas ?? []).map((u) => u.id as string));
  return Math.round((quants ?? []).filter((q) => ok.has(q.ubicacion_id as string)).reduce((s, q) => s + Number(q.cantidad), 0) * 1e4) / 1e4;
}

/**
 * «Reparado»: pasa unidades de «No operativo» al stock de la misma bodega, con un movimiento que queda en el historial.
 * Si el producto estaba marcado como no operativo, vuelve a operativo: ya hay unidades buenas.
 */
export async function repararNoOperativo(d: { productoId: string; almacenId: string; cantidad: number; creadoPor: string }): Promise<void> {
  if (!Number.isFinite(d.cantidad) || d.cantidad <= 0) throw new Error("[inventario] La cantidad tiene que ser mayor que 0.");
  const enBodega = (await noOperativasDeProducto(d.productoId)).find((u) => u.almacenId === d.almacenId);
  if (!enBodega || d.cantidad > enBodega.cantidad) throw new Error(`[inventario] Solo hay ${enBodega?.cantidad ?? 0} unidades no operativas en esa bodega.`);
  const { data: stock } = await supabaseAdmin.from("inv_ubicaciones").select("id").eq("almacen_id", d.almacenId).eq("tipo", "interna").eq("es_stock_principal", true).eq("activo", true).limit(1).maybeSingle();
  if (!stock) throw new Error("[inventario] Esa bodega no tiene una ubicación de stock principal.");
  const { data: tipo } = await supabaseAdmin.from("inv_tipos_operacion").select("id").eq("clase", "interna").eq("activo", true).limit(1).maybeSingle();
  if (!tipo) throw new Error("[inventario] Falta un tipo de operación interna en el inventario.");
  const id = await crearTransferencia({
    tipoOperacionId: tipo.id as string, nota: "Equipo reparado: vuelve al stock", creadoPor: d.creadoPor,
    ubicacionOrigenId: enBodega.ubicacionId, ubicacionDestinoId: stock.id as string,
    lineas: [{ productoId: d.productoId, cantidad: d.cantidad }],
  });
  await validarTransferencia(id);
  const { data: p } = await supabaseAdmin.from("inv_productos").select("estado_operativo").eq("id", d.productoId).maybeSingle();
  if (p?.estado_operativo === "no_operativo") await actualizarProducto(d.productoId, { estado_operativo: "operativo" });
}
