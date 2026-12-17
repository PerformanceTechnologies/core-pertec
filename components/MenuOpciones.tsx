"use client";

import { useEffect, useRef, useState } from "react";
import { IconDots } from "@tabler/icons-react";
import HojaInferior from "@/components/HojaInferior";
import { useEsMovil } from "@/components/movil/use-es-movil";

/**
 * Botón «Opciones» que despliega las acciones secundarias, para dejar a la vista solo lo principal.
 * En el escritorio es un menú desplegable; en el celular, una hoja que sube desde abajo (al alcance
 * del pulgar y con filas grandes). El contenido se monta en UNO de los dos, nunca en ambos.
 * El contenido queda montado aunque el menú esté cerrado (solo se oculta), así las ventanas y
 * confirmaciones que abre una opción siguen funcionando después de cerrarlo.
 * Se cierra al elegir una opción, salvo dentro de un elemento con `data-quedar` (p. ej. un enlace que se copia).
 */
export default function MenuOpciones({ children, texto = "Opciones", className = "", claseBoton = "" }: { children: React.ReactNode; texto?: string; className?: string; /** Para igualar la altura del botón de al lado. */ claseBoton?: string }) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const movil = useEsMovil();
  useEffect(() => {
    if (!abierto || movil) return;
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
  }, [abierto, movil]);
  const cerrarAlElegir = (e: React.MouseEvent) => {
    if (!(e.target as Element).closest("[data-quedar]") && (e.target as Element).closest("button, a")) setTimeout(() => setAbierto(false), 0);
  };
  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        aria-expanded={abierto}
        aria-haspopup="menu"
        onClick={() => setAbierto((a) => !a)}
        title={texto}
        className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition max-lg:min-h-11 max-lg:text-sm ${abierto ? "border-naranjo/50 bg-naranjo/[0.06] text-tinta" : "border-borde bg-superficie text-tinta hover:border-naranjo/50"} ${claseBoton}`}
      >
        <IconDots size={15} /> <span className="max-sm:sr-only">{texto}</span>
      </button>
      {movil ? (
        <HojaInferior abierta={abierto} alCerrar={() => setAbierto(false)} etiqueta={texto} titulo={texto}>
          {/* Filas grandes para el dedo: cada opción ocupa el ancho y mide 48 px. */}
          <div role="menu" onClickCapture={cerrarAlElegir} className="space-y-1 pb-3 [&>*]:w-full [&_a]:min-h-12 [&_button]:min-h-12 [&_a]:text-[15px] [&_button]:text-[15px]">
            {children}
          </div>
        </HojaInferior>
      ) : (
        <div
          role="menu"
          hidden={!abierto}
          onClickCapture={cerrarAlElegir}
          className="absolute right-0 top-full z-30 mt-1.5 w-64 max-w-[calc(100vw-2rem)] space-y-0.5 rounded-xl border border-borde bg-superficie p-1.5 shadow-lg"
        >
          {children}
        </div>
      )}
    </div>
  );
}
