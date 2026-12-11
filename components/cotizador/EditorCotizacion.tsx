"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import type { CotizacionCompleta } from "@/lib/cotizador";
import type { QuotationInput } from "@/lib/cotizador/motor/types";
import type { CatalogoCargo } from "@/lib/cotizador/catalogo-cargos-tipos";
import type { EmpresaIdentidad } from "@/lib/cotizador/empresas";
import { puedeEnCotizador, type RolCotizador } from "@/lib/permisos-cotizador";
import { marcarEmitidaAction, crearNuevaVersionAction } from "@/app/(protegido)/cotizador/acciones";
import { useEditorCotizacion } from "./useEditorCotizacion";
import ParametrosTab from "./tabs/ParametrosTab";
import DotacionTab from "./tabs/DotacionTab";
import AlimentacionTab from "./tabs/AlimentacionTab";
import CostosTab from "./tabs/CostosTab";
import ResumenTab from "./tabs/ResumenTab";
import EcoTab from "./tabs/EcoTab";

type QuoteTab = "parametros" | "dotacion" | "alimentacion" | "costos" | "resumen" | "eco";

const TABS: { key: QuoteTab; label: string }[] = [
  { key: "parametros", label: "Parámetros del proyecto" },
  { key: "dotacion", label: "Dotación y Remuneraciones" },
  { key: "alimentacion", label: "Alimentación" },
  { key: "costos", label: "Costos" },
  { key: "resumen", label: "Resumen y Márgenes" },
  { key: "eco", label: "Propuesta ECO" },
];

const ESTADO_GUARDADO: Record<string, string> = {
  idle: "text-tinta/40",
  saving: "text-naranjo",
  saved: "text-teal",
  error: "text-red-600",
};
const ETIQUETA_GUARDADO: Record<string, string> = {
  idle: "Sin cambios",
  saving: "Guardando…",
  saved: "Guardado",
  error: "Error al guardar",
};

export default function EditorCotizacion({
  cotizacion,
  rol,
  catalogoCargos,
  preparadoPor,
  empresa,
}: {
  // Estrechada a la entrada del motor: las obras van a EditorObra.
  cotizacion: CotizacionCompleta & { input: QuotationInput };
  rol: RolCotizador;
  catalogoCargos: CatalogoCargo[];
  preparadoPor: { nombre: string; correo: string };
  empresa: EmpresaIdentidad | null;
}) {
  const [tab, setTab] = useState<QuoteTab>("parametros");
  const [pendiente, iniciarTransicion] = useTransition();

  const puedeEditar = puedeEnCotizador(rol, "editar_cotizacion");
  const puedeMarcarEmitida = puedeEnCotizador(rol, "marcar_emitida");
  const puedeCrearNuevaVersion = puedeEnCotizador(rol, "crear_nueva_version");

  const { quotation, result, update, saveState, disabled } = useEditorCotizacion(cotizacion, puedeEditar);

  return (
    <div>
      <Link href="/cotizador" className="text-xs font-medium text-tinta/50 hover:text-naranjo max-lg:inline-flex max-lg:min-h-11 max-lg:items-center">
        ← Cotizaciones
      </Link>

      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-condensed text-2xl font-bold uppercase text-tinta max-lg:w-full max-lg:text-xl max-lg:[overflow-wrap:anywhere]">{cotizacion.nombre}</h1>
        <span className="rounded-full bg-naranjo/10 px-2 py-0.5 text-[11px] font-semibold text-naranjo">
          {cotizacion.empresa}
        </span>
        <span className="rounded-full bg-gris/10 px-2 py-0.5 text-[11px] font-semibold uppercase text-gris">
          {quotation.tipoServicio === "spot" ? "SPOT" : "Permanente"}
        </span>
        <span className="rounded-full border border-borde px-2 py-0.5 text-[11px] font-semibold text-tinta/70">
          {cotizacion.rev}
        </span>
        {cotizacion.esDemo && (
          <span className="rounded-full border border-naranjo/40 bg-naranjo/10 px-2 py-0.5 text-[11px] font-bold uppercase text-naranjo">
            Ejemplo
          </span>
        )}
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            cotizacion.emitida ? "bg-teal/10 text-teal" : "bg-gris/10 text-gris"
          }`}
        >
          {cotizacion.emitida ? "Emitida" : "Borrador"}
        </span>
        {!puedeEditar && (
          <span className="rounded-full bg-gris/10 px-2 py-0.5 text-[11px] font-semibold uppercase text-gris">
            Solo lectura
          </span>
        )}
        {puedeEditar && (
          <span className={`flex items-center gap-1.5 text-[11px] font-medium ${ESTADO_GUARDADO[saveState]}`}>
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {ETIQUETA_GUARDADO[saveState]}
          </span>
        )}
        <div className="flex-1 max-lg:hidden" />
        {!cotizacion.emitida && puedeMarcarEmitida && (
          <button
            type="button"
            disabled={pendiente}
            onClick={() => iniciarTransicion(() => marcarEmitidaAction(cotizacion.id))}
            className="rounded-md bg-naranjo px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white transition hover:bg-naranjo-suave disabled:opacity-50 max-lg:min-h-11 max-lg:w-full"
          >
            Marcar como emitida
          </button>
        )}
        {cotizacion.emitida && puedeCrearNuevaVersion && (
          <button
            type="button"
            disabled={pendiente}
            onClick={() => iniciarTransicion(() => crearNuevaVersionAction(cotizacion.id))}
            className="rounded-md border border-borde px-4 py-2 text-xs font-semibold uppercase tracking-wide text-tinta transition hover:border-naranjo/50 disabled:opacity-50 max-lg:min-h-11 max-lg:w-full"
          >
            Crear nueva versión
          </button>
        )}
      </div>

      <div className="mt-1 text-sm text-tinta/60 max-lg:text-xs">
        {cotizacion.cliente ?? "Sin cliente"} · {cotizacion.faena ?? "Sin faena"} · duración{" "}
        {quotation.duracionMeses} {quotation.duracionMeses === 1 ? "mes" : "meses"} · {quotation.diasServicio}{" "}
        días de servicio · parámetros legales vigencia {cotizacion.parametrosSnapshot.vigenteDesde}
      </div>

      {cotizacion.esDemo && (
        <div className="mt-4 rounded-xl border border-naranjo/30 bg-naranjo/5 px-4 py-3 text-sm text-tinta/80">
          <b className="text-naranjo">Cotización de ejemplo.</b> Las cifras cargadas son ilustrativas, para
          mostrar cómo funciona el Cotizador — <b>no corresponden a ningún documento real</b>, así que no
          sirven para contrastarlas contra un Excel. Para validar el motor de cálculo, cree una cotización
          nueva con los datos reales del proyecto.
        </div>
      )}

      {cotizacion.emitida && (
        <div className="mt-4 rounded-xl bg-tinta px-4 py-3 text-sm text-white">
          Cotización <b>emitida</b> — solo lectura. Snapshot de parámetros congelado al{" "}
          {cotizacion.parametrosSnapshot.vigenteDesde}. Para modificar, cree una nueva versión.
        </div>
      )}
      {!cotizacion.emitida && !puedeEditar && (
        <div className="mt-4 rounded-xl bg-tinta px-4 py-3 text-sm text-white">
          Solo lectura — su rol dentro del Cotizador no permite editar cotizaciones.
        </div>
      )}

      {/* Celular: pestañas en una fila con scroll lateral. */}
      <div className="mt-5 flex flex-wrap gap-0.5 border-b-2 border-tinta max-lg:-mx-4 max-lg:mt-4 max-lg:flex-nowrap max-lg:overflow-x-auto max-lg:px-4 max-lg:[scrollbar-width:none]">
        {TABS.map((t) => {
          const activo = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`whitespace-nowrap rounded-t-md px-4 py-2.5 text-xs font-semibold uppercase tracking-wide transition max-lg:min-h-11 max-lg:shrink-0 ${
                activo ? "bg-tinta text-white" : "text-tinta/60 hover:bg-crema"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === "parametros" && (
        <ParametrosTab cotizacion={cotizacion} quotation={quotation} update={update} disabled={disabled} />
      )}
      {tab === "dotacion" && (
        <DotacionTab
          quotation={quotation}
          result={result}
          update={update}
          disabled={disabled}
          catalogoCargos={catalogoCargos}
        />
      )}
      {tab === "alimentacion" && (
        <AlimentacionTab quotation={quotation} result={result} update={update} disabled={disabled} />
      )}
      {tab === "costos" && (
        <CostosTab
          quotation={quotation}
          result={result}
          update={update}
          disabled={disabled}
          uf={cotizacion.parametrosSnapshot.uf}
        />
      )}
      {tab === "resumen" && (
        <ResumenTab quotation={quotation} result={result} update={update} disabled={disabled} />
      )}
      {tab === "eco" && (
        <EcoTab cotizacion={cotizacion} result={result} preparadoPor={preparadoPor} empresa={empresa} />
      )}
    </div>
  );
}
