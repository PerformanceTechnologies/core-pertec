"use client";

import { useSyncExternalStore } from "react";

/**
 * Un dato del servidor que se vuelve a pedir cada tanto y que leen varios componentes a la vez
 * (la campana de escritorio y la Bandeja del celular; el selector de empresa y la hoja de cuenta).
 * Una sola consulta para todos: se pide al montarse el primero, se repite cada `cadaMs` mientras
 * haya alguien mirando, y se corta cuando no queda nadie. Con la pestaña oculta no se consulta.
 *
 * `clave` separa los datos por contexto (la empresa activa): al cambiar, se descarta lo anterior.
 */
export function crearSondeo<T>(pedir: () => Promise<T>, inicial: T, cadaMs: number) {
  let valor = inicial;
  let cargado = false;
  let claveActual: string | undefined;
  const oyentes = new Set<() => void>();
  let reloj: ReturnType<typeof setInterval> | null = null;

  const avisar = () => oyentes.forEach((o) => o());

  async function consultar() {
    if (typeof document !== "undefined" && document.hidden) return;
    const pedidoCon = claveActual;
    try {
      const nuevo = await pedir();
      if (pedidoCon !== claveActual) return; // cambió la empresa mientras tanto
      valor = nuevo;
      cargado = true;
      avisar();
    } catch {
      /* sin red: se queda con lo último */
    }
  }

  const alVolver = () => document.visibilityState === "visible" && void consultar();

  function suscribir(o: () => void) {
    oyentes.add(o);
    if (!reloj) {
      void consultar();
      reloj = setInterval(consultar, cadaMs);
      document.addEventListener("visibilitychange", alVolver);
    }
    return () => {
      oyentes.delete(o);
      if (oyentes.size === 0 && reloj) {
        clearInterval(reloj);
        reloj = null;
        document.removeEventListener("visibilitychange", alVolver);
      }
    };
  }

  return {
    /** Lee el dato (y se mantiene al día). `clave`: el contexto; si cambia, se vuelve a pedir. */
    useDato(clave?: string): { valor: T; cargado: boolean } {
      if (clave !== claveActual && typeof window !== "undefined") {
        claveActual = clave;
        valor = inicial;
        cargado = false;
        if (reloj) queueMicrotask(() => void consultar());
      }
      const v = useSyncExternalStore(suscribir, () => valor, () => inicial);
      const c = useSyncExternalStore(suscribir, () => cargado, () => false);
      return { valor: v, cargado: c };
    },
    /** Cambia el dato localmente al instante (p. ej. al descartar una notificación). */
    cambiar(f: (v: T) => T) {
      valor = f(valor);
      avisar();
    },
    refrescar: consultar,
  };
}
