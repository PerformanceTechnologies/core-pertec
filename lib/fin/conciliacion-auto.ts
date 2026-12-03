// Calce automático entre el banco y los documentos: dado un abono (o un cargo) del banco, a qué facturas corresponde.
// Lógica pura, sin base de datos ni «server-only»: la usan la pantalla de prueba de Tesorería y scripts/probar-calce-auto.mts.
//
// Esta primera versión SOLO PROPONE: no escribe nada. Sirve para medir, con los datos reales, cuántos cobros y pagos
// calzarían solos antes de dejar que se apliquen. La regla:
//  · Un abono se calza con facturas EMITIDAS del mismo RUT; un cargo, con RECIBIDAS.
//  · «Exacto»: hay UNA sola combinación de facturas abiertas de ese RUT cuya suma es justo el monto del banco. Es lo único
//    que más adelante podría aplicarse solo.
//  · «Ambiguo»: hay varias combinaciones exactas, o dos movimientos se disputan la misma factura: lo decide una persona.
//  · «Con diferencia»: la mejor combinación difiere poco (retención, redondeo, comisión): lo revisa una persona.
//  · Sin calce: el movimiento no trae RUT, el RUT no tiene facturas abiertas, o el monto no calza con nada.
//
// «Abierta» es lo que todavía se debe (saldo) o, si está «pagada, por conciliar», lo que se pagó fuera del Core y aún no
// se liga al banco (total menos lo aplicado): son justo las que este calce viene a resolver.

import { rutComparable } from "./reglas";
import type { Documento, MovimientoVista } from "./datos";

type Iso = string;

export interface MovimientoParaCalce {
  id: string;
  fecha: Iso;
  glosa: string;
  /** + abono, − cargo. */
  monto: number;
  contraparteRut: string | null;
}

export interface DocumentoParaCalce {
  id: string;
  direccion: "emitido" | "recibido";
  tipoDte: number;
  folio: string;
  fechaEmision: Iso;
  rutContraparte: string;
  razonSocial: string | null;
  /** Lo que falta por cobrar o pagar de este documento. */
  pendiente: number;
  porConciliar: boolean;
}

export type NivelCalce = "exacto" | "con_diferencia" | "ambiguo";
export type MotivoSinCalce = "sin_rut" | "rut_sin_documentos" | "monto_no_calza";

export interface Calce {
  movimientoId: string;
  nivel: NivelCalce;
  documentoIds: string[];
  /** Suma de lo pendiente de esas facturas. */
  suma: number;
  /** Monto del banco menos la suma: positivo = el banco movió de más; negativo = de menos. 0 en exacto y ambiguo. */
  diferencia: number;
  /** Otras combinaciones exactas (solo en «ambiguo»). */
  alternativas: string[][];
  /** Una factura de este calce exacto también la reclama otro movimiento: por eso quedó «ambiguo». */
  disputado: boolean;
}

export interface SinCalce {
  movimientoId: string;
  motivo: MotivoSinCalce;
  /** Facturas abiertas del RUT que se probaron. */
  candidatos: number;
}

export interface ResultadoCalce {
  calces: Calce[];
  sinCalce: SinCalce[];
}

/** Hasta cuántas facturas puede juntar un solo pago. */
export const MAX_FACTURAS_POR_CALCE = 8;
/** Con más facturas abiertas que esto (de un mismo RUT), se prueban las más recientes anteriores al pago. */
export const MAX_CANDIDATOS = 30;
/** Diferencia que se tolera para proponer un calce «con diferencia»: lo mayor entre $1.000 y 0,5 % del monto. */
export const TOLERANCIA_MINIMA = 1_000;
export const TOLERANCIA_PORCENTAJE = 0.005;
/** Tope de pasos de la búsqueda por movimiento: si se pasa, no se adivina y el movimiento queda sin calce. */
const MAX_NODOS = 200_000;
const MAX_EXACTAS = 3;

/** Los tipos de documento que mueven dinero y se cobran o pagan (las notas de crédito rebajan a su factura; las guías no valen plata). */
export const TIPOS_CALZABLES: { emitido: readonly number[]; recibido: readonly number[] } = { emitido: [33, 34, 56], recibido: [33, 34, 46, 56] };

interface Busqueda {
  exactas: number[][];
  mejor: { indices: number[]; dif: number } | null;
}

/**
 * Combinaciones de `montos` (de mayor a menor) que suman `objetivo`, y la que más se acerca dentro de `tolerancia`.
 * Poda por arriba (pasarse) y por abajo (aunque se sume todo lo que queda, no alcanza); se detiene al juntar
 * MAX_EXACTAS exactas o al pasar el tope de pasos.
 */
function buscar(montos: number[], objetivo: number, tolerancia: number): Busqueda {
  const n = montos.length;
  const resto = new Array<number>(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i--) resto[i] = resto[i + 1] + montos[i];
  const exactas: number[][] = [];
  const estado: { mejor: Busqueda["mejor"]; nodos: number; cortada: boolean } = { mejor: null, nodos: 0, cortada: false };
  const actual: number[] = [];

  const ir = (desde: number, suma: number): void => {
    if (estado.cortada) return;
    if (++estado.nodos > MAX_NODOS) {
      estado.cortada = true;
      return;
    }
    const dif = objetivo - suma;
    if (actual.length > 0 && Math.abs(dif) <= tolerancia) {
      if (dif === 0) exactas.push([...actual]);
      else if (!estado.mejor || Math.abs(dif) < Math.abs(estado.mejor.dif) || (Math.abs(dif) === Math.abs(estado.mejor.dif) && actual.length < estado.mejor.indices.length)) {
        estado.mejor = { indices: [...actual], dif };
      }
    }
    if (exactas.length >= MAX_EXACTAS || actual.length >= MAX_FACTURAS_POR_CALCE) return;
    for (let j = desde; j < n; j++) {
      if (suma + resto[j] < objetivo - tolerancia) break; // aunque se sume todo lo que queda, no se llega
      if (suma + montos[j] > objetivo + tolerancia) continue; // este se pasa; los siguientes son menores
      actual.push(j);
      ir(j + 1, suma + montos[j]);
      actual.pop();
      if (estado.cortada || exactas.length >= MAX_EXACTAS) return;
    }
  };
  ir(0, 0);
  // Pasarse del tope de pasos sin una exacta: no se propone nada a medias.
  if (estado.cortada && exactas.length === 0) return { exactas, mejor: null };
  return { exactas, mejor: estado.mejor };
}

/** Propone, para cada movimiento, a qué facturas abiertas corresponde. No escribe nada. */
export function calzarMovimientos(movimientos: MovimientoParaCalce[], documentos: DocumentoParaCalce[]): ResultadoCalce {
  const porRut = new Map<string, DocumentoParaCalce[]>();
  for (const d of documentos) {
    if (!(d.pendiente > 0)) continue;
    const rut = rutComparable(d.rutContraparte);
    if (!rut) continue;
    const clave = `${d.direccion}|${rut}`;
    porRut.set(clave, [...(porRut.get(clave) ?? []), d]);
  }

  const calces: Calce[] = [];
  const sinCalce: SinCalce[] = [];
  for (const m of movimientos) {
    const objetivo = Math.round(Math.abs(m.monto));
    if (objetivo === 0) continue;
    const direccion = m.monto > 0 ? "emitido" : "recibido";
    const rut = rutComparable(m.contraparteRut);
    if (!rut) {
      sinCalce.push({ movimientoId: m.id, motivo: "sin_rut", candidatos: 0 });
      continue;
    }
    // Una factura no se paga antes de existir.
    const abiertas = (porRut.get(`${direccion}|${rut}`) ?? []).filter((d) => d.fechaEmision <= m.fecha);
    if (abiertas.length === 0) {
      sinCalce.push({ movimientoId: m.id, motivo: "rut_sin_documentos", candidatos: 0 });
      continue;
    }
    const candidatos = [...abiertas]
      .sort((a, b) => b.fechaEmision.localeCompare(a.fechaEmision) || a.id.localeCompare(b.id))
      .slice(0, MAX_CANDIDATOS)
      .sort((a, b) => Math.round(b.pendiente) - Math.round(a.pendiente) || a.id.localeCompare(b.id));
    const tolerancia = Math.max(TOLERANCIA_MINIMA, Math.round(objetivo * TOLERANCIA_PORCENTAJE));
    const r = buscar(candidatos.map((d) => Math.round(d.pendiente)), objetivo, tolerancia);
    const ids = (indices: number[]) => indices.map((i) => candidatos[i].id);
    if (r.exactas.length === 1) {
      calces.push({ movimientoId: m.id, nivel: "exacto", documentoIds: ids(r.exactas[0]), suma: objetivo, diferencia: 0, alternativas: [], disputado: false });
    } else if (r.exactas.length > 1) {
      calces.push({ movimientoId: m.id, nivel: "ambiguo", documentoIds: ids(r.exactas[0]), suma: objetivo, diferencia: 0, alternativas: r.exactas.slice(1).map(ids), disputado: false });
    } else if (r.mejor) {
      const suma = r.mejor.indices.reduce((s, i) => s + Math.round(candidatos[i].pendiente), 0);
      calces.push({ movimientoId: m.id, nivel: "con_diferencia", documentoIds: ids(r.mejor.indices), suma, diferencia: r.mejor.dif, alternativas: [], disputado: false });
    } else {
      sinCalce.push({ movimientoId: m.id, motivo: "monto_no_calza", candidatos: candidatos.length });
    }
  }

  // Dos movimientos «exactos» que reclaman la misma factura no se pueden aplicar los dos: pasan a ambiguos.
  const reclamos = new Map<string, Calce[]>();
  for (const c of calces) if (c.nivel === "exacto") for (const id of c.documentoIds) reclamos.set(id, [...(reclamos.get(id) ?? []), c]);
  for (const cs of reclamos.values()) {
    if (cs.length < 2) continue;
    for (const c of cs) {
      c.nivel = "ambiguo";
      c.disputado = true;
    }
  }
  return { calces, sinCalce };
}

// ---------- Armar las entradas desde lo que ya lee Tesorería -------------------------------------

/** Los movimientos del banco que todavía no se ligan a nada (ni cobro, ni pago, ni traspaso). */
export function movimientosParaCalce(movimientos: Pick<MovimientoVista, "id" | "fecha" | "glosa" | "monto" | "contraparteRut" | "conciliaciones">[]): MovimientoParaCalce[] {
  return movimientos
    .filter((m) => m.conciliaciones === 0 && m.monto !== 0)
    .map((m) => ({ id: m.id, fecha: m.fecha, glosa: m.glosa, monto: m.monto, contraparteRut: m.contraparteRut }));
}

/** Los documentos abiertos que un movimiento del banco podría estar cobrando o pagando. */
export function documentosParaCalce(
  documentos: Pick<Documento, "id" | "direccion" | "tipoDte" | "folio" | "fechaEmision" | "rutContraparte" | "razonSocial" | "total" | "aplicado" | "saldo" | "porConciliar" | "cedido" | "estado">[],
): DocumentoParaCalce[] {
  return documentos
    .filter((d) => d.estado === "vigente" && !d.cedido && TIPOS_CALZABLES[d.direccion].includes(d.tipoDte))
    .map((d) => ({
      id: d.id, direccion: d.direccion, tipoDte: d.tipoDte, folio: d.folio, fechaEmision: d.fechaEmision, rutContraparte: d.rutContraparte, razonSocial: d.razonSocial,
      pendiente: d.porConciliar ? Math.max(0, d.total - d.aplicado) : d.saldo,
      porConciliar: d.porConciliar,
    }))
    .filter((d) => d.pendiente > 0);
}

// ---------- Resumen -----------------------------------------------------------------------------

export interface CuentaMonto {
  n: number;
  monto: number;
}

export interface ResumenCalce {
  /** Movimientos revisados (los de esa dirección que no se ligan a nada). */
  analizados: CuentaMonto;
  exacto: CuentaMonto;
  con_diferencia: CuentaMonto;
  ambiguo: CuentaMonto;
  sinCalce: Record<MotivoSinCalce, CuentaMonto>;
  /** Cuántas facturas «por conciliar» se resolverían con los calces exactos. */
  porConciliarResueltas: number;
}

/** Cuenta y suma por nivel y por motivo, para los abonos («emitido») o los cargos («recibido»). */
export function resumirCalce(resultado: ResultadoCalce, movimientos: MovimientoParaCalce[], documentos: DocumentoParaCalce[], direccion: "emitido" | "recibido"): ResumenCalce {
  const delLado = new Map(movimientos.filter((m) => (m.monto > 0 ? "emitido" : "recibido") === direccion).map((m) => [m.id, Math.abs(m.monto)]));
  const vacio = (): CuentaMonto => ({ n: 0, monto: 0 });
  const r: ResumenCalce = { analizados: vacio(), exacto: vacio(), con_diferencia: vacio(), ambiguo: vacio(), sinCalce: { sin_rut: vacio(), rut_sin_documentos: vacio(), monto_no_calza: vacio() }, porConciliarResueltas: 0 };
  for (const monto of delLado.values()) {
    r.analizados.n++;
    r.analizados.monto += monto;
  }
  const porId = new Map(documentos.map((d) => [d.id, d]));
  for (const c of resultado.calces) {
    const monto = delLado.get(c.movimientoId);
    if (monto === undefined) continue;
    r[c.nivel].n++;
    r[c.nivel].monto += monto;
    if (c.nivel === "exacto") r.porConciliarResueltas += c.documentoIds.filter((id) => porId.get(id)?.porConciliar).length;
  }
  for (const s of resultado.sinCalce) {
    const monto = delLado.get(s.movimientoId);
    if (monto === undefined) continue;
    r.sinCalce[s.motivo].n++;
    r.sinCalce[s.motivo].monto += monto;
  }
  return r;
}
