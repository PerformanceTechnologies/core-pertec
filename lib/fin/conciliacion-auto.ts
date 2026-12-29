// Calce entre el banco y los documentos: dado un abono (o un cargo) del banco, a qué facturas corresponde.
// Lógica pura, sin base de datos ni «server-only»: la usan la bandeja del banco de Tesorería (la sugerencia de cada
// abono y «Conciliar los seguros»), conciliar-abonos.ts (que aplica) y scripts/probar-calce-auto.mts.
//
// La regla:
//  · Un abono se calza con facturas EMITIDAS del mismo RUT; un cargo, con RECIBIDAS. La bandeja ofrece de un clic los dos.
//  · «Exacto»: hay UNA sola combinación de facturas abiertas de ese RUT cuya suma es justo el monto del banco. Es lo único
//    que se ofrece conciliar de un clic.
//  · «Ambiguo»: hay varias combinaciones exactas, o dos movimientos se disputan la misma factura: lo decide una persona.
//  · «Con diferencia»: la mejor combinación difiere poco (retención, redondeo, comisión): lo revisa una persona.
//  · Sin calce: el movimiento no trae RUT, el RUT no tiene facturas abiertas, o el monto no calza con nada.
//  · El RUT sale del movimiento o, si el banco no lo informó, de la glosa («TRANSF. DE 12345678-5», «Pago Proveedores
//    123456785»), siempre validado con su dígito verificador.
//
// «Abierta» es lo que todavía se debe (saldo) o, si está «pagada, por conciliar», lo que se pagó fuera del Core y aún no
// se liga al banco (total menos lo aplicado): son justo las que este calce viene a resolver.

import { rutComparable } from "./reglas";
import { DTE_CORTO } from "./modelo";
import type { Documento, MovimientoVista } from "./datos";

type Iso = string;

/** Dígito verificador de un RUT (módulo 11): «5» para 12345678. */
export function dvRut(cuerpo: string): string {
  let suma = 0;
  let mult = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) {
    suma += Number(cuerpo[i]) * mult;
    mult = mult === 7 ? 2 : mult + 1;
  }
  const r = 11 - (suma % 11);
  return r === 11 ? "0" : r === 10 ? "K" : String(r);
}

/**
 * El RUT que viene dentro de la glosa del banco, con su dígito verificador bien, o null. Los pagos llegan como
 * «TRANSF. DE 12.345.678-5 …» (con guion) y también como «Pago Proveedores 123456785» (cuerpo y dígito pegados, sin
 * guion): se reconocen las dos formas. Un número cualquiera (de nómina, de operación) casi nunca pasa el dígito
 * verificador, y de todos modos el calce exige que ese RUT tenga facturas abiertas por ese mismo monto.
 */
export function rutDeGlosa(glosa: string | null | undefined): string | null {
  const t = String(glosa ?? "");
  const valido = (cuerpo: string, dv: string): string | null => (Number(cuerpo) >= 1_000_000 && dvRut(cuerpo) === dv.toUpperCase() ? `${cuerpo}-${dv.toUpperCase()}` : null);
  // Con guion, con o sin puntos: 12.345.678-5 o 12345678-5.
  for (const m of t.matchAll(/(?<![\d.])(\d{1,2}(?:\.\d{3}){2}|\d{7,8})-([\dkK])(?![\dA-Za-z])/g)) {
    const r = valido(m[1].replace(/\./g, ""), m[2]);
    if (r) return r;
  }
  // Pegado, sin guion: 123456785 (cuerpo de 7 u 8 cifras y su dígito).
  for (const m of t.matchAll(/(?<![\dA-Za-z.-])(\d{7,8})([\dkK])(?![\dA-Za-z]|-[\dkK])/g)) {
    const r = valido(m[1], m[2]);
    if (r) return r;
  }
  return null;
}

/** Lo que falta de un documento: su saldo, o (si está «por conciliar») lo que se pagó fuera del Core y aún no se liga al banco. */
export function pendienteDe(d: Pick<Documento, "porConciliar" | "total" | "aplicado" | "saldo">): number {
  return d.porConciliar ? Math.max(0, d.total - d.aplicado) : d.saldo;
}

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
  /** Para marcar «vencida» al elegir documentos a mano. */
  fechaVencimiento?: Iso | null;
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

/**
 * Los movimientos del banco que todavía no se ligan a nada (ni cobro, ni pago, ni traspaso). Si el banco no informó el
 * RUT de la contraparte, se busca en la glosa.
 */
export function movimientosParaCalce(movimientos: (Pick<MovimientoVista, "id" | "fecha" | "glosa" | "monto" | "contraparteRut" | "conciliaciones"> & Partial<Pick<MovimientoVista, "partes">>)[]): MovimientoParaCalce[] {
  return movimientos
    .filter((m) => m.conciliaciones === 0 && m.monto !== 0 && !m.partes)
    .map((m) => ({ id: m.id, fecha: m.fecha, glosa: m.glosa, monto: m.monto, contraparteRut: m.contraparteRut || rutDeGlosa(m.glosa) }));
}

/** Los documentos abiertos que un movimiento del banco podría estar cobrando o pagando. */
export function documentosParaCalce(
  documentos: (Pick<Documento, "id" | "direccion" | "tipoDte" | "folio" | "fechaEmision" | "rutContraparte" | "razonSocial" | "total" | "aplicado" | "saldo" | "porConciliar" | "cedido" | "estado"> & Partial<Pick<Documento, "fechaVencimiento">>)[],
): DocumentoParaCalce[] {
  return documentos
    .filter((d) => d.estado === "vigente" && !d.cedido && TIPOS_CALZABLES[d.direccion].includes(d.tipoDte))
    .map((d) => ({
      id: d.id, direccion: d.direccion, tipoDte: d.tipoDte, folio: d.folio, fechaEmision: d.fechaEmision, rutContraparte: d.rutContraparte, razonSocial: d.razonSocial,
      pendiente: pendienteDe(d),
      porConciliar: d.porConciliar,
      fechaVencimiento: d.fechaVencimiento ?? null,
    }))
    .filter((d) => d.pendiente > 0);
}

// ---------- Lo que se ofrece conciliar de un clic -------------------------------------------------

export interface SugerenciaCalce {
  movimientoId: string;
  documentoIds: string[];
  /** Lo que suman las facturas (igual al monto del movimiento). */
  suma: number;
  /** Solo si el cargo NO trae RUT y se reconoció al proveedor por su nombre en la glosa (ver calce-por-nombre.ts): una pista más débil que el RUT. */
  porNombre?: { nombre: string; palabra: string };
}
/** Se llamaba así cuando solo había abonos. */
export type SugerenciaAbono = SugerenciaCalce;

function sugerenciasExactas(movimientos: MovimientoParaCalce[], documentos: DocumentoParaCalce[]): SugerenciaCalce[] {
  return calzarMovimientos(movimientos, documentos)
    .calces.filter((c) => c.nivel === "exacto")
    .map((c) => ({ movimientoId: c.movimientoId, documentoIds: c.documentoIds, suma: c.suma }));
}

/** Los abonos que calzan EXACTO con facturas emitidas abiertas: una sola combinación y nadie más la reclama. */
export function sugerenciasDeAbonos(movimientos: MovimientoParaCalce[], documentos: DocumentoParaCalce[]): SugerenciaCalce[] {
  return sugerenciasExactas(movimientos.filter((m) => m.monto > 0), documentos.filter((d) => d.direccion === "emitido"));
}

/** Los cargos que calzan EXACTO con facturas recibidas abiertas (lo que se le debe a un proveedor): una sola combinación y nadie más la reclama. */
export function sugerenciasDeCargos(movimientos: MovimientoParaCalce[], documentos: DocumentoParaCalce[]): SugerenciaCalce[] {
  return sugerenciasExactas(movimientos.filter((m) => m.monto < 0), documentos.filter((d) => d.direccion === "recibido"));
}

/** Nombre corto de una factura: «FAC 224». */
export const etiquetaDoc = (d: Pick<DocumentoParaCalce, "tipoDte" | "folio">): string => `${DTE_CORTO[d.tipoDte] ?? d.tipoDte} ${d.folio}`;

/**
 * Por qué un calce NO se puede aplicar, o null si se puede. La acción del servidor lo corre antes de escribir: aunque el
 * navegador mande otra cosa, solo se concilia lo que el motor propondría hoy y que además cuadra al peso.
 * Un abono (monto positivo) va con facturas emitidas; un cargo (negativo), con recibidas.
 */
export function motivoParaNoAplicar(movimiento: Pick<MovimientoParaCalce, "monto">, documentos: DocumentoParaCalce[]): string | null {
  if (!movimiento.monto) return "El movimiento no tiene monto.";
  const abono = movimiento.monto > 0;
  const que = abono ? "abono" : "cargo";
  if (documentos.length === 0) return "Falta elegir las facturas.";
  if (documentos.length > MAX_FACTURAS_POR_CALCE) return `Un ${que} se concilia con hasta ${MAX_FACTURAS_POR_CALCE} facturas.`;
  if (new Set(documentos.map((d) => d.id)).size !== documentos.length) return "Una factura está repetida.";
  if (documentos.some((d) => d.direccion !== (abono ? "emitido" : "recibido"))) return abono ? "Un abono se concilia con facturas emitidas." : "Un cargo se concilia con facturas recibidas.";
  if (new Set(documentos.map((d) => rutComparable(d.rutContraparte))).size !== 1) return abono ? "Las facturas son de distintos clientes." : "Las facturas son de distintos proveedores.";
  const suma = documentos.reduce((s, d) => s + Math.round(d.pendiente), 0);
  if (suma !== Math.round(Math.abs(movimiento.monto))) return `Las facturas suman ${suma} y el ${que} es ${Math.round(Math.abs(movimiento.monto))}.`;
  return null;
}

// ---------- Pagos programados que ya existen para esas facturas ---------------------------------

export interface PagoParaCalce {
  id: string;
  numero: string;
  estado: "programado" | "pagado" | "anulado";
  movimientoId: string | null;
  monto: number;
  aplicaciones: { documentoId: string; monto: number }[];
}

/**
 * Qué hacer con los pagos que ya existen para las facturas de un cargo que calza:
 *  · «nuevo»: ninguna tiene un pago programado: al conciliar nace el pago (ya pagado) y se liga al cargo.
 *  · «liga»: hay UN pago programado que cubre justo esas facturas y ese monto: no se crea otro, ese pago se marca pagado y se
 *    liga al cargo (si no, quedaría un pago programado duplicado esperando a que alguien pague dos veces).
 *  · «choca»: hay un pago programado que toca esas facturas pero no calza igual (cubre otras, o por otro monto): lo decide una persona.
 */
export type ResolucionPago = { tipo: "nuevo" } | { tipo: "liga"; pagoId: string; numero: string } | { tipo: "choca"; numero: string };

export function resolverPagoProgramado(documentos: Pick<DocumentoParaCalce, "id" | "pendiente">[], montoBanco: number, pagos: PagoParaCalce[]): ResolucionPago {
  const ids = new Set(documentos.map((d) => d.id));
  const vivos = pagos.filter((p) => p.estado === "programado" && p.aplicaciones.some((a) => ids.has(a.documentoId)));
  if (vivos.length === 0) return { tipo: "nuevo" };
  const p = vivos[0];
  const pendiente = new Map(documentos.map((d) => [d.id, Math.round(d.pendiente)]));
  const calza =
    vivos.length === 1 &&
    !p.movimientoId &&
    Math.round(p.monto) === Math.round(Math.abs(montoBanco)) &&
    p.aplicaciones.length === ids.size &&
    p.aplicaciones.every((a) => pendiente.get(a.documentoId) === Math.round(a.monto));
  return calza ? { tipo: "liga", pagoId: p.id, numero: p.numero } : { tipo: "choca", numero: p.numero };
}
