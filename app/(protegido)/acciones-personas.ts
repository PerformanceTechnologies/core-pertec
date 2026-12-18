"use server";

import { sesionDeLaPeticion } from "@/lib/sesion-de-la-peticion";
import { supabaseAdmin } from "@/lib/supabase-admin";

export interface PersonaDelCore {
  correo: string;
  nombre: string;
}

/**
 * Las personas activas del Core (sin invitados), para elegir un responsable o un conductor de una lista en vez de
 * escribir el nombre a mano. Solo pide estar con sesión: nombre y correo de los compañeros ya se ven en todo el Core.
 */
export async function listarPersonasAction(): Promise<PersonaDelCore[]> {
  const sesion = await sesionDeLaPeticion();
  if (!sesion?.user?.email) return [];
  const { data, error } = await supabaseAdmin.from("usuarios").select("correo, nombre, tipo").eq("activo", true);
  if (error) return [];
  return (data ?? [])
    .filter((u) => u.tipo !== "invitado" && u.correo)
    .map((u) => ({ correo: String(u.correo).toLowerCase(), nombre: String(u.nombre ?? "").trim() || String(u.correo).split("@")[0] }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}
