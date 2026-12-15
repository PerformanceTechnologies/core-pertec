import "server-only";
import { supabaseAdmin } from "../supabase-admin";
import { enviarCorreoAUsuario } from "../notificaciones";
import { listarUsuarios } from "../usuarios";
import { candidatosDeFlujo } from "../fin/flujos";
import { FALTA_SQL_AVISOS_CORREO, configPorOmision, type ConfigAvisoCorreo, type TipoAvisoCorreo } from "./modelo";

// Configuración, destinatarios y envío de los avisos por correo. Ver lib/avisos/modelo.ts.

const TABLA_CONFIG = "avisos_correo_config";
const TABLA_ENVIADOS = "avisos_correo_enviados";

const faltaSql = (m: string) => new RegExp(`${TABLA_CONFIG}|${TABLA_ENVIADOS}`).test(m);

/** Un aviso listo para enviar. */
export interface AvisoCorreo {
  tipo: TipoAvisoCorreo;
  empresaId: string;
  /** Qué avisa (un hito, un documento, un fondo…): con hito y clave, no se repite. */
  entidad: string;
  hito: string;
  /** Normalmente la fecha de vencimiento: si cambia la fecha, los avisos vuelven a salir para la nueva. */
  clave: string;
  /** Para la lista «Hoy tocan» y el resumen del proceso. */
  titulo: string;
  detalle: string;
  ruta: string;
  asunto: string;
  html: string;
  destinatarios: string[];
}

export interface ResultadoAvisos {
  tipo: TipoAvisoCorreo;
  enviados: number;
  yaEnviados: number;
  sinDestinatario: number;
  fallidos: number;
  errores: string[];
}

function aConfig(tipo: TipoAvisoCorreo, f: Record<string, unknown> | null): ConfigAvisoCorreo {
  if (!f) return configPorOmision(tipo);
  return {
    activo: Boolean(f.activo),
    dias: ((f.dias as number[] | null) ?? configPorOmision(tipo).dias).map(Number),
    repetir: Number(f.repetir ?? 0),
    destinatarios: ((f.destinatarios as string[] | null) ?? []).map(String),
  };
}

/** La configuración de un tipo en una empresa. null si falta el SQL. */
export async function configAvisoCorreo(empresaId: string, tipo: TipoAvisoCorreo): Promise<ConfigAvisoCorreo | null> {
  const { data, error } = await supabaseAdmin.from(TABLA_CONFIG).select("*").eq("empresa_id", empresaId).eq("tipo", tipo).maybeSingle();
  if (error) return null;
  return aConfig(tipo, data);
}

/** Las empresas que tienen activo un tipo de aviso, con su configuración. */
export async function configsActivas(tipo: TipoAvisoCorreo): Promise<{ empresaId: string; config: ConfigAvisoCorreo }[]> {
  const { data, error } = await supabaseAdmin.from(TABLA_CONFIG).select("*").eq("tipo", tipo).eq("activo", true);
  if (error) throw new Error(faltaSql(error.message) ? FALTA_SQL_AVISOS_CORREO : error.message);
  return (data ?? []).map((f) => ({ empresaId: String(f.empresa_id), config: aConfig(tipo, f) }));
}

export async function guardarConfigAvisoCorreo(empresaId: string, tipo: TipoAvisoCorreo, c: ConfigAvisoCorreo, por: string): Promise<void> {
  const { error } = await supabaseAdmin.from(TABLA_CONFIG).upsert(
    { empresa_id: empresaId, tipo, activo: c.activo, dias: c.dias, repetir: c.repetir, destinatarios: c.destinatarios, actualizado_por: por, actualizado_en: new Date().toISOString() },
    { onConflict: "empresa_id,tipo" },
  );
  if (error) throw new Error(faltaSql(error.message) ? FALTA_SQL_AVISOS_CORREO : error.message);
}

/**
 * A quiénes se puede elegir. Cobranza: quienes tienen Gestión financiera (el enlace del correo lo pide). El resto:
 * cualquier usuario interno activo del Core.
 */
export async function candidatosAvisoCorreo(tipo: TipoAvisoCorreo): Promise<{ id: string; nombre: string; correo: string }[]> {
  if (tipo === "cobranza") return candidatosDeFlujo();
  return (await listarUsuarios())
    .filter((u) => u.activo && u.tipo !== "invitado")
    .map((u) => ({ id: u.id, nombre: u.nombre?.trim() || u.correo, correo: u.correo }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/** Los correos de usuarios activos del Core, por id. */
export async function correosDeUsuarios(ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const { data, error } = await supabaseAdmin.from("usuarios").select("correo").in("id", ids).eq("activo", true);
  if (error) throw new Error(`No se pudieron leer los destinatarios: ${error.message}`);
  return (data ?? []).map((u) => String(u.correo).toLowerCase()).filter(Boolean);
}

export async function correosDeAdmins(): Promise<string[]> {
  const { data } = await supabaseAdmin.from("usuarios").select("correo").eq("activo", true).eq("rol", "admin");
  return (data ?? []).map((u) => String(u.correo).toLowerCase()).filter(Boolean);
}

export const sinRepetir = (correos: (string | null | undefined)[]) => [...new Set(correos.filter((c): c is string => Boolean(c)).map((c) => c.trim().toLowerCase()))];

/** Para consultas .in() largas. */
export function enTrozos<T>(lista: T[], tam = 200): T[][] {
  const salida: T[][] = [];
  for (let i = 0; i < lista.length; i += tam) salida.push(lista.slice(i, i + tam));
  return salida;
}

/**
 * Envía los avisos. Cada uno se anota ANTES de enviarse (tipo + entidad + hito + clave, único): dos corridas el mismo
 * día no lo mandan dos veces. Si no le llegó a nadie, la anotación se quita para que la corrida siguiente lo reintente.
 */
export async function enviarAvisos(tipo: TipoAvisoCorreo, avisos: AvisoCorreo[]): Promise<ResultadoAvisos> {
  const r: ResultadoAvisos = { tipo, enviados: 0, yaEnviados: 0, sinDestinatario: 0, fallidos: 0, errores: [] };
  for (const a of avisos) {
    if (!a.destinatarios.length) {
      r.sinDestinatario++;
      continue;
    }
    const { data: anotado, error: e1 } = await supabaseAdmin
      .from(TABLA_ENVIADOS)
      .insert({ tipo: a.tipo, empresa_id: a.empresaId, entidad: a.entidad, hito: a.hito, clave: a.clave, destinatarios: a.destinatarios })
      .select("id")
      .maybeSingle();
    if (e1) {
      if (e1.code === "23505") r.yaEnviados++;
      else r.errores.push(`${a.titulo}: ${faltaSql(e1.message) ? FALTA_SQL_AVISOS_CORREO : e1.message}`);
      continue;
    }
    let llegaron = 0;
    for (const correo of a.destinatarios) {
      try {
        await enviarCorreoAUsuario(correo, a.asunto, a.html);
        llegaron++;
      } catch (e) {
        r.errores.push(`${a.titulo} → ${correo}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (llegaron > 0) r.enviados++;
    else {
      r.fallidos++;
      if (anotado?.id) await supabaseAdmin.from(TABLA_ENVIADOS).delete().eq("id", anotado.id);
    }
  }
  return r;
}
