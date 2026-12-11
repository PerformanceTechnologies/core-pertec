"use client";

import { useState } from "react";
import type { Objetivo } from "@/lib/proyectos";
import { colorDe, diasEntre, fmtCLP, fmtMes, parseFecha, sumarDias } from "@/lib/proyectos-utilidades";
import { TARJETA } from "@/lib/estilos";

const ANCHO_DIA = 28;
const ANCHO_LABEL = 240;

export default function Gantt({
  objetivos,
  gastosPorObjetivo,
  mostrarGastos = true,
  puedeEditar,
  puedeAlternar,
  onAlternar,
  onEditar,
}: {
  objetivos: Objetivo[];
  gastosPorObjetivo: Record<string, { gastado: number; count: number }>;
  // false para el rol que no ve Gastos: la API ya no le manda las partidas, así que
  // "Gastado $0 / Disponible" en el tooltip sería un dato falso, no un dato oculto.
  mostrarGastos?: boolean;
  puedeEditar: boolean;
  puedeAlternar: boolean;
  onAlternar: (o: Objetivo) => void;
  onEditar: (o: Objetivo) => void;
}) {
  const [hoverId, setHoverId] = useState<string | null>(null);
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const starts = objetivos.map((o) => parseFecha(o.fecha_inicio).getTime());
  const ends = objetivos.map((o) => parseFecha(o.fecha_fin).getTime());
  const minTs = Math.min(hoy.getTime(), ...starts);
  const maxTs = Math.max(hoy.getTime(), ...ends);
  const inicio = sumarDias(new Date(minTs), -3);
  const fin = sumarDias(new Date(maxTs), 3);
  const totalDias = diasEntre(inicio, fin) + 1;

  const dias: Date[] = [];
  for (let i = 0; i < totalDias; i++) dias.push(sumarDias(inicio, i));

  const gruposMes: { start: number; len: number; label: string; anio: number }[] = [];
  let mesActual: string | null = null;
  let inicioRun = 0;
  let largoRun = 0;
  dias.forEach((d, i) => {
    const clave = `${d.getFullYear()}-${d.getMonth()}`;
    if (clave !== mesActual) {
      if (mesActual !== null) {
        gruposMes.push({
          start: inicioRun,
          len: largoRun,
          label: fmtMes(dias[inicioRun]),
          anio: dias[inicioRun].getFullYear(),
        });
      }
      mesActual = clave;
      inicioRun = i;
      largoRun = 1;
    } else {
      largoRun++;
    }
  });
  gruposMes.push({
    start: inicioRun,
    len: largoRun,
    label: fmtMes(dias[inicioRun]),
    anio: dias[inicioRun].getFullYear(),
  });

  const colHoy = diasEntre(inicio, hoy);
  // La columna de nombres se angosta en el celular (variable CSS) para que se vean más días.
  const gridTemplateColumns = `var(--ancho-label, ${ANCHO_LABEL}px) repeat(${totalDias}, ${ANCHO_DIA}px)`;

  return (
    <div className={`animar-revelar overflow-x-auto ${TARJETA}`}>
      <div className="grid max-lg:[--ancho-label:136px]" style={{ gridTemplateColumns }}>
        <div className="sticky left-0 z-10 border-b border-r border-borde bg-crema" />
        {gruposMes.map((g, i) => (
          <div
            key={`m${i}`}
            className="flex items-baseline gap-1 border-b border-borde bg-crema px-2 py-1 text-[10px] font-semibold uppercase text-tinta/70"
            style={{ gridColumn: `${g.start + 2} / span ${g.len}` }}
          >
            {g.label} <span className="text-tinta/40">{g.anio}</span>
          </div>
        ))}

        <div className="sticky left-0 z-10 border-b border-r border-borde bg-crema px-2.5 py-1 text-[10px] font-semibold uppercase text-tinta/45">
          Objetivo
        </div>
        {dias.map((d, i) => {
          const esHoy = d.getTime() === hoy.getTime();
          const esFinDeSemana = d.getDay() === 0 || d.getDay() === 6;
          return (
            <div
              key={`d${i}`}
              className={`flex flex-col items-center border-b border-borde py-0.5 text-[9px] ${
                esHoy
                  ? "bg-naranjo/10 font-bold text-naranjo"
                  : esFinDeSemana
                    ? "bg-crema/70 text-tinta/40"
                    : "text-tinta/50"
              }`}
            >
              <span>{d.getDate()}</span>
              <span>{["D", "L", "M", "M", "J", "V", "S"][d.getDay()]}</span>
            </div>
          );
        })}

        {objetivos.map((o, idx) => {
          const s = parseFecha(o.fecha_inicio);
          const e = parseFecha(o.fecha_fin);
          const colInicio = diasEntre(inicio, s);
          const span = diasEntre(s, e) + 1;
          const color = colorDe(o.color);
          const fila = 3 + idx;
          const diasTotales = span;
          const titulo = `${o.titulo} · ${diasTotales} día${diasTotales === 1 ? "" : "s"}${
            o.responsables.length ? " · " + o.responsables.join(", ") : ""
          }`;
          return (
            <div key={o.id} className="contents">
              <div
                style={{ gridRow: fila, gridColumn: 1 }}
                className="sticky left-0 z-10 flex items-center gap-1.5 border-b border-r border-borde bg-superficie px-2.5 py-1.5"
              >
                <input
                  type="checkbox"
                  checked={o.hecho}
                  disabled={!puedeAlternar}
                  onChange={() => onAlternar(o)}
                  className="h-3.5 w-3.5 shrink-0 accent-naranjo max-lg:h-5 max-lg:w-5"
                />
                <button
                  type="button"
                  onClick={() => onEditar(o)}
                  disabled={!puedeEditar}
                  className="truncate text-left text-xs text-tinta disabled:cursor-default"
                  title={titulo}
                >
                  <span className={o.hecho ? "text-tinta/40 line-through" : ""}>{o.titulo}</span>
                </button>
              </div>
              {dias.map((d, i) => {
                const esHoy = d.getTime() === hoy.getTime();
                const esFinDeSemana = d.getDay() === 0 || d.getDay() === 6;
                return (
                  <div
                    key={`c${o.id}_${i}`}
                    style={{ gridRow: fila, gridColumn: i + 2 }}
                    className={`border-b border-borde/60 ${esHoy ? "bg-naranjo/5" : esFinDeSemana ? "bg-crema/50" : ""}`}
                  />
                );
              })}
              <div
                style={{ gridRow: fila, gridColumn: `${colInicio + 2} / span ${span}` }}
                className="relative z-[1] my-1"
                onMouseEnter={() => setHoverId(o.id)}
                onMouseLeave={() => setHoverId((id) => (id === o.id ? null : id))}
              >
                <button
                  type="button"
                  title={titulo}
                  onClick={() => onEditar(o)}
                  disabled={!puedeEditar}
                  style={{
                    background: o.hecho
                      ? color.soft
                      : `linear-gradient(135deg, ${color.bg} 0%, ${color.bg} 65%, rgba(0,0,0,.18) 100%)`,
                    borderColor: color.edge,
                    color: o.hecho ? "var(--color-tinta)" : color.txt,
                    opacity: o.hecho ? 0.7 : 1,
                  }}
                  className="mx-0.5 flex h-6 w-[calc(100%-4px)] items-center truncate rounded-[3px] border px-2.5 text-[10.5px] font-semibold tracking-wide transition hover:-translate-y-px hover:shadow-[0_6px_18px_rgba(12,10,9,.14)] hover:brightness-[1.06] disabled:cursor-default"
                >
                  <span className={o.hecho ? "truncate line-through" : "truncate"}>{o.titulo}</span>
                  {o.hecho && <span className="ml-1">✓</span>}
                </button>

                {hoverId === o.id &&
                  (() => {
                    const gasto = mostrarGastos ? gastosPorObjetivo[o.id] : undefined;
                    const presupuestoObjetivo = Number(o.presupuesto) || 0;
                    if (!gasto && presupuestoObjetivo === 0) return null;
                    const gastado = gasto?.gastado ?? 0;
                    const disponible = presupuestoObjetivo - gastado;
                    const sobre = presupuestoObjetivo > 0 && gastado > presupuestoObjetivo;
                    return (
                      <div className="pointer-events-none absolute left-0.5 top-full z-20 mt-1 w-52 rounded-lg border border-borde bg-superficie p-2.5 text-left shadow-[0_12px_28px_rgba(12,10,9,.16)]">
                        <p className="truncate text-[11px] font-semibold text-tinta">{o.titulo}</p>
                        <div className="mt-1.5 flex flex-col gap-0.5 text-[10px] text-tinta/60">
                          {presupuestoObjetivo > 0 && (
                            <span>
                              Presupuesto{" "}
                              <strong className="text-tinta">{fmtCLP(presupuestoObjetivo)}</strong>
                            </span>
                          )}
                          {mostrarGastos && (
                          <span>
                            Gastado{" "}
                            <strong className={sobre ? "text-red-600" : "text-tinta"}>
                              {fmtCLP(gastado)}
                            </strong>
                            {gasto && ` · ${gasto.count} partida${gasto.count === 1 ? "" : "s"}`}
                          </span>
                          )}
                          {mostrarGastos && presupuestoObjetivo > 0 && (
                            <span>
                              {sobre ? "Sobregiro" : "Disponible"}{" "}
                              <strong className={sobre ? "text-red-600" : "text-tinta"}>
                                {fmtCLP(Math.abs(disponible))}
                              </strong>
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })()}
              </div>
            </div>
          );
        })}

        {colHoy >= 0 && colHoy < totalDias && (
          <div
            className="w-0.5 justify-self-center bg-naranjo"
            style={{
              gridColumn: colHoy + 2,
              gridRow: `3 / span ${objetivos.length}`,
              boxShadow: "0 0 8px rgba(200,82,23,.4)",
            }}
          />
        )}
      </div>
    </div>
  );
}
