import "server-only";
import { supabaseAdmin } from "./supabase-admin";

// Historial de correos enviados a cada contacto (supabase/fin/0030_correos_enviados.sql): facturas y otros DTE,
// cotizaciones y órdenes de compra. Sirve para proponer «Con copia a» con las mismas personas que se copiaron antes
// y para mostrar los envíos anteriores. Si falta el SQL, todo sigue funcionando sin historial.

const TABLA = "correos_enviados";
export const MIGRACION_CORREOS = "supabase/fin/0030_correos_enviados.sql";

export type TipoCorreo = "factura" | "cotizacion" | "oc";

export interface CorreoEnviado {
  id: string;
  tipo: TipoCorreo;
  referencia: string | null;
  para: string[];
  copias: string[];
  asunto: string | null;
  enviadoPor: string | null;
  enviadoEn: string;
  empresaId: string;
}

/** Lo que el diálogo de envío muestra: las copias propuestas y los últimos envíos a ese contacto. */
export interface HistorialEnvio {
  copias: string[];
  anteriores: CorreoEnviado[];
}

const SIN_HISTORIAL: HistorialEnvio = { copias: [], anteriores: [] };
const limpio = (xs: string[]) => xs.map((x) => x.trim().toLowerCase()).filter(Boolean);

/* eslint-disable @typescript-eslint/no-explicit-any */
const aCorreo = (f: any): CorreoEnviado => ({
  id: String(f.id), tipo: f.tipo, referencia: f.referencia ?? null, para: f.para ?? [], copias: f.copias ?? [], asunto: f.asunto ?? null,
  enviadoPor: f.enviado_por ?? null, enviadoEn: String(f.enviado_en), empresaId: String(f.empresa_id),
});

/** Los últimos correos enviados a un contacto (de una empresa, o de todas si no se indica). */
export async function correosDeContacto(contactoId: string, opciones: { empresaId?: string; limite?: number } = {}): Promise<CorreoEnviado[]> {
  let q = supabaseAdmin.from(TABLA).select("*").eq("contacto_id", contactoId).order("enviado_en", { ascending: false }).limit(opciones.limite ?? 20);
  if (opciones.empresaId) q = q.eq("empresa_id", opciones.empresaId);
  const { data, error } = await q;
  if (error) {
    console.warn("[correos] historial:", error.message);
    return [];
  }
  return (data ?? []).map(aCorreo);
}

/**
 * Para el diálogo de envío: los envíos anteriores a este contacto en la empresa y, como copias propuestas, todas las
 * personas que se copiaron en ellos (las más recientes primero), menos las que ya van en «Para».
 */
export async function historialParaEnviar(empresaId: string, contactoId: string | null, para: string): Promise<HistorialEnvio> {
  if (!contactoId) return SIN_HISTORIAL;
  const anteriores = await correosDeContacto(contactoId, { empresaId, limite: 10 });
  const enPara = new Set(limpio(para.split(/[,;\s]+/)));
  const copias: string[] = [];
  for (const c of anteriores) for (const x of limpio(c.copias)) if (!enPara.has(x) && !copias.includes(x)) copias.push(x);
  return { copias, anteriores: anteriores.slice(0, 5) };
}

/** Anota un envío. Si falla (p. ej. falta el SQL), lo dice en el log: el correo ya salió y no se reintenta. */
export async function registrarCorreo(d: {
  empresaId: string;
  contactoId: string | null;
  tipo: TipoCorreo;
  registroId: string | null;
  referencia: string | null;
  para: string[];
  copias: string[];
  asunto: string | null;
  enviadoPor: string;
}): Promise<boolean> {
  const { error } = await supabaseAdmin.from(TABLA).insert({
    empresa_id: d.empresaId, contacto_id: d.contactoId, tipo: d.tipo, registro_id: d.registroId, referencia: d.referencia?.slice(0, 200) ?? null,
    para: limpio(d.para), copias: limpio(d.copias), asunto: d.asunto?.slice(0, 200) ?? null, enviado_por: d.enviadoPor,
  });
  if (error) console.warn(`[correos] no se anotó el envío (¿falta ${MIGRACION_CORREOS}?):`, error.message);
  return !error;
}
