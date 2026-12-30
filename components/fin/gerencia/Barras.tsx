"use client";

import { useState } from "react";
import { clp, clpCorto } from "@/lib/fin/reglas";
import Globo, { Linea } from "./Globo";

export interface FilaBarra {
  id: string;
  nombre: string;
  monto: number;
  n?: number;
  hijos?: { id: string; nombre: string; monto: number }[];
}

const VISIBLES = 6;

/**
 * Barras horizontales de una sola medida, cada una con su monto escrito. Al tocarla se elige (filtra) o abre el detalle;
 * la elegida muestra además lo que tiene dentro.
 */
export default function Barras({ filas, elegido, hijoElegido, alElegir, alElegirHijo, color = "bg-naranjo", vacio }: {
  filas: FilaBarra[];
  elegido?: string;
  hijoElegido?: string;
  alElegir: (id: string) => void;
  alElegirHijo?: (id: string) => void;
  color?: string;
  vacio: string;
}) {
  const [todas, setTodas] = useState(false);
  const mayor = Math.max(1, ...filas.map((f) => f.monto));
  const total = filas.reduce((s, f) => s + f.monto, 0);
  const parte = (m: number) => (total > 0 ? `${Math.round((m / total) * 100)}%` : "0%");
  if (filas.length === 0) return <p className="py-6 text-center text-sm text-gris">{vacio}</p>;
  return (
    <ul className="space-y-0.5">
      {(todas ? filas : filas.slice(0, VISIBLES)).map((f) => {
        const on = elegido === f.id;
        return (
          <li key={f.id}>
            <Globo contenido={<><span className="mb-1 block font-bold">{f.nombre}</span><Linea nombre="Monto" valor={clp(f.monto)} /><Linea nombre="Del total" valor={parte(f.monto)} />{f.n !== undefined && <Linea nombre="Facturas" valor={String(f.n)} />}</>}>
              <button
                type="button"
                aria-pressed={elegido === undefined ? undefined : on}
                onClick={() => alElegir(f.id)}
                className={`block w-full rounded-lg px-2 py-1.5 text-left transition hover:bg-tinta/[0.04] max-lg:min-h-11 ${on ? "bg-tinta/[0.06]" : ""} ${elegido !== undefined && !on ? "opacity-50" : ""}`}
              >
                <span className="flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="min-w-0 truncate font-semibold text-tinta">{f.nombre}</span>
                  <span className="shrink-0 tabular-nums text-tinta">
                    {clpCorto(f.monto)} <span className="inline-block w-8 text-right text-[11px] text-gris">{parte(f.monto)}</span>
                  </span>
                </span>
                <span className="mt-1 block h-1.5 rounded-r-[4px] bg-tinta/[0.05]">
                  <span className={`block h-1.5 rounded-r-[4px] ${color} transition-[width] duration-300 ease-out motion-reduce:transition-none`} style={{ width: f.monto > 0 ? `${Math.max(1, (f.monto / mayor) * 100)}%` : 0 }} />
                </span>
              </button>
            </Globo>
            {on && f.hijos && f.hijos.length > 0 && (
              <ul className="mb-1 ml-3 mt-0.5 border-l border-borde pl-2">
                {f.hijos.map((h) => (
                  <li key={h.id}>
                    <button type="button" aria-pressed={hijoElegido === h.id} onClick={() => alElegirHijo?.(h.id)} className={`flex w-full items-baseline justify-between gap-3 rounded-md px-2 py-1 text-left text-xs transition hover:bg-tinta/[0.04] max-lg:min-h-10 max-lg:items-center ${hijoElegido === h.id ? "bg-tinta/[0.06] font-semibold" : ""}`}>
                      <span className="min-w-0 truncate text-tinta/85">{h.nombre}</span>
                      <span className="shrink-0 tabular-nums text-tinta">{clp(h.monto)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
      {filas.length > VISIBLES && (
        <li>
          <button type="button" onClick={() => setTodas(!todas)} className="w-full rounded-lg py-2 text-xs font-semibold text-naranjo hover:bg-naranjo/[0.05] max-lg:min-h-11">
            {todas ? "Ver menos" : `Ver las ${filas.length}`}
          </button>
        </li>
      )}
    </ul>
  );
}
