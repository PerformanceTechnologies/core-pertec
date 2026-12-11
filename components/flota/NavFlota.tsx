"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePestanaALaVista } from "@/components/pestanas-a-la-vista";
import {
  IconCar,
  IconChartBar,
  IconFileText,
  IconLayoutKanban,
  IconSettings,
  IconTool,
  type Icon,
} from "@tabler/icons-react";

const PESTANAS: { href: string; etiqueta: string; Icono: Icon; exacto?: boolean }[] = [
  { href: "/flota", etiqueta: "Tablero", Icono: IconLayoutKanban, exacto: true },
  { href: "/flota/vehiculos", etiqueta: "Vehículos", Icono: IconCar },
  { href: "/flota/servicios", etiqueta: "Servicios", Icono: IconTool },
  { href: "/flota/contratos", etiqueta: "Contratos", Icono: IconFileText },
  { href: "/flota/costos", etiqueta: "Costos", Icono: IconChartBar },
  { href: "/flota/configuracion", etiqueta: "Configuración", Icono: IconSettings },
];

/** Las pestañas del módulo, igual que las del Inventario. */
export default function NavFlota() {
  const ruta = usePathname();
  const fila = usePestanaALaVista<HTMLElement>(ruta);
  const activa = (href: string, exacto?: boolean) => (exacto ? ruta === href : ruta === href || ruta.startsWith(href + "/"));

  return (
    <nav ref={fila} className="desliza mb-6 -mx-1 overflow-x-auto px-1 pb-1 max-lg:mb-4 max-lg:[scrollbar-width:none]">
      <div className="inline-flex min-w-full gap-1 rounded-2xl border border-borde bg-superficie p-1 shadow-[0_1px_2px_rgba(23,20,17,0.04)]">
        {PESTANAS.map(({ href, etiqueta, Icono, exacto }) => {
          const on = activa(href, exacto);
          return (
            <Link
              key={href}
              href={href}
              aria-current={on ? "page" : undefined}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] max-lg:min-h-11 font-semibold transition ${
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
  );
}
