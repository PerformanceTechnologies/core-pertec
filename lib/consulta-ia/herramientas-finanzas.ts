import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { cargarVistaDe, contextoFinDeUsuario, SLUG_APP_FIN, type VistaFin } from "@/lib/fin/datos";
import { ETAPAS_HITO, PASOS_COMPRA } from "@/lib/fin/reglas";
import { TIPOS_DTE } from "@/lib/fin/modelo";
import type { UsuarioConAcceso } from "@/lib/tipos";
import { calza, enRango, fecha, limpiarTexto, listar, money, rangoDePeriodo, type Herramienta, type ResultadoHerramienta } from "./comun";

// Gestión financiera: ventas (cotizaciones e hitos), compras, documentos tributarios del Core y el
// resumen de caja. Usan la misma vista calculada que las pantallas (lib/fin/datos.ts → cargarVistaDe),
// así que la etapa de un hito o el paso de una compra dicen exactamente lo mismo que el sistema, y solo
// de la empresa activa de la persona.

/**
 * La vista se calcula una vez por pregunta aunque el modelo llame a varias herramientas: se guarda por
 * usuario (el objeto es el mismo durante toda la consulta) y se descarta con él.
 */
const vistas = new WeakMap<UsuarioConAcceso, Promise<VistaFin | null>>();
function vistaDe(usuario: UsuarioConAcceso): Promise<VistaFin | null> {
  let v = vistas.get(usuario);
  if (!v) {
    v = contextoFinDeUsuario(usuario).then((ctx) => (ctx ? cargarVistaDe(ctx) : null));
    vistas.set(usuario, v);
  }
  return v;
}

const SIN_EMPRESA: ResultadoHerramienta = {
  texto: "La empresa en que está parada esta persona no tiene Gestión financiera.",
  filas: 0,
};

const resumenFinanzas: Herramienta = {
  app: SLUG_APP_FIN,
  definicion: {
    name: "resumen_finanzas",
    description:
      "Las cifras de hoy de la empresa: caja en bancos, deuda de tarjeta, por cobrar (y vencido), trabajo terminado " +
      "sin facturar, listo para facturar, por pagar (vencido y próximos 30 días), compras esperando visado, " +
      "movimientos del banco por aclarar y montos por etapa de venta.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
    strict: true,
  } as Anthropic.Tool,
  async ejecutar(_args, usuario) {
    const v = await vistaDe(usuario);
    if (!v) return SIN_EMPRESA;
    const d = v.dashboard;
    const lineas = [
      `Empresa: ${v.empresa.nombre} (al ${fecha(v.hoy)})`,
      `Caja en bancos: ${money(d.cajaBancos)} · deuda tarjeta: ${money(d.deudaTarjeta)}`,
      `Por cobrar: ${money(d.porCobrar)} (vencido ${money(d.porCobrarVencido)}, cedido a factoring ${money(d.porCobrarCedido)})`,
      `Terminado sin facturar: ${money(d.terminadoSinFacturar)} · listo para facturar: ${money(d.listoParaFacturar)}`,
      `Por pagar: ${money(d.porPagar)} (vencido ${money(d.porPagarVencido)}, próximos 30 días ${money(d.porPagar30)})`,
      `Facturas de proveedor sin OC: ${d.facturasSinOc} · compras esperando visado: ${d.comprasEsperandoVisado}`,
      `Movimientos del banco por aclarar: ${d.movimientosPorAclarar} (${money(d.montoPorAclarar)})`,
      `Por etapa de venta: ${d.porEtapa.map((e) => `${e.etapa} ${e.n} (${money(e.monto)})`).join("; ")}`,
    ];
    return { texto: lineas.join("\n"), filas: 1 };
  },
};

const buscarHitos: Herramienta = {
  app: SLUG_APP_FIN,
  definicion: {
    name: "buscar_hitos",
    description:
      "Busca hitos de venta (cada parte cobrable de una venta, servicio o arriendo): cliente, proyecto, etapa " +
      "(por iniciar, en ejecución, esperando OC/EDP/HES, lista para facturar, por cobrar, vencida, cobrada), monto, " +
      "factura, saldo y vencimiento. Sirve para 'qué hay listo para facturar', 'qué nos debe SALFA', 'facturas " +
      "vencidas por cobrar', 'arriendos del proyecto X'. El período filtra por fecha de aceptación.",
    input_schema: {
      type: "object",
      properties: {
        texto: { type: "string", description: "Parte del cliente, proyecto, código, descripción o N° de cotización. Opcional." },
        etapa: { type: "string", enum: ["todas", "pendientes_de_cobro", ...ETAPAS_HITO] },
        tipo: { type: "string", enum: ["todos", "servicio", "arriendo", "venta"] },
        periodo: { type: "string", description: "'AAAA' o 'AAAA-MM'. Opcional." },
      },
      required: ["etapa", "tipo"],
      additionalProperties: false,
    },
    strict: true,
  } as Anthropic.Tool,
  async ejecutar(args, usuario) {
    const v = await vistaDe(usuario);
    if (!v) return SIN_EMPRESA;
    const etapa = String(args.etapa);
    const tipo = String(args.tipo);
    const rango = rangoDePeriodo(args.periodo);
    const filas = v.hitos.filter(
      (h) =>
        !h.anulado &&
        (tipo === "todos" || h.tipo === tipo) &&
        (etapa === "todas" || (etapa === "pendientes_de_cobro" ? h.etapa === "Por cobrar" || h.etapa === "Vencida" : h.etapa === etapa)) &&
        enRango(h.fechaAceptacion, rango) &&
        calza(args.texto, h.clienteNombre, h.proyectoNombre, h.codigo, h.descripcion, h.cotizacionNumero, h.periodo),
    );
    const conSaldo = filas.some((h) => h.factura);
    return listar(
      filas,
      (h) =>
        [
          h.codigo,
          h.clienteNombre ?? "sin cliente",
          h.descripcion,
          h.tipo,
          h.etapa,
          `neto ${money(h.neto)} (con IVA ${money(h.totalConIva)})`,
          h.cotizacionNumero ? `cot. ${h.cotizacionNumero}` : null,
          h.periodoDesde || h.periodoHasta ? `período ${fecha(h.periodoDesde)} a ${fecha(h.periodoHasta)}` : null,
          h.factura ? `factura ${h.factura.folio} del ${fecha(h.factura.fechaEmision)}, saldo ${money(h.saldo ?? 0)}, vence ${fecha(h.vence)}` : null,
          h.diasVencida ? `${h.diasVencida} días vencida` : null,
        ]
          .filter(Boolean)
          .join(" · "),
      {
        vacio: "Ningún hito cumple esos criterios.",
        nombre: "hito(s)",
        total: (h) => (conSaldo && h.factura ? h.saldo ?? 0 : h.totalConIva),
        extra: conSaldo ? "(el total suma el saldo de los facturados y el monto con IVA de los no facturados)" : "(el total es con IVA)",
      },
    );
  },
};

const buscarCompras: Herramienta = {
  app: SLUG_APP_FIN,
  definicion: {
    name: "buscar_compras",
    description:
      "Busca compras (solicitudes y órdenes de compra a proveedores): proveedor, proyecto, solicitante, en qué paso " +
      "va (falta aprobación, falta visado, emitir/enviar OC, esperar recepción, esperar factura, programar pago, " +
      "pagada…), monto, OC, factura y vencimiento. Sirve para 'compras pendientes de aprobar', 'qué le debemos a " +
      "Sodimac', 'compras del proyecto X'. El período filtra por fecha de creación.",
    input_schema: {
      type: "object",
      properties: {
        texto: { type: "string", description: "Parte del proveedor, proyecto, código, descripción, solicitante u OC. Opcional." },
        paso: { type: "string", enum: ["todos", "pendientes", ...PASOS_COMPRA], description: "pendientes = todas menos Pagada, Anulada e Histórica (Odoo)." },
        periodo: { type: "string", description: "'AAAA' o 'AAAA-MM'. Opcional." },
      },
      required: ["paso"],
      additionalProperties: false,
    },
    strict: true,
  } as Anthropic.Tool,
  async ejecutar(args, usuario) {
    const v = await vistaDe(usuario);
    if (!v) return SIN_EMPRESA;
    const paso = String(args.paso);
    const rango = rangoDePeriodo(args.periodo);
    const filas = v.compras.filter(
      (c) =>
        (paso === "todos" || (paso === "pendientes" ? c.paso !== "Pagada" && c.paso !== "Anulada" && c.paso !== "Histórica (Odoo)" : c.paso === paso)) &&
        enRango(c.creadoEn, rango) &&
        calza(args.texto, c.proveedorNombre, c.proyectoNombre, c.codigo, c.descripcion, c.solicitante, c.solicitanteNombre, c.ocNumero),
    );
    return listar(
      filas,
      (c) =>
        [
          c.codigo,
          c.proveedorNombre ?? "sin proveedor",
          c.descripcion,
          c.proyectoNombre,
          c.paso,
          c.netoCotizado !== null ? `neto ${money(c.netoCotizado)}` : null,
          c.ocNumero ? `OC ${c.ocNumero}` : null,
          c.facturaFolio ? `factura ${c.facturaFolio} por ${money(c.facturaTotal ?? 0)}, vence ${fecha(c.facturaVence)}` : null,
          c.solicitanteNombre ?? c.solicitante ? `pidió ${c.solicitanteNombre ?? c.solicitante}` : null,
        ]
          .filter(Boolean)
          .join(" · "),
      { vacio: "Ninguna compra cumple esos criterios.", nombre: "compra(s)", total: (c) => c.netoCotizado ?? 0, extra: "(el total es el neto cotizado)" },
    );
  },
};

const buscarDocumentos: Herramienta = {
  app: SLUG_APP_FIN,
  definicion: {
    name: "buscar_documentos",
    description:
      "Busca documentos tributarios registrados en el Core (facturas, notas de crédito, guías…) emitidos a clientes o " +
      "recibidos de proveedores, con su saldo por cobrar o por pagar. Sirve para 'cuánto facturamos en octubre', " +
      "'facturas de proveedores por pagar', 'facturas a Codelco con saldo'. El período filtra por fecha de emisión.",
    input_schema: {
      type: "object",
      properties: {
        texto: { type: "string", description: "Parte de la razón social, RUT o folio. Opcional." },
        direccion: { type: "string", enum: ["emitido", "recibido", "ambos"], description: "emitido = ventas; recibido = compras." },
        solo_con_saldo: { type: "boolean", description: "true = solo los que aún tienen saldo por cobrar o pagar." },
        periodo: { type: "string", description: "'AAAA' o 'AAAA-MM'. Opcional." },
      },
      required: ["direccion", "solo_con_saldo"],
      additionalProperties: false,
    },
    strict: true,
  } as Anthropic.Tool,
  async ejecutar(args, usuario) {
    const v = await vistaDe(usuario);
    if (!v) return SIN_EMPRESA;
    const direccion = String(args.direccion);
    const rango = rangoDePeriodo(args.periodo);
    const filas = v.documentos
      .filter(
        (d) =>
          d.estado === "vigente" &&
          (direccion === "ambos" || d.direccion === direccion) &&
          (!args.solo_con_saldo || d.saldo > 0) &&
          enRango(d.fechaEmision, rango) &&
          calza(args.texto, d.razonSocial, d.rutContraparte, d.folio),
      )
      .sort((a, b) => b.fechaEmision.localeCompare(a.fechaEmision));
    // Las notas de crédito restan.
    const signo = (d: (typeof filas)[number]) => (d.tipoDte === 61 ? -1 : 1);
    return listar(
      filas,
      (d) =>
        [
          `${TIPOS_DTE[d.tipoDte] ?? `DTE ${d.tipoDte}`} ${d.folio}`,
          d.direccion,
          fecha(d.fechaEmision),
          d.razonSocial ?? d.rutContraparte,
          `total ${money(d.total)}`,
          d.saldo > 0 ? `saldo ${money(d.saldo)}${d.fechaVencimiento ? `, vence ${fecha(d.fechaVencimiento)}` : ""}` : "sin saldo",
        ].join(" · "),
      {
        vacio: "Ningún documento cumple esos criterios.",
        nombre: "documento(s)",
        total: (d) => signo(d) * (args.solo_con_saldo ? d.saldo : d.total),
        extra: args.solo_con_saldo ? "(el total es el saldo pendiente)" : "(el total es con IVA; las notas de crédito restan)",
      },
    );
  },
};

const buscarCotizaciones: Herramienta = {
  app: SLUG_APP_FIN,
  definicion: {
    name: "buscar_cotizaciones",
    description:
      "Busca cotizaciones a clientes (de servicio, arriendo o venta): número, cliente, título, estado (borrador, " +
      "enviada, aceptada, rechazada, vencida, anulada), fecha y montos. Sirve para 'cotizaciones enviadas sin " +
      "respuesta', 'qué le cotizamos a SALFA', 'cotizaciones de arriendo aceptadas este mes'. El período filtra por " +
      "fecha de la cotización.",
    input_schema: {
      type: "object",
      properties: {
        texto: { type: "string", description: "Parte del cliente, título o número. Opcional." },
        tipo: { type: "string", enum: ["todos", "servicio", "arriendo", "venta"] },
        estado: { type: "string", enum: ["todos", "borrador", "enviada", "aceptada", "rechazada", "vencida", "anulada"] },
        periodo: { type: "string", description: "'AAAA' o 'AAAA-MM'. Opcional." },
      },
      required: ["tipo", "estado"],
      additionalProperties: false,
    },
    strict: true,
  } as Anthropic.Tool,
  async ejecutar(args, usuario) {
    const ctx = await contextoFinDeUsuario(usuario);
    if (!ctx) return SIN_EMPRESA;
    let q = supabaseAdmin
      .from("fin_cotizaciones")
      .select("numero, version, titulo, tipo, estado, fecha, fecha_envio, fecha_aceptacion, neto, total, cliente_id")
      .eq("empresa_id", ctx.empresa.id)
      .neq("estado", "reemplazada") // las versiones viejas: solo cuenta la vigente
      .order("fecha", { ascending: false })
      .limit(1000);
    if (String(args.tipo) !== "todos") q = q.eq("tipo", String(args.tipo));
    if (String(args.estado) !== "todos") q = q.eq("estado", String(args.estado));
    const rango = rangoDePeriodo(args.periodo);
    if (rango) q = q.gte("fecha", rango.desde).lte("fecha", rango.hasta);
    const { data, error } = await q;
    if (error) return { texto: `No se pudo consultar: ${error.message}`, filas: 0 };

    const ids = [...new Set((data ?? []).map((c) => c.cliente_id).filter((x): x is string => !!x))];
    const nombres = new Map<string, string>();
    for (let i = 0; i < ids.length; i += 300) {
      const { data: cs } = await supabaseAdmin.from("finanzas_contactos").select("id, razon_social").in("id", ids.slice(i, i + 300));
      for (const c of cs ?? []) nombres.set(c.id as string, c.razon_social as string);
    }
    const texto = typeof args.texto === "string" ? limpiarTexto(args.texto) : "";
    const filas = (data ?? []).filter((c) => calza(texto, c.numero, c.titulo, c.cliente_id ? nombres.get(c.cliente_id) : null));
    return listar(
      filas,
      (c) =>
        [
          `${c.numero}${c.version > 1 ? ` v${c.version}` : ""}`,
          c.cliente_id ? nombres.get(c.cliente_id) ?? "—" : "sin cliente",
          c.titulo,
          c.tipo,
          c.estado,
          `fecha ${fecha(c.fecha)}`,
          c.fecha_aceptacion ? `aceptada ${fecha(c.fecha_aceptacion)}` : c.fecha_envio ? `enviada ${fecha(c.fecha_envio)}` : null,
          `neto ${money(Number(c.neto))}`,
        ]
          .filter(Boolean)
          .join(" · "),
      { vacio: "Ninguna cotización cumple esos criterios.", nombre: "cotización(es)", total: (c) => Number(c.neto), extra: "(el total es neto, sin IVA)" },
    );
  },
};

export const HERRAMIENTAS_FINANZAS = [resumenFinanzas, buscarHitos, buscarCompras, buscarDocumentos, buscarCotizaciones];
