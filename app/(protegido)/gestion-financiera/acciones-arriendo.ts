"use server";

import { revalidatePath } from "next/cache";
import { RUTA_FIN, RUTA_LEADS, contextoFinApi, contextoLeadsApi } from "@/lib/fin/datos";
import { contextoArriendoApi, crearRegistro, eliminarBorrador, enlazarLineaConProducto, marcarCobrado, validarRegistro } from "@/lib/fin/arriendo-registros";
import { avisarDevolucion, contextoParaAvisarApi } from "@/lib/fin/arriendo-devolucion-aviso";
import type { TipoRegistro } from "@/lib/fin/arriendo-registros-modelo";
import { cambiarFechasArriendo, extenderArriendo } from "@/lib/fin/arriendo-plazo";
import { ajustarExtension, cotizarExtension } from "@/lib/fin/arriendo-extension-cotizacion";

// Entrega y devolución de arriendos. Cada acción vuelve a comprobar quién es: se pueden invocar directo por HTTP.
// Pueden Gestión financiera, Leads o Inventario (ver contextoArriendoApi).

export type ResultadoArriendo = { ok: true; id?: string; cerrado?: boolean; mensaje?: string } | { ok: false; error: string };

const UUID = /^[0-9a-f-]{36}$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function fallo(e: unknown): ResultadoArriendo {
  return { ok: false, error: e instanceof Error ? e.message.replace(/^\[(fin|inventario)\]\s*/, "") : "Ocurrió un error inesperado." };
}
function refrescar() {
  revalidatePath(RUTA_FIN, "layout");
  revalidatePath(RUTA_LEADS, "layout");
  revalidatePath("/inventario", "layout");
}
const numero = (v: unknown) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};

/**
 * Crea el registro (en borrador) y, si `validar` viene marcado, lo valida de inmediato. El formulario manda las líneas como JSON:
 * entrega → [{ productoId, cantidad }], devolución → [{ productoId, ok, danado, noDevuelto, nota }].
 */
export async function crearRegistroArriendoAction(hitoId: string, tipo: TipoRegistro, fd: FormData): Promise<ResultadoArriendo> {
  try {
    const ctx = await contextoArriendoApi();
    if (!ctx) return { ok: false, error: "No autorizado." };
    if (!UUID.test(hitoId) || (tipo !== "entrega" && tipo !== "devolucion")) return { ok: false, error: "Hito inválido." };
    const fecha = String(fd.get("fecha") ?? "");
    if (!FECHA.test(fecha)) return { ok: false, error: "Elige la fecha." };
    const sinMovimiento = tipo === "entrega" && fd.get("sinMovimiento") === "1";
    const almacenId = String(fd.get("almacenId") ?? "");
    if (!UUID.test(almacenId) && !sinMovimiento) return { ok: false, error: "Elige la bodega." };
    let crudas: unknown;
    try { crudas = JSON.parse(String(fd.get("lineas") ?? "[]")); } catch { return { ok: false, error: "Las líneas no se entendieron." }; }
    if (!Array.isArray(crudas)) return { ok: false, error: "Las líneas no se entendieron." };
    const lineas = crudas.filter((l): l is Record<string, unknown> => typeof l === "object" && l !== null && UUID.test(String((l as Record<string, unknown>).productoId ?? "")));
    const detalle = String(fd.get("detalle") ?? "").trim().slice(0, 4000) || null;
    const id = await crearRegistro(ctx, hitoId, tipo, {
      fecha, detalle, sinMovimiento, almacenId: UUID.test(almacenId) ? almacenId : null,
      guiaDespacho: String(fd.get("guiaDespacho") ?? "").trim().slice(0, 40) || null,
      entrega: tipo === "entrega" ? lineas.map((l) => ({ productoId: String(l.productoId), cantidad: numero(l.cantidad) })) : undefined,
      devolucion: tipo === "devolucion"
        ? lineas.map((l) => ({ productoId: String(l.productoId), ok: numero(l.ok || 0), danado: numero(l.danado || 0), noDevuelto: numero(l.noDevuelto || 0), nota: String(l.nota ?? "").trim().slice(0, 300) || null }))
        : undefined,
    });
    refrescar();
    return { ok: true, id };
  } catch (e) {
    return fallo(e);
  }
}

/** Valida el registro: mueve el inventario y actualiza el hito. */
export async function validarRegistroArriendoAction(registroId: string): Promise<ResultadoArriendo> {
  try {
    const ctx = await contextoArriendoApi();
    if (!ctx) return { ok: false, error: "No autorizado." };
    if (!UUID.test(registroId)) return { ok: false, error: "Registro inválido." };
    const r = await validarRegistro(ctx, registroId);
    refrescar();
    return { ok: true, cerrado: r.cerrado };
  } catch (e) {
    return fallo(e);
  }
}

export async function eliminarRegistroArriendoAction(registroId: string): Promise<ResultadoArriendo> {
  try {
    const ctx = await contextoArriendoApi();
    if (!ctx) return { ok: false, error: "No autorizado." };
    if (!UUID.test(registroId)) return { ok: false, error: "Registro inválido." };
    await eliminarBorrador(ctx, registroId);
    refrescar();
    return { ok: true };
  } catch (e) {
    return fallo(e);
  }
}

export async function marcarCobradoArriendoAction(lineaId: string, cobrado: boolean): Promise<ResultadoArriendo> {
  try {
    const ctx = await contextoArriendoApi();
    if (!ctx) return { ok: false, error: "No autorizado." };
    if (!UUID.test(lineaId)) return { ok: false, error: "Línea inválida." };
    await marcarCobrado(ctx, lineaId, cobrado);
    refrescar();
    return { ok: true };
  } catch (e) {
    return fallo(e);
  }
}

/** Enlaza una línea de una cotización de arriendo aceptada con un producto del inventario. */
export async function enlazarProductoLineaAction(lineaId: string, productoId: string): Promise<ResultadoArriendo> {
  try {
    const ctx = await contextoArriendoApi();
    if (!ctx) return { ok: false, error: "No autorizado." };
    if (!UUID.test(lineaId) || !UUID.test(productoId)) return { ok: false, error: "Línea o producto inválidos." };
    await enlazarLineaConProducto(ctx, lineaId, productoId);
    refrescar();
    return { ok: true };
  } catch (e) {
    return fallo(e);
  }
}

/**
 * Avisa a bodega que los equipos de un arriendo se van a devolver (fecha estimada y nota). Pueden Ventas y Finanzas; le llega a
 * los administradores de inventario por la campana, Mi Día y correo.
 */
export async function avisarDevolucionArriendoAction(hitoId: string, fd: FormData): Promise<ResultadoArriendo> {
  try {
    const ctx = await contextoParaAvisarApi();
    if (!ctx) return { ok: false, error: "No autorizado." };
    if (!UUID.test(hitoId)) return { ok: false, error: "Hito inválido." };
    const fecha = String(fd.get("fecha") ?? "");
    if (!FECHA.test(fecha)) return { ok: false, error: "Elige la fecha en que se devuelven los equipos." };
    const r = await avisarDevolucion(ctx, hitoId, { fecha, nota: String(fd.get("nota") ?? "").trim().slice(0, 600) || null });
    refrescar();
    const falla = r.correosFallidos.length;
    return { ok: true, mensaje: `Aviso enviado a ${r.destinatarios.length} ${r.destinatarios.length === 1 ? "persona" : "personas"} de inventario (campana y Mi Día)${falla ? `; el correo no llegó a ${falla}` : " y por correo"}.` };
  } catch (e) {
    return fallo(e);
  }
}

/** Corrige a mano el inicio y el término del arriendo. Pueden los mismos que registran la entrega y la devolución. */
export async function cambiarFechasArriendoAction(hitoId: string, fd: FormData): Promise<ResultadoArriendo> {
  try {
    const ctx = await contextoArriendoApi();
    if (!ctx) return { ok: false, error: "No autorizado." };
    if (!UUID.test(hitoId)) return { ok: false, error: "Hito inválido." };
    const desde = String(fd.get("desde") ?? "");
    const hasta = String(fd.get("hasta") ?? "");
    if ((desde && !FECHA.test(desde)) || (hasta && !FECHA.test(hasta))) return { ok: false, error: "Las fechas no se entendieron." };
    await cambiarFechasArriendo(ctx, hitoId, desde || null, hasta || null);
    refrescar();
    return { ok: true, mensaje: "Fechas guardadas." };
  } catch (e) {
    return fallo(e);
  }
}

/** Extiende el arriendo con un hito de cobro por el período extra. Solo Gestión financiera y Leads: crea algo que se factura. */
export async function extenderArriendoAction(hitoId: string, fd: FormData): Promise<ResultadoArriendo> {
  try {
    const ctx = (await contextoFinApi()) ?? (await contextoLeadsApi());
    if (!ctx) return { ok: false, error: "Solo Ventas o Finanzas pueden extender un arriendo." };
    if (!UUID.test(hitoId)) return { ok: false, error: "Hito inválido." };
    const hasta = String(fd.get("hasta") ?? "");
    if (!FECHA.test(hasta)) return { ok: false, error: "Elige hasta cuándo se extiende." };
    const neto = Math.round(numero(String(fd.get("neto") ?? "").replace(/\./g, "")));
    const nota = String(fd.get("nota") ?? "").replace(/\s+/g, " ").trim().slice(0, 120) || null;
    const { id, codigo } = await extenderArriendo(ctx, hitoId, hasta, neto, nota);
    refrescar();
    return { ok: true, id, mensaje: `Arriendo extendido: se creó el hito ${codigo}.` };
  } catch (e) {
    return fallo(e);
  }
}

/** Crea la cotización (borrador) de una extensión, para mandársela al cliente. Si ya hay una vigente, devuelve esa. */
export async function cotizarExtensionAction(hitoId: string): Promise<ResultadoArriendo> {
  try {
    const ctx = await contextoLeadsApi();
    if (!ctx) return { ok: false, error: "Solo Leads puede cotizar una extensión." };
    if (!UUID.test(hitoId)) return { ok: false, error: "Hito inválido." };
    const r = await cotizarExtension(ctx, hitoId);
    refrescar();
    return { ok: true, id: r.id, mensaje: r.existente ? `Ya existe la cotización ${r.numero}.` : `Se creó la cotización ${r.numero} de la extensión.` };
  } catch (e) {
    return fallo(e);
  }
}

/** Cambia el término y el monto de una extensión ya creada (por ejemplo, el cliente devolvió antes). */
export async function ajustarExtensionAction(hitoId: string, fd: FormData): Promise<ResultadoArriendo> {
  try {
    const ctx = (await contextoFinApi()) ?? (await contextoLeadsApi());
    if (!ctx) return { ok: false, error: "Solo Ventas o Finanzas pueden ajustar una extensión." };
    if (!UUID.test(hitoId)) return { ok: false, error: "Hito inválido." };
    const hasta = String(fd.get("hasta") ?? "");
    const desde = String(fd.get("desde") ?? "");
    if (!FECHA.test(hasta)) return { ok: false, error: "Elige hasta cuándo dura la extensión." };
    if (desde && !FECHA.test(desde)) return { ok: false, error: "La fecha de inicio no se entendió." };
    const neto = Math.round(numero(String(fd.get("neto") ?? "").replace(/\./g, "")));
    const { aviso } = await ajustarExtension(ctx, hitoId, desde || null, hasta, neto);
    refrescar();
    return { ok: true, id: hitoId, mensaje: `Extensión ajustada.${aviso ? ` ${aviso}` : ""}` };
  } catch (e) {
    return fallo(e);
  }
}
