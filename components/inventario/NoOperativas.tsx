"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconLoader2, IconTool } from "@tabler/icons-react";
import { avisar, confirmar } from "@/components/fin/dialogos";
import { repararNoOperativoAction } from "@/app/(protegido)/inventario/acciones-no-operativo";

export interface FilaNoOperativa { almacenId: string; almacen: string; cantidad: number }

const fmt = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");

/**
 * Las unidades de un producto que están en «No operativo» (equipos que volvieron dañados de un arriendo), por bodega.
 * No suman al stock. «Reparado» las devuelve al stock de su bodega, con un movimiento que queda en el historial.
 */
export default function NoOperativas({ productoId, unidad, filas }: { productoId: string; unidad: string; filas: FilaNoOperativa[] }) {
  return (
    <div role="status" className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-tinta">
      <p className="flex items-center gap-2 font-bold text-amber-700 dark:text-amber-300"><IconTool size={16} /> Unidades no operativas</p>
      <p className="mt-0.5 text-gris max-lg:hidden">Están en la bodega pero aparte: no cuentan como stock disponible. Cuando se reparen, márcalas como reparadas.</p>
      <ul className="mt-2 space-y-1.5">{filas.map((f) => <Fila key={f.almacenId} productoId={productoId} unidad={unidad} f={f} />)}</ul>
    </div>
  );
}

function Fila({ productoId, unidad, f }: { productoId: string; unidad: string; f: FilaNoOperativa }) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [cantidad, setCantidad] = useState(String(f.cantidad));

  const reparar = async () => {
    const n = Number(cantidad.replace(",", "."));
    if (!(n > 0) || n > f.cantidad) return avisar(`Anota una cantidad entre 0 y ${fmt(f.cantidad)}.`);
    if (!(await confirmar({ titulo: `¿Marcar ${fmt(n)} ${unidad} como reparadas?`, ayuda: `Vuelven al stock de ${f.almacen}.`, boton: "Reparado" }))) return;
    iniciar(async () => {
      const r = await repararNoOperativoAction(productoId, f.almacenId, n);
      if (!r.ok) return avisar(r.error);
      avisar("Unidades de vuelta en el stock.", "ok");
      router.refresh();
    });
  };

  return (
    <li className="flex flex-wrap items-center gap-2">
      <span className="min-w-0 flex-1 text-sm"><b>{fmt(f.cantidad)}</b> {unidad} en {f.almacen}</span>
      <input type="number" min="0" max={f.cantidad} step="any" inputMode="decimal" value={cantidad} onChange={(e) => setCantidad(e.target.value)} aria-label={`Cantidad reparada en ${f.almacen}`} className="h-8 max-lg:h-11 w-20 rounded-lg border border-borde bg-superficie px-2 text-[13px] text-tinta focus:border-cian focus:outline-none" />
      <button type="button" onClick={reparar} disabled={pendiente} className="inline-flex h-8 max-lg:h-11 items-center gap-1.5 rounded-lg border border-amber-500/40 bg-superficie px-3 text-xs font-bold uppercase tracking-wide text-amber-700 transition hover:bg-amber-500/10 disabled:opacity-50 dark:text-amber-300">
        {pendiente ? <IconLoader2 size={14} className="animate-spin" /> : null} Reparado
      </button>
    </li>
  );
}
