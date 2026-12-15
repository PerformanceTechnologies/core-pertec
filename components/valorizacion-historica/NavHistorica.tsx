"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePestanaALaVista } from "@/components/pestanas-a-la-vista";
import {
  IconBuildingStore,
  IconCalculator,
  IconCategory,
  IconFileInvoice,
  IconLayoutDashboard,
  IconListSearch,
  IconPackages,
  IconTableImport,
  type Icon,
} from "@tabler/icons-react";
import { RUTA_VH } from "@/lib/valorizacion-historica-modelo";

// `corta`: la etiqueta del chip en el celular (una palabra).
const PESTANAS: { href: string; etiqueta: string; corta: string; Icono: Icon; exacto?: boolean; soloAdmin?: boolean }[] = [
  { href: RUTA_VH, etiqueta: "Resumen", corta: "Resumen", Icono: IconLayoutDashboard, exacto: true },
  { href: `${RUTA_VH}/buscador`, etiqueta: "Buscador", corta: "Buscar", Icono: IconListSearch },
  { href: `${RUTA_VH}/catalogo`, etiqueta: "Catálogo y costos", corta: "Catálogo", Icono: IconPackages },
  { href: `${RUTA_VH}/documentos`, etiqueta: "Documentos", corta: "Documentos", Icono: IconFileInvoice },
  { href: `${RUTA_VH}/proveedores`, etiqueta: "Proveedores", corta: "Proveedores", Icono: IconBuildingStore },
  { href: `${RUTA_VH}/conteo`, etiqueta: "Valorizar conteo", corta: "Conteo", Icono: IconCalculator },
  { href: `${RUTA_VH}/control`, etiqueta: "Categorías y control", corta: "Control", Icono: IconCategory },
  { href: `${RUTA_VH}/importar`, etiqueta: "Cargar Excel", corta: "Excel", Icono: IconTableImport, soloAdmin: true },
];

/** Las pestañas del submódulo, como las del Inventario. El ítem y el proveedor cuentan como su lista. */
export default function NavHistorica({ esAdmin }: { esAdmin: boolean }) {
  const ruta = usePathname();
  const fila = usePestanaALaVista<HTMLElement>(ruta);
  const filaMovil = usePestanaALaVista<HTMLElement>(ruta);
  const activa = (href: string, exacto?: boolean) =>
    exacto ? ruta === href : ruta === href || ruta.startsWith(href + "/") || (href.endsWith("/catalogo") && ruta.startsWith(`${RUTA_VH}/item`));

  const visibles = PESTANAS.filter((p) => !p.soloAdmin || esAdmin);

  return (
    <>
    {/* Celular: chips cortos en una fila con scroll, sin íconos. */}
    <nav ref={filaMovil} aria-label="Secciones" className="relative -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:hidden">
      {visibles.map(({ href, corta, exacto }) => {
        const on = activa(href, exacto);
        return (
          <Link
            key={href}
            href={href}
            aria-current={on ? "page" : undefined}
            className={`flex min-h-10 shrink-0 items-center rounded-full px-4 text-sm font-semibold transition ${on ? "bg-tinta text-crema" : "bg-tinta/[0.06] text-tinta/75"}`}
          >
            {corta}
          </Link>
        );
      })}
    </nav>
    <nav ref={fila} className="desliza mb-6 -mx-1 overflow-x-auto px-1 pb-1 max-lg:hidden [scrollbar-width:none]">
      <div className="inline-flex min-w-full gap-1 rounded-2xl border border-borde bg-superficie p-1 shadow-[0_1px_2px_rgba(23,20,17,0.04)]">
        {visibles.map(({ href, etiqueta, Icono, exacto, soloAdmin }) => {
          const on = activa(href, exacto);
          return (
            <Link
              key={href}
              href={href}
              aria-current={on ? "page" : undefined}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] max-lg:min-h-11 font-semibold transition ${soloAdmin ? "ml-auto" : ""} ${
                on ? "bg-naranjo text-white shadow-sm" : "text-gris hover:bg-tinta/[0.04] hover:text-tinta"
              }`}
            >
              <Icono size={16} stroke={1.75} />
              {etiqueta}
            </Link>
          );
        })}
      </div>
    </nav>
    </>
  );
}
