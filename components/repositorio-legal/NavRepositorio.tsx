"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePestanaALaVista } from "@/components/pestanas-a-la-vista";
import { IconAlertTriangle, IconFiles, IconFolderQuestion, IconLayoutDashboard, IconWand, type Icon } from "@tabler/icons-react";

const PESTANAS: { href: string; etiqueta: string; Icono: Icon; exacto?: boolean; ayuda: string; soloAdmin?: boolean }[] = [
  { href: "/repositorio-legal", etiqueta: "Resumen", Icono: IconLayoutDashboard, exacto: true, ayuda: "La foto de hoy: documentos clave por sociedad, vencidos y lo que falta" },
  { href: "/repositorio-legal/documentos", etiqueta: "Documentos", Icono: IconFiles, ayuda: "Todos los documentos, con buscador y filtros" },
  { href: "/repositorio-legal/vencimientos", etiqueta: "Vencimientos", Icono: IconAlertTriangle, ayuda: "Lo vencido y lo por vencer, para renovarlo" },
  { href: "/repositorio-legal/por-revisar", etiqueta: "Por revisar", Icono: IconFolderQuestion, ayuda: "Lo que no es documentación legal o no se sabe de qué sociedad es" },
  { href: "/repositorio-legal/ordenar", etiqueta: "Ordenar", Icono: IconWand, ayuda: "Ordenar SharePoint por sociedad (solo administradores)", soloAdmin: true },
];

/** Las pestañas del módulo, igual que las de Flota e Inventario. */
export default function NavRepositorio({ esAdmin = false }: { esAdmin?: boolean }) {
  const ruta = usePathname();
  const fila = usePestanaALaVista<HTMLElement>(ruta);
  const activa = (href: string, exacto?: boolean) => (exacto ? ruta === href || ruta.startsWith(`${href}/sociedades`) : ruta === href || ruta.startsWith(href + "/"));
  const visibles = PESTANAS.filter((p) => !p.soloAdmin || esAdmin);
  return (
    <>
    {/* Celular: chips cortos en una fila con scroll. */}
    <nav className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:hidden">
      {visibles.map(({ href, etiqueta, exacto }) => {
        const on = activa(href, exacto);
        return (
          <Link
            key={href}
            href={href}
            aria-current={on ? "page" : undefined}
            className={`flex min-h-10 shrink-0 items-center rounded-full px-4 text-sm font-semibold transition ${on ? "bg-tinta text-crema" : "bg-tinta/[0.06] text-tinta/75"}`}
          >
            {etiqueta}
          </Link>
        );
      })}
    </nav>
    <nav ref={fila} className="desliza mb-6 -mx-1 overflow-x-auto px-1 pb-1 max-lg:hidden [scrollbar-width:none]">
      <div className="inline-flex min-w-full gap-1 rounded-2xl border border-borde bg-superficie p-1 shadow-[0_1px_2px_rgba(23,20,17,0.04)]">
        {PESTANAS.filter((p) => !p.soloAdmin || esAdmin).map(({ href, etiqueta, Icono, exacto, ayuda }) => {
          const on = activa(href, exacto);
          return (
            <Link key={href} href={href} title={ayuda} aria-current={on ? "page" : undefined} className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition max-lg:min-h-11 ${on ? "bg-naranjo text-white shadow-sm" : "text-gris hover:bg-tinta/[0.04] hover:text-tinta"}`}>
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
