"use client";

import { useState } from "react";
import { clp, clpCorto } from "@/lib/fin/reglas";
import type { MesPanel } from "@/lib/fin/panel-gerencia";
import Globo, { Linea } from "./Globo";

export type Vista = "facturas" | "banco";

const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
export const nombreMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;

const rayas = (token: string) => ({ backgroundImage: `repeating-linear-gradient(45deg, var(${token}) 0 2px, transparent 2px 4px)` });

/** Un máximo «redondo» para que las líneas de referencia caigan en números limpios. */
function techo(n: number): number {
  if (n <= 0) return 1;
  const base = 10 ** Math.floor(Math.log10(n));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((k) => k * base).find((x) => x >= n) ?? 10 * base;
}

/** Mes a mes: dos columnas por mes en una sola escala. Tocar un mes deja todo el panel en ese mes. */
export default function Grafico({ meses, vista, elegidos, alElegir }: { meses: MesPanel[]; vista: Vista; elegidos: (mes: string) => boolean; alElegir: (mes: string) => void }) {
  const [sobre, setSobre] = useState<string | null>(null);
  const banco = vista === "banco";
  const valores = (m: MesPanel) => (banco ? [m.banco.entra, m.banco.sale] : [m.ventas, m.compras]);
  const tope = techo(Math.max(0, ...meses.flatMap(valores)));
  const alto = (v: number) => `${Math.max(0, (v / tope) * 100)}%`;
  const [a, b] = banco ? ["Entró", "Salió"] : ["Ventas", "Compras"];
  // Con todo el gráfico elegido no hay nada que destacar.
  const resaltado = meses.every((m) => elegidos(m.mes)) ? () => false : elegidos;

  const marcados = meses.filter((m) => (sobre ? m.mes === sobre : elegidos(m.mes)));
  const total = marcados.reduce((s, m) => [s[0] + valores(m)[0], s[1] + valores(m)[1]], [0, 0]);
  const rotulo = marcados.length === 1 ? nombreMes(marcados[0].mes) : marcados.length > 1 ? `${nombreMes(marcados[0].mes)} a ${nombreMes(marcados[marcados.length - 1].mes)}` : "Sin meses en el periodo";

  const columna = (m: MesPanel, lado: 0 | 1) => {
    const color = lado === 0 ? "bg-teal" : "bg-naranjo";
    const token = lado === 0 ? "--color-teal" : "--color-naranjo";
    if (!banco) return <span className={`block w-full max-w-4 rounded-t-[4px] ${color} transition-[height] duration-300 ease-out motion-reduce:transition-none`} style={{ height: alto(valores(m)[lado]) }} />;
    const por = lado === 0 ? m.banco.entraPor : m.banco.salePor;
    return (
      <span className="flex h-full w-full max-w-4 flex-col justify-end gap-[2px]">
        {por.sin > 0 && <span className="block w-full rounded-t-[4px]" style={{ height: alto(por.sin), ...rayas(token) }} />}
        {por.financiamiento > 0 && <span className={`block w-full ${color} opacity-40`} style={{ height: alto(por.financiamiento) }} />}
        {por.resultado > 0 && <span className={`block w-full ${color}`} style={{ height: alto(por.resultado) }} />}
      </span>
    );
  };

  return (
    <div className="flex flex-1 flex-col">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-5 gap-y-1" aria-live="polite">
        <span className="w-full text-xs font-semibold text-gris sm:w-auto">{rotulo}</span>
        {[a, b].map((n, i) => (
          <span key={n} className="flex items-baseline gap-1.5 text-xs text-gris">
            <span className={`size-2 shrink-0 self-center rounded-sm ${i === 0 ? "bg-teal" : "bg-naranjo"}`} />
            {n} <span className="text-[15px] font-bold tabular-nums text-tinta">{clpCorto(total[i])}</span>
          </span>
        ))}
        <span className="text-xs text-gris">
          Diferencia <span className={`text-[15px] font-bold tabular-nums ${total[0] - total[1] < 0 ? "text-alerta" : "text-ok"}`}>{clpCorto(total[0] - total[1])}</span>
        </span>
      </div>

      <div className="flex min-h-[14.5rem] flex-1 gap-2 lg:min-h-[21.5rem]">
        <div className="relative w-12 shrink-0 text-right text-[10.5px] tabular-nums text-gris max-sm:w-10">
          <div className="absolute inset-x-0 bottom-6 top-0">
            {[1, 0.5, 0].map((k) => <span key={k} className="absolute right-0 translate-y-1/2" style={{ bottom: `${k * 100}%` }}>{clpCorto(tope * k)}</span>)}
          </div>
        </div>
        <div className="relative min-w-0 flex-1">
          <div className="pointer-events-none absolute inset-x-0 bottom-6 top-0">
            {[1, 0.5, 0].map((k) => <span key={k} className="absolute inset-x-0 border-t border-borde" style={{ bottom: `${k * 100}%` }} />)}
          </div>
          <div className="absolute inset-0 flex">
            {meses.map((m) => (
              <Globo
                key={m.mes}
                className="relative min-w-0 flex-1"
                contenido={
                  <>
                    <span className="mb-1 block font-bold">{nombreMes(m.mes)}</span>
                    <Linea nombre={a} valor={clp(valores(m)[0])} color="bg-teal" />
                    <Linea nombre={b} valor={clp(valores(m)[1])} color="bg-naranjo" />
                    <Linea nombre="Diferencia" valor={clp(valores(m)[0] - valores(m)[1])} />
                    {banco && (m.banco.entraPor.sin > 0 || m.banco.salePor.sin > 0) && (
                      <span className="mt-1 block border-t border-current/25 pt-1">
                        <Linea nombre="Entró sin clasificar" valor={clp(m.banco.entraPor.sin)} />
                        <Linea nombre="Salió sin clasificar" valor={clp(m.banco.salePor.sin)} />
                      </span>
                    )}
                    <span className="mt-1 block opacity-60">Toca para ver solo este mes</span>
                  </>
                }
              >
                <button
                  type="button"
                  aria-label={`${nombreMes(m.mes)}: ${a} ${clp(valores(m)[0])}, ${b} ${clp(valores(m)[1])}`}
                  onClick={() => alElegir(m.mes)}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setSobre(m.mes)}
                  onPointerLeave={() => setSobre(null)}
                  className={`absolute inset-0 flex flex-col rounded-lg px-px transition-colors hover:bg-tinta/[0.06] ${resaltado(m.mes) ? "bg-tinta/[0.06]" : ""}`}
                >
                  <span className="flex min-h-0 flex-1 items-end justify-center gap-[2px]">
                    {columna(m, 0)}
                    {columna(m, 1)}
                  </span>
                  <span className={`block h-6 shrink-0 py-1 text-center text-[10.5px] ${resaltado(m.mes) ? "font-bold text-tinta" : "text-gris"}`}>
                    <span className="max-sm:hidden">{MESES[Number(m.mes.slice(5, 7)) - 1]}</span>
                    <span className="sm:hidden">{MESES[Number(m.mes.slice(5, 7)) - 1][0]}</span>
                  </span>
                </button>
              </Globo>
            ))}
          </div>
        </div>
      </div>

      {banco && (
        <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gris">
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-tinta/70" /> Clasificado</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-tinta/30" /> Financiamiento</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={rayas("--color-tinta")} /> Sin clasificar</span>
        </p>
      )}
    </div>
  );
}
