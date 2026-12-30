"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconArrowRight } from "@tabler/icons-react";

const RUTA = "/gestion-financiera/gastos";
const BARRAS = [34, 52, 44, 68, 58, 86];

/** La entrada al panel de gerencia: una tarjeta a la derecha del título, con un gráfico de adorno. */
export default function TarjetaGerencia() {
  const aqui = usePathname() === RUTA;
  return (
    <Link
      href={RUTA}
      aria-current={aqui ? "page" : undefined}
      className={`group flex items-center gap-2.5 rounded-[14px] border py-1 pl-1 pr-3 shadow-[0_1px_2px_rgba(23,20,17,0.06)] transition duration-200 active:scale-[0.98] motion-safe:hover:-translate-y-0.5 hover:shadow-md max-lg:w-full ${
        aqui ? "border-naranjo bg-naranjo/[0.08] ring-2 ring-naranjo/25" : "border-borde bg-superficie hover:border-naranjo/60"
      }`}
    >
      <span aria-hidden className="relative block h-10 w-[3.75rem] shrink-0 overflow-hidden rounded-[10px] bg-gradient-to-br from-naranjo to-naranjo/70">
        <span className="absolute inset-x-2 bottom-0 flex h-full items-end gap-[3px]">
          {BARRAS.map((alto, i) => (
            <span key={i} className="flex-1 rounded-t-[2px] bg-white/35 transition-[height] duration-300 group-hover:bg-white/50" style={{ height: `${alto}%` }} />
          ))}
        </span>
        <svg viewBox="0 0 72 48" className="absolute inset-0 size-full" fill="none">
          <path d="M9 35 L20 27 L31 30 L42 19 L52 22 L63 9" stroke="white" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="63" cy="9" r="3" fill="white" />
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-condensed text-base font-bold uppercase leading-tight tracking-tight text-tinta">Gerencia</span>
        <span className="block whitespace-nowrap text-[11px] leading-tight text-gris">Cómo va el mes</span>
      </span>
      <IconArrowRight size={16} stroke={2} aria-hidden className="shrink-0 text-naranjo transition-transform duration-200 motion-safe:group-hover:translate-x-1" />
    </Link>
  );
}
