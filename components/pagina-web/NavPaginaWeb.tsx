"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChipsMovil, FilaPendiente } from "@/components/movil/piezas";

const PESTANAS = [
  { href: "/pagina-web", etiqueta: "Catálogo", exacto: true },
  { href: "/pagina-web/casos", etiqueta: "Casos de éxito" },
  { href: "/pagina-web/solicitudes", etiqueta: "Solicitudes" },
  { href: "/pagina-web/contacto", etiqueta: "Contacto" },
];

export default function NavPaginaWeb({ nuevas }: { nuevas: number }) {
  const ruta = usePathname();
  const activa = (href: string, exacto?: boolean) => (exacto ? ruta === href : ruta === href || ruta.startsWith(href + "/"));

  return (
    <>
    {/* Celular: lo pendiente arriba (las solicitudes nuevas) y las pestañas como chips en una fila. */}
    <div className="mb-4 space-y-3 lg:hidden">
      {nuevas > 0 && !activa("/pagina-web/solicitudes") && (
        <FilaPendiente cantidad={nuevas} texto={nuevas === 1 ? "Solicitud web sin responder" : "Solicitudes web sin responder"} href="/pagina-web/solicitudes?estado=nuevo" />
      )}
      <ChipsMovil
        opciones={PESTANAS.map((p) => ({
          href: p.href,
          texto: p.etiqueta,
          activo: activa(p.href, p.exacto),
          cantidad: p.href === "/pagina-web/solicitudes" ? nuevas : undefined,
        }))}
      />
    </div>
    <nav className="mb-6 max-lg:hidden flex flex-wrap gap-1.5 border-b border-borde pb-3 max-lg:-mx-1 max-lg:mb-4 max-lg:flex-nowrap max-lg:overflow-x-auto max-lg:px-1 [scrollbar-width:none]">
      {PESTANAS.map((p) => {
        const on = activa(p.href, p.exacto);
        return (
          <Link
            key={p.href}
            href={p.href}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm max-lg:min-h-11 font-semibold transition ${
              on ? "bg-azul text-white" : "text-gris hover:bg-borde/60 hover:text-tinta"
            }`}
          >
            {p.etiqueta}
            {p.href === "/pagina-web/solicitudes" && nuevas > 0 && (
              <span
                className={`rounded-full px-1.5 text-[11px] font-bold tabular-nums ${on ? "bg-white/25 text-white" : "bg-naranjo text-white"}`}
                title={`${nuevas} sin revisar`}
              >
                {nuevas}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
    </>
  );
}
