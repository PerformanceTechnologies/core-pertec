import "server-only";
import { supabaseAdmin } from "../supabase-admin";
import { listarEmpresas } from "../empresas";
import { hoyEnSantiago } from "../graph-calendario";
import { EMPRESAS_CON_FINANZAS_SLUGS } from "./datos";
import { TIPOS_FACTURA_VENTA, comportamientoDePago, type CobroParaPago, type ComportamientoPago, type FacturaParaPago } from "./comportamiento-pago";

// Cómo paga un cliente, para su ficha en la libreta de contactos. La libreta es de todas las empresas, así que se
// calcula por cada empresa con Finanzas, leyendo solo las facturas de ese cliente (no la vista completa).

export interface PagoDeEmpresa {
  empresaId: string;
  empresaNombre: string;
  pago: ComportamientoPago;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const n = (v: any): number => (v === null || v === undefined ? 0 : Number(v));

async function porIds(tabla: string, columnas: string, columna: string, ids: string[], filtrar: (q: any) => any = (q) => q): Promise<any[]> {
  const salida: any[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await filtrar(supabaseAdmin.from(tabla).select(columnas).in(columna, ids.slice(i, i + 200)));
    if (error) throw new Error(`No se pudo leer ${tabla}: ${error.message}`);
    salida.push(...(data ?? []));
  }
  return salida;
}

export async function pagoDeCliente(contactoId: string): Promise<PagoDeEmpresa[]> {
  const hoy = hoyEnSantiago().iso;
  const [empresas, docsR, perfilesR, contactoR, parametrosR] = await Promise.all([
    listarEmpresas(),
    supabaseAdmin
      .from("fin_documentos")
      .select("id, empresa_id, tipo_dte, folio, fecha_emision, total, por_conciliar")
      .eq("contraparte_id", contactoId)
      .eq("direccion", "emitido")
      .eq("estado", "vigente")
      .in("tipo_dte", [...TIPOS_FACTURA_VENTA])
      .order("fecha_emision", { ascending: false })
      .limit(1000),
    supabaseAdmin.from("fin_perfiles").select("empresa_id, condicion_venta_dias").eq("contacto_id", contactoId),
    supabaseAdmin.from("finanzas_contactos").select("plazo_pago_dias").eq("id", contactoId).maybeSingle(),
    supabaseAdmin.from("fin_parametros").select("empresa_id, condicion_pago_default"),
  ]);
  if (docsR.error) throw new Error(`No se pudieron leer las facturas: ${docsR.error.message}`);
  const docs = docsR.data ?? [];
  if (!docs.length) return [];
  const ids = docs.map((d) => String(d.id));

  const [aplicR, notasR, cesionesR] = await Promise.all([
    porIds("fin_cobro_aplicaciones", "cobro_id, documento_id, monto", "documento_id", ids),
    // Notas de crédito (rebajan) y de débito (suben) que referencian estas facturas.
    porIds("fin_documentos", "documento_referenciado_id, tipo_dte, total", "documento_referenciado_id", ids, (q) => q.eq("estado", "vigente").in("tipo_dte", [61, 56])),
    porIds("fin_cesiones", "documento_id", "documento_id", ids),
  ]);
  const cobrosR = await porIds("fin_cobros", "id, fecha, estado", "id", [...new Set(aplicR.map((a) => String(a.cobro_id)))]);
  const fechaCobro = new Map<string, string>(cobrosR.filter((c) => c.estado !== "anulado").map((c) => [String(c.id), String(c.fecha)]));

  const aplicado = new Map<string, number>();
  const sumar = (id: string, m: number) => aplicado.set(id, (aplicado.get(id) ?? 0) + m);
  const cobros: CobroParaPago[] = [];
  for (const a of aplicR) {
    const fecha = fechaCobro.get(String(a.cobro_id));
    if (!fecha) continue;
    sumar(String(a.documento_id), n(a.monto));
    cobros.push({ fecha, aplicaciones: [{ documentoId: String(a.documento_id), monto: n(a.monto) }] });
  }
  for (const nota of notasR) sumar(String(nota.documento_referenciado_id), nota.tipo_dte === 61 ? n(nota.total) : -n(nota.total));
  const cedidas = new Set(cesionesR.map((c) => String(c.documento_id)));

  const condicion = new Map<string, number | null>((perfilesR.data ?? []).map((p) => [String(p.empresa_id), p.condicion_venta_dias === null ? null : Number(p.condicion_venta_dias)]));
  const porOmision = new Map<string, number>((parametrosR.data ?? []).map((p) => [String(p.empresa_id), n(p.condicion_pago_default) || 30]));
  const plazoFicha = contactoR.data?.plazo_pago_dias === null || contactoR.data?.plazo_pago_dias === undefined ? null : Number(contactoR.data.plazo_pago_dias);

  const salida: PagoDeEmpresa[] = [];
  for (const e of empresas.filter((x) => EMPRESAS_CON_FINANZAS_SLUGS.includes(x.slug))) {
    const facturas: FacturaParaPago[] = docs
      .filter((d) => d.empresa_id === e.id)
      .map((d) => {
        const total = n(d.total);
        return {
          id: String(d.id), clienteId: contactoId, folio: String(d.folio), fechaEmision: String(d.fecha_emision), total,
          saldo: d.por_conciliar === true ? 0 : total - (aplicado.get(String(d.id)) ?? 0),
          cedida: cedidas.has(String(d.id)), porConciliar: d.por_conciliar === true,
        };
      });
    if (!facturas.length) continue;
    const plazo = condicion.get(e.id) ?? plazoFicha ?? porOmision.get(e.id) ?? 30;
    const pago = comportamientoDePago(facturas, cobros, () => plazo, hoy).get(contactoId);
    if (pago) salida.push({ empresaId: e.id, empresaNombre: e.nombre, pago });
  }
  return salida;
}
