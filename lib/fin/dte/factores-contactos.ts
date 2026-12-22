import "server-only";
import { supabaseAdmin } from "../../supabase-admin";
import { normalizarRut } from "../../contratos/rut";

// -----------------------------------------------------------------------------
//  Los factores (empresas de factoring) y Contactos.
//
//  El contacto es la fuente de verdad: al crear un factor se elige un contacto y, desde entonces, la cesión usa SIEMPRE los
//  datos actuales de ese contacto (razón social, dirección, correo). El enlace es el RUT: no hace falta una columna nueva.
//  Un contacto con un factor activo con su RUT sale marcado «Empresa de factoring» en Contactos.
// -----------------------------------------------------------------------------

/* eslint-disable @typescript-eslint/no-explicit-any */

const clave = (rut: string | null | undefined) => (rut ? normalizarRut(rut) : "");

/** Un contacto elegible como factor (empresas activas), con lo que la cesión necesita. */
export interface ContactoFactor {
  id: string;
  nombre: string;
  rut: string | null;
  direccion: string | null;
  correo: string | null;
}

/** Dirección + comuna, sin repetir la comuna si la dirección ya la trae («Calle 123, Las Condes» + «Las Condes»). */
const direccionDe = (c: { direccion: string | null; comuna: string | null }) => {
  const plano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const dir = (c.direccion ?? "").trim();
  const comuna = (c.comuna ?? "").trim();
  const yaLaTrae = comuna && plano(dir).includes(plano(comuna));
  return [dir, yaLaTrae ? "" : comuna].filter(Boolean).join(", ").slice(0, 70) || null;
};
const correoDe = (c: { correo_dte: string | null; correo: string | null }) => (c.correo_dte || c.correo || "").trim() || null;

export async function contactosParaFactor(): Promise<ContactoFactor[]> {
  const { data } = await supabaseAdmin
    .from("finanzas_contactos")
    .select("id, razon_social, rut, direccion, comuna, correo_dte, correo, tipo_persona")
    .eq("activo", true)
    .order("razon_social")
    .limit(10000);
  return ((data ?? []) as any[])
    .filter((c) => c.tipo_persona !== "persona" && c.rut)
    .map((c) => ({ id: c.id, nombre: c.razon_social, rut: c.rut, direccion: direccionDe(c), correo: correoDe(c) }));
}

export interface DatosFactor {
  nombre: string;
  rut: string | null;
  direccion: string | null;
  correo: string | null;
  /** Los datos vienen del contacto con ese RUT (si no, son los guardados en el factor). */
  desdeContacto: boolean;
}

/** Los datos con que se cede a cada factor de la empresa: los del contacto con su RUT si existe; si no, los del factor. */
export async function datosActualesDeFactores(empresaId: string): Promise<Map<string, DatosFactor>> {
  const { data: fs } = await supabaseAdmin.from("fin_factores").select("id, nombre, rut, direccion, correo").eq("empresa_id", empresaId);
  const factores = (fs ?? []) as any[];
  const ruts = [...new Set(factores.map((f) => clave(f.rut)).filter(Boolean))];
  const { data: cs } = ruts.length
    ? await supabaseAdmin.from("finanzas_contactos").select("razon_social, rut, direccion, comuna, correo_dte, correo, activo").in("rut", ruts)
    : { data: [] };
  const porRut = new Map<string, any>();
  for (const c of (cs ?? []) as any[]) if (c.activo !== false) porRut.set(clave(c.rut), c);
  const salida = new Map<string, DatosFactor>();
  for (const f of factores) {
    const c = porRut.get(clave(f.rut));
    salida.set(
      f.id,
      c
        ? { nombre: c.razon_social || f.nombre, rut: clave(c.rut), direccion: direccionDe(c) ?? f.direccion ?? null, correo: correoDe(c) ?? f.correo ?? null, desdeContacto: true }
        : { nombre: f.nombre, rut: f.rut ?? null, direccion: f.direccion ?? null, correo: f.correo ?? null, desdeContacto: false },
    );
  }
  return salida;
}

/** Los RUT con un factor activo (en cualquier empresa): sirve para marcar «Empresa de factoring» en Contactos. */
export async function rutsDeFactores(): Promise<Set<string>> {
  const { data } = await supabaseAdmin.from("fin_factores").select("rut").eq("activo", true);
  return new Set(((data ?? []) as any[]).map((f) => clave(f.rut)).filter(Boolean));
}
