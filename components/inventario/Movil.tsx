import Link from "next/link";
import { ETIQUETA_ESTADO, type EstadoTransferencia } from "@/lib/inventario-modelo";

// Piezas del celular propias del Inventario (las comunes están en components/movil/piezas).
// Sin estado: sirven en servidor y en cliente. Van dentro de bloques lg:hidden.

const COLOR_ESTADO: Record<EstadoTransferencia, string> = {
  borrador: "text-gris",
  listo: "text-amber-700 dark:text-amber-300",
  hecho: "text-emerald-700 dark:text-emerald-300",
  cancelado: "text-rose-700 dark:text-rose-300",
};

/** El estado de una operación como una palabra con color (tarjetas del celular). */
export function PalabraEstado({ estado }: { estado: EstadoTransferencia }) {
  return <span className={COLOR_ESTADO[estado]}>{ETIQUETA_ESTADO[estado]}</span>;
}

/** Una palabra con color: «Bajo mínimo», «Vencido», «Activo». */
export function Palabra({ texto, tono }: { texto: React.ReactNode; tono: "alerta" | "aviso" | "ok" | "gris" | "info" }) {
  const color =
    tono === "alerta" ? "text-rose-700 dark:text-rose-300"
    : tono === "aviso" ? "text-amber-700 dark:text-amber-300"
    : tono === "ok" ? "text-emerald-700 dark:text-emerald-300"
    : tono === "info" ? "text-sky-700 dark:text-sky-300"
    : "text-gris";
  return <span className={color}>{texto}</span>;
}

/** Título de un bloque del celular: chico, gris, en mayúsculas. */
export function TituloMovil({ children }: { children: React.ReactNode }) {
  return <h2 className="text-xs font-semibold uppercase tracking-wide text-gris">{children}</h2>;
}

/** Fila de opción para «Opciones» (MenuOpciones) en el celular. */
export const OPCION_MOVIL = "flex min-h-12 w-full items-center gap-2.5 rounded-lg px-3 text-left text-[15px] font-semibold text-tinta active:bg-tinta/[0.05]";

/** Un enlace de opción con su ícono, para «Opciones». */
export function OpcionEnlace({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={OPCION_MOVIL}>
      {children}
    </Link>
  );
}

/** Buscador a lo ancho (GET): un solo campo. `ocultos`: los demás parámetros que se conservan. */
export function BuscadorMovil({ accion, valor, placeholder, ocultos = {} }: { accion: string; valor?: string; placeholder: string; ocultos?: Record<string, string | undefined> }) {
  return (
    <form action={accion} className="lg:hidden">
      {Object.entries(ocultos).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <input
        name="q"
        type="search"
        defaultValue={valor}
        placeholder={placeholder}
        aria-label={placeholder}
        className="min-h-12 w-full rounded-xl border border-borde bg-superficie px-4 text-base text-tinta outline-none placeholder:text-gris-suave focus:border-naranjo/60 focus:ring-4 focus:ring-naranjo/10"
      />
    </form>
  );
}
