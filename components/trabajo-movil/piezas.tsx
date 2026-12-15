import { IconChevronRight } from "@tabler/icons-react";
import { TARJETA } from "@/lib/estilos";

// Piezas del celular para el «trabajo diario» (Tareas, Proyectos, Rendir gastos, Mi Día, Muro) que
// no están en components/movil/piezas.tsx porque necesitan un toque (onClick) en vez de un enlace.
// Se ven igual que las de allá: misma tarjeta, mismo número grande, mismos chips. Sin estado propio;
// todas son lg:hidden (el escritorio no cambia).

/** Igual que FilaPendiente, pero es un botón (filtra o abre algo en la misma pantalla). */
export function PendienteBoton({ cantidad, texto, onClick, tono = "naranjo" }: { cantidad: number | string; texto: string; onClick?: () => void; tono?: "naranjo" | "alerta" | "info" }) {
  const color = tono === "alerta" ? "bg-alerta/10 text-alerta" : tono === "info" ? "bg-info/10 text-info" : "bg-naranjo/10 text-naranjo";
  return (
    <button type="button" onClick={onClick} className={`${TARJETA} flex min-h-16 w-full items-center gap-4 px-4 py-3 text-left transition active:scale-[.99] lg:hidden`}>
      <span className={`grid size-12 shrink-0 place-items-center rounded-2xl font-condensed text-2xl font-bold tabular-nums ${color}`}>{cantidad}</span>
      <span className="min-w-0 flex-1 text-[15px] font-semibold leading-snug text-tinta">{texto}</span>
      <IconChevronRight size={20} className="shrink-0 text-gris" aria-hidden />
    </button>
  );
}

/**
 * Igual que TarjetaMovil, pero toda la tarjeta es un botón. `marca`: lo que va a la izquierda (un punto
 * de color, un casillero). `accion`: un botón chico a la derecha (el «⋯»), fuera del botón principal.
 */
export function TarjetaBoton({
  titulo,
  derecha,
  meta,
  estado,
  onClick,
  marca,
  accion,
  apagada,
  tachada,
}: {
  titulo: React.ReactNode;
  derecha?: React.ReactNode;
  meta?: React.ReactNode;
  estado?: React.ReactNode;
  onClick: () => void;
  marca?: React.ReactNode;
  accion?: React.ReactNode;
  apagada?: boolean;
  tachada?: boolean;
}) {
  return (
    <li className={`flex items-stretch rounded-xl border border-borde bg-superficie ${apagada ? "opacity-60" : ""}`}>
      <button type="button" onClick={onClick} className="flex min-h-14 min-w-0 flex-1 items-start gap-3 rounded-xl p-3.5 text-left active:bg-tinta/[0.03]">
        {marca && <span className="mt-1 shrink-0">{marca}</span>}
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-3">
            <span className={`min-w-0 truncate text-[15px] font-semibold ${tachada ? "text-gris line-through decoration-gris/50" : "text-tinta"}`}>{titulo}</span>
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
        {!accion && <IconChevronRight size={18} className="mt-0.5 shrink-0 text-gris" aria-hidden />}
      </button>
      {accion && <span className="flex shrink-0 items-center pr-1.5">{accion}</span>}
    </li>
  );
}

/** Chips de una sola elección (estado local, no enlaces): la columna del tablero, el filtro de una lista. */
export function SegmentosMovil<T extends string>({ opciones, actual, alElegir }: { opciones: { clave: T; texto: string; cantidad?: number }[]; actual: T; alElegir: (c: T) => void }) {
  return (
    <div role="tablist" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:hidden">
      {opciones.map((o) => {
        const on = o.clave === actual;
        return (
          <button
            key={o.clave}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => alElegir(o.clave)}
            className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition ${on ? "bg-tinta text-crema" : "bg-tinta/[0.06] text-tinta/75"}`}
          >
            {o.texto}
            {o.cantidad !== undefined && <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${on ? "bg-crema/20" : "bg-tinta/10"}`}>{o.cantidad}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** El título de un grupo dentro de una lista del celular («Hoy», «Esta semana»…). */
export function GrupoMovil({ titulo, cantidad, tono = "text-gris", children }: { titulo: string; cantidad?: number; tono?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 lg:hidden">
      <h3 className={`flex items-center gap-2 px-1 text-xs font-bold uppercase tracking-wide ${tono}`}>
        {titulo}
        {cantidad !== undefined && <span className="tabular-nums opacity-70">{cantidad}</span>}
      </h3>
      <ul className="space-y-2">{children}</ul>
    </section>
  );
}

/** Arriba de un detalle en el celular: el nombre y, debajo, el estado como una palabra con color. */
export function CabeceraMovil({ titulo, estado, meta, extra }: { titulo: React.ReactNode; estado?: React.ReactNode; meta?: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <header className="flex items-start gap-3 lg:hidden">
      <div className="min-w-0 flex-1">
        <h1 className="text-xl font-bold leading-tight tracking-tight text-tinta">{titulo}</h1>
        {(estado || meta) && (
          <p className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-gris">
            {estado && <span className="shrink-0 font-semibold">{estado}</span>}
            {estado && meta && <span aria-hidden>·</span>}
            {meta && <span className="min-w-0 truncate">{meta}</span>}
          </p>
        )}
      </div>
      {extra}
    </header>
  );
}

/** Ítem de una hoja de opciones del celular: fila grande, ícono gris y texto. */
export const ITEM_HOJA =
  "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-medium text-tinta transition active:bg-tinta/[0.05] disabled:opacity-50";
