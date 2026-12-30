import "server-only";
import { randomBytes } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { listarAplicaciones } from "@/lib/aplicaciones";
import { obtenerUsuarioPorId } from "@/lib/usuarios";
import type { UsuarioConAcceso } from "@/lib/tipos";
import { huella, mismoRetorno, nivelDePersona, permisosDe, pkceCorrecto, SLUG_APP_MCP, type Nivel, type Permisos } from "./modelo";

// Las conexiones autorizadas: se crean al apretar «Autorizar», se canjean por tokens y se pueden
// cortar en cualquier momento. Los tokens son al azar y opacos; en la base solo queda su huella.

const TABLA = "mcp_conexiones";
const MINUTOS_CODIGO = 5;
const SEGUNDOS_ACCESO = 60 * 60;
const DIAS_RENOVACION = 60; // se corren con cada uso: sin usarlo dos meses, hay que volver a autorizar
const DIAS_MAXIMOS = 180; // y usándolo o no, cada seis meses se autoriza de nuevo

const secreto = () => randomBytes(32).toString("base64url");
const dentroDe = (segundos: number) => new Date(Date.now() + segundos * 1000).toISOString();

export async function idDeLaApp(): Promise<string | null> {
  return (await listarAplicaciones()).find((a) => a.slug === SLUG_APP_MCP)?.id ?? null;
}

export async function nivelDe(usuario: UsuarioConAcceso): Promise<Nivel | null> {
  return nivelDePersona(usuario, await idDeLaApp());
}

/** Registra la autorización de una persona y devuelve el código de un solo uso. */
export async function crearCodigo(d: {
  usuarioId: string;
  clienteNombre: string;
  clientId: string;
  retorno: string;
  desafio: string;
  escritura: boolean;
}): Promise<string> {
  const codigo = secreto();
  const { error } = await supabaseAdmin.from(TABLA).insert({
    usuario_id: d.usuarioId,
    cliente_nombre: d.clienteNombre,
    client_id: d.clientId,
    retorno: d.retorno,
    escritura: d.escritura,
    codigo_hash: huella(codigo),
    codigo_challenge: d.desafio,
    codigo_expira_en: dentroDe(MINUTOS_CODIGO * 60),
  });
  if (error) throw new Error(`[mcp] No se pudo guardar la autorización: ${error.message}`);
  return codigo;
}

export interface Tokens {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

function tokensNuevos(escritura: boolean) {
  const access = secreto();
  const refresh = secreto();
  return {
    columnas: {
      access_hash: huella(access),
      access_expira_en: dentroDe(SEGUNDOS_ACCESO),
      refresh_hash: huella(refresh),
      refresh_expira_en: dentroDe(DIAS_RENOVACION * 24 * 60 * 60),
      usada_en: new Date().toISOString(),
    },
    respuesta: {
      access_token: access,
      token_type: "Bearer" as const,
      expires_in: SEGUNDOS_ACCESO,
      refresh_token: refresh,
      scope: escritura ? "core:leer core:escribir" : "core:leer",
    },
  };
}

/** Canjea el código por tokens. null = `invalid_grant`. */
export async function canjearCodigo(d: { codigo: string; verificador: string; retorno: string; clientId: string }): Promise<Tokens | null> {
  // Se consume en la misma operación que se lee: un código no sirve dos veces.
  const { data, error } = await supabaseAdmin
    .from(TABLA)
    .update({ codigo_hash: null })
    .eq("codigo_hash", huella(d.codigo))
    .gt("codigo_expira_en", new Date().toISOString())
    .is("revocada_en", null)
    .select("id, client_id, retorno, escritura, codigo_challenge")
    .maybeSingle();
  if (error || !data) return null;
  if (data.client_id !== d.clientId || !mismoRetorno(data.retorno as string, d.retorno)) return null;
  if (!pkceCorrecto(d.verificador, data.codigo_challenge as string)) return null;

  const t = tokensNuevos(Boolean(data.escritura));
  const { error: eGuardar } = await supabaseAdmin.from(TABLA).update({ ...t.columnas, codigo_challenge: null }).eq("id", data.id);
  if (eGuardar) throw new Error(`[mcp] No se pudieron guardar los tokens: ${eGuardar.message}`);
  return t.respuesta;
}

/** Cambia el token de renovación por un par nuevo; el anterior deja de servir. null = `invalid_grant`. */
export async function renovar(refresh: string, clientId: string): Promise<Tokens | null> {
  const { data } = await supabaseAdmin
    .from(TABLA)
    .select("id, client_id, escritura, usuario_id, creada_en")
    .eq("refresh_hash", huella(refresh))
    .gt("refresh_expira_en", new Date().toISOString())
    .is("revocada_en", null)
    .maybeSingle();
  if (!data || data.client_id !== clientId) return null;

  if (Date.now() - Date.parse(data.creada_en as string) > DIAS_MAXIMOS * 24 * 60 * 60_000) return null;

  // Quien perdió el acceso no renueva, y la conexión queda cortada: si lo recupera, autoriza de nuevo.
  const usuario = await obtenerUsuarioPorId(data.usuario_id as string);
  if (!usuario || !(await nivelDe(usuario))) {
    await cortar(data.id as string);
    return null;
  }

  const t = tokensNuevos(Boolean(data.escritura));
  const { data: cambiada, error } = await supabaseAdmin
    .from(TABLA)
    .update(t.columnas)
    .eq("id", data.id)
    .eq("refresh_hash", huella(refresh)) // si otra llamada ya lo cambió, esta no gana
    .select("id")
    .maybeSingle();
  if (error || !cambiada) return null;
  return t.respuesta;
}

export interface Identidad {
  usuario: UsuarioConAcceso;
  permisos: Permisos;
  conexionId: string;
  clientId: string;
}

/**
 * Quién está llamando. El usuario y sus permisos se leen de la base en CADA llamada: desactivar a
 * alguien, quitarle la app o cortar la conexión tiene efecto al tiro.
 */
export async function identidadDeToken(token: string): Promise<Identidad | null> {
  const { data } = await supabaseAdmin
    .from(TABLA)
    .select("id, client_id, escritura, usuario_id, usada_en")
    .eq("access_hash", huella(token))
    .gt("access_expira_en", new Date().toISOString())
    .is("revocada_en", null)
    .maybeSingle();
  if (!data) return null;
  const usuario = await obtenerUsuarioPorId(data.usuario_id as string);
  const permisos = usuario ? permisosDe(await nivelDe(usuario), Boolean(data.escritura)) : null;
  if (!usuario || !permisos) {
    await cortar(data.id as string);
    return null;
  }

  // «Último uso» con un margen: no se escribe en cada llamada.
  if (!data.usada_en || Date.now() - Date.parse(data.usada_en as string) > 5 * 60_000) {
    await supabaseAdmin.from(TABLA).update({ usada_en: new Date().toISOString() }).eq("id", data.id);
  }
  return { usuario, permisos, conexionId: data.id as string, clientId: data.client_id as string };
}

export interface Conexion {
  id: string;
  clienteNombre: string;
  escritura: boolean;
  correo: string;
  creadaEn: string;
  usadaEn: string | null;
}

/** Las conexiones vivas: las propias, o las de todos para el administrador. */
export async function listarConexiones(usuario: UsuarioConAcceso): Promise<Conexion[]> {
  let q = supabaseAdmin
    .from(TABLA)
    .select("id, cliente_nombre, escritura, creada_en, usada_en, usuarios(correo)")
    .is("revocada_en", null)
    .gt("refresh_expira_en", new Date().toISOString())
    .order("creada_en", { ascending: false })
    .limit(100);
  if (usuario.rol !== "admin") q = q.eq("usuario_id", usuario.id);
  const { data, error } = await q;
  if (error) throw new Error(`[mcp] No se pudieron leer las conexiones: ${error.message}`);
  return (data ?? []).map((r) => {
    const u = r.usuarios as unknown as { correo: string } | { correo: string }[] | null;
    return {
      id: r.id as string,
      clienteNombre: r.cliente_nombre as string,
      escritura: Boolean(r.escritura),
      correo: (Array.isArray(u) ? u[0]?.correo : u?.correo) ?? "—",
      creadaEn: r.creada_en as string,
      usadaEn: (r.usada_en as string) ?? null,
    };
  });
}

const CORTADA = () => ({ revocada_en: new Date().toISOString(), codigo_hash: null, access_hash: null, refresh_hash: null });

async function cortar(id: string): Promise<void> {
  await supabaseAdmin.from(TABLA).update(CORTADA()).eq("id", id);
}

/** Corta una conexión (la propia, o cualquiera si es administrador). */
export async function revocarConexion(id: string, usuario: UsuarioConAcceso): Promise<void> {
  let q = supabaseAdmin.from(TABLA).update(CORTADA()).eq("id", id);
  if (usuario.rol !== "admin") q = q.eq("usuario_id", usuario.id);
  const { error } = await q;
  if (error) throw new Error(`[mcp] No se pudo desconectar: ${error.message}`);
}
