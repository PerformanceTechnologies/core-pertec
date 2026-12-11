"use client";

import { useSyncExternalStore } from "react";

// ¿Pantalla de celular (bajo el breakpoint lg de Tailwind, 1024 px)? Para lo que no se resuelve con
// clases: montar un contenido en una hoja inferior O en un menú desplegable, pero no en los dos.
// En el servidor responde «no» (escritorio); en el celular cambia apenas hidrata.
const CONSULTA = "(max-width: 1023.98px)";

function suscribir(avisar: () => void) {
  const m = window.matchMedia(CONSULTA);
  m.addEventListener("change", avisar);
  return () => m.removeEventListener("change", avisar);
}

export function useEsMovil() {
  return useSyncExternalStore(suscribir, () => window.matchMedia(CONSULTA).matches, () => false);
}
