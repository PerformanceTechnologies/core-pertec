import "server-only";
import Anthropic from "@anthropic-ai/sdk";

// Leer las fechas de un documento de acreditación (contrato, examen, certificado) con IA, para
// PROPONERLAS: nada se guarda sin que la persona lo confirme. Haiku basta: es buscar dos o tres
// fechas impresas, no razonar.

const MODELO = "claude-haiku-5-5";

/** Lo que se propone. Null en lo que el documento no dice o no se lee con certeza. */
export interface FechasLeidas {
  fechaIngreso: string | null;
  fechaEmision: string | null;
  fechaVencimiento: string | null;
  /** El texto del documento de donde sale la fecha principal, para que la persona lo compare. */
  cita: string | null;
}

const ESQUEMA = {
  type: "object",
  properties: {
    fechaIngreso: { type: "string", description: "Solo en contratos de trabajo: fecha de inicio de la relación laboral / ingreso / inicio de funciones, YYYY-MM-DD. Texto vacío si no es un contrato o no la dice." },
    fechaEmision: { type: "string", description: "Fecha en que se emitió, firmó o realizó el documento (o el examen), YYYY-MM-DD. Texto vacío si no hay." },
    fechaVencimiento: { type: "string", description: "Fecha de vencimiento o «válido hasta» IMPRESA, YYYY-MM-DD. Si solo dice una vigencia («vigencia 12 meses»), texto vacío: no la calcules." },
    cita: { type: "string", description: "El fragmento literal del documento (menos de 160 caracteres) donde aparece la fecha principal: el ingreso en un contrato, si no el vencimiento, si no la emisión. Texto vacío si no hay fechas." },
  },
  required: ["fechaIngreso", "fechaEmision", "fechaVencimiento", "cita"],
  additionalProperties: false,
} as const;

const INSTRUCCIONES = `Lees documentos de acreditación de trabajadores de una empresa chilena (contratos de trabajo, anexos, exámenes médicos, certificados, cursos) y TRANSCRIBES sus fechas.

- Copia las fechas impresas; no calcules ni deduzcas ninguna. Si una fecha no está o no se lee con certeza, deja el campo vacío.
- Las fechas chilenas vienen como día/mes/año (03-11-2026 es el 3 de noviembre de 2026) o en palabras («3 de noviembre de 2026»). Devuélvelas siempre como YYYY-MM-DD.
- En un contrato de trabajo, la fecha de ingreso es la del inicio de la relación laboral o de las funciones («el trabajador ingresó / comenzará a prestar servicios el…»), no la de la firma si son distintas.
- No confundas la fecha de nacimiento del trabajador con ninguna de estas.`;

type MediaImagen = "image/jpeg" | "image/png" | "image/webp" | "image/gif";
const IMAGENES: Record<string, MediaImagen> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

/** ¿Se puede leer este archivo? (PDF o foto). */
export function sePuedeLeer(nombre: string): boolean {
  const ext = nombre.split(".").pop()?.toLowerCase() ?? "";
  return ext === "pdf" || ext in IMAGENES;
}

const fechaValida = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : null);

/** Lee las fechas de un archivo. Lanza con un mensaje claro si no se pudo. */
export async function leerFechas(archivo: Uint8Array, nombre: string, documento: string): Promise<FechasLeidas> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("La lectura con IA no está configurada. Escribe las fechas a mano.");
  if (archivo.byteLength > 20 * 1024 * 1024) throw new Error("El archivo es muy grande para leerlo con IA. Escribe las fechas a mano.");
  const ext = nombre.split(".").pop()?.toLowerCase() ?? "";
  const datos = Buffer.from(archivo).toString("base64");
  const contenido: Anthropic.ContentBlockParam =
    ext === "pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: datos } }
      : IMAGENES[ext]
        ? { type: "image", source: { type: "base64", media_type: IMAGENES[ext], data: datos } }
        : (() => {
            throw new Error("Solo se pueden leer PDF o fotos. Escribe las fechas a mano.");
          })();

  const respuesta = await new Anthropic().messages.create({
    model: MODELO,
    max_tokens: 1024,
    system: [{ type: "text", text: INSTRUCCIONES, cache_control: { type: "ephemeral" } }],
    output_config: { format: { type: "json_schema", schema: ESQUEMA } },
    messages: [{ role: "user", content: [contenido, { type: "text", text: `Documento: «${documento}» (archivo ${nombre}). Transcribe sus fechas.` }] }],
  });

  if (respuesta.stop_reason === "refusal" || respuesta.stop_reason === "max_tokens") throw new Error("La IA no pudo leer las fechas. Escríbelas a mano.");
  const bloque = respuesta.content.find((b) => b.type === "text");
  if (!bloque || bloque.type !== "text") throw new Error("La IA no devolvió fechas. Escríbelas a mano.");
  try {
    const crudo = JSON.parse(bloque.text) as Record<string, string>;
    return {
      fechaIngreso: fechaValida(crudo.fechaIngreso ?? ""),
      fechaEmision: fechaValida(crudo.fechaEmision ?? ""),
      fechaVencimiento: fechaValida(crudo.fechaVencimiento ?? ""),
      cita: (crudo.cita ?? "").trim().slice(0, 200) || null,
    };
  } catch {
    throw new Error("La IA devolvió un formato inesperado. Escribe las fechas a mano.");
  }
}
