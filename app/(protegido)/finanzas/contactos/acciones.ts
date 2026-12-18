"use server";

import { revalidatePath } from "next/cache";
import {
  actualizarContacto,
  actualizarPersona,
  archivarContacto,
  contactoPorRut,
  duenoDeSigla,
  siglasUsadas,
  crearContacto,
  crearPersona,
  eliminarPersona,
  exigirAccesoContactos,
  importarDesdeOdoo,
  obtenerContacto,
  type ResultadoImportacion,
} from "@/lib/contactos";
import { siglaLibre } from "@/lib/contactos-sigla";
import {
  LARGO,
  comunaOficial,
  correoValido,
  empresaRapida,
  esTipoContribuyente,
  nombrePropio,
  rutUsable,
  type DatosContacto,
  type DatosPersona,
} from "@/lib/contactos-modelo";
import { normalizarRut } from "@/lib/contratos/rut";

export type Resultado = { ok: true; id?: string } | { ok: false; error: string };

function fallo(e: unknown): { ok: false; error: string } {
  // Una redirección (la sesión venció: exigirAccesoContactos manda al login) no es un error que
  // mostrar: se deja pasar para que Next lleve a la persona a /ingresar.
  if (typeof e === "object" && e !== null && String((e as { digest?: unknown }).digest ?? "").startsWith("NEXT_REDIRECT")) throw e;
  const error = e instanceof Error ? e.message.replace(/^\[contactos\]\s*/, "") : "Ocurrió un error inesperado.";
  return { ok: false, error };
}

function refrescar(id?: string): void {
  revalidatePath("/finanzas/contactos");
  if (id) revalidatePath(`/finanzas/contactos/${id}`);
}

const texto = (fd: FormData, k: string, max: number) => String(fd.get(k) ?? "").replace(/\s+/g, " ").trim().slice(0, max) || null;

/**
 * Lo mismo, en Nombre Propio: lo que se escribe TODO en mayúscula (o todo en minúscula) se
 * ordena solo («MINERA LOS ANDES SPA» → «Minera los Andes SpA»); lo que ya mezcla se respeta.
 */
const propio = (fd: FormData, k: string, max: number, direccion = false) => {
  const v = texto(fd, k, max);
  return v ? nombrePropio(v, { direccion }) : null;
};

// ---------- Contactos ----------------------------------------------------------

/**
 * Lee y valida el formulario. Lo obligatorio para GUARDAR es poco (razón social, y un RUT válido
 * si se escribió): un contacto a medias sirve igual para encontrarlo. Lo que pide el SII para
 * FACTURAR se avisa en la ficha («Por completar»), no se exige acá. Lo que sí se hace cumplir son
 * los largos del SII y que la comuna sea una comuna de verdad.
 */
function leerContacto(fd: FormData): DatosContacto | string {
  const razonSocial = propio(fd, "razonSocial", 200);
  if (!razonSocial) return "La razón social es obligatoria.";
  if (razonSocial.length > LARGO.razonSocial) return `La razón social no puede pasar de ${LARGO.razonSocial} caracteres (límite del SII).`;

  const tipoContribuyente = esTipoContribuyente(fd.get("tipoContribuyente")) ? (fd.get("tipoContribuyente") as DatosContacto["tipoContribuyente"]) : "primera_categoria";
  const extranjero = tipoContribuyente === "extranjero";

  const rutCrudo = texto(fd, "rut", 20);
  const rut = rutCrudo && !extranjero ? normalizarRut(rutCrudo) : null;
  if (rut && !rutUsable(rut)) return "El RUT no es válido: revisa el dígito verificador.";

  const giro = propio(fd, "giro", 200);
  if (giro && giro.length > LARGO.giro) return `El giro no puede pasar de ${LARGO.giro} caracteres (límite del SII). Usa una versión corta.`;
  const direccion = propio(fd, "direccion", 200, true);
  if (direccion && direccion.length > LARGO.direccion) return `La dirección no puede pasar de ${LARGO.direccion} caracteres (límite del SII).`;

  const comunaEscrita = texto(fd, "comuna", 60);
  const comuna = extranjero ? null : comunaEscrita ? comunaOficial(comunaEscrita) : null;
  if (comunaEscrita && !extranjero && !comuna) return `«${comunaEscrita}» no es una comuna de Chile. Elígela de la lista.`;

  const correoDte = texto(fd, "correoDte", LARGO.correo)?.toLowerCase() ?? null;
  if (correoDte && !correoValido(correoDte)) return "El correo de intercambio DTE no es válido.";
  const correo = texto(fd, "correo", LARGO.correo)?.toLowerCase() ?? null;
  if (correo && !correoValido(correo)) return "El correo no es válido.";

  const plazo = String(fd.get("plazoPagoDias") ?? "");
  const plazoPagoDias = plazo === "" ? null : Number(plazo);
  if (plazoPagoDias !== null && (!Number.isInteger(plazoPagoDias) || plazoPagoDias < 0 || plazoPagoDias > 365)) return "El plazo de pago va de 0 a 365 días.";

  return {
    rut,
    tipoPersona: fd.get("tipoPersona") === "persona" ? "persona" : "empresa",
    razonSocial,
    giro,
    direccion,
    comuna,
    ciudad: propio(fd, "ciudad", LARGO.ciudad),
    pais: extranjero ? propio(fd, "pais", 60) ?? "Extranjero" : "Chile",
    tipoContribuyente,
    correoDte,
    correo,
    telefono: texto(fd, "telefono", LARGO.telefono),
    esCliente: fd.get("esCliente") === "on",
    esProveedor: fd.get("esProveedor") === "on",
    plazoPagoDias,
    notas: String(fd.get("notas") ?? "").trim().slice(0, 4000) || null,
    // Solo una persona es «contacto de» una empresa; el id se comprueba en la acción.
    empresaId: fd.get("tipoPersona") === "persona" && fd.get("esDeEmpresa") === "si" ? texto(fd, "empresaId", 40) : null,
    esMandante: fd.get("esMandante") === "on",
    mandanteIds: fd.get("esMandante") === "on" ? [] : [...new Set(fd.getAll("mandanteIds").map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 20),
    sigla: String(fd.get("sigla") ?? "").normalize("NFD").replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 4) || null,
  };
}

/** La empresa elegida tiene que existir y ser una empresa (y no el mismo contacto). */
async function empresaValida(d: DatosContacto, salvo?: string): Promise<string | null> {
  if (!d.empresaId) return null;
  if (d.empresaId === salvo) return "Un contacto no puede ser contacto de sí mismo.";
  const e = await obtenerContacto(d.empresaId);
  return e && e.tipoPersona === "empresa" ? null : "La empresa elegida ya no existe.";
}

async function siglaLibreDe(sigla: string, salvo?: string): Promise<string | null> {
  const otro = await duenoDeSigla(sigla, salvo);
  return otro ? `La sigla ${sigla} ya es de «${otro}».` : null;
}

async function rutLibre(rut: string | null, salvo?: string): Promise<string | null> {
  if (!rut) return null;
  const otro = await contactoPorRut(rut);
  return otro && otro.id !== salvo ? `Ese RUT ya es de «${otro.razonSocial}».` : null;
}

export async function crearContactoAction(fd: FormData): Promise<Resultado> {
  try {
    const u = await exigirAccesoContactos();
    const d = leerContacto(fd);
    if (typeof d === "string") return { ok: false, error: d };
    const duplicado = (await rutLibre(d.rut)) ?? (await empresaValida(d));
    if (duplicado) return { ok: false, error: duplicado };
    const id = await crearContacto(d, u.correo);
    refrescar(id);
    return { ok: true, id };
  } catch (e) {
    return fallo(e);
  }
}

/**
 * Deja una empresa en la libreta al vuelo, desde el formulario de una persona: solo razón social y,
 * si se sabe, RUT. Devuelve la empresa para que el formulario la elija enseguida. El resto de sus
 * datos se completa después en su ficha.
 */
export async function crearEmpresaRapidaAction(
  razonSocial: string,
  rut: string,
  esCliente: boolean,
  esProveedor: boolean,
): Promise<{ ok: true; empresa: { id: string; razonSocial: string; rut: string | null } } | { ok: false; error: string }> {
  try {
    const u = await exigirAccesoContactos();
    const d = empresaRapida(String(razonSocial ?? ""), String(rut ?? ""), { esCliente: Boolean(esCliente), esProveedor: Boolean(esProveedor) });
    if (typeof d === "string") return { ok: false, error: d };
    const duplicado = await rutLibre(d.rut);
    if (duplicado) return { ok: false, error: duplicado };
    const id = await crearContacto(d, u.correo);
    refrescar(id);
    return { ok: true, empresa: { id, razonSocial: d.razonSocial, rut: d.rut } };
  } catch (e) {
    return fallo(e);
  }
}

export async function actualizarContactoAction(id: string, fd: FormData): Promise<Resultado> {
  try {
    const u = await exigirAccesoContactos();
    const d = leerContacto(fd);
    if (typeof d === "string") return { ok: false, error: d };
    // La sigla propuesta sola que choca con otra se reemplaza por una libre; la escrita a mano avisa.
    if (d.sigla && fd.get("siglaManual") !== "si" && (await duenoDeSigla(d.sigla, id))) {
      const usadas = await siglasUsadas(id);
      d.sigla = usadas ? siglaLibre(d.razonSocial, usadas) : null;
    }
    const duplicado = (await rutLibre(d.rut, id)) ?? (await empresaValida(d, id)) ?? (d.sigla ? await siglaLibreDe(d.sigla, id) : null);
    if (duplicado) return { ok: false, error: duplicado };
    await actualizarContacto(id, d, u.correo);
    refrescar(id);
    return { ok: true, id };
  } catch (e) {
    return fallo(e);
  }
}

export async function archivarContactoAction(id: string, archivar: boolean): Promise<Resultado> {
  try {
    const u = await exigirAccesoContactos();
    await archivarContacto(id, archivar, u.correo);
    refrescar(id);
    return { ok: true };
  } catch (e) {
    return fallo(e);
  }
}

// ---------- Personas de contacto ---------------------------------------------

function leerPersona(fd: FormData): DatosPersona | string {
  const nombre = propio(fd, "nombre", LARGO.persona);
  if (!nombre) return "El nombre es obligatorio.";
  const correo = texto(fd, "correo", LARGO.correo)?.toLowerCase() ?? null;
  if (correo && !correoValido(correo)) return "El correo no es válido.";
  return { nombre, cargo: propio(fd, "cargo", 80), correo, telefono: texto(fd, "telefono", LARGO.telefono), principal: fd.get("principal") === "on" };
}

export async function guardarPersonaAction(contactoId: string, personaId: string | null, fd: FormData): Promise<Resultado> {
  try {
    await exigirAccesoContactos();
    const d = leerPersona(fd);
    if (typeof d === "string") return { ok: false, error: d };
    if (personaId) await actualizarPersona(personaId, contactoId, d);
    else await crearPersona(contactoId, d);
    refrescar(contactoId);
    return { ok: true };
  } catch (e) {
    return fallo(e);
  }
}

export async function eliminarPersonaAction(contactoId: string, personaId: string): Promise<Resultado> {
  try {
    await exigirAccesoContactos();
    await eliminarPersona(personaId, contactoId);
    refrescar(contactoId);
    return { ok: true };
  } catch (e) {
    return fallo(e);
  }
}

// ---------- Odoo -------------------------------------------------------------

/** Solo el administrador: lee todo res.partner de Odoo y agrega lo que falte (ver importarDesdeOdoo). */
export async function importarDesdeOdooAction(): Promise<{ ok: true; resultado: ResultadoImportacion } | { ok: false; error: string }> {
  try {
    const u = await exigirAccesoContactos();
    if (u.rol !== "admin") return { ok: false, error: "Solo el administrador puede traer contactos desde Odoo." };
    const resultado = await importarDesdeOdoo(u.correo);
    refrescar();
    return { ok: true, resultado };
  } catch (e) {
    return fallo(e);
  }
}

// ---------- Contactos repetidos -----------------------------------------------

/** Fusiona un contacto repetido en otro (ver lib/contactos-duplicados.ts). Solo el administrador. */
export async function fusionarContactosAction(quedaId: string, repetidoId: string): Promise<Resultado> {
  try {
    const u = await exigirAccesoContactos();
    if (u.rol !== "admin") return { ok: false, error: "Solo un administrador puede fusionar contactos." };
    const { fusionarContactos } = await import("@/lib/contactos-duplicados");
    await fusionarContactos(quedaId, repetidoId, u.correo);
    refrescar(quedaId);
    revalidatePath("/finanzas/contactos/duplicados");
    return { ok: true, id: quedaId };
  } catch (e) {
    return fallo(e);
  }
}
