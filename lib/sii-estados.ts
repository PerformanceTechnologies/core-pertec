// Los estados de una factura del SII, APARTE del scraper (lib/sii-rcv.ts).
//
// lib/sii-rcv.ts importa el navegador. Quien solo necesita esta lista —lib/finanzas.ts, y
// por él las páginas que consultan la tabla— arrastraba playwright-core y Chromium a su
// función en Vercel. Este archivo no importa nada, y tiene que seguir así.

/**
 * Los estados que puede tener una fila, y los unicos que la tabla acepta.
 *
 * En UNA lista y no en el tipo suelto porque hay un CHECK en facturas_sii.estado con
 * estos mismos valores, y los dos lados se pueden desincronizar: "aceptado" se agrego
 * aca y no alla, y la sincronizacion murio con "violates check constraint
 * facturas_sii_estado_check" en cuanto una venta trajo acuse de recibo —que es la
 * mayoria—. AGREGAR UNO ACA OBLIGA A UNA MIGRACION del check; ver el comentario de la
 * columna en la base, que dice de donde sale cada valor.
 */
export const ESTADOS_FACTURA = [
  "registro",
  "pendiente",
  "no_incluir",
  "reclamado",
  "aceptado",
] as const;

export type EstadoFactura = (typeof ESTADOS_FACTURA)[number];
