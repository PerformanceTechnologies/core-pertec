"use client";

import Link from "next/link";
import { IconHistory } from "@tabler/icons-react";
import { useRecientes } from "@/components/movil/recientes";

/** «Volver a»: las últimas pantallas abiertas, como chips, para retomar en un toque (Inicio del celular). */
export default function VolverA() {
  const recientes = useRecientes().slice(0, 6);
  if (recientes.length === 0) return null;
  return (
    <section className="mt-7 lg:hidden" aria-label="Volver a">
      <span className="etiqueta-seccion">Volver a</span>
      <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {recientes.map((r) => (
          <Link key={r.href} href={r.href} className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-borde bg-superficie px-4 text-sm font-medium text-tinta active:bg-tinta/[0.05]">
            <IconHistory size={16} className="text-gris" aria-hidden />
            {r.titulo}
          </Link>
        ))}
      </div>
    </section>
  );
}
