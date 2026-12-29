import "server-only";
import { armarInfoProyecto, type InfoProyecto } from "@/lib/fin/info-proyecto";
import { etiquetaTipoProyecto } from "@/lib/fin/modelo";
import { cache } from "react";
import { redirect } from "next/navigation";
import { supabaseAdmin } from "../supabase-admin";
import { exigirAccesoApp } from "../autorizacion";
import { contextoDeEmpresa } from "../empresas";
import { hoyEnSantiago } from "../graph-calendario";
import type { UsuarioConAcceso } from "../tipos";
import type { Empresa } from "../empresas-modelo";
import {
  PARAMETROS_DEFAULT,
  calcularCesion,
  calcularCompra,
  calcularDashboard,
  calcularFlujo,
  calcularHito,
  calcularMovimiento,
  cifrasProyecto,
  sumarDias,
  type Cesion,
  type CifrasProyecto,
  type Compra,
  type Dashboard,
  type FacturaDeHito,
  type Flujo,
  type Hito,
  type Iso,
  type Movimiento,
  type Parametros,
  type PartidaManual,
  type ProyectoBase,
  type ReglaCategoria,
} from "./reglas";
import {
  LISTA,
  categoriaDeIngreso,
  categoriasConSubcategorias,
  sugerenciaDeIa,
  sugerirClasificacion,
  type Clasificado,
  type OrigenClasificacion,
  type Subcategoria,
  type Sugerencia,
} from "./clasificacion";

export type { Subcategoria, Sugerencia } from "./clasificacion";
import { SUBCATEGORIA_POR_CATEGORIA } from "../rendidor/tipos";
import { TIPOS_FACTURA_VENTA, comportamientoDePago, fechaCobroEsperada, type ComportamientoPago } from "./comportamiento-pago";
import { restoDe, type ParteMovimiento } from "./partes";

// -----------------------------------------------------------------------------
//  Gestión financiera: la capa de datos (solo servidor).
//
//  Todo se lee y se escribe con la empresa activa (la del selector del Core): ninguna consulta
//  sale sin `empresa_id`. Las reglas del Excel viven en lib/fin/reglas.ts; acá solo se arman las
//  filas y se pasan por ellas, así la pantalla, el dashboard y las pruebas dicen lo mismo.
// -----------------------------------------------------------------------------

export const SLUG_APP_FIN = "gestion-financiera";
export const RUTA_FIN = "/gestion-financiera";
/** Ventas y cobranza y Compras y pagos viven como submódulos de Finanzas (los datos siguen siendo fin_*). */
export const RUTA_VENTAS = "/finanzas/ventas";
export const RUTA_COMPRAS = "/finanzas/compras";
/** Leads (CRM): oportunidades y cotizaciones. Los datos son los mismos fin_* de Gestión financiera. */
export const SLUG_APP_LEADS = "leads";
export const RUTA_LEADS = "/leads";
const EMPRESAS_CON_FINANZAS = ["pertec", "zeus", "performance-service"];
export const EMPRESAS_CON_FINANZAS_SLUGS: readonly string[] = EMPRESAS_CON_FINANZAS;

export interface ContextoFin {
  usuario: UsuarioConAcceso;
  empresa: Empresa;
  hoy: Iso;
}

/** Quién y en qué empresa. Una vez por pedido. Sin la app o sin empresa válida, fuera. */
export const contextoFin = cache(async (): Promise<ContextoFin> => {
  const usuario = await exigirAccesoApp(SLUG_APP_FIN);
  const { activa } = await contextoDeEmpresa(usuario.id, usuario.rol);
  if (!activa || !EMPRESAS_CON_FINANZAS.includes(activa.slug)) redirect("/");
  return { usuario, empresa: activa, hoy: hoyEnSantiago().iso };
});

/**
 * Quién puede trabajar en Leads: quien tiene la app «Leads» o, mientras se reparte el permiso, quien ya
 * tenía «Gestión financiera» (de donde sale Comercial). El admin del Core entra a todo. Sin sesión: null
 * y 401; sin permiso: null y 403.
 */
async function usuarioDeLeads(): Promise<{ usuario: UsuarioConAcceso | null; status: number | null }> {
  const { verificarAccesoAppApi } = await import("../autorizacion");
  const enLeads = await verificarAccesoAppApi(SLUG_APP_LEADS);
  if (enLeads.usuario) return { usuario: enLeads.usuario, status: null };
  if (enLeads.status === 401) return { usuario: null, status: 401 };
  const enFin = await verificarAccesoAppApi(SLUG_APP_FIN);
  return enFin.usuario ? { usuario: enFin.usuario, status: null } : { usuario: null, status: 403 };
}

/** Como contextoFin, pero para Leads: lo que se registra queda en la empresa activa, igual que en Finanzas. */
export const contextoLeads = cache(async (): Promise<ContextoFin> => {
  const { usuario, status } = await usuarioDeLeads();
  if (!usuario) redirect(status === 401 ? "/ingresar" : "/");
  const { activa } = await contextoDeEmpresa(usuario.id, usuario.rol);
  if (!activa || !EMPRESAS_CON_FINANZAS.includes(activa.slug)) redirect("/");
  return { usuario, empresa: activa, hoy: hoyEnSantiago().iso };
});

/** Para route handlers de Leads: null en vez de redirigir. */
export async function contextoLeadsApi(): Promise<ContextoFin | null> {
  const { usuario } = await usuarioDeLeads();
  if (!usuario) return null;
  const { activa } = await contextoDeEmpresa(usuario.id, usuario.rol);
  if (!activa || !EMPRESAS_CON_FINANZAS.includes(activa.slug)) return null;
  return { usuario, empresa: activa, hoy: hoyEnSantiago().iso };
}

/** Para la cartilla del módulo Finanzas: el mismo contexto, sin redirigir (null si la empresa no aplica). */
export async function contextoFinDeUsuario(usuario: UsuarioConAcceso): Promise<ContextoFin | null> {
  const { activa } = await contextoDeEmpresa(usuario.id, usuario.rol);
  if (!activa || !EMPRESAS_CON_FINANZAS.includes(activa.slug)) return null;
  return { usuario, empresa: activa, hoy: hoyEnSantiago().iso };
}

export function revienta(que: string, error: { message: string } | null): void {
  if (error) throw new Error(`[fin] No se pudo ${que}: ${error.message}`);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const n = (v: any): number => (v === null || v === undefined ? 0 : Number(v));
const nOrNull = (v: any): number | null => (v === null || v === undefined ? null : Number(v));

/**
 * Toda la tabla de la empresa. Supabase entrega como máximo 1000 filas por consulta (aunque se pida más con limit),
 * así que se lee por páginas, con un orden estable (la columna pedida y el id) para no saltar ni repetir filas.
 */
async function tabla<T = any>(nombre: string, empresaId: string, orden?: string): Promise<T[]> {
  const PAGINA = 1000;
  const salida: T[] = [];
  for (let desde = 0; desde < 200_000; desde += PAGINA) {
    let q = supabaseAdmin.from(nombre).select("*").eq("empresa_id", empresaId);
    if (orden) q = q.order(orden);
    q = q.order("id");
    const { data, error } = await q.range(desde, desde + PAGINA - 1);
    revienta(`leer ${nombre}`, error);
    salida.push(...((data ?? []) as T[]));
    if ((data ?? []).length < PAGINA) break;
  }
  return salida;
}

/** Las partes de los cargos divididos. null si la migración 0032 aún no corre; cualquier otro error no se calla: las cifras cambiarían. */
export async function leerPartes(empresaId: string, movimientoId?: string): Promise<any[] | null> {
  const PAGINA = 1000;
  const salida: any[] = [];
  for (let desde = 0; desde < 200_000; desde += PAGINA) {
    let q = supabaseAdmin.from("fin_movimiento_partes").select("*").eq("empresa_id", empresaId).order("id");
    if (movimientoId) q = q.eq("movimiento_id", movimientoId);
    const { data, error } = await q.range(desde, desde + PAGINA - 1);
    if (error && (error.code === "42P01" || error.code === "PGRST205")) return null;
    revienta("leer los cargos divididos", error);
    salida.push(...(data ?? []));
    if ((data ?? []).length < PAGINA) break;
  }
  return salida;
}

async function porIds<T = any>(nombre: string, columna: string, ids: string[]): Promise<T[]> {
  if (ids.length === 0) return [];
  const salida: T[] = [];
  for (let i = 0; i < ids.length; i += 300) {
    const { data, error } = await supabaseAdmin.from(nombre).select("*").in(columna, ids.slice(i, i + 300));
    revienta(`leer ${nombre}`, error);
    salida.push(...((data ?? []) as T[]));
  }
  return salida;
}

// ---------- Tipos de lo que ven las pantallas ----------------------------------

export interface Contraparte {
  id: string;
  nombre: string;
  rut: string | null;
  esCliente: boolean;
  esProveedor: boolean;
  plazoPagoDias: number | null;
  sigla: string | null;
  /** Los mandantes con que trabaja (de la libreta de contactos). */
  mandanteIds: string[];
}

export interface Perfil {
  id: string;
  contactoId: string;
  condicionVentaDias: number | null;
  condicionCompraDias: number | null;
  requiereOc: boolean;
  requiereEdp: boolean;
  requiereHes: boolean;
  contactoCobranza: string | null;
  correoCobranza: string | null;
  telefonoCobranza: string | null;
  referenciaExigida: string | null;
  notas: string | null;
}

export interface CuentaFin {
  id: string;
  nombre: string;
  tipo: "banco" | "tarjeta" | "caja";
  banco: string | null;
  numeroEnmascarado: string | null;
  saldoBanco: number;
  fechaSaldo: Iso | null;
  activa: boolean;
  /** Saldo del banco + movimientos cargados después de la fecha del saldo. */
  saldoCalculado: number;
}

export interface Categoria {
  id: string;
  nombre: string;
  sentido: "ingreso" | "egreso" | "ambos";
  requiereProyecto: boolean;
  /** false en Financiamiento y Traspasos Internos: no son ingreso ni gasto y no suman en los totales. */
  afectaResultado: boolean;
  cuentaContable: string | null;
  orden: number;
  activa: boolean;
}

export interface Factor {
  id: string;
  nombre: string;
  recursoDefault: "con" | "sin";
  pctAnticipoDefault: number;
  tasaMoraMensual: number;
  activo: boolean;
  /** Lo que pide la cesión electrónica (AEC) del cesionario. Vacíos hasta que se completen. */
  rut: string | null;
  direccion: string | null;
  correo: string | null;
}

export interface Proyecto extends ProyectoBase {
  descripcion: string | null;
  fechaInicio: Iso | null;
  fechaTermino: Iso | null;
  esGeneral: boolean;
  cifras: CifrasProyecto;
}

export interface Documento {
  id: string;
  direccion: "emitido" | "recibido";
  tipoDte: number;
  folio: string;
  fechaEmision: Iso;
  fechaRecepcion: Iso | null;
  contraparteId: string | null;
  rutContraparte: string;
  razonSocial: string | null;
  neto: number;
  exento: number;
  iva: number;
  otrosImpuestos: number;
  total: number;
  fechaVencimiento: Iso | null;
  referencias: string | null;
  documentoReferenciadoId: string | null;
  origen: string;
  estado: "vigente" | "anulado";
  /** Cobrado o pagado (aplicaciones) + notas de crédito que lo rebajan. */
  aplicado: number;
  saldo: number;
  /** Pagado o cobrado fuera del Core, aún sin ligar al banco: saldo 0 hasta conciliarlo en Tesorería. */
  porConciliar: boolean;
  cedido: boolean;
  hitoIds: string[];
  compraIds: string[];
  /** Solo recibidos: días que quedan para reclamar en el SII (plazo legal desde la recepción). */
  diasParaReclamo: number | null;
}

export interface Cobro {
  id: string;
  numero: string;
  clienteId: string | null;
  fecha: Iso;
  monto: number;
  medio: string;
  cuentaId: string | null;
  referencia: string | null;
  estado: string;
  /** Movimiento del banco con que se concilió (null = registrado a mano, aún sin ligar). */
  movimientoId: string | null;
  aplicaciones: { documentoId: string; monto: number }[];
}

export interface Pago {
  id: string;
  numero: string;
  proveedorId: string | null;
  fechaProgramada: Iso | null;
  fechaPago: Iso | null;
  monto: number;
  cuentaId: string | null;
  medio: string;
  referencia: string | null;
  estado: "programado" | "pagado" | "anulado";
  /** Movimiento del banco con que se concilió (null = aún sin ligar). */
  movimientoId: string | null;
  aplicaciones: { documentoId: string; monto: number }[];
}

export interface CompraVista extends Compra {
  /** Qué tipo de gasto es (lista maestra). El pago y el movimiento del banco lo heredan al conciliar. */
  subcategoriaId: string | null;
  proveedorNombre: string | null;
  proyectoNombre: string | null;
  solicitante: string | null;
  fechaRequerida: Iso | null;
  prioridad: string;
  visadoPor: string | null;
  ocFecha: Iso | null;
  ocEnviadaFecha: Iso | null;
  recepcionFecha: Iso | null;
  recepcionObs: string | null;
  diferenciaAprobada: boolean;
  estadoOverride: string | null;
  motivo: string | null;
  documentoIds: string[];
  creadoEn: string;
  // ── Formato OC (solicitud con detalle, moneda y PDF) ──
  creadoPor: string | null;
  solicitanteTipo: "yo" | "usuario" | "otro" | null;
  solicitanteNombre: string | null;
  moneda: "CLP" | "UF" | "USD";
  tipoCambio: number;
  netoMoneda: number | null;
  atencion: string | null;
  proveedorCorreo: string | null;
  entregaLugar: string | null;
  entregaPlazo: string | null;
  formaPago: string | null;
  observacionesOc: string | null;
  condicionesOc: string | null;
  condicionPagoDias: number | null;
  enviadaAprobacionEn: string | null;
  enviadaAprobacionPor: string | null;
  devueltaPor: string | null;
  devueltaEn: string | null;
  ocEnviadaA: string | null;
  ocEnviadaEn: string | null;
  ocRespuestaFecha: Iso | null;
  ocRespuestaPor: string | null;
  ocRespuestaObs: string | null;
  anuladaPor: string | null;
  anuladaEn: string | null;
  fechaVisado: Iso | null;
}

export interface HitoVista extends Hito {
  clienteNombre: string | null;
  proyectoNombre: string | null;
  cotizacionId: string | null;
  periodoDesde: Iso | null;
  periodoHasta: Iso | null;
  ocClienteFecha: Iso | null;
  /** El hito del arriendo que este hito prolonga (una extensión); null si no lo es. */
  extensionDe: string | null;
  /** La caja lo espera para cuando el cliente suele pagar (más tarde que el plazo), no para el vencimiento. */
  flujoPorHistorial: boolean;
}

export interface OperacionFactoring {
  id: string;
  numero: string;
  factorId: string;
  factorNombre: string;
  recurso: "con" | "sin";
  fechaCesion: Iso;
  pctAnticipo: number;
  tasaMora: number;
  costoTotal: number;
  fechaAnticipo: Iso | null;
}

export interface MovimientoVista extends Movimiento {
  cuentaNombre: string;
  categoriaNombre: string | null;
  subcategoriaNombre: string | null;
  /** Cómo quedó clasificado (a mano, por regla, heredado…). */
  clasificadoPor: OrigenClasificacion | null;
  contraparteRut: string | null;
  proyectoNombre: string | null;
  contactoId: string | null;
  numeroDocumento: string | null;
  /** Lo que el Core propone para un movimiento sin clasificar (regla, RUT, un movimiento anterior igual o la IA). */
  sugerencia: Sugerencia | null;
  /** Si tuvo sugerencia de la IA y una persona lo clasificó: si dejó lo mismo (aceptada) o lo cambió (corregida). */
  iaResultado: "aceptada" | "corregida" | null;
  /** La IA ya lo revisó (aunque no se haya atrevido a sugerir). */
  iaRevisado: boolean;
  /** Si está dividido entre los pagos de su nómina: las partes. Entonces categoriaId y proyectoId van en null. */
  partes: ParteMovimiento[] | null;
}

export interface VistaFin {
  hoy: Iso;
  empresa: Empresa;
  p: Parametros;
  flags: Record<string, unknown>;
  contrapartes: Contraparte[];
  nombreDe: Map<string, string>;
  perfiles: Map<string, Perfil>;
  cuentas: CuentaFin[];
  categorias: Categoria[];
  subcategorias: Subcategoria[];
  reglas: ReglaCategoria[];
  factores: Factor[];
  proyectos: Proyecto[];
  hitos: HitoVista[];
  documentos: Documento[];
  cobros: Cobro[];
  compras: CompraVista[];
  pagos: Pago[];
  operaciones: OperacionFactoring[];
  cesiones: (Cesion & { clienteNombre: string | null })[];
  movimientos: MovimientoVista[];
  /** Falso mientras no se corra la migración 0032: sin ella no se ofrece dividir cargos. */
  divisionDisponible: boolean;
  partidas: PartidaManual[];
  cajaBancos: number;
  deudaTarjeta: number;
  flujo: Flujo;
  dashboard: Dashboard;
  /** Cómo paga cada cliente (por id de contacto). Ver lib/fin/comportamiento-pago.ts. */
  pagoClientes: Map<string, ComportamientoPago>;
  ultimaImportacion: string | null;
}

// ---------- Lectura y cálculo de todo el módulo -------------------------------

function aParametros(r: any): Parametros & { flags: Record<string, unknown> } {
  if (!r) return { ...PARAMETROS_DEFAULT, flags: {} };
  return {
    tasaIva: n(r.tasa_iva),
    toleranciaFacturaOc: n(r.tolerancia_factura_oc),
    plazoPagoProveedorDias: n(r.plazo_pago_proveedor_dias),
    plazoAclararDias: n(r.plazo_aclarar_dias),
    minimoCaja: n(r.minimo_caja),
    tasaMoraFactoring: n(r.tasa_mora_factoring),
    plazoReclamoFacturaDias: n(r.plazo_reclamo_factura_dias),
    horizonteMeses: n(r.horizonte_meses) || 3,
    condicionPagoDefault: n(r.condicion_pago_default) || 30,
    flags: r.flags ?? {},
  };
}

/**
 * Todo el módulo de una empresa, ya calculado. Son pocas filas por empresa (cientos), así que se
 * lee de una vez y cada pantalla toma lo suyo; React cache evita leerlo dos veces en un pedido.
 */
export const cargarVista = cache(async (): Promise<VistaFin> => cargarVistaDe(await contextoFin()));
/** La misma vista, pero entrando por Leads (permiso de Leads o de Finanzas). */
export const cargarVistaLeads = cache(async (): Promise<VistaFin> => cargarVistaDe(await contextoLeads()));

/** La misma vista para un contexto ya resuelto (route handlers). */
export async function cargarVistaDe(ctx: ContextoFin): Promise<VistaFin> {
  const { empresa, hoy } = ctx;
  const e = empresa.id;

  const [
    parametros, cuentasR, categoriasR, reglasR, factoresR, proyectosR, hitosR, documentosR, cobrosR, comprasR, pagosR,
    operacionesR, cesionesR, movimientosR, conciliacionesR, partidasR, perfilesR, importacionesR, subcategoriasR, partesR,
  ] = await Promise.all([
    supabaseAdmin.from("fin_parametros").select("*").eq("empresa_id", e).maybeSingle().then((r) => (revienta("leer parámetros", r.error), r.data)),
    tabla("fin_cuentas", e, "orden"),
    tabla("fin_categorias", e, "orden"),
    tabla("fin_reglas", e, "prioridad"),
    tabla("fin_factores", e, "nombre"),
    tabla("fin_proyectos", e, "codigo"),
    tabla("fin_hitos", e, "codigo"),
    tabla("fin_documentos", e, "fecha_emision"),
    tabla("fin_cobros", e, "fecha"),
    tabla("fin_compras", e, "codigo"),
    tabla("fin_pagos", e, "numero"),
    tabla("fin_operaciones_factoring", e, "fecha_cesion"),
    tabla("fin_cesiones", e),
    tabla("fin_movimientos", e, "fecha"),
    tabla("fin_conciliaciones", e),
    tabla("fin_flujo_partidas", e, "mes"),
    tabla("fin_perfiles", e),
    supabaseAdmin.from("fin_importaciones").select("creado_en").eq("empresa_id", e).order("creado_en", { ascending: false }).limit(1).then((r) => r.data ?? []),
    // Si la migración 0014 aún no corre, el resto de Finanzas sigue funcionando (sin subcategorías).
    supabaseAdmin.from("fin_subcategorias").select("*").eq("empresa_id", e).order("orden").limit(10000).then((r) => {
      if (r.error) console.warn("[fin] subcategorías:", r.error.message);
      return (r.data ?? []) as any[];
    }),
    leerPartes(e),
  ]);
  const docIds = documentosR.map((d: any) => d.id);
  const [docHitos, docCompras, cobroAplic, pagoAplic, contactosR] = await Promise.all([
    porIds("fin_documento_hitos", "documento_id", docIds),
    porIds("fin_documento_compras", "documento_id", docIds),
    porIds("fin_cobro_aplicaciones", "cobro_id", cobrosR.map((c: any) => c.id)),
    porIds("fin_pago_aplicaciones", "pago_id", pagosR.map((p: any) => p.id)),
    supabaseAdmin
      .from("finanzas_contactos")
      .select("id, razon_social, rut, es_cliente, es_proveedor, plazo_pago_dias, activo, sigla, mandante_ids")
      .order("razon_social")
      .limit(10000)
      .then((r) => (revienta("leer contactos", r.error), r.data ?? [])),
  ]);

  const { flags, ...p } = aParametros(parametros);
  const contrapartes: Contraparte[] = contactosR
    .filter((c: any) => c.activo)
    .map((c: any) => ({ id: c.id, nombre: c.razon_social, rut: c.rut, esCliente: c.es_cliente, esProveedor: c.es_proveedor, plazoPagoDias: c.plazo_pago_dias, sigla: c.sigla ?? null, mandanteIds: c.mandante_ids ?? [] }));
  const nombreDe = new Map<string, string>(contactosR.map((c: any) => [c.id, c.razon_social]));
  const perfiles = new Map<string, Perfil>(
    perfilesR.map((r: any) => [
      r.contacto_id,
      {
        id: r.id, contactoId: r.contacto_id, condicionVentaDias: nOrNull(r.condicion_venta_dias), condicionCompraDias: nOrNull(r.condicion_compra_dias),
        requiereOc: r.requiere_oc, requiereEdp: r.requiere_edp, requiereHes: r.requiere_hes, contactoCobranza: r.contacto_cobranza, correoCobranza: r.correo_cobranza,
        telefonoCobranza: r.telefono_cobranza, referenciaExigida: r.referencia_exigida, notas: r.notas,
      },
    ]),
  );
  const plazoCliente = (id: string | null) => {
    if (!id) return null;
    return perfiles.get(id)?.condicionVentaDias ?? contrapartes.find((c) => c.id === id)?.plazoPagoDias ?? null;
  };
  const plazoProveedor = (id: string | null) => (id ? perfiles.get(id)?.condicionCompraDias ?? contrapartes.find((c) => c.id === id)?.plazoPagoDias ?? null : null);

  // ── Documentos: lo aplicado (cobros/pagos vigentes + NC) y el saldo ──
  const cobrosVigentes = new Set(cobrosR.filter((c: any) => c.estado !== "anulado").map((c: any) => c.id));
  const pagosPagados = new Map<string, any>(pagosR.filter((x: any) => x.estado === "pagado").map((x: any) => [x.id, x]));
  const aplicadoA = new Map<string, number>();
  const sumar = (id: string, m: number) => aplicadoA.set(id, (aplicadoA.get(id) ?? 0) + m);
  for (const a of cobroAplic) if (cobrosVigentes.has(a.cobro_id)) sumar(a.documento_id, n(a.monto));
  for (const a of pagoAplic) if (pagosPagados.has(a.pago_id)) sumar(a.documento_id, n(a.monto));
  for (const d of documentosR) if (d.estado === "vigente" && d.tipo_dte === 61 && d.documento_referenciado_id) sumar(d.documento_referenciado_id, n(d.total));
  for (const d of documentosR) if (d.estado === "vigente" && d.tipo_dte === 56 && d.documento_referenciado_id) sumar(d.documento_referenciado_id, -n(d.total));
  const cedidos = new Set(cesionesR.map((c: any) => c.documento_id));
  const hitosDeDoc = new Map<string, any[]>();
  for (const x of docHitos) hitosDeDoc.set(x.documento_id, [...(hitosDeDoc.get(x.documento_id) ?? []), x]);
  const comprasDeDoc = new Map<string, any[]>();
  for (const x of docCompras) comprasDeDoc.set(x.documento_id, [...(comprasDeDoc.get(x.documento_id) ?? []), x]);

  const documentos: Documento[] = documentosR.map((d: any) => {
    const aplicado = aplicadoA.get(d.id) ?? 0;
    const total = n(d.total);
    // Las notas de crédito y las guías no tienen saldo propio: la NC rebaja a la factura que referencia.
    // Igual la nota de débito que referencia una factura: sube el saldo de esa factura (si no, se cobraría dos veces).
    const esCargo = ![61, 52].includes(d.tipo_dte) && !(d.tipo_dte === 56 && d.documento_referenciado_id);
    return {
      id: d.id, direccion: d.direccion, tipoDte: d.tipo_dte, folio: d.folio, fechaEmision: d.fecha_emision, fechaRecepcion: d.fecha_recepcion,
      contraparteId: d.contraparte_id, rutContraparte: d.rut_contraparte, razonSocial: d.razon_social ?? (d.contraparte_id ? nombreDe.get(d.contraparte_id) ?? null : null),
      neto: n(d.neto), exento: n(d.exento), iva: n(d.iva), otrosImpuestos: n(d.otros_impuestos), total, fechaVencimiento: d.fecha_vencimiento, referencias: d.referencias,
      documentoReferenciadoId: d.documento_referenciado_id, origen: d.origen, estado: d.estado, aplicado,
      saldo: d.estado === "anulado" || !esCargo || d.por_conciliar === true ? 0 : total - aplicado,
      porConciliar: d.por_conciliar === true && d.estado !== "anulado",
      cedido: cedidos.has(d.id),
      hitoIds: (hitosDeDoc.get(d.id) ?? []).map((x) => x.hito_id),
      compraIds: (comprasDeDoc.get(d.id) ?? []).map((x) => x.compra_id),
      diasParaReclamo: d.direccion === "recibido" && d.fecha_recepcion ? p.plazoReclamoFacturaDias - Math.round((Date.parse(hoy) - Date.parse(d.fecha_recepcion)) / 86_400_000) : null,
    };
  });
  const docPorId = new Map(documentos.map((d) => [d.id, d]));

  // ── Cobros y pagos ──
  const cobros: Cobro[] = cobrosR.map((c: any) => ({
    id: c.id, numero: c.numero, clienteId: c.cliente_id, fecha: c.fecha, monto: n(c.monto), medio: c.medio, cuentaId: c.cuenta_id, referencia: c.referencia, estado: c.estado, movimientoId: c.movimiento_id ?? null,
    aplicaciones: cobroAplic.filter((a: any) => a.cobro_id === c.id).map((a: any) => ({ documentoId: a.documento_id, monto: n(a.monto) })),
  }));
  const pagos: Pago[] = pagosR.map((x: any) => ({
    id: x.id, numero: x.numero, proveedorId: x.proveedor_id, fechaProgramada: x.fecha_programada, fechaPago: x.fecha_pago, monto: n(x.monto), cuentaId: x.cuenta_id,
    medio: x.medio, referencia: x.referencia, estado: x.estado, movimientoId: x.movimiento_id ?? null,
    aplicaciones: pagoAplic.filter((a: any) => a.pago_id === x.id).map((a: any) => ({ documentoId: a.documento_id, monto: n(a.monto) })),
  }));
  const ultimaFechaCobro = (docId: string) => cobros.filter((c) => c.estado !== "anulado" && c.aplicaciones.some((a) => a.documentoId === docId)).map((c) => c.fecha).sort().pop() ?? null;

  // ── Hitos ──
  const proyNombre = new Map<string, string>(proyectosR.map((x: any) => [x.id, x.nombre]));
  const hitos: HitoVista[] = hitosR.map((r: any) => {
    // La factura vigente (no NC ni guía) que incluye este hito; su total y lo cobrado se reparten
    // entre sus hitos según el neto aplicado a cada uno.
    const fila = docHitos.find((x: any) => x.hito_id === r.id && docPorId.get(x.documento_id)?.estado === "vigente" && [33, 34, 30, 32].includes(docPorId.get(x.documento_id)!.tipoDte));
    let factura: FacturaDeHito | null = null;
    if (fila) {
      const doc = docPorId.get(fila.documento_id)!;
      const hermanos = hitosDeDoc.get(doc.id) ?? [fila];
      const totalAplicado = hermanos.reduce((s, x) => s + n(x.neto_aplicado), 0) || 1;
      const parte = hermanos.length === 1 ? 1 : n(fila.neto_aplicado) / totalAplicado;
      const pagado = Math.round(doc.aplicado * parte);
      factura = {
        documentoId: doc.id, folio: doc.folio, fechaEmision: doc.fechaEmision, total: Math.round(doc.total * parte), pagado,
        fechaPagoReal: doc.saldo <= 0 ? ultimaFechaCobro(doc.id) : null, cedida: doc.cedido,
      };
    }
    const base = calcularHito(
      {
        id: r.id, codigo: r.codigo, clienteId: r.cliente_id, proyectoId: r.proyecto_id, descripcion: r.descripcion, tipo: r.tipo, periodo: r.periodo,
        cotizacionNumero: null, fechaAceptacion: r.fecha_aceptacion, neto: n(r.neto), exento: n(r.exento ?? 0), ocClienteNumero: r.oc_cliente_numero, estadoTrabajo: r.estado_trabajo,
        guiaDespacho: r.guia_despacho, requiereEdp: r.requiere_edp, edpFechaAprobacion: r.edp_fecha_aprobacion, requiereHes: r.requiere_hes, hesNumero: r.hes_numero,
        fechaEstimadaPago: r.fecha_estimada_pago, condicionPagoDias: nOrNull(r.condicion_pago_dias), comentario: r.comentario, anulado: r.anulado,
      },
      factura,
      plazoCliente(r.cliente_id),
      p,
      hoy,
    );
    return {
      ...base, cotizacionId: r.cotizacion_id, periodoDesde: r.periodo_desde, periodoHasta: r.periodo_hasta, ocClienteFecha: r.oc_cliente_fecha, extensionDe: r.extension_de ?? null,
      clienteNombre: r.cliente_id ? nombreDe.get(r.cliente_id) ?? null : null, proyectoNombre: r.proyecto_id ? proyNombre.get(r.proyecto_id) ?? null : null,
      flujoPorHistorial: false,
    };
  });

  // ── Compras ──
  const compras: CompraVista[] = comprasR.map((r: any) => {
    const docs = docCompras.filter((x: any) => x.compra_id === r.id).map((x: any) => docPorId.get(x.documento_id)).filter((d): d is Documento => Boolean(d && d.estado === "vigente"));
    const facturas = docs.filter((d) => d.tipoDte !== 61 && d.tipoDte !== 52);
    const ncs = docs.filter((d) => d.tipoDte === 61);
    const facturaTotal = facturas.length ? facturas.reduce((s, d) => s + d.total, 0) - ncs.reduce((s, d) => s + d.total, 0) : null;
    const condicion = nOrNull(r.condicion_pago_dias) ?? plazoProveedor(r.proveedor_id) ?? p.plazoPagoProveedorDias;
    const venceFactura = facturas.map((d) => d.fechaVencimiento ?? sumarDias(d.fechaEmision, condicion)).sort()[0] ?? null;
    const pagosDeCompra = pagos.filter((x) => x.estado !== "anulado" && x.aplicaciones.some((a) => facturas.some((d) => d.id === a.documentoId)));
    const saldoFacturas = facturas.reduce((s, d) => s + d.saldo, 0);
    const pagada = facturas.length > 0 && saldoFacturas <= 0;
    const calculo = calcularCompra(
      {
        id: r.id, codigo: r.codigo, proyectoId: r.proyecto_id, proveedorId: r.proveedor_id, descripcion: r.descripcion, netoCotizado: nOrNull(r.neto_cotizado),
        aprobadoPor: r.aprobado_por, fechaAprobacion: r.fecha_aprobacion, fechaVisado: r.fecha_visado, ocNumero: r.oc_numero, recepcion: r.recepcion,
        facturaFolio: facturas.map((d) => d.folio).join(", ") || null, facturaTotal, facturaVence: venceFactura,
        fechaProgramada: pagosDeCompra.filter((x) => x.estado === "programado").map((x) => x.fechaProgramada).filter(Boolean).sort()[0] ?? null,
        fechaPagoReal: pagada ? pagosDeCompra.filter((x) => x.estado === "pagado").map((x) => x.fechaPago).filter(Boolean).sort().pop() ?? hoy : null,
        comentario: r.comentario, anulada: r.estado_override === "anulada" || r.estado_override === "rechazada",
        formatoOc: Boolean(r.formato_oc), enviadaAprobacion: Boolean(r.enviada_aprobacion_en), devueltaMotivo: r.devuelta_motivo ?? null,
        ocEnviada: Boolean(r.oc_enviada_en || r.oc_enviada_fecha), ocRespuesta: r.oc_respuesta ?? null,
        historica: Boolean(r.historica),
      },
      // Una diferencia con la OC ya aprobada (con motivo) deja de detener el pago.
      r.diferencia_aprobada ? { ...p, toleranciaFacturaOc: Number.MAX_SAFE_INTEGER } : p,
      hoy,
    );
    return {
      ...calculo,
      subcategoriaId: r.subcategoria_id ?? null,
      proveedorNombre: r.proveedor_id ? nombreDe.get(r.proveedor_id) ?? null : null, proyectoNombre: r.proyecto_id ? proyNombre.get(r.proyecto_id) ?? null : null,
      solicitante: r.solicitante, fechaRequerida: r.fecha_requerida, prioridad: r.prioridad, visadoPor: r.visado_por, ocFecha: r.oc_fecha, ocEnviadaFecha: r.oc_enviada_fecha,
      recepcionFecha: r.recepcion_fecha, recepcionObs: r.recepcion_obs, diferenciaAprobada: r.diferencia_aprobada, estadoOverride: r.estado_override, motivo: r.motivo,
      documentoIds: docs.map((d) => d.id), creadoEn: r.creado_en,
      creadoPor: r.creado_por ?? null, solicitanteTipo: r.solicitante_tipo ?? null, solicitanteNombre: r.solicitante_nombre ?? null, moneda: r.moneda ?? "CLP", tipoCambio: Number(r.tipo_cambio ?? 1),
      netoMoneda: nOrNull(r.neto_moneda), atencion: r.atencion ?? null, proveedorCorreo: r.proveedor_correo ?? null, entregaLugar: r.entrega_lugar ?? null,
      entregaPlazo: r.entrega_plazo ?? null, formaPago: r.forma_pago ?? null, observacionesOc: r.observaciones_oc ?? null, condicionesOc: r.condiciones_oc ?? null,
      condicionPagoDias: nOrNull(r.condicion_pago_dias), enviadaAprobacionEn: r.enviada_aprobacion_en ?? null, enviadaAprobacionPor: r.enviada_aprobacion_por ?? null,
      devueltaPor: r.devuelta_por ?? null, devueltaEn: r.devuelta_en ?? null, ocEnviadaA: r.oc_enviada_a ?? null, ocEnviadaEn: r.oc_enviada_en ?? null,
      ocRespuestaFecha: r.oc_respuesta_fecha ?? null, ocRespuestaPor: r.oc_respuesta_por ?? null, ocRespuestaObs: r.oc_respuesta_obs ?? null,
      anuladaPor: r.anulada_por ?? null, anuladaEn: r.anulada_en ?? null, fechaVisado: r.fecha_visado ?? null,
    };
  });

  // ── Factoring ──
  const factores: Factor[] = factoresR.map((f: any) => ({
    id: f.id, nombre: f.nombre, recursoDefault: f.recurso_default, pctAnticipoDefault: n(f.pct_anticipo_default), tasaMoraMensual: n(f.tasa_mora_mensual), activo: f.activo,
    rut: f.rut ?? null, direccion: f.direccion ?? null, correo: f.correo ?? null,
  }));
  const operaciones: OperacionFactoring[] = operacionesR.map((o: any) => ({
    id: o.id, numero: o.numero, factorId: o.factor_id, factorNombre: factores.find((f) => f.id === o.factor_id)?.nombre ?? "Factor", recurso: o.recurso,
    fechaCesion: o.fecha_cesion, pctAnticipo: n(o.pct_anticipo), tasaMora: n(o.tasa_mora), costoTotal: n(o.costo_total), fechaAnticipo: o.fecha_anticipo,
  }));
  const cesiones = cesionesR
    .map((c: any) => {
      const op = operaciones.find((o) => o.id === c.operacion_id);
      const doc = docPorId.get(c.documento_id);
      if (!op || !doc) return null;
      const hitoDoc = hitos.find((h) => h.factura?.documentoId === doc.id);
      const calc = calcularCesion(
        {
          id: c.id, operacionId: op.id, operacionNumero: op.numero, factorNombre: op.factorNombre, recurso: op.recurso, fechaCesion: op.fechaCesion,
          documentoId: doc.id, folio: doc.folio, clienteId: doc.contraparteId, nominal: n(c.nominal), pctAnticipo: op.pctAnticipo, costoFactor: n(c.costo_asignado),
          fechaAnticipo: op.fechaAnticipo, vence: hitoDoc?.vence ?? doc.fechaVencimiento, fechaEstimadaPago: hitoDoc?.fechaEstimadaPago ?? null,
          fechaPagoReal: c.fecha_pago_cliente, factorConfirmaFecha: c.factor_confirma_fecha, moraCobrada: nOrNull(c.mora_cobrada), excedenteRecibidoFecha: c.excedente_fecha,
          tasaMora: op.tasaMora,
        },
        hoy,
      );
      return { ...calc, clienteNombre: doc.razonSocial };
    })
    .filter((x): x is Cesion & { clienteNombre: string | null } => x !== null);

  // ── Banco ──
  const categorias: Categoria[] = categoriasR.map((c: any) => ({
    id: c.id, nombre: c.nombre, sentido: c.sentido, requiereProyecto: c.requiere_proyecto, afectaResultado: c.afecta_resultado ?? true, cuentaContable: c.cuenta_contable,
    orden: c.orden, activa: c.activa,
  }));
  const subcategorias: Subcategoria[] = subcategoriasR.map((x: any) => ({
    id: x.id, categoriaId: x.categoria_id, nombre: x.nombre, cuentaContable: x.cuenta_contable, orden: x.orden, activa: x.activa,
  }));
  const conSubcategorias = categoriasConSubcategorias(subcategorias);
  const reglas: ReglaCategoria[] = reglasR.map((r: any) => ({
    id: r.id, cuentaId: r.cuenta_id, patron: r.patron ?? "", contraparteRut: r.contraparte_rut ?? null, montoMin: nOrNull(r.monto_min), montoMax: nOrNull(r.monto_max),
    categoriaId: r.categoria_id, subcategoriaId: r.subcategoria_id ?? null, proyectoId: r.proyecto_id, prioridad: r.prioridad, activa: r.activa,
  }));
  const conciliados = new Map<string, number>();
  // «Conciliar sin documento» (entidad «otro») no liga a nada: no cuenta como documento. Si contara,
  // el movimiento quedaría «con documento» y Contabilidad no le haría su asiento (la comisión no
  // llegaba a los libros).
  for (const c of conciliacionesR) if (c.entidad_tipo !== "otro") conciliados.set(c.movimiento_id, (conciliados.get(c.movimiento_id) ?? 0) + 1);
  const cuentaNombre = new Map<string, string>(cuentasR.map((c: any) => [c.id, c.nombre]));
  const catNombre = new Map(categorias.map((c) => [c.id, c.nombre]));
  const subNombre = new Map(subcategorias.map((x) => [x.id, x.nombre]));
  const categoriaActiva = new Set(categorias.filter((c) => c.activa).map((c) => c.id));
  // Lo ya clasificado con la lista vigente: de ahí se aprende para sugerir (misma glosa, mismo RUT).
  const anteriores: Clasificado[] = movimientosR
    .filter((m: any) => !(partesR ?? []).some((x) => x.movimiento_id === m.id) && m.categoria_id && categoriaActiva.has(m.categoria_id) && (!conSubcategorias.has(m.categoria_id) || m.subcategoria_id))
    .map((m: any) => ({
      id: m.id, fecha: m.fecha, glosa: m.glosa, monto: n(m.monto), contraparteRut: m.contraparte_rut ?? null, categoriaId: m.categoria_id,
      subcategoriaId: m.subcategoria_id ?? null, proyectoId: m.proyecto_id,
    }));
  const pagoVigente = new Map(pagos.filter((x) => x.estado !== "anulado").map((x) => [x.id, x]));
  const partesDe = new Map<string, ParteMovimiento[]>();
  for (const x of partesR ?? []) {
    const lista = partesDe.get(x.movimiento_id) ?? [];
    const pago = x.pago_id ? pagoVigente.get(x.pago_id) : undefined;
    lista.push({
      idLinea: x.id_linea, monto: n(x.monto), categoriaId: x.categoria_id, subcategoriaId: x.subcategoria_id ?? null, proyectoId: x.proyecto_id ?? null,
      categoriaNombre: catNombre.get(x.categoria_id) ?? "Categoría", subcategoriaNombre: x.subcategoria_id ? subNombre.get(x.subcategoria_id) ?? null : null,
      proyectoNombre: x.proyecto_id ? proyNombre.get(x.proyecto_id) ?? null : null,
      pago: pago && pago.movimientoId === x.movimiento_id ? { id: pago.id, numero: pago.numero } : null,
    });
    partesDe.set(x.movimiento_id, lista);
  }
  const movimientos: MovimientoVista[] = movimientosR
    .map((fila: any) => {
      const partes = partesDe.get(fila.id) ?? null;
      // Dividido: la clasificación la llevan las partes. La que el movimiento tenga en la base no se toca ni se usa.
      const m = partes ? { ...fila, categoria_id: null, subcategoria_id: null, proyecto_id: null, clasificado_por: null } : fila;
      const calc = calcularMovimiento(
        {
          ...(partes ? { restoDividido: restoDe(n(m.monto), partes) } : {}),
          id: m.id, cuentaId: m.cuenta_id, fecha: m.fecha, glosa: m.glosa, monto: n(m.monto), categoriaId: m.categoria_id, subcategoriaId: m.subcategoria_id ?? null,
          faltaSubcategoria: Boolean(m.categoria_id && conSubcategorias.has(m.categoria_id) && !m.subcategoria_id), proyectoId: m.proyecto_id,
          responsable: m.responsable, tieneRespaldo: m.tiene_respaldo, documentoRef: m.documento_ref, conciliaciones: conciliados.get(m.id) ?? 0, comentario: m.comentario,
        },
        p,
        hoy,
      );
      const sugerencia = !m.categoria_id && !partes
        ? sugerirClasificacion({ id: m.id, glosa: m.glosa, monto: n(m.monto), cuentaId: m.cuenta_id, contraparteRut: m.contraparte_rut ?? null }, reglas, anteriores) ??
          sugerenciaDeIa(m.sugerencia_ia, n(m.monto), categorias, subcategorias)
        : null;
      return {
        ...calc, cuentaNombre: cuentaNombre.get(m.cuenta_id) ?? "Cuenta", categoriaNombre: m.categoria_id ? catNombre.get(m.categoria_id) ?? null : null,
        subcategoriaNombre: m.subcategoria_id ? subNombre.get(m.subcategoria_id) ?? null : null, clasificadoPor: m.clasificado_por ?? null,
        contraparteRut: m.contraparte_rut ?? null, iaResultado: m.ia_resultado ?? null, iaRevisado: Boolean(m.ia_revisado_en),
        proyectoNombre: m.proyecto_id ? proyNombre.get(m.proyecto_id) ?? null : null, contactoId: m.contacto_id, numeroDocumento: m.numero_documento,
        sugerencia,
        partes,
      };
    })
    .sort((a, b) => b.fecha.localeCompare(a.fecha));

  const cuentas: CuentaFin[] = cuentasR.map((c: any) => {
    const desde = c.fecha_saldo as string | null;
    const posteriores = movimientos.filter((m) => m.cuentaId === c.id && (!desde || m.fecha > desde)).reduce((s, m) => s + m.monto, 0);
    return {
      id: c.id, nombre: c.nombre, tipo: c.tipo, banco: c.banco, numeroEnmascarado: c.numero_enmascarado, saldoBanco: n(c.saldo_banco), fechaSaldo: desde,
      activa: c.activa, saldoCalculado: n(c.saldo_banco) + posteriores,
    };
  });
  const cajaBancos = cuentas.filter((c) => c.activa && c.tipo === "banco").reduce((s, c) => s + c.saldoBanco, 0);
  const deudaTarjeta = -cuentas.filter((c) => c.activa && c.tipo === "tarjeta").reduce((s, c) => s + c.saldoBanco, 0);

  const partidas: PartidaManual[] = partidasR.map((x: any) => ({ mes: x.mes, concepto: x.concepto, monto: n(x.monto) }));

  // Cómo paga cada cliente; con eso, las facturas impagas de clientes que suelen tardar más que el plazo se
  // proyectan en la caja para cuando de verdad suelen pagar (si nadie puso una fecha estimada a mano).
  const pagoClientes = comportamientoDePago(
    documentos
      .filter((d) => d.direccion === "emitido" && d.estado === "vigente" && d.contraparteId && TIPOS_FACTURA_VENTA.includes(d.tipoDte))
      .map((d) => ({ id: d.id, clienteId: d.contraparteId!, folio: d.folio, fechaEmision: d.fechaEmision, total: d.total, saldo: d.saldo, cedida: d.cedido, porConciliar: d.porConciliar })),
    cobros.filter((c) => c.estado !== "anulado"),
    (id) => plazoCliente(id) ?? p.condicionPagoDefault,
    hoy,
  );
  for (const h of hitos) {
    if (h.tipoFlujo !== "Facturada" || h.fechaEstimadaPago || !h.montoFlujo || !h.factura || !h.vence || !h.clienteId) continue;
    const esperada = fechaCobroEsperada(pagoClientes.get(h.clienteId), h.factura.fechaEmision, h.vence);
    if (esperada) {
      h.fechaFlujo = esperada;
      h.flujoPorHistorial = true;
    }
  }

  const flujo = calcularFlujo({ hoy, cajaBancos, deudaTarjeta, hitos, compras, cesiones, partidas, p });
  const dashboard = calcularDashboard({ hoy, cajaBancos, deudaTarjeta, hitos, compras, cesiones, movimientos });

  const proyectos: Proyecto[] = proyectosR.map((r: any) => {
    const base: ProyectoBase = {
      id: r.id, codigo: r.codigo, nombre: r.nombre, mandanteId: r.mandante_id, tipo: r.tipo, jefeProyecto: r.jefe_proyecto,
      presupuestoCostos: nOrNull(r.presupuesto_costos), estado: r.estado,
    };
    return { ...base, descripcion: r.descripcion, fechaInicio: r.fecha_inicio, fechaTermino: r.fecha_termino, esGeneral: r.es_general, cifras: cifrasProyecto(base, hitos, compras) };
  });

  return {
    hoy, empresa, p, flags, contrapartes, nombreDe, perfiles, cuentas, categorias, subcategorias, reglas, factores, proyectos, hitos, documentos, cobros, compras, pagos,
    operaciones, cesiones, movimientos, divisionDisponible: partesR !== null, partidas, cajaBancos, deudaTarjeta, flujo, dashboard, pagoClientes,
    ultimaImportacion: (importacionesR as any[])[0]?.creado_en ?? null,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

// ---------- Escritura: auditoría, eventos y numeración --------------------------

export async function siguienteNumero(empresaId: string, tipo: string, prefijo: string, relleno = 6): Promise<string> {
  const { data, error } = await supabaseAdmin.rpc("fin_siguiente_numero", { p_empresa: empresaId, p_tipo: tipo });
  revienta("numerar", error);
  return `${prefijo}-${String(data).padStart(relleno, "0")}`;
}

/** Prefijo del correlativo de cotizaciones de la empresa (COT por omisión; cada empresa puede tener el suyo). */
export async function prefijoCotizacion(empresaId: string): Promise<string> {
  const { data } = await supabaseAdmin.from("empresas").select("prefijo_cotizacion").eq("id", empresaId).maybeSingle();
  const p = String((data as { prefijo_cotizacion?: string } | null)?.prefijo_cotizacion ?? "COT").toUpperCase();
  return /^[A-Z0-9]{2,6}$/.test(p) ? p : "COT";
}

/** Todo cambio guarda quién, cuándo y por qué. Si la auditoría falla, el cambio igual quedó. */
export async function auditar(
  ctx: ContextoFin,
  tabla: string,
  registroId: string | null,
  accion: string,
  detalle: string | null,
  extra: { antes?: unknown; despues?: unknown; motivo?: string | null } = {},
): Promise<void> {
  const { error } = await supabaseAdmin.from("fin_auditoria").insert({
    empresa_id: ctx.empresa.id, tabla, registro_id: registroId, accion, detalle, antes: extra.antes ?? null, despues: extra.despues ?? null,
    motivo: extra.motivo ?? null, usuario: ctx.usuario.correo,
  });
  if (error) console.warn("[fin] auditoría:", error.message);
}

export async function registrarEvento(ctx: ContextoFin, tipo: string, entidadTipo: string, entidadId: string | null, payload: Record<string, unknown> = {}): Promise<void> {
  const { error } = await supabaseAdmin.from("fin_eventos").insert({ empresa_id: ctx.empresa.id, tipo, entidad_tipo: entidadTipo, entidad_id: entidadId, payload });
  if (error) console.warn("[fin] evento:", error.message);
}

export interface EventoAuditoria {
  id: string;
  accion: string;
  detalle: string | null;
  motivo: string | null;
  usuario: string | null;
  creadoEn: string;
}

export async function historialDe(empresaId: string, registroId: string): Promise<EventoAuditoria[]> {
  const { data, error } = await supabaseAdmin
    .from("fin_auditoria")
    .select("id, accion, detalle, motivo, usuario, creado_en")
    .eq("empresa_id", empresaId)
    .eq("registro_id", registroId)
    .order("creado_en", { ascending: false })
    .limit(100);
  revienta("leer historial", error);
  return (data ?? []).map((r) => ({ id: r.id, accion: r.accion, detalle: r.detalle, motivo: r.motivo, usuario: r.usuario, creadoEn: r.creado_en }));
}

/**
 * Todo lo que le pasó a una solicitud de compra, en orden: ella misma, sus facturas y sus pagos
 * (quién aprobó, quién visó, cuándo, la recepción, el pago…). Lo más antiguo primero.
 */
export async function historialDeCompra(empresaId: string, compraId: string, documentoIds: string[], pagoIds: string[]): Promise<(EventoAuditoria & { sobre: "compra" | "factura" | "pago" })[]> {
  const ids = [compraId, ...documentoIds, ...pagoIds];
  const { data, error } = await supabaseAdmin
    .from("fin_auditoria")
    .select("id, registro_id, accion, detalle, motivo, usuario, creado_en")
    .eq("empresa_id", empresaId)
    .in("registro_id", ids)
    .order("creado_en", { ascending: true })
    .limit(500);
  revienta("leer el historial de la compra", error);
  return (data ?? []).map((r) => ({
    id: r.id, accion: r.accion, detalle: r.detalle, motivo: r.motivo, usuario: r.usuario, creadoEn: r.creado_en,
    sobre: r.registro_id === compraId ? "compra" : documentoIds.includes(r.registro_id) ? "factura" : "pago",
  }));
}

/**
 * Las boletas de Rendir gastos de informes ya aprobados de la empresa, con fecha en el rango: para sumarlas como gasto
 * en Tesorería › Por categoría. No entran las rechazadas en la revisión ni los informes en borrador o en revisión.
 */
export async function gastosRendidos(empresaId: string, desde: Iso, hasta: Iso): Promise<import("./clasificacion").GastoRendido[]> {
  const { data, error } = await supabaseAdmin
    .from("rendiciones")
    .select("id, titulo_rendicion, gastos")
    .eq("empresa_id", empresaId)
    .eq("tipo", "informe")
    .in("estado", ["aprobada", "pagada", "reembolso_pendiente", "reembolsada", "cerrada"])
    .limit(2000);
  if (error) {
    console.warn("[fin] gastos rendidos:", error.message);
    return [];
  }
  type G = { fecha?: string | null; total?: number | string; categoria?: string | null; subcategoriaId?: string | null; proyectoId?: string | null; proveedor?: string | null; revision?: { estado?: string } | null };
  // Las boletas rendidas antes de existir el tipo de gasto toman el de su categoría rápida (Combustible, Alimentación…).
  const { data: subs } = await supabaseAdmin.from("fin_subcategorias").select("id, nombre, categoria_id, fin_categorias!inner(nombre)").eq("empresa_id", empresaId).eq("activa", true);
  const idDe = new Map(((subs ?? []) as unknown as { id: string; nombre: string; fin_categorias: { nombre: string } }[]).map((s) => [`${s.fin_categorias.nombre}|${s.nombre}`, s.id]));
  const porCategoria = (c: string | null | undefined): string | null => {
    const par = c ? (SUBCATEGORIA_POR_CATEGORIA as Record<string, readonly [string, string] | null>)[c] : null;
    return par ? idDe.get(`${par[0]}|${par[1]}`) ?? null : null;
  };
  return ((data ?? []) as { id: string; titulo_rendicion: string | null; gastos: G[] | null }[])
    .flatMap((r) => (r.gastos ?? []).map((g) => ({ ...g, informeId: r.id, informeTitulo: r.titulo_rendicion })))
    .filter((g) => g.fecha && g.fecha >= desde && g.fecha <= hasta && g.revision?.estado !== "rechazada")
    .map((g) => ({
      fecha: g.fecha as Iso, total: Number(g.total) || 0, subcategoriaId: g.subcategoriaId ?? porCategoria(g.categoria),
      proyectoId: g.proyectoId ?? null, proveedor: g.proveedor ?? null, informeId: g.informeId, informeTitulo: g.informeTitulo,
    }));
}

/** Una aceptación de sugerencias en bloque que todavía se puede deshacer. */
export interface LoteAceptado {
  id: string;
  movimientos: number;
  usuario: string | null;
  creadoEn: string;
}

/**
 * La última aceptación en bloque de la empresa, si fue en los últimos 7 días y no se deshizo. Vive en la auditoría
 * (accion «aceptar_lote», con lo de antes y lo de después de cada movimiento), así no hace falta otra tabla.
 */
export async function ultimoLoteAceptado(empresaId: string): Promise<LoteAceptado | null> {
  const desde = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const { data } = await supabaseAdmin
    .from("fin_auditoria")
    .select("id, usuario, creado_en, despues")
    .eq("empresa_id", empresaId)
    .eq("accion", "aceptar_lote")
    .gte("creado_en", desde)
    .order("creado_en", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const { data: deshecho } = await supabaseAdmin.from("fin_auditoria").select("id").eq("empresa_id", empresaId).eq("accion", "deshacer_lote").eq("registro_id", data.id).limit(1);
  if (deshecho?.length) return null;
  const movs = ((data.despues as { movs?: unknown[] } | null)?.movs ?? []).length;
  return movs ? { id: data.id, movimientos: movs, usuario: data.usuario, creadoEn: data.creado_en } : null;
}

/** El proyecto «General» de la empresa (para gastos que no son de un proyecto). */
export async function proyectoGeneral(empresaId: string): Promise<string | null> {
  const { data } = await supabaseAdmin.from("fin_proyectos").select("id").eq("empresa_id", empresaId).eq("es_general", true).maybeSingle();
  return data?.id ?? null;
}

/** Comprueba que un registro sea de la empresa activa antes de tocarlo. */
export async function exigirDeEmpresa(tabla: string, id: string, empresaId: string): Promise<Record<string, unknown>> {
  const { data, error } = await supabaseAdmin.from(tabla).select("*").eq("id", id).eq("empresa_id", empresaId).maybeSingle();
  revienta(`leer ${tabla}`, error);
  if (!data) throw new Error("[fin] Ese registro no existe o es de otra empresa.");
  return data;
}

export function fechaValida(v: FormDataEntryValue | null): Iso | null {
  const t = String(v ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null;
}

export function montoDe(v: FormDataEntryValue | null): number | null {
  const t = String(v ?? "").replace(/[$\s.]/g, "").replace(",", ".").trim();
  if (!t) return null;
  const x = Number(t);
  return Number.isFinite(x) ? Math.round(x) : null;
}

/** La clasificación que un movimiento hereda de su documento al conciliarlo. */
export interface Heredada {
  categoriaId: string;
  subcategoriaId: string | null;
  proyectoId: string | null;
}

/**
 * Lo que hereda el movimiento del banco de lo que se le liga (el flujo «se clasifica una vez, donde nace»):
 *   · pago  → la compra de la factura pagada (su subcategoría y proyecto); sin subcategoría, «Proveedores / Subcontratos».
 *   · cobro → el ingreso según el hito facturado (Servicios, Arriendos, Ventas; Proyecto Spot si el proyecto es spot).
 *   · traspaso → Traspasos Internos › Traspaso entre Cuentas. · factoring (anticipo) → Financiamiento › Anticipo Factoring.
 */
export function clasificacionHeredada(
  v: VistaFin,
  tipo: "cobro" | "pago" | "factoring" | "traspaso" | "otro",
  entidadId: string | null,
  /** Para un cobro o pago recién creado (aún no está en la vista): a qué facturas se aplicó. */
  aplicaciones?: { documentoId: string; monto: number }[],
): Heredada | null {
  const cat = (nombre: string) => v.categorias.find((c) => c.activa && c.nombre === nombre) ?? null;
  const sub = (categoriaId: string, nombre: string) => v.subcategorias.find((s) => s.activa && s.categoriaId === categoriaId && s.nombre === nombre)?.id ?? null;
  const fija = (categoria: string, subcategoria: string | null): Heredada | null => {
    const c = cat(categoria);
    return c ? { categoriaId: c.id, subcategoriaId: subcategoria ? sub(c.id, subcategoria) : null, proyectoId: null } : null;
  };
  if (tipo === "pago") {
    const pago = v.pagos.find((x) => x.id === entidadId);
    // La compra con más monto pagado manda (un pago puede cubrir varias facturas).
    const compras = [...(aplicaciones ?? pago?.aplicaciones ?? [])]
      .sort((a, b) => b.monto - a.monto)
      .flatMap((a) => v.documentos.find((d) => d.id === a.documentoId)?.compraIds ?? [])
      .map((id) => v.compras.find((c) => c.id === id))
      .filter((c): c is CompraVista => Boolean(c));
    const conTipo = compras.find((c) => c.subcategoriaId);
    const s = conTipo ? v.subcategorias.find((x) => x.id === conTipo.subcategoriaId) : null;
    if (s) return { categoriaId: s.categoriaId, subcategoriaId: s.id, proyectoId: conTipo!.proyectoId };
    const base = fija(LISTA.operaciones, LISTA.proveedores);
    return base ? { ...base, proyectoId: compras[0]?.proyectoId ?? null } : null;
  }
  if (tipo === "cobro") {
    const cobro = v.cobros.find((x) => x.id === entidadId);
    const doc = [...(aplicaciones ?? cobro?.aplicaciones ?? [])].sort((a, b) => b.monto - a.monto).map((a) => v.documentos.find((d) => d.id === a.documentoId)).find(Boolean);
    const hito = doc ? v.hitos.find((h) => doc.hitoIds.includes(h.id)) : null;
    const proyecto = hito?.proyectoId ? v.proyectos.find((x) => x.id === hito.proyectoId) : null;
    const base = fija(categoriaDeIngreso(hito?.tipo ?? null, proyecto?.tipo ?? null), null);
    return base ? { ...base, proyectoId: hito?.proyectoId ?? null } : null;
  }
  if (tipo === "traspaso") return fija(LISTA.traspasos, LISTA.traspasoEntreCuentas);
  if (tipo === "factoring") return fija(LISTA.financiamiento, LISTA.anticipoFactoring);
  return null;
}

/**
 * Liga un movimiento bancario a un cobro/pago: queda «Conciliado con documento» y hereda la clasificación del documento.
 * Lo clasificado a mano no se pisa; lo que vino de una regla o de un movimiento anterior, sí (el documento sabe más).
 */
export async function conciliarConMovimiento(
  empresaId: string,
  movimientoId: string,
  tipo: "cobro" | "pago" | "factoring" | "traspaso" | "otro",
  entidadId: string | null,
  monto: number,
  heredada: Heredada | null,
): Promise<void> {
  const { data: m } = await supabaseAdmin.from("fin_movimientos").select("id, categoria_id, clasificado_por, proyecto_id").eq("id", movimientoId).eq("empresa_id", empresaId).maybeSingle();
  if (!m) throw new Error("[fin] Ese movimiento no existe o es de otra empresa.");
  await supabaseAdmin.from("fin_conciliaciones").insert({ empresa_id: empresaId, movimiento_id: movimientoId, entidad_tipo: tipo, entidad_id: entidadId, monto });
  const manual = m.categoria_id && m.clasificado_por === "manual";
  const cambios: Record<string, unknown> = { tiene_respaldo: true, actualizado_en: new Date().toISOString() };
  if (heredada && !manual) {
    Object.assign(cambios, {
      categoria_id: heredada.categoriaId, subcategoria_id: heredada.subcategoriaId, clasificado_por: "heredado", regla_id: null,
      proyecto_id: heredada.proyectoId ?? m.proyecto_id ?? null,
    });
  }
  await supabaseAdmin.from("fin_movimientos").update(cambios).eq("id", movimientoId);
}

/** Lo que el motor contable necesita de la vista (lib/fin/contabilidad.ts). */
export function entradaContable(v: VistaFin): import("./contabilidad").EntradaContable {
  const generales = new Set(v.proyectos.filter((p) => p.esGeneral).map((p) => p.id));
  const tarjetas = new Set(v.cuentas.filter((c) => c.tipo === "tarjeta").map((c) => c.id));
  const cuentaDeCategoria = new Map(v.categorias.map((c) => [c.id, c.cuentaContable]));
  const cuentaDeSubcategoria = new Map(v.subcategorias.map((s) => [s.id, s.cuentaContable]));
  const cuentaDe = (categoriaId: string, subcategoriaId: string | null | undefined) => (subcategoriaId ? cuentaDeSubcategoria.get(subcategoriaId) : null) ?? cuentaDeCategoria.get(categoriaId) ?? null;
  return {
    // Lo pagado fuera del Core y aún sin conciliar no entra: se contabiliza cuando se liga al banco (documento y pago juntos).
    documentos: v.documentos.filter((d) => !d.porConciliar).map((d) => {
      const hito = v.hitos.find((h) => d.hitoIds.includes(h.id));
      const compra = v.compras.find((c) => d.compraIds.includes(c.id));
      const proyectoId = hito?.proyectoId ?? compra?.proyectoId ?? null;
      return { ...d, tipoVenta: hito?.tipo ?? null, proyectoId, esGeneral: proyectoId ? generales.has(proyectoId) : true };
    }),
    cobros: v.cobros,
    pagos: v.pagos,
    operaciones: v.operaciones.map((o) => {
      const cs = v.cesiones.filter((c) => c.operacionId === o.id);
      return { ...o, anticipo: cs.reduce((s, c) => s + c.anticipo, 0), costo: o.costoTotal, nominal: cs.reduce((s, c) => s + c.nominal, 0) };
    }),
    // Lo conciliado CON documento ya entra por su cobro/pago: acá solo lo que no tiene documento.
    // De un cargo dividido entran las partes sin factura ligada (las ligadas ya entran por su pago), esté o no completo.
    movimientos: [
      ...v.movimientos
        .filter((m) => m.estado === "Conciliado" && m.categoriaId)
        .map((m) => ({ id: m.id, fecha: m.fecha, glosa: m.glosa, monto: m.monto, cuentaContable: cuentaDe(m.categoriaId!, m.subcategoriaId), esTarjeta: tarjetas.has(m.cuentaId), proyectoId: m.proyectoId, estado: m.estado })),
      ...v.movimientos
        .filter((m) => m.partes && m.tieneRespaldo)
        .flatMap((m) =>
          m.partes!
            .filter((p) => !p.pago)
            .map((p) => ({ id: `${m.id}#${p.idLinea}`, fecha: m.fecha, glosa: m.glosa, monto: -p.monto, cuentaContable: cuentaDe(p.categoriaId, p.subcategoriaId), esTarjeta: tarjetas.has(m.cuentaId), proyectoId: p.proyectoId, estado: "Conciliado" as const })),
        ),
    ],
  };
}

/** Como contextoFin, pero para route handlers: devuelve null en vez de redirigir. */
export async function contextoFinApi(): Promise<ContextoFin | null> {
  const { verificarAccesoAppApi } = await import("../autorizacion");
  const acceso = await verificarAccesoAppApi(SLUG_APP_FIN);
  if (!acceso.usuario) return null;
  const { activa } = await contextoDeEmpresa(acceso.usuario.id, acceso.usuario.rol);
  if (!activa || !EMPRESAS_CON_FINANZAS.includes(activa.slug)) return null;
  return { usuario: acceso.usuario, empresa: activa, hoy: hoyEnSantiago().iso };
}

// ---------- Comercial (oportunidades y cotizaciones) ---------------------------------

export interface Oportunidad {
  id: string;
  codigo: string;
  nombre: string;
  clienteId: string | null;
  proyectoId: string | null;
  tipo: string;
  etapa: string;
  montoEstimado: number;
  probabilidad: number;
  fechaCierre: Iso | null;
  responsable: string | null;
  origen: string | null;
  motivoPerdida: string | null;
  descripcion: string | null;
  actualizadoEn: string;
  ultimaActividad: string | null;
  contactoNombre: string | null;
  contactoCorreo: string | null;
  contactoTelefono: string | null;
  /** El lead necesita comprarle algo a un proveedor (columna del SQL 0009). */
  necesitaCompra: boolean;
  proximoPaso: string | null;
  proximoPasoFecha: Iso | null;
}

export interface Cotizacion {
  id: string;
  numero: string;
  version: number;
  oportunidadId: string | null;
  clienteId: string | null;
  proyectoId: string | null;
  titulo: string;
  fecha: Iso;
  validezDias: number;
  tipo: string;
  condicionPagoDias: number | null;
  requiereOc: boolean;
  requiereEdp: boolean;
  requiereHes: boolean;
  estado: string;
  fechaEnvio: Iso | null;
  fechaAceptacion: Iso | null;
  ocClienteNumero: string | null;
  motivo: string | null;
  neto: number;
  iva: number;
  total: number;
  notas: string | null;
  /** Texto libre de la cotización que sale en el PDF, en letra chica, arriba de las observaciones y de las condiciones comerciales. */
  condicionesGenerales: string | null;
  atencion: string | null;
  correoAtencion: string | null;
  plazoEntrega: string | null;
  formaPago: string | null;
  enviadaA: string | null;
  enviadaEn: string | null;
  descuentoGeneralTipo: "pct" | "monto" | null;
  descuentoGeneralValor: number;
  incluirDatosPago: boolean;
  /** Arriendo cobrado por mes o por día (la cantidad de cada línea está en esa unidad). */
  arriendoUnidad: "mes" | "dia";
  /** Si es la cotización de una extensión de arriendo: el hito de esa extensión (no crea hitos al aceptarla). */
  extensionHitoId: string | null;
  /** Traída de Odoo como registro (migración 0031): solo se consulta, no cuenta en indicadores ni avisos. */
  historica: boolean;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const cargarComercial = cache(async () => {
  const { empresa } = await contextoLeads();
  const [ops, cots, acts] = await Promise.all([
    tabla("fin_oportunidades", empresa.id, "orden"),
    tabla("fin_cotizaciones", empresa.id, "fecha"),
    supabaseAdmin.from("fin_actividades").select("entidad_id, creado_en").eq("empresa_id", empresa.id).eq("entidad_tipo", "oportunidad").order("creado_en", { ascending: false }).limit(5000).then((r) => r.data ?? []),
  ]);
  const ultima = new Map<string, string>();
  for (const a of acts as any[]) if (!ultima.has(a.entidad_id)) ultima.set(a.entidad_id, a.creado_en);
  const oportunidades: Oportunidad[] = ops.map((r: any) => ({
    id: r.id, codigo: r.codigo, nombre: r.nombre, clienteId: r.cliente_id, proyectoId: r.proyecto_id, tipo: r.tipo, etapa: r.etapa, montoEstimado: n(r.monto_estimado),
    probabilidad: r.probabilidad, fechaCierre: r.fecha_cierre, responsable: r.responsable, origen: r.origen, motivoPerdida: r.motivo_perdida, descripcion: r.descripcion,
    actualizadoEn: r.actualizado_en, ultimaActividad: ultima.get(r.id) ?? null,
    contactoNombre: r.contacto_nombre ?? null, contactoCorreo: r.contacto_correo ?? null, contactoTelefono: r.contacto_telefono ?? null, necesitaCompra: Boolean(r.necesita_compra),
    proximoPaso: r.proximo_paso ?? null, proximoPasoFecha: r.proximo_paso_fecha ?? null,
  }));
  const cotizaciones: Cotizacion[] = cots
    .map((r: any) => ({
      id: r.id, numero: r.numero, version: r.version, oportunidadId: r.oportunidad_id, clienteId: r.cliente_id, proyectoId: r.proyecto_id, titulo: r.titulo, fecha: r.fecha,
      validezDias: r.validez_dias, tipo: r.tipo, condicionPagoDias: nOrNull(r.condicion_pago_dias), requiereOc: r.requiere_oc, requiereEdp: r.requiere_edp, requiereHes: r.requiere_hes,
      estado: r.estado, fechaEnvio: r.fecha_envio, fechaAceptacion: r.fecha_aceptacion, ocClienteNumero: r.oc_cliente_numero, motivo: r.motivo, neto: n(r.neto), iva: n(r.iva),
      total: n(r.total), notas: r.notas, condicionesGenerales: r.condiciones_generales ?? null, atencion: r.atencion ?? null, correoAtencion: r.correo_atencion ?? null, plazoEntrega: r.plazo_entrega ?? null,
      formaPago: r.forma_pago ?? null, enviadaA: r.enviada_a ?? null, enviadaEn: r.enviada_en ?? null,
      descuentoGeneralTipo: r.descuento_general_tipo ?? null, descuentoGeneralValor: n(r.descuento_general_valor), incluirDatosPago: Boolean(r.incluir_datos_pago), arriendoUnidad: r.arriendo_unidad === "dia" ? ("dia" as const) : ("mes" as const), extensionHitoId: r.extension_hito_id ?? null, historica: Boolean(r.historica),
    }))
    .reverse();
  return { oportunidades, cotizaciones };
});

export async function lineasDeCotizacion(cotizacionId: string): Promise<import("./modelo").LineaCotizacion[]> {
  const { data, error } = await supabaseAdmin.from("fin_cotizacion_lineas").select("*").eq("cotizacion_id", cotizacionId).order("orden");
  revienta("leer las líneas", error);
  return (data ?? []).map((l: any) => ({
    productoId: l.producto_id, descripcion: l.descripcion, cantidad: n(l.cantidad), unidad: l.unidad, precioUnitario: n(l.precio_unitario),
    descuentoPct: n(l.descuento_pct), exento: l.exento, meses: nOrNull(l.meses), nota: l.nota ?? null,
  }));
}

export interface Actividad {
  id: string;
  tipo: string;
  texto: string;
  fecha: Iso;
  vencimiento: Iso | null;
  hecha: boolean;
  creadoPor: string | null;
  creadoEn: string;
}

export async function actividadesDe(entidadTipo: string, entidadId: string): Promise<Actividad[]> {
  const { empresa } = await contextoLeads();
  const { data, error } = await supabaseAdmin.from("fin_actividades").select("*").eq("empresa_id", empresa.id).eq("entidad_tipo", entidadTipo).eq("entidad_id", entidadId).order("creado_en", { ascending: false }).limit(200);
  revienta("leer actividades", error);
  return (data ?? []).map((a: any) => ({ id: a.id, tipo: a.tipo, texto: a.texto, fecha: a.fecha, vencimiento: a.vencimiento, hecha: a.hecha, creadoPor: a.creado_por, creadoEn: a.creado_en }));
}

export async function adjuntosDe(entidadTipo: string, entidadId: string): Promise<{ id: string; nombre: string; tipo: string; creadoEn: string }[]> {
  const { empresa } = await contextoLeads();
  const { data } = await supabaseAdmin.from("fin_adjuntos").select("id, nombre, tipo, creado_en").eq("empresa_id", empresa.id).eq("entidad_tipo", entidadTipo).eq("entidad_id", entidadId).order("creado_en", { ascending: false });
  return (data ?? []).map((a: any) => ({ id: a.id, nombre: a.nombre, tipo: a.tipo, creadoEn: a.creado_en }));
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Las órdenes de compra del cliente cargadas como documento, por hito. Una OC puede estar subida en el propio
 * hito o en su cotización (en la «Documentación» de la cotización), así que se buscan los dos lugares.
 */
export async function ocsDeHitos(empresaId: string, hitos: { id: string; cotizacionId: string | null }[]): Promise<Record<string, { id: string; nombre: string }[]>> {
  const hitoIds = hitos.map((h) => h.id);
  const cotIds = [...new Set(hitos.map((h) => h.cotizacionId).filter((x): x is string => !!x))];
  if (hitoIds.length === 0) return {};
  const [{ data: dh }, { data: dc }] = await Promise.all([
    supabaseAdmin.from("fin_adjuntos").select("id, nombre, entidad_id").eq("empresa_id", empresaId).eq("tipo", "oc_cliente").eq("entidad_tipo", "hito").in("entidad_id", hitoIds),
    cotIds.length ? supabaseAdmin.from("fin_adjuntos").select("id, nombre, entidad_id").eq("empresa_id", empresaId).eq("tipo", "oc_cliente").eq("entidad_tipo", "cotizacion").in("entidad_id", cotIds) : Promise.resolve({ data: [] }),
  ]);
  const porEntidad = (filas: { id: string; nombre: string; entidad_id: string }[] | null) => {
    const m = new Map<string, { id: string; nombre: string }[]>();
    for (const f of filas ?? []) m.set(f.entidad_id, [...(m.get(f.entidad_id) ?? []), { id: f.id, nombre: f.nombre }]);
    return m;
  };
  const deHito = porEntidad(dh as never);
  const deCot = porEntidad(dc as never);
  const salida: Record<string, { id: string; nombre: string }[]> = {};
  for (const h of hitos) {
    const docs = [...(deHito.get(h.id) ?? []), ...(h.cotizacionId ? deCot.get(h.cotizacionId) ?? [] : [])];
    if (docs.length) salida[h.id] = docs;
  }
  return salida;
}

/**
 * Productos del Inventario (catálogo compartido entre empresas), solo lectura, para líneas de cotización y de
 * facturas. Sin `empresaId` usa la empresa activa de Leads (cotizaciones).
 */
export async function productosInventario(empresaId?: string): Promise<{ id: string; nombre: string; sku: string | null; tipo: string; precio: number; unidad: string | null }[]> {
  const empresa = empresaId ? { id: empresaId } : (await contextoLeads()).empresa;
  const [{ data: ps }, { data: us }] = await Promise.all([
    supabaseAdmin.from("inv_productos").select("id, nombre, sku, tipo, precio, unidad_id").eq("activo", true).eq("empresa_id", empresa.id).order("nombre").limit(3000),
    supabaseAdmin.from("inv_unidades").select("id, abreviacion"),
  ]);
  const abrev = new Map((us ?? []).map((u) => [u.id as string, u.abreviacion as string]));
  return (ps ?? []).map((p) => ({ id: p.id as string, nombre: p.nombre as string, sku: (p.sku as string | null) ?? null, tipo: p.tipo as string, precio: Number(p.precio ?? 0), unidad: p.unidad_id ? abrev.get(p.unidad_id as string) ?? null : null }));
}

/** Asientos ya contabilizados de un rango (con sus líneas) y el estado del período. */
export async function asientosGuardados(empresaId: string, desde: Iso, hasta: Iso): Promise<{ id: string; numero: string; fecha: Iso; glosa: string; origenTipo: string; origenId: string | null; lineas: { cuenta: string; debe: number; haber: number }[] }[]> {
  const { data, error } = await supabaseAdmin.from("fin_asientos").select("id, numero, fecha, glosa, origen_tipo, origen_id, fin_asiento_lineas(cuenta_codigo, debe, haber)").eq("empresa_id", empresaId).neq("estado", "anulado").gte("fecha", desde).lte("fecha", hasta).order("fecha");
  revienta("leer asientos", error);
  return (data ?? []).map((a) => ({
    id: a.id, numero: a.numero, fecha: a.fecha, glosa: a.glosa, origenTipo: a.origen_tipo, origenId: a.origen_id,
    lineas: ((a.fin_asiento_lineas ?? []) as { cuenta_codigo: string; debe: number; haber: number }[]).map((l) => ({ cuenta: l.cuenta_codigo, debe: Number(l.debe), haber: Number(l.haber) })),
  }));
}

/**
 * Un período cerrado no admite documentos, cobros, pagos ni cesiones con fecha en ese mes (ni anularlos).
 * Devuelve el error para mostrar, o null si el mes está abierto.
 */
export async function periodoCerrado(empresaId: string, fecha: string | null | undefined): Promise<string | null> {
  if (!fecha || !/^\d{4}-\d{2}/.test(fecha)) return null;
  const { estado } = await estadoPeriodo(empresaId, Number(fecha.slice(0, 4)), Number(fecha.slice(5, 7)));
  return estado === "cerrado" ? `El período ${fecha.slice(5, 7)}/${fecha.slice(0, 4)} está cerrado: reábrelo en Contabilidad para registrar o anular con esa fecha.` : null;
}

export async function estadoPeriodo(empresaId: string, anio: number, mes: number): Promise<{ estado: string; cerradoPor: string | null }> {
  const { data } = await supabaseAdmin.from("fin_periodos").select("estado, cerrado_por").eq("empresa_id", empresaId).eq("anio", anio).eq("mes", mes).maybeSingle();
  return { estado: data?.estado ?? "abierto", cerradoPor: data?.cerrado_por ?? null };
}

export async function cuentasContables(empresaId: string): Promise<Map<string, string>> {
  const { data } = await supabaseAdmin.from("fin_cuentas_contables").select("codigo, nombre").eq("empresa_id", empresaId);
  return new Map((data ?? []).map((c) => [c.codigo as string, c.nombre as string]));
}

export async function rutinasHechas(empresaId: string): Promise<Map<string, { por: string | null; en: string }>> {
  const { data } = await supabaseAdmin.from("fin_rutinas").select("tarea, periodo, hecha_por, hecha_en").eq("empresa_id", empresaId).order("hecha_en", { ascending: false }).limit(500);
  return new Map((data ?? []).map((r) => [`${r.tarea}|${r.periodo}`, { por: r.hecha_por as string | null, en: r.hecha_en as string }]));
}

/** Contactos para el formulario de proyecto, con sus mandantes en texto. */
export function contactosDeProyecto(cs: Contraparte[]): { id: string; nombre: string; rut: string | null; mandantes: string[] }[] {
  const porId = new Map(cs.map((c) => [c.id, c]));
  return cs.map((c) => ({
    id: c.id, nombre: c.nombre, rut: c.rut,
    mandantes: c.mandanteIds.map((m) => porId.get(m)).filter(Boolean).map((m) => (m!.sigla ? `[${m!.sigla}] ${m!.nombre}` : m!.nombre)),
  }));
}

/** Código compuesto (MAND-CLI-AÑO-TIP) y datos de la tarjeta de un proyecto, con los contactos ya cargados. */
export function infoProyecto(p: { codigo: string; nombre: string; mandanteId: string | null; fechaInicio: string | null; tipo: string; esGeneral?: boolean }, cs: Contraparte[]): InfoProyecto {
  const cliente = p.mandanteId ? cs.find((c) => c.id === p.mandanteId) : undefined;
  const mandante = cliente?.mandanteIds.length ? cs.find((c) => c.id === cliente.mandanteIds[0]) : undefined;
  const parte = (c?: Contraparte) => (c ? { nombre: c.nombre, sigla: c.sigla } : null);
  return armarInfoProyecto({ codigoInterno: p.codigo, nombre: p.nombre, tipo: p.tipo, tipoTexto: etiquetaTipoProyecto(p.tipo), fechaInicio: p.fechaInicio, cliente: parte(cliente), mandante: parte(mandante), general: p.esGeneral });
}

/** Solo el código compuesto ("" si no se puede armar). */
export function codigoCompuestoProyecto(p: { codigo?: string; nombre?: string; mandanteId: string | null; fechaInicio: string | null; tipo: string }, cs: Contraparte[]): string {
  const i = infoProyecto({ codigo: "", nombre: "", ...p }, cs);
  return i.codigo;
}
