"use client";

import Link from "next/link";
import {
  IconChevronRight,
  IconLogout,
  IconMessages,
  IconMoon,
  IconSearch,
  IconSun,
  IconSunHigh,
  IconUserCircle,
  type Icon,
} from "@tabler/icons-react";
import HojaInferior from "@/components/HojaInferior";
import { InsigniaMuro } from "@/components/muro/aviso-muro";
import { obtenerIcono } from "@/lib/iconos";
import { iconoDeModulo, IconoInicio } from "@/lib/iconos-menu";
import { rutaDeModulo, type GrupoDelMenu, type ItemDelMenu } from "@/lib/menu-modelo";
import type { ContratoDelMenu } from "@/lib/contratos/contratos";
import { cerrarSesionAction } from "@/app/(protegido)/cerrar-sesion";

// El menú del celular (diseño «A · Dock + Rayo»): una hoja a pantalla completa en vez del cajón de
// acordeones del escritorio. Cada módulo es una tarjeta y sus submódulos van como chips, así que
// cualquier pantalla queda a dos toques: Menú → chip. Arriba, el buscador y los accesos fijos.

function activa(href: string, ruta: string) {
  return href === "/" ? ruta === "/" : ruta === href || ruta.startsWith(`${href}/`);
}

const CHIP = "flex min-h-10 max-w-full items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition";

function Chip({ href, externo, icono: I, nombre, encendido, alTocar }: { href: string; externo?: boolean; icono: Icon; nombre: string; encendido: boolean; alTocar: () => void }) {
  const clase = `${CHIP} ${encendido ? "bg-naranjo text-white" : "bg-tinta/[0.06] text-tinta/80 active:bg-tinta/10"}`;
  const cuerpo = (
    <>
      <I size={15} stroke={1.8} className={`shrink-0 ${encendido ? "" : "text-tinta/45"}`} aria-hidden />
      <span className="truncate">{nombre}</span>
    </>
  );
  return externo ? (
    <a href={href} className={clase}>
      {cuerpo}
    </a>
  ) : (
    <Link href={href} onClick={alTocar} aria-current={encendido ? "page" : undefined} className={clase}>
      {cuerpo}
    </Link>
  );
}

function ChipsDelModulo({ grupo, contratos, ruta, alTocar }: { grupo: GrupoDelMenu; contratos: ContratoDelMenu[]; ruta: string; alTocar: () => void }) {
  if (grupo.slug === "contratos") {
    if (contratos.length === 0) return null;
    return (
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {contratos.map((c) => {
          const href = `/contratos/${c.slug}`;
          const encendido = activa(href, decodeURIComponent(ruta));
          return (
            <Link
              key={c.slug}
              href={href}
              onClick={alTocar}
              className={`${CHIP} ${encendido ? "bg-naranjo text-white" : "bg-tinta/[0.06] text-tinta/80"} ${c.activo ? "" : "opacity-60"}`}
            >
              {c.logo ? (
                // eslint-disable-next-line @next/next/no-img-element -- ícono de 16 px servido por el propio core
                <img src={c.logo} alt="" className="h-4 w-4 shrink-0 rounded-[4px] bg-white object-contain" />
              ) : (
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-60" />
              )}
              <span className="truncate">{c.nombre}</span>
            </Link>
          );
        })}
      </div>
    );
  }
  if (grupo.items.length < 2 && grupo.directo) return null;
  return (
    <div className="mt-2.5 flex flex-wrap gap-1.5">
      {grupo.items.map((it: ItemDelMenu) => {
        if (it.tipo === "pronto") {
          return (
            <span key={`pronto-${it.nombre}`} className={`${CHIP} bg-tinta/[0.04] text-tinta/35`}>
              {it.nombre} · pronto
            </span>
          );
        }
        if (it.tipo === "enlace") {
          return <Chip key={it.href} href={it.href} icono={obtenerIcono(it.icono)} nombre={it.nombre} encendido={activa(it.href, ruta)} alTocar={alTocar} />;
        }
        const { app, nombre } = it;
        if (app.estado === "mantenimiento") {
          return (
            <span key={app.id} className={`${CHIP} bg-tinta/[0.04] text-tinta/35`}>
              {nombre} · en mantención
            </span>
          );
        }
        const externo = app.tipo !== "interna";
        const href = externo ? (app.url.startsWith("http") ? app.url : `https://${app.url}`) : app.url;
        return <Chip key={app.id} href={href} externo={externo} icono={obtenerIcono(app.icono)} nombre={nombre} encendido={!externo && activa(href, ruta)} alTocar={alTocar} />;
      })}
    </div>
  );
}

function Acceso({ href, icono: I, nombre, encendido, extra, alTocar }: { href: string; icono: Icon; nombre: string; encendido: boolean; extra?: React.ReactNode; alTocar: () => void }) {
  return (
    <Link
      href={href}
      onClick={alTocar}
      className={`relative flex flex-col items-center gap-1.5 rounded-2xl border p-2.5 text-center text-[11px] font-semibold ${encendido ? "border-naranjo/40 bg-naranjo/10 text-naranjo" : "border-borde text-tinta/75"}`}
    >
      <I size={22} stroke={1.75} aria-hidden />
      {nombre}
      {extra && <span className="absolute right-1.5 top-1.5">{extra}</span>}
    </Link>
  );
}

export default function MenuMovil({
  abierta,
  alCerrar,
  grupos,
  contratos,
  ruta,
  tema,
  alternarTema,
  abrirBuscador,
  veMiDia,
  invitado,
}: {
  abierta: boolean;
  alCerrar: () => void;
  grupos: GrupoDelMenu[];
  contratos: ContratoDelMenu[];
  ruta: string;
  tema: "light" | "dark";
  alternarTema: () => void;
  abrirBuscador: () => void;
  veMiDia: boolean;
  invitado: boolean;
}) {
  return (
    <HojaInferior abierta={abierta} alCerrar={alCerrar} etiqueta="Menú" completa>
      <div className="space-y-5 pb-4">
        <button
          type="button"
          onClick={() => {
            alCerrar();
            abrirBuscador();
          }}
          className="flex min-h-12 w-full items-center gap-3 rounded-2xl bg-tinta/[0.05] px-4 text-left text-[15px] text-gris"
        >
          <IconSearch size={20} stroke={1.75} aria-hidden />
          Buscar en el Core…
        </button>

        <div className="grid grid-cols-4 gap-2">
          <Acceso href="/" icono={IconoInicio} nombre="Inicio" encendido={ruta === "/"} alTocar={alCerrar} />
          {veMiDia && <Acceso href="/mi-dia" icono={IconSunHigh} nombre="Mi Día" encendido={activa("/mi-dia", ruta)} alTocar={alCerrar} />}
          {!invitado && <Acceso href="/muro" icono={IconMessages} nombre="Muro" encendido={activa("/muro", ruta)} extra={<InsigniaMuro chica />} alTocar={alCerrar} />}
          <Acceso href="/mi-perfil" icono={IconUserCircle} nombre="Mi perfil" encendido={activa("/mi-perfil", ruta)} alTocar={alCerrar} />
        </div>

        <div>
          <p className="etiqueta-seccion mb-2">Módulos</p>
          {grupos.length === 0 && <p className="text-sm text-gris">Todavía no tienes aplicaciones asignadas.</p>}
          <div className="space-y-2.5">
            {grupos.map((g) => {
              const primero = g.items[0];
              const destino = g.directo && primero ? (primero.tipo === "app" ? primero.app.url : primero.tipo === "enlace" ? primero.href : null) : null;
              const href = destino ?? (g.slug === "contratos" ? "/contratos" : rutaDeModulo(g.slug));
              const Icono = iconoDeModulo(g.slug);
              const dentro =
                activa(href, ruta) ||
                g.items.some((it) => (it.tipo === "enlace" && activa(it.href, ruta)) || (it.tipo === "app" && it.app.tipo === "interna" && activa(it.app.url, ruta)));
              return (
                <div key={g.slug} className={`rounded-2xl border p-3 ${dentro ? "border-naranjo/40 bg-naranjo/[0.04]" : "border-borde"}`}>
                  <Link href={href} onClick={alCerrar} className="flex min-h-10 items-center gap-3">
                    <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${dentro ? "bg-naranjo text-white" : "bg-tinta/[0.06] text-tinta/65"}`}>
                      <Icono size={19} stroke={1.8} aria-hidden />
                    </span>
                    <span className={`flex-1 font-condensed text-lg font-bold uppercase tracking-wide ${dentro ? "text-naranjo" : "text-tinta"}`}>{g.titulo}</span>
                    <IconChevronRight size={18} className="text-gris" aria-hidden />
                  </Link>
                  <ChipsDelModulo grupo={g} contratos={contratos} ruta={ruta} alTocar={alCerrar} />
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex gap-2 border-t border-borde pt-4">
          <button type="button" onClick={alternarTema} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-borde text-sm font-semibold text-tinta/80">
            {tema === "dark" ? <IconSun size={18} stroke={1.75} /> : <IconMoon size={18} stroke={1.75} />}
            {tema === "dark" ? "Modo claro" : "Modo oscuro"}
          </button>
          <form action={cerrarSesionAction} className="flex-1">
            <button type="submit" className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-borde text-sm font-semibold text-tinta/80">
              <IconLogout size={18} stroke={1.75} />
              Cerrar sesión
            </button>
          </form>
        </div>
      </div>
    </HojaInferior>
  );
}
