import "server-only";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { verificarAccesoAppApi } from "@/lib/autorizacion";
import { contextoDeEmpresa } from "@/lib/empresas";
import { hoyEnSantiago } from "@/lib/graph-calendario";
import { crearTransferencia, validarTransferencia, actualizarProducto } from "@/lib/inventario";
import { borrarArchivos } from "@/lib/archivos/almacen";
import { MIGRACION_NO_OPERATIVO, stockBueno, ubicacionNoOperativa } from "@/lib/inventario-no-operativo";
import { carpetaArriendoRegistro } from "@/lib/archivos/carpetas";
import { administradoresDeInventario, devolucionesPorRecibir, ultimoAviso, type AvisoDevolucion } from "./arriendo-devolucion-aviso";
import { extensionesDeArriendos, plazoDeHito, terminarExtensiones, terminoEfectivo, type PlazoVista } from "./arriendo-plazo";
import { auditar, contextoFinApi, contextoLeadsApi, registrarEvento, revienta, type ContextoFin } from "./datos";
import {
  arriendoCerrado, cuentaPorProducto, efectosDeDevolucion, lineasDeDevolucion, lineasDeEntrega, productoSinUnidadesBuenas,
  type CuentaDeProducto, type EntradaDevolucion, type LineaRegistro, type RegistroParaCuenta, type ResultadoDevolucion, type TipoRegistro,
} from "./arriendo-registros-modelo";

// Entrega y devolución de arriendos. Pueden registrar y validar quienes tengan Gestión financiera, Leads
// (la cotización) o Inventario: es trabajo de bodega y de ventas a la vez.

export const TIPOS_FOTO = ["arriendo_entrega", "arriendo_devolucion"] as const;
export const entidadDeFotos = (tipo: TipoRegistro) => (tipo === "entrega" ? "arriendo_entrega" : "arriendo_devolucion");

/** Quién puede: Finanzas, Leads o Inventario (en ese orden). Null si no tiene ninguna. */
export async function contextoArriendoApi(): Promise<ContextoFin | null> {
  const fin = (await contextoFinApi()) ?? (await contextoLeadsApi());
  if (fin) return fin;
  const inv = await verificarAccesoAppApi("inventario");
  if (!inv.usuario) return null;
  const { activa } = await contextoDeEmpresa(inv.usuario.id, inv.usuario.rol);
  if (!activa) return null;
  return { usuario: inv.usuario, empresa: activa, hoy: hoyEnSantiago().iso };
}

export interface FotoRegistro { id: string; nombre: string }
export interface LineaVista { id: string; productoId: string; producto: string; sku: string | null; unidad: string | null; cantidad: number; resultado: ResultadoDevolucion | null; nota: string | null; cobrado: boolean }
export interface RegistroVista {
  id: string; tipo: TipoRegistro; fecha: string; detalle: string | null; guiaDespacho: string | null; almacen: string | null;
  estado: "borrador" | "validado"; sinMovimiento: boolean; registradoPor: string | null; validadoPor: string | null; validadoEn: string | null;
  lineas: LineaVista[]; fotos: FotoRegistro[];
}
export interface ProductoDelArriendo { productoId: string; nombre: string; sku: string | null; unidad: string | null; cotizado: number; cuenta: CuentaDeProducto; porEntregar: number }
export interface LineaSinEnlace { id: string; descripcion: string; cantidad: number }
export interface PanelArriendo {
  hito: { id: string; codigo: string; clienteNombre: string | null; estadoTrabajo: string | null; cotizacionNumero: string | null };
  productos: ProductoDelArriendo[];
  registros: RegistroVista[];
  almacenes: { id: string; nombre: string }[];
  cerrado: boolean;
  /** Líneas de la cotización escritas a mano, sin producto del inventario: hay que enlazarlas para seguirlas. */
  sinEnlace: LineaSinEnlace[];
  /** Productos del inventario para enlazarlas (vacío si no hace falta). */
  catalogo: { id: string; nombre: string; sku: string | null }[];
  /** El último aviso de devolución enviado a bodega, si hay. */
  aviso: AvisoDevolucion | null;
  /** A quiénes les llega un aviso de devolución (administradores de inventario). */
  destinatariosAviso: string[];
  /** Inicio, término, contador de días y extensiones. null si no se pudo leer (el resto del panel sigue). */
  plazo: PlazoVista | null;
}

interface HitoFila { id: string; empresa_id: string; codigo: string; cotizacion_id: string | null; cliente_id: string | null; tipo: string; estado_trabajo: string | null; periodo_desde: string | null; anulado?: boolean }

async function hitoDe(hitoId: string): Promise<HitoFila> {
  const { data, error } = await supabaseAdmin.from("fin_hitos").select("id, empresa_id, codigo, cotizacion_id, cliente_id, tipo, estado_trabajo, periodo_desde").eq("id", hitoId).maybeSingle();
  revienta("leer el hito", error);
  if (!data) throw new Error("[fin] Ese hito no existe.");
  return data as HitoFila;
}

/** Lo que la cotización arrienda y está enlazado al inventario, por producto (sumando líneas repetidas). */
async function cotizadoDelHito(h: HitoFila): Promise<Map<string, { cantidad: number; nombre: string; sku: string | null; unidad: string | null }>> {
  const salida = new Map<string, { cantidad: number; nombre: string; sku: string | null; unidad: string | null }>();
  if (!h.cotizacion_id) return salida;
  const { data, error } = await supabaseAdmin.from("fin_cotizacion_lineas").select("producto_id, cantidad").eq("cotizacion_id", h.cotizacion_id).not("producto_id", "is", null);
  revienta("leer las líneas de la cotización", error);
  const ids = [...new Set((data ?? []).map((l) => l.producto_id as string))];
  if (ids.length === 0) return salida;
  const [{ data: ps }, { data: us }] = await Promise.all([
    supabaseAdmin.from("inv_productos").select("id, nombre, sku, unidad_id").in("id", ids),
    supabaseAdmin.from("inv_unidades").select("id, abreviacion"),
  ]);
  const abrev = new Map((us ?? []).map((u) => [u.id as string, u.abreviacion as string]));
  const prod = new Map((ps ?? []).map((p) => [p.id as string, p]));
  for (const l of data ?? []) {
    const p = prod.get(l.producto_id as string);
    if (!p) continue;
    const previo = salida.get(p.id as string);
    salida.set(p.id as string, { cantidad: (previo?.cantidad ?? 0) + Number(l.cantidad ?? 0), nombre: p.nombre as string, sku: (p.sku as string | null) ?? null, unidad: p.unidad_id ? abrev.get(p.unidad_id as string) ?? null : null });
  }
  return salida;
}

/** Las líneas de la cotización que no están enlazadas al inventario, con el catálogo para enlazarlas. */
async function lineasSinEnlace(h: HitoFila): Promise<{ sinEnlace: LineaSinEnlace[]; catalogo: { id: string; nombre: string; sku: string | null }[] }> {
  if (!h.cotizacion_id) return { sinEnlace: [], catalogo: [] };
  const { data, error } = await supabaseAdmin.from("fin_cotizacion_lineas").select("id, descripcion, cantidad").eq("cotizacion_id", h.cotizacion_id).is("producto_id", null).order("orden");
  revienta("leer las líneas sin enlazar", error);
  const sinEnlace = (data ?? []).map((l) => ({ id: l.id as string, descripcion: l.descripcion as string, cantidad: Number(l.cantidad ?? 0) }));
  if (sinEnlace.length === 0) return { sinEnlace, catalogo: [] };
  const { data: ps } = await supabaseAdmin.from("inv_productos").select("id, nombre, sku").eq("activo", true).eq("empresa_id", h.empresa_id).order("nombre").limit(3000);
  return { sinEnlace, catalogo: (ps ?? []).map((p) => ({ id: p.id as string, nombre: p.nombre as string, sku: (p.sku as string | null) ?? null })) };
}

/** Enlaza una línea de una cotización de arriendo al producto del inventario. No toca descripción, precio ni cantidad. */
export async function enlazarLineaConProducto(ctx: ContextoFin, lineaId: string, productoId: string): Promise<void> {
  const { data: l } = await supabaseAdmin.from("fin_cotizacion_lineas").select("id, producto_id, cotizacion_id").eq("id", lineaId).maybeSingle();
  if (!l) throw new Error("[fin] Esa línea no existe.");
  if (l.producto_id) throw new Error("[fin] Esa línea ya está enlazada a un producto.");
  const { data: c } = await supabaseAdmin.from("fin_cotizaciones").select("id, numero, tipo, estado, empresa_id").eq("id", l.cotizacion_id as string).maybeSingle();
  if (!c || c.empresa_id !== ctx.empresa.id) throw new Error("[fin] Esa cotización no existe o es de otra empresa.");
  if (c.tipo !== "arriendo" || c.estado !== "aceptada") throw new Error("[fin] Solo se enlazan líneas de una cotización de arriendo aceptada.");
  const { data: p } = await supabaseAdmin.from("inv_productos").select("id, nombre, sku, activo").eq("id", productoId).maybeSingle();
  if (!p || !p.activo) throw new Error("[fin] Ese producto no existe o está archivado.");
  const { error } = await supabaseAdmin.from("fin_cotizacion_lineas").update({ producto_id: productoId }).eq("id", lineaId).is("producto_id", null);
  revienta("enlazar la línea con el producto", error);
  await auditar(ctx, "fin_cotizaciones", c.id as string, "enlazar línea con producto", `${c.numero} · ${(p.sku as string | null) ?? p.nombre}`);
}

async function registrosDe(hitoId: string): Promise<RegistroVista[]> {
  const { data: regs, error } = await supabaseAdmin.from("fin_arriendo_registros").select("*").eq("hito_id", hitoId).order("creado_en");
  if (error) {
    if (/relation .* does not exist|schema cache/i.test(error.message)) throw new Error("[fin] Falta correr la migración supabase/fin/0023_arriendo_entrega_devolucion.sql en la base.");
    revienta("leer los registros del arriendo", error);
  }
  const ids = (regs ?? []).map((r) => r.id as string);
  if (ids.length === 0) return [];
  const [{ data: ls }, { data: fs }, { data: als }] = await Promise.all([
    supabaseAdmin.from("fin_arriendo_registro_lineas").select("*").in("registro_id", ids),
    supabaseAdmin.from("fin_adjuntos").select("id, nombre, entidad_id, creado_en").in("entidad_tipo", [...TIPOS_FOTO]).in("entidad_id", ids).order("creado_en"),
    supabaseAdmin.from("inv_almacenes").select("id, nombre"),
  ]);
  const prodIds = [...new Set((ls ?? []).map((l) => l.producto_id as string))];
  const [{ data: ps }, { data: us }] = await Promise.all([
    prodIds.length ? supabaseAdmin.from("inv_productos").select("id, nombre, sku, unidad_id").in("id", prodIds) : Promise.resolve({ data: [] }),
    supabaseAdmin.from("inv_unidades").select("id, abreviacion"),
  ]);
  const abrev = new Map((us ?? []).map((u) => [u.id as string, u.abreviacion as string]));
  const prod = new Map((ps ?? []).map((p) => [p.id as string, p]));
  const almacen = new Map((als ?? []).map((a) => [a.id as string, a.nombre as string]));
  return (regs ?? []).map((r) => ({
    id: r.id as string, tipo: r.tipo as TipoRegistro, fecha: r.fecha as string, detalle: (r.detalle as string | null) ?? null, guiaDespacho: (r.guia_despacho as string | null) ?? null,
    almacen: r.almacen_id ? almacen.get(r.almacen_id as string) ?? null : null, estado: r.estado as "borrador" | "validado", sinMovimiento: Boolean(r.sin_movimiento),
    registradoPor: (r.registrado_por as string | null) ?? null, validadoPor: (r.validado_por as string | null) ?? null, validadoEn: (r.validado_en as string | null) ?? null,
    lineas: (ls ?? []).filter((l) => l.registro_id === r.id).map((l) => {
      const p = prod.get(l.producto_id as string);
      return { id: l.id as string, productoId: l.producto_id as string, producto: (p?.nombre as string | undefined) ?? "Producto", sku: (p?.sku as string | null | undefined) ?? null, unidad: p?.unidad_id ? abrev.get(p.unidad_id as string) ?? null : null, cantidad: Number(l.cantidad), resultado: (l.resultado as ResultadoDevolucion | null) ?? null, nota: (l.nota as string | null) ?? null, cobrado: Boolean(l.cobrado) };
    }),
    fotos: (fs ?? []).filter((f) => f.entidad_id === r.id).map((f) => ({ id: f.id as string, nombre: f.nombre as string })),
  }));
}

const paraCuenta = (rs: RegistroVista[]): RegistroParaCuenta[] => rs.map((r) => ({ tipo: r.tipo, estado: r.estado, lineas: r.lineas.map((l) => ({ productoId: l.productoId, cantidad: l.cantidad, resultado: l.resultado })) }));

/** Todo lo que necesita la pantalla de un hito de arriendo. */
export async function panelDeHito(hitoId: string): Promise<PanelArriendo> {
  const h = await hitoDe(hitoId);
  const [cotizado, registros, { data: cot }, { data: cli }, { data: als }] = await Promise.all([
    cotizadoDelHito(h),
    registrosDe(hitoId),
    h.cotizacion_id ? supabaseAdmin.from("fin_cotizaciones").select("numero").eq("id", h.cotizacion_id).maybeSingle() : Promise.resolve({ data: null }),
    h.cliente_id ? supabaseAdmin.from("finanzas_contactos").select("razon_social").eq("id", h.cliente_id).maybeSingle() : Promise.resolve({ data: null }),
    supabaseAdmin.from("inv_almacenes").select("id, nombre, codigo").order("nombre"),
  ]);
  const cuenta = cuentaPorProducto(paraCuenta(registros));
  const { sinEnlace, catalogo } = await lineasSinEnlace(h);
  const [aviso, admins, plazo] = await Promise.all([ultimoAviso(hitoId), administradoresDeInventario().catch(() => []), plazoDeHito(hitoId).catch(() => null)]);
  // Lo ya anotado como entrega (aunque esté en borrador) no se puede volver a entregar.
  const anotado = new Map<string, number>();
  for (const r of registros) if (r.tipo === "entrega") for (const l of r.lineas) anotado.set(l.productoId, (anotado.get(l.productoId) ?? 0) + l.cantidad);
  const productos: ProductoDelArriendo[] = [...cotizado].map(([productoId, c]) => ({
    productoId, nombre: c.nombre, sku: c.sku, unidad: c.unidad, cotizado: c.cantidad,
    cuenta: cuenta.get(productoId) ?? { entregado: 0, resuelto: 0, devueltoBueno: 0, devueltoDanado: 0, noDevuelto: 0, pendiente: 0 },
    porEntregar: Math.max(0, Math.round((c.cantidad - (anotado.get(productoId) ?? 0)) * 10_000) / 10_000),
  }));
  return {
    hito: { id: h.id, codigo: h.codigo, clienteNombre: (cli?.razon_social as string | undefined) ?? null, estadoTrabajo: h.estado_trabajo, cotizacionNumero: (cot?.numero as string | undefined) ?? null },
    productos, registros,
    almacenes: (als ?? []).filter((a) => a.codigo !== "MER").map((a) => ({ id: a.id as string, nombre: a.nombre as string })),
    cerrado: arriendoCerrado(cuenta), sinEnlace, catalogo, aviso, destinatariosAviso: admins.map((a) => a.correo), plazo,
  };
}

export interface DatosRegistro {
  fecha: string;
  detalle: string | null;
  guiaDespacho: string | null;
  almacenId: string | null;
  /** Entrega «ya salió antes»: se registra sin mover inventario. */
  sinMovimiento?: boolean;
  /** Entrega: producto y cantidad. */
  entrega?: { productoId: string; cantidad: number }[];
  /** Devolución: por producto, cuánto volvió bueno, dañado o no volvió. */
  devolucion?: (EntradaDevolucion & { nota?: string | null })[];
}

/** Crea el registro en borrador con sus líneas. Las fotos se suben después, a su propia subcarpeta. */
export async function crearRegistro(ctx: ContextoFin, hitoId: string, tipo: TipoRegistro, d: DatosRegistro): Promise<string> {
  const h = await hitoDe(hitoId);
  if (h.tipo !== "arriendo") throw new Error("[fin] Solo los hitos de arriendo llevan entrega y devolución.");
  const sinMovimiento = tipoSinMovimiento(tipo, d.sinMovimiento);
  if (!d.almacenId && !sinMovimiento) throw new Error("[fin] Elige la bodega.");
  const panel = await panelDeHito(hitoId);
  let lineas: LineaRegistro[];
  if (tipo === "entrega") {
    const tope = new Map(panel.productos.map((p) => [p.productoId, p.porEntregar]));
    const r = lineasDeEntrega(d.entrega ?? [], tope);
    if (!r.ok) throw new Error(`[fin] ${r.error}`);
    lineas = r.lineas;
  } else {
    const cuenta = new Map(panel.productos.map((p) => [p.productoId, p.cuenta]));
    const r = lineasDeDevolucion(d.devolucion ?? [], cuenta);
    if (!r.ok) throw new Error(`[fin] ${r.error}`);
    lineas = r.lineas;
  }
  const { data, error } = await supabaseAdmin.from("fin_arriendo_registros").insert({
    empresa_id: h.empresa_id, hito_id: hitoId, tipo, fecha: d.fecha, detalle: d.detalle, guia_despacho: tipo === "entrega" ? d.guiaDespacho : null,
    almacen_id: d.almacenId, estado: "borrador", registrado_por: ctx.usuario.correo,
    // Solo se manda cuando es verdad: así lo normal funciona aunque todavía no se haya corrido la migración 0024.
    ...(sinMovimiento ? { sin_movimiento: true } : {}),
  }).select("id").single();
  if (error && sinMovimiento && /sin_movimiento/.test(error.message)) throw new Error("[fin] Falta correr la migración supabase/fin/0024_arriendo_sin_movimiento.sql en la base.");
  revienta("crear el registro", error);
  const id = data!.id as string;
  const notas = new Map((d.devolucion ?? []).map((x) => [x.productoId, x.nota ?? null]));
  const { error: errL } = await supabaseAdmin.from("fin_arriendo_registro_lineas").insert(
    lineas.map((l) => ({ registro_id: id, producto_id: l.productoId, cantidad: l.cantidad, resultado: l.resultado, nota: l.resultado ? notas.get(l.productoId) ?? null : null })),
  );
  if (errL) {
    await supabaseAdmin.from("fin_arriendo_registros").delete().eq("id", id);
    revienta("crear las líneas del registro", errL);
  }
  await auditar(ctx, "fin_arriendo_registros", id, `registrar ${tipo}`, `${h.codigo}`);
  return id;
}

const tipoSinMovimiento = (tipo: TipoRegistro, v?: boolean) => tipo === "entrega" && v === true;

async function ubicaciones(almacenId: string): Promise<{ stock: string; cliente: string }> {
  const [{ data: s }, { data: c }] = await Promise.all([
    supabaseAdmin.from("inv_ubicaciones").select("id").eq("almacen_id", almacenId).eq("tipo", "interna").eq("es_stock_principal", true).eq("activo", true).limit(1).maybeSingle(),
    supabaseAdmin.from("inv_ubicaciones").select("id").eq("tipo", "cliente").eq("activo", true).limit(1).maybeSingle(),
  ]);
  if (!s) throw new Error("[fin] Esa bodega no tiene una ubicación de stock principal.");
  if (!c) throw new Error("[fin] Falta la ubicación virtual «Clientes» en el inventario.");
  return { stock: s.id as string, cliente: c.id as string };
}

async function tipoOperacion(clase: "entrega" | "recepcion"): Promise<string> {
  const { data } = await supabaseAdmin.from("inv_tipos_operacion").select("id").eq("clase", clase).eq("activo", true).limit(1).maybeSingle();
  if (!data) throw new Error(`[fin] Falta un tipo de operación de ${clase} en el inventario.`);
  return data.id as string;
}

/**
 * Cuántas unidades de un producto siguen en manos de clientes, sumando TODOS los arriendos con entrega validada (no solo
 * un hito): entregado menos devuelto menos no devuelto. Es lo que decide si al producto le quedan unidades buenas afuera.
 */
export async function pendienteEnTodosLosArriendos(productoId: string): Promise<number> {
  const { data: lineas, error } = await supabaseAdmin.from("fin_arriendo_registro_lineas").select("registro_id, cantidad, resultado").eq("producto_id", productoId);
  revienta("leer las líneas de arriendo del producto", error);
  const ids = [...new Set((lineas ?? []).map((l) => l.registro_id as string))];
  if (ids.length === 0) return 0;
  const { data: regs, error: errR } = await supabaseAdmin.from("fin_arriendo_registros").select("id, tipo, estado").in("id", ids);
  revienta("leer los registros de arriendo del producto", errR);
  const registros: RegistroParaCuenta[] = (regs ?? []).map((r) => ({
    tipo: r.tipo as TipoRegistro, estado: r.estado as "borrador" | "validado",
    lineas: (lineas ?? []).filter((l) => l.registro_id === r.id).map((l) => ({ productoId, cantidad: Number(l.cantidad), resultado: (l.resultado as ResultadoDevolucion | null) ?? null })),
  }));
  return cuentaPorProducto(registros).get(productoId)?.pendiente ?? 0;
}

/**
 * Valida el registro: mueve el inventario y actualiza el hito. Entrega: bodega → Clientes. Devolución: lo que vuelve
 * en buen estado entra al stock de la bodega y lo dañado a su ubicación «No operativo»; lo no devuelto no entra y queda
 * anotado. El producto queda «no operativo» solo si no le queda ninguna unidad buena. Si con esto no queda nada pendiente, el trabajo del hito pasa a «terminado».
 */
export async function validarRegistro(ctx: ContextoFin, registroId: string): Promise<{ cerrado: boolean }> {
  const { data: reg, error } = await supabaseAdmin.from("fin_arriendo_registros").select("*").eq("id", registroId).maybeSingle();
  revienta("leer el registro", error);
  if (!reg) throw new Error("[fin] Ese registro no existe.");
  if (reg.estado === "validado") throw new Error("[fin] Ese registro ya está validado.");
  const h = await hitoDe(reg.hito_id as string);
  const panel = await panelDeHito(h.id);
  const r = panel.registros.find((x) => x.id === registroId);
  if (!r) throw new Error("[fin] Ese registro no existe.");
  const lineas: LineaRegistro[] = r.lineas.map((l) => ({ productoId: l.productoId, cantidad: l.cantidad, resultado: l.resultado }));

  // Se «reclama» el registro antes de mover nada: si dos personas validan a la vez, solo una pasa.
  const { data: reclamado } = await supabaseAdmin.from("fin_arriendo_registros")
    .update({ estado: "validado", validado_por: ctx.usuario.correo, validado_en: new Date().toISOString() })
    .eq("id", registroId).eq("estado", "borrador").select("id");
  if (!reclamado?.length) throw new Error("[fin] Ese registro ya lo validó otra persona.");

  try {
    const sinMover = r.tipo === "entrega" && r.sinMovimiento;
    const u = sinMover ? { stock: "", cliente: "" } : await ubicaciones(reg.almacen_id as string);
    let transferenciaId: string | null = null;
    const nota = `Arriendo ${h.codigo} · ${r.tipo === "entrega" ? "entrega" : "devolución"}`;
    if (r.tipo === "entrega") {
      // «Ya salió antes»: solo se registra. El stock del Core no se toca.
      if (!sinMover) {
        transferenciaId = await crearTransferencia({
          tipoOperacionId: await tipoOperacion("entrega"), contraparte: panel.hito.clienteNombre, nota,
          ubicacionOrigenId: u.stock, ubicacionDestinoId: u.cliente, creadoPor: ctx.usuario.correo,
          lineas: lineas.map((l) => ({ productoId: l.productoId, cantidad: l.cantidad })),
        });
        await validarTransferencia(transferenciaId);
      }
      const cambios: Record<string, unknown> = {};
      if (!h.estado_trabajo || h.estado_trabajo === "pendiente") cambios.estado_trabajo = "en_curso";
      if (!h.periodo_desde) cambios.periodo_desde = r.fecha;
      if (Object.keys(cambios).length) await supabaseAdmin.from("fin_hitos").update(cambios).eq("id", h.id);
    } else {
      const efectos = efectosDeDevolucion(lineas);
      const recibir = async (destino: string, items: { productoId: string; cantidad: number }[], etiqueta: string) => {
        const id = await crearTransferencia({
          tipoOperacionId: await tipoOperacion("recepcion"), contraparte: panel.hito.clienteNombre, nota: `${nota}${etiqueta}`,
          ubicacionOrigenId: u.cliente, ubicacionDestinoId: destino, creadoPor: ctx.usuario.correo, lineas: items,
        });
        await validarTransferencia(id);
        return id;
      };
      // Lo dañado va a «No operativo» de la bodega: no suma al stock disponible, pero queda registrado.
      const noOperativa = efectos.aNoOperativo.length ? await ubicacionNoOperativa(reg.almacen_id as string) : null;
      if (efectos.aNoOperativo.length && !noOperativa) throw new Error(`[fin] Falta correr la migración ${MIGRACION_NO_OPERATIVO} en la base.`);
      if (efectos.aStock.length) transferenciaId = await recibir(u.stock, efectos.aStock, "");
      if (efectos.aNoOperativo.length && noOperativa) {
        const id = await recibir(noOperativa, efectos.aNoOperativo, " (dañado)");
        transferenciaId = transferenciaId ?? id;
      }
      // El producto queda «no operativo» solo si ya no tiene ninguna unidad buena: ni en stock ni con ningún cliente
      // (en cualquier arriendo, no solo en este hito). El registro ya figura validado: se reclamó al principio.
      for (const productoId of new Set([...efectos.aNoOperativo, ...efectos.noDevueltos].map((x) => x.productoId))) {
        if (productoSinUnidadesBuenas(await stockBueno(productoId), await pendienteEnTodosLosArriendos(productoId))) await actualizarProducto(productoId, { estado_operativo: "no_operativo" });
      }
    }
    if (transferenciaId) await supabaseAdmin.from("fin_arriendo_registros").update({ transferencia_id: transferenciaId }).eq("id", registroId);

    // ¿Quedó todo resuelto? Entonces el arriendo termina.
    const despues = cuentaPorProducto(paraCuenta(panel.registros.map((x) => (x.id === registroId ? { ...x, estado: "validado" as const } : x))));
    const cerrado = r.tipo === "devolucion" && arriendoCerrado(despues);
    if (cerrado && h.estado_trabajo !== "terminado") {
      await supabaseAdmin.from("fin_hitos").update({ estado_trabajo: "terminado" }).eq("id", h.id);
      await registrarEvento(ctx, "hito_terminado", "hito", h.id);
    }
    // Las extensiones del arriendo terminan con él y quedan para facturar.
    if (cerrado) await terminarExtensiones(ctx, h.id).catch((e) => console.warn("[fin] terminar extensiones:", e instanceof Error ? e.message : e));
    await auditar(ctx, "fin_arriendo_registros", registroId, `validar ${r.tipo}`, h.codigo);
    return { cerrado };
  } catch (e) {
    // Si el inventario no pudo moverse, el registro vuelve a borrador para reintentar.
    await supabaseAdmin.from("fin_arriendo_registros").update({ estado: "borrador", validado_por: null, validado_en: null }).eq("id", registroId);
    throw e;
  }
}

/** Quita un registro que todavía está en borrador, con sus fotos. */
export async function eliminarBorrador(ctx: ContextoFin, registroId: string): Promise<void> {
  const { data: reg } = await supabaseAdmin.from("fin_arriendo_registros").select("id, estado, tipo, hito_id").eq("id", registroId).maybeSingle();
  if (!reg) throw new Error("[fin] Ese registro no existe.");
  if (reg.estado !== "borrador") throw new Error("[fin] Un registro validado no se puede eliminar: movió el inventario.");
  const { data: fotos } = await supabaseAdmin.from("fin_adjuntos").select("id, ruta").in("entidad_tipo", [...TIPOS_FOTO]).eq("entidad_id", registroId);
  if (fotos?.length) {
    await borrarArchivos("finanzas", fotos.map((f) => String(f.ruta)));
    await supabaseAdmin.from("fin_adjuntos").delete().in("id", fotos.map((f) => f.id as string));
  }
  const { error } = await supabaseAdmin.from("fin_arriendo_registros").delete().eq("id", registroId);
  revienta("eliminar el registro", error);
  await auditar(ctx, "fin_arriendo_registros", registroId, `eliminar ${reg.tipo} en borrador`, null);
}

/** Marca (o desmarca) un equipo no devuelto como ya cobrado. */
export async function marcarCobrado(ctx: ContextoFin, lineaId: string, cobrado: boolean): Promise<void> {
  const { data: l } = await supabaseAdmin.from("fin_arriendo_registro_lineas").select("id, resultado, registro_id").eq("id", lineaId).maybeSingle();
  if (!l || l.resultado !== "no_devuelto") throw new Error("[fin] Solo un equipo no devuelto se marca como cobrado.");
  const { error } = await supabaseAdmin.from("fin_arriendo_registro_lineas").update({ cobrado }).eq("id", lineaId);
  revienta("marcar el cobro", error);
  await auditar(ctx, "fin_arriendo_registros", l.registro_id as string, cobrado ? "no devuelto cobrado" : "no devuelto sin cobrar", null);
}

/** Los hitos de arriendo que siguen abiertos (aceptados y sin terminar): la lista de Inventario › Arriendos. */
export async function hitosDeArriendoAbiertos(): Promise<{ id: string; codigo: string; cliente: string | null; cotizacion: string | null; vence: string | null; fechaAviso: string | null; notaAviso: string | null }[]> {
  const { data, error } = await supabaseAdmin.from("fin_hitos").select("id, codigo, cliente_id, cotizacion_id, estado_trabajo, anulado, periodo_hasta, fin_cotizaciones!cotizacion_id!inner(numero, estado)").eq("tipo", "arriendo").eq("fin_cotizaciones.estado", "aceptada").order("codigo", { ascending: false }).limit(200);
  revienta("leer los arriendos abiertos", error);
  // Las extensiones no son otro arriendo: su entrega y devolución están en el hito original, cuyo término corren.
  const ext = await extensionesDeArriendos().catch(() => ({ porHito: new Map(), ids: new Set<string>() }));
  const filas = (data ?? []).filter((h) => !h.anulado && h.estado_trabajo !== "terminado" && !ext.ids.has(h.id as string));
  const clienteIds = [...new Set(filas.map((h) => h.cliente_id as string | null).filter((x): x is string => !!x))];
  const [{ data: cs }, avisos] = await Promise.all([
    clienteIds.length ? supabaseAdmin.from("finanzas_contactos").select("id, razon_social").in("id", clienteIds) : Promise.resolve({ data: [] }),
    devolucionesPorRecibir().catch(() => []),
  ]);
  const nombre = new Map((cs ?? []).map((c) => [c.id as string, c.razon_social as string]));
  const aviso = new Map(avisos.map((a) => [a.hitoId, a]));
  return filas.map((h) => {
    const c = (Array.isArray(h.fin_cotizaciones) ? h.fin_cotizaciones[0] : h.fin_cotizaciones) as { numero: string } | null;
    const a = aviso.get(h.id as string);
    return { id: h.id as string, codigo: h.codigo as string, cliente: h.cliente_id ? nombre.get(h.cliente_id as string) ?? null : null, cotizacion: c?.numero ?? null, vence: terminoEfectivo((h.periodo_hasta as string | null) ?? null, ext.porHito.get(h.id as string)), fechaAviso: a?.fecha ?? null, notaAviso: a?.nota ?? null };
  });
}

/**
 * Quién sube la foto y a qué subcarpeta va. Solo se agregan fotos a un registro en borrador: uno validado ya movió
 * inventario y su evidencia no se toca.
 */
export async function prepararFotoArriendo(entidadTipo: "arriendo_entrega" | "arriendo_devolucion", registroId: string): Promise<{ ok: true; ctx: ContextoFin; tabla: string; carpeta: string } | { ok: false; error: string; status: number }> {
  const ctx = await contextoArriendoApi();
  if (!ctx) return { ok: false, error: "No autorizado", status: 403 };
  if (!/^[0-9a-f-]{36}$/.test(registroId)) return { ok: false, error: "Registro inválido.", status: 400 };
  const { data: reg } = await supabaseAdmin.from("fin_arriendo_registros").select("id, tipo, estado, hito_id").eq("id", registroId).eq("empresa_id", ctx.empresa.id).maybeSingle();
  if (!reg) return { ok: false, error: "Ese registro no existe o es de otra empresa.", status: 404 };
  if (entidadDeFotos(reg.tipo as TipoRegistro) !== entidadTipo) return { ok: false, error: "Ese registro es de otro tipo.", status: 400 };
  if (reg.estado !== "borrador") return { ok: false, error: "El registro ya está validado: no se le agregan fotos.", status: 409 };
  const h = await hitoDe(reg.hito_id as string);
  const { data: cli } = h.cliente_id ? await supabaseAdmin.from("finanzas_contactos").select("razon_social").eq("id", h.cliente_id).maybeSingle() : { data: null };
  return { ok: true, ctx, tabla: "fin_arriendo_registros", carpeta: carpetaArriendoRegistro(ctx.empresa.nombre, (cli?.razon_social as string | undefined) ?? null, h.codigo, reg.tipo as TipoRegistro) };
}

