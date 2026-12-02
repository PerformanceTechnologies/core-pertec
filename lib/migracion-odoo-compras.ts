import "server-only";
import { odooSearchRead } from "./odoo/cliente";
import { supabaseAdmin } from "./supabase-admin";
import { importarDesdeOdoo } from "./contactos";
import { carpetaOcProveedor } from "./archivos/carpetas";
import { guardarArchivo } from "./archivos/almacen";
import { auditar, revienta, siguienteNumero, type ContextoFin } from "./fin/datos";
import { ocParaDocumento } from "./fin/oc-datos";
import { ocAPdfEnPagina } from "./fin/oc-pdf";
import { lanzarNavegador } from "./playwright-navegador";
import { nombreArchivoOc } from "./fin/oc-documento";

/**
 * Traer las órdenes de compra de Odoo (purchase.order) a Compras del Core, con sus líneas, su proveedor, la
 * factura ligada (si ya está en el Core), los archivos que tenían en Odoo y el PDF de la OC.
 *
 * · Confirmadas y anuladas. Los borradores no se traen.
 * · El N° de OC es el de Odoo (P00055…). El código interno sigue siendo el del Core (C-xxxx).
 * · Las de antes de `corte` quedan «Histórica (Odoo)»: se ven, pero no cuentan en pendientes ni flujo.
 *   Las de `corte` en adelante quedan activas, ya aprobadas, visadas y aceptadas por el proveedor.
 * · Moneda: la de Odoo (CLP, UF o USD) con su tipo de cambio de la fecha de la OC; el neto en pesos aparte.
 * · Idempotente: una orden con su odoo_id ya en el Core no se vuelve a crear. Si alguien ya la había cargado
 *   a mano con el mismo N° de OC y proveedor, tampoco (se informa). Los archivos que ya están no se repiten.
 * · `simular`: no graba nada, solo dice qué haría.
 * · En Odoo solo se lee. No se mandan avisos: las compras se insertan directo, no pasan por las acciones.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface AvanceCompras {
  n: number;
  total: number;
  oc: string;
  estado: "creada" | "se crearía" | "ya estaba" | "cargada a mano" | "error" | "archivos";
  detalle?: string;
}

export interface ResultadoCompras {
  simulado: boolean;
  encontradas: number;
  creadas: number;
  yaEstaban: number;
  cargadasAMano: number;
  historicas: number;
  activas: number;
  anuladas: number;
  facturasLigadas: number;
  facturasNoEncontradas: string[];
  proveedoresNuevos: number;
  archivos: { deOdoo: number; pdfArmados: number; yaEstaban: number };
  errores: string[];
  /** Compras que quedaron sin revisar sus archivos porque se acabó el tiempo: se vuelve a abrir el enlace. */
  pendientes: number;
}

interface OrdenOdoo {
  id: number;
  name: string;
  partner_ref: string | false;
  origin: string | false;
  state: string;
  date_order: string;
  date_approve: string | false;
  amount_untaxed: number;
  amount_tax: number;
  currency_id: [number, string];
  currency_rate: number;
  partner_id: [number, string];
  invoice_ids: number[];
  receipt_status: "pending" | "partial" | "full" | false;
  user_id: [number, string] | false;
  payment_term_id: [number, string] | false;
  note: string | false;
  project_id: [number, string] | false;
}

interface LineaOdoo {
  id: number;
  order_id: [number, string];
  sequence: number;
  name: string;
  product_qty: number;
  qty_received: number;
  price_unit: number;
  price_subtotal: number;
  price_tax: number;
  display_type: "line_section" | "line_note" | false;
  discount: number;
}

const rutNormal = (r: unknown) => String(r ?? "").replace(/[^0-9kK]/g, "").toUpperCase().replace(/^0+/, "");
const folioNormal = (f: unknown) => String(f ?? "").replace(/\D/g, "").replace(/^0+/, "");
const sinHtml = (h: unknown) =>
  typeof h === "string" ? h.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\n{3,}/g, "\n\n").trim() : "";
/** Odoo guarda las fechas en UTC: el día que cuenta es el de Chile. */
const diaChile = (utc: string | false | null | undefined): string | null =>
  utc ? new Date(`${utc.replace(" ", "T")}Z`).toLocaleDateString("en-CA", { timeZone: "America/Santiago" }) : null;
const monedaDe = (o: OrdenOdoo): "CLP" | "UF" | "USD" => (o.currency_id[1] === "UF" ? "UF" : o.currency_id[1] === "USD" ? "USD" : "CLP");
const pesos = (o: OrdenOdoo, monto: number) => (monedaDe(o) === "CLP" || !o.currency_rate ? Math.round(monto) : Math.round(monto / o.currency_rate));

const MIME_ACEPTADOS = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/msword", "text/xml", "application/xml"]);

export async function migrarComprasDesdeOdoo(opciones: {
  ctx: ContextoFin;
  corte: string;
  simular: boolean;
  alAvanzar?: (a: AvanceCompras) => void;
  /** Hora (ms) en que hay que dejar de bajar archivos e imprimir PDFs, para no pasar el límite de la función. */
  hasta?: number;
}): Promise<ResultadoCompras> {
  const { ctx, corte, simular } = opciones;
  const r: ResultadoCompras = {
    simulado: simular, encontradas: 0, creadas: 0, yaEstaban: 0, cargadasAMano: 0, historicas: 0, activas: 0, anuladas: 0,
    facturasLigadas: 0, facturasNoEncontradas: [], proveedoresNuevos: 0, archivos: { deOdoo: 0, pdfArmados: 0, yaEstaban: 0 }, errores: [], pendientes: 0,
  };

  // ── 0. Que sea la misma empresa que Odoo, y que la migración 0026 esté corrida ──
  const [empresaOdoo] = await odooSearchRead<{ vat: string | false; name: string }>("res.company", [], ["vat", "name"], { limit: 1 });
  if (empresaOdoo?.vat && ctx.empresa.rut && rutNormal(empresaOdoo.vat) !== rutNormal(ctx.empresa.rut)) {
    throw new Error(`La empresa activa (${ctx.empresa.nombre}) no es la de Odoo (${empresaOdoo.name}). Cambia de empresa y vuelve a abrir el enlace.`);
  }
  const prueba = await supabaseAdmin.from("fin_compras").select("odoo_id, historica").limit(1);
  if (prueba.error) throw new Error("Falta correr la migración supabase/fin/0026_compras_odoo.sql en la base.");

  // ── 1. Odoo: órdenes, líneas, proveedores y facturas ──
  const ordenes = await odooSearchRead<OrdenOdoo>(
    "purchase.order",
    [["state", "in", ["purchase", "done", "cancel"]]],
    ["name", "partner_ref", "origin", "state", "date_order", "date_approve", "amount_untaxed", "amount_tax", "currency_id", "currency_rate", "partner_id", "invoice_ids", "receipt_status", "user_id", "payment_term_id", "note", "project_id"],
    { order: "date_order asc, id asc" },
  );
  r.encontradas = ordenes.length;
  if (ordenes.length === 0) return r;
  const ids = ordenes.map((o) => o.id);
  const lineas = await odooSearchRead<LineaOdoo>(
    "purchase.order.line",
    [["order_id", "in", ids]],
    ["order_id", "sequence", "name", "product_qty", "qty_received", "price_unit", "price_subtotal", "price_tax", "display_type", "discount"],
    { order: "order_id asc, sequence asc, id asc" },
  );
  const lineasDe = new Map<number, LineaOdoo[]>();
  for (const l of lineas) lineasDe.set(l.order_id[0], [...(lineasDe.get(l.order_id[0]) ?? []), l]);

  const partnerIds = [...new Set(ordenes.map((o) => o.partner_id[0]))];
  const partners = await odooSearchRead<{ id: number; vat: string | false; commercial_partner_id: [number, string] | false }>("res.partner", [["id", "in", partnerIds], ["active", "in", [true, false]]], ["vat", "commercial_partner_id"]);
  const partner = new Map(partners.map((p) => [p.id, p]));

  const facturaIds = [...new Set(ordenes.flatMap((o) => o.invoice_ids))];
  const facturasOdoo = facturaIds.length
    ? await odooSearchRead<{ id: number; l10n_latam_document_number: string | false; l10n_latam_document_type_id_code: string | false; partner_id_vat: string | false; state: string; amount_total: number }>(
        "account.move", [["id", "in", facturaIds]], ["l10n_latam_document_number", "l10n_latam_document_type_id_code", "partner_id_vat", "state", "amount_total"],
      )
    : [];
  const facturaOdoo = new Map(facturasOdoo.map((f) => [f.id, f]));

  // ── 2. Core: contactos, compras ya existentes y facturas recibidas ──
  const cargarContactos = async () => {
    const { data, error } = await supabaseAdmin.from("finanzas_contactos").select("id, rut, razon_social, odoo_id, odoo_ids");
    revienta("leer los contactos", error);
    const porOdoo = new Map<number, { id: string; nombre: string }>();
    const porRut = new Map<string, { id: string; nombre: string }>();
    for (const c of data ?? []) {
      const v = { id: c.id as string, nombre: c.razon_social as string };
      for (const o of [c.odoo_id, ...((c.odoo_ids as number[] | null) ?? [])]) if (o) porOdoo.set(o as number, v);
      if (c.rut) porRut.set(rutNormal(c.rut), v);
    }
    return (partnerId: number) => {
      const p = partner.get(partnerId);
      return porOdoo.get(partnerId) ?? (p?.commercial_partner_id ? porOdoo.get(p.commercial_partner_id[0]) : undefined) ?? (p?.vat ? porRut.get(rutNormal(p.vat)) : undefined) ?? null;
    };
  };
  let contactoDe = await cargarContactos();
  const faltanProveedores = partnerIds.filter((id) => !contactoDe(id));
  if (faltanProveedores.length) {
    if (simular) r.proveedoresNuevos = faltanProveedores.length;
    else {
      // Los mismos contactos que trae «Contactos › Importar desde Odoo»: solo agrega los que faltan.
      const imp = await importarDesdeOdoo(ctx.usuario.correo);
      r.proveedoresNuevos = imp.nuevos;
      contactoDe = await cargarContactos();
    }
  }

  const { data: existentes, error: ee } = await supabaseAdmin.from("fin_compras").select("id, codigo, odoo_id, oc_numero, proveedor_id").eq("empresa_id", ctx.empresa.id);
  revienta("leer las compras", ee);
  const porOdooId = new Map((existentes ?? []).filter((c) => c.odoo_id).map((c) => [c.odoo_id as number, c]));
  const aMano = new Map((existentes ?? []).filter((c) => !c.odoo_id && c.oc_numero).map((c) => [`${String(c.oc_numero).trim().toUpperCase()}|${c.proveedor_id}`, c]));

  const folios = [...new Set(facturasOdoo.map((f) => folioNormal(f.l10n_latam_document_number)).filter(Boolean))];
  const docsCore: { id: string; folio: string; tipo_dte: number; rut_contraparte: string; total: number; estado: string }[] = [];
  for (let i = 0; i < folios.length; i += 200) {
    const variantes = folios.slice(i, i + 200).flatMap((f) => [f, f.padStart(6, "0")]);
    const { data, error } = await supabaseAdmin.from("fin_documentos").select("id, folio, tipo_dte, rut_contraparte, total, estado").eq("empresa_id", ctx.empresa.id).eq("direccion", "recibido").in("folio", variantes);
    revienta("leer las facturas recibidas", error);
    docsCore.push(...((data ?? []) as any[]));
  }
  // Hay facturas que en Odoo quedaron sin folio y en $0 (registro incompleto): esas se buscan por RUT y total
  // exacto, con el total de la factura en Odoo o, si viene en 0, el total de la orden de compra.
  const totalOrdenDeFactura = new Map<number, number>();
  for (const o of ordenes) for (const id of o.invoice_ids) totalOrdenDeFactura.set(id, pesos(o, o.amount_untaxed + o.amount_tax));
  const totalDe = (f: { id: number; amount_total: number }) => Math.round(f.amount_total > 0 ? f.amount_total : totalOrdenDeFactura.get(f.id) ?? 0);
  const totalesSinFolio = [...new Set(facturasOdoo.filter((f) => !folioNormal(f.l10n_latam_document_number)).map(totalDe).filter((t) => t > 0))];
  for (let i = 0; i < totalesSinFolio.length; i += 200) {
    const { data, error } = await supabaseAdmin.from("fin_documentos").select("id, folio, tipo_dte, rut_contraparte, total, estado").eq("empresa_id", ctx.empresa.id).eq("direccion", "recibido").in("total", totalesSinFolio.slice(i, i + 200));
    revienta("leer las facturas recibidas", error);
    docsCore.push(...((data ?? []) as any[]));
  }
  const docDe = (f: { id: number; l10n_latam_document_number: string | false; l10n_latam_document_type_id_code: string | false; partner_id_vat: string | false; amount_total: number }) => {
    const mismoRut = (d: (typeof docsCore)[number]) => rutNormal(d.rut_contraparte) === rutNormal(f.partner_id_vat) && d.estado === "vigente";
    if (folioNormal(f.l10n_latam_document_number)) {
      return docsCore.find((d) => mismoRut(d) && folioNormal(d.folio) === folioNormal(f.l10n_latam_document_number) && (!f.l10n_latam_document_type_id_code || String(d.tipo_dte) === String(f.l10n_latam_document_type_id_code))) ?? null;
    }
    // Sin folio: solo si hay UNA factura de ese proveedor con ese total exacto (si hay dos, no se adivina).
    const candidatas = docsCore.filter((d) => mismoRut(d) && Number(d.total) === totalDe(f) && d.tipo_dte !== 61 && d.tipo_dte !== 52);
    const unicas = [...new Map(candidatas.map((d) => [d.id, d])).values()];
    return unicas.length === 1 ? unicas[0] : null;
  };

  // ── 3. Las compras ──
  const compraDeOrden = new Map<number, string>();
  let n = 0;
  for (const o of ordenes) {
    n++;
    const avisar = (estado: AvanceCompras["estado"], detalle?: string) => opciones.alAvanzar?.({ n, total: ordenes.length, oc: o.name, estado, detalle });
    const fecha = diaChile(o.date_order) ?? ctx.hoy;
    const historica = fecha < corte;
    const anulada = o.state === "cancel";
    const proveedor = contactoDe(o.partner_id[0]);
    const etiqueta = `${o.partner_id[1]} · ${monedaDe(o) === "CLP" ? "" : `${monedaDe(o)} ${o.amount_untaxed} = `}$${pesos(o, o.amount_untaxed).toLocaleString("es-CL")} neto · ${anulada ? "anulada" : historica ? "histórica" : "activa"}`;

    const ya = porOdooId.get(o.id);
    if (ya) {
      r.yaEstaban++;
      compraDeOrden.set(o.id, ya.id as string);
      avisar("ya estaba", `${ya.codigo}`);
      continue;
    }
    const manual = proveedor ? aMano.get(`${o.name.trim().toUpperCase()}|${proveedor.id}`) : undefined;
    if (manual) {
      r.cargadasAMano++;
      avisar("cargada a mano", `ya existe como ${manual.codigo} con el mismo N° de OC y proveedor: no se duplica`);
      continue;
    }
    if (anulada) r.anuladas++;
    else if (historica) r.historicas++;
    else r.activas++;

    const facturas = o.invoice_ids.map((id) => facturaOdoo.get(id)).filter((f): f is NonNullable<typeof f> => Boolean(f && f.state !== "cancel"));
    const docs = facturas.map((f) => ({ f, d: docDe(f) }));
    for (const x of docs) if (!x.d) r.facturasNoEncontradas.push(`${o.name}: factura ${x.f.l10n_latam_document_number || `#${x.f.id}`} de ${x.f.partner_id_vat || "?"} no está en el Core`);
    const ligables = docs.filter((x) => x.d).map((x) => x.d!);

    if (simular) {
      avisar("se crearía", `${etiqueta}${proveedor ? "" : " · proveedor nuevo"}${ligables.length ? ` · factura ${ligables.map((d) => d.folio).join(", ")}` : ""}`);
      r.facturasLigadas += ligables.length;
      continue;
    }

    try {
      const moneda = monedaDe(o);
      const quien = o.user_id ? o.user_id[1] : "Odoo";
      const aprobada = diaChile(o.date_approve) ?? fecha;
      const propias = (lineasDe.get(o.id) ?? []).filter((l) => !l.display_type);
      const primera = propias[0]?.name?.split("\n")[0]?.trim();
      const descripcion = (String(o.partner_ref || "").trim() || primera || o.name).slice(0, 200);
      const comentario = [
        `Importada de Odoo (${o.name}, id ${o.id}).`,
        o.partner_ref ? `Ref. proveedor: ${o.partner_ref}.` : null,
        o.origin ? `Origen: ${o.origin}.` : null,
        o.project_id ? `Proyecto en Odoo: ${o.project_id[1]}.` : null,
        moneda !== "CLP" ? `Moneda original ${moneda}: neto ${o.amount_untaxed} (${moneda} a $${Math.round(1 / (o.currency_rate || 1)).toLocaleString("es-CL")}).` : null,
      ].filter(Boolean).join(" ");

      const fila = {
        empresa_id: ctx.empresa.id, codigo: await siguienteNumero(ctx.empresa.id, "compra", "C", 4), odoo_id: o.id, historica,
        proveedor_id: proveedor?.id ?? null, descripcion, neto_cotizado: pesos(o, o.amount_untaxed),
        solicitante: quien, solicitante_tipo: "otro", solicitante_nombre: quien,
        aprobado_por: `${quien} (Odoo)`, fecha_aprobacion: aprobada, visado_por: `${quien} (Odoo)`, fecha_visado: aprobada,
        oc_numero: o.name, oc_fecha: aprobada, oc_enviada_fecha: aprobada,
        recepcion: o.receipt_status === "full" ? "si" : o.receipt_status === "partial" ? "parcial" : "no",
        formato_oc: true, moneda, tipo_cambio: moneda === "CLP" ? 1 : Math.round((1 / (o.currency_rate || 1)) * 10_000) / 10_000, neto_moneda: o.amount_untaxed,
        forma_pago: o.payment_term_id ? o.payment_term_id[1] : null, observaciones_oc: sinHtml(o.note) || null,
        enviada_aprobacion_en: `${aprobada}T12:00:00-03:00`, enviada_aprobacion_por: quien,
        oc_respuesta: anulada ? null : "aceptada", oc_respuesta_fecha: anulada ? null : aprobada, oc_respuesta_por: anulada ? null : "Odoo",
        estado_override: anulada ? "anulada" : null, motivo: anulada ? "Anulada en Odoo" : null, anulada_por: anulada ? "Odoo" : null,
        comentario, creado_por: quien,
      };
      const { data: creada, error } = await supabaseAdmin.from("fin_compras").insert(fila).select("id, codigo").single();
      revienta(`crear la compra ${o.name}`, error);
      const compraId = creada!.id as string;
      compraDeOrden.set(o.id, compraId);

      // Líneas: cada nota o sección de Odoo queda como nota de la línea anterior (o de la primera).
      const filasLinea: any[] = [];
      for (const l of lineasDe.get(o.id) ?? []) {
        if (l.display_type) {
          const destino = filasLinea[filasLinea.length - 1];
          if (destino) destino.nota = [destino.nota, l.name.trim()].filter(Boolean).join("\n").slice(0, 2000);
          continue;
        }
        filasLinea.push({
          compra_id: compraId, orden: filasLinea.length, descripcion: l.name.trim().slice(0, 500) || "—", cantidad: l.product_qty, precio_unitario: l.price_unit,
          neto_linea: Math.round(l.price_subtotal * 100) / 100, cantidad_recibida: l.qty_received, descuento_pct: l.discount || 0, exento: l.price_tax === 0 && o.amount_tax === 0, nota: null,
        });
      }
      if (filasLinea.length) {
        const { error: el } = await supabaseAdmin.from("fin_compra_lineas").insert(filasLinea);
        revienta(`crear las líneas de ${o.name}`, el);
      }
      if (ligables.length) {
        const { error: ef } = await supabaseAdmin.from("fin_documento_compras").upsert(ligables.map((d) => ({ documento_id: d.id, compra_id: compraId, monto: d.total })), { onConflict: "documento_id,compra_id", ignoreDuplicates: true });
        revienta(`ligar la factura de ${o.name}`, ef);
        r.facturasLigadas += ligables.length;
      }
      await auditar(ctx, "fin_compras", compraId, "importar de Odoo", `${o.name}${historica ? " (histórica)" : ""}`);
      r.creadas++;
      avisar("creada", `${creada!.codigo} · ${etiqueta}${ligables.length ? ` · factura ${ligables.map((d) => d.folio).join(", ")}` : ""}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message.replace(/^\[fin\]\s*/, "") : String(e);
      r.errores.push(`${o.name}: ${msg}`);
      avisar("error", msg);
    }
  }
  if (simular) return r;

  // ── 4. Archivos: los de Odoo y el PDF de la OC, en la carpeta del proveedor ──
  const ordenesConCompra = ordenes.filter((o) => compraDeOrden.has(o.id));
  // En el servidor Chromium corre en un solo proceso: cerrar la página lo cierra entero, y cada navegador deja ~50 MB
  // de perfil en /tmp que no se borran solos. Por eso: UNA página para todas las OC, y al cerrar se borran los
  // perfiles que dejó esta importación. Cada ejecución imprime a lo más POR_EJECUCION; el resto, al recargar.
  const POR_EJECUCION = 40;
  const inicio = Date.now() - 1000;
  let impresas = 0;
  let navegador: Awaited<ReturnType<typeof lanzarNavegador>> | null = null;
  let pagina: Awaited<ReturnType<Awaited<ReturnType<typeof lanzarNavegador>>["newPage"]>> | null = null;
  const cerrarNavegador = async () => {
    await navegador?.close().catch(() => {});
    navegador = null;
    pagina = null;
    if (!process.env.VERCEL) return;
    try {
      const { readdir, stat, rm } = await import("node:fs/promises");
      for (const nombre of await readdir("/tmp")) {
        if (!nombre.startsWith("playwright_chromiumdev_profile-")) continue;
        const info = await stat(`/tmp/${nombre}`).catch(() => null);
        if (info && info.birthtimeMs >= inicio) await rm(`/tmp/${nombre}`, { recursive: true, force: true }).catch(() => {});
      }
    } catch {
      // Si no se puede limpiar, la próxima ejecución empieza en otra instancia o la limpia lanzarNavegador.
    }
  };
  const espacioTmp = async () => {
    try {
      const { statfs } = await import("node:fs/promises");
      const s = await statfs("/tmp");
      return ` (libre en /tmp: ${Math.round((s.bavail * s.bsize) / 1_048_576)} MB)`;
    } catch {
      return "";
    }
  };
  const imprimir = async (d: Parameters<typeof ocAPdfEnPagina>[1]) => {
    try {
      navegador ??= await lanzarNavegador();
      pagina ??= await navegador.newPage();
      const pdf = await ocAPdfEnPagina(pagina, d);
      impresas++;
      return pdf;
    } catch (e) {
      await cerrarNavegador();
      throw new Error(`${e instanceof Error ? e.message.split("\n")[0] : String(e)}${await espacioTmp()}`);
    }
  };
  try {
  for (let i = 0; i < ordenesConCompra.length; i++) {
    if ((opciones.hasta && Date.now() > opciones.hasta) || impresas >= POR_EJECUCION) {
      r.pendientes = ordenesConCompra.length - i;
      break;
    }
    const o = ordenesConCompra[i];
    const compraId = compraDeOrden.get(o.id)!;
    try {
      const { data: ya } = await supabaseAdmin.from("fin_adjuntos").select("nombre").eq("entidad_tipo", "compra").eq("entidad_id", compraId);
      const nombresYa = new Set((ya ?? []).map((a) => String(a.nombre)));
      const proveedor = contactoDe(o.partner_id[0]);
      const carpeta = carpetaOcProveedor(ctx.empresa.nombre, proveedor?.nombre ?? o.partner_id[1]);
      const registrar = async (nombre: string, contenido: Buffer, mime: string, tipo: string) => {
        const ruta = await guardarArchivo({ carpeta, nombre, contenido, tipo: mime });
        const { error } = await supabaseAdmin.from("fin_adjuntos").insert({ empresa_id: ctx.empresa.id, entidad_tipo: "compra", entidad_id: compraId, tipo, ruta, nombre: nombre.slice(0, 200), mime, tamano: contenido.length, subido_por: ctx.usuario.correo });
        revienta(`registrar ${nombre}`, error);
      };

      const adjuntos = await odooSearchRead<{ id: number; name: string; mimetype: string; datas: string | false }>("ir.attachment", [["res_model", "=", "purchase.order"], ["res_id", "=", o.id]], ["name", "mimetype", "datas"]);
      let nuevos = 0;
      for (const a of adjuntos) {
        if (!a.datas || !MIME_ACEPTADOS.has(a.mimetype)) continue;
        const nombre = `${o.name} - ${a.name}`.replace(/[\\/:*?"<>|]/g, "-").slice(0, 180);
        if (nombresYa.has(nombre)) { r.archivos.yaEstaban++; continue; }
        await registrar(nombre, Buffer.from(a.datas, "base64"), a.mimetype, "odoo");
        r.archivos.deOdoo++;
        nuevos++;
      }
      // El PDF de la OC con el formato del Core (mismo que reciben los proveedores hoy).
      const datos = await ocParaDocumento(ctx, compraId);
      const nombrePdf = nombreArchivoOc(datos.documento);
      if (nombresYa.has(nombrePdf)) r.archivos.yaEstaban++;
      else {
        await registrar(nombrePdf, await imprimir(datos.documento), "application/pdf", "oc");
        r.archivos.pdfArmados++;
        nuevos++;
      }
      opciones.alAvanzar?.({ n: i + 1, total: ordenesConCompra.length, oc: o.name, estado: "archivos", detalle: nuevos ? `${nuevos} archivo(s) guardado(s)` : "ya estaban" });
    } catch (e) {
      const msg = e instanceof Error ? e.message.replace(/^\[fin\]\s*/, "") : String(e);
      r.errores.push(`${o.name} (archivos): ${msg}`);
      opciones.alAvanzar?.({ n: i + 1, total: ordenesConCompra.length, oc: o.name, estado: "error", detalle: `archivos: ${msg}` });
    }
  }
  } finally {
    await cerrarNavegador();
  }
  return r;
}
