// La lista de lo ya conciliado: cada cobro (abono del banco ↔ facturas emitidas) y cada pago (cargo del banco ↔ facturas
// recibidas) que quedó ligado a un movimiento del banco, con las facturas que cubre. Lógica pura (sin base de datos):
// la usan la pestaña «Conciliaciones» de Tesorería y scripts/probar-calce-auto.mts.

import { DTE_CORTO } from "./modelo";
import type { Cobro, Documento, MovimientoVista, Pago } from "./datos";

type Iso = string;

export interface FacturaConciliada {
  id: string;
  /** «FAC 224». */
  etiqueta: string;
  /** El cliente o proveedor (o su RUT si no tiene nombre). */
  nombre: string;
  /** Lo que ese cobro o pago aplicó a la factura. */
  monto: number;
}

export interface FilaConciliada {
  /** Id del cobro o del pago. */
  id: string;
  tipo: "cobro" | "pago";
  /** «COB-000012» o «PAG-000034». */
  numero: string;
  /** El movimiento del banco al que quedó ligado. */
  movimientoId: string;
  /** El movimiento tiene varios cobros o pagos (una nómina que paga a varios proveedores): `monto` es solo la parte de este. */
  compartido: boolean;
  /** Fecha del movimiento del banco (o la del cobro o pago, si el movimiento ya no está a la vista). */
  fecha: Iso;
  glosa: string | null;
  /** Monto del movimiento del banco, en positivo (o, si el movimiento se reparte en varios pagos, lo que pagó este). */
  monto: number;
  documentos: FacturaConciliada[];
  /** Cómo nació (por ejemplo «Conciliado desde el banco: FAC 224»). */
  referencia: string | null;
}

export interface ListaConciliada {
  cobros: FilaConciliada[];
  pagos: FilaConciliada[];
}

/**
 * Los cobros y pagos ligados a un movimiento del banco, del más reciente al más antiguo. Un cobro o pago anulado no se
 * cuenta (al anularlo, el movimiento queda libre); un pago solo cuenta si ya está pagado.
 */
export function listaConciliada(entrada: {
  cobros: Pick<Cobro, "id" | "numero" | "fecha" | "monto" | "estado" | "movimientoId" | "referencia" | "aplicaciones">[];
  pagos: Pick<Pago, "id" | "numero" | "fechaPago" | "fechaProgramada" | "monto" | "estado" | "movimientoId" | "referencia" | "aplicaciones">[];
  movimientos: Pick<MovimientoVista, "id" | "fecha" | "glosa" | "monto">[];
  documentos: Pick<Documento, "id" | "tipoDte" | "folio" | "razonSocial" | "rutContraparte">[];
}): ListaConciliada {
  const movPorId = new Map(entrada.movimientos.map((m) => [m.id, m]));
  const docPorId = new Map(entrada.documentos.map((d) => [d.id, d]));
  const facturas = (aplicaciones: { documentoId: string; monto: number }[]): FacturaConciliada[] =>
    aplicaciones.map((a) => {
      const d = docPorId.get(a.documentoId);
      return d
        ? { id: d.id, etiqueta: `${DTE_CORTO[d.tipoDte] ?? d.tipoDte} ${d.folio}`, nombre: d.razonSocial ?? d.rutContraparte, monto: a.monto }
        : { id: a.documentoId, etiqueta: "Factura", nombre: "(ya no está a la vista)", monto: a.monto };
    });
  const orden = (a: FilaConciliada, b: FilaConciliada) => b.fecha.localeCompare(a.fecha) || b.numero.localeCompare(a.numero);

  const cobrosVigentes = entrada.cobros.filter((c) => c.estado !== "anulado" && c.movimientoId);
  const pagosHechos = entrada.pagos.filter((p) => p.estado === "pagado" && p.movimientoId);
  // Cuántos cobros o pagos comparten cada movimiento: una nómina del banco es un solo cargo que paga a varios proveedores.
  const usos = (xs: { movimientoId: string | null }[]) => {
    const u = new Map<string, number>();
    for (const x of xs) u.set(x.movimientoId!, (u.get(x.movimientoId!) ?? 0) + 1);
    return u;
  };
  const usosCobro = usos(cobrosVigentes);
  const usosPago = usos(pagosHechos);

  const cobros: FilaConciliada[] = cobrosVigentes
    .map((c) => {
      const m = movPorId.get(c.movimientoId!);
      const compartido = (usosCobro.get(c.movimientoId!) ?? 0) > 1;
      return {
        id: c.id, tipo: "cobro" as const, numero: c.numero, movimientoId: c.movimientoId!, compartido, fecha: m?.fecha ?? c.fecha, glosa: m?.glosa ?? null,
        monto: compartido ? c.monto : Math.abs(m?.monto ?? c.monto), documentos: facturas(c.aplicaciones), referencia: c.referencia,
      };
    })
    .sort(orden);
  const pagos: FilaConciliada[] = pagosHechos
    .map((p) => {
      const m = movPorId.get(p.movimientoId!);
      const compartido = (usosPago.get(p.movimientoId!) ?? 0) > 1;
      return {
        id: p.id, tipo: "pago" as const, numero: p.numero, movimientoId: p.movimientoId!, compartido, fecha: m?.fecha ?? p.fechaPago ?? p.fechaProgramada ?? "", glosa: m?.glosa ?? null,
        monto: compartido ? p.monto : Math.abs(m?.monto ?? p.monto), documentos: facturas(p.aplicaciones), referencia: p.referencia,
      };
    })
    .sort(orden);
  return { cobros, pagos };
}
