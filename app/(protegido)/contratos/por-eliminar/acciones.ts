"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/contratos/autorizacion";
import { eliminarDatosSensibles, eliminarFichaVencida, eliminarPostulanteVencido } from "@/lib/contratos/retencion";
import { limpiarErrores, limpiarRespaldosHuerfanos, limpiarResumenes } from "@/lib/limpieza/retencion";

type Resultado = { ok: true; mensaje: string } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fallo = (e: unknown): Resultado => ({ ok: false, error: e instanceof Error ? e.message : "No se pudo eliminar." });

function refrescar() {
  revalidatePath("/contratos/por-eliminar");
  revalidatePath("/contratos");
}

export async function eliminarSensiblesAction(personaId: string): Promise<Resultado> {
  const admin = await exigirAdmin();
  try {
    if (!UUID.test(personaId)) throw new Error("Ficha no válida.");
    const r = await eliminarDatosSensibles(personaId, { id: admin.id, nombre: admin.nombre || admin.correo });
    console.info(`[retencion] ${admin.correo} eliminó los datos sensibles de la ficha ${personaId} (${r.archivos} archivos).`);
    refrescar();
    return { ok: true, mensaje: `Se eliminaron ${r.archivos} archivo(s) y los datos bancarios y previsionales.` };
  } catch (e) {
    return fallo(e);
  }
}

export async function eliminarFichaAction(personaId: string): Promise<Resultado> {
  const admin = await exigirAdmin();
  try {
    if (!UUID.test(personaId)) throw new Error("Ficha no válida.");
    await eliminarFichaVencida(personaId);
    console.info(`[retencion] ${admin.correo} eliminó la ficha vencida ${personaId}.`);
    refrescar();
    return { ok: true, mensaje: "Se eliminó la ficha con su carpeta." };
  } catch (e) {
    return fallo(e);
  }
}

export async function eliminarPostulanteAction(id: string): Promise<Resultado> {
  const admin = await exigirAdmin();
  try {
    await eliminarPostulanteVencido(id);
    console.info(`[retencion] ${admin.correo} eliminó la postulación ${id}.`);
    refrescar();
    return { ok: true, mensaje: "Se eliminó la postulación." };
  } catch (e) {
    return fallo(e);
  }
}

/** Limpieza del Core (antes automática): resúmenes diarios viejos o respaldos sueltos de Rendir gastos. */
export async function limpiarAction(parte: string): Promise<Resultado> {
  const admin = await exigirAdmin();
  try {
    if (parte === "resumenes") {
      const n = await limpiarResumenes(false);
      console.info(`[retencion] ${admin.correo} eliminó ${n} resúmenes diarios.`);
      refrescar();
      return { ok: true, mensaje: `Se eliminaron ${n} resúmenes diarios.` };
    }
    if (parte === "respaldos") {
      const r = await limpiarRespaldosHuerfanos(false);
      console.info(`[retencion] ${admin.correo} eliminó ${r.borrados} respaldos sueltos.`);
      refrescar();
      return { ok: true, mensaje: `Se eliminaron ${r.borrados} archivos sueltos.` };
    }
    if (parte === "errores") {
      const n = await limpiarErrores(false);
      console.info(`[retencion] ${admin.correo} eliminó ${n} errores anotados.`);
      refrescar();
      return { ok: true, mensaje: `Se eliminaron ${n} errores anotados.` };
    }
    throw new Error("Limpieza desconocida.");
  } catch (e) {
    return fallo(e);
  }
}
