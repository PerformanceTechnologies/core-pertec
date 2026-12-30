"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { IconChevronRight, IconDownload, IconSearch, IconX } from "@tabler/icons-react";
import { clp, fechaCl } from "@/lib/fin/reglas";

export interface FilaCajon {
  id: string;
  titulo: string;
  sub: string;
  monto: number;
  fecha: string;
  href?: string | null;
  alerta?: string | null;
}

export interface ContenidoCajon {
  titulo: string;
  sub: string;
  filas: FilaCajon[];
}

const POR_PAGINA = 60;
const sinTildes = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** CSV con punto y coma y BOM, que Excel en español abre directo. Las celdas que parecen fórmula van como texto. */
function descargar(nombre: string, filas: FilaCajon[]) {
  const celda = (v: string | number) => `"${String(typeof v === "string" && /^[=+@-]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  const lineas = [["Fecha", "Detalle", "Referencia", "Monto"], ...filas.map((f) => [fechaCl(f.fecha), f.titulo, f.sub, Math.round(f.monto)])];
  const url = URL.createObjectURL(new Blob(["\ufeff" + lineas.map((l) => l.map(celda).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${sinTildes(nombre).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/** El detalle de cualquier cifra: hoja desde abajo en el teléfono, panel a la derecha en el computador. */
export default function Cajon({ contenido, alCerrar }: { contenido: ContenidoCajon; alCerrar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busqueda, setBusqueda] = useState("");
  const [cuantos, setCuantos] = useState(POR_PAGINA);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    const antes = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = antes;
    };
  }, []);

  const q = sinTildes(busqueda.trim());
  const filas = q ? contenido.filas.filter((f) => sinTildes(`${f.titulo} ${f.sub} ${Math.round(f.monto)}`).includes(q)) : contenido.filas;
  const total = filas.reduce((s, f) => s + f.monto, 0);

  return (
    <dialog
      ref={ref}
      aria-label={contenido.titulo}
      onClose={alCerrar}
      onClick={(e) => e.target === ref.current && ref.current.close()}
      className="m-0 mt-auto flex max-h-[88dvh] w-full max-w-full flex-col overflow-hidden rounded-t-2xl border border-borde bg-superficie p-0 text-tinta shadow-2xl transition-[translate] duration-200 ease-out backdrop:bg-black/45 starting:translate-y-full motion-reduce:transition-none lg:ml-auto lg:mt-0 lg:h-dvh lg:max-h-dvh lg:w-[36rem] lg:rounded-none lg:rounded-l-2xl lg:starting:translate-x-full lg:starting:translate-y-0 [&:not([open])]:hidden"
    >
      <header className="border-b border-borde px-4 pb-3 pt-3 lg:px-5 lg:pt-5">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold leading-tight text-tinta">{contenido.titulo}</h2>
            <p className="mt-0.5 text-xs text-gris">{contenido.sub}</p>
          </div>
          <button type="button" onClick={() => ref.current?.close()} aria-label="Cerrar" className="grid size-9 shrink-0 place-items-center rounded-lg text-gris transition hover:bg-tinta/[0.06] hover:text-tinta max-lg:size-11">
            <IconX size={18} />
          </button>
        </div>
        <p className="mt-2 font-condensed text-2xl font-bold tabular-nums text-tinta">
          {clp(total)} <span className="font-sans text-xs font-normal text-gris">{filas.length} registro(s)</span>
        </p>
        <div className="mt-2 flex gap-2">
          <label className="relative min-w-0 flex-1">
            <IconSearch size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gris" />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => {
                setBusqueda(e.target.value);
                setCuantos(POR_PAGINA);
              }}
              placeholder="Buscar"
              aria-label="Buscar en el detalle"
              enterKeyHint="search"
              className="h-10 w-full rounded-lg border border-borde bg-superficie pl-9 pr-3 text-base text-tinta placeholder:text-gris focus:border-naranjo/60 focus:outline-none focus:ring-2 focus:ring-naranjo/20 lg:text-sm"
            />
          </label>
          <button type="button" disabled={filas.length === 0} onClick={() => descargar(contenido.titulo, filas)} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-borde px-3 text-xs font-bold text-tinta transition hover:border-naranjo/50 disabled:opacity-40">
            <IconDownload size={15} /> Excel
          </button>
        </div>
      </header>
      <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom,0px)]">
        {filas.length === 0 && <li className="px-5 py-10 text-center text-sm text-gris">{q ? "Nada calza con la búsqueda." : "No hay registros."}</li>}
        {filas.slice(0, cuantos).map((f) => {
          const cuerpo = (
            <>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-[13px] font-semibold text-tinta">{f.titulo}</span>
                <span className="block text-[11.5px] text-gris">{f.sub}</span>
                {f.alerta && <span className="block text-[11.5px] font-semibold text-alerta">{f.alerta}</span>}
              </span>
              <span className="shrink-0 text-[13px] font-bold tabular-nums text-tinta">{clp(f.monto)}</span>
              {f.href && <IconChevronRight size={15} className="mt-0.5 shrink-0 text-gris" />}
            </>
          );
          return (
            <li key={f.id} className="border-b border-borde last:border-b-0">
              {f.href ? (
                <Link href={f.href} className="flex items-start gap-3 px-4 py-2.5 transition hover:bg-naranjo/[0.05] lg:px-5">{cuerpo}</Link>
              ) : (
                <div className="flex items-start gap-3 px-4 py-2.5 lg:px-5">{cuerpo}</div>
              )}
            </li>
          );
        })}
        {filas.length > cuantos && (
          <li>
            <button type="button" onClick={() => setCuantos(cuantos + 200)} className="block w-full py-3 text-xs font-semibold text-naranjo hover:bg-naranjo/[0.05]">
              Ver más ({filas.length - cuantos})
            </button>
          </li>
        )}
      </ul>
    </dialog>
  );
}
