"use client";

import { useEffect, useRef, useState } from "react";
import { IconBell } from "@tabler/icons-react";
import type { Empresa } from "@/lib/empresas-modelo";
import { ListaNotificaciones, descartarTodas, useNotificaciones } from "@/components/movil/notificaciones";

/**
 * La campana de la barra superior, a la izquierda de Mi Día: un número con lo pendiente y un panel
 * con las notificaciones de los módulos que esta persona ve y sus avisos personales (Tareas).
 * Abrir el panel NO las marca: cada una desaparece cuando se abre (o con «Marcar todas como leídas»).
 * Los datos y la lista son los mismos de la Bandeja del celular (components/movil/notificaciones).
 */
export default function BuzonNotificaciones({ activa = null, empresas = [] }: { activa?: Empresa | null; empresas?: Empresa[] }) {
  const [abierto, setAbierto] = useState(false);
  const notis = useNotificaciones(activa?.id);
  const noLeidas = notis?.length ?? 0;
  const contenedor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const alClic = (e: MouseEvent) => {
      if (contenedor.current && !contenedor.current.contains(e.target as Node)) setAbierto(false);
    };
    const alEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAbierto(false);
    };
    document.addEventListener("mousedown", alClic);
    document.addEventListener("keydown", alEscape);
    return () => {
      document.removeEventListener("mousedown", alClic);
      document.removeEventListener("keydown", alEscape);
    };
  }, [abierto]);

  const abrir = () => setAbierto((a) => !a);

  return (
    <div className="relative" ref={contenedor}>
      {/* Mismo dibujo que el botón de Mi Día (BarraSuperior): en pantallas angostas queda solo la campana. */}
      <button
        type="button"
        onClick={abrir}
        className={`flex h-[34px] w-[34px] items-center justify-center rounded-lg border text-sm font-medium transition ${
          abierto
            ? "border-naranjo/40 bg-naranjo/10 text-naranjo"
            : "border-borde bg-superficie text-tinta/75 hover:border-naranjo/40 hover:text-naranjo"
        }`}
        aria-label={noLeidas > 0 ? `Notificaciones (${noLeidas} sin leer)` : "Notificaciones"}
        aria-haspopup="true"
        aria-expanded={abierto}
        title="Notificaciones"
      >
        <span className="relative">
          <IconBell size={16} stroke={1.75} aria-hidden />
          {noLeidas > 0 && (
            <span className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
              {noLeidas > 9 ? "9+" : noLeidas}
            </span>
          )}
        </span>
      </button>

      {/* Se abre hacia ABAJO (la barra está arriba de la página). En pantallas angostas el botón no
          queda en el borde derecho, así que el panel se ancla a la ventana y no al botón: anclado al
          botón se saldría por la izquierda. */}
      {abierto && (
        <div className="fixed inset-x-3 top-[3.75rem] z-50 max-h-[calc(100dvh-9rem)] overflow-y-auto rounded-xl border border-borde bg-superficie shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80">
          <div className="flex items-center justify-between gap-2 border-b border-borde px-4 py-2.5">
            <span className="text-sm font-semibold text-tinta">Notificaciones</span>
            {notis && notis.length > 0 && (
              <button type="button" onClick={() => descartarTodas((notis ?? []).map((n) => n.id))} className="text-[11px] font-semibold text-gris transition hover:text-naranjo">
                Marcar todas como leídas
              </button>
            )}
          </div>
          <div className="max-h-[60vh] overflow-y-auto">
            <ListaNotificaciones notis={notis} activa={activa} empresas={empresas} alAbrir={() => setAbierto(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
