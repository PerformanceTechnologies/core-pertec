// Piezas del celular propias de CRM (Leads, Cotizador, Ofertas). Complementan components/movil/piezas.tsx:
// lo que allá es un enlace, acá es un botón, para los filtros que viven en el estado de un componente cliente.
// Todo lg:hidden: el escritorio no las ve.

/** Chips de filtro en una fila con scroll, con el mismo aspecto que ChipsMovil pero con botones (estado local). */
export function ChipsBoton<T extends string>({ opciones, valor, alElegir }: { opciones: { clave: T; texto: string; cantidad?: number }[]; valor: T; alElegir: (clave: T) => void }) {
  return (
    <div role="tablist" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:hidden">
      {opciones.map((o) => {
        const activo = o.clave === valor;
        return (
          <button
            key={o.clave}
            type="button"
            role="tab"
            aria-selected={activo}
            onClick={() => alElegir(o.clave)}
            className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition ${activo ? "bg-tinta text-crema" : "bg-tinta/[0.06] text-tinta/75"}`}
          >
            {o.texto}
            {o.cantidad ? <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${activo ? "bg-crema/20" : "bg-tinta/10"}`}>{o.cantidad}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/** El estado como UNA palabra con color (para el `estado` de TarjetaMovil). */
export function Palabra({ texto, tono }: { texto: string; tono: "ok" | "alerta" | "aviso" | "info" | "gris" | "naranjo" }) {
  const color = { ok: "text-ok", alerta: "text-alerta", aviso: "text-aviso", info: "text-info", gris: "text-gris", naranjo: "text-naranjo" }[tono];
  return <span className={color}>{texto}</span>;
}

/** Buscador a lo ancho del celular. */
export function BuscadorMovil({ valor, alCambiar, placeholder }: { valor: string; alCambiar: (v: string) => void; placeholder: string }) {
  return (
    <input
      type="search"
      value={valor}
      onChange={(e) => alCambiar(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className="min-h-12 w-full rounded-xl border border-borde bg-superficie px-4 text-[15px] text-tinta outline-none placeholder:text-gris-suave focus:border-naranjo/50 lg:hidden"
    />
  );
}

/** Clase del botón principal fijo abajo, por encima de la barra del celular. */
export const BARRA_GUARDAR_MOVIL =
  "oculta-al-escribir fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 px-4 lg:hidden";
