import Link from "next/link";
import { IconArrowLeft, IconArrowRight, IconChartBar, IconExternalLink } from "@tabler/icons-react";
import { exigirAccesoApp } from "@/lib/contratos/autorizacion";
import { contratoActual, urlDelLogo } from "@/lib/contratos/contrato-actual";
import { tieneAccesoASharePoint } from "@/lib/contratos/graph-credenciales";
import { ContratoProvider } from "@/components/contratos/ContratoProvider";
import { PermisosDelUsuario } from "@/components/contratos/PermisosDelUsuario";
import LogoDelContrato from "@/components/contratos/LogoDelContrato";
import EditarContrato from "@/components/contratos/EditarContrato";
import BotonPrepararCarpetas from "@/components/contratos/BotonPrepararCarpetas";
import NavContratoMovil from "@/components/contratos/movil/NavContratoMovil";
import { ITEM_OPCION } from "@/components/contratos/movil/piezas";
import MenuOpciones from "@/components/MenuOpciones";

// Sin `dynamic = "force-dynamic"`: la página ya es dinámica por la sesión (cookies), y esa marca
// además apaga el caché de datos de Next (`fetchCache: force-no-store`), que es donde vive el caché
// compartido de la estructura de SharePoint (ver listarEstructura en lib/contratos/sharepoint.ts).
// Con la marca puesta, ese caché nunca se usaba.

/**
 * Un contrato: su logo y su nombre arriba, y todo lo de core-ih adentro. Sus módulos se recorren
 * desde la barra lateral: Contratos › <contrato> › Carpeta de arranque › …
 *
 * Pone dos cosas que los componentes traídos de core-ih necesitan: el contrato (para que sus
 * enlaces lleven a este contrato y no a otro) y el rol de quien mira (para esconder lo que no
 * puede hacer). El servidor sabe el contrato por la dirección (ver proxy.ts).
 */
export default async function LayoutDelContrato({ children }: { children: React.ReactNode }) {
  const [usuario, contrato] = await Promise.all([exigirAccesoApp("contratos"), contratoActual()]);
  const conectado = contrato.carpetaItemId ? true : await tieneAccesoASharePoint(usuario.correo);

  return (
    <ContratoProvider slug={contrato.slug}>
      <PermisosDelUsuario rol={usuario.rol}>
        <div className="mx-auto max-w-6xl">
          {/* Celular: el título y la flecha de volver los pone el shell. Aquí, el contrato en una
              línea, «Opciones» (editar, SharePoint) y las secciones como chips. */}
          <div className="space-y-3 lg:hidden">
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl border border-borde bg-superficie">
                {urlDelLogo(contrato) ? (
                  // eslint-disable-next-line @next/next/no-img-element -- imagen chica servida por el propio core
                  <img src={urlDelLogo(contrato) as string} alt="" className="h-full w-full object-contain p-1" />
                ) : (
                  <span className="font-condensed text-lg font-bold text-naranjo">{contrato.nombre.slice(0, 1)}</span>
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold text-tinta">{contrato.nombre}</p>
                {contrato.cliente && <p className="truncate text-xs text-gris">{contrato.cliente}</p>}
              </div>
              {(usuario.rol === "admin" || contrato.carpetaUrl) && (
                <MenuOpciones className="shrink-0">
                  {usuario.rol === "admin" && (
                    <EditarContrato
                      slug={contrato.slug}
                      claseBoton={ITEM_OPCION}
                      valores={{ nombre: contrato.nombre, cliente: contrato.cliente, numero: contrato.numero, carpeta: contrato.carpeta }}
                    />
                  )}
                  {contrato.carpetaUrl && (
                    <a href={contrato.carpetaUrl} target="_blank" rel="noreferrer" className={ITEM_OPCION}>
                      <IconExternalLink size={16} className="text-gris" />
                      Abrir carpeta en SharePoint
                    </a>
                  )}
                </MenuOpciones>
              )}
            </div>
            <NavContratoMovil slug={contrato.slug} />
          </div>

          <div className="max-lg:hidden">
          <Link
            href="/contratos"
            className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-gris transition hover:text-naranjo"
          >
            <IconArrowLeft size={14} />
            Contratos
          </Link>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 sm:gap-y-3">
            <div className="flex w-full min-w-0 flex-col gap-3 sm:w-auto sm:flex-1 sm:flex-row sm:items-center sm:gap-4">
              <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
              <LogoDelContrato
                slug={contrato.slug}
                url={urlDelLogo(contrato)}
                nombre={contrato.nombre}
                editable={usuario.rol === "admin"}
              />
              <div className="min-w-0 flex-1">
              <h1 className="font-condensed font-bold uppercase leading-[0.95] tracking-tight text-tinta [overflow-wrap:break-word] text-xl sm:text-3xl">
                {contrato.nombre}
              </h1>
              {(contrato.cliente || contrato.numero) && (
                <p className="mt-1 text-sm text-gris">
                  {[contrato.cliente, contrato.numero && `N.º ${contrato.numero}`].filter(Boolean).join(" · ")}
                </p>
              )}
              </div>
              </div>
              {/* El estado del contrato en una mirada: el Dashboard, que ya no está en el menú.
                  En el celular va en la línea de abajo, junto a editar y SharePoint. */}
              <BotonStatus slug={contrato.slug} className="max-sm:hidden" />
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:w-full">
            <BotonStatus slug={contrato.slug} className="sm:hidden" />
            {usuario.rol === "admin" && (
              <EditarContrato
                slug={contrato.slug}
                valores={{ nombre: contrato.nombre, cliente: contrato.cliente, numero: contrato.numero, carpeta: contrato.carpeta }}
              />
            )}
            {contrato.carpetaUrl && (
              <a
                href={contrato.carpetaUrl}
                target="_blank"
                rel="noreferrer"
                title="Carpeta en SharePoint"
                className="toque inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-gris transition hover:text-naranjo"
              >
                <span className="max-sm:hidden">Carpeta en </span>SharePoint
                <IconExternalLink size={14} />
              </a>
            )}
            </div>
          </div>
          </div>

          {!contrato.carpetaItemId && (
            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm font-semibold text-amber-700">Este contrato todavía no tiene su carpeta en SharePoint</p>
              <p className="mt-1 text-xs leading-relaxed text-amber-700/90 max-lg:hidden">
                Se crea en Core Pertec › CONTRATOS › {contrato.carpeta}, con la estructura de la plantilla.
                {conectado ? "" : " Primero conecta tu cuenta a SharePoint (más abajo)."}
              </p>
              {conectado && usuario.rol === "admin" && (
                <div className="mt-3">
                  <BotonPrepararCarpetas slug={contrato.slug} />
                </div>
              )}
            </div>
          )}

          <div className="mt-6 max-lg:mt-5">{children}</div>
        </div>
      </PermisosDelUsuario>
    </ContratoProvider>
  );
}

function BotonStatus({ slug, className = "" }: { slug: string; className?: string }) {
  return (
    <Link
      href={`/contratos/${slug}/dashboard`}
      className={`boton-status group inline-flex min-h-9 shrink-0 self-start sm:self-auto items-center gap-2 rounded-xl px-3 py-1.5 text-xs sm:min-h-10 sm:px-4 sm:py-2 font-bold uppercase tracking-wide text-white ${className}`}
    >
      <span className="flex h-6 w-6 items-center justify-center rounded-md bg-white/20">
        <IconChartBar size={14} />
      </span>
      Status general
      <IconArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
