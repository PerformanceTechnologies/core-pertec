import "server-only";
import { Client } from "@microsoft/microsoft-graph-client";
import { cuerpoHtml, firmaHtml } from "../../ofertas/correo-html";
import { adjuntoDeFirma, type FirmaCorreo } from "../../firma-correo";

// -----------------------------------------------------------------------------
//  Correo con varios adjuntos (PDF y XML del documento, más lo que se agregue), desde la cuenta de quien envía.
//  Mismo criterio que el envío de ofertas (lib/ofertas/correo.ts): sale de SU Outlook, queda en SUS enviados y el
//  cliente le responde a esa persona. Hasta 3 MB en total va dentro del mismo mensaje; más, por borrador y subida.
// -----------------------------------------------------------------------------

/** A partir de acá los adjuntos no caben en el JSON de sendMail. */
const TOPE_DIRECTO = 3 * 1024 * 1024;

export interface AdjuntoCorreo {
  nombre: string;
  tipo: string;
  contenido: Buffer;
}

export interface CorreoConAdjuntos {
  destinatarios: string[];
  copias?: string[];
  asunto: string;
  /** Texto plano; se convierte a HTML respetando los saltos de línea. */
  cuerpo: string;
  firma?: FirmaCorreo | null;
  adjuntos: AdjuntoCorreo[];
}

export async function enviarConAdjuntos(accessToken: string, c: CorreoConAdjuntos): Promise<void> {
  if (c.destinatarios.length === 0) throw new Error("No hay destinatarios.");
  const cliente = Client.init({ authProvider: (done) => done(null, accessToken) });
  const mensaje = {
    subject: c.asunto,
    body: { contentType: "HTML", content: cuerpoHtml(c.cuerpo) + firmaHtml(c.firma) },
    toRecipients: c.destinatarios.map((address) => ({ emailAddress: { address } })),
    ccRecipients: (c.copias ?? []).map((address) => ({ emailAddress: { address } })),
  };
  const peso = c.adjuntos.reduce((s, a) => s + a.contenido.length, 0);

  if (peso <= TOPE_DIRECTO) {
    await cliente.api("/me/sendMail").post({
      message: {
        ...mensaje,
        attachments: [
          ...(c.firma?.imagen ? [adjuntoDeFirma(c.firma.imagen)] : []),
          ...c.adjuntos.map((a) => ({ "@odata.type": "#microsoft.graph.fileAttachment", name: a.nombre, contentType: a.tipo, contentBytes: a.contenido.toString("base64") })),
        ],
      },
      saveToSentItems: true,
    });
    return;
  }

  // Más de 3 MB: borrador, subida de cada archivo y recién ahí enviar. Pide Mail.ReadWrite; una cuenta que solo puede
  // enviar (la de otra empresa conectada) recibe 403 y se dice por qué.
  let borrador: { id: string };
  try {
    borrador = await cliente.api("/me/messages").post({ ...mensaje, ...(c.firma?.imagen ? { attachments: [adjuntoDeFirma(c.firma.imagen)] } : {}) });
  } catch (e) {
    if ((e as { statusCode?: number })?.statusCode === 403) {
      const mb = (peso / 1024 / 1024).toFixed(1).replace(".", ",");
      throw new Error(`Los adjuntos pesan ${mb} MB y esta cuenta solo puede enviar hasta 3 MB. Quita algún archivo y vuelve a enviar.`);
    }
    throw e;
  }
  try {
    for (const a of c.adjuntos) {
      const sesion = await cliente.api(`/me/messages/${borrador.id}/attachments/createUploadSession`).post({ AttachmentItem: { attachmentType: "file", name: a.nombre, size: a.contenido.length, contentType: a.tipo } });
      const r = await fetch(sesion.uploadUrl as string, {
        method: "PUT",
        headers: { "Content-Length": String(a.contenido.length), "Content-Range": `bytes 0-${a.contenido.length - 1}/${a.contenido.length}` },
        body: new Uint8Array(a.contenido),
      });
      if (!r.ok) throw new Error(`No se pudo adjuntar ${a.nombre} (HTTP ${r.status}).`);
    }
  } catch (e) {
    await cliente.api(`/me/messages/${borrador.id}`).delete().catch(() => {});
    throw e;
  }
  await cliente.api(`/me/messages/${borrador.id}/send`).post({});
}
