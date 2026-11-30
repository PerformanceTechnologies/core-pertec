import "server-only";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { obtenerAplicacionPorSlug } from "@/lib/aplicaciones";
import { crearNotificacion } from "@/lib/buzon";
import { enviarCorreoAUsuario } from "@/lib/notificaciones";
import { hoyEnSantiago } from "@/lib/graph-calendario";
import type { UsuarioConAcceso } from "@/lib/tipos";
import { auditar, contextoFinApi, contextoLeadsApi, revienta, type ContextoFin } from "./datos";
import { diasHastaFecha, etiquetaDevolucion } from "./arriendo-registros-modelo";

// Aviso de devolución (supabase/fin/0025_arriendo_avisos_devolucion.sql): desde el hito, Ventas o Finanzas le avisa a
// Inventario que los equipos se van a devolver. Le llega, por la campana, Mi Día y correo, a los administradores de
// inventario (el rol «Administrador de inventario» y los administradores del Core).

export const MIGRACION_AVISO_DEVOLUCION = "supabase/fin/0025_arriendo_avisos_devolucion.sql";
const URL_CORE = "https://core.pertec.cl";
export const RUTA_ARRIENDOS = "/inventario/arriendos";

export interface AvisoDevolucion { id: string; fechaEstimada: string; nota: string | null; enviadoPor: string; enviadoEn: string }

/** Quién puede avisar: quien tiene Finanzas o Leads (en esas apps no hay visor aparte: tener la app es poder editar). */
export async function contextoParaAvisarApi(): Promise<ContextoFin | null> {
  return (await contextoFinApi()) ?? (await contextoLeadsApi());
}

const esAdminDeInventario = async (u: Pick<UsuarioConAcceso, "rol" | "rolesExtra">): Promise<boolean> => {
  if (u.rol === "admin") return true;
  const app = await obtenerAplicacionPorSlug("inventario");
  return Boolean(app && u.rolesExtra[app.id] === "admin");
};
export { esAdminDeInventario };

/** A quiénes les llega: administradores de inventario (rol de la app) y administradores del Core, activos. */
export async function administradoresDeInventario(): Promise<{ id: string; correo: string }[]> {
  const app = await obtenerAplicacionPorSlug("inventario");
  const [{ data: asignados }, { data: admins }] = await Promise.all([
    app ? supabaseAdmin.from("usuario_aplicaciones").select("usuario_id").eq("aplicacion_id", app.id).eq("rol_extra", "admin") : Promise.resolve({ data: [] }),
    supabaseAdmin.from("usuarios").select("id, correo").eq("activo", true).eq("rol", "admin"),
  ]);
  const ids = (asignados ?? []).map((a) => a.usuario_id as string);
  const { data: conRol } = ids.length ? await supabaseAdmin.from("usuarios").select("id, correo").eq("activo", true).in("id", ids) : { data: [] };
  const porId = new Map<string, { id: string; correo: string }>();
  for (const u of [...(conRol ?? []), ...(admins ?? [])]) porId.set(u.id as string, { id: u.id as string, correo: String(u.correo).toLowerCase() });
  return [...porId.values()].sort((a, b) => a.correo.localeCompare(b.correo));
}

/** El último aviso del hito (o null si no hay o si falta la migración). */
export async function ultimoAviso(hitoId: string): Promise<AvisoDevolucion | null> {
  const { data, error } = await supabaseAdmin.from("fin_arriendo_avisos_devolucion").select("id, fecha_estimada, nota, enviado_por, enviado_en").eq("hito_id", hitoId).order("enviado_en", { ascending: false }).limit(1).maybeSingle();
  if (error || !data) return null;
  return { id: data.id as string, fechaEstimada: data.fecha_estimada as string, nota: (data.nota as string | null) ?? null, enviadoPor: data.enviado_por as string, enviadoEn: data.enviado_en as string };
}

const escapar = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fechaCl = (iso: string) => iso.split("-").reverse().join("-");

function correo(d: { codigo: string; cliente: string; fecha: string; nota: string | null; por: string }): { asunto: string; html: string } {
  const url = `${URL_CORE}${RUTA_ARRIENDOS}`;
  const p = (t: string) => `<p style="margin:0 0 14px 0">${t}</p>`;
  return {
    asunto: `Devolución de equipos en arriendo, Hito ${d.codigo}, el ${fechaCl(d.fecha)}`,
    html: `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.5;color:#171411">${[
      p("Estimados,"),
      p(`Les avisamos que los equipos arrendados a <b>${escapar(d.cliente)}</b> (Hito <b>${escapar(d.codigo)}</b>) se van a devolver el <b>${fechaCl(d.fecha)}</b>.`),
      d.nota ? p(`Nota de ${escapar(d.por.split("@")[0])}: ${escapar(d.nota)}`) : "",
      p(`Cuando lleguen, revisen cómo vienen, suban las fotos y validen la devolución en el Core:<br><a href="${url}" style="color:#c2410c">${url}</a>`),
      p("Saludos cordiales,<br>Sistema Core"),
      `<p style="margin:0;font-size:12px;color:#8a8178">Este es un mensaje automático.</p>`,
    ].join("")}</div>`,
  };
}

export interface ResultadoAviso { destinatarios: string[]; correosEnviados: number; correosFallidos: string[] }

/**
 * Registra el aviso y se lo manda a los administradores de inventario: campana (una notificación personal a cada uno),
 * Mi Día (sale solo, de este mismo registro) y correo. Si no hay a quién avisar, falla en vez de quedar en silencio.
 */
export async function avisarDevolucion(ctx: ContextoFin, hitoId: string, d: { fecha: string; nota: string | null }): Promise<ResultadoAviso> {
  const { data: h, error } = await supabaseAdmin.from("fin_hitos").select("id, empresa_id, codigo, tipo, cliente_id, estado_trabajo, anulado").eq("id", hitoId).maybeSingle();
  revienta("leer el hito", error);
  if (!h || h.empresa_id !== ctx.empresa.id) throw new Error("[fin] Ese hito no existe o es de otra empresa.");
  if (h.tipo !== "arriendo") throw new Error("[fin] Solo los hitos de arriendo llevan aviso de devolución.");
  if (h.anulado || h.estado_trabajo === "terminado") throw new Error("[fin] Ese arriendo ya está terminado o anulado.");
  const destinatarios = await administradoresDeInventario();
  if (destinatarios.length === 0) throw new Error("[fin] No hay administradores de inventario a quienes avisar. Asigna el rol «Administrador de inventario» en Usuarios.");
  const { data: cli } = h.cliente_id ? await supabaseAdmin.from("finanzas_contactos").select("razon_social").eq("id", h.cliente_id).maybeSingle() : { data: null };
  const cliente = (cli?.razon_social as string | undefined) ?? "el cliente";
  const correos = destinatarios.map((x) => x.correo);

  const { data: fila, error: errI } = await supabaseAdmin.from("fin_arriendo_avisos_devolucion")
    .insert({ empresa_id: h.empresa_id, hito_id: hitoId, fecha_estimada: d.fecha, nota: d.nota, enviado_por: ctx.usuario.correo, destinatarios: correos }).select("id").single();
  if (errI) {
    if (/fin_arriendo_avisos_devolucion|schema cache/.test(errI.message)) throw new Error(`[fin] Falta correr la migración ${MIGRACION_AVISO_DEVOLUCION} en la base.`);
    revienta("registrar el aviso", errI);
  }
  const avisoId = fila!.id as string;

  // Campana: una notificación personal a cada administrador.
  const titulo = `Devolución de equipos: ${h.codigo}`;
  const cuerpo = `${cliente} devuelve los equipos el ${fechaCl(d.fecha)} (${etiquetaDevolucion(diasHastaFecha(hoyEnSantiago().iso, d.fecha))}).${d.nota ? ` ${d.nota}` : ""}`;
  for (const c of correos) {
    await crearNotificacion({ modulo: "inventario", tipo: "arriendo_devolucion", titulo, cuerpo, enlace: RUTA_ARRIENDOS, severidad: "alerta", clave: `arriendo-devolucion:${avisoId}:${c}`, destinatario: c, empresaId: h.empresa_id as string });
  }

  // Correo.
  const { asunto, html } = correo({ codigo: h.codigo as string, cliente, fecha: d.fecha, nota: d.nota, por: ctx.usuario.correo });
  const fallidos: string[] = [];
  let enviados = 0;
  for (const c of correos) {
    try { await enviarCorreoAUsuario(c, asunto, html); enviados++; } catch (e) { fallidos.push(`${c}: ${e instanceof Error ? e.message : String(e)}`); }
  }
  await auditar(ctx, "fin_hitos", hitoId, "avisar devolución", `${h.codigo} · ${fechaCl(d.fecha)}`);
  return { destinatarios: correos, correosEnviados: enviados, correosFallidos: fallidos };
}

export interface DevolucionPorRecibir { hitoId: string; codigo: string; cliente: string | null; fecha: string; nota: string | null; dias: number }

/** Los avisos de devolución vigentes (de arriendos que siguen abiertos), por fecha: la lista de Mi Día y de Inventario › Arriendos. */
export async function devolucionesPorRecibir(): Promise<DevolucionPorRecibir[]> {
  const { data, error } = await supabaseAdmin
    .from("fin_arriendo_avisos_devolucion")
    .select("hito_id, fecha_estimada, nota, enviado_en, fin_hitos!inner(codigo, cliente_id, estado_trabajo, anulado)")
    .order("enviado_en", { ascending: false })
    .limit(500);
  if (error) return [];
  const vistos = new Set<string>();
  const filas: { hitoId: string; codigo: string; clienteId: string | null; fecha: string; nota: string | null }[] = [];
  for (const r of data ?? []) {
    const hito = (Array.isArray(r.fin_hitos) ? r.fin_hitos[0] : r.fin_hitos) as { codigo: string; cliente_id: string | null; estado_trabajo: string | null; anulado: boolean } | null;
    const id = r.hito_id as string;
    if (!hito || vistos.has(id)) continue;
    vistos.add(id); // el primero es el último aviso de ese hito
    if (hito.anulado || hito.estado_trabajo === "terminado") continue;
    filas.push({ hitoId: id, codigo: hito.codigo, clienteId: hito.cliente_id, fecha: r.fecha_estimada as string, nota: (r.nota as string | null) ?? null });
  }
  const clienteIds = [...new Set(filas.map((f) => f.clienteId).filter((x): x is string => !!x))];
  const { data: cs } = clienteIds.length ? await supabaseAdmin.from("finanzas_contactos").select("id, razon_social").in("id", clienteIds) : { data: [] };
  const nombre = new Map((cs ?? []).map((c) => [c.id as string, c.razon_social as string]));
  const hoy = hoyEnSantiago().iso;
  return filas
    .map((f) => ({ hitoId: f.hitoId, codigo: f.codigo, cliente: f.clienteId ? nombre.get(f.clienteId) ?? null : null, fecha: f.fecha, nota: f.nota, dias: diasHastaFecha(hoy, f.fecha) }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.codigo.localeCompare(b.codigo));
}
