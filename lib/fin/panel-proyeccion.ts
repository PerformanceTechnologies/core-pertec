// Panel de gerencia: lo que viene (vencimientos y caja) y de quién dependen las ventas.
//
// Puro: sin base ni red (`npm run probar-fin`).

import { dentro, facturasDe, suma, type FacturaPanel, type MovimientoPanel, type Rango } from "./panel-gerencia";
import { finDeMes, inicioDeMes, sumarDias, type Iso } from "./reglas";

// ── Calendario de vencimientos ──

export interface DiaCalendario {
  fecha: Iso;
  cobrar: number;
  pagar: number;
  facturas: FacturaPanel[];
}

export interface Calendario {
  /** Semanas completas, de lunes a domingo, desde la semana en curso. */
  dias: DiaCalendario[];
  vencido: { cobrar: number; pagar: number; facturas: FacturaPanel[] };
  despues: { cobrar: number; pagar: number; facturas: FacturaPanel[] };
}

/** El lunes de la semana de una fecha. */
export const lunesDe = (f: Iso): Iso => sumarDias(f, -((new Date(`${f}T00:00:00Z`).getUTCDay() + 6) % 7));

const lados = (lista: FacturaPanel[]) => ({
  cobrar: suma(lista.filter((f) => f.emitida), (f) => f.saldo),
  pagar: suma(lista.filter((f) => !f.emitida), (f) => f.saldo),
  facturas: lista,
});

export function calendario(facturas: FacturaPanel[], hoy: Iso, semanas = 5): Calendario {
  const inicio = lunesDe(hoy);
  const fin = sumarDias(inicio, semanas * 7 - 1);
  const abiertas = facturas.filter((f) => f.saldo > 0);
  return {
    dias: Array.from({ length: semanas * 7 }, (_, i) => {
      const fecha = sumarDias(inicio, i);
      // Lo vencido no se repite en los días ya pasados de esta semana.
      return { fecha, ...lados(fecha < hoy ? [] : abiertas.filter((f) => f.vence === fecha)) };
    }),
    vencido: lados(abiertas.filter((f) => f.vence < hoy)),
    despues: lados(abiertas.filter((f) => f.vence > fin)),
  };
}

// ── Caja proyectada ──

/** Lo que se supone de aquí en adelante, por mes y en pesos que entran o salen (con IVA). */
export interface Supuestos {
  /** Cobros de lo que todavía no se factura. */
  cobros: number;
  /** Compras que todavía no llegan. */
  compras: number;
  /** Sueldos, cotizaciones e impuestos, que no pasan por facturas. */
  fijos: number;
}

export interface PuntoCaja {
  fecha: Iso;
  caja: number;
  /** Lo mismo sin los cobros de ventas nuevas. */
  sinVentas: number;
  /** Lo que entra y sale desde el punto anterior. */
  entra: number;
  sale: number;
}

/** Un ingreso (positivo) o un pago (negativo) que no sale de las facturas ni de los promedios. */
export interface OtroFlujo {
  fecha: Iso;
  monto: number;
}

/** Cómo termina cada mes del tramo; el último puede quedar a medias. */
export interface CierreCaja extends PuntoCaja {
  /** La caja quedó bajo el mínimo algún día de ese mes. */
  falta: boolean;
}

export interface Proyeccion {
  puntos: PuntoCaja[];
  cierres: CierreCaja[];
  /** El día más bajo del tramo, que puede caer entre dos puntos. */
  minimo: { fecha: Iso; caja: number };
  /** Primer día en que la caja queda bajo el mínimo, si ocurre. */
  bajoMinimo: Iso | null;
}

/** Días que se supone tarda en cobrarse lo que ya está vencido. */
export const DIAS_COBRO_VENCIDO = 14;

/**
 * Día a día: las facturas abiertas se cobran o pagan al vencer (lo vencido por pagar, hoy; lo vencido por cobrar, en dos
 * semanas); las ventas y compras nuevas empiezan a moverse pasado su plazo; los fijos salen a fin de cada mes. Entrega
 * un punto por semana.
 */
export function proyeccionCaja(d: {
  hoy: Iso;
  caja: number;
  deudaTarjeta: number;
  facturas: FacturaPanel[];
  supuestos: Supuestos;
  plazoCobro: number;
  plazoPago: number;
  minimoCaja: number;
  /** De los fijos del mes en curso, lo que ya salió del banco. */
  fijosPagados?: number;
  /** Fijos escritos a mano por mes; mandan cuando son mayores que el supuesto. */
  fijosCargados?: Record<string, number>;
  otros?: OtroFlujo[];
  semanas?: number;
}): Proyeccion {
  const abiertas = d.facturas.filter((f) => f.saldo > 0 && !(f.emitida && f.cedida));
  const cobroEl = (f: FacturaPanel) => (f.vence < d.hoy ? sumarDias(d.hoy, DIAS_COBRO_VENCIDO) : f.vence);
  const pagoEl = (f: FacturaPanel) => (f.vence < d.hoy ? d.hoy : f.vence);
  const porDia = 12 / 365;
  let caja = d.caja;
  let sinVentas = d.caja;
  let entra = 0;
  let sale = 0;
  const puntos: PuntoCaja[] = [{ fecha: d.hoy, caja, sinVentas, entra, sale }];
  const cierres: CierreCaja[] = [];
  const delMes = { entra: 0, sale: 0, falta: false };
  let minimo = { fecha: d.hoy, caja };
  let bajoMinimo: Iso | null = caja < d.minimoCaja ? d.hoy : null;
  const total = (d.semanas ?? 13) * 7;
  for (let i = 0; i <= total; i++) {
    const dia = sumarDias(d.hoy, i);
    const facturado = suma(abiertas.filter((f) => f.emitida && cobroEl(f) === dia), (f) => f.saldo);
    const nuevo = i > d.plazoCobro ? d.supuestos.cobros * porDia : 0;
    const pagos =
      suma(abiertas.filter((f) => !f.emitida && pagoEl(f) === dia), (f) => f.saldo) +
      (i > d.plazoPago ? d.supuestos.compras * porDia : 0) +
      (dia !== finDeMes(dia) ? 0 : dia === finDeMes(d.hoy) ? fijosDelMes(fijosDe(d.supuestos.fijos, d.fijosCargados, dia), d.fijosPagados) + d.deudaTarjeta : fijosDe(d.supuestos.fijos, d.fijosCargados, dia));
    const sueltos = (d.otros ?? []).filter((o) => (o.fecha < d.hoy ? d.hoy : o.fecha) === dia);
    const abonos = suma(sueltos, (o) => Math.max(0, o.monto));
    const cargos = suma(sueltos, (o) => Math.max(0, -o.monto));
    caja += facturado + nuevo + abonos - pagos - cargos;
    sinVentas += facturado + abonos - pagos - cargos;
    entra += facturado + nuevo + abonos;
    sale += pagos + cargos;
    delMes.entra += facturado + nuevo + abonos;
    delMes.sale += pagos + cargos;
    if (caja < minimo.caja) minimo = { fecha: dia, caja };
    if (caja < d.minimoCaja) {
      bajoMinimo ??= dia;
      delMes.falta = true;
    }
    if (dia === finDeMes(dia) || i === total) {
      cierres.push({ fecha: dia, caja: Math.round(caja), sinVentas: Math.round(sinVentas), entra: Math.round(delMes.entra), sale: Math.round(delMes.sale), falta: delMes.falta });
      Object.assign(delMes, { entra: 0, sale: 0, falta: false });
    }
    if (i > 0 && i % 7 === 0) {
      puntos.push({ fecha: dia, caja: Math.round(caja), sinVentas: Math.round(sinVentas), entra: Math.round(entra), sale: Math.round(sale) });
      entra = 0;
      sale = 0;
    }
  }
  return { puntos, cierres, minimo: { fecha: minimo.fecha, caja: Math.round(minimo.caja) }, bajoMinimo };
}

/** Los fijos de un mes: el supuesto, o lo escrito a mano si es mayor. */
export const fijosDe = (supuesto: number, cargados: Record<string, number> | undefined, dia: Iso) => Math.max(supuesto, cargados?.[dia.slice(0, 7)] ?? 0);

/** Sueldos e impuestos que el banco ya muestra pagados este mes. */
export const fijosSalidos = (movimientos: MovimientoPanel[], hoy: Iso) => suma(movimientos.filter((m) => m.fijo && m.monto < 0 && m.fecha.startsWith(hoy.slice(0, 7))), (m) => -m.monto);

/** Lo que falta por salir de los fijos del mes en curso. */
export const fijosDelMes = (fijos: number, pagados = 0) => Math.max(0, fijos - pagados);

export type EstadoCliente = "activo" | "terminado" | "sin";

/**
 * De dónde salen los supuestos: el promedio de los tres últimos meses completos. Las ventas no cuentan a los clientes
 * cuyos contratos terminaron, y los fijos son lo que el banco tiene clasificado como personal o impuestos.
 */
export function supuestosDe(hoy: Iso, facturas: FacturaPanel[], movimientos: MovimientoPanel[], estadoDe: (rut: string) => EstadoCliente): { supuestos: Supuestos; tramo: Rango } {
  const tramo = { desde: inicioDeMes(hoy, -3), hasta: sumarDias(inicioDeMes(hoy), -1) };
  const media = (x: number) => Math.max(0, Math.round(x / 3 / 100_000) * 100_000);
  return {
    tramo,
    supuestos: {
      cobros: media(suma(facturasDe(facturas, true, tramo).filter((f) => estadoDe(f.rut) !== "terminado"), (f) => f.total)),
      compras: media(suma(facturasDe(facturas, false, tramo), (f) => f.total)),
      fijos: media(suma(movimientos.filter((m) => m.fijo && m.monto < 0 && dentro(m.fecha, tramo)), (m) => -m.monto)),
    },
  };
}

// ── De quién dependen las ventas ──

export interface Concentracion {
  total: number;
  clientes: { rut: string; nombre: string; monto: number; n: number; estado: EstadoCliente }[];
  porEstado: Record<EstadoCliente, number>;
  /** Parte del total que hacen los tres mayores, en porcentaje. */
  tresMayores: number;
}

export function concentracion(facturas: FacturaPanel[], r: Rango, estadoDe: (rut: string) => EstadoCliente): Concentracion {
  const m = new Map<string, Concentracion["clientes"][number]>();
  for (const f of facturasDe(facturas, true, r)) {
    const c = m.get(f.rut) ?? { rut: f.rut, nombre: f.nombre, monto: 0, n: 0, estado: estadoDe(f.rut) };
    c.monto += f.neto;
    c.n++;
    m.set(f.rut, c);
  }
  // Un cliente cuyo periodo queda en cero o en contra (solo notas de crédito) no es parte del reparto.
  const clientes = [...m.values()].filter((c) => c.monto > 0).sort((a, b) => b.monto - a.monto);
  const total = suma(clientes, (c) => c.monto);
  const porEstado = { activo: 0, terminado: 0, sin: 0 };
  for (const c of clientes) porEstado[c.estado] += c.monto;
  return { total, clientes, porEstado, tresMayores: total > 0 ? Math.round((suma(clientes.slice(0, 3), (c) => c.monto) / total) * 100) : 0 };
}

/** Las ventas de cada mes partidas según cómo está hoy el contrato de cada cliente. */
export function ventasPorEstado(facturas: FacturaPanel[], meses: string[], estadoDe: (rut: string) => EstadoCliente): ({ mes: string } & Record<EstadoCliente, number>)[] {
  return meses.map((mes) => {
    const fila = { mes, activo: 0, terminado: 0, sin: 0 };
    for (const f of facturas) if (f.emitida && f.fecha.startsWith(mes)) fila[estadoDe(f.rut)] += f.neto;
    return fila;
  });
}

/** La proyección sin ajustes: la que muestran el Resumen y la cartilla del inicio, y con la que parte Gerencia. */
export function proyeccionBase(e: {
  hoy: Iso;
  caja: number;
  facturas: FacturaPanel[];
  movimientos: MovimientoPanel[];
  contratos: Record<string, "activo" | "terminado">;
  plazos: { cobro: number; pago: number; minimoCaja: number; deudaTarjeta: number };
  otros: OtroFlujo[];
  fijosCargados: Record<string, number>;
}): Proyeccion {
  const { supuestos } = supuestosDe(e.hoy, e.facturas, e.movimientos, (rut) => e.contratos[rut] ?? "sin");
  return proyeccionCaja({
    hoy: e.hoy, caja: e.caja, deudaTarjeta: e.plazos.deudaTarjeta, facturas: e.facturas, supuestos, plazoCobro: e.plazos.cobro, plazoPago: e.plazos.pago,
    minimoCaja: e.plazos.minimoCaja, fijosPagados: fijosSalidos(e.movimientos, e.hoy), fijosCargados: e.fijosCargados, otros: e.otros,
  });
}
