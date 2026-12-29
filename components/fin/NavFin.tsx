"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePestanaALaVista } from "@/components/pestanas-a-la-vista";
import { DialogosFin } from "./dialogos";
import {
  IconBuildingBank,
  IconCalculator,
  IconChecklist,
  IconFolders,
  IconReceipt2,
  IconLayoutDashboard,
  IconReportMoney,
  IconSettings,
  IconShieldCheck,
  IconUserDollar,
  type Icon,
} from "@tabler/icons-react";

const BASE = "/gestion-financiera";
const PESTANAS: { href: string; etiqueta: string; corta?: string; Icono: Icon; exacto?: boolean; ayuda: string; soloAdmin?: boolean; soloRemuneraciones?: boolean }[] = [
  { href: BASE, etiqueta: "Resumen", Icono: IconLayoutDashboard, exacto: true, ayuda: "La foto de hoy: caja, lo que te deben, lo que debes y lo urgente" },
  { href: `${BASE}/gastos`, etiqueta: "Gastos", Icono: IconReportMoney, ayuda: "Cuánto se gastó, en qué proyecto y en qué categoría" },
  { href: `${BASE}/honorarios`, etiqueta: "Honorarios", Icono: IconReceipt2, ayuda: "Boletas de honorarios recibidas (solo administrador)", soloAdmin: true },
  { href: `${BASE}/tesoreria`, etiqueta: "Tesorería", Icono: IconBuildingBank, ayuda: "Banco diario, factoring y flujo de caja" },
  { href: `${BASE}/proyectos`, etiqueta: "Proyectos", Icono: IconFolders, ayuda: "Cuánto se vendió, gastó y ganó en cada proyecto" },
  { href: `${BASE}/contabilidad`, etiqueta: "Contabilidad", Icono: IconCalculator, ayuda: "Libros, IVA del mes, asientos y cierre" },
  { href: `${BASE}/remuneraciones`, etiqueta: "Remuneraciones", corta: "Sueldos", Icono: IconUserDollar, ayuda: "Libro de remuneraciones de BUK y su estado de pago (acceso restringido)", soloRemuneraciones: true },
  { href: `${BASE}/rutinas`, etiqueta: "Rutinas", Icono: IconChecklist, ayuda: "Qué revisar cada día, semana y mes" },
  { href: `${BASE}/configuracion`, etiqueta: "Configuración", corta: "Ajustes", Icono: IconSettings, ayuda: "Cuentas, parámetros, categorías y clientes" },
  { href: `${BASE}/permisos`, etiqueta: "Permisos de flujos", corta: "Permisos", Icono: IconShieldCheck, ayuda: "Quién aprueba, visa, paga y concilia en cada flujo (solo administrador)", soloAdmin: true },
];

/** `verRemuneraciones` lo decide el servidor (lib/fin/remuneraciones-acceso.ts): acá solo se oculta la pestaña; la página y las acciones lo vuelven a exigir. */
export default function NavFin({ esAdmin = false, verRemuneraciones = false }: { esAdmin?: boolean; verRemuneraciones?: boolean }) {
  const ruta = usePathname();
  const fila = usePestanaALaVista<HTMLElement>(ruta);
  const filaMovil = usePestanaALaVista<HTMLElement>(ruta);
  const visibles = PESTANAS.filter((p) => (!p.soloAdmin || esAdmin) && (!p.soloRemuneraciones || verRemuneraciones));
  const activa = (href: string, exacto?: boolean) => (exacto ? ruta === href : ruta === href || ruta.startsWith(href + "/"));
  return (
    <>
    <DialogosFin />
    {/* Celular: las áreas como chips cortos en una fila que se desliza (sin íconos ni caja). */}
    <nav ref={filaMovil} aria-label="Áreas de Gestión financiera" className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:hidden">
      {visibles.map(({ href, etiqueta, corta, exacto }) => {
        const on = activa(href, exacto);
        return (
          <Link
            key={href}
            href={href}
            aria-current={on ? "page" : undefined}
            className={`flex min-h-10 shrink-0 items-center rounded-full px-4 text-sm font-semibold transition ${on ? "bg-tinta text-crema" : "bg-tinta/[0.06] text-tinta/75"}`}
          >
            {corta ?? etiqueta}
          </Link>
        );
      })}
    </nav>
    <nav ref={fila} className="desliza mb-6 -mx-1 overflow-x-auto px-1 pb-1 max-lg:hidden">
      <div className="inline-flex min-w-full gap-1 max-lg:flex-nowrap rounded-2xl border border-borde bg-superficie p-1 shadow-[0_1px_2px_rgba(23,20,17,0.04)]">
        {visibles.map(({ href, etiqueta, Icono, exacto, ayuda }) => {
          const on = activa(href, exacto);
          return (
            <Link
              key={href}
              href={href}
              aria-current={on ? "page" : undefined}
              title={ayuda}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-[13px] max-lg:min-h-11 font-semibold transition ${on ? "bg-naranjo text-white shadow-sm" : "text-gris hover:bg-tinta/[0.04] hover:text-tinta"}`}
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
