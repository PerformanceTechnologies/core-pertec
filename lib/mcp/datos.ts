import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { pertecWebSupabase } from "@/lib/pertec-web-supabase";
import { anotar, cerrar, tomarPendiente } from "./auditoria";
import type { Identidad } from "./oauth";
import {
  columnaSecreta,
  nombreValido,
  redactar,
  revisarFiltros,
  revisarValores,
  tablaOculta,
  tablaSoloLectura,
  type Filtro,
} from "./modelo";

// Acceso directo a las dos bases del Core, solo para el administrador (lo exige herramientas.ts).
//
// No se escribe SQL: se eligen tabla, columnas y filtros, y todo se valida contra el esquema real.
// Así no hay forma de colar otra tabla dentro de una consulta. Cambiar o borrar es en dos pasos:
// primero se muestra lo que se va a tocar y después se confirma.
//
// OJO: escribir acá NO pasa por las reglas de cada módulo (avisos, cálculos, estados derivados).

export const BASES = ["core", "web"] as const;
export type Base = (typeof BASES)[number];

const TOPE_LECTURA = 200;
const TOPE_INSERTAR = 50;
const TOPE_CAMBIAR = 100;

function cliente(base: Base): SupabaseClient {
  return base === "web" ? pertecWebSupabase : supabaseAdmin;
}

export interface Columna {
  nombre: string;
  tipo: string;
  obligatoria: boolean;
  clave: boolean;
  referencia: string | null;
  valores: string[] | null;
}

type Esquema = Map<string, Columna[]>;

const cache = new Map<Base, { leido: number; esquema: Esquema }>();

/** Las tablas y columnas a las que se puede entrar por el conector. */
export async function esquemaDe(base: Base): Promise<Esquema> {
  return new Map([...(await esquemaCompleto(base))].filter(([tabla]) => !tablaOculta(tabla)));
}

/** Todo el esquema, tal como lo publica Supabase para la llave de servicio. */
async function esquemaCompleto(base: Base): Promise<Esquema> {
  const guardado = cache.get(base);
  if (guardado && Date.now() - guardado.leido < 5 * 60_000) return guardado.esquema;

  const url = base === "web" ? process.env.PERTEC_WEB_SUPABASE_URL : process.env.NEXT_PUBLIC_SUPABASE_URL;
  const llave = base === "web" ? process.env.PERTEC_WEB_SUPABASE_SERVICE_ROLE_KEY : process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !llave) throw new Error(`La base «${base}» no está configurada en el servidor.`);

  const r = await fetch(`${url}/rest/v1/`, { headers: { apikey: llave, Authorization: `Bearer ${llave}` }, cache: "no-store" });
  if (!r.ok) throw new Error(`No se pudo leer el esquema de la base «${base}» (${r.status}).`);
  type Definicion = { required?: string[]; properties?: Record<string, { format?: string; type?: string; description?: string; enum?: string[] }> };
  const doc = (await r.json()) as { definitions?: Record<string, Definicion> };

  const esquema: Esquema = new Map();
  for (const [tabla, def] of Object.entries(doc.definitions ?? {})) {
    if (!nombreValido(tabla)) continue;
    esquema.set(
      tabla,
      Object.entries(def.properties ?? {}).map(([nombre, p]) => ({
        nombre,
        tipo: p.format ?? p.type ?? "?",
        obligatoria: def.required?.includes(nombre) ?? false,
        clave: p.description?.includes("<pk/>") ?? false,
        referencia: p.description?.match(/<fk table='([^']+)' column='([^']+)'\/>/)?.slice(1).join(".") ?? null,
        valores: p.enum ?? null,
      })),
    );
  }
  cache.set(base, { leido: Date.now(), esquema });
  return esquema;
}

async function columnasDe(base: Base, tabla: unknown): Promise<{ nombre: string; columnas: Columna[]; conjunto: Set<string> }> {
  if (!nombreValido(tabla)) throw new Error("Falta el nombre de la tabla.");
  const columnas = (await esquemaDe(base)).get(tabla);
  if (!columnas) throw new Error(`No hay ninguna tabla «${tabla}» disponible en la base «${base}». Usa core_tablas para ver cuáles hay.`);
  return { nombre: tabla, columnas, conjunto: new Set(columnas.map((c) => c.nombre)) };
}

// Las tres clases de consulta de supabase-js (leer, cambiar y borrar) comparten estos métodos.
interface Filtrable<Q> {
  eq(c: string, v: unknown): Q;
  neq(c: string, v: unknown): Q;
  gt(c: string, v: unknown): Q;
  gte(c: string, v: unknown): Q;
  lt(c: string, v: unknown): Q;
  lte(c: string, v: unknown): Q;
  ilike(c: string, v: string): Q;
  in(c: string, v: readonly unknown[]): Q;
  is(c: string, v: null): Q;
  not(c: string, op: string, v: null): Q;
}

function filtrar<Q>(consulta: Q, filtros: Filtro[]): Q {
  let q = consulta;
  for (const f of filtros) {
    const b = q as unknown as Filtrable<Q>;
    if (f.operador === "es_nulo") q = b.is(f.columna, null);
    else if (f.operador === "no_es_nulo") q = b.not(f.columna, "is", null);
    else if (f.operador === "in") q = b.in(f.columna, f.valor as unknown[]);
    else if (f.operador === "ilike") q = b.ilike(f.columna, String(f.valor));
    else q = b[f.operador](f.columna, f.valor);
  }
  return q;
}

function exigirEscribible(tabla: string): void {
  if (tablaSoloLectura(tabla)) throw new Error(`La tabla «${tabla}» es de solo lectura por el conector. Ese cambio se hace en el Core.`);
}

/**
 * Borrar una fila de la que cuelgan otras se las llevaría (o las cambiaría) en cadena, sin mostrarlas
 * ni dejarlas en la auditoría, incluidas las de stock o historial. Por acá no se hace.
 */
async function exigirSinDependientes(base: Base, tabla: string, filas: Record<string, unknown>[]): Promise<void> {
  const dependientes: string[] = [];
  for (const [hija, columnas] of await esquemaCompleto(base)) {
    for (const col of columnas) {
      const [padre, columnaPadre] = col.referencia?.split(".") ?? [];
      if (padre !== tabla) continue;
      const valores = [...new Set(filas.map((f) => f[columnaPadre]).filter((v) => v !== null && v !== undefined))];
      if (!valores.length) continue;
      const { count, error } = await cliente(base).from(hija).select(col.nombre, { count: "exact", head: true }).in(col.nombre, valores);
      if (error) throw new Error(`No se pudo revisar qué depende de esas filas: ${error.message}`);
      if (count) dependientes.push(`${hija} (${count})`);
    }
  }
  if (dependientes.length) {
    throw new Error(`De esas filas dependen otras en: ${dependientes.join(", ")}. Borra primero esas, o hazlo desde el Core.`);
  }
}

export interface Consulta {
  base: Base;
  tabla: string;
  columnas?: string[];
  filtros?: Filtro[];
  orden?: { columna: string; descendente?: boolean };
  limite?: number;
  desde?: number;
}

export async function consultar(c: Consulta) {
  const t = await columnasDe(c.base, c.tabla);
  const filtros = c.filtros ?? [];
  const malos = revisarFiltros(filtros, t.conjunto);
  if (malos) throw new Error(malos);

  // La lista de columnas se arma acá y solo con nombres de la tabla: nunca se pasa texto libre a select().
  const pedidas = c.columnas?.length ? c.columnas : t.columnas.map((x) => x.nombre);
  for (const col of pedidas) if (!t.conjunto.has(col)) throw new Error(`La tabla no tiene la columna «${col}».`);
  const visibles = pedidas.filter((col) => !columnaSecreta(col));
  if (!visibles.length) throw new Error("Esas columnas no se pueden leer por acá.");

  const limite = Math.min(Math.max(Math.trunc(c.limite ?? 50), 1), TOPE_LECTURA);
  const desde = Math.max(Math.trunc(c.desde ?? 0), 0);
  let q = filtrar(cliente(c.base).from(t.nombre).select(visibles.join(","), { count: "exact" }), filtros);
  if (c.orden) {
    if (!t.conjunto.has(c.orden.columna) || columnaSecreta(c.orden.columna)) throw new Error(`No se puede ordenar por «${c.orden.columna}».`);
    q = q.order(c.orden.columna, { ascending: !c.orden.descendente });
  }
  const { data, error, count } = await q.range(desde, desde + limite - 1);
  if (error) throw new Error(error.message);
  return { total: count, desde, filas: redactar(data ?? []) };
}

export async function insertar(quien: Identidad, base: Base, tabla: string, filas: Record<string, unknown>[]) {
  const t = await columnasDe(base, tabla);
  exigirEscribible(t.nombre);
  if (!Array.isArray(filas) || filas.length === 0) throw new Error("No hay filas que insertar.");
  if (filas.length > TOPE_INSERTAR) throw new Error(`Máximo ${TOPE_INSERTAR} filas por vez.`);
  for (const f of filas) {
    const mal = revisarValores(f, t.conjunto);
    if (mal) throw new Error(mal);
  }

  const auditoria = await anotar(quien, { herramienta: "core_insertar", base, tabla: t.nombre, operacion: { filas }, filas: filas.length }, "ejecutando");
  const { data, error } = await cliente(base).from(t.nombre).insert(filas).select();
  if (error) {
    await cerrar(auditoria, { error: error.message, filas: 0 });
    throw new Error(error.message);
  }
  await cerrar(auditoria, { despues: redactar(data), filas: data.length });
  return { insertadas: data.length, filas: redactar(data) };
}

/** Paso 1 de cambiar o borrar: muestra qué filas se tocarían y deja el cambio esperando confirmación. */
export async function preparar(
  quien: Identidad,
  accion: "actualizar" | "eliminar",
  base: Base,
  tabla: string,
  filtros: Filtro[],
  valores?: Record<string, unknown>,
) {
  const t = await columnasDe(base, tabla);
  exigirEscribible(t.nombre);
  const malos = revisarFiltros(filtros, t.conjunto);
  if (malos) throw new Error(malos);
  if (!filtros.length) throw new Error("Cambiar o borrar exige al menos un filtro: no se toca la tabla entera.");
  if (accion === "actualizar") {
    const mal = revisarValores(valores, t.conjunto);
    if (mal) throw new Error(mal);
  }

  const { data, error } = await filtrar(cliente(base).from(t.nombre).select("*"), filtros).limit(TOPE_CAMBIAR + 1);
  if (error) throw new Error(error.message);
  if (data.length === 0) return { coincidencias: 0, mensaje: "Ninguna fila calza con esos filtros: no hay nada que cambiar." };
  if (data.length > TOPE_CAMBIAR) throw new Error(`Calzan más de ${TOPE_CAMBIAR} filas. Acota los filtros.`);

  if (accion === "eliminar") await exigirSinDependientes(base, t.nombre, data as Record<string, unknown>[]);

  const claves = t.columnas.filter((c) => c.clave).map((c) => c.nombre);
  const clave = claves.length === 1 ? claves[0] : null;
  const ids = clave ? data.map((f) => (f as Record<string, unknown>)[clave]) : null;
  const id = await anotar(
    quien,
    {
      herramienta: accion === "actualizar" ? "core_actualizar" : "core_eliminar",
      base,
      tabla: t.nombre,
      operacion: { accion, filtros, valores: valores ?? null, clave, ids, cuantas: data.length },
      antes: redactar(data),
      filas: data.length,
    },
    "pendiente",
  );
  return {
    coincidencias: data.length,
    muestra: redactar(data.slice(0, 10)),
    ...(accion === "actualizar" ? { valores_nuevos: valores } : {}),
    operacion_id: id,
    mensaje:
      `TODAVÍA NO SE CAMBIÓ NADA. Muestra a la persona qué se va a ${accion === "actualizar" ? "modificar" : "BORRAR"} ` +
      "y, solo si lo confirma, llama a core_confirmar con este operacion_id (vale 10 minutos).",
  };
}

/** Paso 2: ejecuta exactamente lo que se preparó, sobre las mismas filas. */
export async function confirmar(quien: Identidad, operacionId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(operacionId)) throw new Error("Ese operacion_id no es válido.");
  const p = await tomarPendiente(operacionId, quien);
  if (!p) throw new Error("No hay un cambio pendiente con ese id: venció, ya se usó o no es de esta conexión. Prepáralo de nuevo.");

  const op = p.operacion as {
    accion: "actualizar" | "eliminar";
    filtros: Filtro[];
    valores: Record<string, unknown> | null;
    clave: string | null;
    ids: unknown[] | null;
    cuantas: number;
  };
  try {
    const t = await columnasDe(p.base as Base, p.tabla);
    exigirEscribible(t.nombre);
    const tablaDe = () => cliente(p.base as Base).from(t.nombre);
    // Si algo cambió entretanto (llegaron filas nuevas que calzan), no se tocan: se limita a las que se mostraron.
    const filtros: Filtro[] = op.clave && op.ids ? [...op.filtros, { columna: op.clave, operador: "in", valor: op.ids }] : op.filtros;
    if (!op.clave) {
      const { count, error } = await filtrar(tablaDe().select("*", { count: "exact", head: true }), filtros);
      if (error) throw new Error(error.message);
      if (count !== op.cuantas) throw new Error("Las filas que calzan cambiaron desde que se preparó. Prepara el cambio de nuevo.");
    }
    if (op.accion === "eliminar") {
      // Puede haber aparecido algo que cuelga de ellas desde que se preparó.
      const { data: actuales, error } = await filtrar(tablaDe().select("*"), filtros);
      if (error) throw new Error(error.message);
      await exigirSinDependientes(p.base as Base, t.nombre, actuales as Record<string, unknown>[]);
    }
    const consulta = op.accion === "actualizar" ? tablaDe().update(op.valores!) : tablaDe().delete();
    const { data, error } = await filtrar(consulta, filtros).select();
    if (error) throw new Error(error.message);
    await cerrar(p.id, { despues: op.accion === "actualizar" ? redactar(data) : null, filas: data.length });
    return { hecho: true, accion: op.accion, tabla: t.nombre, filas_afectadas: data.length };
  } catch (e) {
    await cerrar(p.id, { error: e instanceof Error ? e.message : String(e) });
    throw e;
  }
}
