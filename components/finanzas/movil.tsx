"use client";

import { IconChevronRight, IconSearch } from "@tabler/icons-react";

// Piezas del celular para las herramientas de Finanzas que filtran en el cliente (SII, Facturas
// históricas, Documentos IH-IL). Son las de components/movil/piezas.tsx con el mismo aspecto, pero
// con botones en vez de enlaces: aquí el filtro y el detalle viven en el estado, no en la URL.
// Todas son lg:hidden: en pantallas grandes no se ven.

/** Chips de filtro en una fila con scroll (como ChipsMovil), con botones. */
export function ChipsBotonMovil<T extends string>({
  opciones,
  valor,
  alElegir,
}: {
  opciones: { valor: T; texto: string; cantidad?: number }[];
  valor: T;
  alElegir: (v: T) => void;
}) {
  return (
    <div role="tablist" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:hidden">
      {opciones.map((o) => {
        const activo = o.valor === valor;
        return (
          <button
            key={o.valor}
            type="button"
            role="tab"
            aria-selected={activo}
            onClick={() => alElegir(o.valor)}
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

/** Un buscador a lo ancho, 48 px. */
export function BuscadorMovil({ valor, alCambiar, placeholder }: { valor: string; alCambiar: (v: string) => void; placeholder: string }) {
  return (
    <label className="relative block lg:hidden">
      <span className="sr-only">Buscar</span>
      <IconSearch size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gris" aria-hidden />
      <input
        type="search"
        value={valor}
        onChange={(e) => alCambiar(e.target.value)}
        placeholder={placeholder}
        className="min-h-12 w-full rounded-xl border border-borde bg-superficie py-2 pl-10 pr-3 text-[15px] text-tinta placeholder:text-gris-suave focus:border-naranjo focus:outline-none"
      />
    </label>
  );
}

/**
 * Tarjeta de lista (mismo aspecto que TarjetaMovil) que abre el detalle con un toque.
 * Arriba quién y el monto; abajo el estado (una palabra con color) y UN dato gris.
 */
export function TarjetaBotonMovil({
  titulo,
  derecha,
  meta,
  estado,
  alTocar,
}: {
  titulo: React.ReactNode;
  derecha?: React.ReactNode;
  meta?: React.ReactNode;
  estado?: React.ReactNode;
  alTocar: () => void;
}) {
  return (
    <li className="rounded-xl border border-borde bg-superficie">
      <button type="button" onClick={alTocar} className="block w-full p-3.5 text-left active:bg-tinta/[0.03]">
        <span className="flex items-start gap-3">
          <span className="min-w-0 flex-1">
            <span className="flex items-start justify-between gap-3">
              <span className="min-w-0 truncate text-[15px] font-semibold text-tinta">{titulo}</span>
              {derecha !== undefined && <span className="shrink-0 font-bold tabular-nums text-tinta">{derecha}</span>}
            </span>
            {(meta || estado) && (
              <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-gris">
                {estado && <span className="shrink-0 font-semibold">{estado}</span>}
                {estado && meta && <span aria-hidden>·</span>}
                {meta && <span className="min-w-0 truncate">{meta}</span>}
              </span>
            )}
          </span>
          <IconChevronRight size={18} className="mt-0.5 shrink-0 text-gris" aria-hidden />
        </span>
      </button>
    </li>
  );
}

/** Cabecera de un detalle en el celular: qué es (gris), quién, el monto grande y el estado. */
export function CabeceraDetalleMovil({ antetitulo, titulo, monto, estado }: { antetitulo: React.ReactNode; titulo: React.ReactNode; monto: React.ReactNode; estado?: React.ReactNode }) {
  return (
    <div className="pb-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-gris">{antetitulo}</p>
      <p className="mt-1 text-[17px] font-semibold leading-snug text-tinta">{titulo}</p>
      <p className="mt-2 font-condensed text-[2.1rem] font-bold leading-none tabular-nums text-tinta">{monto}</p>
      {estado && <p className="mt-2 text-sm font-semibold">{estado}</p>}
    </div>
  );
}
