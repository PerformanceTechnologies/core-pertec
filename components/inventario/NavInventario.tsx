"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePestanaALaVista } from "@/components/pestanas-a-la-vista";
import {
  IconAdjustmentsHorizontal,
  IconArrowsExchange,
  IconChartPie,
  IconCoin,
  IconLayoutDashboard,
  IconMapPin,
  IconPackage,
  IconRefreshAlert,
  IconSettings,
  IconTableImport,
  IconTruckDelivery,
  type Icon,
} from "@tabler/icons-react";

// El Tablero no va acá: es el botón junto al título «Inventario» (BotonTablero, abajo).
// `corta`: la etiqueta del chip en el celular (una palabra).
// `soloIcono`: en escritorio va solo el ícono (el nombre al pasar el mouse), así las pestañas caben en una línea.
const PESTANAS: { href: string; etiqueta: string; corta: string; Icono: Icon; exacto?: boolean; soloIcono?: boolean }[] = [
  { href: "/inventario/productos", etiqueta: "Productos", corta: "Productos", Icono: IconPackage },
  { href: "/inventario/operaciones", etiqueta: "Operaciones", corta: "Operaciones", Icono: IconArrowsExchange },
  { href: "/inventario/arriendos", etiqueta: "Arriendos", corta: "Arriendos", Icono: IconTruckDelivery },
  { href: "/inventario/ajustes", etiqueta: "Ajustes", corta: "Ajustes", Icono: IconAdjustmentsHorizontal },
  { href: "/inventario/reabastecimiento", etiqueta: "Reabastecimiento", corta: "Reponer", Icono: IconRefreshAlert },
  { href: "/inventario/valorizacion", etiqueta: "Valorización", corta: "Valor", Icono: IconChartPie },
  { href: "/inventario/rentabilidad", etiqueta: "Rentabilidad", corta: "Rentabilidad", Icono: IconCoin },
  { href: "/inventario/ubicaciones", etiqueta: "Ubicaciones", corta: "Bodegas", Icono: IconMapPin },
  { href: "/inventario/importar", etiqueta: "Carga masiva", corta: "Cargar Excel", Icono: IconTableImport, soloIcono: true },
  { href: "/inventario/configuracion", etiqueta: "Configuración", corta: "Configurar", Icono: IconSettings, soloIcono: true },
];

/** Celular: el Tablero va primero en la fila de chips (arriba no hay título del módulo). */
const CHIPS_MOVIL = [{ href: "/inventario/tablero", corta: "Hoy" }, ...PESTANAS.map(({ href, corta }) => ({ href, corta }))];

/** Las pestañas del módulo: una barra con íconos que se desplaza de lado en pantallas angostas. */
export default function NavInventario() {
  const ruta = usePathname();
  const fila = usePestanaALaVista<HTMLElement>(ruta);
  const filaMovil = usePestanaALaVista<HTMLElement>(ruta);
  // Fabricación es su propio submódulo en el menú lateral, no una pestaña de Stock y bodegas: ahí
  // estas pestañas no van.
  const enFabricacion = ruta.startsWith("/inventario/fabricacion");
  const activa = (href: string, exacto?: boolean) => (exacto ? ruta === href : ruta === href || ruta.startsWith(href + "/"));

  if (enFabricacion) return null;

  return (
    <>
    {/* Celular: chips cortos en una fila con scroll, sin íconos. */}
    <nav ref={filaMovil} aria-label="Secciones" className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:hidden">
      {CHIPS_MOVIL.map(({ href, corta }) => {
        const on = activa(href);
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
    <nav ref={fila} className="desliza mb-6 -mx-1 overflow-x-auto px-1 pb-1 max-lg:hidden">
      <div className="inline-flex min-w-full gap-1 rounded-2xl border border-borde bg-superficie p-1 shadow-[0_1px_2px_rgba(23,20,17,0.04)]">
        {PESTANAS.map(({ href, etiqueta, Icono, exacto, soloIcono }) => {
          const on = activa(href, exacto);
          return (
            <Link
              key={href}
              href={href}
              aria-current={on ? "page" : undefined}
              title={soloIcono ? etiqueta : undefined}
              className={`${soloIcono ? "ml-auto [&+a]:ml-0" : ""} inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] max-lg:min-h-11 font-semibold transition ${
                on ? "bg-naranjo text-white shadow-sm" : "text-gris hover:bg-tinta/[0.04] hover:text-tinta"
              }`}
            >
              <Icono size={16} stroke={1.75} />
              {soloIcono ? <span className="sr-only">{etiqueta}</span> : etiqueta}
            </Link>
          );
        })}
      </div>
    </nav>
    </>
  );
}

/** «Tablero», arriba junto al título del módulo (fuera de la fila de pestañas). */
export function BotonTablero() {
  const ruta = usePathname();
  if (ruta.startsWith("/inventario/fabricacion")) return null;
  const on = ruta === "/inventario/tablero";
  return (
    <Link
      href="/inventario/tablero"
      aria-current={on ? "page" : undefined}
      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-bold transition ${
        on ? "bg-naranjo text-white shadow-sm" : "border border-naranjo/40 bg-naranjo/10 text-naranjo hover:bg-naranjo hover:text-white"
      }`}
    >
      <IconLayoutDashboard size={16} stroke={2} />
      Tablero
    </Link>
  );
}
