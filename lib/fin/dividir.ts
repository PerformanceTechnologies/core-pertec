import "server-only";
import { supabaseAdmin } from "../supabase-admin";
import { auditar, cargarVista, periodoCerrado, revienta, type ContextoFin } from "./datos";
import { conciliarNomina, leerNominasDeMovimientos, rutsDeProveedores, type PedidoNomina } from "./conciliar-nomina";
import { documentosParaCalce, etiquetaDoc } from "./conciliacion-auto";
import { esEmpresa, factorDeReferencia } from "./factoring";
import { calzarNomina, pagoEjecutado } from "./nomina-calce";
import { validarDivision, type PedidoParte } from "./partes";
import { rutComparable } from "./reglas";

// -----------------------------------------------------------------------------
//  Dividir un cargo de nómina: cada pago de la nómina con su categoría y proyecto, y, si es de un proveedor, ligado a su
//  factura. Las partes se guardan aparte (fin_movimiento_partes) y el movimiento no se toca: quitar la división lo deja como
//  estaba. Los nombres y RUT de personas nunca salen de acá: solo los de proveedores y empresas (un factoring hay que nombrarlo).
// -----------------------------------------------------------------------------

export interface LineaDividible {
  idLinea: string;
  monto: number;
  /** El proveedor o la empresa; null si es una persona que no es proveedor en el Core (no se muestra quién es). */
  nombre: string | null;
  /** RUT comparable, solo si es una empresa: puede ser un factoring que cobra la factura de otro. */
  rutEmpresa: string | null;
  /** El pago ligado fue por factoring. */
  porFactoring: boolean;
  parte: { categoriaId: string; subcategoriaId: string | null; proyectoId: string | null } | null;
  /** Número del pago ya ligado a esta línea. */
  pago: string | null;
  /** La factura (o facturas) que calza exacto con este pago. */
  exacta: string | null;
  /** Si no calza exacto: las facturas abiertas del proveedor que se pueden elegir. */
  candidatas: { id: string; etiqueta: string; pendiente: number; fechaEmision: string }[];
}

export interface DatosDivision {
  idNomina: string;
  total: number;
  tieneRespaldo: boolean;
  lineas: LineaDividible[];
  /** Facturas recibidas abiertas y ya emitidas a la fecha del cargo: las que un factoring puede estar cobrando. */
  cedibles: { id: string; etiqueta: string; proveedor: string; rut: string; pendiente: number; fechaEmision: string }[];
}

export async function datosDivision(movimientoId: string): Promise<DatosDivision | null> {
  const vista = await cargarVista();
  const m = vista.movimientos.find((x) => x.id === movimientoId);
  // Uno ya ligado entero a facturas (sin dividir) no se divide: se deshace la conciliación primero.
  if (!vista.divisionDisponible || !m || m.monto >= 0 || (m.conciliaciones > 0 && !m.partes)) return null;
  const nomina = (await leerNominasDeMovimientos(vista.empresa.id, [m.id])).get(m.id);
  if (!nomina) return null;
  const docs = documentosParaCalce(vista.documentos);
  const docPorId = new Map(docs.map((d) => [d.id, d]));
  const calce = calzarNomina(nomina, docs, rutsDeProveedores(vista), vista.pagos, m.fecha);
  const exactos = new Map(calce.pagos.map((p) => [p.idLinea, p]));
  const porElegir = new Map(calce.sinCalce.map((p) => [p.idLinea, p]));
  const partes = new Map((m.partes ?? []).map((p) => [p.idLinea, p]));
  const lineas = nomina.lineas
    .filter((l) => pagoEjecutado(l.estado))
    .map((l): LineaDividible => {
      const parte = partes.get(l.idLinea);
      const exacto = parte?.pago ? undefined : exactos.get(l.idLinea);
      const otro = parte?.pago ? undefined : porElegir.get(l.idLinea);
      const empresa = esEmpresa(l.rut);
      return {
        idLinea: l.idLinea,
        monto: Math.round(l.monto),
        nombre: exactos.get(l.idLinea)?.nombre ?? porElegir.get(l.idLinea)?.nombre ?? (empresa ? l.nombre?.trim() || null : null),
        rutEmpresa: empresa ? rutComparable(l.rut) : null,
        porFactoring: Boolean(parte?.pago && factorDeReferencia(vista.pagos.find((p) => p.id === parte.pago!.id)?.referencia)),
        parte: parte ? { categoriaId: parte.categoriaId, subcategoriaId: parte.subcategoriaId, proyectoId: parte.proyectoId } : null,
        pago: parte?.pago?.numero ?? null,
        exacta: exacto ? exacto.documentoIds.map((id) => docPorId.get(id)).filter((d): d is NonNullable<typeof d> => Boolean(d)).map(etiquetaDoc).join(" + ") : null,
        candidatas: (otro?.candidatas ?? []).map((c) => ({ id: c.id, etiqueta: c.etiqueta, pendiente: c.pendiente, fechaEmision: c.fechaEmision })),
      };
    })
    .sort((a, b) => Number(Boolean(b.nombre)) - Number(Boolean(a.nombre)) || b.monto - a.monto);
  const cedibles = docs
    .filter((d) => d.direccion === "recibido" && d.fechaEmision <= m.fecha)
    .sort((a, b) => b.fechaEmision.localeCompare(a.fechaEmision) || a.id.localeCompare(b.id))
    .map((d) => ({ id: d.id, etiqueta: etiquetaDoc(d), proveedor: d.razonSocial ?? d.rutContraparte, rut: rutComparable(d.rutContraparte), pendiente: Math.round(d.pendiente), fechaEmision: d.fechaEmision }));
  return { idNomina: nomina.idNomina, total: Math.round(Math.abs(m.monto)), tieneRespaldo: m.partes ? m.tieneRespaldo : true, lineas, cedibles };
}

export interface PedidoLinea extends PedidoParte {
  /** Ligar además la factura: la que calza exacto (sin documentoIds) o las elegidas. */
  ligar?: boolean;
  documentoIds?: string[];
  /** La factura elegida es de otro proveedor, que se la cedió a quien recibió la plata. */
  factoring?: boolean;
}

export type ResultadoDivision = { ok: true; mensaje: string } | { ok: false; error: string };

export async function guardarDivision(ctx: ContextoFin, movimientoId: string, pedidos: PedidoLinea[], tieneRespaldo: boolean): Promise<ResultadoDivision> {
  const vista = await cargarVista();
  const m = vista.movimientos.find((x) => x.id === movimientoId);
  if (!vista.divisionDisponible) return { ok: false, error: "Falta correr la migración 0032 en la base de datos." };
  if (!m || m.monto >= 0) return { ok: false, error: "Solo se divide un cargo del banco." };
  if (m.conciliaciones > 0 && !m.partes) return { ok: false, error: "Este cargo ya está ligado a facturas: deshaz la conciliación para dividirlo." };
  const nomina = (await leerNominasDeMovimientos(ctx.empresa.id, [m.id])).get(m.id);
  if (!nomina) return { ok: false, error: "Este cargo no tiene una nómina del banco ligada." };
  const antes = m.partes ?? [];
  const division = validarDivision({
    montoCargo: m.monto,
    lineas: nomina.lineas.filter((l) => pagoEjecutado(l.estado)),
    pedidos,
    categorias: vista.categorias,
    subcategorias: vista.subcategorias,
    proyectos: new Set(vista.proyectos.map((p) => p.id)),
    ligadas: new Set(antes.filter((p) => p.pago).map((p) => p.idLinea)),
  });
  if (!division.ok) return division;
  if (division.partes.length === 0 && antes.length === 0) return { ok: false, error: "Clasifica al menos una línea." };
  const cerrado = await periodoCerrado(ctx.empresa.id, m.fecha);
  if (cerrado) return { ok: false, error: cerrado };

  // Sin pago_id en la fila: al volver a guardar, el pago ya ligado se conserva.
  if (division.partes.length > 0) {
    const { error } = await supabaseAdmin.from("fin_movimiento_partes").upsert(
      division.partes.map((p) => ({
        empresa_id: ctx.empresa.id, movimiento_id: m.id, id_linea: p.idLinea, monto: p.monto, categoria_id: p.categoriaId, subcategoria_id: p.subcategoriaId,
        proyecto_id: p.proyectoId, creado_por: ctx.usuario.correo,
      })),
      { onConflict: "movimiento_id,id_linea" },
    );
    revienta("guardar la división", error);
  }
  const quedan = new Set(division.partes.map((p) => p.idLinea));
  const sobran = antes.map((p) => p.idLinea).filter((id) => !quedan.has(id));
  if (sobran.length > 0) {
    const { error } = await supabaseAdmin.from("fin_movimiento_partes").delete().eq("empresa_id", ctx.empresa.id).eq("movimiento_id", m.id).in("id_linea", sobran);
    revienta("quitar líneas de la división", error);
  }
  if (tieneRespaldo !== m.tieneRespaldo) {
    const { error } = await supabaseAdmin.from("fin_movimientos").update({ tiene_respaldo: tieneRespaldo, actualizado_en: new Date().toISOString() }).eq("id", m.id).eq("empresa_id", ctx.empresa.id);
    revienta("marcar el respaldo", error);
  }
  const total = division.partes.reduce((s, p) => s + p.monto, 0);
  await auditar(ctx, "fin_movimientos", m.id, "dividir", `Cargo dividido: ${division.partes.length} de ${nomina.lineas.length} pagos de la nómina ${nomina.idNomina} clasificados (${total} de ${Math.round(Math.abs(m.monto))})`);
  if (division.partes.length === 0) return { ok: true, mensaje: "División quitada." };

  const ligar: PedidoNomina[] = pedidos
    .filter((p) => p.ligar && quedan.has(p.idLinea) && !antes.some((a) => a.idLinea === p.idLinea && a.pago))
    .map((p) => ({ idLinea: p.idLinea, ...(p.documentoIds?.length ? { documentoIds: p.documentoIds } : {}), ...(p.factoring ? { factoring: true } : {}) }));
  if (ligar.length === 0) return { ok: true, mensaje: "División guardada." };
  const r = await conciliarNomina(ctx, m.id, ligar);
  const omitidas = r.omitidos ? ` ${r.omitidos} no se ligaron (${r.motivos.join("; ")}): quedaron clasificadas sin factura.` : "";
  return { ok: true, mensaje: `División guardada. ${r.aplicados} factura(s) ligada(s).${omitidas}` };
}

/** Borra las partes: el cargo vuelve a como estaba. Con facturas ligadas no se puede: el cargo quedaría ligado a medias y sin forma de volver a dividirlo. */
export async function quitarDivision(ctx: ContextoFin, movimientoId: string): Promise<ResultadoDivision> {
  const vista = await cargarVista();
  const m = vista.movimientos.find((x) => x.id === movimientoId);
  if (!m?.partes) return { ok: false, error: "Ese cargo no está dividido." };
  const pagos = m.partes.filter((p) => p.pago).map((p) => p.pago!.numero);
  if (pagos.length) return { ok: false, error: `Primero anula ${pagos.join(", ")} en Compras y pagos; después se puede quitar la división.` };
  const cerrado = await periodoCerrado(ctx.empresa.id, m.fecha);
  if (cerrado) return { ok: false, error: cerrado };
  const { error } = await supabaseAdmin.from("fin_movimiento_partes").delete().eq("empresa_id", ctx.empresa.id).eq("movimiento_id", m.id);
  revienta("quitar la división", error);
  const detalle = m.partes.map((p) => `${p.monto} ${p.categoriaNombre}${p.subcategoriaNombre ? ` › ${p.subcategoriaNombre}` : ""}`).join("; ");
  await auditar(ctx, "fin_movimientos", m.id, "quitar_division", `División quitada. Tenía: ${detalle}`.slice(0, 500));
  return { ok: true, mensaje: "División quitada." };
}
