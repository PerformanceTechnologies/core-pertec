"use client";

import Link from "next/link";
import { useState } from "react";
import { IconChevronRight, IconX } from "@tabler/icons-react";
import { SIN_PROYECTO, SIN_TIPO, filtrarGastos, sumaDe, totalesPor, type FiltroGastos, type Gastos, type ItemGasto } from "@/lib/fin/panel-gastos";
import { clp, clpCorto } from "@/lib/fin/reglas";
import { TARJETA } from "@/lib/estilos";

export interface ProyectoPanel {
  id: string;
  nombre: string;
  activo: boolean;
  general: boolean;
}
export interface CategoriaPanel {
  id: string;
  nombre: string;
  subcategorias: { id: string; nombre: string }[];
}

const POR_PAGINA = 50;
const ORIGEN = { banco: "Banco", rendicion: "Rendición", factoring: "Factoring", honorarios: "Honorarios" } as const;
const fecha = (f: string) => `${f.slice(8, 10)}-${f.slice(5, 7)}-${f.slice(0, 4)}`;

/**
 * Cuánto se gastó, dónde y en qué. Las barras y las celdas de la tabla filtran el detalle de abajo; todo se calcula
 * aquí sobre los gastos del periodo, así que filtrar es inmediato.
 */
export default function PanelGastos({ gastos, proyectos, categorias }: { gastos: Gastos; proyectos: ProyectoPanel[]; categorias: CategoriaPanel[] }) {
  const { items, porClasificar } = gastos;
  const [filtro, setFiltro] = useState<FiltroGastos>({});
  const [abiertas, setAbiertas] = useState<string[]>([]);
  const [cuantos, setCuantos] = useState(POR_PAGINA);

  const nombreProyecto = (id: string) => (id === SIN_PROYECTO ? "Sin proyecto" : proyectos.find((p) => p.id === id)?.nombre ?? "Proyecto");
  const nombreCategoria = (id: string) => (id === SIN_TIPO ? "Sin tipo de gasto" : categorias.find((c) => c.id === id)?.nombre ?? "Categoría");
  const nombreSub = (id: string | null) => (id ? categorias.flatMap((c) => c.subcategorias).find((s) => s.id === id)?.nombre ?? "Subcategoría" : "Sin subcategoría");

  const filtrar = (f: FiltroGastos) => {
    setFiltro(f);
    setCuantos(POR_PAGINA);
  };

  const total = sumaDe(items);
  const general = proyectos.find((p) => p.general)?.id;
  const enGeneral = sumaDe(items.filter((i) => i.proyectoId === general));
  const sinProyecto = sumaDe(items.filter((i) => i.proyectoId === SIN_PROYECTO));
  const enContratos = total - enGeneral - sinProyecto;

  // «Dónde» responde al filtro de categoría y «en qué» al de proyecto: así cada lista sigue mostrando todas sus opciones.
  const baseDonde = filtrarGastos(items, { categoriaId: filtro.categoriaId, subcategoriaId: filtro.subcategoriaId });
  const baseQue = filtrarGastos(items, { proyectoId: filtro.proyectoId });
  const porProyecto = totalesPor(baseDonde, (i) => i.proyectoId);
  // Los proyectos activos aparecen aunque no tengan gasto: que un contrato esté en cero también es información.
  const donde = [...porProyecto, ...proyectos.filter((p) => p.activo && !porProyecto.some((x) => x.id === p.id)).map((p) => ({ id: p.id, monto: 0 }))];
  const enQue = totalesPor(baseQue, (i) => i.categoriaId);

  // La tabla: categorías hacia abajo, proyectos hacia el lado.
  const columnas = totalesPor(items, (i) => i.proyectoId).map((x) => x.id).sort((a, b) => Number(a === SIN_PROYECTO) - Number(b === SIN_PROYECTO));
  const filas = [...categorias.map((c) => c.id), SIN_TIPO].filter((id) => items.some((i) => i.categoriaId === id));

  const detalle = [...filtrarGastos(items, filtro)].sort((a, b) => b.monto - a.monto);
  const chips = [
    filtro.proyectoId !== undefined ? nombreProyecto(filtro.proyectoId) : null,
    filtro.categoriaId !== undefined ? nombreCategoria(filtro.categoriaId) : null,
    filtro.subcategoriaId !== undefined ? nombreSub(filtro.subcategoriaId) : null,
  ].filter(Boolean) as string[];

  const celda = (lista: ItemGasto[], f: FiltroGastos, fuerte = false) => {
    const monto = sumaDe(filtrarGastos(lista, f));
    const elegida = filtro.proyectoId === f.proyectoId && filtro.categoriaId === f.categoriaId && filtro.subcategoriaId === f.subcategoriaId && chips.length > 0;
    if (!monto) return <span className="block px-2 py-1.5 text-right text-gris/60">—</span>;
    return (
      <button
        type="button"
        onClick={() => filtrar(elegida ? {} : f)}
        title={clp(monto)}
        className={`block w-full rounded-md px-2 py-1.5 text-right tabular-nums transition hover:bg-naranjo/[0.1] ${elegida ? "bg-naranjo/[0.14]" : ""} ${fuerte ? "font-bold text-tinta" : "text-tinta/85"}`}
      >
        {clp(monto)}
      </button>
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Cifra etiqueta="Gastado en el periodo" valor={clp(total)} detalle="Pagado, con IVA" grande />
        <Cifra etiqueta="En contratos y trabajos" valor={clp(enContratos)} detalle={parte(enContratos, total)} />
        <Cifra etiqueta="General de la empresa" valor={clp(enGeneral)} detalle={parte(enGeneral, total)} />
        <Link href="/gestion-financiera/tesoreria" className={`${TARJETA} block p-4 transition hover:border-naranjo/50 max-sm:p-3`}>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gris">Falta clasificar</p>
          <p className={`mt-1 font-condensed text-2xl font-bold tabular-nums max-sm:text-xl ${porClasificar.movimientos ? "text-aviso" : "text-ok"}`}>{clp(porClasificar.monto)}</p>
          <p className="text-[11px] text-gris">{porClasificar.movimientos ? `${porClasificar.movimientos} salida(s) del banco fuera de las cifras · ir a Tesorería` : "Todo el banco del periodo está clasificado"}</p>
        </Link>
      </div>

      {items.length === 0 ? (
        <p className={`${TARJETA} p-6 text-center text-sm text-gris`}>No hay gastos clasificados en este periodo.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Barras
              titulo="Dónde se gastó"
              filas={donde.map((x) => ({ ...x, nombre: nombreProyecto(x.id) }))}
              elegido={filtro.proyectoId}
              alElegir={(id) => filtrar({ ...filtro, proyectoId: filtro.proyectoId === id ? undefined : id })}
            />
            <Barras
              titulo="En qué se gastó"
              filas={enQue.map((x) => ({ ...x, nombre: nombreCategoria(x.id) }))}
              elegido={filtro.categoriaId}
              alElegir={(id) => filtrar({ proyectoId: filtro.proyectoId, categoriaId: filtro.categoriaId === id ? undefined : id })}
            />
          </div>

          <section className={`${TARJETA} overflow-hidden`}>
            <h3 className="border-b border-borde px-4 py-3 text-sm font-bold text-tinta">Categoría por proyecto</h3>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-borde bg-tinta/[0.03] text-[11px] font-semibold uppercase tracking-wide text-gris">
                    <th scope="col" className="sticky left-0 z-10 min-w-[12rem] bg-superficie px-4 py-2 text-left">Categoría</th>
                    {columnas.map((p) => (
                      <th key={p} scope="col" className="min-w-[8rem] max-w-[11rem] px-2 py-2 text-right align-bottom normal-case">
                        <span className="line-clamp-2">{nombreProyecto(p)}</span>
                      </th>
                    ))}
                    <th scope="col" className="min-w-[8rem] px-2 py-2 text-right align-bottom">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((c) => {
                    const deLaCategoria = items.filter((i) => i.categoriaId === c);
                    const subs = totalesPor(deLaCategoria, (i) => i.subcategoriaId ?? "");
                    const abierta = abiertas.includes(c);
                    return [
                      <tr key={c} className="border-b border-borde">
                        <th scope="row" className="sticky left-0 z-10 bg-superficie px-4 py-1 text-left font-semibold text-tinta">
                          {c === SIN_TIPO ? (
                            nombreCategoria(c)
                          ) : (
                            <button type="button" aria-expanded={abierta} onClick={() => setAbiertas(abierta ? abiertas.filter((x) => x !== c) : [...abiertas, c])} className="flex items-center gap-1 py-1 text-left">
                              <IconChevronRight size={14} className={`shrink-0 text-gris transition ${abierta ? "rotate-90" : ""}`} />
                              {nombreCategoria(c)}
                            </button>
                          )}
                        </th>
                        {columnas.map((p) => <td key={p} className="px-1">{celda(deLaCategoria, { proyectoId: p, categoriaId: c })}</td>)}
                        <td className="px-1">{celda(deLaCategoria, { categoriaId: c }, true)}</td>
                      </tr>,
                      ...(abierta
                        ? subs.map((s) => (
                            <tr key={`${c}-${s.id}`} className="border-b border-borde/60 bg-tinta/[0.015] text-xs">
                              <th scope="row" className="sticky left-0 z-10 bg-superficie py-1 pl-10 pr-4 text-left font-normal text-gris">{nombreSub(s.id || null)}</th>
                              {columnas.map((p) => <td key={p} className="px-1">{celda(deLaCategoria, { proyectoId: p, categoriaId: c, subcategoriaId: s.id || null })}</td>)}
                              <td className="px-1">{celda(deLaCategoria, { categoriaId: c, subcategoriaId: s.id || null }, true)}</td>
                            </tr>
                          ))
                        : []),
                    ];
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-tinta/[0.03] font-bold">
                    <th scope="row" className="sticky left-0 z-10 bg-superficie px-4 py-2 text-left text-tinta">Total</th>
                    {columnas.map((p) => <td key={p} className="px-1 py-1">{celda(items, { proyectoId: p }, true)}</td>)}
                    <td className="px-3 py-2 text-right tabular-nums text-tinta">{clp(total)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          <section className={`${TARJETA} overflow-hidden`}>
            <div className="flex flex-wrap items-center gap-2 border-b border-borde px-4 py-3">
              <h3 className="text-sm font-bold text-tinta">Detalle</h3>
              {chips.length > 0 && (
                <button type="button" onClick={() => filtrar({})} className="inline-flex items-center gap-1.5 rounded-full bg-naranjo/[0.1] px-3 py-1 text-xs font-semibold text-tinta max-lg:min-h-11">
                  {chips.join(" · ")} <IconX size={13} />
                </button>
              )}
              <p className="ml-auto text-xs text-gris">
                {detalle.length} gasto(s) · <span className="font-bold tabular-nums text-tinta">{clp(sumaDe(detalle))}</span>
              </p>
            </div>
            <ul>
              {detalle.slice(0, cuantos).map((i) => (
                <li key={i.id} className="flex items-start gap-3 border-b border-borde px-4 py-2.5 last:border-b-0">
                  <span className="w-[5.5rem] shrink-0 pt-0.5 text-xs tabular-nums text-gris max-sm:hidden">{fecha(i.fecha)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[13px] font-semibold text-tinta">
                      {i.href ? <Link href={i.href} className="underline decoration-borde underline-offset-2 hover:text-naranjo">{i.texto}</Link> : i.texto}
                    </span>
                    <span className="block text-[11px] text-gris">
                      <span className="sm:hidden">{fecha(i.fecha)} · </span>
                      {nombreProyecto(i.proyectoId)} · {nombreCategoria(i.categoriaId)}
                      {i.subcategoriaId ? ` / ${nombreSub(i.subcategoriaId)}` : ""} · {ORIGEN[i.origen]}
                      {i.detalle ? ` · ${i.detalle}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-[13px] font-bold tabular-nums text-tinta">{clp(i.monto)}</span>
                </li>
              ))}
            </ul>
            {detalle.length > cuantos && (
              <button type="button" onClick={() => setCuantos(cuantos + 200)} className="block w-full border-t border-borde py-3 text-xs font-semibold text-naranjo hover:bg-naranjo/[0.05]">
                Ver más ({detalle.length - cuantos})
              </button>
            )}
          </section>
        </>
      )}

      <p className="text-xs text-gris">
        Suma las salidas del banco clasificadas, las boletas de los informes aprobados de Rendir gastos y el costo del factoring. No cuenta traspasos, financiamiento ni la
        entrega de fondos por rendir. Un gasto que no pide proyecto (comisiones, impuestos, sueldos) queda en el general. Todavía no suma boletas de honorarios pagadas fuera
        del banco ni reparte los sueldos por contrato.
      </p>
    </div>
  );
}

const parte = (x: number, total: number) => (total > 0 ? `${Math.round((x / total) * 100)}% del total` : "—");

function Cifra({ etiqueta, valor, detalle, grande = false }: { etiqueta: string; valor: string; detalle: string; grande?: boolean }) {
  return (
    <div className={`${TARJETA} p-4 max-sm:p-3`}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gris">{etiqueta}</p>
      <p className={`mt-1 font-condensed font-bold tabular-nums text-tinta ${grande ? "text-3xl max-sm:text-2xl" : "text-2xl max-sm:text-xl"}`}>{valor}</p>
      <p className="text-[11px] text-gris">{detalle}</p>
    </div>
  );
}

/** Barras horizontales de un solo color (es una sola medida), con su monto escrito. Cada una filtra el detalle. */
function Barras({ titulo, filas, elegido, alElegir }: { titulo: string; filas: { id: string; nombre: string; monto: number }[]; elegido: string | undefined; alElegir: (id: string) => void }) {
  const mayor = Math.max(1, ...filas.map((f) => f.monto));
  const total = filas.reduce((s, f) => s + f.monto, 0);
  return (
    <section className={`${TARJETA} p-4`}>
      <h3 className="mb-2 text-sm font-bold text-tinta">{titulo}</h3>
      <ul className="space-y-0.5">
        {filas.map((f) => {
          const on = elegido === f.id;
          return (
            <li key={f.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => alElegir(f.id)}
                title={`${f.nombre}: ${clp(f.monto)}`}
                className={`block w-full rounded-lg px-2 py-1.5 text-left transition hover:bg-naranjo/[0.06] max-lg:min-h-11 ${on ? "bg-naranjo/[0.1]" : ""} ${elegido !== undefined && !on ? "opacity-55" : ""}`}
              >
                <span className="flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="min-w-0 truncate font-semibold text-tinta">{f.nombre}</span>
                  <span className="shrink-0 tabular-nums text-tinta">
                    {clpCorto(f.monto)} <span className="text-[11px] text-gris">{total > 0 ? `${Math.round((f.monto / total) * 100)}%` : ""}</span>
                  </span>
                </span>
                <span className="mt-1 block h-2 rounded-r-[4px] bg-tinta/[0.05]">
                  <span className="block h-2 rounded-r-[4px] bg-naranjo" style={{ width: f.monto > 0 ? `${Math.max(1, (f.monto / mayor) * 100)}%` : 0 }} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
