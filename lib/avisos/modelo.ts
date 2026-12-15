// Avisos por correo (cobranza, acreditación, flota y fondos por rendir): lo que no depende del servidor.
// Cada aviso es un correo propio. Un proceso diario (app/api/cron/avisos-correo) mira qué toca hoy y lo envía una sola
// vez: se anota en avisos_correo_enviados (tipo + entidad + hito + clave, único) antes de enviarlo.
// Tablas: supabase/fin/0029_avisos_correo.sql. Configuración: Gestión financiera › Configuración › Automatizaciones.

export const TIPOS_AVISO_CORREO = ["cobranza", "acreditacion", "flota", "fondos"] as const;
export type TipoAvisoCorreo = (typeof TIPOS_AVISO_CORREO)[number];

export const esTipoAvisoCorreo = (x: unknown): x is TipoAvisoCorreo => TIPOS_AVISO_CORREO.includes(x as TipoAvisoCorreo);

export interface ConfigAvisoCorreo {
  activo: boolean;
  /** Días respecto del vencimiento en que sale un aviso: 7 = faltan 7 días, 0 = vence hoy, -15 = venció hace 15. */
  dias: number[];
  /** Ya vencido, repetir cada N días (0 = no repetir). */
  repetir: number;
  /** usuarios.id: quienes reciben (o se suman, según el tipo; ver DEFINICION_AVISO.destinatarios). */
  destinatarios: string[];
}

export const FALTA_SQL_AVISOS_CORREO = "Falta correr el SQL supabase/fin/0029_avisos_correo.sql.";

export const DEFINICION_AVISO: Record<TipoAvisoCorreo, {
  titulo: string;
  texto: string;
  /** Quién recibe y qué hacen las personas elegidas en la configuración. */
  destinatarios: string;
  porOmision: Omit<ConfigAvisoCorreo, "activo" | "destinatarios">;
  /** Hasta cuántos días antes se puede avisar (acreditación: las vistas miran 30 días). */
  maxAntes: number;
}> = {
  cobranza: {
    titulo: "Cobranza",
    texto: "Un correo por factura de venta con saldo, antes y después de su vencimiento, y cuando pasa la fecha de pago prometida.",
    destinatarios: "Las personas elegidas. Si no eliges a nadie, le llega a quien tenga el rol «Cobrar» en Permisos de flujos y, si nadie lo tiene, a los administradores.",
    porOmision: { dias: [3, 0, -7, -15, -30], repetir: 0 },
    maxAntes: 60,
  },
  acreditacion: {
    titulo: "Acreditación de contratos",
    texto: "Un correo por documento de una persona o vehículo de un contrato activo que está por vencer o vence hoy, y por cada contrato de trabajo que termina.",
    destinatarios: "Los responsables de Acreditación (personas o vehículos) de cada contrato. Las personas elegidas reciben los de los contratos que no tienen responsable.",
    porOmision: { dias: [30, 15, 7, 0], repetir: 0 },
    maxAntes: 30,
  },
  flota: {
    titulo: "Flota",
    texto: "Un correo por documento de un vehículo (permiso de circulación, SOAP, revisión técnica…) o contrato por vencer, y el día antes de cada servicio programado.",
    destinatarios: "Las personas elegidas (los vehículos no tienen un responsable con correo).",
    porOmision: { dias: [30, 15, 7, 0], repetir: 0 },
    maxAntes: 60,
  },
  fondos: {
    titulo: "Fondos por rendir",
    texto: "Un correo a quien tiene el fondo antes de su plazo de rendición, el día del plazo y, ya vencido, cada cierto tiempo.",
    destinatarios: "Quien tiene el fondo (si es usuario del Core). Ya vencido, también los revisores de Rendir gastos y las personas elegidas.",
    porOmision: { dias: [3, 0], repetir: 7 },
    maxAntes: 60,
  },
};

export const configPorOmision = (tipo: TipoAvisoCorreo): ConfigAvisoCorreo => ({ activo: false, destinatarios: [], ...DEFINICION_AVISO[tipo].porOmision });

/** Días de `desde` a `hasta` (ISO), negativo si `hasta` es anterior. */
export const diasEntre = (desde: string, hasta: string) =>
  Math.round((Date.parse(`${hasta.slice(0, 10)}T00:00:00Z`) - Date.parse(`${desde.slice(0, 10)}T00:00:00Z`)) / 86_400_000);

export const sumarDiasIso = (iso: string, n: number) => new Date(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * El hito del aviso que toca hoy, o null. `dias` = días que faltan para el vencimiento (negativo = ya venció).
 * Un aviso por cada día de la lista; ya vencido y con `repetir`, uno cada `repetir` días.
 */
export function hitoDeHoy(dias: number, c: Pick<ConfigAvisoCorreo, "dias" | "repetir">): string | null {
  if (c.dias.includes(dias)) return `d${dias}`;
  if (c.repetir > 0 && dias < 0 && -dias % c.repetir === 0) return `d${dias}`;
  return null;
}

/** «Vence en 3 días», «vence hoy», «venció hace 7 días». */
export function cuandoVence(dias: number, verbo: { futuro: string; hoy: string; pasado: string } = { futuro: "vence", hoy: "vence hoy", pasado: "venció" }): string {
  const n = Math.abs(dias);
  const d = `${n} ${n === 1 ? "día" : "días"}`;
  if (dias > 0) return `${verbo.futuro} en ${d}`;
  if (dias === 0) return verbo.hoy;
  return `${verbo.pasado} hace ${d}`;
}

/** «30, 15, 7, 0» → [30, 15, 7, 0]. Negativos = después del vencimiento. Sin repetidos, de mayor a menor. */
export function leerDias(texto: string, maxAntes: number): number[] | string {
  const partes = texto.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
  const dias: number[] = [];
  for (const p of partes) {
    const n = Number(p);
    if (!Number.isInteger(n)) return `«${p}» no es un número de días.`;
    if (n > maxAntes) return `Se puede avisar hasta ${maxAntes} días antes.`;
    if (n < -365) return "Se puede avisar hasta 365 días después del vencimiento.";
    dias.push(n);
  }
  return [...new Set(dias)].sort((a, b) => b - a);
}

export const textoDias = (dias: number[]) => dias.join(", ");
