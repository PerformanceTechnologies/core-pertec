"use client";

import { useState } from "react";
import { createPortal } from "react-dom";

/**
 * «Arrendado»: el producto está en una cotización de arriendo aceptada y sin devolver. Brilla con un
 * resplandor tenue y, al pasar el mouse (o enfocarlo con el teclado), muestra quién lo tiene: una línea
 * por arriendo, con cantidad, cotización, cliente y fechas. El globo se dibuja fuera de la tabla
 * (portal) para que ninguna celda con `overflow` lo recorte.
 */
export default function ChipArrendado({ lineas }: { lineas: string[] }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const mostrar = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setPos({ x: Math.max(8, Math.min(r.left, window.innerWidth - 328)), y: r.bottom + 6 });
  };
  return (
    <>
      <span
        tabIndex={0}
        aria-label={`Arrendado. ${lineas.join(". ")}`}
        onMouseEnter={(e) => mostrar(e.currentTarget)}
        onMouseLeave={() => setPos(null)}
        onFocus={(e) => mostrar(e.currentTarget)}
        onBlur={() => setPos(null)}
        className="chip-brillo inline-flex shrink-0 cursor-help items-center gap-1.5 rounded-full bg-amber-500/12 px-2 py-0.5 text-[11px] font-semibold text-amber-700 outline-none focus-visible:ring-2 focus-visible:ring-amber-500/50 dark:text-amber-300"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        Arrendado
      </span>
      {pos && lineas.length > 0 && typeof document !== "undefined" && createPortal(
        <div role="tooltip" style={{ left: pos.x, top: pos.y }} className="pointer-events-none fixed z-[200] w-80 max-w-[calc(100vw-1rem)] rounded-xl border border-amber-500/30 bg-superficie px-3 py-2.5 text-xs shadow-xl">
          <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">Lo tiene arrendado</p>
          <ul className="space-y-1">
            {lineas.map((l) => <li key={l} className="leading-snug text-tinta">{l}</li>)}
          </ul>
        </div>,
        document.body,
      )}
    </>
  );
}
