// Piezas del celular propias de Facturación electrónica (sin estado: sirven en servidor y cliente).
// El estado de un documento en el celular es UNA palabra con color, no una pastilla.
import type { EstadoSii } from "@/lib/fin/dte/modelo";

export type TonoPalabra = "ok" | "alerta" | "aviso" | "info" | "gris" | "violeta";

const COLOR: Record<TonoPalabra, string> = {
  ok: "text-ok",
  alerta: "text-alerta",
  aviso: "text-aviso",
  info: "text-info",
  gris: "text-gris",
  violeta: "text-violet-700 dark:text-violet-300",
};

/** El estado como una palabra con color (para el `estado` de TarjetaMovil). */
export function Palabra({ texto, tono }: { texto: string; tono: TonoPalabra }) {
  return <span className={COLOR[tono]}>{texto}</span>;
}

/** El estado en el SII en una palabra. */
export const SII_PALABRA: Record<EstadoSii, { texto: string; tono: TonoPalabra }> = {
  aceptado: { texto: "Aceptado", tono: "ok" },
  aceptado_reparos: { texto: "Con reparos", tono: "aviso" },
  rechazado: { texto: "Rechazado", tono: "alerta" },
  pendiente: { texto: "Enviado", tono: "info" },
  desconocido: { texto: "Sin estado", tono: "gris" },
};

/** El estado de una emisión del Core (emitido → su estado SII; si no, borrador / error / en duda). */
export function palabraEmision(e: { estado: string; estadoSii: EstadoSii | null }): { texto: string; tono: TonoPalabra } {
  if (e.estado === "emitido") return SII_PALABRA[e.estadoSii ?? "pendiente"];
  if (e.estado === "enviando") return { texto: "En duda", tono: "aviso" };
  if (e.estado === "error") return { texto: "Con error", tono: "alerta" };
  if (e.estado === "descartado") return { texto: "Descartado", tono: "gris" };
  return { texto: "Borrador", tono: "gris" };
}

/** El estado de una cesión en una palabra. */
export function palabraCesion(estado: string): { texto: string; tono: TonoPalabra } {
  if (estado === "cedida") return { texto: "Cedida", tono: "ok" };
  if (estado === "enviando") return { texto: "En proceso", tono: "aviso" };
  if (estado === "rechazada") return { texto: "Rechazada", tono: "alerta" };
  return { texto: "Con error", tono: "alerta" };
}
