// La ventana «Revisar y aceptar» de los movimientos con clasificación sugerida (reglas, RUT, un movimiento anterior igual o la IA).
// Lógica pura, sin base de datos: arma lo que se muestra en la ventana (qué movimientos se pueden aceptar en bloque, con qué
// categoría y de dónde sale cada una), lo agrupa por categoría para revisar de un vistazo y dice cuáles vienen marcados de entrada.
// Lo usan la página de Tesorería, RevisarSugerencias.tsx y scripts/probar-sugeridos-revision.mts.
//
// Solo se listan las sugerencias COMPLETAS (con subcategoría si su categoría las tiene): son las únicas que el servidor acepta
// en bloque; las demás hay que abrirlas y completarlas una por una.

import { ETIQUETA_ORIGEN, categoriasConSubcategorias, esSegura, type Subcategoria, type Sugerencia } from "./clasificacion";
import type { Categoria, MovimientoVista, Proyecto } from "./datos";

type Iso = string;

export interface SugeridoRevision {
  id: string;
  fecha: Iso;
  glosa: string;
  /** + abono, − cargo. */
  monto: number;
  cuenta: string;
  categoriaId: string;
  categoria: string;
  subcategoria: string | null;
  proyecto: string | null;
  origen: Sugerencia["origen"];
  /** «Regla por texto», «Como un movimiento anterior», «Sugerido por IA»… */
  etiquetaOrigen: string;
  /** Por qué, en palabras: «Regla «COPEC»», «Como TRANSF. A … del 12-11-2026». */
  motivo: string;
  /** Solo IA: de 0 a 100. */
  confianza: number | null;
  /** Reglas y movimientos anteriores, o IA con 90 % o más: viene marcada de entrada. El resto se revisa una por una. */
  segura: boolean;
}

/** Los movimientos sin clasificar con una sugerencia completa, del más reciente al más antiguo. */
export function sugeridosParaRevisar(
  movimientos: Pick<MovimientoVista, "id" | "fecha" | "glosa" | "monto" | "cuentaNombre" | "categoriaId" | "sugerencia">[],
  categorias: Pick<Categoria, "id" | "nombre">[],
  subcategorias: Subcategoria[],
  proyectos: Pick<Proyecto, "id" | "nombre">[],
): SugeridoRevision[] {
  const conSub = categoriasConSubcategorias(subcategorias);
  const cat = new Map(categorias.map((c) => [c.id, c.nombre]));
  const sub = new Map(subcategorias.map((s) => [s.id, s.nombre]));
  const proy = new Map(proyectos.map((p) => [p.id, p.nombre]));
  const salida: SugeridoRevision[] = [];
  for (const m of movimientos) {
    const s = m.sugerencia;
    if (!s || m.categoriaId) continue;
    if (conSub.has(s.categoriaId) && !s.subcategoriaId) continue;
    const categoria = cat.get(s.categoriaId);
    if (!categoria) continue;
    salida.push({
      id: m.id, fecha: m.fecha, glosa: m.glosa, monto: m.monto, cuenta: m.cuentaNombre, categoriaId: s.categoriaId, categoria,
      subcategoria: s.subcategoriaId ? sub.get(s.subcategoriaId) ?? null : null, proyecto: s.proyectoId ? proy.get(s.proyectoId) ?? null : null,
      origen: s.origen, etiquetaOrigen: ETIQUETA_ORIGEN[s.origen], motivo: s.motivo, confianza: s.origen === "ia" ? Math.round((s.confianza ?? 0) * 100) : null, segura: esSegura(s),
    });
  }
  return salida.sort((a, b) => b.fecha.localeCompare(a.fecha) || a.id.localeCompare(b.id));
}

export interface GrupoSugeridos {
  /** «Operaciones y Proyectos › Proveedores / Subcontratos». */
  titulo: string;
  items: SugeridoRevision[];
  /** Suma de los cargos (en positivo) y de los abonos del grupo. */
  cargos: number;
  abonos: number;
}

/** Agrupa por categoría y subcategoría, los grupos más grandes primero (a igual tamaño, por nombre). */
export function agruparSugeridos(items: SugeridoRevision[]): GrupoSugeridos[] {
  const grupos = new Map<string, GrupoSugeridos>();
  for (const it of items) {
    const titulo = it.subcategoria ? `${it.categoria} › ${it.subcategoria}` : it.categoria;
    const g = grupos.get(titulo) ?? { titulo, items: [], cargos: 0, abonos: 0 };
    g.items.push(it);
    if (it.monto < 0) g.cargos += -it.monto;
    else g.abonos += it.monto;
    grupos.set(titulo, g);
  }
  return [...grupos.values()].sort((a, b) => b.items.length - a.items.length || a.titulo.localeCompare(b.titulo, "es"));
}

export type FiltroSugeridos = "todas" | "seguras" | "revisar";

/** Lo que muestra cada filtro: todas, solo las seguras, o solo las que conviene mirar una por una. */
export function filtrarSugeridos(items: SugeridoRevision[], filtro: FiltroSugeridos): SugeridoRevision[] {
  return filtro === "todas" ? items : items.filter((i) => (filtro === "seguras" ? i.segura : !i.segura));
}

/** Resumen de lo marcado: cuántos, cuánto en cargos y abonos, y cuántos son de la IA con menos seguridad. */
export function resumenMarcados(items: SugeridoRevision[], marcados: ReadonlySet<string>): { n: number; cargos: number; abonos: number; iaDudosas: number } {
  let n = 0, cargos = 0, abonos = 0, iaDudosas = 0;
  for (const it of items) {
    if (!marcados.has(it.id)) continue;
    n++;
    if (it.monto < 0) cargos += -it.monto;
    else abonos += it.monto;
    if (!it.segura) iaDudosas++;
  }
  return { n, cargos, abonos, iaDudosas };
}
