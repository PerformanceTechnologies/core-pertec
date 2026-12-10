/**
 * Supabase (PostgREST) entrega como máximo 1000 filas por respuesta, aunque se pida más con
 * `.limit(5000)`: lo demás se pierde sin error. Una suma o un control de duplicados hecho sobre
 * esa respuesta queda corto y nadie se entera. Esta función lee página por página hasta el final.
 *
 * La consulta que arma `pedir` tiene que tener un orden estable que termine en una columna única
 * (por ejemplo `.order("fecha").order("id")`); si no, entre una página y otra se saltan o se
 * repiten filas.
 *
 *   const filas = await leerTodasLasPaginas<Fila>(
 *     (desde, hasta) => supabaseAdmin.from("tabla").select("a, b").eq("x", y).order("id").range(desde, hasta),
 *     "tabla",
 *   );
 */
export const FILAS_POR_PAGINA = 1000;

type Respuesta<T> = { data: T[] | null; error: { message: string } | null };

export async function leerTodasLasPaginas<T>(
  pedir: (desde: number, hasta: number) => PromiseLike<Respuesta<T>>,
  que: string,
  tope = 200_000,
): Promise<T[]> {
  const salida: T[] = [];
  for (let desde = 0; desde < tope; desde += FILAS_POR_PAGINA) {
    const { data, error } = await pedir(desde, desde + FILAS_POR_PAGINA - 1);
    if (error) throw new Error(`No se pudo leer ${que}: ${error.message}`);
    const filas = data ?? [];
    salida.push(...filas);
    if (filas.length < FILAS_POR_PAGINA) return salida;
  }
  // Mejor fallar que devolver un total cortado en silencio.
  throw new Error(`${que}: hay más de ${tope} filas; hace falta acotar la consulta.`);
}
