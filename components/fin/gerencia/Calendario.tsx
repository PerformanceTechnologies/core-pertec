"use client";

import type { Calendario as Datos, DiaCalendario } from "@/lib/fin/panel-proyeccion";
import type { FacturaPanel } from "@/lib/fin/panel-gerencia";
import { clpCorto, fechaCl } from "@/lib/fin/reglas";
import { TARJETA } from "@/lib/estilos";
import Globo, { Linea } from "./Globo";

const DIAS = ["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** «19,9M», «514k»: lo que cabe en una casilla de teléfono. */
const mini = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString("es-CL", { maximumFractionDigits: n >= 10_000_000 ? 0 : 1 })}M` : `${Math.max(1, Math.round(n / 1000))}k`);

/** Cinco semanas de vencimientos. Cada día con facturas se toca para ver cuáles son. */
export default function Calendario({ datos, hoy, alAbrir }: { datos: Datos; hoy: string; alAbrir: (titulo: string, facturas: FacturaPanel[]) => void }) {
  const mayor = Math.max(1, ...datos.dias.map((d) => d.pagar));
  const resumen = (titulo: string, x: { cobrar: number; pagar: number; facturas: FacturaPanel[] }, tono: string) => (
    <button type="button" disabled={x.facturas.length === 0} onClick={() => alAbrir(titulo, x.facturas)} className="min-w-0 flex-1 rounded-lg bg-tinta/[0.04] px-2.5 py-1.5 text-left transition hover:bg-tinta/[0.08] disabled:pointer-events-none disabled:opacity-60">
      <span className={`block text-[11px] font-semibold ${tono}`}>{titulo}</span>
      <span className="block truncate text-[12px] tabular-nums text-tinta">Pagar <b>{clpCorto(x.pagar)}</b></span>
      <span className="block truncate text-[12px] tabular-nums text-tinta">Cobrar <b>{clpCorto(x.cobrar)}</b></span>
    </button>
  );

  const casilla = (d: DiaCalendario) => {
    const dia = Number(d.fecha.slice(8));
    const esHoy = d.fecha === hoy;
    const rotulo = dia === 1 ? `${dia} ${MESES[Number(d.fecha.slice(5, 7)) - 1]}` : String(dia);
    const cuerpo = (
      <>
        {d.pagar > 0 && <span aria-hidden className="absolute inset-0 rounded-md bg-naranjo" style={{ opacity: 0.1 + 0.22 * (d.pagar / mayor) }} />}
        <span className={`relative block text-[10.5px] ${esHoy ? "font-bold text-tinta" : "text-gris"}`}>{rotulo}</span>
        {d.pagar > 0 && <span className="relative block truncate text-[10.5px] font-bold tabular-nums text-tinta">{mini(d.pagar)}</span>}
        {d.cobrar > 0 && <span className="relative block truncate text-[10.5px] font-bold tabular-nums text-ok">+{mini(d.cobrar)}</span>}
      </>
    );
    const clase = `relative flex h-14 w-full flex-col rounded-md px-1 pt-0.5 text-left ${esHoy ? "ring-2 ring-tinta/70" : ""} ${d.fecha < hoy ? "opacity-40" : "bg-tinta/[0.035]"}`;
    if (d.facturas.length === 0) return <span key={d.fecha} className={clase}>{cuerpo}</span>;
    return (
      <Globo key={d.fecha} contenido={<><span className="mb-1 block font-bold">{fechaCl(d.fecha)}</span><Linea nombre="Por pagar" valor={clpCorto(d.pagar)} color="bg-naranjo" /><Linea nombre="Por cobrar" valor={clpCorto(d.cobrar)} color="bg-teal" /><Linea nombre="Facturas" valor={String(d.facturas.length)} /></>}>
        <button type="button" aria-label={`${fechaCl(d.fecha)}: por pagar ${clpCorto(d.pagar)}, por cobrar ${clpCorto(d.cobrar)}`} onClick={() => alAbrir(`Vence el ${fechaCl(d.fecha)}`, d.facturas)} className={`${clase} transition hover:brightness-95 active:scale-[0.97]`}>{cuerpo}</button>
      </Globo>
    );
  };

  const proximas = datos.dias.flatMap((d) => d.facturas).slice(0, 5);

  return (
    <section className={`${TARJETA} p-4 max-sm:px-3 lg:p-5`}>
      <h3 className="text-sm font-bold text-tinta">Calendario de vencimientos</h3>
      <p className="mb-2 text-xs text-gris">Próximas 5 semanas. Número: a pagar. Con «+»: a cobrar. k = miles, M = millones.</p>
      <div className="mb-3 flex gap-2">
        {resumen("Ya vencido", datos.vencido, "text-alerta")}
        {resumen("Más adelante", datos.despues, "text-gris")}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {DIAS.map((d) => <span key={d} className="text-center text-[10.5px] font-semibold text-gris">{d}</span>)}
        {datos.dias.map(casilla)}
      </div>
      {proximas.length > 0 && (
        <div className="mt-4 border-t border-borde pt-3">
          <p className="text-xs font-semibold text-gris">Lo próximo</p>
          <ul>
            {proximas.map((f) => (
              <li key={f.id}>
                <button type="button" onClick={() => alAbrir(`Vence el ${fechaCl(f.vence)}`, datos.dias.find((d) => d.fecha === f.vence)!.facturas)} className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left transition hover:bg-tinta/[0.04] max-lg:min-h-11">
                  <span className="w-12 shrink-0 text-[11.5px] tabular-nums text-gris">{Number(f.vence.slice(8))} {MESES[Number(f.vence.slice(5, 7)) - 1]}</span>
                  <span className="min-w-0 flex-1 truncate text-[12.5px] text-tinta">{f.nombre}</span>
                  <span className={`shrink-0 text-[12.5px] font-bold tabular-nums ${f.emitida ? "text-ok" : "text-tinta"}`}>{f.emitida ? "+" : ""}{clpCorto(f.saldo)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
