"use server";

import { revalidatePath } from "next/cache";
import { RUTA_FIN, contextoFin, type ContextoFin } from "@/lib/fin/datos";
import { guardarHonorario, ligarExactas, traerHonorarios, type Resultado } from "@/lib/fin/honorarios";

// Las boletas de honorarios traen nombre y RUT de personas: todo acá es solo de la administración.

const uuid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/.test(v) ? v : null);

async function conAdmin(hacer: (ctx: ContextoFin) => Promise<Resultado>): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    if (ctx.usuario.rol !== "admin") return { ok: false, error: "Solo el administrador del Core." };
    const r = await hacer(ctx);
    revalidatePath("/finanzas/facturacion");
    revalidatePath(RUTA_FIN, "layout");
    return r;
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.replace(/^\[[^\]]+\]\s*/, "") : "Ocurrió un error inesperado." };
  }
}

export async function traerHonorariosAction(anio: number): Promise<Resultado> {
  return conAdmin(async (ctx) => {
    const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());
    if (!Number.isInteger(anio) || anio < 2020 || anio > Number(hoy.slice(0, 4))) return { ok: false, error: "Año inválido." };
    return traerHonorarios(ctx, anio, hoy);
  });
}

export async function guardarHonorarioAction(id: string, fd: FormData): Promise<Resultado> {
  return conAdmin(async (ctx) => {
    if (!uuid(id)) return { ok: false, error: "Boleta inválida." };
    const pago = String(fd.get("pago") ?? "").slice(0, 200) || null;
    return guardarHonorario(ctx, id, { proyectoId: uuid(fd.get("proyectoId")), subcategoriaId: uuid(fd.get("subcategoriaId")), pago });
  });
}

export async function ligarExactasAction(fd: FormData): Promise<Resultado> {
  return conAdmin(async (ctx) => {
    const ids = fd.getAll("id").map(uuid).filter((x): x is string => Boolean(x)).slice(0, 500);
    const proyectoId = uuid(fd.get("proyectoId"));
    const subcategoriaId = uuid(fd.get("subcategoriaId"));
    if (!proyectoId || !subcategoriaId) return { ok: false, error: "Elige el proyecto y el tipo de gasto." };
    return ligarExactas(ctx, ids, { proyectoId, subcategoriaId });
  });
}
