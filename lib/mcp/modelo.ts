// Las reglas del conector de Claude (MCP): quién puede qué, qué tablas y columnas no se tocan y qué
// direcciones de retorno se aceptan. Sin "server-only": no consulta nada y se prueba con
// `npm run probar-mcp`.

import { createHash, timingSafeEqual } from "node:crypto";

/** El slug de la app en el catálogo: es el permiso que un administrador asigna en Usuarios. */
export const SLUG_APP_MCP = "claude";

/**
 * - lectura: las consultas de los módulos que la persona ya puede ver.
 * - escritura: además, crear y cambiar cosas a través de las reglas de cada módulo.
 * - directo_lectura: además, leer las tablas de la base. Solo el administrador del Core.
 * - directo: además, escribir en ellas.
 */
export type Nivel = "lectura" | "escritura" | "directo_lectura" | "directo";

/** Escribir se entrega a propósito, persona por persona: también a un administrador del Core. */
export function puedeEscribir(nivel: Nivel): boolean {
  return nivel === "escritura" || nivel === "directo";
}

export interface PersonaDelCore {
  rol: string;
  tipo?: string | null;
  activo?: boolean;
  aplicacionIds: string[];
  rolesExtra: Record<string, string>;
}

/**
 * Lo máximo que esta persona puede hacer por el conector, o null si no lo puede usar.
 * `appId` es el id de la app del conector en el catálogo (null si la migración no se ha aplicado).
 */
export function nivelDePersona(p: PersonaDelCore, appId: string | null): Nivel | null {
  if (p.activo === false || p.tipo === "invitado") return null;
  const asignada = !!appId && p.aplicacionIds.includes(appId);
  // Sin rol elegido, solo lectura.
  const extra = asignada ? p.rolesExtra[appId] : undefined;
  const escribe = extra === "usuario" || extra === "admin";
  if (p.rol === "admin") return escribe ? "directo" : "directo_lectura";
  if (!asignada) return null;
  return escribe ? "escritura" : "lectura";
}

export interface Permisos {
  /** Puede crear, cambiar y borrar. */
  escribir: boolean;
  /** Puede entrar directo a las tablas (leer; y escribir solo si además `escribir`). */
  directo: boolean;
}

/**
 * Lo que puede hacer una conexión: lo que la persona puede HOY, y sin escribir si al conectar pidió
 * solo lectura. null si la persona ya no puede usar el conector.
 */
export function permisosDe(nivel: Nivel | null, conEscritura: boolean): Permisos | null {
  if (!nivel) return null;
  return { escribir: conEscritura && puedeEscribir(nivel), directo: nivel === "directo" || nivel === "directo_lectura" };
}

// ---------- OAuth --------------------------------------------------------------

/** Las direcciones de retorno de Claude en la web, el escritorio y el celular. */
const RETORNOS_FIJOS = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"];

/**
 * Solo se entrega un código a Claude: a sus dos direcciones fijas o al programa que corre en el
 * propio equipo de la persona (Claude Code escucha en localhost, en un puerto cualquiera).
 */
export function retornoValido(uri: unknown): uri is string {
  if (typeof uri !== "string" || uri.length > 300) return false;
  if (RETORNOS_FIJOS.includes(uri)) return true;
  try {
    const u = new URL(uri);
    return (
      u.protocol === "http:" &&
      (u.hostname === "localhost" || u.hostname === "127.0.0.1") &&
      u.pathname === "/callback" &&
      !u.username &&
      !u.password &&
      !u.hash
    );
  } catch {
    return false;
  }
}

/** Claude Code usa un puerto distinto cada vez: en localhost se compara todo menos el puerto. */
export function mismoRetorno(registrado: string, pedido: string): boolean {
  if (registrado === pedido) return true;
  if (!retornoValido(registrado) || !retornoValido(pedido)) return false;
  const a = new URL(registrado);
  const b = new URL(pedido);
  return a.protocol === "http:" && a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
}

export interface ClienteRegistrado {
  nombre: string;
  retornos: string[];
}

// El registro de clientes no guarda nada: los datos viajan dentro del propio client_id. No hace
// falta firmarlos porque no dan ningún permiso: el retorno se vuelve a validar siempre, y sin el
// código PKCE de quien inició el flujo, un código no sirve.
const PREFIJO = "mcp_";

export function armarClientId(c: ClienteRegistrado): string {
  return PREFIJO + Buffer.from(JSON.stringify({ n: c.nombre.slice(0, 80), r: c.retornos.slice(0, 5) })).toString("base64url");
}

export function leerClientId(clientId: unknown): ClienteRegistrado | null {
  if (typeof clientId !== "string" || !clientId.startsWith(PREFIJO) || clientId.length > 4000) return null;
  try {
    const d = JSON.parse(Buffer.from(clientId.slice(PREFIJO.length), "base64url").toString("utf8")) as { n?: unknown; r?: unknown };
    if (!Array.isArray(d.r) || d.r.length === 0 || !d.r.every(retornoValido)) return null;
    return { nombre: typeof d.n === "string" && d.n.trim() ? d.n.slice(0, 80) : "Claude", retornos: d.r };
  } catch {
    return null;
  }
}

export function huella(valor: string): string {
  return createHash("sha256").update(valor).digest("base64url");
}

/** PKCE S256: la huella del verificador tiene que ser el desafío que se mandó al empezar. */
export function pkceCorrecto(verificador: unknown, desafio: string): boolean {
  if (typeof verificador !== "string" || verificador.length < 43 || verificador.length > 128) return false;
  const a = Buffer.from(huella(verificador));
  const b = Buffer.from(desafio);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------- Acceso directo a la base -------------------------------------------

/** Nombres de tabla y columna que se aceptan: nada que pueda convertirse en otra cosa en la consulta. */
export function nombreValido(nombre: unknown): nombre is string {
  return typeof nombre === "string" && /^[a-z_][a-z0-9_]{0,62}$/.test(nombre);
}

// Credenciales, sesiones y el propio conector, y lo personal (el resumen del correo de cada uno y las
// tareas, que pueden ser privadas: esas se ven con las herramientas de tareas, que lo respetan).
const TABLAS_OCULTAS = new Set(["codigos_acceso", "correo_empresa_conexiones", "fin_dte_cuentas", "fin_dte_sesion", "mcp_conexiones", "resumen_diario", "prioridades_descartadas"]);

export function tablaOculta(tabla: string): boolean {
  return TABLAS_OCULTAS.has(tabla) || /credencial|password|secret|token|_claves$|^crm_tareas/i.test(tabla);
}

// Se leen pero no se escriben: permisos (nadie se sube el nivel desde el chat), registros de
// auditoría, stock (solo se mueve con las funciones del Inventario) y correlativos.
const TABLAS_SOLO_LECTURA = new Set([
  "usuarios",
  "aplicaciones",
  "empresas",
  "fin_flujo_personas",
  "ct_gastos_aprobadores",
  "ct_modulos_responsables",
  "core_errores",
  "mcp_auditoria",
  "inv_quants",
  "inv_movimientos",
  "correos_enviados",
  "consulta_ia_usos",
  // Sitio web: quién administra, quién entra al portal de clientes y el freno a los intentos.
  "admins",
  "portal_usuarios",
  "portal_empresas",
  "portal_ingresos",
  "rate_limit",
]);

export function tablaSoloLectura(tabla: string): boolean {
  return TABLAS_SOLO_LECTURA.has(tabla) || /^usuario_|_roles?$|auditoria|aprobaciones|_historial$|_secuencias?$|_v$|_enviados$/.test(tabla);
}

/** Columnas que nunca salen ni entran: claves, tokens y sus huellas. */
export function columnaSecreta(columna: string): boolean {
  return /token|secret|passw|cifrad|(^|_)hash($|_)|api_?key|refresh|clave_(acceso|tributaria|sii)|^codigo_challenge$/i.test(columna);
}

export const OCULTO = "[oculto]";

// Los enlaces públicos para responder una cotización o una OC llevan la llave en la dirección, y esa
// dirección puede quedar en registros (errores, correos).
const ENLACE_PUBLICO = /\/(cotizacion|oc)\/[A-Za-z0-9_-]{16,}/g;

/** Tapa los secretos de lo que sale de la base, también dentro de columnas JSON y de textos. */
export function redactar<T>(valor: T): T {
  if (typeof valor === "string") return valor.replace(ENLACE_PUBLICO, `/$1/${OCULTO}`) as T;
  if (Array.isArray(valor)) return valor.map((v) => redactar(v)) as T;
  if (!valor || typeof valor !== "object") return valor;
  return Object.fromEntries(
    Object.entries(valor as Record<string, unknown>).map(([k, v]) => [k, columnaSecreta(k) && v !== null ? OCULTO : redactar(v)]),
  ) as T;
}

export const OPERADORES = ["eq", "neq", "gt", "gte", "lt", "lte", "ilike", "in", "es_nulo", "no_es_nulo"] as const;
export type Operador = (typeof OPERADORES)[number];

export interface Filtro {
  columna: string;
  operador: Operador;
  valor?: unknown;
}

const esEscalar = (v: unknown) => typeof v === "string" || typeof v === "number" || typeof v === "boolean";

/** Revisa los filtros contra las columnas de la tabla. Devuelve el error, o null si están bien. */
export function revisarFiltros(filtros: unknown, columnas: ReadonlySet<string>): string | null {
  if (!Array.isArray(filtros)) return "«filtros» tiene que ser una lista.";
  if (filtros.length > 20) return "Demasiados filtros (máximo 20).";
  for (const f of filtros as Filtro[]) {
    if (!f || typeof f !== "object") return "Cada filtro es un objeto {columna, operador, valor}.";
    if (!nombreValido(f.columna) || !columnas.has(f.columna)) return `La tabla no tiene la columna «${String(f.columna)}».`;
    if (columnaSecreta(f.columna)) return `No se puede filtrar por «${f.columna}».`;
    if (!OPERADORES.includes(f.operador)) return `Operador desconocido: «${String(f.operador)}».`;
    if (f.operador === "es_nulo" || f.operador === "no_es_nulo") continue;
    if (f.operador === "in") {
      if (!Array.isArray(f.valor) || f.valor.length === 0 || f.valor.length > 200 || !f.valor.every(esEscalar)) {
        return "Con «in», el valor es una lista de hasta 200 textos o números.";
      }
    } else if (!esEscalar(f.valor)) {
      return `El filtro de «${f.columna}» necesita un valor (texto, número o verdadero/falso).`;
    }
  }
  return null;
}

/** Revisa los valores que se quieren guardar. Devuelve el error, o null. */
export function revisarValores(valores: unknown, columnas: ReadonlySet<string>): string | null {
  if (!valores || typeof valores !== "object" || Array.isArray(valores)) return "Los valores van como un objeto {columna: valor}.";
  const claves = Object.keys(valores);
  if (claves.length === 0) return "No hay ningún valor que guardar.";
  for (const c of claves) {
    if (!nombreValido(c) || !columnas.has(c)) return `La tabla no tiene la columna «${c}».`;
    if (columnaSecreta(c)) return `La columna «${c}» no se puede escribir por acá.`;
    if ((valores as Record<string, unknown>)[c] === OCULTO) return `«${c}» trae un valor tapado: no se puede guardar.`;
  }
  return null;
}

/** Corta una respuesta demasiado larga, avisándolo (Claude Code acepta unas 25.000 palabras por resultado). */
export function recortar(texto: string, tope = 60_000): string {
  if (texto.length <= tope) return texto;
  return `${texto.slice(0, tope)}\n… (respuesta cortada: pide menos columnas o menos filas)`;
}

/**
 * Lo que el conector anuncia al cliente. `listChanged: false` porque este servidor nunca avisa que
 * cambió la lista de herramientas: cada llamada lo arma de nuevo y no queda nada vivo que avise. Si
 * se anuncia (la librería lo hace sola), el cliente deja abierta una conexión esperando el aviso y
 * Vercel la corta a los 60 segundos, una y otra vez.
 */
export const CAPACIDADES = { tools: { listChanged: false } };

