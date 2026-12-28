"use client";

import { IconChevronRight, IconExternalLink } from "@tabler/icons-react";

// Piezas del celular propias de Página web. Las de components/movil/piezas.tsx abren con un enlace;
// aquí cada registro se edita en una ventana, así que la tarjeta y los filtros son botones.
// Todas son lg:hidden: en pantalla grande no se ven.

/** Chips de filtro en una fila deslizable, con el mismo aspecto que ChipsMovil, pero con estado local. */
export function ChipsBoton<T extends string>({ opciones, valor, alCambiar }: { opciones: { valor: T; texto: string; cantidad?: number }[]; valor: T; alCambiar: (v: T) => void }) {
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:hidden" role="group">
      {opciones.map((o) => {
        const activo = o.valor === valor;
        return (
          <button
            key={o.valor}
            type="button"
            onClick={() => alCambiar(o.valor)}
            aria-pressed={activo}
            className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition ${activo ? "bg-tinta text-crema" : "bg-tinta/[0.06] text-tinta/75"}`}
          >
            {o.texto}
            {o.cantidad ? <span className={`rounded-full px-1.5 text-[11px] ${activo ? "bg-crema/20" : "bg-naranjo text-white"}`}>{o.cantidad}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/** Una tarjeta de lista (como TarjetaMovil) que abre la ventana de edición al tocarla. */
export function TarjetaBoton({
  titulo,
  derecha,
  meta,
  estado,
  miniatura,
  apagada,
  alAbrir,
}: {
  titulo: React.ReactNode;
  derecha?: React.ReactNode;
  meta?: React.ReactNode;
  estado?: React.ReactNode;
  miniatura?: React.ReactNode;
  apagada?: boolean;
  alAbrir: () => void;
}) {
  return (
    <li className={`rounded-xl border border-borde bg-superficie ${apagada ? "opacity-55" : ""}`}>
      <button type="button" onClick={alAbrir} className="flex w-full items-center gap-3 p-3.5 text-left active:bg-tinta/[0.03]">
        {miniatura && <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-crema text-gris-suave">{miniatura}</span>}
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-3">
            <span className="min-w-0 line-clamp-2 text-[15px] font-semibold leading-snug text-tinta [overflow-wrap:anywhere]">{titulo}</span>
            {derecha !== undefined && <span className="shrink-0 text-xs font-semibold tabular-nums text-gris">{derecha}</span>}
          </span>
          {(meta || estado) && (
            <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-gris">
              {estado && <span className="shrink-0 font-semibold">{estado}</span>}
              {estado && meta && <span aria-hidden>·</span>}
              {meta && <span className="min-w-0 truncate">{meta}</span>}
            </span>
          )}
        </span>
        <IconChevronRight size={18} className="shrink-0 text-gris" aria-hidden />
      </button>
    </li>
  );
}

/** «Ver pertec.cl», para dentro de «Opciones». */
export function EnlaceSitio() {
  return (
    <a href="https://pertec.cl" target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-tinta hover:bg-tinta/[0.05]">
      <IconExternalLink size={17} aria-hidden /> Ver pertec.cl
    </a>
  );
}
