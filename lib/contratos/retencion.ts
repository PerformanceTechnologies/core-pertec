import "server-only";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { eliminarElemento } from "@/lib/contratos/sharepoint";
import { eliminarPersona, quitarRegistroDeArchivo, registrarHistorial, type Actor } from "@/lib/contratos/acreditacion";
import { CAMPOS_RESERVADOS } from "@/lib/contratos/acreditacion-modelo";
import { normalizarRut } from "@/lib/contratos/rut";
import { credencialesGraphConfiguradas, eliminarPostulacion, listarPostulaciones } from "@/lib/reclutamiento";

// -----------------------------------------------------------------------------
//  Cuánto se guardan los datos de quien ya no trabaja con nosotros (Ley 21.719).
//
//  Plazos decididos el 21-12-2026 (a validar con un abogado):
//   · 2 años después de la baja: exámenes de salud, antecedentes y psicosensotécnico, y banco,
//     cuenta, previsión y AFP de la ficha.
//   · 5 años después de la baja: la ficha completa con su carpeta de SharePoint.
//   · 6 meses después de postular: el postulante que no llegó a tener ficha.
//
//  Nada se borra solo: esto arma la lista «Por eliminar» y un administrador confirma cada uno.
//  Los archivos de SharePoint van a su papelera de reciclaje (se pueden recuperar unas semanas).
// -----------------------------------------------------------------------------

export const ANOS_SENSIBLES = 2;
export const ANOS_FICHA = 5;
export const MESES_POSTULANTES = 6;

/** Documentos que se borran en la primera etapa: toda la salud ocupacional más estos. */
const GRUPO_SALUD = "Salud ocupacional";
const CODIGOS_SENSIBLES = new Set(["antecedentes", "psicosensotecnico", "consentimiento_oh_drogas"]);

const DIA = 24 * 60 * 60 * 1000;
const haceAnos = (anos: number, hoy = new Date()) => new Date(hoy.getTime() - anos * 365.25 * DIA);

export interface FichaDeBaja {
  id: string;
  nombre: string;
  rut: string;
  contratoId: string;
  contrato: string;
  /** Cuándo se dio de baja: la última «Baja» del historial (o la última edición, si no hay). */
  baja: string;
  bajaAproximada: boolean;
  /** Primera etapa: cuántos archivos sensibles y si quedan datos bancarios o previsionales. */
  archivosSensibles: number;
  datosReservados: boolean;
}

export interface PostulanteVencido {
  id: string;
  nombre: string;
  cargo: string;
  postulo: string;
}

export interface PorEliminar {
  sensibles: FichaDeBaja[];
  fichas: FichaDeBaja[];
  postulantes: PostulanteVencido[];
  /** Si no se pudo leer Reclutamiento, por qué (la lista sigue sin ellos). */
  errorPostulantes: string | null;
}

/** Los ids de los tipos de documento sensibles (cada contrato tiene su catálogo). */
async function tiposSensibles(): Promise<Set<string>> {
  const { data, error } = await supabaseAdmin.from("ct_acreditacion_tipos").select("id, codigo, grupo");
  if (error) throw new Error(`No se pudo leer el catálogo de documentos: ${error.message}`);
  return new Set((data ?? []).filter((t) => t.grupo === GRUPO_SALUD || CODIGOS_SENSIBLES.has(String(t.codigo))).map((t) => String(t.id)));
}

/** Las fichas dadas de baja, con su fecha de baja. */
async function fichasDeBaja(): Promise<(Omit<FichaDeBaja, "archivosSensibles" | "datosReservados"> & { datos: Record<string, unknown> })[]> {
  const { data: personas, error } = await supabaseAdmin
    .from("ct_acreditacion_personas")
    .select(`id, nombre, rut, contrato_id, actualizado_en, ${CAMPOS_RESERVADOS.join(", ")}, ct_contratos(nombre)`)
    .eq("activo", false)
    .limit(5000);
  if (error) throw new Error(`No se pudieron leer las fichas dadas de baja: ${error.message}`);
  const filas = (personas ?? []) as unknown as Record<string, unknown>[];
  const ids = filas.map((p) => String(p.id));
  if (ids.length === 0) return [];

  const bajas = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabaseAdmin
      .from("ct_acreditacion_historial")
      .select("persona_id, creado_en")
      .eq("accion", "Baja")
      .in("persona_id", ids.slice(i, i + 200));
    for (const h of data ?? []) {
      const actual = bajas.get(String(h.persona_id));
      if (!actual || String(h.creado_en) > actual) bajas.set(String(h.persona_id), String(h.creado_en));
    }
  }

  return filas.map((p) => {
    const c = (Array.isArray(p.ct_contratos) ? p.ct_contratos[0] : p.ct_contratos) as { nombre?: string } | null;
    const baja = bajas.get(String(p.id));
    return {
      id: String(p.id),
      nombre: String(p.nombre ?? ""),
      rut: String(p.rut ?? ""),
      contratoId: String(p.contrato_id),
      contrato: c?.nombre ?? "",
      baja: baja ?? String(p.actualizado_en),
      bajaAproximada: !baja,
      datos: p,
    };
  });
}

/** Lo que cumplió su plazo. No borra nada. */
export async function porEliminar(hoy = new Date(), o: { conPostulantes?: boolean } = {}): Promise<PorEliminar> {
  const [fichas, sensibles] = await Promise.all([fichasDeBaja(), tiposSensibles()]);

  // Archivos sensibles por persona (solo de las fichas que ya pasaron la primera etapa).
  const limiteSensibles = haceAnos(ANOS_SENSIBLES, hoy).toISOString();
  const candidatas = fichas.filter((f) => f.baja <= limiteSensibles);
  const archivos = new Map<string, number>();
  for (let i = 0; i < candidatas.length; i += 200) {
    const { data } = await supabaseAdmin
      .from("ct_acreditacion_archivos")
      .select("persona_id, ct_acreditacion_documentos!inner(tipo_id)")
      .in("persona_id", candidatas.slice(i, i + 200).map((f) => f.id));
    for (const a of data ?? []) {
      const d = (Array.isArray(a.ct_acreditacion_documentos) ? a.ct_acreditacion_documentos[0] : a.ct_acreditacion_documentos) as { tipo_id?: string } | null;
      if (d?.tipo_id && sensibles.has(d.tipo_id)) archivos.set(String(a.persona_id), (archivos.get(String(a.persona_id)) ?? 0) + 1);
    }
  }

  const limiteFicha = haceAnos(ANOS_FICHA, hoy).toISOString();
  const conConteo = candidatas.map(({ datos, ...f }) => ({
    ...f,
    archivosSensibles: archivos.get(f.id) ?? 0,
    datosReservados: CAMPOS_RESERVADOS.some((c) => datos[c] != null && String(datos[c]).trim() !== ""),
  }));
  const fichasVencidas = conConteo.filter((f) => f.baja <= limiteFicha);
  const vencidas = new Set(fichasVencidas.map((f) => f.id));
  // La que ya cumplió los 5 años va directo a la segunda etapa: borrar la ficha borra todo.
  const sensiblesPendientes = conConteo.filter((f) => !vencidas.has(f.id) && (f.archivosSensibles > 0 || f.datosReservados));

  let postulantes: PostulanteVencido[] = [];
  let errorPostulantes: string | null = null;
  if (o.conPostulantes === false) {
    // Sin postulantes: no se llama a SharePoint.
  } else if (credencialesGraphConfiguradas()) {
    try {
      const limite = new Date(hoy.getTime() - MESES_POSTULANTES * 30.44 * DIA).toISOString();
      const lista = await listarPostulaciones();
      // Quien llegó a tener ficha en Nómina no es «postulante no contratado»: sus datos siguen la regla de la ficha.
      const { data: ruts } = await supabaseAdmin.from("ct_acreditacion_personas").select("rut").limit(20000);
      const contratados = new Set((ruts ?? []).map((r) => normalizarRut(String(r.rut ?? ""))));
      postulantes = lista
        .filter((p) => p.creadaEn && p.creadaEn <= limite && !contratados.has(normalizarRut(p.rut)))
        .map((p) => ({ id: p.id, nombre: p.nombreCompleto, cargo: p.cargo, postulo: p.creadaEn }));
    } catch (e) {
      errorPostulantes = e instanceof Error ? e.message : "No se pudo leer Reclutamiento.";
    }
  } else {
    errorPostulantes = "Reclutamiento no está conectado a SharePoint en este servidor.";
  }

  const porFecha = <T extends { baja: string }>(a: T, b: T) => a.baja.localeCompare(b.baja);
  return {
    sensibles: sensiblesPendientes.sort(porFecha),
    fichas: fichasVencidas.sort(porFecha),
    postulantes: postulantes.sort((a, b) => a.postulo.localeCompare(b.postulo)),
    errorPostulantes,
  };
}

/** Cuántas fichas esperan confirmación (para el aviso en Contratos). Sin postulantes: no llama a SharePoint. */
export async function cuantosPorEliminar(): Promise<number> {
  const r = await porEliminar(new Date(), { conPostulantes: false }).catch(() => null);
  return r ? r.sensibles.length + r.fichas.length + r.postulantes.length : 0;
}

/** Primera etapa: borra los archivos sensibles y vacía banco, cuenta, previsión y AFP. */
export async function eliminarDatosSensibles(personaId: string, actor: Actor): Promise<{ archivos: number }> {
  const { data: p } = await supabaseAdmin.from("ct_acreditacion_personas").select("id, activo").eq("id", personaId).maybeSingle();
  if (!p) throw new Error("La ficha ya no existe.");
  if (p.activo) throw new Error("Esta persona está activa: no se borran sus datos.");

  const sensibles = await tiposSensibles();
  const { data: archivos } = await supabaseAdmin
    .from("ct_acreditacion_archivos")
    .select("id, persona_id, documento_id, item_id, nombre, ct_acreditacion_documentos!inner(tipo_id)")
    .eq("persona_id", personaId);
  let n = 0;
  for (const a of archivos ?? []) {
    const d = (Array.isArray(a.ct_acreditacion_documentos) ? a.ct_acreditacion_documentos[0] : a.ct_acreditacion_documentos) as { tipo_id?: string } | null;
    if (!d?.tipo_id || !sensibles.has(d.tipo_id)) continue;
    await eliminarElemento(String(a.item_id));
    await quitarRegistroDeArchivo({ id: String(a.id), personaId, documentoId: String(a.documento_id), itemId: String(a.item_id), nombre: String(a.nombre) });
    n++;
  }

  const vacios = Object.fromEntries(CAMPOS_RESERVADOS.map((c) => [c, null]));
  const { error } = await supabaseAdmin.from("ct_acreditacion_personas").update({ ...vacios, actualizado_en: new Date().toISOString() }).eq("id", personaId);
  if (error) throw new Error(`No se pudieron vaciar los datos bancarios: ${error.message}`);

  await registrarHistorial(personaId, "Datos sensibles eliminados", `Plazo de ${ANOS_SENSIBLES} años desde la baja: ${n} archivo(s) de salud o antecedentes, y banco, cuenta, previsión y AFP.`, actor);
  return { archivos: n };
}

/** Segunda etapa: la ficha completa y su carpeta de SharePoint. */
export async function eliminarFichaVencida(personaId: string): Promise<{ rut: string }> {
  const { data: p } = await supabaseAdmin.from("ct_acreditacion_personas").select("id, activo, rut, carpeta_item_id").eq("id", personaId).maybeSingle();
  if (!p) throw new Error("La ficha ya no existe.");
  if (p.activo) throw new Error("Esta persona está activa: no se borra su ficha.");
  if (p.carpeta_item_id) await eliminarElemento(String(p.carpeta_item_id));
  await eliminarPersona(personaId);
  return { rut: String(p.rut) };
}

export async function eliminarPostulanteVencido(id: string): Promise<void> {
  if (!/^\d+$/.test(id)) throw new Error("Postulación no válida.");
  await eliminarPostulacion(id);
}
