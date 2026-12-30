import "server-only";
import { supabaseAdmin } from "@/lib/supabase-admin";
import type { Identidad } from "./oauth";

// Cada escritura se anota ANTES de hacerla: si no se puede anotar, no se hace.

const TABLA = "mcp_auditoria";
/** Cuánto tiempo queda en pie un cambio preparado para confirmarlo. */
const MINUTOS_PARA_CONFIRMAR = 10;

export interface Anotacion {
  herramienta: string;
  base?: string | null;
  tabla?: string | null;
  operacion: Record<string, unknown>;
  antes?: unknown;
  filas?: number;
}

export async function anotar(quien: Identidad, a: Anotacion, estado: "pendiente" | "ejecutando"): Promise<string> {
  const { data, error } = await supabaseAdmin
    .from(TABLA)
    .insert({
      usuario_id: quien.usuario.id,
      correo: quien.usuario.correo,
      conexion_id: quien.conexionId,
      herramienta: a.herramienta,
      base: a.base ?? null,
      tabla: a.tabla ?? null,
      operacion: a.operacion,
      antes: a.antes ?? null,
      filas: a.filas ?? null,
      estado,
    })
    .select("id")
    .single();
  if (error) throw new Error(`No se pudo registrar el cambio en la auditoría, así que no se hizo nada: ${error.message}`);
  return data.id as string;
}

export async function cerrar(id: string, resultado: { despues?: unknown; filas?: number; error?: string }): Promise<void> {
  const { error } = await supabaseAdmin
    .from(TABLA)
    .update({
      estado: resultado.error ? "fallida" : "ejecutada",
      despues: resultado.despues ?? null,
      ...(resultado.filas === undefined ? {} : { filas: resultado.filas }),
      error: resultado.error ?? null,
      ejecutada_en: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) console.warn("[mcp] no se pudo cerrar la auditoría:", error.message);
}

export interface Pendiente {
  id: string;
  base: string;
  tabla: string;
  operacion: Record<string, unknown>;
}

/** Toma un cambio preparado para ejecutarlo. Sirve una sola vez, solo a quien lo preparó y por un rato. */
export async function tomarPendiente(id: string, quien: Identidad): Promise<Pendiente | null> {
  const { data, error } = await supabaseAdmin
    .from(TABLA)
    .update({ estado: "ejecutando" })
    .eq("id", id)
    .eq("estado", "pendiente")
    .eq("usuario_id", quien.usuario.id)
    .eq("conexion_id", quien.conexionId)
    .gt("creado_en", new Date(Date.now() - MINUTOS_PARA_CONFIRMAR * 60_000).toISOString())
    .select("id, base, tabla, operacion")
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer el cambio preparado: ${error.message}`);
  return data as Pendiente | null;
}

export interface FilaAuditoria {
  id: string;
  correo: string;
  herramienta: string;
  tabla: string | null;
  filas: number | null;
  estado: string;
  creadoEn: string;
}

export async function ultimosCambios(tope = 30): Promise<FilaAuditoria[]> {
  const { data, error } = await supabaseAdmin
    .from(TABLA)
    .select("id, correo, herramienta, tabla, filas, estado, creado_en")
    .neq("estado", "pendiente")
    .order("creado_en", { ascending: false })
    .limit(tope);
  if (error) return [];
  return (data ?? []).map((r) => ({
    id: r.id as string,
    correo: r.correo as string,
    herramienta: r.herramienta as string,
    tabla: (r.tabla as string) ?? null,
    filas: (r.filas as number) ?? null,
    estado: r.estado as string,
    creadoEn: r.creado_en as string,
  }));
}
