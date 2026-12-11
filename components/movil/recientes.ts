"use client";

import { useSyncExternalStore } from "react";

// Las últimas pantallas que abrió la persona en este navegador, para «Volver a» del Inicio en el
// celular. Se guarda la pantalla del menú (Compras y pagos, Leads…), no cada detalle: así la lista
// sirve para retomar y no se llena de «Factura 4821».

const CLAVE = "core-recientes";
const EVENTO = "core:recientes";
const MAX = 8;

export interface Reciente {
  href: string;
  titulo: string;
}

function leer(): string {
  try {
    return localStorage.getItem(CLAVE) ?? "[]";
  } catch {
    return "[]";
  }
}

export function anotarReciente(r: Reciente) {
  if (r.href === "/") return;
  try {
    const lista = (JSON.parse(leer()) as Reciente[]).filter((x) => x.href !== r.href);
    localStorage.setItem(CLAVE, JSON.stringify([r, ...lista].slice(0, MAX)));
    window.dispatchEvent(new Event(EVENTO));
  } catch {
    /* sin almacenamiento: no hay recientes, nada más */
  }
}

function suscribir(avisar: () => void) {
  window.addEventListener(EVENTO, avisar);
  window.addEventListener("storage", avisar);
  return () => {
    window.removeEventListener(EVENTO, avisar);
    window.removeEventListener("storage", avisar);
  };
}

export function useRecientes(): Reciente[] {
  const crudo = useSyncExternalStore(suscribir, leer, () => "[]");
  try {
    return JSON.parse(crudo) as Reciente[];
  } catch {
    return [];
  }
}
