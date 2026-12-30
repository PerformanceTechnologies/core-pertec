// Panel de gerencia: lo que entra, lo que sale, lo que falta cobrar y pagar, y cuánto de eso está al día.
//
// Puro: sin base ni red (`npm run probar-fin`). El navegador recibe las filas y filtra aquí, así que cambiar de periodo
// es inmediato. Definiciones:
//   · Ventas y compras: facturas del SII del periodo, netas (sin IVA) y descontadas las notas de crédito.
//   · Por cobrar y por pagar: el saldo de las facturas abiertas. Las «por conciliar» no se sabe si se pagaron: aparte.
//   · Banco: lo que entró y salió de las cuentas, sin contar traspasos propios, según cómo está clasificado.
//   · Gasto: el de `reunirGastos` (plata que ya salió).

import type { ItemGasto } from "./panel-gastos";
import { diasEntre, finDeMes, inicioDeMes, sumarDias, type Iso } from "./reglas";

export interface FacturaPanel {
  id: string;
  emitida: boolean;
  tipo: number;
  folio: string;
  fecha: Iso;
  vence: Iso;
  nombre: string;
  rut: string;
  /** Neto más exento; negativo en las notas de crédito. */
  neto: number;
  total: number;
  /** Lo que falta por cobrar o pagar (0 si está saldada, anulada o por conciliar). */
  saldo: number;
  porConciliar: boolean;
  /** Cedida a un factoring: la cobra el factor, no la empresa. */
  cedida?: boolean;
}

export type ClaseBanco = "resultado" | "financiamiento" | "traspaso" | "sin";

export interface MovimientoPanel {
  id: string;
  fecha: Iso;
  monto: number;
  clase: ClaseBanco;
  /** Sale todos los meses sin factura: personal o impuestos. */
  fijo?: boolean;
  glosa: string;
  cuenta: string;
}

export interface Rango {
  desde: Iso;
  hasta: Iso;
}

export const dentro = (f: Iso, r: Rango) => f >= r.desde && f <= r.hasta;

/** Cómo cuenta un movimiento según su categoría. */
export function claseDeCategoria(c: { nombre: string; afectaResultado: boolean } | null | undefined): ClaseBanco {
  if (!c) return "sin";
  if (/traspaso/i.test(c.nombre)) return "traspaso";
  return c.afectaResultado ? "resultado" : "financiamiento";
}

export type PeriodoId = "mes" | "mes-anterior" | "trimestre" | "anio" | "anio-anterior";

const mesAtras = (f: Iso, n: number): Iso => new Date(Date.UTC(Number(f.slice(0, 4)), Number(f.slice(5, 7)) - 1 - n, 1)).toISOString().slice(0, 10);

export function periodos(hoy: Iso): { id: PeriodoId; nombre: string; rango: Rango }[] {
  const anio = Number(hoy.slice(0, 4));
  const mes = inicioDeMes(hoy);
  return [
    { id: "mes", nombre: "Este mes", rango: { desde: mes, hasta: finDeMes(hoy) } },
    { id: "mes-anterior", nombre: "Mes anterior", rango: { desde: mesAtras(hoy, 1), hasta: finDeMes(mesAtras(hoy, 1)) } },
    { id: "trimestre", nombre: "3 meses", rango: { desde: mesAtras(hoy, 2), hasta: finDeMes(hoy) } },
    { id: "anio", nombre: "Este año", rango: { desde: `${anio}-01-01`, hasta: `${anio}-12-31` } },
    { id: "anio-anterior", nombre: "Año anterior", rango: { desde: `${anio - 1}-01-01`, hasta: `${anio - 1}-12-31` } },
  ];
}

/** El tramo de igual largo justo antes (meses enteros si el rango lo es). */
export function rangoAnterior(r: Rango): Rango {
  if (r.desde.endsWith("-01") && finDeMes(r.hasta) === r.hasta) {
    const n = (Number(r.hasta.slice(0, 4)) - Number(r.desde.slice(0, 4))) * 12 + Number(r.hasta.slice(5, 7)) - Number(r.desde.slice(5, 7)) + 1;
    return { desde: mesAtras(r.desde, n), hasta: sumarDias(r.desde, -1) };
  }
  const dias = diasEntre(r.desde, r.hasta) + 1;
  return { desde: sumarDias(r.desde, -dias), hasta: sumarDias(r.desde, -1) };
}

/**
 * Para comparar un periodo que aún no termina, el anterior se corta a la misma altura (lo corrido del mes contra lo
 * corrido del mes pasado). null si antes de ese tramo no hay datos.
 */
export function comparable(r: Rango, hoy: Iso, primerDato: Iso | null): Rango | null {
  const previo = rangoAnterior(r);
  if (!primerDato || previo.desde < inicioDeMes(primerDato)) return null;
  if (r.hasta <= hoy) return previo;
  const corte = sumarDias(previo.desde, diasEntre(r.desde, hoy));
  return { desde: previo.desde, hasta: corte < previo.hasta ? corte : previo.hasta };
}

/**
 * Una sola entrada por proveedor o cliente: los documentos sin RUT se juntan con el del mismo nombre, y de las varias
 * formas en que viene escrito queda una sin caracteres perdidos.
 */
export function unificarQuienes<T extends { rut: string; nombre: string }>(lista: T[]): T[] {
  // Sin tildes, eñes ni signos: «N??EZ» y «NÚÑEZ» quedan iguales.
  const llave = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const roto = (s: string) => /[?\uFFFD]/.test(s);
  const rutDe = new Map(lista.filter((x) => x.rut).map((x) => [llave(x.nombre), x.rut]));
  const quien = (x: T) => x.rut || rutDe.get(llave(x.nombre)) || llave(x.nombre);
  const nombreDe = new Map<string, string>();
  for (const x of lista) {
    const actual = nombreDe.get(quien(x));
    if (actual === undefined || (roto(actual) && !roto(x.nombre))) nombreDe.set(quien(x), x.nombre);
  }
  return lista.map((x) => ({ ...x, rut: quien(x), nombre: nombreDe.get(quien(x))! }));
}

export const suma = <T>(lista: T[], valor: (x: T) => number) => lista.reduce((s, x) => s + valor(x), 0);

export const facturasDe = (facturas: FacturaPanel[], emitidas: boolean, r: Rango) => facturas.filter((f) => f.emitida === emitidas && dentro(f.fecha, r));

export interface Banco {
  entra: number;
  sale: number;
  entraPor: Record<"resultado" | "financiamiento" | "sin", number>;
  salePor: Record<"resultado" | "financiamiento" | "sin", number>;
}

export function bancoDe(movimientos: MovimientoPanel[], r: Rango): Banco {
  const b: Banco = { entra: 0, sale: 0, entraPor: { resultado: 0, financiamiento: 0, sin: 0 }, salePor: { resultado: 0, financiamiento: 0, sin: 0 } };
  for (const m of movimientos) {
    if (m.clase === "traspaso" || !dentro(m.fecha, r)) continue;
    if (m.monto > 0) {
      b.entra += m.monto;
      b.entraPor[m.clase] += m.monto;
    } else {
      b.sale += -m.monto;
      b.salePor[m.clase] += -m.monto;
    }
  }
  return b;
}

export interface MesPanel {
  mes: string;
  ventas: number;
  compras: number;
  banco: Banco;
  gasto: number;
}

/** Los meses del rango (desde el primero con datos y hasta el mes en curso), para el gráfico. */
export function porMes(facturas: FacturaPanel[], movimientos: MovimientoPanel[], gastos: ItemGasto[], r: Rango): MesPanel[] {
  const salida: MesPanel[] = [];
  for (let m = inicioDeMes(r.desde); m <= r.hasta && salida.length < 36; m = sumarDias(finDeMes(m), 1)) {
    const tramo = { desde: m, hasta: finDeMes(m) };
    salida.push({
      mes: m.slice(0, 7),
      ventas: suma(facturasDe(facturas, true, tramo), (f) => f.neto),
      compras: suma(facturasDe(facturas, false, tramo), (f) => f.neto),
      banco: bancoDe(movimientos, tramo),
      gasto: suma(gastos.filter((g) => dentro(g.fecha, tramo)), (g) => g.monto),
    });
  }
  return salida;
}

export const TRAMOS = [
  { id: "vencido-30", nombre: "Vencido hace más de 30 días", corto: "+30 días" },
  { id: "vencido", nombre: "Vencido hace 1 a 30 días", corto: "1 a 30" },
  { id: "semana", nombre: "Vence en 7 días o menos", corto: "7 días" },
  { id: "mes", nombre: "Vence en 8 a 30 días", corto: "8 a 30" },
  { id: "despues", nombre: "Vence en más de 30 días", corto: "Después" },
] as const;
export type TramoId = (typeof TRAMOS)[number]["id"];

export function tramoDe(vence: Iso, hoy: Iso): TramoId {
  const dias = diasEntre(hoy, vence);
  if (dias < -30) return "vencido-30";
  if (dias < 0) return "vencido";
  if (dias <= 7) return "semana";
  return dias <= 30 ? "mes" : "despues";
}

export interface Pendiente {
  total: number;
  vencido: number;
  facturas: FacturaPanel[];
  tramos: { id: TramoId; monto: number; n: number }[];
  porQuien: { rut: string; nombre: string; monto: number; vencido: number; n: number }[];
  /** Facturas de las que no se sabe si ya se pagaron. */
  porConciliar: { n: number; total: number };
}

/** Lo que falta cobrar (emitidas) o pagar (recibidas), a hoy: no depende del periodo elegido. */
export function pendienteDe(facturas: FacturaPanel[], emitidas: boolean, hoy: Iso): Pendiente {
  const lado = facturas.filter((f) => f.emitida === emitidas);
  const abiertas = lado.filter((f) => f.saldo > 0).sort((a, b) => a.vence.localeCompare(b.vence));
  const sinSaber = lado.filter((f) => f.porConciliar && f.tipo !== 61);
  const quien = new Map<string, Pendiente["porQuien"][number]>();
  for (const f of abiertas) {
    const q = quien.get(f.rut) ?? { rut: f.rut, nombre: f.nombre, monto: 0, vencido: 0, n: 0 };
    q.monto += f.saldo;
    q.n++;
    if (f.vence < hoy) q.vencido += f.saldo;
    quien.set(f.rut, q);
  }
  return {
    total: suma(abiertas, (f) => f.saldo),
    vencido: suma(abiertas.filter((f) => f.vence < hoy), (f) => f.saldo),
    facturas: abiertas,
    tramos: TRAMOS.map((t) => {
      const suyas = abiertas.filter((f) => tramoDe(f.vence, hoy) === t.id);
      return { id: t.id, monto: suma(suyas, (f) => f.saldo), n: suyas.length };
    }),
    porQuien: [...quien.values()].sort((a, b) => b.monto - a.monto),
    porConciliar: { n: sinSaber.length, total: suma(sinSaber, (f) => f.total) },
  };
}

/** A quién se le vende o se le compra más en el periodo (neto). */
export function principales(facturas: FacturaPanel[], emitidas: boolean, r: Rango): { rut: string; nombre: string; monto: number; n: number }[] {
  const m = new Map<string, { rut: string; nombre: string; monto: number; n: number }>();
  for (const f of facturasDe(facturas, emitidas, r)) {
    const q = m.get(f.rut) ?? { rut: f.rut, nombre: f.nombre, monto: 0, n: 0 };
    q.monto += f.neto;
    q.n++;
    m.set(f.rut, q);
  }
  return [...m.values()].filter((q) => q.monto > 0).sort((a, b) => b.monto - a.monto);
}

/** Cambio contra el periodo anterior, en porcentaje; null si no hay con qué comparar. */
export const cambio = (actual: number, previo: number | null) => (previo === null || previo <= 0 ? null : Math.round(((actual - previo) / previo) * 100));
