import Link from "next/link";
import {
  IconAlertTriangle,
  IconCircleCheck,
  IconPackageImport,
  IconRefreshAlert,
} from "@tabler/icons-react";
import IntroSeccion, { Pistas } from "@/components/inventario/IntroSeccion";
import { reporteReabastecimiento } from "@/lib/inventario";
import { formatearCantidad } from "@/lib/inventario-modelo";
import { TABLA_ESCRITORIO, TARJETA } from "@/lib/estilos";
import { BOTON_MOVIL, CifraMovil, ListaMovil, TarjetaMovil, TodoAlDia } from "@/components/movil/piezas";

export const dynamic = "force-dynamic";

export default async function ReabastecimientoPage() {
  const filas = await reporteReabastecimiento();

  const intro = (
    <div className="max-lg:hidden">
    <IntroSeccion compacto
      Icono={IconRefreshAlert}
      tono="bg-rose-500/10 text-rose-600"
      titulo="Reabastecimiento"
      bajada="Los productos que quedaron bajo su mínimo y cuánto pedir para volver al máximo."
      accion={
        filas.length > 0
          ? {
              href: "/inventario/operaciones/nueva?clase=recepcion",
              texto: "Registrar recepción",
              Icono: IconPackageImport,
            }
          : undefined
      }
    >
      <Pistas
        items={[
          "Un mínimo general para todos en Configuración (o uno propio en la ficha)",
          "Aquí ves qué falta",
          "Al llegar, regístralo como recepción",
        ]}
      />
    </IntroSeccion>
    </div>
  );

  if (filas.length === 0) {
    return (
      <div className="space-y-4">
        {intro}
        <TodoAlDia texto="Todo con stock suficiente. Nada bajo el mínimo." />
        <div
          className={`${TARJETA} flex flex-col items-center gap-2 p-10 text-center max-lg:hidden`}
        >
          <IconCircleCheck size={32} className="text-emerald-500" />
          <p className="text-sm font-semibold text-tinta">
            Todo con stock suficiente
          </p>
          <p className="text-sm text-gris max-lg:hidden">
            Ningún producto está bajo su mínimo. El mínimo general se define en
            Configuración; un producto puede tener uno propio en su ficha.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {intro}
      {/* ── Celular: cuántos faltan, recibir lo que llegó y la lista ── */}
      <div className="space-y-5 lg:hidden">
        <CifraMovil etiqueta="Por reponer" valor={filas.length} tono="text-rose-600" detalle={filas.length === 1 ? "producto bajo su mínimo" : "productos bajo su mínimo"} />
        <Link href="/inventario/operaciones/nueva?clase=recepcion" className={BOTON_MOVIL}>
          <IconPackageImport size={18} /> Registrar recepción
        </Link>
        <ListaMovil>
          {filas.map((f) => (
            <TarjetaMovil
              key={`${f.producto.id}-${f.ubicacion?.id ?? "general"}`}
              href={`/inventario/productos/${f.producto.id}`}
              titulo={f.producto.nombre}
              derecha={`+${formatearCantidad(f.sugerido)}`}
              estado={<span className="text-amber-700 dark:text-amber-300">Hay {formatearCantidad(f.disponible)}</span>}
              meta={`mín. ${formatearCantidad(f.minimo)} · ${f.ubicacion ? f.ubicacion.nombre : "todas las bodegas"}`}
            />
          ))}
        </ListaMovil>
      </div>
      <p className="flex items-center gap-2 text-sm text-amber-700 max-lg:hidden">
        <IconAlertTriangle size={18} /> {filas.length}{" "}
        {filas.length === 1 ? "producto necesita" : "productos necesitan"}{" "}
        reposición.
      </p>
      <div className={`${TARJETA} ${TABLA_ESCRITORIO} overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-borde text-left text-xs font-semibold uppercase tracking-wide text-gris">
                <th className="px-3 py-2">Producto</th>
                <th className="px-3 py-2">Ubicación</th>
                <th className="px-3 py-2 text-right">Disponible</th>
                <th className="px-3 py-2 text-right">Mínimo</th>
                <th className="px-3 py-2 text-right">Máximo</th>
                <th className="px-3 py-2 text-right">Reponer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borde">
              {filas.map((f) => (
                <tr
                  key={`${f.producto.id}-${f.ubicacion?.id ?? "general"}`}
                  className="transition hover:bg-borde/30"
                >
                  <td className="px-3 py-1.5">
                    <Link
                      href={`/inventario/productos/${f.producto.id}`}
                      className="font-semibold text-tinta hover:text-cian"
                    >
                      {f.producto.nombre}
                    </Link>
                  </td>
                  <td className="px-3 py-1.5 text-gris">{f.ubicacion ? f.ubicacion.nombre : <span>Todas las bodegas <span className="text-xs text-gris-suave">· mínimo general</span></span>}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums font-semibold text-amber-600">
                    {formatearCantidad(f.disponible)}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums text-gris">
                    {formatearCantidad(f.minimo)}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums text-gris">
                    {formatearCantidad(f.maximo)}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums font-bold text-tinta">
                    {formatearCantidad(f.sugerido)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
