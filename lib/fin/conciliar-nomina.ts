import "server-only";
import { supabaseAdmin } from "../supabase-admin";
import { auditar, cargarVista, clasificacionHeredada, conciliarConMovimiento, leerPartes, periodoCerrado, registrarEvento, revienta, siguienteNumero, type ContextoFin } from "./datos";
import { documentosParaCalce, etiquetaDoc, resolverPagoProgramado } from "./conciliacion-auto";
import { esEmpresa, referenciaDeFactoring } from "./factoring";
import { asignarPago, calzarNomina, pagoEjecutado, resumenDeNomina, type AplicacionDePago, type DatosNomina, type NominaParaCalce, type ResumenNomina } from "./nomina-calce";
import { rutComparable } from "./reglas";
import type { AntesMovimiento, ResultadoConciliar } from "./conciliar-abonos";

// -----------------------------------------------------------------------------
//  Conciliar un cargo de NÓMINA de pago masivo con las facturas recibidas de cada proveedor (la regla de qué calza vive en
//  nomina-calce.ts). Emisso entrega los pagos de cada nómina (RUT, monto y estado de cada beneficiario) y el cron del banco ya
//  deja la nómina ligada a su cargo de Tesorería (fin_banco_nominas.movimiento_id). Acá se LEE esa nómina y se APLICA.
//
//  Al conciliar, a cada proveedor le nace su pago (ya pagado) con sus facturas, y TODOS quedan ligados al mismo cargo del banco; si
//  la factura ya tenía ese pago programado, se marca pagado ese en vez de crear otro. Un pago que no calza exacto (paga una parte de una
//  factura, hay dos iguales…) se concilia cuando la persona ELIGE las facturas: el pago se reparte entre ellas de la más antigua a la
//  más nueva y, si no alcanza a cubrirlas, la factura queda con su saldo (si estaba «por conciliar», deja de estarlo: el banco
//  muestra que no se pagó completa). Los pagos de la nómina que no son de
//  proveedores (sueldos, personas) o que no calzan quedan fuera: el cargo queda conciliado por lo que sí tiene factura.
//  Queda una tanda en la auditoría («conciliar_lote_pagos», la misma de los cargos) con lo de antes: el «Deshacer» de 7 días sirve.
//  Los nombres y RUT de personas nunca salen de acá: solo los de proveedores que ya existen en el Core.
// -----------------------------------------------------------------------------

type FilaNomina = {
  id: string; id_nomina: string; fecha_pago: string | null; fecha_creacion: string; descripcion: string | null; estado: string; monto: number | string; movimiento_id: string | null;
};
type FilaLinea = { nomina_id: string; id_linea: string; beneficiario: string | null; beneficiario_rut: string; monto: number | string; estado: string };

async function enLotes<T, R>(items: T[], tamano: number, f: (lote: T[]) => Promise<R[]>): Promise<R[]> {
  const salida: R[] = [];
  for (let i = 0; i < items.length; i += tamano) salida.push(...(await f(items.slice(i, i + tamano))));
  return salida;
}

/** Las nóminas del banco ligadas a esos movimientos (id del movimiento → nómina con sus pagos). Si falla la lectura, devuelve vacío. */
export async function leerNominasDeMovimientos(empresaId: string, movimientoIds: string[]): Promise<Map<string, NominaParaCalce>> {
  const salida = new Map<string, NominaParaCalce>();
  if (movimientoIds.length === 0) return salida;
  try {
    const filas = await enLotes(movimientoIds, 100, async (ids) => {
      const { data, error } = await supabaseAdmin
        .from("fin_banco_nominas")
        .select("id, id_nomina, fecha_pago, fecha_creacion, descripcion, estado, monto, movimiento_id")
        .eq("empresa_id", empresaId)
        .in("movimiento_id", ids);
      if (error) throw new Error(error.message);
      return (data ?? []) as FilaNomina[];
    });
    if (filas.length === 0) return salida;
    const lineas = await enLotes(filas.map((f) => f.id), 100, async (ids) => {
      const { data, error } = await supabaseAdmin
        .from("fin_banco_nomina_lineas")
        .select("nomina_id, id_linea, beneficiario, beneficiario_rut, monto, estado")
        .eq("empresa_id", empresaId)
        .in("nomina_id", ids);
      if (error) throw new Error(error.message);
      return (data ?? []) as FilaLinea[];
    });
    for (const f of filas) {
      if (!f.movimiento_id || salida.has(f.movimiento_id)) continue;
      salida.set(f.movimiento_id, {
        idNomina: f.id_nomina, fechaPago: f.fecha_pago, fechaCreacion: f.fecha_creacion, descripcion: f.descripcion, estado: f.estado, monto: Number(f.monto),
        lineas: lineas.filter((l) => l.nomina_id === f.id).map((l) => ({ idLinea: l.id_linea, rut: l.beneficiario_rut, nombre: l.beneficiario, monto: Number(l.monto), estado: l.estado })),
      });
    }
  } catch (e) {
    console.error(`[conciliar-nomina] no se pudieron leer las nóminas: ${e instanceof Error ? e.message : String(e)}`);
    return new Map();
  }
  return salida;
}

type Vista = Awaited<ReturnType<typeof cargarVista>>;

/** Los RUT (comparables) que son proveedores en el Core: los que tienen alguna factura recibida, abierta o no. */
export function rutsDeProveedores(vista: Vista): Set<string> {
  const s = new Set<string>();
  for (const d of vista.documentos) {
    if (d.direccion !== "recibido") continue;
    const r = rutComparable(d.rutContraparte);
    if (r) s.add(r);
  }
  return s;
}

/** Para la bandeja: de cada cargo sin ligar que es una nómina, cuántos pagos a proveedores calzan con sus facturas (sin nombres ni RUT). */
export async function resumenNominasDeMovimientos(vista: Vista, movimientoIds: string[]): Promise<Record<string, ResumenNomina>> {
  const cargos = vista.movimientos.filter((m) => movimientoIds.includes(m.id) && m.monto < 0 && m.conciliaciones === 0);
  const nominas = await leerNominasDeMovimientos(vista.empresa.id, cargos.map((m) => m.id));
  if (nominas.size === 0) return {};
  const docs = documentosParaCalce(vista.documentos);
  const proveedores = rutsDeProveedores(vista);
  const salida: Record<string, ResumenNomina> = {};
  try {
    for (const m of cargos) {
      const n = nominas.get(m.id);
      if (n) salida[m.id] = resumenDeNomina(n, calzarNomina(n, docs, proveedores, vista.pagos, m.fecha));
    }
  } catch (e) {
    // Es una ayuda: si algo raro en los datos hiciera fallar el cálculo, la bandeja sigue funcionando sin ella.
    console.warn("[conciliar-nomina] resumen de nóminas:", e instanceof Error ? e.message : e);
    return {};
  }
  return salida;
}

/** Para la ventana «Revisar la nómina»: los pagos a proveedores que calzan (con sus facturas) y el resto en resumen. null si el cargo no es una nómina. */
export async function datosNomina(vista: Vista, movimientoId: string): Promise<DatosNomina | null> {
  const m = vista.movimientos.find((x) => x.id === movimientoId);
  // Uno dividido se sigue pudiendo ligar línea por línea aunque ya tenga alguna factura.
  if (!m || m.monto >= 0 || (m.conciliaciones > 0 && !m.partes)) return null;
  const ligadas = new Set((m.partes ?? []).filter((p) => p.pago).map((p) => p.idLinea));
  const nomina = (await leerNominasDeMovimientos(vista.empresa.id, [m.id])).get(m.id);
  if (!nomina) return null;
  const docs = documentosParaCalce(vista.documentos);
  const docPorId = new Map(docs.map((d) => [d.id, d]));
  const r = calzarNomina(nomina, docs, rutsDeProveedores(vista), vista.pagos, m.fecha);
  return {
    nomina: { idNomina: nomina.idNomina, fechaPago: nomina.fechaPago, estado: nomina.estado, descripcion: nomina.descripcion, total: Math.round(nomina.monto), pagos: nomina.lineas.length },
    movimiento: { id: m.id, fecha: m.fecha, glosa: m.glosa, monto: m.monto },
    pagos: r.pagos.filter((p) => !ligadas.has(p.idLinea)).map((p) => ({
      ...p,
      documentos: p.documentoIds
        .map((id) => docPorId.get(id))
        .filter((d): d is NonNullable<typeof d> => Boolean(d))
        .map((d) => ({ id: d.id, etiqueta: etiquetaDoc(d), fechaEmision: d.fechaEmision, monto: Math.round(d.pendiente), porConciliar: d.porConciliar })),
      pagoProgramado: p.resolucion.tipo === "liga" ? p.resolucion.numero : null,
    })),
    sinCalce: r.sinCalce.filter((p) => !ligadas.has(p.idLinea)),
    otras: r.otras,
    noPagadas: r.noPagadas,
    sumaCalzada: r.sumaCalzada,
  };
}

interface Hecho {
  movimientoId: string;
  pagoId: string;
  modo: "nuevo" | "liga";
  documentoIds: string[];
  porConciliarIds: string[];
  antesPago: { fechaPago: string | null; cuentaId: string | null; referencia?: string | null } | null;
}

/** Lo que se pide conciliar de la nómina: un pago que calza exacto (solo su id) o uno que no, con las facturas que la persona eligió. */
export interface PedidoNomina {
  idLinea: string;
  documentoIds?: string[];
  /** El beneficiario es un factoring: las facturas elegidas son de otro proveedor, que se las cedió. */
  factoring?: boolean;
}

/** Un pago de la nómina ya resuelto: a qué facturas se aplica y cuánto a cada una. */
interface PagoAplicable {
  idLinea: string;
  nombre: string;
  monto: number;
  aplicaciones: AplicacionDePago[];
  resolucion: { tipo: "nuevo" } | { tipo: "liga"; pagoId: string; numero: string };
  /** A quién se le pagó, si fue por factoring. */
  factor?: string;
}

/**
 * Concilia los pagos de la nómina pedidos, si todavía calzan igual: a cada proveedor le nace su pago, ligado al cargo. El servidor
 * vuelve a calzar con los datos de ahora y solo aplica lo que coincide con lo pedido; un pago que no calzaba exacto solo se aplica
 * si la persona eligió facturas de ese mismo RUT que el pago alcanza a cubrir; o, si dijo que es factoring, facturas de otro
 * proveedor (solo en un cargo dividido y a una empresa). Registra una tanda («conciliar_lote_pagos») para
 * poder deshacerla.
 */
export async function conciliarNomina(ctx: ContextoFin, movimientoId: string, pedidos: PedidoNomina[]): Promise<ResultadoConciliar> {
  const vacio = (motivo: string): ResultadoConciliar => ({ aplicados: 0, omitidos: pedidos.length, motivos: [motivo], loteId: null });
  const vista = await cargarVista();
  const m = vista.movimientos.find((x) => x.id === movimientoId);
  if (!m) return vacio("ese movimiento no existe");
  // Las partes se leen de la base: pueden haberse guardado en este mismo pedido.
  const partes = (await leerPartes(ctx.empresa.id, m.id)) ?? [];
  const dividido = partes.length > 0;
  const conPago = new Set(partes.filter((p) => vista.pagos.some((x) => x.id === p.pago_id && x.estado !== "anulado" && x.movimientoId === m.id)).map((p) => p.id_linea as string));
  if (m.conciliaciones > 0 && !dividido) return vacio("el movimiento ya está ligado");
  if (m.monto >= 0) return vacio("una nómina es un cargo");
  const nomina = (await leerNominasDeMovimientos(ctx.empresa.id, [m.id])).get(m.id);
  if (!nomina) return vacio("el cargo no tiene una nómina del banco ligada");
  const docs = documentosParaCalce(vista.documentos);
  const docPorId = new Map(docs.map((d) => [d.id, d]));
  const hoy = calzarNomina(nomina, docs, rutsDeProveedores(vista), vista.pagos, m.fecha);
  const exactos = new Map(hoy.pagos.map((p) => [p.idLinea, p]));
  const porElegir = new Map(hoy.sinCalce.map((p) => [p.idLinea, p]));
  const ejecutadas = new Map(nomina.lineas.filter((l) => pagoEjecutado(l.estado)).map((l) => [l.idLinea, l]));

  const motivos = new Set<string>();
  let omitidos = 0;
  const omitir = (porQue: string) => {
    omitidos++;
    motivos.add(porQue);
  };
  // Lo que le queda por pagar a cada factura: dos pagos de la misma nómina no pueden gastar lo mismo dos veces.
  const restante = new Map(docs.map((d) => [d.id, Math.round(d.pendiente)]));

  const aplicables: PagoAplicable[] = [];
  const vistas = new Set<string>();
  for (const pedido of pedidos) {
    if (vistas.has(pedido.idLinea)) continue;
    vistas.add(pedido.idLinea);
    if (conPago.has(pedido.idLinea)) {
      omitir("esa línea ya tiene su factura ligada");
      continue;
    }
    if (dividido && !partes.some((p) => p.id_linea === pedido.idLinea)) {
      omitir("clasifica esa línea en «Dividir el cargo» antes de ligar su factura");
      continue;
    }
    const exacto = pedido.factoring ? undefined : exactos.get(pedido.idLinea);
    let candidato: PagoAplicable | null = null;
    if (exacto) {
      candidato = {
        idLinea: exacto.idLinea, nombre: exacto.nombre, monto: exacto.monto, resolucion: exacto.resolucion,
        aplicaciones: exacto.documentoIds.map((id) => ({ documentoId: id, monto: Math.round(docPorId.get(id)?.pendiente ?? 0), saldoQueda: 0 })),
      };
    } else {
      const linea = pedido.factoring ? ejecutadas.get(pedido.idLinea) : undefined;
      // El factoring no está entre los proveedores: su línea se toma de la nómina.
      const s = !pedido.factoring ? porElegir.get(pedido.idLinea)
        : linea && dividido && esEmpresa(linea.rut) ? { idLinea: linea.idLinea, rut: linea.rut, nombre: linea.nombre?.trim() || linea.rut, monto: Math.round(linea.monto) } : undefined;
      const ids = [...new Set(pedido.documentoIds ?? [])];
      if (!s || ids.length === 0) {
        omitir("ya no calza igual (alguien lo cambió)");
        continue;
      }
      const elegidas = ids.map((id) => docPorId.get(id));
      // Sin factoring las facturas son del que recibe la plata; con factoring, de otro (y de uno solo: el pago es de un proveedor).
      const mismoRut = (d: { rutContraparte: string }) => rutComparable(d.rutContraparte) === rutComparable(s.rut);
      if (elegidas.some((d) => !d || d.direccion !== "recibido" || mismoRut(d) === Boolean(pedido.factoring)) || new Set(elegidas.map((d) => rutComparable(d!.rutContraparte))).size > 1) {
        omitir(pedido.factoring ? `${s.nombre}: elige la factura que otro proveedor le cedió` : `${s.nombre}: elige facturas recibidas abiertas de ese mismo proveedor`);
        continue;
      }
      const reparto = asignarPago(s.monto, elegidas.map((d) => ({ id: d!.id, fechaEmision: d!.fechaEmision, pendiente: d!.pendiente })));
      if (reparto.sobra > 0) {
        omitir(`${s.nombre}: las facturas elegidas suman menos que el pago`);
        continue;
      }
      if (reparto.sinUsar.length > 0) {
        omitir(`${s.nombre}: elegiste facturas de más (el pago ya queda aplicado a las primeras)`);
        continue;
      }
      // Un pago programado de esas facturas: si cubre justo esto se liga ese; si no, no se crea un segundo pago.
      const res = resolverPagoProgramado(reparto.aplicaciones.map((a) => ({ id: a.documentoId, pendiente: a.monto })), -s.monto, vista.pagos);
      if (res.tipo === "choca") {
        omitir(`${s.nombre}: la factura ya tiene el pago programado ${res.numero} que no calza igual: lígalo a mano`);
        continue;
      }
      candidato = { idLinea: s.idLinea, nombre: s.nombre, monto: s.monto, aplicaciones: reparto.aplicaciones, resolucion: res, ...(pedido.factoring ? { factor: s.nombre } : {}) };
    }
    if (candidato.aplicaciones.some((a) => a.monto > (restante.get(a.documentoId) ?? 0))) {
      omitir(`${candidato.nombre}: una de sus facturas ya se usó en otro pago de esta nómina`);
      continue;
    }
    for (const a of candidato.aplicaciones) restante.set(a.documentoId, (restante.get(a.documentoId) ?? 0) - a.monto);
    aplicables.push(candidato);
  }
  if (aplicables.length === 0) return { aplicados: 0, omitidos, motivos: [...motivos], loteId: null };

  // La vista puede tener unos segundos: se revisa en la base que nadie ligó este movimiento mientras tanto.
  const { data: ya, error: eYa } = await supabaseAdmin.from("fin_conciliaciones").select("id").eq("empresa_id", ctx.empresa.id).eq("movimiento_id", m.id).limit(1);
  revienta("revisar el movimiento", eYa);
  if (ya?.length && !dividido) return vacio("el movimiento ya está ligado");
  const cerrado = await periodoCerrado(ctx.empresa.id, m.fecha);
  if (cerrado) return vacio(cerrado);
  const { data: fila } = await supabaseAdmin
    .from("fin_movimientos")
    .select("id, cuenta_id, categoria_id, subcategoria_id, clasificado_por, proyecto_id, tiene_respaldo, regla_id, ia_resultado")
    .eq("id", m.id)
    .eq("empresa_id", ctx.empresa.id)
    .maybeSingle();
  if (!fila) return vacio("el movimiento ya no existe");
  const antes: AntesMovimiento = {
    id: m.id, categoriaId: fila.categoria_id ?? null, subcategoriaId: fila.subcategoria_id ?? null, clasificadoPor: fila.clasificado_por ?? null,
    proyectoId: fila.proyecto_id ?? null, tieneRespaldo: Boolean(fila.tiene_respaldo), reglaId: fila.regla_id ?? null, iaResultado: fila.ia_resultado ?? null,
  };
  // El movimiento tiene una sola clasificación: la hereda de la compra con más monto entre todos los pagos que se concilian.
  const heredada = clasificacionHeredada(vista, "pago", null, aplicables.flatMap((p) => p.aplicaciones.map((a) => ({ documentoId: a.documentoId, monto: a.monto }))));

  const hechos: Hecho[] = [];
  let primero = true;
  let loteId: string | null = null;
  try {
    for (const p of aplicables) {
      const delPago = p.aplicaciones.map((a) => docPorId.get(a.documentoId)).filter((d): d is NonNullable<typeof d> => Boolean(d));
      if (delPago.length !== p.aplicaciones.length) {
        omitir("falta una factura");
        continue;
      }
      // Las «por conciliar» dejan de estarlo: si el pago las cubre completas, quedan pagadas; si no, quedan con su saldo.
      const porConciliarIds = delPago.filter((d) => d.porConciliar).map((d) => d.id);
      const textoFacturas = delPago.map(etiquetaDoc).join(", ");
      const referencia = p.factor
        ? referenciaDeFactoring(p.factor, `${textoFacturas} · nómina ${nomina.idNomina}`)
        : `Conciliado desde la nómina ${nomina.idNomina}: ${textoFacturas}`.slice(0, 200);
      let pagoId: string;
      let numero: string;
      let modo: Hecho["modo"];
      let antesPago: Hecho["antesPago"] = null;
      if (p.resolucion.tipo === "liga") {
        const { data: previo } = await supabaseAdmin.from("fin_pagos").select("id, estado, fecha_pago, cuenta_id, movimiento_id, referencia").eq("id", p.resolucion.pagoId).eq("empresa_id", ctx.empresa.id).maybeSingle();
        if (!previo || previo.estado !== "programado" || previo.movimiento_id) {
          omitir(`el pago ${p.resolucion.numero} ya no está programado`);
          continue;
        }
        antesPago = {
          fechaPago: (previo.fecha_pago as string | null) ?? null, cuentaId: (previo.cuenta_id as string | null) ?? null,
          ...(p.factor ? { referencia: (previo.referencia as string | null) ?? null } : {}),
        };
        const { data: tocado, error } = await supabaseAdmin
          .from("fin_pagos")
          .update({ estado: "pagado", fecha_pago: m.fecha, cuenta_id: fila.cuenta_id ?? null, movimiento_id: m.id, ...(p.factor ? { referencia } : {}) })
          .eq("id", p.resolucion.pagoId)
          .eq("empresa_id", ctx.empresa.id)
          .eq("estado", "programado")
          .select("id");
        revienta("marcar el pago", error);
        if (!tocado?.length) {
          omitir(`el pago ${p.resolucion.numero} ya no está programado`);
          continue;
        }
        pagoId = p.resolucion.pagoId;
        numero = p.resolucion.numero;
        modo = "liga";
      } else {
        const proveedorId = vista.documentos.find((x) => x.id === delPago[0].id)?.contraparteId ?? null;
        numero = await siguienteNumero(ctx.empresa.id, "pago", "PAG");
        const { data: pago, error } = await supabaseAdmin
          .from("fin_pagos")
          .insert({
            empresa_id: ctx.empresa.id, numero, proveedor_id: proveedorId, fecha_programada: m.fecha, fecha_pago: m.fecha, monto: p.monto, estado: "pagado", cuenta_id: fila.cuenta_id ?? null,
            movimiento_id: m.id, medio: "transferencia", referencia, creado_por: ctx.usuario.correo,
          })
          .select("id")
          .single();
        revienta("registrar el pago", error);
        pagoId = pago!.id as string;
        const { error: eApl } = await supabaseAdmin.from("fin_pago_aplicaciones").insert(p.aplicaciones.map((a) => ({ pago_id: pagoId, documento_id: a.documentoId, monto: a.monto })));
        if (eApl) {
          await supabaseAdmin.from("fin_pagos").delete().eq("id", pagoId);
          revienta("aplicar el pago a las facturas", eApl);
        }
        modo = "nuevo";
      }
      // Desde acá el pago ya existe y está ligado: se anota en la tanda ANTES de seguir, para poder deshacerlo aunque algo falle después.
      // Dividido: la clasificación la llevan las partes, el movimiento no hereda nada.
      await conciliarConMovimiento(ctx.empresa.id, m.id, "pago", pagoId, p.monto, primero && !dividido ? heredada : null);
      primero = false;
      hechos.push({ movimientoId: m.id, pagoId, modo, documentoIds: delPago.map((d) => d.id), porConciliarIds, antesPago });
      if (dividido) {
        const { error } = await supabaseAdmin.from("fin_movimiento_partes").update({ pago_id: pagoId }).eq("empresa_id", ctx.empresa.id).eq("movimiento_id", m.id).eq("id_linea", p.idLinea);
        revienta("anotar el pago en la división", error);
      }
      if (porConciliarIds.length) {
        const { error } = await supabaseAdmin.from("fin_documentos").update({ por_conciliar: false }).in("id", porConciliarIds).eq("empresa_id", ctx.empresa.id);
        revienta("quitar «por conciliar»", error);
      }
      const conSaldo = p.aplicaciones.filter((a) => a.saldoQueda > 0 || (docPorId.get(a.documentoId) && a.monto < Math.round(docPorId.get(a.documentoId)!.pendiente)));
      await auditar(
        ctx, "fin_pagos", pagoId, modo === "liga" ? "pagar" : "crear",
        `Pago ${numero} por ${p.monto}, conciliado desde la nómina ${nomina.idNomina} con ${textoFacturas}${modo === "liga" ? " (era un pago programado)" : ""}${conSaldo.length ? " (pago parcial: la factura queda con saldo)" : ""}${p.factor ? `. Factoring: se le pagó a ${p.factor}` : ""}`,
      );
      await registrarEvento(ctx, "pago_registrado", "pago", pagoId, { monto: p.monto });
    }
  } finally {
    if (hechos.length) {
      const { data, error } = await supabaseAdmin
        .from("fin_auditoria")
        .insert({
          empresa_id: ctx.empresa.id, tabla: "fin_pagos", registro_id: null, accion: "conciliar_lote_pagos", usuario: ctx.usuario.correo,
          detalle: `${hechos.length} pago(s) a proveedores de la nómina ${nomina.idNomina} conciliado(s) con sus facturas desde el banco`,
          antes: { movs: [antes] },
          despues: { items: hechos },
        })
        .select("id")
        .single();
      if (error) console.warn("[fin] auditoría de la conciliación de la nómina:", error.message);
      loteId = (data?.id as string | undefined) ?? null;
    }
  }
  return { aplicados: hechos.length, omitidos, motivos: [...motivos], loteId };
}
