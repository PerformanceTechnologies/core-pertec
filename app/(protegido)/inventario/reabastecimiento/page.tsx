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
import { LISTA_MOVIL, TABLA_ESCRITORIO, TARJETA, TARJETA_MOVIL } from "@/lib/estilos";

export const dynamic = "force-dynamic";

export default async function ReabastecimientoPage() {
  const filas = await reporteReabastecimiento();

  const intro = (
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
  );

  if (filas.length === 0) {
    return (
      <div className="space-y-4">
        {intro}
        <div
          className={`${TARJETA} flex flex-col items-center gap-2 p-10 text-center`}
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
      <p className="flex items-center gap-2 text-sm text-amber-700">
        <IconAlertTriangle size={18} /> {filas.length}{" "}
        {filas.length === 1 ? "producto necesita" : "productos necesitan"}{" "}
        reposición.
      </p>
      {/* Celular: una tarjeta por producto; a la derecha cuánto reponer. */}
      <ul className={LISTA_MOVIL}>
        {filas.map((f) => (
          <li key={`${f.producto.id}-${f.ubicacion?.id ?? "general"}`}>
            <Link href={`/inventario/productos/${f.producto.id}`} className={TARJETA_MOVIL}>
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0 truncate font-semibold text-tinta">{f.producto.nombre}</span>
                <span className="shrink-0 font-bold tabular-nums text-tinta">+{formatearCantidad(f.sugerido)}</span>
              </span>
              <span className="mt-0.5 block truncate text-xs text-gris">
                {f.ubicacion ? f.ubicacion.nombre : "Todas las bodegas"} · hay <b className="font-semibold text-amber-600">{formatearCantidad(f.disponible)}</b> · mín. {formatearCantidad(f.minimo)} · máx. {formatearCantidad(f.maximo)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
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
