import Link from "next/link";
import { IconAdjustmentsHorizontal } from "@tabler/icons-react";
import IntroSeccion, { Pistas } from "@/components/inventario/IntroSeccion";
import FormularioAjuste from "@/components/inventario/FormularioAjuste";
import { ChipEstado } from "@/components/inventario/Visual";
import {
  listarProductosConStock,
  listarTransferencias,
  listarUbicaciones,
  mapaDeStock,
} from "@/lib/inventario";
import { TARJETA } from "@/lib/estilos";
import { ListaMovil, PlegableMovil, TarjetaMovil } from "@/components/movil/piezas";
import { PalabraEstado } from "@/components/inventario/Movil";

export const dynamic = "force-dynamic";

export default async function AjustesPage() {
  const [productos, ubicaciones, recientes, stock] = await Promise.all([
    listarProductosConStock(),
    listarUbicaciones(),
    listarTransferencias({ clase: "ajuste" }),
    mapaDeStock(),
  ]);
  const productosMin = productos
    .filter((p) => p.tipo !== "servicio")
    .map((p) => ({ id: p.id, nombre: p.nombre }));

  return (
    <div className="space-y-5">
      <div className="max-lg:hidden">
      <IntroSeccion compacto
        Icono={IconAdjustmentsHorizontal}
        tono="bg-amber-500/10 text-amber-600"
        titulo="Ajustes de inventario"
        bajada="¿Contaste y no cuadra con el sistema? Anota lo que hay físicamente y el Core corrige la diferencia."
      >
        <Pistas
          items={[
            "Elige producto y bodega",
            "Escribe lo que contaste",
            "Revisa la diferencia y aplica",
          ]}
        />
      </IntroSeccion>
      </div>
      <div className="grid gap-5 max-lg:gap-3 lg:grid-cols-2">
        <section className={`${TARJETA} p-5 max-lg:p-4`}>
          <h2 className="mb-4 text-sm font-bold text-tinta max-lg:mb-3 max-lg:text-[15px]">Nuevo conteo</h2>
          <p className="-mt-2 mb-3 text-xs text-gris lg:hidden">Anota lo que contaste; el sistema corrige la diferencia.</p>
          {productosMin.length === 0 ? (
            <p className="text-sm text-gris">Primero crea productos.</p>
          ) : (
            <FormularioAjuste
              productos={productosMin}
              ubicaciones={ubicaciones}
              stock={stock}
            />
          )}
        </section>

        {/* Celular: los ajustes recientes, plegados. */}
        <PlegableMovil titulo="Ajustes recientes" resumen={String(Math.min(recientes.length, 15))}>
          <ListaMovil vacio="Sin ajustes todavía.">
            {recientes.slice(0, 15).map((t) => (
              <TarjetaMovil
                key={t.id}
                href={`/inventario/operaciones/${t.id}`}
                titulo={<span className="font-mono">{t.referencia}</span>}
                estado={<PalabraEstado estado={t.estado} />}
                meta={new Date(t.creadoEn).toLocaleDateString("es-CL")}
              />
            ))}
          </ListaMovil>
        </PlegableMovil>
        <section className={`${TARJETA} overflow-hidden max-lg:hidden`}>
          <h2 className="border-b border-borde px-4 py-3 text-sm font-bold text-tinta">
            Ajustes recientes
          </h2>
          {recientes.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-gris">
              Sin ajustes todavía.
            </p>
          ) : (
            <ul className="divide-y divide-borde">
              {recientes.slice(0, 15).map((t) => (
                <li key={t.id}>
                  <Link
                    href={`/inventario/operaciones/${t.id}`}
                    className="flex max-lg:min-h-11 items-center gap-3 px-4 py-2.5 transition hover:bg-borde/30"
                  >
                    <span className="font-mono text-sm font-bold text-tinta">
                      {t.referencia}
                    </span>
                    <span className="flex-1 text-xs text-gris max-lg:min-w-0 max-lg:truncate">
                      {new Date(t.creadoEn).toLocaleString("es-CL")}
                    </span>
                    <ChipEstado estado={t.estado} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
