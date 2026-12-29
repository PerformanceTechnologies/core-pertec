"use server";

import { datosDivision, guardarDivision, quitarDivision, type DatosDivision, type PedidoLinea } from "@/lib/fin/dividir";
import { revalidatePath } from "next/cache";
import { enlaceTemporal } from "@/lib/archivos/almacen";
import { supabaseAdmin } from "@/lib/supabase-admin";
import {
  RUTA_FIN,
  auditar,
  cargarVista,
  clasificacionHeredada,
  conciliarConMovimiento,
  contextoFin,
  contextoFinApi,
  contextoLeadsApi,
  entradaContable,
  exigirDeEmpresa,
  fechaValida,
  montoDe,
  periodoCerrado,
  registrarEvento,
  revienta,
  siguienteNumero,
} from "@/lib/fin/datos";
import { finDeMes, huellaMovimiento, rutComparable } from "@/lib/fin/reglas";
import { categoriasConSubcategorias, resultadoIa, type SugerenciaIa } from "@/lib/fin/clasificacion";
import { clasificarConIa, iaConfigurada } from "@/lib/fin/clasificacion-ia";
import { generarAsientos } from "@/lib/fin/contabilidad";
import { exigirRol } from "@/lib/fin/flujos";
import { conciliarAbonos, deshacerConciliacion } from "@/lib/fin/conciliar-abonos";
import { conciliarCargos, deshacerConciliacionCargos } from "@/lib/fin/conciliar-cargos";
import { conciliarConDocumentos } from "@/lib/fin/conciliar-manual";
import { conciliarNomina, datosNomina } from "@/lib/fin/conciliar-nomina";
import type { DatosNomina } from "@/lib/fin/nomina-calce";
import { candidatosParaMovimiento, type Candidato } from "@/lib/fin/candidatos-conciliacion";
import { documentosParaCalce, movimientosParaCalce } from "@/lib/fin/conciliacion-auto";

export type Resultado = { ok: true; id?: string; mensaje?: string } | { ok: false; error: string };

function fallo(e: unknown): Resultado {
  return { ok: false, error: e instanceof Error ? e.message.replace(/^\[fin\]\s*/, "") : "Ocurrió un error inesperado." };
}
// Conciliar se hace también desde Compras (desde la factura): esa lista tiene que verse al día igual que la bandeja del banco.
const refrescar = () => {
  revalidatePath(RUTA_FIN, "layout");
  revalidatePath("/finanzas/compras");
};
const texto = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").replace(/\s+/g, " ").trim().slice(0, max) || null;
const uuid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/.test(v) ? v : null);
const ahora = () => new Date().toISOString();

// ---------- Movimientos del banco ------------------------------------------------------

export async function crearMovimientoAction(fd: FormData): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    const cuentaId = uuid(fd.get("cuentaId"));
    const fecha = fechaValida(fd.get("fecha"));
    const glosa = texto(fd, "glosa", 200);
    const monto = montoDe(fd.get("monto"));
    if (!cuentaId || !fecha || !glosa || monto === null || monto === 0) return { ok: false, error: "Cuenta, fecha, glosa y monto (+ abono / − cargo) son obligatorios." };
    await exigirDeEmpresa("fin_cuentas", cuentaId, ctx.empresa.id);
    const doc = texto(fd, "numeroDocumento", 40);
    const { data, error } = await supabaseAdmin
      .from("fin_movimientos")
      .insert({ empresa_id: ctx.empresa.id, cuenta_id: cuentaId, fecha, glosa, monto, numero_documento: doc, huella: huellaMovimiento(cuentaId, fecha, monto, glosa, doc), creado_por: ctx.usuario.correo })
      .select("id")
      .single();
    if (error?.code === "23505") return { ok: false, error: "Ese movimiento ya está cargado." };
    revienta("crear el movimiento", error);
    await auditar(ctx, "fin_movimientos", data!.id, "crear", `${glosa}: ${monto}`);
    refrescar();
    return { ok: true, id: data!.id };
  } catch (e) {
    return fallo(e);
  }
}

/** Clasificar (categoría y subcategoría), ligar a proyecto, asignar a quién preguntar y marcar el respaldo. */
export async function categorizarMovimientoAction(id: string, fd: FormData): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_conciliador", { accion: "clasificar el movimiento" });
    const vista = await cargarVista();
    const mov = await exigirDeEmpresa("fin_movimientos", id, ctx.empresa.id);
    if (vista.movimientos.find((m) => m.id === id)?.partes) return { ok: false, error: "Este cargo está dividido: quita la división para clasificarlo entero." };
    const categoriaId = uuid(fd.get("categoriaId"));
    const categoria = categoriaId ? vista.categorias.find((c) => c.id === categoriaId) : null;
    if (categoriaId && !categoria) return { ok: false, error: "Categoría inválida." };
    if (categoria && !categoria.activa && categoria.id !== mov.categoria_id) return { ok: false, error: `«${categoria.nombre}» ya no se usa: elige una de la lista vigente.` };
    const monto = Number(mov.monto);
    if (categoria && categoria.sentido === "ingreso" && monto < 0) return { ok: false, error: `«${categoria.nombre}» es un ingreso y este movimiento es un cargo.` };
    if (categoria && categoria.sentido === "egreso" && monto > 0) return { ok: false, error: `«${categoria.nombre}» es un gasto y este movimiento es un abono.` };
    const subcategoriaId = categoria ? uuid(fd.get("subcategoriaId")) : null;
    const subcategoria = subcategoriaId ? vista.subcategorias.find((s) => s.id === subcategoriaId) : null;
    if (subcategoriaId && (!subcategoria || subcategoria.categoriaId !== categoria?.id)) return { ok: false, error: "Esa subcategoría no es de la categoría elegida." };
    if (categoria && !subcategoria && categoriasConSubcategorias(vista.subcategorias).has(categoria.id)) return { ok: false, error: `Elige la subcategoría de «${categoria.nombre}».` };
    const proyectoId = uuid(fd.get("proyectoId"));
    if (categoria?.requiereProyecto && !proyectoId) return { ok: false, error: `«${categoria.nombre}» pide el proyecto.` };
    // Si la IA había sugerido algo, queda anotado si la persona lo dejó igual o lo corrigió (así se mide su acierto).
    const ia = resultadoIa(mov.sugerencia_ia as SugerenciaIa | null, categoriaId, subcategoria?.id ?? null);
    const fila = {
      categoria_id: categoriaId, subcategoria_id: subcategoria?.id ?? null, clasificado_por: categoriaId ? "manual" : null, regla_id: null,
      ...(ia ? { ia_resultado: ia } : {}),
      proyecto_id: proyectoId, responsable: texto(fd, "responsable", 120), tiene_respaldo: fd.get("tieneRespaldo") === "on",
      documento_ref: texto(fd, "documentoRef", 120), rendicion_ref: texto(fd, "rendicionRef", 120), comentario: texto(fd, "comentario", 500), actualizado_en: ahora(),
    };
    const { error } = await supabaseAdmin.from("fin_movimientos").update(fila).eq("id", id);
    revienta("guardar el movimiento", error);
    const nombre = categoria ? `${categoria.nombre}${subcategoria ? ` › ${subcategoria.nombre}` : ""}` : "Sin categoría";
    await auditar(ctx, "fin_movimientos", id, "clasificar", `${nombre}${fila.tiene_respaldo ? " · con respaldo" : ""}${fila.responsable ? ` · preguntar a ${fila.responsable}` : ""}`);
    refrescar();
    return { ok: true };
  } catch (e) {
    return fallo(e);
  }
}

/** Aceptar de un clic la clasificación que sugiere el Core (regla, RUT o un movimiento anterior igual). */
export async function aceptarSugerenciasAction(movimientoIds: string[]): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_conciliador", { accion: "aceptar sugerencias" });
    const vista = await cargarVista();
    const conSub = categoriasConSubcategorias(vista.subcategorias);
    // Solo sugerencias completas: con subcategoría si su categoría las tiene.
    const elegidos = vista.movimientos.filter((m) => movimientoIds.includes(m.id) && m.sugerencia && !m.categoriaId && (!conSub.has(m.sugerencia.categoriaId) || m.sugerencia.subcategoriaId));
    if (elegidos.length === 0) return { ok: false, error: "No hay sugerencias para aceptar (puede que alguien ya las haya clasificado)." };
    for (const m of elegidos) {
      const s = m.sugerencia!;
      const cat = vista.categorias.find((c) => c.id === s.categoriaId);
      const { error } = await supabaseAdmin
        .from("fin_movimientos")
        .update({
          categoria_id: s.categoriaId, subcategoria_id: s.subcategoriaId, clasificado_por: s.origen, proyecto_id: m.proyectoId ?? s.proyectoId, regla_id: s.reglaId,
          ...(s.origen === "ia" ? { ia_resultado: "aceptada" } : {}),
          tiene_respaldo: m.tieneRespaldo || !cat?.requiereProyecto, actualizado_en: ahora(),
        })
        .eq("id", m.id)
        .eq("empresa_id", ctx.empresa.id);
      revienta("aplicar la sugerencia", error);
    }
    // Cuántas veces se aplicó cada regla (para saber cuáles sirven).
    const porRegla = new Map<string, number>();
    for (const m of elegidos) if (m.sugerencia!.reglaId) porRegla.set(m.sugerencia!.reglaId, (porRegla.get(m.sugerencia!.reglaId) ?? 0) + 1);
    for (const [reglaId, veces] of porRegla) {
      const { data } = await supabaseAdmin.from("fin_reglas").select("veces_aplicada").eq("id", reglaId).single();
      await supabaseAdmin.from("fin_reglas").update({ veces_aplicada: Number(data?.veces_aplicada ?? 0) + veces }).eq("id", reglaId);
    }
    // El lote queda en la auditoría con lo de antes y lo de después de cada movimiento: así se puede deshacer.
    const { error: eLote } = await supabaseAdmin.from("fin_auditoria").insert({
      empresa_id: ctx.empresa.id, tabla: "fin_movimientos", registro_id: null, accion: "aceptar_lote", usuario: ctx.usuario.correo,
      detalle: `${elegidos.length} movimiento(s) clasificados con la sugerencia`,
      antes: { movs: elegidos.map((m) => ({ id: m.id, tieneRespaldo: m.tieneRespaldo, proyectoId: m.proyectoId })) },
      despues: { movs: elegidos.map((m) => ({ id: m.id, categoriaId: m.sugerencia!.categoriaId, subcategoriaId: m.sugerencia!.subcategoriaId, reglaId: m.sugerencia!.reglaId })) },
    });
    if (eLote) console.warn("[fin] auditoría del lote:", eLote.message);
    refrescar();
    return { ok: true, mensaje: `${elegidos.length} movimiento(s) clasificado(s). Si te equivocaste, lo deshaces en «Conciliados» (7 días).` };
  } catch (e) {
    return fallo(e);
  }
}

/**
 * Deshace una aceptación en bloque: cada movimiento vuelve a como estaba (sin clasificar, con su respaldo y proyecto
 * de antes). Lo que alguien cambió después a mano no se toca: se informa cuántos quedaron así.
 */
export async function deshacerLoteAction(loteId: string): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_conciliador", { accion: "deshacer la aceptación" });
    if (!uuid(loteId)) return { ok: false, error: "Lote inválido." };
    const { data: lote } = await supabaseAdmin.from("fin_auditoria").select("id, antes, despues").eq("id", loteId).eq("empresa_id", ctx.empresa.id).eq("accion", "aceptar_lote").maybeSingle();
    if (!lote) return { ok: false, error: "Esa aceptación no existe." };
    const { data: ya } = await supabaseAdmin.from("fin_auditoria").select("id").eq("empresa_id", ctx.empresa.id).eq("accion", "deshacer_lote").eq("registro_id", loteId).limit(1);
    if (ya?.length) return { ok: false, error: "Esa aceptación ya se deshizo." };
    type Antes = { id: string; tieneRespaldo: boolean; proyectoId: string | null };
    type Despues = { id: string; categoriaId: string; subcategoriaId: string | null; reglaId: string | null };
    const antes = new Map(((lote.antes as { movs?: Antes[] } | null)?.movs ?? []).map((x) => [x.id, x]));
    const despues = (lote.despues as { movs?: Despues[] } | null)?.movs ?? [];
    let revertidos = 0;
    for (const d of despues) {
      const a = antes.get(d.id);
      // Solo si sigue como lo dejó el lote (misma clasificación y no la cambió nadie a mano).
      let q = supabaseAdmin
        .from("fin_movimientos")
        .update({
          categoria_id: null, subcategoria_id: null, clasificado_por: null, regla_id: null, ia_resultado: null,
          tiene_respaldo: a?.tieneRespaldo ?? false, proyecto_id: a?.proyectoId ?? null, actualizado_en: ahora(),
        })
        .eq("id", d.id)
        .eq("empresa_id", ctx.empresa.id)
        .eq("categoria_id", d.categoriaId)
        .neq("clasificado_por", "manual");
      q = d.subcategoriaId ? q.eq("subcategoria_id", d.subcategoriaId) : q.is("subcategoria_id", null);
      const { data, error } = await q.select("id");
      revienta("deshacer la clasificación", error);
      revertidos += data?.length ?? 0;
    }
    // El contador de cada regla vuelve atrás.
    const porRegla = new Map<string, number>();
    for (const d of despues) if (d.reglaId) porRegla.set(d.reglaId, (porRegla.get(d.reglaId) ?? 0) + 1);
    for (const [reglaId, veces] of porRegla) {
      const { data } = await supabaseAdmin.from("fin_reglas").select("veces_aplicada").eq("id", reglaId).eq("empresa_id", ctx.empresa.id).maybeSingle();
      if (data) await supabaseAdmin.from("fin_reglas").update({ veces_aplicada: Math.max(0, Number(data.veces_aplicada ?? 0) - veces) }).eq("id", reglaId);
    }
    await supabaseAdmin.from("fin_auditoria").insert({
      empresa_id: ctx.empresa.id, tabla: "fin_movimientos", registro_id: loteId, accion: "deshacer_lote", usuario: ctx.usuario.correo,
      detalle: `Deshecha la aceptación de ${despues.length} sugerencia(s): ${revertidos} volvieron a «Por aclarar»`,
    });
    refrescar();
    const quedaron = despues.length - revertidos;
    return {
      ok: true,
      mensaje: `${revertidos} movimiento(s) volvieron a «Por aclarar».${quedaron ? ` ${quedaron} no se tocaron porque alguien los cambió después.` : ""}`,
    };
  } catch (e) {
    return fallo(e);
  }
}

/** Pedirle a la IA que sugiera los movimientos pendientes que nadie más reconoce (además de la corrida de cada mañana). */
export async function pedirSugerenciasIaAction(): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_conciliador", { accion: "pedir sugerencias a la IA" });
    if (!iaConfigurada()) return { ok: false, error: "La IA no está configurada en el servidor (falta ANTHROPIC_API_KEY)." };
    const r = await clasificarConIa(ctx.empresa.id, { limite: 100 });
    if (r.mensaje && r.revisados === 0) return { ok: false, error: r.mensaje };
    await auditar(ctx, "fin_movimientos", null, "ia", `IA revisó ${r.revisados}, sugirió ${r.sugeridos}, aplicó ${r.aplicados}`);
    refrescar();
    return {
      ok: true,
      mensaje: r.revisados === 0 ? "No hay movimientos nuevos para la IA." : `La IA revisó ${r.revisados} y sugirió ${r.sugeridos}${r.aplicados ? ` (aplicó ${r.aplicados})` : ""}.`,
    };
  } catch (e) {
    return fallo(e);
  }
}

/**
 * «Guardar como regla» desde un movimiento ya clasificado: los próximos que calcen se clasifican solos al llegar.
 * Reconoce un texto de la glosa o, si el banco trae el RUT de la contraparte, ese RUT.
 */
export async function reglaDesdeMovimientoAction(id: string, modo: "texto" | "rut", patron: string): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_conciliador", { accion: "crear la regla" });
    const m = await exigirDeEmpresa("fin_movimientos", id, ctx.empresa.id);
    if (!m.categoria_id) return { ok: false, error: "Primero clasifica el movimiento." };
    let p = "";
    let rut: string | null = null;
    if (modo === "rut") {
      rut = rutComparable(m.contraparte_rut as string | null);
      if (!rut) return { ok: false, error: "Este movimiento no trae el RUT de la contraparte: usa un texto de la glosa." };
    } else {
      p = patron.replace(/\s+/g, " ").trim().slice(0, 80);
      if (p.length < 3) return { ok: false, error: "El texto a reconocer es muy corto." };
      if (!String(m.glosa).toLowerCase().includes(p.toLowerCase())) return { ok: false, error: "Ese texto no aparece en la glosa del movimiento." };
    }
    const { error } = await supabaseAdmin.from("fin_reglas").insert({
      empresa_id: ctx.empresa.id, cuenta_id: rut ? null : m.cuenta_id, patron: p, contraparte_rut: rut, categoria_id: m.categoria_id, subcategoria_id: m.subcategoria_id ?? null,
      proyecto_id: m.proyecto_id, prioridad: 100, creado_por: ctx.usuario.correo,
    });
    revienta("guardar la regla", error);
    await auditar(ctx, "fin_reglas", null, "crear", rut ? `Regla por RUT ${rut} desde el movimiento ${m.glosa}` : `Regla «${p}» desde el movimiento ${m.glosa}`);
    refrescar();
    return { ok: true };
  } catch (e) {
    return fallo(e);
  }
}

/** Ligar un movimiento a un pago programado o a un traspaso entre cuentas propias. */
export async function conciliarMovimientoAction(id: string, tipo: "cobro" | "pago" | "traspaso" | "otro", entidadId: string | null): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_conciliador", { accion: "conciliar el movimiento" });
    const vista = await cargarVista();
    const m = vista.movimientos.find((x) => x.id === id);
    if (!m) return { ok: false, error: "Ese movimiento no existe." };
    if (tipo === "cobro") {
      // Un cobro registrado a mano en Ventas y que después llega en la cartola: se liga, no se duplica.
      const c = vista.cobros.find((x) => x.id === entidadId);
      if (!c || c.estado === "anulado") return { ok: false, error: "Ese cobro no existe." };
      if (c.movimientoId) return { ok: false, error: `El cobro ${c.numero} ya está ligado a otro movimiento del banco.` };
      if (m.monto <= 0) return { ok: false, error: "Un cobro se liga a un abono, no a un cargo." };
      const { error } = await supabaseAdmin.from("fin_cobros").update({ movimiento_id: id, cuenta_id: m.cuentaId }).eq("id", c.id).eq("empresa_id", ctx.empresa.id);
      revienta("ligar el cobro", error);
      await conciliarConMovimiento(ctx.empresa.id, id, "cobro", c.id, Math.abs(m.monto), clasificacionHeredada(vista, "cobro", c.id));
    } else if (tipo === "pago") {
      const p = vista.pagos.find((x) => x.id === entidadId);
      if (!p) return { ok: false, error: "Ese pago no existe." };
      if (p.movimientoId) return { ok: false, error: `El pago ${p.numero} ya está ligado a otro movimiento del banco.` };
      // Un programado cuya factura ya se pagó por otro lado: marcarlo pagado la pagaría dos veces.
      if (p.estado === "programado" && p.aplicaciones.length > 0 && p.aplicaciones.every((a) => (vista.documentos.find((d) => d.id === a.documentoId)?.saldo ?? 0) <= 0))
        return { ok: false, error: `La factura de ${p.numero} ya está pagada con otro pago: anula ${p.numero} y liga el cargo al pago que sí se hizo.` };
      if (p.estado === "programado") {
        const { error } = await supabaseAdmin.from("fin_pagos").update({ estado: "pagado", fecha_pago: m.fecha, cuenta_id: m.cuentaId, movimiento_id: id }).eq("id", p.id);
        revienta("marcar el pago", error);
      } else {
        // Pago ya registrado como hecho: solo se liga al cargo del banco.
        const { error } = await supabaseAdmin.from("fin_pagos").update({ movimiento_id: id, cuenta_id: m.cuentaId }).eq("id", p.id).eq("empresa_id", ctx.empresa.id);
        revienta("ligar el pago", error);
      }
      await conciliarConMovimiento(ctx.empresa.id, id, "pago", p.id, Math.abs(m.monto), clasificacionHeredada(vista, "pago", p.id));
    } else if (tipo === "traspaso") {
      const otro = vista.movimientos.find((x) => x.id === entidadId);
      if (!otro || otro.cuentaId === m.cuentaId || Math.sign(otro.monto) === Math.sign(m.monto)) return { ok: false, error: "Elige el movimiento de la otra cuenta (cargo ↔ abono)." };
      const traspaso = clasificacionHeredada(vista, "traspaso", null);
      await conciliarConMovimiento(ctx.empresa.id, id, "traspaso", otro.id, Math.abs(m.monto), traspaso);
      await conciliarConMovimiento(ctx.empresa.id, otro.id, "traspaso", id, Math.abs(otro.monto), traspaso);
    } else {
      await conciliarConMovimiento(ctx.empresa.id, id, "otro", null, Math.abs(m.monto), null);
    }
    await auditar(ctx, "fin_movimientos", id, "conciliar", `Conciliado con ${tipo}`);
    refrescar();
    return { ok: true };
  } catch (e) {
    return fallo(e);
  }
}

// ---------- Factoring -----------------------------------------------------------------

/** Nueva operación: factor, fecha, % anticipo, costo de la liquidación y las facturas cedidas. */
export async function crearOperacionFactoringAction(fd: FormData): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_factoring", { accion: "crear la operación" });
    const vista = await cargarVista();
    const factorId = uuid(fd.get("factorId"));
    const factor = vista.factores.find((f) => f.id === factorId);
    if (!factor) return { ok: false, error: "Elige el factor." };
    const fecha = fechaValida(fd.get("fechaCesion"));
    if (!fecha) return { ok: false, error: "Indica la fecha de cesión." };
    const cerrado = await periodoCerrado(ctx.empresa.id, fecha);
    if (cerrado) return { ok: false, error: cerrado };
    const docIds = fd.getAll("documentoIds").map(String).filter((x) => uuid(x));
    const docs = vista.documentos.filter((d) => docIds.includes(d.id) && d.direccion === "emitido" && d.estado === "vigente" && !d.cedido && d.saldo > 0);
    if (docs.length === 0) return { ok: false, error: "Elige facturas vigentes, no cedidas y con saldo." };
    const pctTexto = String(fd.get("pctAnticipo") ?? "").replace(",", ".").replace("%", "").trim();
    const pct = pctTexto ? (Number(pctTexto) > 1 ? Number(pctTexto) / 100 : Number(pctTexto)) : factor.pctAnticipoDefault;
    const costo = montoDe(fd.get("costoTotal")) ?? 0;
    const numero = texto(fd, "numero", 30) ?? (await siguienteNumero(ctx.empresa.id, "factoring", "FAC-OP", 4));
    const { data, error } = await supabaseAdmin
      .from("fin_operaciones_factoring")
      .insert({
        empresa_id: ctx.empresa.id, numero, factor_id: factor.id, recurso: fd.get("recurso") === "sin" ? "sin" : factor.recursoDefault, fecha_cesion: fecha,
        pct_anticipo: pct, tasa_mora: factor.tasaMoraMensual, costo_total: costo, fecha_anticipo: fechaValida(fd.get("fechaAnticipo")), creado_por: ctx.usuario.correo,
      })
      .select("id")
      .single();
    if (error?.code === "23505") return { ok: false, error: `La operación ${numero} ya existe.` };
    revienta("crear la operación", error);
    const nominalTotal = docs.reduce((s, d) => s + d.saldo, 0) || 1;
    let asignado = 0;
    const filas = docs.map((d, i) => {
      const parte = i === docs.length - 1 ? costo - asignado : Math.round((costo * d.saldo) / nominalTotal);
      asignado += parte;
      return { empresa_id: ctx.empresa.id, operacion_id: data!.id, documento_id: d.id, nominal: d.saldo, costo_asignado: parte };
    });
    const { error: e2 } = await supabaseAdmin.from("fin_cesiones").insert(filas);
    revienta("ceder las facturas", e2);
    const movimientoId = uuid(fd.get("movimientoId"));
    if (movimientoId) await conciliarConMovimiento(ctx.empresa.id, movimientoId, "factoring", data!.id, 0, clasificacionHeredada(vista, "factoring", data!.id));
    await auditar(ctx, "fin_operaciones_factoring", data!.id, "crear", `Operación ${numero} con ${factor.nombre}: ${docs.length} factura(s)`);
    await registrarEvento(ctx, "factoring_cedido", "operacion_factoring", data!.id, { facturas: docs.length });
    refrescar();
    return { ok: true, id: data!.id };
  } catch (e) {
    return fallo(e);
  }
}

const CAMPOS_CESION: Record<string, "fecha" | "monto"> = {
  fecha_pago_cliente: "fecha", factor_confirma_fecha: "fecha", mora_cobrada: "monto", excedente_fecha: "fecha", excedente_monto: "monto",
};

export async function actualizarCesionAction(id: string, campo: string, valor: string): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_factoring", { accion: "actualizar la cesión" });
    const tipo = CAMPOS_CESION[campo];
    if (!tipo) return { ok: false, error: "Ese campo no se edita así." };
    await exigirDeEmpresa("fin_cesiones", id, ctx.empresa.id);
    const nuevo = tipo === "fecha" ? (/^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : null) : montoDe(valor);
    const { error } = await supabaseAdmin.from("fin_cesiones").update({ [campo]: nuevo }).eq("id", id);
    revienta("guardar", error);
    await auditar(ctx, "fin_cesiones", id, "editar", `${campo}: ${nuevo ?? "—"}`);
    refrescar();
    return { ok: true };
  } catch (e) {
    return fallo(e);
  }
}

// ---------- Contabilidad ---------------------------------------------------------------

/** Contabiliza un mes: guarda los asientos que propone el motor y que no estaban (idempotente). */
export async function contabilizarPeriodoAction(anio: number, mes: number): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    const { data: per } = await supabaseAdmin.from("fin_periodos").select("estado").eq("empresa_id", ctx.empresa.id).eq("anio", anio).eq("mes", mes).maybeSingle();
    if (per?.estado === "cerrado") return { ok: false, error: "El período está cerrado." };
    const vista = await cargarVista();
    const desde = `${anio}-${String(mes).padStart(2, "0")}-01`;
    const propuestos = generarAsientos(entradaContable(vista), desde, finDeMes(desde));
    const { data: existentes } = await supabaseAdmin.from("fin_asientos").select("origen_tipo, origen_id").eq("empresa_id", ctx.empresa.id).neq("estado", "anulado");
    const ya = new Set((existentes ?? []).map((x) => `${x.origen_tipo}|${x.origen_id}`));
    let nuevos = 0;
    for (const a of propuestos.filter((x) => !ya.has(`${x.origenTipo}|${x.origenId}`))) {
      const numero = await siguienteNumero(ctx.empresa.id, "asiento", "AS");
      const { data, error } = await supabaseAdmin
        .from("fin_asientos")
        .insert({ empresa_id: ctx.empresa.id, numero, fecha: a.fecha, glosa: a.glosa.slice(0, 300), origen_tipo: a.origenTipo, origen_id: a.origenId, creado_por: ctx.usuario.correo })
        .select("id")
        .single();
      revienta("guardar el asiento", error);
      const { error: e2 } = await supabaseAdmin
        .from("fin_asiento_lineas")
        .insert(a.lineas.map((l) => ({ asiento_id: data!.id, cuenta_codigo: l.cuenta, debe: l.debe, haber: l.haber, proyecto_id: l.proyectoId ?? null, glosa: l.glosa ?? null })));
      revienta("guardar las líneas", e2);
      nuevos++;
    }
    await auditar(ctx, "fin_asientos", null, "contabilizar", `${desde.slice(0, 7)}: ${nuevos} asiento(s) nuevos`);
    refrescar();
    return { ok: true, mensaje: `${nuevos} asiento(s) contabilizado(s)` };
  } catch (e) {
    return fallo(e);
  }
}

export async function cerrarPeriodoAction(anio: number, mes: number, cerrar: boolean, motivo?: string): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    if (!cerrar && !motivo?.trim()) return { ok: false, error: "Reabrir un período pide un motivo." };
    const { error } = await supabaseAdmin.from("fin_periodos").upsert({
      empresa_id: ctx.empresa.id, anio, mes, estado: cerrar ? "cerrado" : "abierto", cerrado_por: ctx.usuario.correo, cerrado_en: ahora(), motivo: motivo ?? null,
    });
    revienta(cerrar ? "cerrar el período" : "reabrir el período", error);
    await auditar(ctx, "fin_periodos", null, cerrar ? "cerrar" : "reabrir", `${anio}-${String(mes).padStart(2, "0")}`, { motivo: motivo ?? null });
    refrescar();
    return { ok: true };
  } catch (e) {
    return fallo(e);
  }
}

// ---------- Adjuntos --------------------------------------------------------------------

export async function enlaceAdjuntoAction(id: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  try {
    // Finanzas ve todos sus respaldos; quien solo tiene Leads, únicamente los de cotizaciones.
    const ctxFin = await contextoFinApi();
    const ctx = ctxFin ?? (await contextoLeadsApi());
    if (!ctx) return { ok: false, error: "No autorizado." };
    const a = await exigirDeEmpresa("fin_adjuntos", id, ctx.empresa.id);
    if (!ctxFin && a.entidad_tipo !== "cotizacion" && a.entidad_tipo !== "oportunidad") return { ok: false, error: "No autorizado." };
    const url = await enlaceTemporal("finanzas", String(a.ruta), { segundos: 60, descarga: String(a.nombre) });
    if (!url) return { ok: false, error: "No se pudo abrir el archivo." };
    return { ok: true, url };
  } catch (e) {
    const r = fallo(e);
    return { ok: false, error: r.ok ? "" : r.error };
  }
}

/** «Marcar pendiente» (vuelve a deber su total) o «Pagado, por conciliar» (saldo 0, sin ligar al banco). */
export async function marcarPorConciliarAction(documentoId: string, porConciliar: boolean): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_conciliador", { accion: "cambiar el estado de pago del documento" });
    const vista = await cargarVista();
    const d = vista.documentos.find((x) => x.id === documentoId);
    if (!d) return { ok: false, error: "Ese documento no existe." };
    if (porConciliar && d.aplicado > 0 && d.total - d.aplicado <= 0) return { ok: false, error: "Ese documento ya está pagado y conciliado." };
    const { error } = await supabaseAdmin.from("fin_documentos").update({ por_conciliar: porConciliar }).eq("id", documentoId).eq("empresa_id", ctx.empresa.id);
    revienta("cambiar el estado", error);
    await auditar(ctx, "fin_documentos", documentoId, porConciliar ? "marcar_por_conciliar" : "marcar_pendiente", `Documento ${d.folio}: ${porConciliar ? "pagado, por conciliar" : "pendiente de pago"}`);
    refrescar();
    revalidatePath("/finanzas/facturacion");
    return { ok: true, mensaje: porConciliar ? "Marcado como pagado, por conciliar." : "Marcado como pendiente." };
  } catch (e) {
    return fallo(e);
  }
}

/**
 * Concilia abonos del banco con las facturas que el Core calza exacto (mismo RUT, monto justo): de un abono o en bloque.
 * El servidor vuelve a calzar con los datos de ahora y solo aplica lo que coincide con lo pedido. Queda en una tanda que se
 * puede deshacer durante 7 días.
 */
export async function conciliarSugeridosAction(pedidos: { movimientoId: string; documentoIds: string[] }[]): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_conciliador", { accion: "conciliar abonos con sus facturas" });
    const limpios = (Array.isArray(pedidos) ? pedidos : [])
      .filter((p) => uuid(p?.movimientoId) && Array.isArray(p.documentoIds) && p.documentoIds.length > 0 && p.documentoIds.every((id) => uuid(id)))
      .slice(0, 300);
    if (limpios.length === 0) return { ok: false, error: "No hay nada para conciliar." };
    const r = await conciliarAbonos(ctx, limpios);
    refrescar();
    revalidatePath("/finanzas/facturacion");
    if (r.aplicados === 0) return { ok: false, error: `No se concilió nada: ${r.motivos.join("; ") || "ya no calza"}.` };
    const omitidos = r.omitidos ? ` ${r.omitidos} no se aplicaron (${r.motivos.join("; ")}).` : "";
    return { ok: true, mensaje: `${r.aplicados} abono(s) conciliado(s) con sus facturas.${omitidos} Si te equivocaste, lo deshaces en «Conciliados» (7 días).` };
  } catch (e) {
    return fallo(e);
  }
}

/** Deshace una tanda de conciliaciones (ver conciliarSugeridosAction). */
export async function deshacerConciliacionAction(loteId: string): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_conciliador", { accion: "deshacer la conciliación" });
    if (!uuid(loteId)) return { ok: false, error: "Tanda inválida." };
    const r = await deshacerConciliacion(ctx, loteId);
    refrescar();
    revalidatePath("/finanzas/facturacion");
    return { ok: true, mensaje: `${r.revertidos} abono(s) volvieron a estar sin ligar.${r.omitidos ? ` ${r.omitidos} no se tocaron (ya estaban anulados o su período está cerrado).` : ""}` };
  } catch (e) {
    return fallo(e);
  }
}

/**
 * Concilia cargos del banco con las facturas recibidas que el Core calza exacto (mismo RUT del proveedor, monto justo): de un
 * cargo o en bloque. El servidor vuelve a calzar con los datos de ahora y solo aplica lo que coincide con lo pedido. Si la factura
 * ya tenía un pago programado que calza, ese es el que se marca pagado (no se crea otro). Queda en una tanda que se puede
 * deshacer durante 7 días.
 */
export async function conciliarCargosSugeridosAction(pedidos: { movimientoId: string; documentoIds: string[] }[]): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_conciliador", { accion: "conciliar cargos con sus facturas" });
    const limpios = (Array.isArray(pedidos) ? pedidos : [])
      .filter((p) => uuid(p?.movimientoId) && Array.isArray(p.documentoIds) && p.documentoIds.length > 0 && p.documentoIds.every((id) => uuid(id)))
      .slice(0, 300);
    if (limpios.length === 0) return { ok: false, error: "No hay nada para conciliar." };
    const r = await conciliarCargos(ctx, limpios);
    refrescar();
    revalidatePath("/finanzas/facturacion");
    if (r.aplicados === 0) return { ok: false, error: `No se concilió nada: ${r.motivos.join("; ") || "ya no calza"}.` };
    const omitidos = r.omitidos ? ` ${r.omitidos} no se aplicaron (${r.motivos.join("; ")}).` : "";
    return { ok: true, mensaje: `${r.aplicados} cargo(s) conciliado(s) con sus facturas.${omitidos} Si te equivocaste, lo deshaces en «Conciliados» (7 días).` };
  } catch (e) {
    return fallo(e);
  }
}

/** Deshace una tanda de cargos conciliados (ver conciliarCargosSugeridosAction). */
export async function deshacerConciliacionCargosAction(loteId: string): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_conciliador", { accion: "deshacer la conciliación" });
    if (!uuid(loteId)) return { ok: false, error: "Tanda inválida." };
    const r = await deshacerConciliacionCargos(ctx, loteId);
    refrescar();
    revalidatePath("/finanzas/facturacion");
    return { ok: true, mensaje: `${r.revertidos} pago(s) deshecho(s): sus cargos volvieron a estar sin ligar.${r.omitidos ? ` ${r.omitidos} no se tocaron (ya estaban anulados, ligados a otro movimiento o su período está cerrado).` : ""}` };
  } catch (e) {
    return fallo(e);
  }
}

/** Lo que muestra la ventana «Conciliar con documentos» para un movimiento. */
export type DatosParaConciliar =
  | {
      ok: true;
      movimiento: { id: string; fecha: string; glosa: string; monto: number; rut: string | null; cuenta: string };
      /** Los documentos que probablemente son, y el resto de lo abierto (o lo que halló la búsqueda). */
      sugeridos: Candidato[];
      otros: Candidato[];
      /** Los que vienen marcados de entrada (la única combinación exacta de un mismo RUT). */
      preseleccion: string[];
      totalAbiertos: number;
      /** Cuántos documentos abiertos son del RUT del movimiento (0 si no trae RUT). */
      abiertosDelRut: number;
      /** Cobros (abono) o pagos (cargo) ya registrados que aún no se ligan al banco. */
      registrados: { id: string; tipo: "cobro" | "pago"; numero: string; monto: number; contraparte: string | null; fecha: string | null; hecho: boolean; igualMonto: boolean }[];
    }
  | { ok: false; error: string };

/**
 * Para conciliar a mano un movimiento: los documentos abiertos que podrían ser (por RUT, monto, nombre en la glosa), del más
 * probable al menos, y los cobros o pagos ya registrados que aún no se ligan. Solo lee: no cambia nada.
 */
export async function candidatosConciliacionAction(movimientoId: string, busqueda = ""): Promise<DatosParaConciliar> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_conciliador", { accion: "ver los documentos para conciliar" });
    if (!uuid(movimientoId)) return { ok: false, error: "Movimiento inválido." };
    const vista = await cargarVista();
    const m = vista.movimientos.find((x) => x.id === movimientoId);
    if (!m) return { ok: false, error: "Ese movimiento no existe." };
    if (m.conciliaciones > 0) return { ok: false, error: "Ese movimiento ya está ligado a un documento." };
    const [mov] = movimientosParaCalce([m]);
    if (!mov) return { ok: false, error: "El movimiento no tiene monto." };
    const r = candidatosParaMovimiento(mov, documentosParaCalce(vista.documentos), vista.hoy, { busqueda: String(busqueda ?? "").slice(0, 80) });
    const abono = m.monto > 0;
    const objetivo = Math.abs(m.monto);
    const nombre = (id: string | null) => (id ? vista.nombreDe.get(id) ?? null : null);
    const registrados = abono
      ? vista.cobros
          .filter((c) => c.estado !== "anulado" && !c.movimientoId)
          .map((c) => ({ id: c.id, tipo: "cobro" as const, numero: c.numero, monto: c.monto, contraparte: nombre(c.clienteId), fecha: c.fecha as string | null, hecho: true, igualMonto: c.monto === objetivo }))
      : vista.pagos
          .filter((p) => (p.estado === "programado" || p.estado === "pagado") && !p.movimientoId)
          // Un programado cuya factura ya se pagó por otro lado no se ofrece (se pagaría dos veces).
          .filter((p) => p.estado !== "programado" || p.aplicaciones.length === 0 || p.aplicaciones.some((a) => (vista.documentos.find((d) => d.id === a.documentoId)?.saldo ?? 0) > 0))
          .map((p) => ({ id: p.id, tipo: "pago" as const, numero: p.numero, monto: p.monto, contraparte: nombre(p.proveedorId), fecha: (p.fechaPago ?? p.fechaProgramada) as string | null, hecho: p.estado === "pagado", igualMonto: p.monto === objetivo }));
    registrados.sort((a, b) => Number(b.igualMonto) - Number(a.igualMonto) || String(b.fecha ?? "").localeCompare(String(a.fecha ?? "")));
    return {
      ok: true,
      movimiento: { id: m.id, fecha: m.fecha, glosa: m.glosa, monto: m.monto, rut: mov.contraparteRut, cuenta: m.cuentaNombre },
      sugeridos: r.sugeridos, otros: r.otros, preseleccion: r.preseleccion, totalAbiertos: r.totalAbiertos, abiertosDelRut: r.abiertosDelRut,
      registrados: registrados.slice(0, 12),
    };
  } catch (e) {
    const r = fallo(e);
    return { ok: false, error: r.ok ? "" : r.error };
  }
}

/**
 * Concilia a mano un movimiento con los documentos elegidos en la ventana (abono ↔ facturas emitidas, cargo ↔ recibidas), con
 * lo que se aplica a cada uno. El servidor vuelve a comprobar todo. Queda en una tanda que se puede deshacer durante 7 días.
 */
export async function conciliarElegidosAction(movimientoId: string, aplicaciones: { documentoId: string; monto: number }[]): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_conciliador", { accion: "conciliar el movimiento con documentos" });
    if (!uuid(movimientoId)) return { ok: false, error: "Movimiento inválido." };
    const limpias = (Array.isArray(aplicaciones) ? aplicaciones : [])
      .filter((a) => uuid(a?.documentoId) && Number.isFinite(Number(a.monto)))
      .map((a) => ({ documentoId: a.documentoId, monto: Math.round(Number(a.monto)) }));
    if (limpias.length === 0) return { ok: false, error: "Elige al menos un documento." };
    const r = await conciliarConDocumentos(ctx, movimientoId, limpias);
    if (!r.ok) return r;
    refrescar();
    revalidatePath("/finanzas/facturacion");
    return { ok: true, mensaje: r.mensaje };
  } catch (e) {
    return fallo(e);
  }
}

/**
 * Para revisar un cargo que es una nómina de pago masivo: los pagos a proveedores que calzan con sus facturas recibidas (con
 * el proveedor, el monto y la factura) y, del resto, solo cuántos son y cuánto suman: nunca nombres ni RUT de personas.
 * Solo lee: no cambia nada.
 */
export async function datosNominaAction(movimientoId: string): Promise<{ ok: true; datos: DatosNomina } | { ok: false; error: string }> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_conciliador", { accion: "ver la nómina del banco" });
    if (!uuid(movimientoId)) return { ok: false, error: "Movimiento inválido." };
    const datos = await datosNomina(await cargarVista(), movimientoId);
    if (!datos) return { ok: false, error: "Este cargo no tiene una nómina del banco ligada, o ya está conciliado." };
    return { ok: true, datos };
  } catch (e) {
    const r = fallo(e);
    return { ok: false, error: r.ok ? "" : r.error };
  }
}

/**
 * Concilia un cargo de nómina con las facturas de sus proveedores: a cada pago elegido le nace su pago ligado al cargo (o se marca
 * pagado el pago programado que ya existía). Un pago que calza exacto va solo con su id; uno que no calza exacto (paga una parte de
 * una factura, hay dos iguales…) va con las facturas que la persona eligió. El servidor vuelve a calzar con los datos de ahora y
 * solo aplica lo que coincide con lo pedido. Queda en una tanda que se puede deshacer durante 7 días.
 */
export async function conciliarNominaAction(movimientoId: string, pedidos: { idLinea: string; documentoIds?: string[] }[]): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_conciliador", { accion: "conciliar la nómina con sus facturas" });
    if (!uuid(movimientoId)) return { ok: false, error: "Movimiento inválido." };
    const limpios = (Array.isArray(pedidos) ? pedidos : [])
      .filter((p) => typeof p?.idLinea === "string" && p.idLinea.length > 0 && p.idLinea.length <= 120 && (p.documentoIds === undefined || (Array.isArray(p.documentoIds) && p.documentoIds.length <= 30 && p.documentoIds.every((id) => uuid(id)))))
      .map((p) => ({ idLinea: p.idLinea, ...(p.documentoIds?.length ? { documentoIds: p.documentoIds } : {}) }))
      .slice(0, 300);
    if (limpios.length === 0) return { ok: false, error: "Elige al menos un pago." };
    const r = await conciliarNomina(ctx, movimientoId, limpios);
    refrescar();
    revalidatePath("/finanzas/facturacion");
    if (r.aplicados === 0) return { ok: false, error: `No se concilió nada: ${r.motivos.join("; ") || "ya no calza"}.` };
    const omitidos = r.omitidos ? ` ${r.omitidos} no se aplicaron (${r.motivos.join("; ")}).` : "";
    return { ok: true, mensaje: `${r.aplicados} pago(s) a proveedores conciliado(s) con sus facturas.${omitidos} Si te equivocaste, lo deshaces en «Conciliados» (7 días).` };
  } catch (e) {
    return fallo(e);
  }
}

/** Las líneas de la nómina de un cargo, para dividirlo (de las personas, solo el monto). */
export async function datosDivisionAction(movimientoId: string): Promise<{ ok: true; datos: DatosDivision } | { ok: false; error: string }> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_conciliador", { accion: "dividir el cargo" });
    if (!uuid(movimientoId)) return { ok: false, error: "Movimiento inválido." };
    const datos = await datosDivision(movimientoId);
    if (!datos) return { ok: false, error: "Este cargo no se puede dividir: no tiene una nómina ligada o ya está conciliado entero." };
    return { ok: true, datos };
  } catch (e) {
    const r = fallo(e);
    return { ok: false, error: r.ok ? "" : r.error };
  }
}

export async function guardarDivisionAction(movimientoId: string, pedidos: PedidoLinea[], tieneRespaldo: boolean): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_conciliador", { accion: "dividir el cargo" });
    if (!uuid(movimientoId)) return { ok: false, error: "Movimiento inválido." };
    const limpios = (Array.isArray(pedidos) ? pedidos : []).slice(0, 300).flatMap((p): PedidoLinea[] => {
      const categoriaId = uuid(p?.categoriaId);
      if (typeof p?.idLinea !== "string" || p.idLinea.length === 0 || p.idLinea.length > 120 || !categoriaId) return [];
      const documentoIds = (Array.isArray(p.documentoIds) ? p.documentoIds : []).slice(0, 30).filter((id) => uuid(id));
      return [{ idLinea: p.idLinea, categoriaId, subcategoriaId: uuid(p.subcategoriaId), proyectoId: uuid(p.proyectoId), ligar: p.ligar === true, factoring: p.factoring === true, ...(documentoIds.length ? { documentoIds } : {}) }];
    });
    const r = await guardarDivision(ctx, movimientoId, limpios, tieneRespaldo === true);
    refrescar();
    revalidatePath("/finanzas/facturacion");
    return r;
  } catch (e) {
    return fallo(e);
  }
}

export async function quitarDivisionAction(movimientoId: string): Promise<Resultado> {
  try {
    const ctx = await contextoFin();
    await exigirRol(ctx, "tesoreria_conciliador", { accion: "quitar la división" });
    if (!uuid(movimientoId)) return { ok: false, error: "Movimiento inválido." };
    const r = await quitarDivision(ctx, movimientoId);
    refrescar();
    return r;
  } catch (e) {
    return fallo(e);
  }
}
