import "server-only";
import { supabaseAdmin } from "../../supabase-admin";
import { auditar, historialDe, type ContextoFin } from "../datos";
import { normalizarRut } from "../../contratos/rut";
import { remitenteParaEnviar } from "../../correo-empresa";
import { firmaDe } from "../../firma-correo";
import { correosValidos } from "../../ofertas/emision";
import { bajarDeSharePoint } from "../../archivos/sharepoint-core";
import { clp, fechaCl } from "../reglas";
import { NOMBRE_DTE } from "./modelo";
import { filaDelArchivo } from "./archivo";
import { archivoEmitido, obtenerEmision } from "./servicio";
import { enviarConAdjuntos, type AdjuntoCorreo } from "./correo-dte";
import { historialParaEnviar, registrarCorreo, type HistorialEnvio } from "../../correos-historial";

// -----------------------------------------------------------------------------
//  «Enviar» un documento emitido al cliente: PDF y XML (los que se elijan), otros archivos y copia a quien se quiera.
//  El documento se identifica por su emisión (recién emitido) o por su fila del archivo (la lista de Emitidos).
// -----------------------------------------------------------------------------

export type FuenteDte = { emisionId: string } | { archivoId: string };

/** Lo que el diálogo de envío muestra antes de mandar. */
export interface PreparacionEnvioDte {
  documento: string;
  folio: string;
  receptor: string;
  para: string;
  /** Tu propio correo, para ofrecer «Enviarme una copia». */
  correoPropio: string;
  asunto: string;
  mensaje: string;
  tienePdf: boolean;
  tieneXml: boolean;
  nombrePdf: string;
  nombreXml: string;
  prueba: boolean;
  yaEnviadoA: string | null;
  /** Las copias de los envíos anteriores a este cliente (se proponen en «Con copia a») y esos envíos. */
  historial: HistorialEnvio;
}

interface Resuelto {
  tipoDte: number;
  folio: string;
  receptorRut: string;
  receptorNombre: string | null;
  contraparteId: string | null;
  correoDoc: string | null;
  fecha: string | null;
  total: number | null;
  prueba: boolean;
  registro: { tabla: string; id: string };
  hayArchivo: { pdf: boolean; xml: boolean };
  obtener: (que: "pdf" | "xml") => Promise<AdjuntoCorreo | null>;
}

const MIME = { pdf: "application/pdf", xml: "application/xml" } as const;
const MAX_EXTRAS = 5;
const MAX_TOTAL = 20 * 1024 * 1024;

async function resolver(ctx: ContextoFin, f: FuenteDte): Promise<Resuelto> {
  if ("emisionId" in f) {
    const em = await obtenerEmision(ctx.empresa.id, f.emisionId);
    if (!em || em.estado !== "emitido" || !em.folio) throw new Error("Ese documento todavía no está emitido.");
    return {
      tipoDte: em.tipoDte, folio: em.folio, receptorRut: em.receptorRut, receptorNombre: em.receptorNombre, contraparteId: em.contraparteId,
      correoDoc: em.documento?.receptor?.correo ?? null, fecha: em.fechaEmision, total: em.total, prueba: em.ambiente === "certificacion",
      registro: { tabla: "fin_dte_emisiones", id: em.id }, hayArchivo: { pdf: true, xml: true },
      obtener: async (que) => {
        const a = await archivoEmitido(ctx, em.id, que);
        return { nombre: a.nombre, tipo: MIME[que], contenido: a.contenido };
      },
    };
  }
  const fila = await filaDelArchivo(ctx.empresa.id, f.archivoId);
  if (!fila || fila.clase !== "emitido" || !fila.folio) throw new Error("No se encontró ese documento emitido.");
  return {
    tipoDte: fila.tipoDte ?? 0, folio: fila.folio, receptorRut: fila.rut ?? "", receptorNombre: fila.nombre, contraparteId: null, correoDoc: null,
    fecha: fila.fecha, total: fila.total, prueba: false, registro: { tabla: "fin_dte_archivo", id: fila.id }, hayArchivo: { pdf: Boolean(fila.pdfRef), xml: Boolean(fila.xmlRef) },
    obtener: async (que) => {
      const ref = que === "pdf" ? fila.pdfRef : fila.xmlRef;
      if (!ref) return null;
      const a = await bajarDeSharePoint(ref);
      return { nombre: a.nombre || `DTE${fila.tipoDte}-${fila.folio}.${que}`, tipo: MIME[que], contenido: a.contenido };
    },
  };
}

/**
 * El cliente en Contactos (por su id o, en un documento del archivo, por el RUT) y su correo: el de facturación (DTE);
 * si no tiene, su correo general; si no, el que traía la factura.
 */
async function clienteDe(r: Resuelto): Promise<{ id: string | null; correo: string }> {
  let c: { id: string; correo_dte: string | null; correo: string | null } | null = null;
  if (r.contraparteId) c = (await supabaseAdmin.from("finanzas_contactos").select("id, correo_dte, correo").eq("id", r.contraparteId).maybeSingle()).data;
  else if (r.receptorRut) c = (await supabaseAdmin.from("finanzas_contactos").select("id, correo_dte, correo").eq("rut", normalizarRut(r.receptorRut)).limit(1).maybeSingle()).data;
  return { id: c?.id ?? r.contraparteId, correo: c?.correo_dte || c?.correo || r.correoDoc || "" };
}

const nombreDoc = (r: Resuelto) => NOMBRE_DTE[r.tipoDte as keyof typeof NOMBRE_DTE] ?? `Documento ${r.tipoDte}`;

export async function prepararEnvio(ctx: ContextoFin, f: FuenteDte): Promise<PreparacionEnvioDte> {
  const r = await resolver(ctx, f);
  const [cliente, historial] = await Promise.all([clienteDe(r), historialDe(ctx.empresa.id, r.registro.id)]);
  const para = cliente.correo;
  const previo = historial.find((h) => h.accion === "enviado_correo");
  const doc = nombreDoc(r);
  const detalle = [r.fecha ? `emitida el ${fechaCl(r.fecha)}` : null, r.total !== null ? `por un total de ${clp(r.total)}` : null].filter(Boolean).join(", ");
  return {
    documento: doc, folio: r.folio, receptor: r.receptorNombre ?? r.receptorRut, para, correoPropio: ctx.usuario.correo,
    asunto: `${doc} N° ${r.folio} · ${ctx.empresa.nombre}`,
    mensaje: `Estimados${r.receptorNombre ? ` ${r.receptorNombre}` : ""}:\n\nAdjuntamos ${doc.toLowerCase()} N° ${r.folio}${detalle ? `, ${detalle}` : ""}.\n\nQuedamos atentos a cualquier consulta.`,
    tienePdf: r.hayArchivo.pdf, tieneXml: r.hayArchivo.xml,
    nombrePdf: `DTE${r.tipoDte}-${r.folio}.pdf`, nombreXml: `DTE${r.tipoDte}-${r.folio}.xml`, prueba: r.prueba,
    yaEnviadoA: previo ? previo.detalle?.replace(/^Enviado a /, "") ?? "el cliente" : null,
    historial: await historialParaEnviar(ctx.empresa.id, cliente.id, para),
  };
}

export interface DatosEnvioDte {
  destinatarios: string;
  copias: string;
  asunto: string;
  mensaje: string;
  incluirPdf: boolean;
  incluirXml: boolean;
  extras: AdjuntoCorreo[];
}

export async function enviarDocumento(ctx: ContextoFin, f: FuenteDte, d: DatosEnvioDte): Promise<{ enviadoA: string[]; problemas: string[] }> {
  const destinatarios = correosValidos(d.destinatarios);
  const copias = correosValidos(d.copias);
  if (destinatarios.length === 0) throw new Error("Escribe al menos un correo válido en «Para».");
  const asunto = d.asunto.replace(/\s+/g, " ").trim().slice(0, 200);
  if (!asunto) throw new Error("Falta el asunto.");
  if (!d.mensaje.trim()) throw new Error("Falta el mensaje.");
  if (d.extras.length > MAX_EXTRAS) throw new Error(`Se pueden adjuntar hasta ${MAX_EXTRAS} archivos más.`);

  const r = await resolver(ctx, f);
  const adjuntos: AdjuntoCorreo[] = [];
  for (const que of ["pdf", "xml"] as const) {
    if (que === "pdf" ? !d.incluirPdf : !d.incluirXml) continue;
    const a = await r.obtener(que);
    if (!a) throw new Error(`Este documento no tiene ${que.toUpperCase()} para adjuntar.`);
    adjuntos.push(a);
  }
  adjuntos.push(...d.extras);
  if (adjuntos.length === 0) throw new Error("Adjunta al menos un archivo.");
  if (adjuntos.reduce((s, a) => s + a.contenido.length, 0) > MAX_TOTAL) throw new Error("Los adjuntos pesan más de 20 MB en total.");

  const token = await remitenteParaEnviar(ctx.usuario, ctx.empresa.id);
  if (token.estado !== "ok") throw new Error(token.error);
  await enviarConAdjuntos(token.accessToken, { destinatarios, copias, asunto, cuerpo: d.mensaje.slice(0, 8000), firma: await firmaDe(ctx.usuario), adjuntos });

  // Desde acá el correo YA salió: lo que falle se avisa, pero no se reintenta el envío.
  const problemas: string[] = [];
  try {
    await auditar(ctx, r.registro.tabla, r.registro.id, "enviado_correo", `Enviado a ${destinatarios.join(", ")}`, {
      despues: { asunto, copias, adjuntos: adjuntos.map((a) => a.nombre) },
    });
  } catch {
    problemas.push("El correo salió, pero no quedó anotado en el historial.");
  }
  // El historial del cliente: la próxima vez se proponen estas mismas copias.
  const cliente = await clienteDe(r).catch(() => ({ id: r.contraparteId }));
  await registrarCorreo({
    empresaId: ctx.empresa.id, contactoId: cliente.id, tipo: "factura", registroId: r.registro.id, referencia: `${nombreDoc(r)} N° ${r.folio}`,
    para: destinatarios, copias, asunto, enviadoPor: ctx.usuario.correo,
  });
  return { enviadoA: destinatarios, problemas };
}
