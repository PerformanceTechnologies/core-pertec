"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconChevronRight, IconHome, IconInbox, IconLayoutKanban, IconMenu2, IconMessages, type Icon } from "@tabler/icons-react";
import { useNuevosMuro } from "@/components/muro/aviso-muro";
import Rayo from "@/components/rayo/Rayo";
import HojaInferior from "@/components/HojaInferior";
import { ListaNotificaciones, descartarTodas, useNotificaciones } from "@/components/movil/notificaciones";
import type { Empresa } from "@/lib/empresas-modelo";
import { EVENTO_ABRIR_MENU } from "@/lib/estilos";

// La barra de abajo del celular (diseño «A · Dock + Rayo»): Inicio · Tareas · Rayo · Bandeja · Menú,
// al alcance del pulgar y con su nombre debajo del ícono. Al centro, el rayo: el botón de acción
// (components/rayo). La Bandeja junta el Muro y las notificaciones en una hoja, con un solo contador.
// En pantallas grandes no se muestra (está el menú lateral).
//
// El alto del iPhone (la rayita de abajo) se SUMA a los 64 px de la barra: va como padding del
// <nav> y la fila de botones mide 64 px aparte.

const CLASE_BOTON = "relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold transition";

function Contenido({ Icono, etiqueta, activo, aviso }: { Icono: Icon; etiqueta: string; activo: boolean; aviso?: number }) {
  return (
    <>
      <span className={`grid h-7 w-12 place-items-center rounded-full transition ${activo ? "bg-naranjo/12" : ""}`}>
        <Icono size={21} stroke={activo ? 2.1 : 1.7} />
      </span>
      {etiqueta}
      {aviso ? (
        <span className="absolute right-[calc(50%-1.35rem)] top-1 grid h-4 min-w-4 place-items-center rounded-full bg-naranjo px-1 text-[9px] font-bold text-white">
          {aviso > 9 ? "9+" : aviso}
        </span>
      ) : null}
    </>
  );
}

function Boton({ href, etiqueta, Icono, activo }: { href: string; etiqueta: string; Icono: Icon; activo: boolean }) {
  return (
    <Link href={href} aria-current={activo ? "page" : undefined} className={`${CLASE_BOTON} ${activo ? "text-naranjo" : "text-tinta/55"}`}>
      <Contenido Icono={Icono} etiqueta={etiqueta} activo={activo} />
    </Link>
  );
}

export default function NavInferior({
  invitado = false,
  esAdmin,
  appUrls,
  empresaActiva,
  empresasPermitidas,
}: {
  invitado?: boolean;
  esAdmin: boolean;
  appUrls: string[];
  empresaActiva: Empresa | null;
  empresasPermitidas: Empresa[];
}) {
  const ruta = usePathname();
  const nuevosMuro = useNuevosMuro();
  const notis = useNotificaciones(empresaActiva?.id);
  // «Abierta desde» la ruta: al navegar (tocar una notificación) la hoja se cierra sola.
  const [bandejaDesde, setBandejaDesde] = useState<string | null>(null);
  const bandeja = bandejaDesde === ruta;
  const en = (r: string) => ruta === r || ruta.startsWith(`${r}/`);
  const muroAca = invitado ? 0 : en("/muro") ? 0 : nuevosMuro;
  const pendientes = (notis?.length ?? 0) + muroAca;

  return (
    <>
      <nav
        aria-label="Navegación principal"
        className="oculta-al-escribir fixed inset-x-0 bottom-0 z-40 border-t border-borde bg-crema/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
      >
        <div className="flex h-16">
          <Boton href="/" etiqueta="Inicio" Icono={IconHome} activo={ruta === "/"} />
          {!invitado && <Boton href="/tareas" etiqueta="Tareas" Icono={IconLayoutKanban} activo={en("/tareas")} />}
          <Rayo appUrls={appUrls} esAdmin={esAdmin} invitado={invitado} />
          <button
            type="button"
            onClick={() => setBandejaDesde(ruta)}
            aria-label={pendientes ? `Bandeja (${pendientes} sin ver)` : "Bandeja"}
            className={`${CLASE_BOTON} ${bandeja || en("/muro") ? "text-naranjo" : "text-tinta/55"}`}
          >
            <Contenido Icono={IconInbox} etiqueta="Bandeja" activo={bandeja || en("/muro")} aviso={pendientes} />
          </button>
          <button type="button" onClick={() => window.dispatchEvent(new Event(EVENTO_ABRIR_MENU))} className={`${CLASE_BOTON} text-tinta/55`}>
            <Contenido Icono={IconMenu2} etiqueta="Menú" activo={false} />
          </button>
        </div>
      </nav>

      <HojaInferior abierta={bandeja} alCerrar={() => setBandejaDesde(null)} etiqueta="Bandeja" titulo="Bandeja">
        <div className="space-y-4 pb-3">
          {!invitado && (
            <Link
              href="/muro"
              onClick={() => setBandejaDesde(null)}
              className={`flex min-h-16 items-center gap-3 rounded-2xl border px-4 ${muroAca ? "border-naranjo/40 bg-naranjo/[0.06]" : "border-borde"}`}
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-naranjo/12 text-naranjo">
                <IconMessages size={21} stroke={1.8} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-tinta">Muro</span>
                <span className="block text-xs text-gris">{muroAca ? `${muroAca} mensaje${muroAca === 1 ? "" : "s"} nuevo${muroAca === 1 ? "" : "s"}` : "Anuncios y novedades del equipo"}</span>
              </span>
              <IconChevronRight size={18} className="text-gris" />
            </Link>
          )}
          <section>
            <div className="mb-1 flex items-baseline justify-between">
              <p className="etiqueta-seccion">Avisos</p>
              {notis && notis.length > 0 && (
                <button type="button" onClick={() => descartarTodas(notis.map((n) => n.id))} className="min-h-9 text-xs font-semibold text-gris">
                  Marcar todas como leídas
                </button>
              )}
            </div>
            <div className="-mx-4 divide-y divide-borde">
              <ListaNotificaciones notis={notis} activa={empresaActiva} empresas={empresasPermitidas} alAbrir={() => setBandejaDesde(null)} grande />
            </div>
          </section>
        </div>
      </HojaInferior>
    </>
  );
}
