import Link from "next/link";
import { IconChecks, IconChevronRight } from "@tabler/icons-react";
import type { PendienteInicio } from "@/lib/pendientes-inicio";

/**
 * «Requiere tu atención», arriba del Inicio en el celular: lo que hay que resolver, en tarjetas que se
 * deslizan de lado, cada una con su número y un toque para ir a resolverlo. Sin nada pendiente, una
 * línea tranquila. En pantallas grandes no se muestra (allá está el resumen del día).
 */
export default function AtencionInicio({ pendientes }: { pendientes: PendienteInicio[] }) {
  if (pendientes.length === 0) {
    return (
      <div className="mt-5 flex items-center gap-3 rounded-2xl border border-borde bg-superficie px-4 py-3 lg:hidden">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ok/12 text-ok">
          <IconChecks size={19} />
        </span>
        <p className="text-sm font-semibold text-tinta">Todo al día: no tienes nada pendiente.</p>
      </div>
    );
  }
  const total = pendientes.reduce((s, p) => s + p.cantidad, 0);
  return (
    <section className="mt-6 lg:hidden" aria-label="Requiere tu atención">
      <div className="mb-2 flex items-baseline justify-between">
        <span className="etiqueta-seccion">Requiere tu atención</span>
        <span className="text-xs font-semibold text-naranjo">{total} pendiente{total === 1 ? "" : "s"}</span>
      </div>
      <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {pendientes.map((p) => (
          <li key={p.clave} className={`shrink-0 snap-start ${pendientes.length === 1 ? "w-full" : "w-[78%]"}`}>
            <Link href={p.href} className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-borde bg-superficie p-4 shadow-[0_1px_2px_rgba(23,20,17,0.04),0_10px_28px_-14px_rgba(23,20,17,0.12)] active:scale-[.99]">
              <span className="absolute inset-y-0 left-0 w-1 bg-naranjo" aria-hidden />
              <span className="font-condensed text-4xl font-bold leading-none tabular-nums text-naranjo">{p.cantidad}</span>
              <span className="mt-1.5 flex-1 text-[15px] font-semibold leading-snug text-tinta">{p.texto}</span>
              <span className="mt-3 inline-flex min-h-10 items-center justify-center gap-1 self-start rounded-xl bg-naranjo px-4 text-sm font-semibold text-white">
                Ver <IconChevronRight size={16} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
