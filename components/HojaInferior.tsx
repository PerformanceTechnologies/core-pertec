"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { IconX } from "@tabler/icons-react";

const sinSuscripcion = () => () => {};

/**
 * Hoja inferior del celular (bottom sheet): sube desde abajo, al alcance del pulgar. Respeta la
 * zona segura del iPhone. Dos formas de cerrarse:
 *  · Menús (lo normal): tocando el fondo, con Esc o arrastrando el asa hacia abajo.
 *  · `soloConX` (formularios y documentos): solo con la X de la cabecera. Un toque fuera de lugar
 *    o un arrastre sin querer no debe botar lo que se estaba escribiendo o mirando.
 * Cerrada queda montada pero `inert`, para que la animación de salida se vea y no reciba foco.
 *
 * Va en un portal a <body>: quien la abre (la barra de abajo) tiene `backdrop-blur`, y un elemento
 * `fixed` dentro de algo con backdrop-filter queda posicionado respecto de ese algo, no de la pantalla.
 */
export default function HojaInferior({
  abierta,
  alCerrar,
  etiqueta,
  titulo,
  completa = false,
  soloConX = false,
  children,
}: {
  abierta: boolean;
  alCerrar: () => void;
  /** Nombre accesible del diálogo. */
  etiqueta: string;
  /** Título visible bajo el asa (opcional). */
  titulo?: string;
  /** Casi toda la pantalla (el menú, el buscador): llega hasta arriba, bajo la zona segura. */
  completa?: boolean;
  /** Formularios y documentos: se cierra solo con la X (ni fondo, ni Esc, ni arrastre). */
  soloConX?: boolean;
  children: ReactNode;
}) {
  const [arrastre, setArrastre] = useState(0);
  const inicio = useRef<number | null>(null);
  // Solo en el navegador: en el servidor no hay <body> al que mandar el portal.
  const enCliente = useSyncExternalStore(sinSuscripcion, () => true, () => false);

  useEffect(() => {
    if (!abierta) return;
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && alCerrar();
    if (!soloConX) window.addEventListener("keydown", alTeclear);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", alTeclear);
      document.body.style.overflow = overflow;
    };
  }, [abierta, alCerrar, soloConX]);

  if (!enCliente) return null;
  return createPortal(
    <div className={`fixed inset-0 z-[60] lg:hidden ${abierta ? "" : "pointer-events-none"}`} aria-hidden={!abierta} inert={!abierta}>
      <div onClick={soloConX ? undefined : alCerrar} className={`absolute inset-0 bg-black/40 transition-opacity duration-300 ${abierta ? "opacity-100" : "opacity-0"}`} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={etiqueta}
        style={{ transform: abierta ? `translateY(${arrastre}px)` : "translateY(105%)" }}
        className={`absolute inset-x-0 bottom-0 flex flex-col ${completa ? "top-[calc(env(safe-area-inset-top)+1.25rem)]" : "max-h-[88dvh]"} rounded-t-[26px] bg-superficie pb-[max(env(safe-area-inset-bottom),12px)] shadow-[0_-12px_40px_-12px_rgba(23,20,17,0.35)] ${
          arrastre ? "" : "transition-transform duration-300 ease-[cubic-bezier(.2,.8,.2,1)]"
        }`}
      >
        {soloConX ? (
          <div className="flex shrink-0 items-center gap-2 pb-1 pl-4 pr-2 pt-2">
            <p className="min-w-0 flex-1 truncate font-condensed text-lg font-bold uppercase tracking-wide text-tinta">{titulo}</p>
            <button
              type="button"
              onClick={alCerrar}
              aria-label="Cerrar"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-gris transition active:scale-95"
            >
              <span className="grid h-8 w-8 place-items-center rounded-full bg-tinta/[0.06]">
                <IconX size={17} />
              </span>
            </button>
          </div>
        ) : (
          <div
            className="flex shrink-0 cursor-grab touch-none flex-col items-center pb-1 pt-2.5"
            onPointerDown={(e) => {
              inicio.current = e.clientY;
              (e.target as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => inicio.current !== null && setArrastre(Math.max(0, e.clientY - inicio.current))}
            onPointerUp={() => {
              if (arrastre > 90) alCerrar();
              inicio.current = null;
              setArrastre(0);
            }}
          >
            <span className="h-1.5 w-10 rounded-full bg-borde" />
            {titulo && <p className="mt-2.5 font-condensed text-lg font-bold uppercase tracking-wide text-tinta">{titulo}</p>}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-1">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
