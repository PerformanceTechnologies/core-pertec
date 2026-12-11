"use client";

import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconArrowLeft, IconCheck, IconChevronDown, IconChevronRight, IconLogout, IconMoon, IconSearch, IconSunHigh, IconUserCircle } from "@tabler/icons-react";
import HojaInferior from "@/components/HojaInferior";
import Distintivo from "@/components/DistintivoEmpresa";
import MenuMovil from "@/components/movil/MenuMovil";
import { usePendientesOtrasEmpresas } from "@/components/movil/pendientes-empresas";
import { cambiarEmpresaAction } from "@/app/(protegido)/cambiar-empresa";
import { cerrarSesionAction } from "@/app/(protegido)/cerrar-sesion";
import { armarMenu } from "@/lib/menu-modelo";
import { mostrarSelector, type Empresa } from "@/lib/empresas-modelo";
import { pantallaDelMenu, rutaDePadre, tituloDeRuta } from "@/lib/titulo-de-ruta";
import { anotarReciente } from "@/components/movil/recientes";
import { CLAVE_TEMA, EVENTO_TEMA, suscribirseAlTema, temaActual } from "@/lib/tema";
import { EVENTO_ABRIR_BUSCADOR, EVENTO_ABRIR_MENU } from "@/lib/estilos";
import type { Aplicacion } from "@/lib/tipos";
import type { ContratoDelMenu } from "@/lib/contratos/contratos";

// El shell del celular (diseño «A · Dock + Rayo»), todo lo que no es la barra de abajo:
//  - el encabezado fijo: en Inicio la empresa (abre la cuenta); en el resto, volver + el nombre de
//    la pantalla. A la derecha, la lupa y el avatar.
//  - el menú como hoja a pantalla completa (lo abre «Menú» de la barra de abajo).
//  - la hoja de cuenta: empresa, Mi Día, perfil, tema y cerrar sesión.
// En pantallas grandes no se muestra nada de esto: está la barra lateral.

type Hoja = "menu" | "cuenta" | null;

function iniciales(correo: string) {
  const usuario = correo.split("@")[0] ?? "";
  const partes = usuario.split(/[._-]/).filter(Boolean);
  return ((partes[0]?.[0] ?? "") + (partes[1]?.[0] ?? partes[0]?.[1] ?? "")).toUpperCase();
}

const BOTON_ICONO = "grid size-10 shrink-0 place-items-center rounded-full text-tinta/75 active:bg-tinta/[0.07]";

export default function ShellMovil({
  correo,
  rol,
  apps,
  subpanelesFinanzas,
  contratos,
  empresaActiva,
  empresasPermitidas,
  veMiDia,
  invitado,
}: {
  correo: string;
  rol: string;
  apps: Aplicacion[];
  subpanelesFinanzas: string[];
  contratos: ContratoDelMenu[];
  empresaActiva: Empresa | null;
  empresasPermitidas: Empresa[];
  veMiDia: boolean;
  invitado: boolean;
}) {
  const ruta = usePathname();
  const esAdmin = rol === "admin";
  const grupos = armarMenu(apps, subpanelesFinanzas, { admin: esAdmin });
  // «Abierta desde» la ruta: al navegar a otra pantalla la hoja se cierra sola, sin un efecto.
  const [abierta, setAbierta] = useState<{ hoja: Hoja; desde: string } | null>(null);
  const hoja: Hoja = abierta && abierta.desde === ruta ? abierta.hoja : null;
  const cerrar = () => setAbierta(null);
  const tema = useSyncExternalStore(suscribirseAlTema, temaActual, () => "light" as const);
  const { porEmpresa, total } = usePendientesOtrasEmpresas(empresaActiva?.id);
  const [cambiando, iniciar] = useTransition();
  const conSelector = Boolean(empresaActiva) && mostrarSelector(empresasPermitidas);

  // «Menú» de la barra de abajo pide abrir el menú con este evento.
  useEffect(() => {
    const abrir = () => setAbierta({ hoja: "menu", desde: window.location.pathname });
    window.addEventListener(EVENTO_ABRIR_MENU, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_MENU, abrir);
  }, []);

  // «Volver a» del Inicio: cada pantalla del menú que se abre queda anotada (en este navegador).
  const reciente = pantallaDelMenu(ruta, grupos, contratos);
  const hrefReciente = reciente?.href;
  const tituloReciente = reciente?.titulo;
  useEffect(() => {
    if (hrefReciente && tituloReciente) anotarReciente({ href: hrefReciente, titulo: tituloReciente });
  }, [hrefReciente, tituloReciente]);

  function alternarTema() {
    localStorage.setItem(CLAVE_TEMA, tema === "dark" ? "light" : "dark");
    window.dispatchEvent(new Event(EVENTO_TEMA));
  }
  const abrirBuscador = () => window.dispatchEvent(new Event(EVENTO_ABRIR_BUSCADOR));
  function cambiarEmpresa(slug: string) {
    cerrar();
    if (slug === empresaActiva?.slug) return;
    iniciar(() => void cambiarEmpresaAction(slug));
  }

  const enInicio = ruta === "/";
  const titulo = tituloDeRuta(ruta, grupos, contratos);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-borde bg-crema/95 pt-[env(safe-area-inset-top)] backdrop-blur-md lg:hidden">
        <div className="flex h-14 items-center gap-1 px-2">
          {enInicio ? (
            <button
              type="button"
              onClick={() => setAbierta({ hoja: "cuenta", desde: ruta })}
              disabled={cambiando}
              className="flex min-h-11 min-w-0 items-center gap-2 rounded-xl pl-1.5 pr-2 active:bg-tinta/[0.05] disabled:opacity-50"
              aria-label="Cambiar de empresa y ver tu cuenta"
            >
              {empresaActiva ? <Distintivo empresa={empresaActiva} /> : null}
              <span className="truncate font-condensed text-lg font-bold uppercase tracking-wide text-tinta">{empresaActiva?.nombre ?? "Core"}</span>
              {conSelector && <IconChevronDown size={16} className="shrink-0 text-gris" aria-hidden />}
            </button>
          ) : (
            <>
              <Link href={rutaDePadre(ruta)} aria-label="Volver" className={BOTON_ICONO}>
                <IconArrowLeft size={21} stroke={2} />
              </Link>
              <p className="min-w-0 truncate font-condensed text-[19px] font-bold uppercase leading-none tracking-wide text-tinta">{titulo}</p>
            </>
          )}
          <span className="flex-1" />
          <button type="button" onClick={abrirBuscador} aria-label="Buscar" className={BOTON_ICONO}>
            <IconSearch size={21} stroke={1.75} />
          </button>
          <button
            type="button"
            onClick={() => setAbierta({ hoja: "cuenta", desde: ruta })}
            aria-label={total ? `Tu cuenta (${total} avisos en otra empresa)` : "Tu cuenta"}
            className="relative ml-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-tinta text-[11px] font-bold uppercase text-crema"
          >
            {iniciales(correo)}
            {total > 0 && <span className="absolute -right-0.5 -top-0.5 size-3 animate-pulse rounded-full bg-naranjo ring-2 ring-crema" />}
          </button>
        </div>
      </header>

      <MenuMovil
        abierta={hoja === "menu"}
        alCerrar={cerrar}
        grupos={grupos}
        contratos={contratos}
        ruta={ruta}
        tema={tema}
        alternarTema={alternarTema}
        abrirBuscador={abrirBuscador}
        veMiDia={veMiDia}
        invitado={invitado}
      />

      <HojaInferior abierta={hoja === "cuenta"} alCerrar={cerrar} etiqueta="Tu cuenta">
        <div className="space-y-5 pb-3">
          <div className="flex items-center gap-3 pt-1">
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-tinta text-sm font-bold uppercase text-crema">{iniciales(correo)}</span>
            <div className="min-w-0">
              <p className="truncate font-semibold text-tinta">{correo}</p>
              <p className="text-xs font-semibold uppercase tracking-wide text-gris">{esAdmin ? "Administrador" : invitado ? "Invitado" : "Usuario"}</p>
            </div>
          </div>

          {conSelector && empresaActiva && (
            <section>
              <p className="etiqueta-seccion mb-2">Empresa</p>
              <div className="space-y-2">
                {empresasPermitidas.map((e) => {
                  const esActiva = e.slug === empresaActiva.slug;
                  const nuevas = porEmpresa[e.id] ?? 0;
                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => cambiarEmpresa(e.slug)}
                      className={`flex min-h-14 w-full items-center gap-3 rounded-2xl border px-3 text-left ${esActiva ? "border-naranjo/50 bg-naranjo/[0.06]" : "border-borde"}`}
                    >
                      <Distintivo empresa={e} />
                      <span className="min-w-0 flex-1 truncate font-semibold text-tinta">{e.nombre}</span>
                      {nuevas > 0 && <span className="shrink-0 rounded-full bg-naranjo px-2 py-0.5 text-[11px] font-bold text-white">{nuevas} nueva{nuevas === 1 ? "" : "s"}</span>}
                      {esActiva && <IconCheck size={18} stroke={2.25} className="shrink-0 text-naranjo" aria-hidden />}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <div className="divide-y divide-borde rounded-2xl border border-borde">
            {veMiDia && (
              <Link href="/mi-dia" onClick={cerrar} className="flex min-h-14 items-center gap-3 px-4 text-[15px] font-medium text-tinta">
                <IconSunHigh size={20} stroke={1.75} className="text-gris" /> <span className="flex-1">Mi Día</span>
                <IconChevronRight size={18} className="text-gris" />
              </Link>
            )}
            <Link href="/mi-perfil" onClick={cerrar} className="flex min-h-14 items-center gap-3 px-4 text-[15px] font-medium text-tinta">
              <IconUserCircle size={20} stroke={1.75} className="text-gris" /> <span className="flex-1">Mi perfil</span>
              <IconChevronRight size={18} className="text-gris" />
            </Link>
            <button type="button" onClick={alternarTema} className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-tinta" role="switch" aria-checked={tema === "dark"}>
              <IconMoon size={20} stroke={1.75} className="text-gris" /> <span className="flex-1">Modo oscuro</span>
              <span className={`relative h-6 w-10 rounded-full transition ${tema === "dark" ? "bg-naranjo" : "bg-borde"}`}>
                <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${tema === "dark" ? "left-[18px]" : "left-0.5"}`} />
              </span>
            </button>
            <form action={cerrarSesionAction}>
              <button type="submit" className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-alerta">
                <IconLogout size={20} stroke={1.75} /> Cerrar sesión
              </button>
            </form>
          </div>
        </div>
      </HojaInferior>
    </>
  );
}
