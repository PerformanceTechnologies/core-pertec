"use client";

import { useEffect, useRef, useState } from "react";
import { IconDots } from "@tabler/icons-react";

/**
 * Botón «Opciones» que despliega las acciones secundarias, para dejar a la vista solo lo principal.
 * El contenido queda montado aunque el menú esté cerrado (solo se oculta), así las ventanas y
 * confirmaciones que abre una opción siguen funcionando después de cerrarlo.
 * Se cierra al elegir una opción, salvo dentro de un elemento con `data-quedar` (p. ej. un enlace que se copia).
 */
export default function MenuOpciones({ children, texto = "Opciones", className = "" }: { children: React.ReactNode; texto?: string; className?: string }) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      const t = e.target as Element | null;
      // Las ventanas y diálogos van en un portal fuera del menú: un clic ahí no lo cuenta como «afuera».
      if (ref.current?.contains(t) || t?.closest("[role=dialog], [aria-modal]")) return;
      setAbierto(false);
    };
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", tecla);
    };
  }, [abierto]);
  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        aria-expanded={abierto}
        aria-haspopup="menu"
        onClick={() => setAbierto((a) => !a)}
        title={texto}
        className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${abierto ? "border-naranjo/50 bg-naranjo/[0.06] text-tinta" : "border-borde bg-superficie text-tinta hover:border-naranjo/50"}`}
      >
        <IconDots size={15} /> <span className="max-sm:sr-only">{texto}</span>
      </button>
      <div
        role="menu"
        hidden={!abierto}
        onClickCapture={(e) => {
          if (!(e.target as Element).closest("[data-quedar]") && (e.target as Element).closest("button, a")) setTimeout(() => setAbierto(false), 0);
        }}
        className="absolute right-0 top-full z-30 mt-1.5 w-64 max-w-[calc(100vw-2rem)] space-y-0.5 rounded-xl border border-borde bg-superficie p-1.5 shadow-lg"
      >
        {children}
      </div>
    </div>
  );
}
