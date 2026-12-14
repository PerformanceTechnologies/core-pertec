import Link from "next/link";
import { IconChecks, IconChevronDown, IconChevronRight } from "@tabler/icons-react";
import { TARJETA } from "@/lib/estilos";

// Piezas del celular (diseño «A · Dock + Rayo», criterio «brutalmente fácil»): las mismas en todos
// los módulos, para que cada pantalla se lea igual. Sin estado: sirven en servidor y en cliente.
// Ninguna se muestra en pantalla grande (lg:hidden), salvo que se pida con `tambienEscritorio`.
//
// Orden de una pantalla en el celular:
//   1. Lo pendiente (FilaPendiente) o la cifra que importa (CifraMovil): qué hay que hacer.
//   2. UNA acción principal a lo ancho (BOTON_MOVIL); lo demás en «Opciones» (MenuOpciones).
//   3. La lista: una TarjetaMovil por registro (quién/qué · monto/estado · un dato gris).
//   4. Lo secundario, plegado (PlegableMovil).

/** Botón principal del celular: a lo ancho, 48 px. */
export const BOTON_MOVIL =
  "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-naranjo px-4 text-[15px] font-semibold text-white transition active:scale-[.99] disabled:opacity-50";

/** Botón secundario del celular: a lo ancho, 48 px, con borde. */
export const BOTON_MOVIL_SEC =
  "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-borde bg-superficie px-4 text-[15px] font-semibold text-tinta transition active:scale-[.99] disabled:opacity-50";

const solo = (tambienEscritorio?: boolean) => (tambienEscritorio ? "" : "lg:hidden");

/** Un pendiente: número grande, qué es, y la flecha. Toda la fila lleva a resolverlo. */
export function FilaPendiente({ cantidad, texto, href, tono = "naranjo" }: { cantidad: number | string; texto: string; href: string; tono?: "naranjo" | "alerta" | "info" }) {
  const color = tono === "alerta" ? "bg-alerta/10 text-alerta" : tono === "info" ? "bg-info/10 text-info" : "bg-naranjo/10 text-naranjo";
  return (
    <Link href={href} className={`${TARJETA} flex min-h-16 items-center gap-4 px-4 py-3 transition active:scale-[.99]`}>
      <span className={`grid size-12 shrink-0 place-items-center rounded-2xl font-condensed text-2xl font-bold tabular-nums ${color}`}>{cantidad}</span>
      <span className="min-w-0 flex-1 text-[15px] font-semibold leading-snug text-tinta">{texto}</span>
      <IconChevronRight size={20} className="shrink-0 text-gris" aria-hidden />
    </Link>
  );
}

/** «Todo al día»: cuando no hay nada pendiente. */
export function TodoAlDia({ texto = "Todo al día. No hay nada pendiente aquí.", tambienEscritorio }: { texto?: string; tambienEscritorio?: boolean }) {
  return (
    <div className={`${TARJETA} flex items-center gap-3 p-5 ${solo(tambienEscritorio)}`}>
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-ok/12 text-ok"><IconChecks size={22} aria-hidden /></span>
      <p className="font-semibold text-tinta">{texto}</p>
    </div>
  );
}

/**
 * La cifra que importa de la pantalla, grande. Máximo una principal y dos secundarias: si hay
 * más indicadores, el resto va plegado o solo en escritorio.
 */
export function CifraMovil({
  etiqueta,
  valor,
  detalle,
  secundarias = [],
  tono = "",
  tambienEscritorio,
}: {
  etiqueta: string;
  valor: React.ReactNode;
  detalle?: React.ReactNode;
  secundarias?: { etiqueta: string; valor: React.ReactNode; tono?: string }[];
  tono?: string;
  tambienEscritorio?: boolean;
}) {
  return (
    <section className={`${TARJETA} p-4 ${solo(tambienEscritorio)}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-gris">{etiqueta}</p>
      <p className={`mt-1 font-condensed text-[2.1rem] font-bold leading-none tabular-nums ${tono || "text-tinta"}`}>{valor}</p>
      {detalle && <p className="mt-1.5 text-xs text-gris">{detalle}</p>}
      {secundarias.length > 0 && (
        <div className="mt-3 grid grid-cols-2 gap-3 border-t border-borde pt-3">
          {secundarias.slice(0, 2).map((s) => (
            <div key={s.etiqueta} className="min-w-0">
              <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-gris">{s.etiqueta}</p>
              <p className={`mt-0.5 truncate text-lg font-bold tabular-nums ${s.tono || "text-tinta"}`}>{s.valor}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * Una tarjeta de lista: en la primera línea quién/qué y, a la derecha, el monto o el dato clave;
 * abajo UN dato gris (fecha, vence, código). `estado`: una palabra con color. `href`: toda la
 * tarjeta abre el detalle. `pie`: como mucho una acción a la vista más el «⋯» (MasAcciones).
 */
export function TarjetaMovil({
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
          {derecha !== undefined && <span className="shrink-0 font-bold tabular-nums text-tinta">{derecha}</span>}
        </div>
        {(meta || estado) && (
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-gris">
            {estado && <span className="shrink-0 font-semibold">{estado}</span>}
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
        <Link href={href} className="block p-3.5 active:bg-tinta/[0.03]">
          {cuerpo}
        </Link>
      ) : (
        <div className="p-3.5">{cuerpo}</div>
      )}
      {pie && <div className="flex items-center justify-end gap-2 border-t border-borde px-3.5 py-2.5 empty:hidden">{pie}</div>}
    </li>
  );
}

/** La lista de tarjetas del celular (lg:hidden). Con `vacio` si no hay nada. */
export function ListaMovil({ children, vacio, tambienEscritorio }: { children: React.ReactNode; vacio?: React.ReactNode; tambienEscritorio?: boolean }) {
  const hay = Array.isArray(children) ? children.flat().some(Boolean) : Boolean(children);
  if (!hay && vacio) return <p className={`rounded-xl border border-dashed border-borde px-4 py-8 text-center text-sm text-gris ${solo(tambienEscritorio)}`}>{vacio}</p>;
  return <ul className={`space-y-2.5 ${solo(tambienEscritorio)}`}>{children}</ul>;
}

/** Lo secundario, plegado: un toque para verlo. Nativo (<details>), sin JavaScript. */
export function PlegableMovil({ titulo, resumen, children, abierto, tambienEscritorio }: { titulo: string; resumen?: React.ReactNode; children: React.ReactNode; abierto?: boolean; tambienEscritorio?: boolean }) {
  return (
    <details open={abierto} className={`group rounded-xl border border-borde bg-superficie ${solo(tambienEscritorio)}`}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 [&::-webkit-details-marker]:hidden">
        <span className="flex-1 text-[15px] font-semibold text-tinta">{titulo}</span>
        {resumen && <span className="text-xs text-gris">{resumen}</span>}
        <IconChevronDown size={18} className="shrink-0 text-gris transition group-open:rotate-180" aria-hidden />
      </summary>
      <div className="border-t border-borde p-4">{children}</div>
    </details>
  );
}

/** Pares dato–valor de un detalle, en filas (no grillas de 3 o 4 columnas). */
export function DatosMovil({ filas, tambienEscritorio }: { filas: [string, React.ReactNode][]; tambienEscritorio?: boolean }) {
  return (
    <dl className={`divide-y divide-borde rounded-xl border border-borde bg-superficie ${solo(tambienEscritorio)}`}>
      {filas
        .filter(([, v]) => v !== null && v !== undefined && v !== "" && v !== false)
        .map(([k, v]) => (
          <div key={k} className="flex min-h-11 items-center justify-between gap-4 px-4 py-2">
            <dt className="shrink-0 text-sm text-gris">{k}</dt>
            <dd className="min-w-0 text-right text-sm font-semibold text-tinta">{v}</dd>
          </div>
        ))}
    </dl>
  );
}

/** Chips de filtro en una fila con scroll (máx. 4–5; el resto, en «Opciones» o en una hoja). */
export function ChipsMovil({ opciones, tambienEscritorio }: { opciones: { href: string; texto: string; activo: boolean; cantidad?: number }[]; tambienEscritorio?: boolean }) {
  return (
    <nav className={`-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] ${solo(tambienEscritorio)}`}>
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
