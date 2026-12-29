import type { Documento, MovimientoVista, Pago } from "./datos";
import { TIPOS_CALZABLES, documentosParaCalce, pendienteDe } from "./conciliacion-auto";
import { factorDeReferencia } from "./factoring";
import { calzarNomina, nombreDeFraccion, type NominaParaCalce, type RazonCandidata } from "./nomina-calce";
import { rutComparable } from "./reglas";

// -----------------------------------------------------------------------------
//  El pago de cada FACTURA RECIBIDA visto desde la factura (la conciliación de siempre parte del movimiento del banco; esto es lo
//  mismo mirado al revés): si ya está pagada y con qué, o, si sigue abierta, el cargo del banco o el pago de nómina que la paga.
//  Es puro: no lee ni escribe nada. Lo que se sugiere sale de los mismos motores de la bandeja del banco (conciliacion-auto.ts y
//  nomina-calce.ts), así que desde la factura se ofrece exactamente lo mismo que desde el movimiento, y escribe lo mismo.
// -----------------------------------------------------------------------------

type Iso = string;

/**
 * Cómo está una factura recibida:
 *  · pagada: pagada y ligada a un cargo del banco.
 *  · saldada: sin saldo y sin pagos (la rebajó una nota de crédito).
 *  · pagada_sin_banco: el Core tiene su pago, pero no está ligado a un movimiento del banco.
 *  · por_conciliar: pagada antes del Core (carga histórica); falta ligarla al cargo del banco.
 *  · parcial: se pagó una parte; queda saldo.
 *  · abierta: sin pagos.
 */
export type EstadoPagoFactura = "pagada" | "saldada" | "pagada_sin_banco" | "por_conciliar" | "parcial" | "abierta";

export interface PagoHecho {
  numero: string;
  fecha: Iso | null;
  /** Lo que ese pago aplicó a ESTA factura. */
  monto: number;
  /** El cargo del banco al que quedó ligado; null si todavía no. */
  movimientoId: string | null;
  /** A qué factoring se le pagó, si fue por factoring. */
  factor: string | null;
}

/** Un pago de una nómina del banco que paga (o podría pagar) esta factura. */
export interface NominaDeFactura {
  movimiento: { id: string; fecha: Iso; glosa: string; monto: number };
  idNomina: string;
  /** Lo que la nómina le paga a ese proveedor. */
  monto: number;
  /** true: calza exacto con la factura (se concilia de un clic al revisar la nómina). false: hay que elegir entre sus facturas. */
  exacta: boolean;
  /** Solo si no es exacta: por qué esta factura es candidata. */
  razon: RazonCandidata | null;
  divisor: number | null;
}

export interface PagoDeFactura {
  estado: EstadoPagoFactura;
  /** Lo que falta por pagar o por ligar al banco. */
  pendiente: number;
  /** Los pagos ya hechos de esta factura. */
  pagos: PagoHecho[];
  /** Número del pago programado que la espera («PAG-000012»), si lo hay. */
  programado: string | null;
  /** El cargo del banco que calza justo con esta factura (el motor de la bandeja lo propone); null si no hay. */
  cargoId: string | null;
  /** El pago de nómina que la paga o podría pagarla (solo si no hay un cargo que calce). */
  nomina: NominaDeFactura | null;
}

export type DocumentoParaPago = Pick<Documento, "id" | "direccion" | "tipoDte" | "folio" | "fechaEmision" | "rutContraparte" | "razonSocial" | "total" | "aplicado" | "saldo" | "porConciliar" | "cedido" | "estado"> &
  Partial<Pick<Documento, "fechaVencimiento">>;

export interface EntradaPagoDeFacturas {
  documentos: DocumentoParaPago[];
  pagos: Pago[];
  movimientos: Pick<MovimientoVista, "id" | "fecha" | "glosa" | "monto" | "conciliaciones">[];
  /** Los cargos que calzan EXACTO con sus facturas (los que ya propone la bandeja del banco). */
  cargosQueCalzan: { movimientoId: string; documentoIds: string[] }[];
  /** Las nóminas del banco ligadas a un cargo (id del movimiento → nómina). */
  nominas: ReadonlyMap<string, NominaParaCalce>;
}

/** «hay otra factura igual», «es la mitad de la factura», «monto parecido». */
export function textoDeRazon(razon: RazonCandidata | null, divisor: number | null): string {
  if (razon === "mismo_monto") return "hay otra factura del mismo monto";
  if (razon === "fraccion" && divisor) return `paga ${nombreDeFraccion(divisor)} de la factura`;
  if (razon === "monto_cercano") return "monto parecido";
  return "";
}

/** Para cada factura abierta, el pago de nómina que la paga (si calza exacto, ese; si no, el más reciente que la tiene como candidata). */
function nominasPorFactura(e: EntradaPagoDeFacturas): Map<string, NominaDeFactura> {
  const salida = new Map<string, NominaDeFactura>();
  if (e.nominas.size === 0) return salida;
  const docs = documentosParaCalce(e.documentos);
  const proveedores = new Set<string>();
  for (const d of e.documentos) {
    const r = d.direccion === "recibido" ? rutComparable(d.rutContraparte) : null;
    if (r) proveedores.add(r);
  }
  // Del cargo más reciente al más antiguo: ante dos candidatas iguales, gana la más reciente.
  const movs = e.movimientos.filter((m) => m.monto < 0 && m.conciliaciones === 0 && e.nominas.has(m.id)).sort((a, b) => b.fecha.localeCompare(a.fecha) || a.id.localeCompare(b.id));
  const poner = (docId: string, nueva: NominaDeFactura) => {
    const previa = salida.get(docId);
    if (!previa || (nueva.exacta && !previa.exacta)) salida.set(docId, nueva);
  };
  for (const m of movs) {
    const n = e.nominas.get(m.id);
    if (!n) continue;
    const r = calzarNomina(n, docs, proveedores, e.pagos, m.fecha);
    const movimiento = { id: m.id, fecha: m.fecha, glosa: m.glosa, monto: m.monto };
    for (const p of r.pagos) for (const id of p.documentoIds) poner(id, { movimiento, idNomina: n.idNomina, monto: p.monto, exacta: true, razon: null, divisor: null });
    // Un pago que no calza exacto: solo se señala la factura que tiene una razón concreta (misma cifra, la mitad…), no todas las abiertas del proveedor.
    for (const s of r.sinCalce) {
      for (const c of s.candidatas) {
        if (c.razones.length === 0) continue;
        poner(c.id, { movimiento, idNomina: n.idNomina, monto: s.monto, exacta: false, razon: c.razones[0], divisor: c.divisor });
      }
    }
  }
  return salida;
}

/** El pago de cada factura recibida (por id), con lo que ya se hizo y lo que se sugiere. Las anuladas y los tipos que no se pagan no entran. */
export function pagoDeFacturas(e: EntradaPagoDeFacturas): Map<string, PagoDeFactura> {
  const pagosPorDoc = new Map<string, PagoHecho[]>();
  const programadoPorDoc = new Map<string, string>();
  for (const p of e.pagos) {
    if (p.estado === "anulado") continue;
    for (const a of p.aplicaciones) {
      if (p.estado === "pagado") pagosPorDoc.set(a.documentoId, [...(pagosPorDoc.get(a.documentoId) ?? []), { numero: p.numero, fecha: p.fechaPago, monto: a.monto, movimientoId: p.movimientoId, factor: factorDeReferencia(p.referencia) }]);
      else if (!programadoPorDoc.has(a.documentoId)) programadoPorDoc.set(a.documentoId, p.numero);
    }
  }
  const cargoPorDoc = new Map<string, string>();
  for (const c of e.cargosQueCalzan) for (const id of c.documentoIds) if (!cargoPorDoc.has(id)) cargoPorDoc.set(id, c.movimientoId);
  const nominaPorDoc = nominasPorFactura(e);

  const salida = new Map<string, PagoDeFactura>();
  for (const d of e.documentos) {
    if (d.direccion !== "recibido" || d.estado === "anulado" || !TIPOS_CALZABLES.recibido.includes(d.tipoDte)) continue;
    const pendiente = pendienteDe(d);
    const pagos = pagosPorDoc.get(d.id) ?? [];
    const estado: EstadoPagoFactura =
      pendiente > 0 ? (d.porConciliar ? "por_conciliar" : d.aplicado > 0 ? "parcial" : "abierta")
      : pagos.some((p) => p.movimientoId) ? "pagada"
      : pagos.length > 0 ? "pagada_sin_banco"
      : "saldada";
    // Solo lo que sigue abierto (o por ligar) tiene algo que sugerir; lo cedido en factoring no se concilia acá.
    const sugiere = pendiente > 0 && !d.cedido;
    const cargoId = sugiere ? cargoPorDoc.get(d.id) ?? null : null;
    salida.set(d.id, {
      estado,
      pendiente,
      pagos,
      programado: programadoPorDoc.get(d.id) ?? null,
      cargoId,
      nomina: sugiere && !cargoId ? nominaPorDoc.get(d.id) ?? null : null,
    });
  }
  return salida;
}

/** Los filtros de la lista de facturas recibidas. */
export type FiltroPago = "todas" | "sugerencia" | "abiertas" | "por_ligar" | "pagadas";

export function cumpleFiltroPago(p: PagoDeFactura | undefined, filtro: FiltroPago): boolean {
  if (filtro === "todas") return true;
  if (!p) return false;
  if (filtro === "sugerencia") return p.cargoId !== null || p.nomina !== null;
  if (filtro === "abiertas") return p.estado === "abierta" || p.estado === "parcial";
  if (filtro === "por_ligar") return p.estado === "por_conciliar" || p.estado === "pagada_sin_banco";
  return p.estado === "pagada" || p.estado === "saldada";
}
