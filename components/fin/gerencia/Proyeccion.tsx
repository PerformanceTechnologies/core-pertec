"use client";

import { useState } from "react";
import { IconRestore } from "@tabler/icons-react";
import { DIAS_COBRO_VENCIDO, type Proyeccion as Datos, type Supuestos } from "@/lib/fin/panel-proyeccion";
import { clp, clpCorto, diasEntre, fechaCl } from "@/lib/fin/reglas";
import { TARJETA } from "@/lib/estilos";

const CONTROLES: { id: keyof Supuestos; nombre: string; ayuda: string }[] = [
  { id: "cobros", nombre: "Ventas nuevas que se cobran al mes", ayuda: "con IVA" },
  { id: "compras", nombre: "Compras nuevas que se pagan al mes", ayuda: "con IVA" },
  { id: "fijos", nombre: "Sueldos, cotizaciones e impuestos al mes", ayuda: "salen a fin de mes" },
];
const PASO = 500_000;
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const corta = (f: string) => `${Number(f.slice(8))} ${MESES[Number(f.slice(5, 7)) - 1]}`;

/** La caja de los próximos 90 días, con supuestos que se mueven. */
export default function Proyeccion({ datos, supuestos, base, minimo, desdeHasta, alCambiar, esteMes }: {
  datos: Datos;
  supuestos: Supuestos;
  base: Supuestos;
  minimo: number;
  /** El tramo del que salen los promedios. */
  desdeHasta: string;
  alCambiar: (s: Supuestos) => void;
  /** Los sueldos e impuestos del mes en curso, que pueden haber salido ya. */
  esteMes: { nombre: string; pagado: boolean; salido: number; falta: number; alMarcar: (v: boolean) => void };
}) {
  const [sobre, setSobre] = useState<number | null>(null);
  const { puntos } = datos;
  const valores = [...puntos.flatMap((p) => [p.caja, p.sinVentas]), datos.minimo.caja];
  const arriba = Math.max(minimo, ...valores);
  const abajo = Math.min(0, ...valores);
  const margen = (arriba - abajo) * 0.08 || 1;
  const x = (i: number) => (i / (puntos.length - 1)) * 100;
  const y = (v: number) => ((arriba + margen - v) / (arriba - abajo + margen * 2)) * 100;
  const linea = (campo: "caja" | "sinVentas") => puntos.map((p, i) => `${x(i)},${y(p[campo])}`).join(" ");
  const elegido = puntos[sobre ?? puntos.length - 1];
  const tocado = base.cobros !== supuestos.cobros || base.compras !== supuestos.compras || base.fijos !== supuestos.fijos;

  // Las marcas del eje, saltando las que quedarían encimadas.
  const marcas = [0, arriba, abajo, arriba / 2, abajo / 2].reduce<number[]>((m, v) => (m.every((o) => Math.abs(y(o) - y(v)) >= 11) ? [...m, v] : m), []);
  const mover = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setSobre(Math.max(0, Math.min(puntos.length - 1, Math.round(((e.clientX - r.left) / r.width) * (puntos.length - 1)))));
  };

  return (
    <section id="caja" className={`${TARJETA} scroll-mt-4 p-4 lg:p-5`}>
      <h3 className="text-sm font-bold text-tinta">Caja de los próximos 90 días</h3>
      <p className={`mt-0.5 text-xs font-semibold ${datos.bajoMinimo ? "text-alerta" : "text-ok"}`}>
        {datos.bajoMinimo
          ? `Baja del mínimo de ${clpCorto(minimo)} el ${fechaCl(datos.bajoMinimo)}. Punto más bajo: ${clpCorto(datos.minimo.caja)} el ${fechaCl(datos.minimo.fecha)}.`
          : `Se mantiene sobre el mínimo de ${clpCorto(minimo)}. Punto más bajo: ${clpCorto(datos.minimo.caja)} el ${fechaCl(datos.minimo.fecha)}.`}
      </p>

      <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-tinta/[0.04] px-3 py-2" aria-live="polite">
        <Dato nombre={sobre === null ? `Al ${corta(elegido.fecha)}` : corta(elegido.fecha)} valor={elegido.caja} />
        <Dato nombre="Sin ventas nuevas" valor={elegido.sinVentas} />
        <span className="min-w-0 text-[11px] text-gris">
          Esa semana
          <span className="block truncate text-[12px] tabular-nums text-ok">+{clpCorto(elegido.entra)}</span>
          <span className="block truncate text-[12px] tabular-nums text-tinta">−{clpCorto(elegido.sale)}</span>
        </span>
      </div>

      <div className="mt-3 flex gap-2">
        <div className="relative w-12 shrink-0 text-right text-[10.5px] tabular-nums text-gris">
          {marcas.map((v) => <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: `${y(v)}%` }}>{clpCorto(v)}</span>)}
        </div>
        <div className="relative h-52 min-w-0 flex-1 touch-pan-y select-none lg:h-60" onPointerMove={mover} onPointerDown={mover} onPointerLeave={(e) => e.pointerType === "mouse" && setSobre(null)}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" role="img" aria-label={`Caja proyectada: hoy ${clp(puntos[0].caja)}, al final ${clp(puntos[puntos.length - 1].caja)}, mínimo ${clp(datos.minimo.caja)}`}>
            <line x1="0" x2="100" y1={y(0)} y2={y(0)} className="stroke-borde" vectorEffect="non-scaling-stroke" />
            <line x1="0" x2="100" y1={y(minimo)} y2={y(minimo)} className="stroke-alerta" strokeDasharray="6 4" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
            <polygon points={`0,${y(0)} ${linea("caja")} 100,${y(0)}`} className="fill-teal/10" />
            <polyline points={linea("sinVentas")} fill="none" className="stroke-gris" strokeWidth="1.5" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
            <polyline points={linea("caja")} fill="none" className="stroke-teal" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {sobre !== null && <span aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-tinta/30" style={{ left: `${x(sobre)}%` }} />}
          <span aria-hidden className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-superficie bg-teal" style={{ left: `${x(sobre ?? puntos.length - 1)}%`, top: `${y(elegido.caja)}%` }} />
          {datos.minimo.caja < minimo && <span aria-hidden className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-superficie bg-alerta" style={{ left: `${x(diasEntre(puntos[0].fecha, datos.minimo.fecha) / 7)}%`, top: `${y(datos.minimo.caja)}%` }} />}
        </div>
      </div>
      <div className="ml-14 mt-1 flex justify-between text-[10.5px] text-gris">
        {[0, 4, 9, 13].filter((i) => i < puntos.length).map((i) => <span key={i}>{i === 0 ? "Hoy" : corta(puntos[i].fecha)}</span>)}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gris">
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 bg-teal" /> Con ventas nuevas</span>
        <span className="flex items-center gap-1.5"><span className="w-3 border-t-2 border-dotted border-gris" /> Sin ventas nuevas</span>
        <span className="flex items-center gap-1.5"><span className="w-3 border-t-2 border-dashed border-alerta" /> Caja mínima</span>
      </div>

      <fieldset className="mt-4 space-y-3 border-t border-borde pt-3">
        <legend className="sr-only">Supuestos de la proyección</legend>
        {CONTROLES.map((c) => (
          <label key={c.id} className="block">
            <span className="flex items-baseline justify-between gap-3 text-[12.5px]">
              <span className="min-w-0 text-tinta">{c.nombre} <span className="text-[11px] text-gris">({c.ayuda})</span></span>
              <b className="shrink-0 tabular-nums text-tinta">{clpCorto(supuestos[c.id])}</b>
            </span>
            <input
              type="range" min={0} max={Math.max(20_000_000, Math.ceil((base[c.id] * 2.5) / 10_000_000) * 10_000_000)} step={PASO} value={supuestos[c.id]}
              onChange={(e) => alCambiar({ ...supuestos, [c.id]: Number(e.target.value) })}
              aria-valuetext={clp(supuestos[c.id])}
              className="h-6 w-full cursor-pointer accent-naranjo max-lg:h-10"
            />
          </label>
        ))}
        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg bg-tinta/[0.04] px-3 py-2 max-lg:min-h-11">
          <input type="checkbox" checked={esteMes.pagado} onChange={(e) => esteMes.alMarcar(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-naranjo" />
          <span className="min-w-0 text-[12.5px] text-tinta">
            Sueldos e impuestos de {esteMes.nombre} ya pagados
            <span className="block text-[11px] text-gris">
              {esteMes.pagado ? "No se resta nada más este mes." : `A fin de mes se restan ${clpCorto(esteMes.falta)}; el banco ya muestra ${clpCorto(esteMes.salido)} pagados.`}
            </span>
          </span>
        </label>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="max-w-[60ch] text-[11px] leading-snug text-gris">
            Parte con el promedio de {desdeHasta}. Las facturas abiertas se cobran o pagan al vencer; lo vencido por cobrar, en {DIAS_COBRO_VENCIDO} días. Suma lo escrito a mano en el flujo de Tesorería. Es una estimación, no un compromiso del banco.
          </p>
          {tocado && (
            <button type="button" onClick={() => alCambiar(base)} className="inline-flex items-center gap-1 rounded-lg border border-borde px-2.5 py-1.5 text-xs font-bold text-tinta hover:border-naranjo/50 max-lg:min-h-11">
              <IconRestore size={14} /> Volver al promedio
            </button>
          )}
        </div>
      </fieldset>
    </section>
  );
}

function Dato({ nombre, valor }: { nombre: string; valor: number }) {
  return (
    <span className="min-w-0 text-[11px] text-gris">
      {nombre}
      <span className={`block truncate text-[15px] font-bold tabular-nums ${valor < 0 ? "text-alerta" : "text-tinta"}`}>{clpCorto(valor)}</span>
    </span>
  );
}
