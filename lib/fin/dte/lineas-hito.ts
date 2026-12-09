import { lineaNeta, totalesCotizacion, type DescuentoGeneral, type LineaCotizacion } from "../modelo";
import { diasEntre } from "../arriendo-plazo-modelo";
import type { LineaDte } from "./modelo";

// Las líneas de una factura que nace de un hito: los PRODUCTOS de la cotización (no una línea con el título), a escala
// del hito. Lógica pura (sin base de datos) para poder probarla.
//
// · Un hito que cubre toda la cotización lleva sus líneas tal cual (cantidad × precio; en un arriendo, el precio es el
//   del período: p. ej. 3 juegos a 7 días × $190.000 = $1.330.000 por juego).
// · Un hito que cubre una parte (hitos iguales, un mes de arriendo, una extensión con otros días) lleva las mismas
//   líneas con el precio a escala, de modo que la suma da exacto el neto del hito.
// · Una extensión de un arriendo por día toma los días de su período.
// · Sin cotización o sin líneas devuelve null: el que llama usa la línea única de siempre.

export interface HitoParaLineas {
  codigo: string;
  tipo: string;
  periodo: string | null;
  proyectoNombre: string | null;
  neto: number;
  exento?: number;
  /** El hito del arriendo que esta extensión prolonga (null si no es una extensión). */
  extensionDe: string | null;
  periodoDesde: string | null;
  periodoHasta: string | null;
}

export interface CotizacionParaLineas {
  unidad: "mes" | "dia";
  lineas: LineaCotizacion[];
  general: DescuentoGeneral | null;
  tasaIva: number;
}

/** El SII acepta hasta 4 caracteres en la unidad de medida: «juego» no cabe y va como «UN» (el texto queda en la descripción). */
const unidadSii = (u: string | null | undefined) => {
  const t = String(u ?? "").trim().toUpperCase();
  return t && t.length <= 4 ? t : "UN";
};

export function lineasDeHito(h: HitoParaLineas, c: CotizacionParaLineas, opciones: { guiaDeArriendo?: boolean; todoExento?: boolean } = {}): LineaDte[] | null {
  let base = c.lineas.filter((l) => String(l.descripcion ?? "").trim() && Number(l.cantidad) > 0);
  if (h.extensionDe) {
    // Una extensión cobra solo lo que se cobra por tiempo (un flete no se repite).
    base = base.filter((l) => Number(l.meses) > 0);
    if (c.unidad === "dia" && h.periodoDesde && h.periodoHasta && h.periodoHasta >= h.periodoDesde) {
      const dias = diasEntre(h.periodoDesde, h.periodoHasta) + 1;
      base = base.map((l) => ({ ...l, meses: dias }));
    }
  }
  if (base.length === 0 || h.neto <= 0) return null;

  // Neto de cada línea con su descuento y la parte del descuento general que le toca.
  const t = totalesCotizacion(base, c.tasaIva, c.general);
  const factorGeneral = t.bruto > 0 ? 1 - t.descuento / t.bruto : 1;
  const netos = base.map((l) => lineaNeta(l) * factorGeneral);
  const suma = netos.reduce((s, x) => s + x, 0);
  if (suma <= 0) return null;

  // A la escala del hito: la suma de las líneas da exacto el neto del hito (el redondeo lo absorbe la mayor).
  const escala = h.neto / suma;
  const montos = netos.map((x) => Math.round(x * escala));
  const resto = h.neto - montos.reduce((s, x) => s + x, 0);
  montos[montos.indexOf(Math.max(...montos))] += resto;

  const detalleHito = [h.periodo && h.periodo !== "Única" ? h.periodo : null, h.codigo, h.proyectoNombre].filter(Boolean).join(" · ");
  return base.map((l, i) => {
    const cantidad = Number(l.cantidad);
    const meses = Number(l.meses) > 0 ? Number(l.meses) : 0;
    const tiempo = meses ? `${meses} ${c.unidad === "dia" ? (meses === 1 ? "día" : "días") : meses === 1 ? "mes" : "meses"} de arriendo` : null;
    const unidadLarga = String(l.unidad ?? "").trim();
    const unidadTexto = unidadLarga && unidadSii(unidadLarga) === "UN" && unidadLarga.toUpperCase() !== "UN" ? `${cantidad} ${unidadLarga}` : null;
    return {
      nombre: String(l.descripcion).trim().slice(0, 80),
      descripcion: [unidadTexto, tiempo, detalleHito].filter(Boolean).join(" · ") || null,
      cantidad,
      unidad: unidadSii(l.unidad),
      // Una guía de despacho de un arriendo no traslada una venta: lista los equipos sin precio.
      precio: opciones.guiaDeArriendo && h.tipo === "arriendo" ? 0 : Math.round((montos[i] / cantidad) * 1e6) / 1e6,
      descuentoPct: 0,
      exento: Boolean(opciones.todoExento || l.exento),
      codigo: h.codigo,
    };
  });
}
