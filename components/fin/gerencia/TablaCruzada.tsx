"use client";

import { useState } from "react";
import { IconChevronRight } from "@tabler/icons-react";
import { filtrarGastos, sumaDe, totalesPor, type FiltroGastos, type ItemGasto } from "@/lib/fin/panel-gastos";
import { clp } from "@/lib/fin/reglas";

/** Categorías hacia abajo, proyectos hacia el lado. Cada celda abre sus gastos. */
export default function TablaCruzada({ items, categorias, nombreProyecto, nombreCategoria, nombreSub, alAbrir }: {
  items: ItemGasto[];
  categorias: string[];
  nombreProyecto: (id: string) => string;
  nombreCategoria: (id: string) => string;
  nombreSub: (id: string | null) => string;
  alAbrir: (f: FiltroGastos) => void;
}) {
  const [abiertas, setAbiertas] = useState<string[]>([]);
  const columnas = totalesPor(items, (i) => i.proyectoId).map((x) => x.id);
  const filas = categorias.filter((id) => items.some((i) => i.categoriaId === id));
  const celda = (lista: ItemGasto[], f: FiltroGastos, fuerte = false) => {
    const monto = sumaDe(filtrarGastos(lista, f));
    if (!monto) return <span className="block px-2 py-1.5 text-right text-gris/60">—</span>;
    return (
      <button type="button" onClick={() => alAbrir(f)} className={`block w-full rounded-md px-2 py-1.5 text-right tabular-nums transition hover:bg-naranjo/[0.1] ${fuerte ? "font-bold text-tinta" : "text-tinta/85"}`}>
        {clp(monto)}
      </button>
    );
  };
  const fija = "sticky left-0 z-10 bg-superficie";
  return (
    <div className="overflow-x-auto overscroll-x-contain">
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr className="border-b border-borde text-[11px] font-semibold text-gris">
            <th scope="col" className={`${fija} min-w-[11rem] px-4 py-2 text-left`}>Categoría</th>
            {columnas.map((p) => <th key={p} scope="col" className="min-w-[8rem] max-w-[11rem] px-2 py-2 text-right align-bottom"><span className="line-clamp-2">{nombreProyecto(p)}</span></th>)}
            <th scope="col" className="min-w-[8rem] px-2 py-2 text-right align-bottom">Total</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((c) => {
            const suyos = items.filter((i) => i.categoriaId === c);
            const abierta = abiertas.includes(c);
            return [
              <tr key={c} className="border-b border-borde">
                <th scope="row" className={`${fija} px-4 py-1 text-left font-semibold text-tinta`}>
                  <button type="button" aria-expanded={abierta} onClick={() => setAbiertas(abierta ? abiertas.filter((x) => x !== c) : [...abiertas, c])} className="flex items-center gap-1 py-1 text-left max-lg:min-h-10">
                    <IconChevronRight size={14} className={`shrink-0 text-gris transition ${abierta ? "rotate-90" : ""}`} />
                    {nombreCategoria(c)}
                  </button>
                </th>
                {columnas.map((p) => <td key={p} className="px-1">{celda(suyos, { proyectoId: p, categoriaId: c })}</td>)}
                <td className="px-1">{celda(suyos, { categoriaId: c }, true)}</td>
              </tr>,
              ...(abierta
                ? totalesPor(suyos, (i) => i.subcategoriaId ?? "").map((s) => (
                    <tr key={`${c}-${s.id}`} className="border-b border-borde/60 text-xs">
                      <th scope="row" className={`${fija} py-1 pl-10 pr-4 text-left font-normal text-gris`}>{nombreSub(s.id || null)}</th>
                      {columnas.map((p) => <td key={p} className="px-1">{celda(suyos, { proyectoId: p, categoriaId: c, subcategoriaId: s.id || null })}</td>)}
                      <td className="px-1">{celda(suyos, { categoriaId: c, subcategoriaId: s.id || null }, true)}</td>
                    </tr>
                  ))
                : []),
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}
