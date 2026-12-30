"use client";

import { useState } from "react";
import type { Concentracion as Datos, EstadoCliente } from "@/lib/fin/panel-proyeccion";
import { clp, clpCorto } from "@/lib/fin/reglas";
import { TARJETA } from "@/lib/estilos";
import Globo, { Linea } from "./Globo";
import { nombreMes } from "./Grafico";

const ESTADOS: { id: EstadoCliente; nombre: string; color: string }[] = [
  { id: "activo", nombre: "Con contrato activo", color: "bg-teal" },
  { id: "sin", nombre: "Sin contrato en el Core", color: "bg-aviso/70" },
  { id: "terminado", nombre: "Contrato terminado", color: "bg-tinta/30" },
];
const VISIBLES = 7;

/** De quién dependen las ventas: cuánto viene de contratos que ya terminaron y cómo ha cambiado mes a mes. */
export default function Concentracion({ datos, meses, periodo, alCliente, alEstado }: {
  datos: Datos;
  meses: ({ mes: string } & Record<EstadoCliente, number>)[];
  periodo: string;
  alCliente: (rut: string) => void;
  alEstado: (estado: EstadoCliente) => void;
}) {
  const [todos, setTodos] = useState(false);
  const { total, clientes, porEstado, tresMayores } = datos;
  const pct = (m: number) => (total > 0 ? Math.round((m / total) * 100) : 0);
  const tope = Math.max(1, ...meses.map((m) => ESTADOS.reduce((s, e) => s + Math.max(0, m[e.id]), 0)));
  const mayor = Math.max(1, ...clientes.map((c) => c.monto));
  const color = (e: EstadoCliente) => ESTADOS.find((x) => x.id === e)!.color;

  return (
    <section className={`${TARJETA} p-4 lg:p-5`}>
      <h3 className="text-sm font-bold text-tinta">De quién dependen las ventas</h3>
      <p className="text-xs text-gris">{periodo} · neto</p>

      {total <= 0 ? (
        <p className="mt-3 rounded-lg bg-tinta/[0.03] px-3 py-6 text-center text-sm text-gris">Sin ventas en este periodo.</p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap gap-x-8 gap-y-2">
            <p className="text-xs text-gris"><span className="block font-condensed text-3xl font-bold tabular-nums text-tinta">{pct(porEstado.terminado)}%</span>viene de contratos terminados</p>
            <p className="text-xs text-gris"><span className="block font-condensed text-3xl font-bold tabular-nums text-tinta">{tresMayores}%</span>lo hacen los tres mayores clientes</p>
          </div>
          <div className="mt-3 flex h-4 gap-[2px] overflow-hidden rounded-[4px]">
            {ESTADOS.filter((e) => porEstado[e.id] > 0).map((e) => <span key={e.id} className={e.color} style={{ width: `${(porEstado[e.id] / total) * 100}%` }} />)}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-2 gap-y-1">
            {ESTADOS.filter((e) => porEstado[e.id] > 0).map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => alEstado(e.id)} className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[11.5px] text-gris transition hover:bg-tinta/[0.05] max-lg:min-h-10">
                  <span className={`size-2.5 rounded-sm ${e.color}`} /> {e.nombre} <b className="tabular-nums text-tinta">{clpCorto(porEstado[e.id])}</b>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mt-4 grid gap-x-6 gap-y-4 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-semibold text-gris">Mes a mes</p>
          <div className="flex h-40 gap-[3px]">
            {meses.map((m) => (
              <Globo key={m.mes} className="relative min-w-0 flex-1" contenido={<><span className="mb-1 block font-bold">{nombreMes(m.mes)}</span>{ESTADOS.map((e) => <Linea key={e.id} nombre={e.nombre} valor={clp(m[e.id])} color={e.color} />)}</>}>
                <div className="absolute inset-0 flex flex-col justify-end gap-[2px]">
                  {[...ESTADOS].reverse().map((e) => m[e.id] > 0 && <span key={e.id} className={`block w-full ${e.color} first:rounded-t-[4px]`} style={{ height: `${(m[e.id] / tope) * 100}%` }} />)}
                </div>
              </Globo>
            ))}
          </div>
          <div className="mt-1 flex gap-[3px]">
            {meses.map((m) => <span key={m.mes} className="min-w-0 flex-1 text-center text-[10.5px] text-gris"><span className="max-sm:hidden">{nombreMes(m.mes).slice(0, 3)}</span><span className="sm:hidden">{nombreMes(m.mes)[0]}</span></span>)}
          </div>
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold text-gris">Por cliente</p>
          <ul>
            {(todos ? clientes : clientes.slice(0, VISIBLES)).map((c) => (
              <li key={c.rut}>
                <button type="button" onClick={() => alCliente(c.rut)} className="block w-full rounded-lg px-2 py-1 text-left transition hover:bg-tinta/[0.04] max-lg:min-h-11">
                  <span className="flex items-baseline justify-between gap-3 text-[13px]">
                    <span className="min-w-0 truncate font-semibold text-tinta">{c.nombre}{c.estado === "terminado" && <span className="ml-1.5 text-[10.5px] font-normal text-gris">terminado</span>}</span>
                    <span className="shrink-0 tabular-nums text-tinta">{clpCorto(c.monto)} <span className="inline-block w-8 text-right text-[11px] text-gris">{pct(c.monto)}%</span></span>
                  </span>
                  <span className="mt-1 block h-1.5 rounded-r-[4px] bg-tinta/[0.05]"><span className={`block h-1.5 rounded-r-[4px] ${color(c.estado)}`} style={{ width: `${Math.max(1, (c.monto / mayor) * 100)}%` }} /></span>
                </button>
              </li>
            ))}
            {clientes.length > VISIBLES && (
              <li><button type="button" onClick={() => setTodos(!todos)} className="w-full rounded-lg py-2 text-xs font-semibold text-naranjo hover:bg-naranjo/[0.05] max-lg:min-h-11">{todos ? "Ver menos" : `Ver los ${clientes.length}`}</button></li>
            )}
          </ul>
        </div>
      </div>
    </section>
  );
}
