import { IconChevronRight } from "@tabler/icons-react";
import { ConVentana } from "@/components/fin/ui";

/**
 * La tarjeta del celular de Configuración (mismo aspecto que TarjetaMovil de components/movil/piezas): quién/qué
 * a la izquierda, el dato clave a la derecha y UNA línea gris. Toda la tarjeta abre su ventana de edición (no hay
 * página de detalle). Sin `children`, la tarjeta solo se lee. `pie`: como mucho el «⋯» (MasAcciones).
 */
export function TarjetaVentana({
  titulo,
  derecha,
  meta,
  estado,
  ventana,
  ancho,
  pie,
  apagada,
  children,
}: {
  titulo: React.ReactNode;
  derecha?: React.ReactNode;
  meta?: React.ReactNode;
  estado?: React.ReactNode;
  /** Título de la ventana que abre. */
  ventana?: string;
  ancho?: string;
  pie?: React.ReactNode;
  apagada?: boolean;
  children?: React.ReactNode;
}) {
  const cuerpo = (
    <span className="flex items-start gap-3">
      <span className="block min-w-0 flex-1">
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
      {children && !pie && <IconChevronRight size={18} className="mt-0.5 shrink-0 text-gris" aria-hidden />}
    </span>
  );
  return (
    <li className={`rounded-xl border border-borde bg-superficie ${apagada ? "opacity-55" : ""}`}>
      {children ? (
        <ConVentana boton={cuerpo} titulo={ventana ?? "Editar"} ancho={ancho} className="block w-full rounded-xl p-3.5 text-left active:bg-tinta/[0.03]">
          {children}
        </ConVentana>
      ) : (
        <div className="p-3.5">{cuerpo}</div>
      )}
      {pie && <div className="flex items-center justify-end gap-2 border-t border-borde px-3.5 py-2.5">{pie}</div>}
    </li>
  );
}

/** El título chico de un grupo en el celular («Cuentas», «Gastos»…). */
export function TituloMovil({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gris">{children}</h2>;
}
