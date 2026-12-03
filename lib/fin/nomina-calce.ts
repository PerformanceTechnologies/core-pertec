// Conciliar un cargo de NÓMINA de pago masivo con las facturas recibidas de cada proveedor. Lógica pura, sin base de datos ni
// «server-only»: la usan lib/fin/conciliar-nomina.ts (lee la nómina y aplica), la ventana «Revisar la nómina» y
// scripts/probar-nomina-calce.mts.
//
// En la cartola una nómina es UN solo cargo («NOMINA30.11.2026») aunque pague a muchos. Emisso entrega cada pago de la nómina con el
// RUT y el monto del beneficiario (no trae número de factura), y el Core ya liga cada nómina con su cargo de Tesorería. Acá se cruza
// cada pago con las facturas recibidas abiertas de ESE RUT, con la misma regla de los cargos (conciliacion-auto.ts):
//   · «Calza» = una sola combinación de facturas abiertas de ese RUT suma justo el monto del pago, y ningún otro pago de la nómina
//     la reclama. Es lo único que se ofrece conciliar de un clic: a cada proveedor le nace su pago, todos ligados al mismo cargo.
//   · Un pago a un RUT que NO es proveedor en el Core (sueldos, anticipos, honorarios) no se muestra: no se exponen nombre ni RUT de
//     personas; solo se cuenta cuántos son y cuánto suman. Los pagos rechazados o pendientes tampoco se concilian.
//   · Un proveedor conocido cuyo pago no calza exacto se muestra aparte, para conciliarlo a mano.

import { rutComparable } from "./reglas";
import {
  calzarMovimientos,
  resolverPagoProgramado,
  type DocumentoParaCalce,
  type MovimientoParaCalce,
  type PagoParaCalce,
  type ResolucionPago,
} from "./conciliacion-auto";

type Iso = string;

/** «Pagada», «Pagado»: lo que el banco ejecutó. Rechazado, en proceso o validado no cuentan. */
export const pagoEjecutado = (estado: string | null | undefined): boolean => /pagad/i.test(estado ?? "");

export interface LineaDeNomina {
  idLinea: string;
  rut: string;
  nombre: string | null;
  monto: number;
  estado: string;
}

export interface NominaParaCalce {
  idNomina: string;
  fechaPago: Iso | null;
  fechaCreacion: Iso;
  descripcion: string | null;
  estado: string;
  monto: number;
  lineas: LineaDeNomina[];
}

/** Un pago de la nómina a un proveedor, con las facturas que cubre: lo que se concilia de un clic. */
export interface PagoDeNomina {
  idLinea: string;
  rut: string;
  nombre: string;
  monto: number;
  documentoIds: string[];
  /** «nuevo»: nace el pago al conciliar. «liga»: la factura ya tenía ese pago programado y se marca pagado. */
  resolucion: Extract<ResolucionPago, { tipo: "nuevo" | "liga" }>;
}

export type MotivoSinCalce = "monto_no_calza" | "sin_facturas_abiertas" | "pago_programado_distinto";

/** Un pago a un proveedor conocido que no se puede conciliar de un clic. */
export interface PagoSinCalce {
  idLinea: string;
  rut: string;
  nombre: string;
  monto: number;
  motivo: MotivoSinCalce;
  /** Solo en «pago_programado_distinto»: el pago programado que choca. */
  pagoProgramado?: string;
}

export interface ResultadoNomina {
  pagos: PagoDeNomina[];
  sinCalce: PagoSinCalce[];
  /** Pagos a RUT que no son proveedores en el Core (sueldos, personas): solo se cuentan, no se muestran. */
  otras: { n: number; monto: number };
  /** Pagos que el banco no ejecutó (rechazados, en proceso): no se concilian. */
  noPagadas: { n: number; monto: number };
  /** Lo que suman los pagos que se concilian de un clic. */
  sumaCalzada: number;
}

const sumar = (xs: { monto: number }[]) => xs.reduce((s, x) => s + Math.round(x.monto), 0);

/**
 * Cruza cada pago de la nómina con las facturas recibidas abiertas de su RUT.
 * `proveedores` son los RUT (comparables) que tienen alguna factura recibida en el Core, abierta o no: solo esos se muestran.
 * `fecha` es la del cargo en el banco: una factura no se paga antes de existir.
 */
export function calzarNomina(
  nomina: Pick<NominaParaCalce, "lineas">,
  documentos: DocumentoParaCalce[],
  proveedores: ReadonlySet<string>,
  pagosExistentes: PagoParaCalce[],
  fecha: Iso,
): ResultadoNomina {
  const recibidos = documentos.filter((d) => d.direccion === "recibido" && d.pendiente > 0);
  const salida: ResultadoNomina = { pagos: [], sinCalce: [], otras: { n: 0, monto: 0 }, noPagadas: { n: 0, monto: 0 }, sumaCalzada: 0 };
  const candidatas: LineaDeNomina[] = [];
  const noPagadas: LineaDeNomina[] = [];
  const otras: LineaDeNomina[] = [];
  for (const l of nomina.lineas) {
    if (!pagoEjecutado(l.estado)) noPagadas.push(l);
    else if (!proveedores.has(rutComparable(l.rut) ?? "")) otras.push(l);
    else if (Math.round(l.monto) > 0) candidatas.push(l);
  }
  salida.noPagadas = { n: noPagadas.length, monto: sumar(noPagadas) };
  salida.otras = { n: otras.length, monto: sumar(otras) };

  // Cada pago es un «cargo» del mismo RUT: el mismo motor decide cuál calza exacto y detecta dos pagos que reclaman la misma factura.
  const movs: MovimientoParaCalce[] = candidatas.map((l) => ({ id: l.idLinea, fecha, glosa: l.nombre ?? "", monto: -Math.round(l.monto), contraparteRut: l.rut }));
  const { calces } = calzarMovimientos(movs, recibidos);
  const exactos = new Map(calces.filter((c) => c.nivel === "exacto").map((c) => [c.movimientoId, c]));
  const docPorId = new Map(recibidos.map((d) => [d.id, d]));

  for (const l of candidatas) {
    const nombre = l.nombre?.trim() || l.rut;
    const monto = Math.round(l.monto);
    const c = exactos.get(l.idLinea);
    const base = { idLinea: l.idLinea, rut: l.rut, nombre, monto };
    if (!c) {
      const abiertas = recibidos.some((d) => rutComparable(d.rutContraparte) === rutComparable(l.rut));
      salida.sinCalce.push({ ...base, motivo: abiertas ? "monto_no_calza" : "sin_facturas_abiertas" });
      continue;
    }
    const docs = c.documentoIds.map((id) => docPorId.get(id)).filter((d): d is DocumentoParaCalce => Boolean(d));
    const res = resolverPagoProgramado(docs, -monto, pagosExistentes);
    if (res.tipo === "choca") {
      salida.sinCalce.push({ ...base, motivo: "pago_programado_distinto", pagoProgramado: res.numero });
      continue;
    }
    salida.pagos.push({ ...base, documentoIds: c.documentoIds, resolucion: res });
  }
  salida.sumaCalzada = sumar(salida.pagos);
  return salida;
}

/** Lo que se ve de una nómina en la bandeja del banco sin abrirla (sin nombres ni RUT). */
export interface ResumenNomina {
  idNomina: string;
  /** Cuántos pagos trae la nómina. */
  pagos: number;
  /** Cuántos pagos a proveedores calzan con sus facturas (los que se concilian de un clic). */
  proveedores: number;
  /** Lo que suman esos pagos. */
  suma: number;
  /** El total de la nómina. */
  total: number;
}

export function resumenDeNomina(nomina: Pick<NominaParaCalce, "idNomina" | "monto" | "lineas">, r: ResultadoNomina): ResumenNomina {
  return { idNomina: nomina.idNomina, pagos: nomina.lineas.length, proveedores: r.pagos.length, suma: r.sumaCalzada, total: Math.round(nomina.monto) };
}

/** Lo que muestra la ventana «Revisar la nómina»: los pagos a proveedores que calzan, con sus facturas, y el resto en resumen. */
export interface DatosNomina {
  nomina: { idNomina: string; fechaPago: Iso | null; estado: string; descripcion: string | null; total: number; pagos: number };
  movimiento: { id: string; fecha: Iso; glosa: string; monto: number };
  pagos: (PagoDeNomina & { documentos: { id: string; etiqueta: string; fechaEmision: Iso; monto: number; porConciliar: boolean }[]; pagoProgramado: string | null })[];
  sinCalce: PagoSinCalce[];
  otras: ResultadoNomina["otras"];
  noPagadas: ResultadoNomina["noPagadas"];
  sumaCalzada: number;
}
