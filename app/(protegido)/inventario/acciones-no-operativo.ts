"use server";

import { revalidatePath } from "next/cache";
import { exigirAccesoApp } from "@/lib/autorizacion";
import { repararNoOperativo } from "@/lib/inventario-no-operativo";

const UUID = /^[0-9a-f-]{36}$/;

/** «Reparado»: unidades de la ubicación «No operativo» vuelven al stock de su bodega. */
export async function repararNoOperativoAction(productoId: string, almacenId: string, cantidad: number): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const usuario = await exigirAccesoApp("inventario");
    if (!UUID.test(productoId) || !UUID.test(almacenId)) return { ok: false, error: "Producto o bodega inválidos." };
    await repararNoOperativo({ productoId, almacenId, cantidad: Number(cantidad), creadoPor: usuario.correo });
    revalidatePath("/inventario", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.replace(/^\[inventario\]\s*/, "") : "Ocurrió un error inesperado." };
  }
}
