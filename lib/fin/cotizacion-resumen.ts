import "server-only";
import { supabaseAdmin } from "@/lib/supabase-admin";

/**
 * Qué se arrienda o vende en cada cotización, en una frase corta hecha con sus líneas:
 * «1× Vulcanizadora 54" · 2× Set de barras +1». Sirve para reconocer cada hito en Ventas y cobranza
 * (y para buscarlo por el equipo). Solo lectura.
 */
export async function queSeVendeEnCotizaciones(ids: (string | null)[]): Promise<Record<string, string>> {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  const porCot = new Map<string, { cantidad: number; descripcion: string }[]>();
  for (let i = 0; i < unicos.length; i += 300) {
    const { data, error } = await supabaseAdmin
      .from("fin_cotizacion_lineas")
      .select("cotizacion_id, orden, descripcion, cantidad")
      .in("cotizacion_id", unicos.slice(i, i + 300))
      .order("orden");
    if (error) throw new Error(`[fin] No se pudieron leer las líneas de las cotizaciones: ${error.message}`);
    for (const l of data ?? []) {
      const lista = porCot.get(l.cotizacion_id as string) ?? [];
      lista.push({ cantidad: Number(l.cantidad ?? 0), descripcion: String(l.descripcion ?? "").replace(/\s+/g, " ").trim() });
      porCot.set(l.cotizacion_id as string, lista);
    }
  }
  const MAX = 3;
  const salida: Record<string, string> = {};
  for (const [id, lineas] of porCot) {
    const utiles = lineas.filter((l) => l.descripcion);
    if (!utiles.length) continue;
    const cant = (n: number) => (Number.isInteger(n) ? String(n) : n.toLocaleString("es-CL"));
    const texto = utiles.slice(0, MAX).map((l) => `${cant(l.cantidad)}× ${l.descripcion.length > 60 ? `${l.descripcion.slice(0, 57)}…` : l.descripcion}`).join(" · ");
    salida[id] = utiles.length > MAX ? `${texto} · +${utiles.length - MAX}` : texto;
  }
  return salida;
}
