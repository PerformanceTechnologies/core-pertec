import { diasEntre, sumarDias, type Iso } from "./reglas";

// Cómo paga cada cliente: cuántos días tarda de verdad desde la factura hasta el último cobro que la salda,
// contra el plazo pactado. Puro (sin base de datos): lo usan la vista de Finanzas, la ficha del contacto y las
// cotizaciones.

/** Los tipos de DTE que son factura (afecta, exenta y sus versiones en papel). */
export const TIPOS_FACTURA_VENTA: readonly number[] = [33, 34, 30, 32];

/** Una factura emitida (ver TIPOS_FACTURA_VENTA) con su saldo ya calculado. */
export interface FacturaParaPago {
  id: string;
  clienteId: string;
  folio: string;
  fechaEmision: Iso;
  total: number;
  saldo: number;
  cedida: boolean;
  /** Saldada fuera del Core y aún sin ligar al banco: no hay fecha de pago confiable. */
  porConciliar: boolean;
}

/** Un cobro vigente (no anulado) y a qué facturas se aplicó. */
export interface CobroParaPago {
  fecha: Iso;
  aplicaciones: { documentoId: string; monto: number }[];
}

export type EtiquetaPago = "puntual" | "lento" | "riesgoso" | "sin_historial";

export const ETIQUETA_PAGO: Record<EtiquetaPago, string> = {
  puntual: "Puntual",
  lento: "Lento",
  riesgoso: "Riesgoso",
  sin_historial: "Sin historial",
};

export const TONO_PAGO: Record<EtiquetaPago, "ok" | "aviso" | "alerta" | "gris"> = {
  puntual: "ok",
  lento: "aviso",
  riesgoso: "alerta",
  sin_historial: "gris",
};

export interface FacturaPagada {
  folio: string;
  fechaEmision: Iso;
  fechaPago: Iso;
  dias: number;
}

export interface ComportamientoPago {
  clienteId: string;
  /** Plazo pactado con el cliente (perfil, ficha o el de la empresa). */
  plazo: number;
  /** Facturas pagadas en los últimos 12 meses (las que cuentan para el promedio). */
  pagadas: number;
  /** Días promedio desde la factura hasta el pago, últimos 12 meses. null sin facturas pagadas. */
  diasPromedio: number | null;
  /** Promedio de los últimos 6 meses y de los 6 anteriores (null si hay menos de 2 facturas en el tramo). */
  diasRecientes: number | null;
  diasAntes: number | null;
  /** Facturas impagas que ya pasaron el plazo. */
  vencidas: number;
  montoVencido: number;
  /** Días de atraso de la factura impaga más antigua (0 si no hay). */
  maxDiasVencida: number;
  /** Las últimas 18 pagadas (hasta 2 años), de la más antigua a la más nueva. */
  serie: FacturaPagada[];
  etiqueta: EtiquetaPago;
  /** Por qué tiene esa etiqueta, en una frase. */
  motivo: string;
}

/** Bajo este mínimo de facturas pagadas no se clasifica ni se usa para proyectar la caja. */
export const MINIMO_FACTURAS = 3;
/** Días por sobre el plazo que hacen «lento» y «riesgoso». */
export const HOLGURA_LENTO = 10;
export const HOLGURA_RIESGOSO = 30;
/** Una factura impaga con más atraso que esto hace «riesgoso» (y la mitad, «lento»). */
export const ATRASO_RIESGOSO = 60;

const promedio = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);

function clasificar(c: Omit<ComportamientoPago, "etiqueta" | "motivo">): { etiqueta: EtiquetaPago; motivo: string } {
  const sobre = c.diasPromedio === null ? null : c.diasPromedio - c.plazo;
  if (c.maxDiasVencida > ATRASO_RIESGOSO) return { etiqueta: "riesgoso", motivo: `Tiene una factura impaga con ${c.maxDiasVencida} días de atraso.` };
  if (c.pagadas >= MINIMO_FACTURAS && sobre !== null && sobre > HOLGURA_RIESGOSO) return { etiqueta: "riesgoso", motivo: `Paga en promedio ${sobre} días después del plazo.` };
  if (c.pagadas < MINIMO_FACTURAS) {
    if (c.maxDiasVencida > ATRASO_RIESGOSO / 2) return { etiqueta: "lento", motivo: `Pocas facturas pagadas, y una impaga con ${c.maxDiasVencida} días de atraso.` };
    return { etiqueta: "sin_historial", motivo: `Menos de ${MINIMO_FACTURAS} facturas pagadas en los últimos 12 meses.` };
  }
  if (sobre !== null && sobre > HOLGURA_LENTO) return { etiqueta: "lento", motivo: `Paga en promedio ${sobre} días después del plazo.` };
  if (c.maxDiasVencida > ATRASO_RIESGOSO / 2) return { etiqueta: "lento", motivo: `Paga a tiempo, pero tiene una factura impaga con ${c.maxDiasVencida} días de atraso.` };
  return { etiqueta: "puntual", motivo: sobre !== null && sobre <= 0 ? "Paga dentro del plazo." : `Paga dentro de ${HOLGURA_LENTO} días del plazo.` };
}

/**
 * Una factura cuenta como pagada si quedó en saldo 0, no se cedió (la paga el cliente al factor), no está «por
 * conciliar» y al menos la mitad se saldó con cobros (si la saldó una nota de crédito, no dice cómo paga). Su fecha
 * de pago es la del último cobro aplicado.
 */
export function comportamientoDePago(
  facturas: FacturaParaPago[],
  cobros: CobroParaPago[],
  plazoDe: (clienteId: string) => number,
  hoy: Iso,
): Map<string, ComportamientoPago> {
  const cobrado = new Map<string, { monto: number; ultima: Iso }>();
  for (const c of cobros) {
    for (const a of c.aplicaciones) {
      const x = cobrado.get(a.documentoId);
      cobrado.set(a.documentoId, { monto: (x?.monto ?? 0) + a.monto, ultima: !x || c.fecha > x.ultima ? c.fecha : x.ultima });
    }
  }
  const hace6 = sumarDias(hoy, -183);
  const hace12 = sumarDias(hoy, -365);
  const hace24 = sumarDias(hoy, -730);

  const porCliente = new Map<string, FacturaParaPago[]>();
  for (const f of facturas) porCliente.set(f.clienteId, [...(porCliente.get(f.clienteId) ?? []), f]);

  const salida = new Map<string, ComportamientoPago>();
  for (const [clienteId, fs] of porCliente) {
    const plazo = plazoDe(clienteId);
    const pagadas: FacturaPagada[] = [];
    let vencidas = 0;
    let montoVencido = 0;
    let maxDiasVencida = 0;
    for (const f of fs) {
      if (f.cedida) continue;
      if (f.saldo > 0) {
        const atraso = diasEntre(sumarDias(f.fechaEmision, plazo), hoy);
        if (atraso > 0) {
          vencidas++;
          montoVencido += f.saldo;
          maxDiasVencida = Math.max(maxDiasVencida, atraso);
        }
        continue;
      }
      if (f.porConciliar || f.total <= 0) continue;
      const c = cobrado.get(f.id);
      if (!c || c.monto < f.total / 2 || c.ultima < f.fechaEmision) continue;
      pagadas.push({ folio: f.folio, fechaEmision: f.fechaEmision, fechaPago: c.ultima, dias: diasEntre(f.fechaEmision, c.ultima) });
    }
    pagadas.sort((a, b) => a.fechaPago.localeCompare(b.fechaPago));
    const ultimoAno = pagadas.filter((p) => p.fechaPago >= hace12);
    const recientes = ultimoAno.filter((p) => p.fechaPago >= hace6).map((p) => p.dias);
    const antes = ultimoAno.filter((p) => p.fechaPago < hace6).map((p) => p.dias);
    const base = {
      clienteId,
      plazo,
      pagadas: ultimoAno.length,
      diasPromedio: promedio(ultimoAno.map((p) => p.dias)),
      diasRecientes: recientes.length >= 2 ? promedio(recientes) : null,
      diasAntes: antes.length >= 2 ? promedio(antes) : null,
      vencidas,
      montoVencido,
      maxDiasVencida,
      serie: pagadas.filter((p) => p.fechaPago >= hace24).slice(-18),
    };
    salida.set(clienteId, { ...base, ...clasificar(base) });
  }
  return salida;
}

/**
 * La fecha en que de verdad se espera el cobro de una factura impaga: el plazo, o la fecha de la factura más los
 * días que el cliente suele tardar si tarda más. null si no hay historial suficiente (se queda con el plazo).
 */
export function fechaCobroEsperada(c: ComportamientoPago | undefined, fechaEmision: Iso, vence: Iso): Iso | null {
  if (!c || c.pagadas < MINIMO_FACTURAS || c.diasPromedio === null) return null;
  const real = sumarDias(fechaEmision, c.diasPromedio);
  return real > vence ? real : null;
}
