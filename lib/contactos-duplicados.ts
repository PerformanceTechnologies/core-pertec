import "server-only";
import { supabaseAdmin } from "./supabase-admin";
import { sinTildes, type Contacto } from "./contactos-modelo";

// Contactos repetidos: el mismo cliente o proveedor cargado dos veces («Buk» y «Buk SpA»), casi siempre uno sin RUT que
// vino de Odoo. El RUT es único en la base, así que dos contactos con RUT nunca son el mismo: se busca por el nombre.
//
// Fusionar = todo lo que apunta al repetido pasa al que se queda (leads, cotizaciones, hitos, proyectos, compras,
// solicitudes, correos, personas de contacto), se completan en el que se queda los datos que le faltan, y el repetido se
// ARCHIVA (no se borra: se puede reactivar). Si el repetido ya tiene movimientos contables (facturas, cobros, pagos,
// movimientos del banco, documentos del SII), no se fusiona: esos registros no se reescriben.

/** Lo que se le quita a un nombre para comparar: formas societarias, puntuación y tildes. */
const SOCIETARIAS = new Set(["spa", "sa", "ltda", "limitada", "eirl", "sociedad", "anonima", "y", "cia", "compania", "s", "a"]);

export function nombreBase(razonSocial: string): string[] {
  return sinTildes(razonSocial)
    .replace(/[.,]/g, "")
    .replace(/[^a-z0-9ñ ]/g, " ")
    .split(/\s+/)
    .filter((p) => p && !SOCIETARIAS.has(p));
}

export interface ParDuplicado {
  /** El que se queda: el que tiene RUT (o el más completo). */
  queda: Contacto;
  /** El que se fusiona en el otro y se archiva. */
  repetido: Contacto;
  /** «Mismo nombre» o «Nombre contenido en el otro». */
  motivo: string;
}

const puntaje = (c: Contacto) =>
  (c.rut ? 100 : 0) + [c.giro, c.direccion, c.comuna, c.correoDte, c.correo, c.telefono].filter(Boolean).length + (c.plazoPagoDias !== null ? 1 : 0);

/**
 * Pares probables entre los contactos activos. Solo se proponen pares donde al menos uno NO tiene RUT (dos con RUT son
 * empresas distintas) y el nombre de uno, sin forma societaria, es igual al del otro o está contenido palabra a palabra
 * al comienzo del otro («Chubb Vida» ⊂ «Chubb Seguros de Vida» no; «Buk» ⊂ «Buk SpA» sí).
 */
export function paresDuplicados(contactos: Contacto[]): ParDuplicado[] {
  const activos = contactos.filter((c) => c.activo);
  const base = new Map(activos.map((c) => [c.id, nombreBase(c.razonSocial)]));
  const pares: ParDuplicado[] = [];
  const usados = new Set<string>();
  for (let i = 0; i < activos.length; i++) {
    for (let j = i + 1; j < activos.length; j++) {
      const a = activos[i];
      const b = activos[j];
      if (a.rut && b.rut) continue;
      // Dos personas con el mismo nombre pueden ser gente distinta: solo se comparan empresas.
      if (a.tipoPersona === "persona" || b.tipoPersona === "persona") continue;
      const na = base.get(a.id)!;
      const nb = base.get(b.id)!;
      if (!na.length || !nb.length) continue;
      const [corto, largo] = na.length <= nb.length ? [na, nb] : [nb, na];
      const igual = na.join(" ") === nb.join(" ");
      const prefijo = !igual && corto.every((p, k) => largo[k] === p) && corto.join(" ").length >= 3;
      if (!igual && !prefijo) continue;
      const [queda, repetido] = puntaje(a) >= puntaje(b) ? [a, b] : [b, a];
      if (usados.has(repetido.id)) continue;
      usados.add(repetido.id);
      pares.push({ queda, repetido, motivo: igual ? "Mismo nombre" : "Un nombre contiene al otro" });
    }
  }
  return pares.sort((x, y) => x.queda.razonSocial.localeCompare(y.queda.razonSocial, "es"));
}

// Lo que se mueve al fusionar (tabla, columna) y lo que impide fusionar (registros contables).
const SE_MUEVEN: [string, string][] = [
  ["fin_oportunidades", "cliente_id"],
  ["fin_cotizaciones", "cliente_id"],
  ["fin_hitos", "cliente_id"],
  ["fin_proyectos", "mandante_id"],
  ["fin_compras", "proveedor_id"],
  ["fin_solicitudes_cotizacion", "contacto_id"],
  ["correos_enviados", "contacto_id"],
  ["finanzas_contacto_personas", "contacto_id"],
  ["finanzas_contactos", "empresa_id"],
];
const BLOQUEAN: [string, string, string][] = [
  ["fin_documentos", "contraparte_id", "documentos (facturas, boletas, notas)"],
  ["fin_movimientos", "contacto_id", "movimientos del banco"],
  ["fin_cobros", "cliente_id", "cobros"],
  ["fin_pagos", "proveedor_id", "pagos"],
  ["fin_dte_emisiones", "contraparte_id", "documentos emitidos al SII"],
  ["fin_dte_recibidos", "contraparte_id", "documentos recibidos del SII"],
  ["fin_perfiles", "contacto_id", "perfil financiero"],
];

async function contar(tabla: string, columna: string, id: string): Promise<number> {
  const { count, error } = await supabaseAdmin.from(tabla).select("*", { count: "exact", head: true }).eq(columna, id);
  // Una tabla que aún no existe (SQL sin correr) no tiene nada que mover ni que bloquear.
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") return 0;
    throw new Error(`No se pudo revisar ${tabla}: ${error.message}`);
  }
  return count ?? 0;
}

/** Qué impide fusionar este contacto (vacío = se puede) y cuántos registros se moverían. */
export async function revisarFusion(repetidoId: string): Promise<{ bloqueos: string[]; seMueven: number }> {
  const [bloq, mov] = await Promise.all([
    Promise.all(BLOQUEAN.map(async ([t, c, que]) => ({ n: await contar(t, c, repetidoId), que }))),
    Promise.all(SE_MUEVEN.map(([t, c]) => contar(t, c, repetidoId))),
  ]);
  return { bloqueos: bloq.filter((b) => b.n > 0).map((b) => `${b.n} ${b.que}`), seMueven: mov.reduce((s, n) => s + n, 0) };
}

const CAMPOS_QUE_SE_COMPLETAN = ["rut", "giro", "direccion", "comuna", "ciudad", "correo", "correo_dte", "telefono", "plazo_pago_dias", "sigla"] as const;

/**
 * Fusiona `repetidoId` en `quedaId`. Revisa de nuevo los bloqueos (alguien pudo facturarle entre medio), mueve las
 * referencias, completa los datos vacíos del que se queda con los del repetido y archiva el repetido.
 */
export async function fusionarContactos(quedaId: string, repetidoId: string, quien: string): Promise<{ movidos: number }> {
  if (quedaId === repetidoId) throw new Error("Es el mismo contacto.");
  const { bloqueos } = await revisarFusion(repetidoId);
  if (bloqueos.length) throw new Error(`No se puede fusionar: el repetido ya tiene ${bloqueos.join(", ")}. Esos registros no se reescriben.`);

  const { data: filas, error: e0 } = await supabaseAdmin.from("finanzas_contactos").select("*").in("id", [quedaId, repetidoId]);
  if (e0) throw new Error(`No se pudieron leer los contactos: ${e0.message}`);
  const queda = filas?.find((f) => f.id === quedaId);
  const repetido = filas?.find((f) => f.id === repetidoId);
  if (!queda || !repetido) throw new Error("Uno de los contactos ya no existe.");

  // 1. Las personas del repetido pasan sin ser «principal» (el que se queda ya tiene la suya, si tenía).
  const { error: ep } = await supabaseAdmin.from("finanzas_contacto_personas").update({ principal: false }).eq("contacto_id", repetidoId);
  if (ep) throw new Error(`No se pudieron mover las personas: ${ep.message}`);

  let movidos = 0;
  for (const [tabla, columna] of SE_MUEVEN) {
    const { data, error } = await supabaseAdmin.from(tabla).update({ [columna]: quedaId }).eq(columna, repetidoId).neq("id", quedaId).select("id");
    if (error && error.code !== "42P01" && error.code !== "PGRST205") throw new Error(`No se pudo mover ${tabla}: ${error.message}`);
    movidos += data?.length ?? 0;
  }

  // 2. Mandantes: quien tenía al repetido en su lista, ahora tiene al que se queda.
  const { data: conMandante } = await supabaseAdmin.from("finanzas_contactos").select("id, mandante_ids").contains("mandante_ids", [repetidoId]);
  for (const c of conMandante ?? []) {
    const ids = [...new Set(((c.mandante_ids as string[]) ?? []).map((x) => (x === repetidoId ? quedaId : x)))].filter((x) => x !== c.id);
    await supabaseAdmin.from("finanzas_contactos").update({ mandante_ids: ids }).eq("id", c.id);
  }

  // 3. Los datos que le faltan al que se queda, desde el repetido (el RUT y la sigla son únicos: se sueltan antes).
  const completar: Record<string, unknown> = {};
  for (const campo of CAMPOS_QUE_SE_COMPLETAN) {
    const vacio = queda[campo] === null || queda[campo] === undefined || queda[campo] === "";
    if (vacio && repetido[campo] !== null && repetido[campo] !== undefined && repetido[campo] !== "") completar[campo] = repetido[campo];
  }
  if (queda.es_cliente === false && repetido.es_cliente) completar.es_cliente = true;
  if (queda.es_proveedor === false && repetido.es_proveedor) completar.es_proveedor = true;
  if (queda.es_mandante === false && repetido.es_mandante) completar.es_mandante = true;

  const ahora = new Date().toISOString();
  const soltar: Record<string, unknown> = {};
  if ("rut" in completar) soltar.rut = null;
  if ("sigla" in completar) soltar.sigla = null;
  const { error: ea } = await supabaseAdmin
    .from("finanzas_contactos")
    .update({ ...soltar, activo: false, actualizado_por: quien, actualizado_en: ahora })
    .eq("id", repetidoId);
  if (ea) throw new Error(`No se pudo archivar el repetido: ${ea.message}`);
  if (Object.keys(completar).length) {
    const { error: ec } = await supabaseAdmin.from("finanzas_contactos").update({ ...completar, actualizado_por: quien, actualizado_en: ahora }).eq("id", quedaId);
    if (ec) throw new Error(`Se movió todo, pero no se pudieron completar los datos: ${ec.message}`);
  }
  return { movidos };
}
