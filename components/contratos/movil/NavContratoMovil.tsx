"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * Las secciones de un contrato en el celular: chips cortos en una fila con scroll. Reemplaza al
 * árbol de la barra lateral (que en el celular no está). Solo lg:hidden.
 */
export default function NavContratoMovil({ slug }: { slug: string }) {
  const ruta = decodeURIComponent(usePathname() ?? "");
  const base = `/contratos/${slug}`;
  const secciones = [
    { href: `${base}/dashboard`, texto: "Status" },
    { href: `${base}/DOCUMENTOS%20GENERALES`, ruta: `${base}/DOCUMENTOS GENERALES`, texto: "Documentos" },
    { href: `${base}/acreditacion`, texto: "Personas" },
    { href: `${base}/acreditacion-vehiculos`, texto: "Vehículos" },
    { href: `${base}/logistica`, texto: "Logística" },
    { href: `${base}/gastos-arranque`, texto: "Gastos" },
  ];
  const dentro = (r: string) => ruta === r || ruta.startsWith(`${r}/`);
  const activa = secciones.find((s) => dentro(s.ruta ?? s.href) || (s.texto === "Documentos" && dentro(`${base}/repositorio-de-apoyo`)));
  const opciones = [{ href: base, texto: "Resumen", activo: !activa }, ...secciones.map((s) => ({ href: s.href, texto: s.texto, activo: s === activa }))];

  // El chip activo a la vista: en «Personas» o más a la derecha quedaba cortado en el borde.
  // Se mueve solo la fila (scrollLeft), no la página.
  const fila = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = fila.current;
    const chip = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !chip) return;
    nav.scrollLeft = Math.max(0, chip.offsetLeft - (nav.clientWidth - chip.offsetWidth) / 2);
  }, [ruta]);

  return (
    <nav ref={fila} aria-label="Secciones del contrato" className="relative -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:hidden">
      {opciones.map((o) => (
        <Link
          key={o.href}
          href={o.href}
          prefetch={false}
          aria-current={o.activo ? "page" : undefined}
          className={`flex min-h-10 shrink-0 items-center rounded-full px-4 text-sm font-semibold transition ${o.activo ? "bg-tinta text-crema" : "bg-tinta/[0.06] text-tinta/75"}`}
        >
          {o.texto}
        </Link>
      ))}
    </nav>
  );
}
