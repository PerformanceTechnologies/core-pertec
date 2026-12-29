// Factoring de una compra: el proveedor cede su factura a una empresa de factoring y a esa se le paga. El pago queda ligado a
// la factura del proveedor y anota a quién se le pagó.
//
// Puro: sin base ni red, para probarlo con `npm run probar-fin`.
import { rutComparable } from "./reglas";

/** Desde los 50 millones el RUT es de persona jurídica. A un factoring se le nombra; a una persona, no. */
export const esEmpresa = (rut: string | null | undefined): boolean => Number(rutComparable(rut).slice(0, -1)) >= 50_000_000;

const PREFIJO = "Factoring: pagado a ";

/** La referencia del pago. Lo primero es siempre a quién se le pagó. */
export const referenciaDeFactoring = (factor: string, detalle: string): string => `${PREFIJO}${factor.replaceAll("·", " ").replace(/\s+/g, " ").trim()} · ${detalle}`.slice(0, 200);

/** A qué factoring se le pagó, leído de la referencia del pago; null si no fue por factoring. */
export const factorDeReferencia = (referencia: string | null | undefined): string | null =>
  referencia?.startsWith(PREFIJO) ? referencia.slice(PREFIJO.length).split(" · ")[0].trim() || null : null;
