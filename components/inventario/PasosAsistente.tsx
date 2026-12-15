"use client";

import { IconCheck } from "@tabler/icons-react";

type Paso = { n: number; t: string; d: string };

/**
 * La banda de los asistentes del Inventario (operación, ajuste): título arriba y los
 * pasos numerados. Pasado el primer paso se achica a solo los pasos, y los ya hechos
 * se pueden tocar para volver.
 */
export default function PasosAsistente({
  etiqueta,
  titulo,
  bajada,
  pasos,
  actual,
  compacto,
  alVolver,
}: {
  etiqueta: string;
  titulo: string;
  bajada: string;
  pasos: Paso[];
  actual: number;
  compacto: boolean;
  alVolver: (n: number) => void;
}) {
  const pasoActual = pasos.find((p) => p.n === actual);
  return (
    <>
    {/* Celular: sin banda. «Paso 2 de 3», el nombre del paso y una barra; los pasos hechos se tocan para volver. */}
    <header className="space-y-2.5 lg:hidden">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="min-w-0 truncate text-lg font-extrabold leading-tight text-tinta">{compacto ? pasoActual?.t ?? titulo : titulo}</h2>
        <span className="shrink-0 text-xs font-semibold text-gris">Paso {actual} de {pasos.length}</span>
      </div>
      <ol className="flex gap-1.5">
        {pasos.map((p) => {
          const hecho = actual > p.n;
          return (
            <li key={p.n} className="flex-1">
              <button
                type="button"
                disabled={!hecho}
                onClick={() => alVolver(p.n)}
                aria-label={hecho ? `Volver a «${p.t}»` : p.t}
                className="flex min-h-11 w-full flex-col justify-center gap-1 text-left"
              >
                <span className={`block h-1.5 w-full rounded-full ${hecho ? "bg-emerald-500" : actual === p.n ? "bg-naranjo" : "bg-tinta/10"}`} />
                <span className={`block truncate text-[11px] font-semibold ${actual === p.n ? "text-tinta" : "text-gris"}`}>{p.t}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </header>
    <header className={`banda-contraste overflow-hidden max-lg:hidden rounded-2xl px-6 max-sm:px-4 sm:px-8 ${compacto ? "py-4 max-sm:py-3" : "py-7 max-lg:py-5"}`}>
      {!compacto && (
        <>
          <span className="flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-naranjo">
            <span className="h-px w-6 bg-naranjo" /> {etiqueta}
          </span>
          <h2 className="texto-banda mt-3 font-condensed text-3xl max-lg:text-2xl font-bold uppercase leading-tight tracking-tight sm:text-4xl">{titulo}</h2>
          <p className="texto-banda-65 mt-2 max-w-2xl text-sm max-lg:hidden">{bajada}</p>
        </>
      )}
      <ol className={`grid gap-2 max-sm:gap-1.5 ${pasos.length === 3 ? "grid-cols-3" : "grid-cols-4"} ${compacto ? "" : "mt-6 max-lg:mt-4"}`}>
        {pasos.map((p) => {
          const hecho = actual > p.n;
          const esActual = actual === p.n;
          return (
            <li key={p.n}>
              <button
                type="button"
                disabled={!hecho}
                onClick={() => alVolver(p.n)}
                title={hecho ? "Volver a este paso" : undefined}
                className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition max-sm:min-h-11 max-sm:flex-col max-sm:gap-1 max-sm:px-1.5 max-sm:py-2 max-sm:text-center ${
                  esActual ? "border-naranjo bg-naranjo/15" : "borde-banda"
                } ${hecho ? "cursor-pointer hover:border-naranjo/60" : "cursor-default"}`}
              >
                <span
                  className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                    hecho ? "bg-emerald-500 text-white" : esActual ? "bg-naranjo text-white" : "texto-banda-45 border borde-banda"
                  }`}
                >
                  {hecho ? <IconCheck size={15} /> : p.n}
                </span>
                <span className="min-w-0 max-sm:w-full">
                  <span className={`block text-sm font-bold max-sm:truncate max-sm:text-[11px] ${esActual || hecho ? "texto-banda" : "texto-banda-65"}`}>{p.t}</span>
                  <span className="texto-banda-45 block text-[11px] max-sm:hidden">{p.d}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </header>
    </>
  );
}
