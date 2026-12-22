// Lectura del AEC (Archivo Electrónico de Cesión) del SII: solo los datos para dejar la cesión registrada en el Core.
// Sin "server-only": es texto → datos (se prueba con tsx). No verifica firmas: solo lee lo que el archivo declara.

export interface CesionAec {
  seq: number;
  tipoDte: number;
  rutEmisor: string;
  rutReceptor: string;
  folio: string;
  fechaEmision: string | null;
  montoTotal: number;
  cedente: { rut: string; razonSocial: string; direccion: string | null; correo: string | null; autorizado: { rut: string; nombre: string } | null };
  cesionario: { rut: string; razonSocial: string; direccion: string | null; correo: string | null };
  montoCesion: number;
  ultimoVencimiento: string | null;
  correoDeudor: string | null;
  fechaCesion: string | null;
}

export interface DatosAec {
  caratula: { rutCedente: string; rutCesionario: string; contacto: string | null; correoContacto: string | null; firmaEnvio: string | null };
  cesiones: CesionAec[];
}

const decodificar = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
/** El contenido de la primera etiqueta `tag` (con o sin atributos). */
const bloque = (xml: string, tag: string): string | null => new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(xml)?.[1] ?? null;
const valor = (xml: string | null, tag: string): string | null => {
  if (!xml) return null;
  const v = bloque(xml, tag);
  return v === null ? null : decodificar(v.trim()) || null;
};
const numero = (t: string | null) => Math.round(Number(t ?? 0)) || 0;

/** Lee un AEC (texto ya decodificado). Lanza un error claro si no es un AEC o le falta lo esencial. */
export function leerAec(xml: string): DatosAec {
  if (!/<AEC[\s>]/.test(xml)) throw new Error("Ese archivo no es un AEC (Archivo Electrónico de Cesión).");
  const car = bloque(xml, "Caratula");
  const rutCedente = valor(car, "RutCedente");
  const rutCesionario = valor(car, "RutCesionario");
  if (!rutCedente || !rutCesionario) throw new Error("El AEC no trae la carátula completa (RUT del cedente y del cesionario).");
  const cesiones: CesionAec[] = [];
  const rx = /<Cesion(?:\s[^>]*)?>([\s\S]*?)<\/Cesion>/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(xml))) {
    const doc = bloque(m[1], "DocumentoCesion");
    if (!doc) continue;
    const id = bloque(doc, "IdDTE");
    const ced = bloque(doc, "Cedente");
    const aut = bloque(ced ?? "", "RUTAutorizado");
    const cedSin = (ced ?? "").replace(/<RUTAutorizado(?:\s[^>]*)?>[\s\S]*?<\/RUTAutorizado>/, "");
    const ces = bloque(doc, "Cesionario");
    const folio = valor(id, "Folio");
    if (!folio || !ces || !ced) throw new Error("El AEC no trae los datos de la factura, el cedente o el cesionario.");
    cesiones.push({
      seq: numero(valor(doc, "SeqCesion")) || cesiones.length + 1,
      tipoDte: numero(valor(id, "TipoDTE")),
      rutEmisor: valor(id, "RUTEmisor") ?? "",
      rutReceptor: valor(id, "RUTReceptor") ?? "",
      folio,
      fechaEmision: valor(id, "FchEmis"),
      montoTotal: numero(valor(id, "MntTotal")),
      cedente: {
        rut: valor(cedSin, "RUT") ?? "",
        razonSocial: valor(cedSin, "RazonSocial") ?? "",
        direccion: valor(cedSin, "Direccion"),
        correo: valor(cedSin, "eMail"),
        autorizado: aut ? { rut: valor(aut, "RUT") ?? "", nombre: valor(aut, "Nombre") ?? "" } : null,
      },
      cesionario: { rut: valor(ces, "RUT") ?? "", razonSocial: valor(ces, "RazonSocial") ?? "", direccion: valor(ces, "Direccion"), correo: valor(ces, "eMail") },
      montoCesion: numero(valor(doc, "MontoCesion")),
      ultimoVencimiento: valor(doc, "UltimoVencimiento"),
      correoDeudor: valor(doc, "eMailDeudor"),
      fechaCesion: valor(doc, "TmstCesion"),
    });
  }
  if (!cesiones.length) throw new Error("El AEC no trae ninguna cesión.");
  return {
    caratula: { rutCedente, rutCesionario, contacto: valor(car, "NmbContacto"), correoContacto: valor(car, "MailContacto"), firmaEnvio: valor(car, "TmstFirmaEnvio") },
    cesiones,
  };
}
