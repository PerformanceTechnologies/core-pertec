// Conciliar un cargo de NÓMINA de pago masivo con las facturas recibidas de cada proveedor. Lógica pura, sin base de datos ni
// «server-only»: la usan lib/fin/conciliar-nomina.ts (lee la nómina y aplica), la ventana «Revisar la nómina» y
// scripts/probar-nomina-calce.mts.
//
// En la cartola una nómina es UN solo cargo («NOMINA30.11.2026») aunque pague a muchos. Emisso entrega cada pago de la nómina con el
// RUT y el monto del beneficiario (no trae número de factura), y el Core ya liga cada nómina con su cargo de Tesorería. Acá se cruza
// cada pago con las facturas recibidas abiertas de ESE RUT, con la misma regla de los cargos (conciliacion-auto.ts):
//   · «Calza» = una sola combinación de facturas abiertas de ese RUT suma justo el monto del pago, y ningún otro pago de la nómina
//     la reclama. Es lo que se ofrece conciliar de un clic: a cada proveedor le nace su pago, todos ligados al mismo cargo.
//   · «Por elegir»: el proveedor es conocido pero el pago no calza exacto (paga una parte de una factura, hay dos facturas iguales,
//     hay una diferencia por retención o ajuste). Se le muestran las facturas abiertas de ese RUT, con la razón de cada una, y la
//     persona elige; el pago se aplica a las elegidas, de la más antigua a la más nueva, y lo que no alcanza queda como saldo.
//   · Un pago a un RUT que NO es proveedor en el Core (sueldos, anticipos, honorarios) no se muestra: no se exponen nombre ni RUT de
//     personas; solo se cuenta cuántos son y cuánto suman. Los pagos rechazados o pendientes tampoco se concilian.

import { rutComparable } from "./reglas";
import {
  calzarMovimientos,
  etiquetaDoc,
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

export type MotivoSinCalce = "monto_no_calza" | "ambigua" | "disputada" | "sin_facturas_abiertas" | "pago_programado_distinto";

/** Por qué una factura se le ofrece a un pago que no calza exacto. */
export type RazonCandidata = "mismo_monto" | "fraccion" | "monto_cercano";

/** Una factura abierta del mismo RUT que podría ser la que paga este pago. */
export interface CandidataDePago {
  id: string;
  /** «FAC 224». */
  etiqueta: string;
  fechaEmision: Iso;
  /** Lo que falta por pagar de la factura. */
  pendiente: number;
  porConciliar: boolean;
  razones: RazonCandidata[];
  /** Solo con «fraccion»: el pago es 1/divisor de la factura (2 = la mitad). */
  divisor: number | null;
}

/** Un pago a un proveedor conocido que no se puede conciliar de un clic. */
export interface PagoSinCalce {
  idLinea: string;
  rut: string;
  nombre: string;
  monto: number;
  motivo: MotivoSinCalce;
  /** Solo en «pago_programado_distinto»: el pago programado que choca. */
  pagoProgramado?: string;
  /** Las facturas abiertas de ese RUT entre las que se puede elegir, las más probables primero (vacío si no tiene). */
  candidatas: CandidataDePago[];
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

/** Cuántas facturas se ofrecen como máximo a un pago que hay que elegir. */
export const MAX_CANDIDATAS = 12;
/** El pago es 1/k de la factura para k de 2 a este valor (la mitad, un tercio…). */
const MAX_DIVISOR = 12;
/** «Monto parecido»: dentro de lo mayor entre $1.000 y este porcentaje del pago. */
const PARECIDO_PORCENTAJE = 0.05;
const PARECIDO_MINIMO = 1_000;

/** Si el pago es justo una fracción de la factura (la mitad, un tercio…), devuelve cuántas veces cabe; null si no. */
export function divisorExacto(pendiente: number, monto: number): number | null {
  const p = Math.round(pendiente);
  const m = Math.round(monto);
  if (m <= 0 || p <= m) return null;
  for (let k = 2; k <= MAX_DIVISOR; k++) if (Math.abs(p - m * k) <= 1) return k;
  return null;
}

/** «la mitad», «un tercio», «1/7». */
export function nombreDeFraccion(divisor: number): string {
  return ({ 2: "la mitad", 3: "un tercio", 4: "un cuarto", 5: "un quinto", 10: "un décimo" } as Record<number, string>)[divisor] ?? `1/${divisor}`;
}

/**
 * Las facturas abiertas de un RUT que podrían ser las que paga un pago que no calza exacto, las más probables primero: la del
 * mismo monto (hay otra igual), la que el pago paga por mitades o tercios, y las de monto parecido; a igual probabilidad, la más
 * antigua primero (así se suelen pagar). Una factura posterior al cargo no se ofrece: no se paga antes de existir.
 */
export function candidatasParaPago(monto: number, documentos: DocumentoParaCalce[], rut: string, fecha: Iso): CandidataDePago[] {
  const m = Math.round(monto);
  const tolerancia = Math.max(PARECIDO_MINIMO, Math.round(m * PARECIDO_PORCENTAJE));
  const delRut = rutComparable(rut);
  return documentos
    .filter((d) => d.direccion === "recibido" && d.pendiente > 0 && rutComparable(d.rutContraparte) === delRut && d.fechaEmision <= fecha)
    .map((d) => {
      const pendiente = Math.round(d.pendiente);
      const razones: RazonCandidata[] = [];
      let puntos = 0;
      const divisor = divisorExacto(pendiente, m);
      if (pendiente === m) {
        razones.push("mismo_monto");
        puntos = 60;
      } else if (divisor) {
        razones.push("fraccion");
        puntos = 55;
      } else if (Math.abs(pendiente - m) <= tolerancia) {
        razones.push("monto_cercano");
        puntos = 40;
      }
      const c: CandidataDePago = { id: d.id, etiqueta: etiquetaDoc(d), fechaEmision: d.fechaEmision, pendiente, porConciliar: d.porConciliar, razones, divisor };
      return { c, puntos };
    })
    .sort((a, b) => b.puntos - a.puntos || a.c.fechaEmision.localeCompare(b.c.fechaEmision) || a.c.id.localeCompare(b.c.id))
    .slice(0, MAX_CANDIDATAS)
    .map((x) => x.c);
}

export interface AplicacionDePago {
  documentoId: string;
  /** Cuánto del pago se aplica a esta factura. */
  monto: number;
  /** Lo que le queda por pagar a la factura después de este pago. */
  saldoQueda: number;
}

/**
 * Reparte el monto de un pago entre las facturas elegidas, de la más antigua a la más nueva, cada una hasta lo que le falta. `sobra`
 * es lo que no alcanzó a aplicarse (las facturas elegidas suman menos que el pago); `sinUsar` son las elegidas de más, a las que el
 * pago ya no llega.
 */
export function asignarPago(monto: number, documentos: { id: string; fechaEmision: Iso; pendiente: number }[]): { aplicaciones: AplicacionDePago[]; sobra: number; sinUsar: string[] } {
  let restante = Math.round(monto);
  const aplicaciones: AplicacionDePago[] = [];
  const sinUsar: string[] = [];
  const orden = [...documentos].sort((a, b) => a.fechaEmision.localeCompare(b.fechaEmision) || a.id.localeCompare(b.id));
  for (const d of orden) {
    const pendiente = Math.round(d.pendiente);
    if (restante <= 0) {
      sinUsar.push(d.id);
      continue;
    }
    const aplica = Math.min(restante, pendiente);
    aplicaciones.push({ documentoId: d.id, monto: aplica, saldoQueda: pendiente - aplica });
    restante -= aplica;
  }
  return { aplicaciones, sobra: restante, sinUsar };
}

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
  const noExactos = new Map(calces.filter((c) => c.nivel !== "exacto").map((c) => [c.movimientoId, c]));
  const docPorId = new Map(recibidos.map((d) => [d.id, d]));

  for (const l of candidatas) {
    const nombre = l.nombre?.trim() || l.rut;
    const monto = Math.round(l.monto);
    const c = exactos.get(l.idLinea);
    const base = { idLinea: l.idLinea, rut: l.rut, nombre, monto };
    const sinCalce = (motivo: MotivoSinCalce, extra: { pagoProgramado?: string } = {}) =>
      salida.sinCalce.push({ ...base, motivo, ...extra, candidatas: candidatasParaPago(monto, recibidos, l.rut, fecha) });
    if (!c) {
      const otro = noExactos.get(l.idLinea);
      const abiertas = recibidos.some((d) => rutComparable(d.rutContraparte) === rutComparable(l.rut));
      sinCalce(!abiertas ? "sin_facturas_abiertas" : otro?.nivel === "ambiguo" ? (otro.disputado ? "disputada" : "ambigua") : "monto_no_calza");
      continue;
    }
    const docs = c.documentoIds.map((id) => docPorId.get(id)).filter((d): d is DocumentoParaCalce => Boolean(d));
    const res = resolverPagoProgramado(docs, -monto, pagosExistentes);
    if (res.tipo === "choca") {
      sinCalce("pago_programado_distinto", { pagoProgramado: res.numero });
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
  /** Cuántos pagos a proveedores no calzan exacto pero tienen facturas entre las que elegir. */
  porElegir: number;
  /** El total de la nómina. */
  total: number;
}

export function resumenDeNomina(nomina: Pick<NominaParaCalce, "idNomina" | "monto" | "lineas">, r: ResultadoNomina): ResumenNomina {
  return {
    idNomina: nomina.idNomina,
    pagos: nomina.lineas.length,
    proveedores: r.pagos.length,
    suma: r.sumaCalzada,
    porElegir: r.sinCalce.filter((s) => s.candidatas.length > 0).length,
    total: Math.round(nomina.monto),
  };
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
