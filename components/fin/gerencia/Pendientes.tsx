"use client";

import Link from "next/link";
import { TRAMOS, type Pendiente, type TramoId } from "@/lib/fin/panel-gerencia";
import { clp, clpCorto, fechaCl } from "@/lib/fin/reglas";
import { TARJETA } from "@/lib/estilos";
import Globo, { Linea } from "./Globo";

const COLOR: Record<TramoId, string> = { "vencido-30": "bg-alerta", vencido: "bg-alerta/55", semana: "bg-aviso", mes: "bg-tinta/40", despues: "bg-tinta/20" };

/** Lo que falta cobrar o pagar: por antigüedad y por persona. Cada tramo, nombre y total abre sus facturas. */
export default function Pendientes({ titulo, quienes, pendiente, desde, alTodo, alTramo, alQuien }: {
  titulo: string;
  quienes: string;
  pendiente: Pendiente;
  desde: string | null;
  alTodo: () => void;
  alTramo: (id: TramoId) => void;
  alQuien: (rut: string) => void;
}) {
  const { total, vencido, tramos, porQuien, porConciliar } = pendiente;
  const mayor = Math.max(1, ...porQuien.map((q) => q.monto));
  return (
    <section className={`${TARJETA} p-4 lg:p-5`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-tinta">{titulo}</h3>
          <p className="text-xs text-gris">A hoy, con IVA{vencido > 0 && <> · <span className="font-semibold text-alerta">{clpCorto(vencido)} vencido</span></>}</p>
        </div>
        <button type="button" onClick={alTodo} disabled={total === 0} className="shrink-0 rounded-lg px-2 py-1 text-right transition hover:bg-tinta/[0.05] disabled:pointer-events-none">
          <span className="block font-condensed text-2xl font-bold tabular-nums text-tinta">{clp(total)}</span>
          <span className="block text-[11px] text-gris">{pendiente.facturas.length} factura(s)</span>
        </button>
      </div>

      {total === 0 ? (
        <p className="mt-3 rounded-lg bg-tinta/[0.03] px-3 py-4 text-center text-sm text-gris">No hay facturas abiertas.</p>
      ) : (
        <>
          <div className="@container mt-3 flex h-3 gap-[2px] overflow-hidden rounded-[4px]">
            {tramos.filter((t) => t.monto > 0).map((t) => (
              <Globo key={t.id} className="h-3 min-w-1" contenido={<><span className="mb-1 block font-bold">{TRAMOS.find((x) => x.id === t.id)!.nombre}</span><Linea nombre="Monto" valor={clp(t.monto)} /><Linea nombre="Facturas" valor={String(t.n)} /></>}>
                <button type="button" tabIndex={-1} aria-hidden onClick={() => alTramo(t.id)} className={`block h-3 ${COLOR[t.id]} transition hover:brightness-110`} style={{ width: `${(t.monto / total) * 100}cqw` }} />
              </Globo>
            ))}
          </div>
          <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3">
            {tramos.filter((t) => t.n > 0).map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => alTramo(t.id)} className="w-full rounded-md px-1.5 py-1 text-left transition hover:bg-tinta/[0.05] max-lg:min-h-11">
                  <span className="flex items-center gap-1.5 text-[11px] text-gris">
                    <span className={`size-2 rounded-sm ${COLOR[t.id]}`} />
                    {t.id.startsWith("vencido") ? `Vencido ${TRAMOS.find((x) => x.id === t.id)!.corto}` : t.id === "despues" ? "Más adelante" : `Vence ${TRAMOS.find((x) => x.id === t.id)!.corto}`}
                  </span>
                  <span className="block text-[13px] font-bold tabular-nums text-tinta">{clpCorto(t.monto)}</span>
                </button>
              </li>
            ))}
          </ul>

          <p className="mt-3 text-xs font-semibold text-gris">{quienes}</p>
          <ul className="mt-1">
            {porQuien.slice(0, 5).map((q) => (
              <li key={q.rut}>
                <button type="button" onClick={() => alQuien(q.rut)} className="block w-full rounded-lg px-2 py-1.5 text-left transition hover:bg-tinta/[0.04] max-lg:min-h-11">
                  <span className="flex items-baseline justify-between gap-3 text-[13px]">
                    <span className="min-w-0 truncate font-semibold text-tinta">{q.nombre}</span>
                    <span className="shrink-0 tabular-nums text-tinta">{clpCorto(q.monto)}</span>
                  </span>
                  <span className="mt-1 flex h-1.5 rounded-r-[4px] bg-tinta/[0.05]">
                    {q.vencido > 0 && <span className="h-1.5 bg-alerta" style={{ width: `${(q.vencido / mayor) * 100}%` }} />}
                    <span className="h-1.5 rounded-r-[4px] bg-tinta/35" style={{ width: `${((q.monto - q.vencido) / mayor) * 100}%` }} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {porConciliar.n > 0 && (
        <p className="mt-3 border-t border-borde pt-2.5 text-[11.5px] leading-snug text-gris">
          Fuera de esta cifra: {porConciliar.n} factura(s){desde ? ` anteriores al ${fechaCl(desde)}` : ""} por {clpCorto(porConciliar.total)} sin conciliar; no se sabe si ya se pagaron.{" "}
          <Link href="/gestion-financiera/tesoreria" className="font-semibold text-naranjo hover:underline">Ir a Tesorería</Link>
        </p>
      )}
    </section>
  );
}
