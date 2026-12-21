import Link from "next/link";
import { cuantosPorEliminar } from "@/lib/contratos/retencion";
import { IconArrowRight, IconBuildingFactory2, IconCalendarEvent, IconFolder, IconPlus } from "@tabler/icons-react";
import { exigirAccesoApp } from "@/lib/contratos/autorizacion";
import { listarContratos } from "@/lib/contratos/contratos";
import { urlDelLogo } from "@/lib/contratos/contrato-actual";
import { BOTON_PRIMARIO } from "@/lib/estilos";
import { TARJETA } from "@/lib/contratos/estilos";
import { BOTON_MOVIL, ListaMovil, TarjetaMovil } from "@/components/movil/piezas";

export const dynamic = "force-dynamic";

function fecha(iso: string | null): string | null {
  if (!iso) return null;
  return new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );
}

/**
 * Los contratos: cada uno con sus documentos en SharePoint, su acreditación de personas y
 * vehículos, su logística y sus gastos de arranque. Es la entrada desde el menú.
 */
export default async function ContratosPage() {
  const usuario = await exigirAccesoApp("contratos");
  const contratos = await listarContratos();
  // Crear contratos es solo para administradores.
  const puedeCrear = usuario.rol === "admin";
  // Plazos de conservación (Ley 21.719): solo el administrador ve y confirma lo que se borra.
  const porEliminar = puedeCrear ? await cuantosPorEliminar() : 0;
  const avisoPorEliminar = porEliminar > 0 && (
    <Link href="/contratos/por-eliminar" className="flex items-center gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-4 py-2.5 text-sm text-tinta transition hover:border-amber-500/50">
      <span className="font-semibold">{porEliminar} {porEliminar === 1 ? "ficha cumplió" : "fichas cumplieron"} su plazo de conservación</span>
      <span className="text-gris">· revisar</span>
    </Link>
  );

  return (
    <div className="mx-auto max-w-6xl">
      {/* Celular: una acción a lo ancho y una tarjeta por contrato (nombre · cliente). */}
      <div className="space-y-5 lg:hidden">
        {puedeCrear && (
          <Link href="/contratos/nuevo" className={BOTON_MOVIL}>
            <IconPlus size={18} />
            Nuevo contrato
          </Link>
        )}
        {avisoPorEliminar}
        <ListMovilContratos contratos={contratos} />
      </div>

      <div className="max-lg:hidden">
      <span className="etiqueta-seccion">Contratos</span>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-condensed text-3xl font-bold uppercase leading-[0.95] tracking-tight text-tinta sm:text-4xl">
            Contratos
          </h1>
          <p className="mt-3 max-w-[60ch] text-sm leading-relaxed text-tinta/60 max-lg:hidden">
            Cada contrato tiene sus documentos en SharePoint (Core Pertec › CONTRATOS), la acreditación de
            personas y vehículos, la logística y los gastos de arranque.
          </p>
        </div>
        {puedeCrear && (
          <Link href="/contratos/nuevo" className={`${BOTON_PRIMARIO} inline-flex items-center gap-2 max-lg:min-h-11 max-lg:w-full max-lg:justify-center`}>
            <IconPlus size={16} />
            Nuevo contrato
          </Link>
        )}
      </div>

      {avisoPorEliminar && <div className="mt-6">{avisoPorEliminar}</div>}

      {contratos.length === 0 ? (
        <div className={`${TARJETA} mt-8 p-10 text-center`}>
          <IconFolder size={32} className="mx-auto text-gris-suave" />
          <p className="mt-3 text-sm font-semibold text-tinta">Todavía no hay contratos</p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-gris">
            {puedeCrear
              ? "Crea el primero: queda con su carpeta en SharePoint y todos los módulos listos para usar."
              : "Cuando un administrador cree uno, aparecerá acá."}
          </p>
        </div>
      ) : (
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {contratos.map((c) => (
            <li key={c.id}>
              <Link
                href={`/contratos/${c.slug}`}
                className={`${TARJETA} group flex h-full flex-col p-5 max-lg:p-4 transition hover:border-naranjo/50 ${
                  c.activo ? "" : "opacity-60"
                }`}
              >
                <div className="flex items-start gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-borde bg-superficie text-naranjo">
                    {urlDelLogo(c) ? (
                      // eslint-disable-next-line @next/next/no-img-element -- imagen chica servida por el propio core
                      <img src={urlDelLogo(c) as string} alt="" className="h-full w-full object-contain p-1" />
                    ) : (
                      <IconBuildingFactory2 size={22} />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-condensed text-lg font-bold leading-tight text-tinta [overflow-wrap:anywhere]">
                      {c.nombre}
                    </p>
                    {(c.cliente || c.numero) && (
                      <p className="mt-0.5 text-xs text-gris">
                        {[c.cliente, c.numero && `N.º ${c.numero}`].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-4 text-[11px] text-gris">
                  {c.fechaInicio && (
                    <span className="inline-flex items-center gap-1">
                      <IconCalendarEvent size={13} />
                      Inicio {fecha(c.fechaInicio)}
                    </span>
                  )}
                  {!c.carpetaItemId && <span className="font-semibold text-amber-700">Sin carpeta en SharePoint</span>}
                  {!c.activo && <span className="font-semibold">Cerrado</span>}
                  <span className="ml-auto inline-flex items-center gap-1 font-bold uppercase tracking-wide text-naranjo transition-[gap] group-hover:gap-2">
                    Entrar
                    <IconArrowRight size={13} />
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      </div>
    </div>
  );
}

function ListMovilContratos({ contratos }: { contratos: Awaited<ReturnType<typeof listarContratos>> }) {
  return (
    <ListaMovil vacio="Todavía no hay contratos.">
      {contratos.map((c) => (
        <TarjetaMovil
          key={c.id}
          href={`/contratos/${c.slug}`}
          apagada={!c.activo}
          icono={
            urlDelLogo(c) ? (
              // eslint-disable-next-line @next/next/no-img-element -- imagen chica servida por el propio core
              <img src={urlDelLogo(c) as string} alt="" className="h-full w-full rounded-xl bg-superficie object-contain p-1" />
            ) : (
              <IconBuildingFactory2 size={20} />
            )
          }
          titulo={c.nombre}
          estado={
            !c.activo ? (
              <span className="text-gris">Cerrado</span>
            ) : !c.carpetaItemId ? (
              <span className="text-amber-700">Sin carpeta</span>
            ) : undefined
          }
          meta={[c.cliente, c.fechaInicio && `inicio ${fecha(c.fechaInicio)}`].filter(Boolean).join(" · ") || undefined}
        />
      ))}
    </ListaMovil>
  );
}
