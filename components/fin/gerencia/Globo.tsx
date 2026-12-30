"use client";

import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const ANCHO = 248;

/**
 * La información extra al pasar el mouse o llegar con el teclado. En el teléfono no aparece (el toque abre el detalle),
 * así que nada de lo que muestra es exclusivo de aquí.
 */
export default function Globo({ contenido, children, className = "block" }: { contenido: ReactNode; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; arriba: boolean } | null>(null);

  const mostrar = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const arriba = r.top > 190;
    setPos({ top: arriba ? r.top - 8 : r.bottom + 8, left: Math.max(8, Math.min(r.left + r.width / 2 - ANCHO / 2, window.innerWidth - ANCHO - 8)), arriba });
  };
  const ocultar = () => setPos(null);

  return (
    <div
      ref={ref}
      className={className}
      onPointerEnter={(e) => e.pointerType === "mouse" && mostrar()}
      onPointerLeave={ocultar}
      onFocus={(e) => e.target.matches(":focus-visible") && mostrar()}
      onBlur={ocultar}
      onClick={ocultar}
    >
      {children}
      {pos &&
        createPortal(
          <div
            role="tooltip"
            style={{ position: "fixed", top: pos.top, left: pos.left, width: ANCHO, transform: pos.arriba ? "translateY(-100%)" : undefined }}
            className="pointer-events-none z-[100] rounded-xl texto-sobre-contraste bg-tinta px-3 py-2.5 text-left text-xs leading-snug shadow-[0_14px_34px_-10px_rgba(23,20,17,0.55)] transition-opacity duration-150 starting:opacity-0 motion-reduce:transition-none"
          >
            {contenido}
          </div>,
          document.body,
        )}
    </div>
  );
}

/** Una línea del globo: el valor manda y el nombre acompaña. */
export function Linea({ nombre, valor, color }: { nombre: string; valor: string; color?: string }) {
  return (
    <span className="flex items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-1.5 opacity-75">
        {color && <span className={`h-0.5 w-3 shrink-0 rounded-full ${color}`} />}
        <span className="truncate">{nombre}</span>
      </span>
      <span className="shrink-0 font-bold tabular-nums">{valor}</span>
    </span>
  );
}
