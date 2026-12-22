import "server-only";
import { siglaLibre } from "@/lib/contactos-sigla";
import { redirect } from "next/navigation";
import { supabaseAdmin } from "./supabase-admin";
import { exigirAccesoApp, puedeVerApp } from "./autorizacion";
import { usuarioPuedeVerSubpanelFinanzas } from "./finanzas-subpaneles-usuario";
import type { UsuarioConAcceso } from "./tipos";
import { odooSearchRead } from "./odoo/cliente";
import { rutsDeFactores } from "./fin/dte/factores-contactos";
import { normalizarRut } from "./contratos/rut";
import {
  SLUG_SUBPANEL_CONTACTOS,
  CAMPOS_ODOO,
  contactosDesdeOdoo,
  type Contacto,
  type ContactoConPersonas,
  type DatosContacto,
  type DatosPersona,
  type FilaOdoo,
  type Persona,
} from "./contactos-modelo";

// -----------------------------------------------------------------------------
//  Capa de datos de Contactos (solo servidor). Lee y escribe las tablas
//  finanzas_contactos y finanzas_contacto_personas. Las reglas puras (qué falta
//  para facturar, cómo se traduce Odoo) viven en contactos-modelo.
// -----------------------------------------------------------------------------

/**
 * Contactos es un subpanel de Finanzas: hace falta la app «finanzas» y, salvo el admin, el permiso
 * fino del subpanel (ver lib/finanzas-subpaneles-usuario.ts). Sin permiso, de vuelta a Finanzas.
 */
export async function exigirAccesoContactos(): Promise<UsuarioConAcceso> {
  const usuario = await exigirAccesoApp("finanzas");
  if (usuario.rol !== "admin" && !(await usuarioPuedeVerSubpanelFinanzas(usuario.id, SLUG_SUBPANEL_CONTACTOS))) {
    redirect("/finanzas");
  }
  return usuario;
}

/**
 * ¿Puede esta persona crear contactos? La misma regla que exigirAccesoContactos, pero devolviendo un booleano: sirve para
 * decidir si ofrecerle el botón «Crear proveedor» sin arriesgar que la acción la saque de la pantalla en que está.
 */
export async function puedeGestionarContactos(usuario: UsuarioConAcceso): Promise<boolean> {
  if (!(await puedeVerApp(usuario, "finanzas"))) return false;
  return usuario.rol === "admin" || (await usuarioPuedeVerSubpanelFinanzas(usuario.id, SLUG_SUBPANEL_CONTACTOS));
}

const T = { contactos: "finanzas_contactos", personas: "finanzas_contacto_personas" } as const;

/** El error es porque la base aún no tiene las columnas nuevas (SQL sin correr o caché de esquema vieja). */
const faltaColumna = (e: { message: string; code?: string }) =>
  (e.code === "PGRST204" || e.code === "42703") && /es_mandante|mandante_ids|sigla/.test(e.message);

function revienta(que: string, error: { message: string; code?: string } | null): void {
  if (!error) return;
  if (error.code === "23505" && /rut/i.test(error.message)) throw new Error("[contactos] Ya existe un contacto con ese RUT.");
  throw new Error(`[contactos] No se pudo ${que}: ${error.message}`);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const aContacto = (r: any): Contacto => ({
  id: r.id, rut: r.rut, tipoPersona: r.tipo_persona, razonSocial: r.razon_social, giro: r.giro,
  direccion: r.direccion, comuna: r.comuna, ciudad: r.ciudad, pais: r.pais, tipoContribuyente: r.tipo_contribuyente,
  correoDte: r.correo_dte, correo: r.correo, telefono: r.telefono, esCliente: r.es_cliente, esProveedor: r.es_proveedor,
  plazoPagoDias: r.plazo_pago_dias, notas: r.notas, empresaId: r.empresa_id ?? null, esMandante: r.es_mandante ?? false, mandanteIds: r.mandante_ids ?? [], sigla: r.sigla ?? null, activo: r.activo, odooId: r.odoo_id, odooIds: r.odoo_ids ?? [],
  creadoPor: r.creado_por, actualizadoPor: r.actualizado_por, creadoEn: r.creado_en, actualizadoEn: r.actualizado_en,
});
const aPersona = (r: any): Persona => ({
  id: r.id, contactoId: r.contacto_id, nombre: r.nombre, cargo: r.cargo, correo: r.correo, telefono: r.telefono, principal: r.principal,
});
/* eslint-enable @typescript-eslint/no-explicit-any */

const aFila = (d: DatosContacto) => ({
  // La empresa solo se escribe si viene: lo que trae Odoo no la tiene y no debe borrarla.
  ...("empresaId" in d ? { empresa_id: d.tipoPersona === "persona" ? d.empresaId ?? null : null } : {}),
  ...(d.esMandante !== undefined ? { es_mandante: d.esMandante } : {}),
  ...(d.mandanteIds !== undefined ? { mandante_ids: d.mandanteIds } : {}),
  ...(d.sigla ? { sigla: d.sigla } : {}),
  rut: d.rut, tipo_persona: d.tipoPersona, razon_social: d.razonSocial, giro: d.giro, direccion: d.direccion,
  comuna: d.comuna, ciudad: d.ciudad, pais: d.pais, tipo_contribuyente: d.tipoContribuyente, correo_dte: d.correoDte,
  correo: d.correo, telefono: d.telefono, es_cliente: d.esCliente, es_proveedor: d.esProveedor,
  plazo_pago_dias: d.plazoPagoDias, notas: d.notas,
});

// ---------- Contactos ----------------------------------------------------------

export async function listarContactos(): Promise<(Contacto & { personas: number })[]> {
  const [{ data, error }, personas] = await Promise.all([
    supabaseAdmin.from(T.contactos).select("*").order("razon_social"),
    supabaseAdmin.from(T.personas).select("contacto_id"),
  ]);
  revienta("listar los contactos", error);
  revienta("contar las personas", personas.error);
  const cuenta = new Map<string, number>();
  for (const p of personas.data ?? []) cuenta.set(p.contacto_id, (cuenta.get(p.contacto_id) ?? 0) + 1);
  const filas = data ?? [];
  // Los que aún no tienen sigla (anteriores al SQL 0004) la reciben ahora, una sola vez.
  if (filas.length && "sigla" in filas[0]) {
    const usadas = new Set(filas.map((r) => r.sigla).filter(Boolean) as string[]);
    for (const r of filas.filter((x) => !x.sigla)) {
      const s = siglaLibre(r.razon_social ?? "", usadas);
      const { error: e } = await supabaseAdmin.from(T.contactos).update({ sigla: s }).eq("id", r.id).is("sigla", null);
      if (!e) {
        usadas.add(s);
        r.sigla = s;
      }
    }
  }
  const factores = await rutsDeFactores().catch(() => new Set<string>());
  return filas.map((r) => ({ ...aContacto(r), esFactor: Boolean(r.rut) && factores.has(normalizarRut(r.rut)), personas: cuenta.get(r.id) ?? 0 }));
}

export async function obtenerContacto(id: string): Promise<ContactoConPersonas | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [{ data, error }, personas] = await Promise.all([
    supabaseAdmin.from(T.contactos).select("*").eq("id", id).maybeSingle(),
    supabaseAdmin.from(T.personas).select("*").eq("contacto_id", id).order("principal", { ascending: false }).order("nombre"),
  ]);
  revienta("leer el contacto", error);
  revienta("leer las personas", personas.error);
  // Si aún no tiene sigla (anterior al SQL 0004), se le pone ahora.
  if (data && "sigla" in data && !data.sigla) {
    const usadas = await siglasUsadas(id);
    if (usadas) {
      const s = siglaLibre(data.razon_social ?? "", usadas);
      const { error: e } = await supabaseAdmin.from(T.contactos).update({ sigla: s }).eq("id", id).is("sigla", null);
      if (!e) data.sigla = s;
    }
  }
  const factores = data?.rut ? await rutsDeFactores().catch(() => new Set<string>()) : new Set<string>();
  return data ? { ...aContacto(data), esFactor: Boolean(data.rut) && factores.has(normalizarRut(data.rut)), personas: (personas.data ?? []).map(aPersona) } : null;
}

/** El contacto que ya tiene ese RUT, para avisar antes de duplicarlo. */
export async function contactoPorRut(rut: string): Promise<{ id: string; razonSocial: string } | null> {
  const { data, error } = await supabaseAdmin.from(T.contactos).select("id, razon_social").eq("rut", rut).maybeSingle();
  revienta("buscar el RUT", error);
  return data ? { id: data.id, razonSocial: data.razon_social } : null;
}

/** Las siglas ya tomadas (null si la columna aún no existe). */
export async function siglasUsadas(salvo?: string): Promise<Set<string> | null> {
  const { data, error } = await supabaseAdmin.from(T.contactos).select("id, sigla").not("sigla", "is", null);
  if (error) return null;
  return new Set((data ?? []).filter((r) => r.id !== salvo).map((r) => r.sigla as string));
}

/** ¿Esa sigla ya es de otro contacto? Devuelve su nombre. */
export async function duenoDeSigla(sigla: string, salvo?: string): Promise<string | null> {
  const { data } = await supabaseAdmin.from(T.contactos).select("id, razon_social").eq("sigla", sigla).maybeSingle();
  return data && data.id !== salvo ? (data.razon_social as string) : null;
}

export async function crearContacto(d: DatosContacto, quien: string): Promise<string> {
  const usadas = await siglasUsadas();
  const fila = { ...aFila(d), creado_por: quien, actualizado_por: quien };
  const conSigla = usadas ? { ...fila, sigla: d.sigla && !usadas.has(d.sigla) ? d.sigla : siglaLibre(d.razonSocial, usadas) } : fila;
  let { data, error } = await supabaseAdmin.from(T.contactos).insert(conSigla).select("id").single();
  // Sin el SQL 0004 corrido, se crea igual (sin mandante ni sigla).
  if (error && faltaColumna(error)) {
    const { es_mandante: _a, mandante_ids: _b, sigla: _c, ...resto } = conSigla as Record<string, unknown>;
    void _a; void _b; void _c;
    ({ data, error } = await supabaseAdmin.from(T.contactos).insert(resto).select("id").single());
  }
  revienta("crear el contacto", error);
  return data!.id as string;
}

export async function actualizarContacto(id: string, d: DatosContacto, quien: string): Promise<void> {
  const fila: Record<string, unknown> = { ...aFila(d), actualizado_por: quien, actualizado_en: new Date().toISOString() };
  let { error } = await supabaseAdmin.from(T.contactos).update(fila).eq("id", id);
  if (error && faltaColumna(error)) {
    delete fila.es_mandante; delete fila.mandante_ids; delete fila.sigla;
    ({ error } = await supabaseAdmin.from(T.contactos).update(fila).eq("id", id));
  }
  if (error?.code === "23505" && /sigla/i.test(error.message)) throw new Error("[contactos] Esa sigla ya es de otro contacto.");
  revienta("guardar el contacto", error);
}

/** Archivar no borra: el contacto sale de las listas pero sus datos quedan (y vuelve con un clic). */
export async function archivarContacto(id: string, archivar: boolean, quien: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from(T.contactos)
    .update({ activo: !archivar, actualizado_por: quien, actualizado_en: new Date().toISOString() })
    .eq("id", id);
  revienta(archivar ? "archivar el contacto" : "reactivar el contacto", error);
}

// ---------- Personas de contacto ---------------------------------------------

const aFilaPersona = (d: DatosPersona) => ({ nombre: d.nombre, cargo: d.cargo, correo: d.correo, telefono: d.telefono, principal: d.principal });

/** Solo una persona es el «Atención A:» de la factura: marcar una desmarca a las demás. */
async function soltarPrincipal(contactoId: string, salvo?: string): Promise<void> {
  let q = supabaseAdmin.from(T.personas).update({ principal: false }).eq("contacto_id", contactoId);
  if (salvo) q = q.neq("id", salvo);
  const { error } = await q;
  revienta("cambiar el contacto principal", error);
}

export async function crearPersona(contactoId: string, d: DatosPersona): Promise<void> {
  if (d.principal) await soltarPrincipal(contactoId);
  const { count } = await supabaseAdmin.from(T.personas).select("id", { count: "exact", head: true }).eq("contacto_id", contactoId);
  const { error } = await supabaseAdmin.from(T.personas).insert({ contacto_id: contactoId, ...aFilaPersona({ ...d, principal: d.principal || !count }) });
  revienta("agregar la persona", error);
}

export async function actualizarPersona(id: string, contactoId: string, d: DatosPersona): Promise<void> {
  if (d.principal) await soltarPrincipal(contactoId, id);
  const { error } = await supabaseAdmin.from(T.personas).update(aFilaPersona(d)).eq("id", id).eq("contacto_id", contactoId);
  revienta("guardar la persona", error);
}

export async function eliminarPersona(id: string, contactoId: string): Promise<void> {
  const { error } = await supabaseAdmin.from(T.personas).delete().eq("id", id).eq("contacto_id", contactoId);
  revienta("quitar la persona", error);
}

// ---------- Importar desde Odoo ------------------------------------------------

export interface ResultadoImportacion {
  leidos: number;
  nuevos: number;
  yaEstaban: number;
  personasNuevas: number;
  omitidos: number;
}

/**
 * Trae los contactos de Odoo (res.partner) que todavía no están en el Core.
 *
 * Solo AGREGA: un contacto que ya existe —por su RUT o porque alguna de sus fichas de Odoo ya se
 * importó— no se toca, aunque en Odoo haya cambiado, porque acá pudieron haberlo corregido. Así se
 * puede correr las veces que haga falta. A los que ya estaban solo se les suman las personas de
 * contacto nuevas. En Odoo solo se lee.
 */
export async function importarDesdeOdoo(quien: string): Promise<ResultadoImportacion> {
  const [filas, empresas] = await Promise.all([
    odooSearchRead<FilaOdoo>("res.partner", [["active", "in", [true, false]]], CAMPOS_ODOO as string[], { order: "id asc" }),
    odooSearchRead<{ partner_id: [number, string] }>("res.company", [], ["partner_id"]),
  ]);
  const { contactos, omitidos } = contactosDesdeOdoo(filas, empresas.map((e) => e.partner_id[0]));

  const [existentes, personas] = await Promise.all([
    supabaseAdmin.from(T.contactos).select("id, rut, odoo_id, odoo_ids"),
    supabaseAdmin.from(T.personas).select("odoo_id").not("odoo_id", "is", null),
  ]);
  revienta("leer los contactos existentes", existentes.error);
  revienta("leer las personas existentes", personas.error);
  const porRut = new Map<string, string>();
  const porOdoo = new Map<number, string>();
  for (const e of existentes.data ?? []) {
    if (e.rut) porRut.set(e.rut, e.id);
    for (const o of [e.odoo_id, ...(e.odoo_ids ?? [])]) if (o) porOdoo.set(o, e.id);
  }
  const personasYaImportadas = new Set((personas.data ?? []).map((p) => p.odoo_id as number));

  let nuevos = 0;
  let yaEstaban = 0;
  let personasNuevas = 0;
  for (const c of contactos) {
    let id = (c.rut && porRut.get(c.rut)) || c.odooIds.map((o) => porOdoo.get(o)).find(Boolean) || null;
    const yaEstaba = Boolean(id);
    if (yaEstaba) yaEstaban++;
    else {
      const { data, error } = await supabaseAdmin
        .from(T.contactos)
        .insert({ ...aFila(c), odoo_id: c.odooId, odoo_ids: c.odooIds, creado_por: "Importado desde Odoo", actualizado_por: quien })
        .select("id")
        .single();
      revienta(`importar «${c.razonSocial}»`, error);
      id = data!.id as string;
      nuevos++;
    }
    const faltan = c.personas.filter((p) => !personasYaImportadas.has(p.odooId));
    if (faltan.length) {
      const { error } = await supabaseAdmin.from(T.personas).insert(
        // A un contacto que ya estaba no se le cambia su «Atención A:».
        faltan.map((p) => ({ contacto_id: id, odoo_id: p.odooId, ...aFilaPersona({ ...p, principal: p.principal && !yaEstaba }) })),
      );
      revienta(`importar las personas de «${c.razonSocial}»`, error);
      personasNuevas += faltan.length;
    }
  }
  return { leidos: filas.length, nuevos, yaEstaban, personasNuevas, omitidos: omitidos.length };
}
