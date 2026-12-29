// Boletas de honorarios recibidas, como las entrega SimpleFactura. Puro: sin base ni red (`npm run probar-fin`).
// La respuesta de la API no está documentada: se aceptan los nombres de campo conocidos y, si no calza ninguno, la pantalla
// muestra cuáles llegaron para ajustarlos.

export interface BoletaHonorarios {
  folio: string;
  fecha: string | null;
  rut: string | null;
  nombre: string | null;
  bruto: number;
  retencion: number;
  liquido: number;
  estado: string | null;
}

type Fila = Record<string, unknown>;

/** Los campos en minúsculas y, si viene anidado (emisor, totales), aplanado como «padre.hijo». */
function aplanar(x: Fila, prefijo = "", salida: Fila = {}): Fila {
  for (const [k, v] of Object.entries(x)) {
    const clave = `${prefijo}${k.toLowerCase()}`;
    if (v && typeof v === "object" && !Array.isArray(v)) aplanar(v as Fila, `${clave}.`, salida);
    else salida[clave] = v;
  }
  return salida;
}

const primero = (f: Fila, nombres: string[]): unknown => nombres.map((n) => f[n]).find((v) => v !== undefined && v !== null && v !== "");
const texto = (v: unknown): string | null => (v === undefined || v === null || String(v).trim() === "" ? null : String(v).trim());
/** «1.250.000», «1250000» o 1250000. */
const monto = (v: unknown): number => Math.round(typeof v === "number" ? v : Number(String(v ?? "").replace(/[$.\s]/g, "").replace(",", "."))) || 0;

/** «2026-11-03T00:00:00» o «03/11/2026» → «2026-11-03». */
function fechaIso(v: unknown): string | null {
  const s = String(v ?? "").trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const cl = s.match(/^(\d{2})[/-](\d{2})[/-](\d{4})/);
  return cl ? `${cl[3]}-${cl[2]}-${cl[1]}` : null;
}

export function mapearBoleta(x: Fila): BoletaHonorarios {
  const f = aplanar(x);
  const retencion = monto(primero(f, ["retencion", "montoretencion", "totales.retencion"])) || monto(primero(f, ["retencionreceptor"])) + monto(primero(f, ["retencionemisor"])) || monto(primero(f, ["retenido"]));
  const liquido = monto(primero(f, ["liquido", "honorariosliquidos", "montoliquido", "totales.liquido", "pagado"]));
  const bruto = monto(primero(f, ["bruto", "totalhonorarios", "montobruto", "honorarios", "totales.bruto", "total"])) || liquido + retencion;
  return {
    folio: texto(primero(f, ["folio", "numero", "nroboleta", "numeroboleta"])) ?? "",
    fecha: fechaIso(primero(f, ["fechaemision", "fecha", "fechaboleta", "fechabh"])),
    rut: texto(primero(f, ["rutemisorbh", "rutemisor", "emisor.rut", "rut"])),
    nombre: texto(primero(f, ["nombreemisorbh", "nombreemisor", "emisor.nombre", "razonsocialemisor", "emisor.razonsocial", "razonsocial", "nombre"])),
    bruto,
    retencion,
    liquido: liquido || bruto - retencion,
    estado: texto(primero(f, ["estado", "situacion"])),
  };
}

/** Se entendió lo que llegó: cada boleta trae al menos su número, el RUT de quien la emitió y un monto. */
export const boletasEntendidas = (bs: BoletaHonorarios[]): boolean => bs.every((b) => b.folio !== "" && b.rut !== null && b.bruto > 0);

/** Los campos de la primera boleta tal como llegaron (los textos largos, como un PDF, se cortan), para ajustar el mapeo. */
export const camposDe = (filas: Fila[]): string[] => (filas[0] ? Object.entries(aplanar(filas[0])).map(([k, v]) => `${k}=${String(v).slice(0, 40)}`) : []);
