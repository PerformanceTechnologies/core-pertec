import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { UsuarioConAcceso } from "@/lib/tipos";

// Lo que comparten las herramientas del buscador (ver herramientas.ts).

/** Cuántas filas puede devolver una herramienta. Tope duro, no sugerencia. */
export const TOPE_FILAS = 50;

export interface ResultadoHerramienta {
  /** Lo que se le devuelve al modelo. Texto plano, corto y sin HTML. */
  texto: string;
  /** Cuántas filas se miraron, para el pie de la respuesta. */
  filas: number;
}

export interface Herramienta {
  definicion: Anthropic.Tool;
  /** El slug de la app que hay que tener para usarla. */
  app: string;
  ejecutar: (args: Record<string, unknown>, usuario: UsuarioConAcceso) => Promise<ResultadoHerramienta>;
}

export function money(n: number): string {
  return `$${Math.round(n).toLocaleString("es-CL")}`;
}

/** AAAA-MM-DD → DD-MM-AAAA. */
export function fecha(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10).split("-").reverse().join("-") : "—";
}

/**
 * Limpia el texto de búsqueda antes de meterlo en un filtro .or()/.ilike() de Supabase. Esos
 * filtros se arman como texto (`col.ilike.%valor%`), y una coma, un paréntesis o un asterisco en el
 * valor podría cerrar el patrón e inyectar otra condición. Como el valor lo propone el modelo (que
 * puede venir influido por datos de la base), se quitan esos caracteres y se acota el largo.
 */
export function limpiarTexto(valor: string): string {
  return valor.replace(/[,()*\\%]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

/** Un período "2026" o "2026-09" a su rango de fechas. Null si no se entiende. */
export function rangoDePeriodo(periodo?: unknown): { desde: string; hasta: string } | null {
  if (typeof periodo !== "string") return null;
  if (/^\d{4}$/.test(periodo)) return { desde: `${periodo}-01-01`, hasta: `${periodo}-12-31` };
  if (/^\d{4}-\d{2}$/.test(periodo)) {
    const [a, m] = periodo.split("-").map(Number);
    const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
    return { desde: `${periodo}-01`, hasta: `${periodo}-${String(ultimo).padStart(2, "0")}` };
  }
  return null;
}

/** Si una fecha ISO cae en el rango (sin rango: siempre). */
export function enRango(iso: string | null | undefined, rango: { desde: string; hasta: string } | null): boolean {
  if (!rango) return true;
  if (!iso) return false;
  const d = iso.slice(0, 10);
  return d >= rango.desde && d <= rango.hasta;
}

const normalizar = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Búsqueda de texto en memoria, sin tildes ni mayúsculas: cada palabra buscada tiene que aparecer en
 * alguno de los campos. Sin texto, todo calza.
 */
export function calza(buscado: unknown, ...campos: (string | null | undefined)[]): boolean {
  if (typeof buscado !== "string" || !buscado.trim()) return true;
  const pajar = normalizar(campos.filter(Boolean).join(" "));
  return normalizar(buscado).split(/\s+/).filter(Boolean).every((p) => pajar.includes(p));
}

/** Arma la respuesta de una lista: cuántas hay, el total si aplica y hasta TOPE_FILAS filas. */
export function listar<T>(
  filas: T[],
  formato: (f: T) => string,
  opciones: { vacio: string; nombre: string; total?: (f: T) => number; extra?: string },
): ResultadoHerramienta {
  if (filas.length === 0) return { texto: opciones.vacio, filas: 0 };
  const mostradas = filas.slice(0, TOPE_FILAS);
  const total = opciones.total ? `, total ${money(filas.reduce((a, f) => a + opciones.total!(f), 0))}` : "";
  const corte = filas.length > TOPE_FILAS ? ` (se muestran las primeras ${TOPE_FILAS}; el total sí cuenta todas)` : "";
  const extra = opciones.extra ? `\n${opciones.extra}` : "";
  return {
    texto: `${filas.length} ${opciones.nombre}${total}${corte}:${extra}\n${mostradas.map(formato).join("\n")}`,
    filas: filas.length,
  };
}
