// Qué documentos se le ofrecen a un movimiento del banco cuando se va a conciliar A MANO: los que podrían ser (por RUT, monto
// exacto, nombre en la glosa…), del más probable al menos probable, con la razón de cada uno. Lógica pura, sin base de datos:
// la usan la acción del servidor que alimenta la ventana «Conciliar con documentos» y scripts/probar-candidatos-conciliacion.mts.
//
// Un abono se concilia con facturas EMITIDAS (cobro); un cargo, con RECIBIDAS (pago). Solo entran documentos con algo pendiente.
// La regla fuerte la pone el motor de calce (conciliacion-auto.ts): si una sola combinación de facturas de ese RUT suma justo el
// monto del banco, esas vienen marcadas de entrada («calza justo»). El resto se ordena por un puntaje simple y explicable.

import { rutComparable } from "./reglas";
import { calzarMovimientos, etiquetaDoc, TOLERANCIA_MINIMA, TOLERANCIA_PORCENTAJE, type DocumentoParaCalce, type MovimientoParaCalce } from "./conciliacion-auto";

type Iso = string;

export type Razon = "calza_justo" | "suma_justo" | "mismo_rut" | "mismo_monto" | "nombre_en_glosa" | "monto_cercano" | "por_conciliar" | "vencida" | "posterior";

/** Cómo se muestra cada razón (corto, para una etiqueta). */
export const ETIQUETA_RAZON: Record<Razon, string> = {
  calza_justo: "Calza justo",
  suma_justo: "Suma justo con otras",
  mismo_rut: "Mismo RUT",
  mismo_monto: "Mismo monto",
  nombre_en_glosa: "Nombre en la glosa",
  monto_cercano: "Monto parecido",
  por_conciliar: "Por conciliar",
  vencida: "Vencida",
  posterior: "Posterior al movimiento",
};

export interface Candidato {
  id: string;
  /** «FAC 224». */
  etiqueta: string;
  tipoDte: number;
  folio: string;
  fechaEmision: Iso;
  fechaVencimiento: Iso | null;
  rut: string;
  /** Razón social, o el RUT si no tiene nombre. */
  nombre: string;
  /** Lo que falta por cobrar o pagar. */
  pendiente: number;
  porConciliar: boolean;
  score: number;
  razones: Razon[];
}

export interface ResultadoCandidatos {
  /** Los que probablemente son (puntaje suficiente), del más probable al menos. */
  sugeridos: Candidato[];
  /** El resto de lo abierto de ese sentido, también ordenado (o, con búsqueda, lo que la búsqueda encontró). */
  otros: Candidato[];
  /** Los ids que vienen marcados de entrada: la única combinación exacta de facturas del mismo RUT, si la hay. */
  preseleccion: string[];
  /** Cuántos documentos abiertos hay de ese sentido (antes de buscar). */
  totalAbiertos: number;
  /** Cuántos de esos son del RUT del movimiento (0 si el movimiento no trae RUT): explica por qué no hay sugeridos. */
  abiertosDelRut: number;
}

/** Puntaje mínimo para considerar «sugerido» a un documento. */
export const PUNTAJE_SUGERIDO = 25;

const normal = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
/** Palabras de la glosa del banco que no dicen quién es la contraparte. */
const PALABRAS_VACIAS = new Set([
  "transf", "transferencia", "transferencias", "pago", "pagos", "proveedor", "proveedores", "abono", "cargo", "traspaso", "deposito", "cheque", "banco", "fondos", "mismo",
  "persona", "empresa", "cuenta", "corriente", "vista", "internet", "web", "electronica", "spa", "ltda", "limitada", "sociedad", "para", "desde", "hacia",
]);

/** Las palabras de la glosa que sirven para reconocer a la contraparte por su nombre (4 letras o más, sin números ni palabras genéricas). */
export function palabrasDeGlosa(glosa: string): string[] {
  return [...new Set(normal(glosa).split(/[^a-z]+/).filter((w) => w.length >= 4 && !PALABRAS_VACIAS.has(w)))];
}

const dias = (a: Iso, b: Iso): number => Math.abs(Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000));

function puntuar(mov: MovimientoParaCalce, d: DocumentoParaCalce, ctx: { objetivo: number; rutMov: string | null; palabras: string[]; exactos: Set<string>; sumanJusto: Set<string>; hoy: Iso }): Candidato {
  const razones: Razon[] = [];
  let score = 0;
  const pendiente = Math.round(d.pendiente);
  const rut = rutComparable(d.rutContraparte);
  const sumar = (razon: Razon, puntos: number) => {
    razones.push(razon);
    score += puntos;
  };
  if (ctx.exactos.has(d.id)) sumar("calza_justo", 100);
  else if (ctx.sumanJusto.has(d.id)) sumar("suma_justo", 40);
  if (ctx.rutMov && rut === ctx.rutMov) sumar("mismo_rut", 50);
  if (pendiente === ctx.objetivo) sumar("mismo_monto", 60);
  else if (Math.abs(pendiente - ctx.objetivo) <= Math.max(TOLERANCIA_MINIMA, Math.round(ctx.objetivo * TOLERANCIA_PORCENTAJE))) sumar("monto_cercano", 15);
  // El nombre solo ayuda cuando el movimiento no trae RUT (o es el mismo): con otro RUT es otra persona o empresa, aunque comparta una palabra.
  const nombre = normal(d.razonSocial ?? "");
  if (nombre && (!ctx.rutMov || rut === ctx.rutMov) && ctx.palabras.some((w) => new RegExp(`(^|[^a-z])${w}`).test(nombre))) sumar("nombre_en_glosa", 25);
  if (d.fechaEmision > mov.fecha) sumar("posterior", -40);
  else score += Math.max(0, 10 - Math.floor(dias(mov.fecha, d.fechaEmision) / 30));
  if (d.porConciliar) razones.push("por_conciliar");
  if (d.fechaVencimiento && d.fechaVencimiento < ctx.hoy) razones.push("vencida");
  return {
    id: d.id, etiqueta: etiquetaDoc(d), tipoDte: d.tipoDte, folio: d.folio, fechaEmision: d.fechaEmision, fechaVencimiento: d.fechaVencimiento ?? null,
    rut: d.rutContraparte, nombre: d.razonSocial ?? d.rutContraparte, pendiente, porConciliar: d.porConciliar, score, razones,
  };
}

const porProbabilidad = (a: Candidato, b: Candidato) => b.score - a.score || b.fechaEmision.localeCompare(a.fechaEmision) || a.id.localeCompare(b.id);

/**
 * Los documentos que podrían corresponder a un movimiento del banco. Un abono (monto positivo) ofrece facturas emitidas; un
 * cargo, recibidas. Con `busqueda` solo se devuelven los que contienen ese texto (folio, nombre, RUT o monto).
 */
export function candidatosParaMovimiento(
  mov: MovimientoParaCalce,
  documentos: DocumentoParaCalce[],
  hoy: Iso,
  opciones: { busqueda?: string; maxSugeridos?: number; maxOtros?: number } = {},
): ResultadoCandidatos {
  const { busqueda = "", maxSugeridos = 30, maxOtros = 60 } = opciones;
  const direccion = mov.monto > 0 ? "emitido" : "recibido";
  const abiertos = documentos.filter((d) => d.direccion === direccion && d.pendiente > 0);
  const objetivo = Math.round(Math.abs(mov.monto));

  // La regla fuerte: una sola combinación exacta de facturas abiertas del mismo RUT.
  const exactos = new Set<string>();
  const sumanJusto = new Set<string>();
  let preseleccion: string[] = [];
  if (objetivo > 0) {
    const calce = calzarMovimientos([mov], abiertos).calces[0];
    if (calce?.nivel === "exacto") {
      preseleccion = calce.documentoIds;
      for (const id of calce.documentoIds) exactos.add(id);
    } else if (calce?.nivel === "ambiguo") {
      for (const id of [calce.documentoIds, ...calce.alternativas].flat()) sumanJusto.add(id);
    }
  }
  const ctx = { objetivo, rutMov: rutComparable(mov.contraparteRut), palabras: palabrasDeGlosa(mov.glosa), exactos, sumanJusto, hoy };
  const todos = abiertos.map((d) => puntuar(mov, d, ctx));
  const abiertosDelRut = ctx.rutMov ? abiertos.filter((d) => rutComparable(d.rutContraparte) === ctx.rutMov).length : 0;

  const q = normal(busqueda.trim()).replace(/\./g, "");
  if (q) {
    const hallados = todos
      .filter((c) => normal(`${c.etiqueta} ${c.folio} ${c.nombre} ${c.rut} ${c.pendiente}`).replace(/\./g, "").includes(q))
      .sort(porProbabilidad)
      .slice(0, maxOtros + maxSugeridos);
    return { sugeridos: [], otros: hallados, preseleccion: preseleccion.filter((id) => hallados.some((h) => h.id === id)), totalAbiertos: abiertos.length, abiertosDelRut };
  }
  const ordenados = [...todos].sort(porProbabilidad);
  const sugeridos = ordenados.filter((c) => c.score >= PUNTAJE_SUGERIDO).slice(0, maxSugeridos);
  const ids = new Set(sugeridos.map((c) => c.id));
  const otros = ordenados.filter((c) => !ids.has(c.id)).slice(0, maxOtros);
  return { sugeridos, otros, preseleccion, totalAbiertos: abiertos.length, abiertosDelRut };
}
