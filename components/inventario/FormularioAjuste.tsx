"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconAdjustments, IconArrowRight } from "@tabler/icons-react";
import { CAMPO } from "@/lib/estilos";
import { ajustarAction } from "@/app/(protegido)/inventario/acciones";
import { formatearCantidad, type Lote, type Ubicacion } from "@/lib/inventario-modelo";

type ProductoMin = { id: string; nombre: string };
type Stock = Record<string, { aMano: number; disponible: number }>;

export default function FormularioAjuste({
  producto,
  productos,
  ubicaciones,
  lotes = [],
  stock,
  compacto = false,
}: {
  producto?: ProductoMin;
  productos?: ProductoMin[];
  ubicaciones: Ubicacion[];
  lotes?: Lote[];
  /** Si viene, se muestra cuánto hay hoy y la diferencia antes de aplicar. */
  stock?: Stock;
  /** Todo en una fila y con campos más bajos: para la ficha del producto. */
  compacto?: boolean;
}) {
  const [productoId, setProductoId] = useState(producto?.id ?? "");
  const [ubicacionId, setUbicacionId] = useState(ubicaciones.find((u) => u.tipo === "interna")?.id ?? "");
  const [loteId, setLoteId] = useState("");
  const [cantidad, setCantidad] = useState("");
  const [mensaje, setMensaje] = useState<{ tono: "ok" | "error"; texto: string } | null>(null);
  const [pendiente, iniciar] = useTransition();
  const router = useRouter();
  const internas = ubicaciones.filter((u) => u.tipo === "interna");

  // El conteo por lote no se puede comparar con el total de la ubicación: ahí no se adelanta la diferencia.
  const hoy = stock && productoId && ubicacionId && !loteId ? stock[`${productoId}|${ubicacionId}`]?.aMano ?? 0 : null;
  const diferencia = hoy !== null && cantidad !== "" ? Number(cantidad) - hoy : null;

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setMensaje(null);
    if (!productoId || !ubicacionId || cantidad === "") {
      setMensaje({ tono: "error", texto: "Completa producto, ubicación y cantidad contada." });
      return;
    }
    iniciar(async () => {
      const r = await ajustarAction({
        productoId,
        ubicacionId,
        loteId: loteId || null,
        cantidadContada: Number(cantidad),
      });
      if (r.ok) {
        setMensaje({ tono: "ok", texto: r.mensaje ?? "Ajuste aplicado." });
        setCantidad("");
        router.refresh();
      } else {
        setMensaje({ tono: "error", texto: r.error });
      }
    });
  }

  const campoCls = compacto ? CAMPO.replace("min-h-11", "min-h-9") : CAMPO;
  const numero = (n: number) => (
    <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-naranjo text-[10px] font-bold text-white">{n}</span>
  );
  const nDonde = producto ? 1 : 2;
  const nCantidad = nDonde + (lotes.length > 0 ? 2 : 1);

  // Un paso del formulario: en la ficha, etiqueta con su número arriba del campo y varios por fila;
  // en la página de ajustes, el número a la izquierda y uno por línea.
  const paso = (n: number, etiqueta: string, control: React.ReactNode, clase = "min-w-40 flex-1") =>
    compacto ? (
      <label className={clase}>
        <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-gris">{numero(n)} {etiqueta}</span>
        {control}
      </label>
    ) : (
      <label className="flex items-start gap-3">
        {numero(n)}
        <span className="block flex-1">
          <span className="mb-1 block text-xs font-semibold text-gris">{etiqueta}</span>
          {control}
        </span>
      </label>
    );

  return (
    <form onSubmit={enviar} className={compacto ? "flex flex-wrap items-end gap-x-3 gap-y-2.5" : "space-y-4"}>
      {!producto &&
        paso(
          1,
          "¿Qué producto contaste?",
          <select value={productoId} onChange={(e) => setProductoId(e.target.value)} className={campoCls} required>
            <option value="">— Elige —</option>
            {(productos ?? []).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>,
        )}
      {paso(
        nDonde,
        "¿Dónde?",
        <select value={ubicacionId} onChange={(e) => setUbicacionId(e.target.value)} className={campoCls} required>
          {internas.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
        </select>,
      )}
      {lotes.length > 0 &&
        paso(
          nDonde + 1,
          "Lote / serie (opcional)",
          <select value={loteId} onChange={(e) => setLoteId(e.target.value)} className={campoCls}>
            <option value="">— Sin lote —</option>
            {lotes.map((l) => <option key={l.id} value={l.id}>{l.nombre}</option>)}
          </select>,
        )}
      {paso(
        nCantidad,
        "¿Cuánto hay físicamente?",
        <input value={cantidad} onChange={(e) => setCantidad(e.target.value)} type="number" min="0" step="0.001" className={campoCls} placeholder="0" required />,
        "w-44",
      )}

      {/* Lo que va a pasar, antes de aplicarlo. */}
      {hoy !== null && (
        <div className={`flex flex-wrap items-center gap-3 rounded-xl border border-borde bg-borde/20 text-sm ${compacto ? "basis-full px-3 py-2" : "px-4 py-3"}`}>
          <span>
            <span className="block text-[11px] text-gris">Sistema hoy</span>
            <span className="font-bold tabular-nums text-tinta">{formatearCantidad(hoy)}</span>
          </span>
          <IconArrowRight size={16} className="text-gris-suave" />
          <span>
            <span className="block text-[11px] text-gris">Contado</span>
            <span className="font-bold tabular-nums text-tinta">{cantidad === "" ? "—" : formatearCantidad(Number(cantidad))}</span>
          </span>
          {diferencia !== null && (
            <span
              className={`ml-auto rounded-full px-3 py-1 text-xs font-bold tabular-nums ${
                diferencia === 0 ? "bg-borde/60 text-gris" : diferencia > 0 ? "bg-emerald-500/12 text-emerald-700" : "bg-rose-500/12 text-rose-700"
              }`}
            >
              {diferencia === 0 ? "Sin diferencia" : `${diferencia > 0 ? "+" : ""}${formatearCantidad(diferencia)}`}
            </span>
          )}
        </div>
      )}

      {mensaje && (
        <p className={`rounded-lg px-3 py-2 text-sm ${compacto ? "basis-full" : ""} ${mensaje.tono === "ok" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-600"}`}>
          {mensaje.texto}
        </p>
      )}

      <button
        type="submit"
        disabled={pendiente || diferencia === 0}
        className={`inline-flex items-center gap-1.5 rounded-lg bg-azul text-xs font-bold uppercase tracking-wide text-white transition hover:bg-azul-suave disabled:opacity-60 ${compacto ? "min-h-9 px-3.5" : "min-h-11 px-4 py-2.5"}`}
      >
        <IconAdjustments size={16} /> {pendiente ? "Aplicando…" : "Aplicar ajuste"}
      </button>
      <p className={`text-xs text-gris-suave ${compacto ? "basis-full text-[11px] leading-snug" : ""}`}>
        El sistema calcula la diferencia con lo que hay hoy y la mueve contra la ubicación «Ajustes de inventario».
      </p>
    </form>
  );
}
