import "server-only";
import { supabaseAdmin } from "../supabase-admin";
import { cargarVistaDe, type ContextoFin } from "./datos";
import { lineaNeta } from "./modelo";
import { cuentaPorProducto, type RegistroParaCuenta, type ResultadoDevolucion, type TipoRegistro } from "./arriendo-registros-modelo";
import { rentabilidadEquipos, type HitoRenta, type LineaRenta, type ProductoRenta, type ResumenRenta } from "./rentabilidad-equipos";

// Lee lo que necesita la rentabilidad por equipo (lib/fin/rentabilidad-equipos.ts) para la empresa activa.

/* eslint-disable @typescript-eslint/no-explicit-any */
const n = (v: any): number => (v === null || v === undefined ? 0 : Number(v));

function revienta(que: string, error: { message: string } | null) {
  if (error) throw new Error(`No se pudo leer ${que}: ${error.message}`);
}

/** Supabase entrega hasta 1000 filas por consulta: se pide por páginas. */
async function todas(armar: () => any, que: string): Promise<any[]> {
  const salida: any[] = [];
  for (let desde = 0; desde < 100_000; desde += 1000) {
    const { data, error } = await armar().range(desde, desde + 999);
    revienta(que, error);
    salida.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return salida;
}

async function porIds(tabla: string, columnas: string, columna: string, ids: string[]): Promise<any[]> {
  const salida: any[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabaseAdmin.from(tabla).select(columnas).in(columna, ids.slice(i, i + 200));
    revienta(tabla, error);
    salida.push(...(data ?? []));
  }
  return salida;
}

export async function rentabilidadDeEmpresa(ctx: ContextoFin): Promise<ResumenRenta> {
  const e = ctx.empresa.id;
  const [v, lineasR, productosR, ubicacionesR, registrosR] = await Promise.all([
    cargarVistaDe(ctx),
    todas(
      () =>
        supabaseAdmin
          .from("fin_cotizacion_lineas")
          .select("id, cotizacion_id, producto_id, cantidad, precio_unitario, descuento_pct, meses, fin_cotizaciones!inner(tipo, empresa_id)")
          .eq("fin_cotizaciones.tipo", "arriendo")
          .eq("fin_cotizaciones.empresa_id", e)
          .order("id"),
      "las líneas de las cotizaciones de arriendo",
    ),
    todas(() => supabaseAdmin.from("inv_productos").select("id, nombre, sku, costo").eq("empresa_id", e).order("id"), "los productos"),
    // Unidades propias: en bodega o no operativas (la merma ya no es del inventario).
    supabaseAdmin.from("inv_ubicaciones").select("id").in("tipo", ["interna", "no_operativo"]),
    todas(() => supabaseAdmin.from("fin_arriendo_registros").select("id, tipo, estado").eq("empresa_id", e).eq("estado", "validado").order("id"), "los registros de arriendo"),
  ]);
  revienta("las ubicaciones", ubicacionesR.error);

  const lineas: LineaRenta[] = lineasR.map((l) => ({
    cotizacionId: String(l.cotizacion_id),
    productoId: l.producto_id ? String(l.producto_id) : null,
    cantidad: n(l.cantidad),
    neto: lineaNeta({ cantidad: n(l.cantidad), precioUnitario: n(l.precio_unitario), descuentoPct: n(l.descuento_pct), meses: l.meses === null ? null : n(l.meses) }),
  }));
  const ids = [...new Set(lineas.map((l) => l.productoId).filter((x): x is string => Boolean(x)))];
  const propios = productosR.filter((p) => ids.includes(String(p.id)));

  // Unidades: stock en bodega + no operativo + lo que está afuera arrendado (entregas validadas sin devolver).
  const ubicaciones = new Set((ubicacionesR.data ?? []).map((u) => String(u.id)));
  const [quants, lineasReg] = await Promise.all([
    porIds("inv_quants", "producto_id, ubicacion_id, cantidad", "producto_id", propios.map((p) => String(p.id))),
    porIds("fin_arriendo_registro_lineas", "registro_id, producto_id, cantidad, resultado", "registro_id", registrosR.map((r) => String(r.id))),
  ]);
  const enStock = new Map<string, number>();
  for (const q of quants) if (ubicaciones.has(String(q.ubicacion_id))) enStock.set(String(q.producto_id), (enStock.get(String(q.producto_id)) ?? 0) + n(q.cantidad));
  const registros: RegistroParaCuenta[] = registrosR.map((r) => ({
    tipo: r.tipo as TipoRegistro,
    estado: "validado",
    lineas: lineasReg.filter((l) => l.registro_id === r.id).map((l) => ({ productoId: String(l.producto_id), cantidad: n(l.cantidad), resultado: (l.resultado as ResultadoDevolucion | null) ?? null })),
  }));
  const afuera = cuentaPorProducto(registros);

  const productos: ProductoRenta[] = propios.map((p) => ({
    id: String(p.id),
    nombre: String(p.nombre),
    sku: p.sku ? String(p.sku) : null,
    costo: n(p.costo),
    unidades: Math.round(((enStock.get(String(p.id)) ?? 0) + (afuera.get(String(p.id))?.pendiente ?? 0)) * 100) / 100,
  }));
  const hitos: HitoRenta[] = v.hitos.map((h) => ({
    id: h.id, cotizacionId: h.cotizacionId, extensionDe: h.extensionDe, neto: h.neto, anulado: h.anulado, aceptado: Boolean(h.fechaAceptacion),
    facturaFecha: h.factura?.fechaEmision ?? null, periodoDesde: h.periodoDesde, periodoHasta: h.periodoHasta,
  }));
  return rentabilidadEquipos(productos, lineas, hitos, ctx.hoy);
}
