import { IconChevronRight } from "@tabler/icons-react";
import Link from "@/components/contratos/Enlace";
import { TARJETA } from "@/lib/estilos";

// Las piezas del celular de components/movil/piezas.tsx, con el contrato puesto en los enlaces
// (Enlace convierte «/contratos/x» en «/contratos/<contrato>/x»). Mismo look, mismas medidas.
// Todas son lg:hidden: en pantalla grande no se ven.

/** El color de un estado de una palabra. */
export type TonoMovil = "ok" | "alerta" | "aviso" | "info" | "gris";

export const COLOR_TONO: Record<TonoMovil, string> = {
  ok: "text-emerald-700",
  alerta: "text-red-600",
  aviso: "text-amber-700",
  info: "text-azul",
  gris: "text-gris",
};

/** El estado como una palabra con color. */
export function EstadoMovil({ texto, tono }: { texto: string; tono: TonoMovil }) {
  return <span className={`font-semibold ${COLOR_TONO[tono]}`}>{texto}</span>;
}

/** Un pendiente: número grande, qué es, y la flecha. Toda la fila lleva a resolverlo. */
export function PendienteC({
  cantidad,
  texto,
  href,
  tono = "naranjo",
}: {
  cantidad: number | string;
  texto: string;
  href: string;
  tono?: "naranjo" | "alerta" | "info";
}) {
  const color = tono === "alerta" ? "bg-alerta/10 text-alerta" : tono === "info" ? "bg-info/10 text-info" : "bg-naranjo/10 text-naranjo";
  return (
    <Link href={href} className={`${TARJETA} flex min-h-16 items-center gap-4 px-4 py-3 transition active:scale-[.99] lg:hidden`}>
      <span className={`grid size-12 shrink-0 place-items-center rounded-2xl font-condensed text-2xl font-bold tabular-nums ${color}`}>{cantidad}</span>
      <span className="min-w-0 flex-1 text-[15px] font-semibold leading-snug text-tinta">{texto}</span>
      <IconChevronRight size={20} className="shrink-0 text-gris" aria-hidden />
    </Link>
  );
}

/**
 * Una tarjeta de lista (como TarjetaMovil): título + dato a la derecha, y abajo el estado en una
 * palabra y UN dato gris. Toda la tarjeta abre el detalle. `pie`: una acción + «⋯».
 */
export function TarjetaC({
  titulo,
  derecha,
  meta,
  estado,
  href,
  pie,
  apagada,
  icono,
}: {
  titulo: React.ReactNode;
  derecha?: React.ReactNode;
  meta?: React.ReactNode;
  estado?: React.ReactNode;
  href?: string;
  pie?: React.ReactNode;
  apagada?: boolean;
  icono?: React.ReactNode;
}) {
  const cuerpo = (
    <div className="flex items-start gap-3">
      {icono && <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-naranjo/10 text-naranjo">{icono}</span>}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 truncate text-[15px] font-semibold text-tinta">{titulo}</p>
          {derecha !== undefined && derecha !== null && <span className="shrink-0 font-bold tabular-nums text-tinta">{derecha}</span>}
        </div>
        {(meta || estado) && (
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-gris">
            {estado && <span className="shrink-0">{estado}</span>}
            {estado && meta && <span aria-hidden>·</span>}
            {meta && <span className="min-w-0 truncate">{meta}</span>}
          </p>
        )}
      </div>
      {href && !pie && <IconChevronRight size={18} className="mt-0.5 shrink-0 text-gris" aria-hidden />}
    </div>
  );
  return (
    <li className={`rounded-xl border border-borde bg-superficie ${apagada ? "opacity-55" : ""}`}>
      {href ? (
        <Link href={href} prefetch={false} className="block p-3.5 active:bg-tinta/[0.03]">
          {cuerpo}
        </Link>
      ) : (
        <div className="p-3.5">{cuerpo}</div>
      )}
      {pie && <div className="flex items-center justify-end gap-2 border-t border-borde px-3.5 py-2.5 empty:hidden">{pie}</div>}
    </li>
  );
}

/** Chips de filtro con botones (para listas que filtran en el navegador). */
export function ChipsBoton({ opciones }: { opciones: { clave: string; texto: string; activo: boolean; cantidad?: number; alTocar: () => void }[] }) {
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:hidden">
      {opciones.map((o) => (
        <button
          key={o.clave}
          type="button"
          onClick={o.alTocar}
          aria-pressed={o.activo}
          className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition ${o.activo ? "bg-tinta text-crema" : "bg-tinta/[0.06] text-tinta/75"}`}
        >
          {o.texto}
          {o.cantidad ? <span className={`rounded-full px-1.5 text-[11px] ${o.activo ? "bg-crema/20" : "bg-naranjo text-white"}`}>{o.cantidad}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** Chips con enlaces del contrato (pestañas de una ficha, filtros por URL). */
export function ChipsC({ opciones }: { opciones: { href: string; texto: string; activo: boolean; cantidad?: number }[] }) {
  return (
    <nav className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:hidden">
      {opciones.map((o) => (
        <Link
          key={o.href}
          href={o.href}
          aria-current={o.activo ? "page" : undefined}
          className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition ${o.activo ? "bg-tinta text-crema" : "bg-tinta/[0.06] text-tinta/75"}`}
        >
          {o.texto}
          {o.cantidad ? <span className={`rounded-full px-1.5 text-[11px] ${o.activo ? "bg-crema/20" : "bg-naranjo text-white"}`}>{o.cantidad}</span> : null}
        </Link>
      ))}
    </nav>
  );
}

/** Campo de búsqueda del celular: uno solo, a lo ancho. */
export const BUSCAR_MOVIL =
  "min-h-12 w-full rounded-xl border border-borde bg-superficie pl-10 pr-4 text-[15px] text-tinta placeholder:text-gris-suave focus:border-naranjo focus:outline-none";

/** Ítem de «Opciones» en el celular (hoja inferior). */
export const ITEM_OPCION =
  "flex min-h-12 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[15px] text-tinta transition hover:bg-tinta/[0.04]";
