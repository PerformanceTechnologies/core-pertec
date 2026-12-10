"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconHome, IconLayoutKanban, IconMenu2, IconMessages, type Icon } from "@tabler/icons-react";
import { useNuevosMuro } from "@/components/muro/aviso-muro";
import Rayo from "@/components/rayo/Rayo";
import { EVENTO_ABRIR_MENU } from "@/lib/estilos";

// La barra de abajo del celular, como en cualquier app: lo que más se usa, al alcance del pulgar
// y con su nombre debajo del ícono. Al centro, el rayo: el botón de acción (components/rayo).
// Mi Día pasó a la barra de arriba para dejarle el centro al rayo. En pantallas grandes no se
// muestra (está el menú lateral).
//
// El alto del iPhone (la rayita de abajo) se SUMA a los 64 px de la barra: va como padding del
// <nav> y la fila de botones mide 64 px aparte. Antes iba dentro de un h-16 y les comía el espacio.

function Boton({ href, etiqueta, Icono, activo, aviso }: { href: string; etiqueta: string; Icono: Icon; activo: boolean; aviso?: number }) {
  return (
    <Link
      href={href}
      aria-current={activo ? "page" : undefined}
      className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold transition ${activo ? "text-naranjo" : "text-tinta/55"}`}
    >
      <span className={`grid h-7 w-12 place-items-center rounded-full transition ${activo ? "bg-naranjo/12" : ""}`}>
        <Icono size={21} stroke={activo ? 2.1 : 1.7} />
      </span>
      {etiqueta}
      {aviso ? (
        <span className="absolute right-[calc(50%-1.35rem)] top-1 grid h-4 min-w-4 place-items-center rounded-full bg-naranjo px-1 text-[9px] font-bold text-white">
          {aviso > 9 ? "9+" : aviso}
        </span>
      ) : null}
    </Link>
  );
}

export default function NavInferior({ invitado = false, esAdmin, appUrls }: { invitado?: boolean; esAdmin: boolean; appUrls: string[] }) {
  const ruta = usePathname();
  const nuevos = useNuevosMuro();
  const en = (r: string) => ruta === r || ruta.startsWith(`${r}/`);
  return (
    <nav
      aria-label="Navegación principal"
      className="oculta-al-escribir fixed inset-x-0 bottom-0 z-40 border-t border-borde bg-crema/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      <div className="flex h-16">
        <Boton href="/" etiqueta="Inicio" Icono={IconHome} activo={ruta === "/"} />
        {!invitado && <Boton href="/tareas" etiqueta="Tareas" Icono={IconLayoutKanban} activo={en("/tareas")} />}
        <Rayo appUrls={appUrls} esAdmin={esAdmin} invitado={invitado} />
        {!invitado && <Boton href="/muro" etiqueta="Muro" Icono={IconMessages} activo={en("/muro")} aviso={en("/muro") ? 0 : nuevos} />}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event(EVENTO_ABRIR_MENU))}
          className="flex flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold text-tinta/55"
        >
          <span className="grid h-7 w-12 place-items-center rounded-full">
            <IconMenu2 size={21} stroke={1.7} />
          </span>
          Menú
        </button>
      </div>
    </nav>
  );
}
