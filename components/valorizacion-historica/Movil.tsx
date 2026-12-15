import Link from "next/link";
import { IconChevronRight } from "@tabler/icons-react";

// Piezas del celular propias de la Valorización histórica (las comunes están en components/movil/piezas).
// Sin estado: sirven en servidor y en cliente. Van dentro de bloques lg:hidden.

export interface FilaSimple {
  clave: string;
  texto: React.ReactNode;
  valor: React.ReactNode;
  /** Un dato gris debajo del texto. */
  meta?: React.ReactNode;
  href?: string;
  /** El color de la categoría, como un punto a la izquierda. */
  color?: string;
}

/** Filas «nombre · cifra» dentro de un PlegableMovil: años, categorías, proveedores. */
export function FilasMovil({ filas }: { filas: FilaSimple[] }) {
  return (
    <ul className="-my-2 divide-y divide-borde">
      {filas.map((f) => {
        const cuerpo = (
          <>
            {f.color && <span className="size-2.5 shrink-0 rounded-sm" style={{ background: f.color }} aria-hidden />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold text-tinta">{f.texto}</span>
              {f.meta && <span className="block truncate text-xs text-gris">{f.meta}</span>}
            </span>
            <span className="shrink-0 font-bold tabular-nums text-tinta">{f.valor}</span>
            {f.href && <IconChevronRight size={16} className="shrink-0 text-gris" aria-hidden />}
          </>
        );
        return (
          <li key={f.clave}>
            {f.href ? (
              <Link href={f.href} className="flex min-h-12 items-center gap-3 py-2 active:opacity-70">
                {cuerpo}
              </Link>
            ) : (
              <div className="flex min-h-12 items-center gap-3 py-2">{cuerpo}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Opción de «Opciones» (MenuOpciones) en el celular: fila a lo ancho. */
export const OPCION_HOJA = "flex min-h-12 w-full items-center gap-2 rounded-lg px-3 text-[15px] font-semibold text-tinta active:bg-tinta/[0.05]";

/** Una palabra con color para un estado («Revisar», «NC», «No cuadra»). */
export function Palabra({ texto, tono }: { texto: string; tono: "alerta" | "aviso" | "ok" | "gris" }) {
  const color = tono === "alerta" ? "text-rose-600" : tono === "aviso" ? "text-amber-600" : tono === "ok" ? "text-emerald-600" : "text-gris";
  return <span className={color}>{texto}</span>;
}
