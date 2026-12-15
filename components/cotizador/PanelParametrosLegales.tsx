import Link from "next/link";
import MasAcciones from "@/components/fin/MasAcciones";
import { LISTA_MOVIL, TABLA_ESCRITORIO, TARJETA_MOVIL } from "@/lib/estilos";
import type { ParametrosLegalesSet } from "@/lib/parametros-legales";
import { fechaCl } from "@/lib/cotizador/formato";
import BotonEliminar from "@/components/BotonEliminar";
import BotonActualizarIndicadores from "./BotonActualizarIndicadores";
import FormularioParametrosLegales from "./FormularioParametrosLegales";
import {
  crearSetParametrosAction,
  eliminarSetParametrosAction,
} from "@/app/(protegido)/cotizador/parametros/acciones";

export default function PanelParametrosLegales({
  sets,
  plantilla,
}: {
  sets: ParametrosLegalesSet[];
  plantilla: ParametrosLegalesSet | null;
}) {
  const hoy = new Date().toISOString().slice(0, 10);

  return (
    <div>
      <Link href="/cotizador" className="text-xs font-medium text-tinta/50 hover:text-naranjo max-lg:hidden">
        ← Cotizaciones
      </Link>

      {/* En el celular el título ya lo pone el encabezado fijo. */}
      <div className="mt-2 max-lg:hidden">
        <span className="etiqueta-seccion">Cotizador · Administración</span>
      </div>
      <h1 className="mt-2 font-condensed text-2xl font-bold uppercase text-tinta max-lg:hidden">
        Parámetros legales y tributarios
      </h1>
      <p className="mt-1 max-w-2xl text-sm text-tinta/60 max-lg:hidden">
        UF, UTM, tasas AFP/salud/cesantía y tramos de impuesto único que usa el motor de cálculo del
        Cotizador. Editables libremente y se pueden crear otros sets — cada cotización congela su propia copia
        al crearse, así una edición nunca cambia retroactivamente una cotización ya calculada.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-borde bg-crema/40 p-4 max-lg:mt-0 max-lg:border-0 max-lg:bg-transparent max-lg:p-0 max-lg:[&>*]:w-full">
        <div className="text-xs text-tinta/60 max-lg:hidden">
          UF y UTM del set vigente se actualizan solas todos los días a las 6:00 AM (Chile) desde
          mindicador.cl.
        </div>
        <div className="flex-1 max-lg:hidden" />
        <BotonActualizarIndicadores />
      </div>

      <details className="mt-4 rounded-xl border border-borde bg-white p-4">
        <summary className="cursor-pointer font-condensed text-sm font-bold uppercase text-tinta max-lg:flex max-lg:min-h-11 max-lg:items-center">
          + Nuevo set
        </summary>
        <div className="mt-4">
          {plantilla && (
            <p className="mb-4 text-xs text-tinta/50 max-lg:hidden">
              Prellenado con los valores del set vigente («{plantilla.nombre}») — ajuste lo que cambió.
            </p>
          )}
          <FormularioParametrosLegales
            accion={crearSetParametrosAction}
            valoresPorDefecto={plantilla ?? undefined}
            textoBoton="Crear set"
          />
        </div>
      </details>

      {/* Celular: una tarjeta por set; tocarla abre la edición y «Eliminar» queda en «⋯». */}
      <ul className={`mt-6 ${LISTA_MOVIL}`}>
        {sets.map((s) => (
          <li key={s.id} className={`${TARJETA_MOVIL} flex items-center gap-2`}>
            <Link href={`/cotizador/parametros/${s.id}`} className="block min-w-0 flex-1">
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0 truncate font-semibold text-tinta">{s.nombre}</span>
                {s.vigenteDesde <= hoy && (!plantilla || plantilla.id === s.id) && (
                  <span className="shrink-0 rounded-full bg-teal/10 px-2 py-0.5 text-[11px] font-semibold text-teal">Vigente</span>
                )}
              </span>
              <span className="mt-0.5 block truncate text-xs text-gris">
                Desde {fechaCl(s.vigenteDesde)} · UF {s.valores.uf.toLocaleString("es-CL")} · UTM {s.valores.utm.toLocaleString("es-CL")}
              </span>
            </Link>
            <MasAcciones>
              <BotonEliminar
                accion={eliminarSetParametrosAction}
                id={s.id}
                nombre={s.nombre}
                mensajeConfirmacion={`¿Eliminar el set "${s.nombre}"? Las cotizaciones que ya lo usaron no se ven afectadas.`}
              />
            </MasAcciones>
          </li>
        ))}
        {sets.length === 0 && <li className="px-4 py-6 text-center text-sm text-tinta/50">No hay sets de parámetros configurados.</li>}
      </ul>
      <div className={`mt-6 overflow-x-auto rounded-xl border border-borde bg-white ${TABLA_ESCRITORIO}`}>
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="border-b border-borde bg-crema/60 text-xs uppercase text-tinta/50">
            <tr>
              <th className="px-4 py-3">Nombre</th>
              <th className="px-4 py-3">Vigente desde</th>
              <th className="px-4 py-3 text-right">UF</th>
              <th className="px-4 py-3 text-right">UTM</th>
              <th className="px-4 py-3">Estado</th>
              <th className="px-4 py-3 text-right">Actualizado</th>
              <th className="px-4 py-3 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {sets.map((s) => {
              const esVigente = s.vigenteDesde <= hoy && (!plantilla || plantilla.id === s.id);
              return (
                <tr key={s.id} className="border-b border-borde last:border-0">
                  <td className="px-4 py-3 font-medium text-tinta">{s.nombre}</td>
                  <td className="px-4 py-3 text-tinta/60">{fechaCl(s.vigenteDesde)}</td>
                  <td className="px-4 py-3 text-right text-tinta/70">
                    {s.valores.uf.toLocaleString("es-CL")}
                  </td>
                  <td className="px-4 py-3 text-right text-tinta/70">
                    {s.valores.utm.toLocaleString("es-CL")}
                  </td>
                  <td className="px-4 py-3">
                    {esVigente && (
                      <span className="rounded-full bg-teal/10 px-2 py-0.5 text-[11px] font-semibold text-teal">
                        Vigente
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right text-tinta/50">{fechaCl(s.actualizadoEn)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-3">
                      <Link
                        href={`/cotizador/parametros/${s.id}`}
                        className="text-xs font-medium text-tinta/70 hover:text-naranjo"
                      >
                        Editar
                      </Link>
                      <BotonEliminar
                        accion={eliminarSetParametrosAction}
                        id={s.id}
                        mensajeConfirmacion={`¿Eliminar el set "${s.nombre}"? Las cotizaciones que ya lo usaron no se ven afectadas.`}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
            {sets.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-tinta/50">
                  No hay sets de parámetros configurados.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
