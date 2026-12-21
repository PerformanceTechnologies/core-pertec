import "server-only";
import { odooSearchRead } from "./odoo/cliente";
import { supabaseAdmin } from "./supabase-admin";
import { importarDesdeOdoo } from "./contactos";
import { auditar, revienta, type ContextoFin } from "./fin/datos";

/**
 * Traer las cotizaciones de Odoo (sale.order) a Leads › Cotizaciones como «Históricas (Odoo)».
 *
 * · Todas, en cualquier estado: borrador → Borrador, enviada → Enviada, pedido/bloqueado → Aceptada,
 *   cancelada → Anulada. Solo cotizaciones: los leads de Odoo (crm.lead) no se traen.
 * · Son solo registro (historica = true): no cuentan en indicadores, seguimiento ni avisos, y no se
 *   pueden editar, enviar ni aceptar (no nacen hitos ni proyectos).
 * · El N° es el de Odoo (S00012). Montos en pesos: si la cotización estaba en UF o USD, con el tipo de
 *   cambio que tenía en Odoo, y la moneda original queda en las notas.
 * · Clientes: los que falten se agregan con «Contactos › Importar desde Odoo» (solo agrega).
 * · Idempotente: una cotización con su odoo_id ya en el Core no se vuelve a crear.
 * · `simular`: no graba nada, solo dice qué haría. En Odoo solo se lee.
 */


export interface AvanceCotizaciones {
  n: number;
  total: number;
  cotizacion: string;
  estado: "creada" | "se crearía" | "ya estaba" | "error";
  detalle?: string;
}

export interface ResultadoCotizaciones {
  simulado: boolean;
  encontradas: number;
  creadas: number;
  yaEstaban: number;
  porEstado: Record<string, number>;
  clientesNuevos: number;
  sinCliente: number;
  errores: string[];
}

interface OrdenOdoo {
  id: number;
  name: string;
  state: string;
  date_order: string;
  validity_date: string | false;
  amount_untaxed: number;
  amount_tax: number;
  currency_id: [number, string];
  currency_rate: number;
  partner_id: [number, string];
  client_order_ref: string | false;
  user_id: [number, string] | false;
  payment_term_id: [number, string] | false;
  note: string | false;
  origin: string | false;
}

interface LineaOdoo {
  id: number;
  order_id: [number, string];
  sequence: number;
  name: string;
  product_uom_qty: number;
  price_unit: number;
  price_subtotal: number;
  price_tax: number;
  discount: number;
  display_type: "line_section" | "line_note" | false;
}

const ESTADO: Record<string, "borrador" | "enviada" | "aceptada" | "anulada"> = {
  draft: "borrador",
  sent: "enviada",
  sale: "aceptada",
  done: "aceptada",
  cancel: "anulada",
};

const rutNormal = (r: unknown) => String(r ?? "").replace(/[^0-9kK]/g, "").toUpperCase().replace(/^0+/, "");
const sinHtml = (h: unknown) =>
  typeof h === "string" ? h.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\n{3,}/g, "\n\n").trim() : "";
/** Odoo guarda las fechas en UTC: el día que cuenta es el de Chile. */
const diaChile = (utc: string | false | null | undefined): string | null =>
  utc ? new Date(`${String(utc).replace(" ", "T")}Z`).toLocaleDateString("en-CA", { timeZone: "America/Santiago" }) : null;
const monedaDe = (o: OrdenOdoo): "CLP" | "UF" | "USD" => (o.currency_id[1] === "UF" ? "UF" : o.currency_id[1] === "USD" ? "USD" : "CLP");
const pesos = (o: OrdenOdoo, monto: number) => (monedaDe(o) === "CLP" || !o.currency_rate ? Math.round(monto) : Math.round(monto / o.currency_rate));

export async function migrarCotizacionesDesdeOdoo(opciones: {
  ctx: ContextoFin;
  simular: boolean;
  alAvanzar?: (a: AvanceCotizaciones) => void;
}): Promise<ResultadoCotizaciones> {
  const { ctx, simular } = opciones;
  const r: ResultadoCotizaciones = { simulado: simular, encontradas: 0, creadas: 0, yaEstaban: 0, porEstado: {}, clientesNuevos: 0, sinCliente: 0, errores: [] };

  // ── 0. Que sea la misma empresa que Odoo, y que la migración 0031 esté corrida ──
  const [empresaOdoo] = await odooSearchRead<{ vat: string | false; name: string }>("res.company", [], ["vat", "name"], { limit: 1 });
  if (empresaOdoo?.vat && ctx.empresa.rut && rutNormal(empresaOdoo.vat) !== rutNormal(ctx.empresa.rut)) {
    throw new Error(`La empresa activa (${ctx.empresa.nombre}) no es la de Odoo (${empresaOdoo.name}). Cambia de empresa y vuelve a abrir el enlace.`);
  }
  const prueba = await supabaseAdmin.from("fin_cotizaciones").select("odoo_id, historica").limit(1);
  if (prueba.error) throw new Error("Falta correr la migración supabase/fin/0031_cotizaciones_odoo.sql en la base.");

  // ── 1. Odoo: cotizaciones y sus líneas ──
  const ordenes = await odooSearchRead<OrdenOdoo>(
    "sale.order",
    [],
    ["name", "state", "date_order", "validity_date", "amount_untaxed", "amount_tax", "currency_id", "currency_rate", "partner_id", "client_order_ref", "user_id", "payment_term_id", "note", "origin"],
    { order: "date_order asc, id asc" },
  );
  r.encontradas = ordenes.length;
  if (ordenes.length === 0) return r;
  const lineas = await odooSearchRead<LineaOdoo>(
    "sale.order.line",
    [["order_id", "in", ordenes.map((o) => o.id)]],
    ["order_id", "sequence", "name", "product_uom_qty", "price_unit", "price_subtotal", "price_tax", "discount", "display_type"],
    { order: "order_id asc, sequence asc, id asc" },
  );
  const lineasDe = new Map<number, LineaOdoo[]>();
  for (const l of lineas) lineasDe.set(l.order_id[0], [...(lineasDe.get(l.order_id[0]) ?? []), l]);

  const partnerIds = [...new Set(ordenes.map((o) => o.partner_id[0]))];
  const partners = await odooSearchRead<{ id: number; vat: string | false; commercial_partner_id: [number, string] | false }>(
    "res.partner", [["id", "in", partnerIds], ["active", "in", [true, false]]], ["vat", "commercial_partner_id"],
  );
  const partner = new Map(partners.map((p) => [p.id, p]));

  // ── 2. Core: clientes y cotizaciones ya importadas ──
  const cargarContactos = async () => {
    const { data, error } = await supabaseAdmin.from("finanzas_contactos").select("id, rut, odoo_id, odoo_ids");
    revienta("leer los contactos", error);
    const porOdoo = new Map<number, string>();
    const porRut = new Map<string, string>();
    for (const c of data ?? []) {
      for (const o of [c.odoo_id, ...((c.odoo_ids as number[] | null) ?? [])]) if (o) porOdoo.set(o as number, c.id as string);
      if (c.rut) porRut.set(rutNormal(c.rut), c.id as string);
    }
    return (partnerId: number): string | null => {
      const p = partner.get(partnerId);
      return porOdoo.get(partnerId) ?? (p?.commercial_partner_id ? porOdoo.get(p.commercial_partner_id[0]) : undefined) ?? (p?.vat ? porRut.get(rutNormal(p.vat)) : undefined) ?? null;
    };
  };
  let clienteDe = await cargarContactos();
  const faltan = partnerIds.filter((id) => !clienteDe(id));
  if (faltan.length) {
    if (simular) r.clientesNuevos = faltan.length;
    else {
      const imp = await importarDesdeOdoo(ctx.usuario.correo);
      r.clientesNuevos = imp.nuevos;
      clienteDe = await cargarContactos();
    }
  }

  const { data: existentes, error: ee } = await supabaseAdmin.from("fin_cotizaciones").select("id, numero, odoo_id, cliente_id, notas").eq("empresa_id", ctx.empresa.id);
  revienta("leer las cotizaciones", ee);
  const yaImportada = new Map((existentes ?? []).filter((c) => c.odoo_id).map((c) => [c.odoo_id as number, c]));
  // Números ya usados en la empresa: Odoo tiene cotizaciones sin número («Nueva») y alguno repetido.
  const usados = new Set((existentes ?? []).map((c) => String(c.numero)));
  const numeroPara = (o: OrdenOdoo) => {
    const base = /^(nueva|new|\/)?$/i.test(o.name.trim()) ? `Odoo #${o.id}` : o.name.trim();
    const numero = usados.has(base) ? `${base} (#${o.id})` : base;
    usados.add(numero);
    return numero;
  };
  const lineaCliente = (o: OrdenOdoo) => `Cliente en Odoo: ${o.partner_id[1]}.`;

  // ── 3. Las cotizaciones ──
  let n = 0;
  for (const o of ordenes) {
    n++;
    const avisar = (estado: AvanceCotizaciones["estado"], detalle?: string) => opciones.alAvanzar?.({ n, total: ordenes.length, cotizacion: o.name, estado, detalle });
    const estado = ESTADO[o.state] ?? "borrador";
    const ya = yaImportada.get(o.id);
    if (ya) {
      r.yaEstaban++;
      // Sin cliente en el Core: que al menos quede el nombre que tenía en Odoo.
      const notasYa = String(ya.notas ?? "");
      if (!simular && !ya.cliente_id && !notasYa.includes("Cliente en Odoo:")) {
        await supabaseAdmin.from("fin_cotizaciones").update({ notas: `${lineaCliente(o)}\n${notasYa}`.trim().slice(0, 4000) }).eq("id", ya.id);
      }
      avisar("ya estaba", String(ya.numero));
      continue;
    }
    r.porEstado[estado] = (r.porEstado[estado] ?? 0) + 1;
    const clienteId = clienteDe(o.partner_id[0]);
    if (!clienteId) r.sinCliente++;
    const moneda = monedaDe(o);
    const neto = pesos(o, o.amount_untaxed);
    const iva = pesos(o, o.amount_tax);
    const etiqueta = `${o.partner_id[1]} · ${estado} · $${(neto + iva).toLocaleString("es-CL")}${moneda === "CLP" ? "" : ` (${moneda})`}`;

    if (simular) {
      avisar("se crearía", `${etiqueta}${clienteId ? "" : " · cliente nuevo"}`);
      continue;
    }

    try {
      const fecha = diaChile(o.date_order) ?? ctx.hoy;
      const vence = o.validity_date ? String(o.validity_date).slice(0, 10) : null;
      const validez = vence ? Math.max(0, Math.round((Date.parse(`${vence}T12:00:00Z`) - Date.parse(`${fecha}T12:00:00Z`)) / 86_400_000)) : 30;
      const propias = (lineasDe.get(o.id) ?? []).filter((l) => !l.display_type);
      const primera = propias[0]?.name?.split("\n")[0]?.trim();
      const titulo = (String(o.client_order_ref || "").trim() || primera || o.name).slice(0, 200);
      const textoLineas = (lineasDe.get(o.id) ?? []).map((l) => l.name).join(" ");
      const tipo = /arriend/i.test(`${titulo} ${textoLineas}`) ? "arriendo" : "servicio";
      const quien = o.user_id ? o.user_id[1] : "Odoo";
      const plazo = o.payment_term_id ? Number(o.payment_term_id[1].match(/(\d+)\s*d/i)?.[1] ?? NaN) : NaN;
      const secciones = (lineasDe.get(o.id) ?? []).filter((l) => l.display_type).map((l) => l.name.trim()).filter(Boolean);
      const notas = [
        clienteId ? null : lineaCliente(o),
        `Importada de Odoo (${o.name}, id ${o.id}). Vendedor: ${quien}.`,
        o.client_order_ref ? `Ref. del cliente: ${o.client_order_ref}.` : null,
        o.origin ? `Origen: ${o.origin}.` : null,
        moneda !== "CLP" ? `Moneda original ${moneda}: neto ${o.amount_untaxed} (${moneda} a $${Math.round(1 / (o.currency_rate || 1)).toLocaleString("es-CL")}).` : null,
        secciones.length ? `Secciones y notas: ${secciones.join(" · ")}.` : null,
        sinHtml(o.note) || null,
      ].filter(Boolean).join("\n");

      const { data: creada, error } = await supabaseAdmin
        .from("fin_cotizaciones")
        .insert({
          empresa_id: ctx.empresa.id, numero: numeroPara(o), version: 1, odoo_id: o.id, historica: true,
          cliente_id: clienteId, titulo, fecha, validez_dias: validez, tipo, estado,
          condicion_pago_dias: Number.isFinite(plazo) ? plazo : null, forma_pago: o.payment_term_id ? o.payment_term_id[1] : null,
          fecha_aceptacion: estado === "aceptada" ? fecha : null,
          motivo: estado === "anulada" ? "Cancelada en Odoo" : null,
          neto, iva, total: neto + iva, exento: o.amount_tax === 0 ? neto : 0,
          notas: notas.slice(0, 4000), creado_por: quien,
        })
        .select("id")
        .single();
      revienta(`crear la cotización ${o.name}`, error);
      const id = creada!.id as string;

      const filas = propias.map((l, i) => ({
        cotizacion_id: id, orden: i, descripcion: l.name.trim().slice(0, 500) || "—", cantidad: l.product_uom_qty,
        precio_unitario: pesos(o, l.price_unit), descuento_pct: Math.min(1, (l.discount || 0) / 100), exento: l.price_tax === 0, neto_linea: pesos(o, l.price_subtotal),
      }));
      if (filas.length) {
        const { error: el } = await supabaseAdmin.from("fin_cotizacion_lineas").insert(filas);
        revienta(`crear las líneas de ${o.name}`, el);
      }
      await auditar(ctx, "fin_cotizaciones", id, "importar de Odoo", `${o.name} (histórica)`);
      r.creadas++;
      avisar("creada", etiqueta);
    } catch (e) {
      const msg = e instanceof Error ? e.message.replace(/^\[fin\]\s*/, "") : String(e);
      r.errores.push(`${o.name}: ${msg}`);
      avisar("error", msg);
    }
  }
  return r;
}
