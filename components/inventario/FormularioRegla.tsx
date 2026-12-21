"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconTrash } from "@tabler/icons-react";
import { CAMPO } from "@/lib/estilos";
import { eliminarReglaAction, guardarReglaAction } from "@/app/(protegido)/inventario/acciones";
import { formatearCantidad, type Regla, type Ubicacion } from "@/lib/inventario-modelo";

export default function FormularioRegla({
  productoId,
  ubicaciones,
  reglas,
  compacto = false,
}: {
  productoId: string;
  ubicaciones: Ubicacion[];
  reglas: Regla[];
  /** Campos más bajos y una sola fila: para la ficha del producto. */
  compacto?: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const router = useRouter();
  const internas = ubicaciones.filter((u) => u.tipo === "interna");
  const campo = compacto ? CAMPO.replace("min-h-11", "min-h-9") : CAMPO;
  const nombreUbi = new Map(ubicaciones.map((u) => [u.id, u.nombre]));

  function guardar(fd: FormData) {
    setError(null);
    fd.set("productoId", productoId);
    iniciar(async () => {
      const r = await guardarReglaAction(fd);
      if (r.ok) router.refresh();
      else setError(r.error);
    });
  }

  function eliminar(id: string) {
    iniciar(async () => {
      await eliminarReglaAction(id, productoId);
      router.refresh();
    });
  }

  return (
    <div className={compacto ? "space-y-2" : "space-y-3"}>
      {reglas.length > 0 && (
        <ul className="divide-y divide-borde rounded-lg border border-borde">
          {reglas.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-3 py-2 text-sm max-lg:flex-wrap max-lg:gap-x-2 max-lg:gap-y-0.5">
              <span className="flex-1 truncate text-tinta">{nombreUbi.get(r.ubicacionId) ?? "—"}</span>
              <span className="tabular-nums text-gris max-lg:order-last max-lg:basis-full max-lg:text-xs">avisa con menos de {formatearCantidad(r.minimo)} · comprar hasta {formatearCantidad(r.maximo)}</span>
              <button onClick={() => eliminar(r.id)} disabled={pendiente} className="text-gris-suave transition hover:text-rose-500 max-lg:grid max-lg:size-11 max-lg:place-items-center" title="Eliminar regla">
                <IconTrash size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <form action={guardar} className="flex flex-wrap items-end gap-2">
        <label className="min-w-40 flex-1">
          <span className="mb-1 block text-xs font-semibold text-gris">¿En qué bodega?</span>
          <select name="ubicacionId" required className={campo}>
            {internas.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
          </select>
        </label>
        <label className="w-28 max-lg:min-w-0 max-lg:flex-1">
          <span className="mb-1 block text-xs font-semibold text-gris">Avisar bajo</span>
          <input name="minimo" type="number" min="0" step="1" defaultValue={0} className={campo} />
        </label>
        <label className="w-28 max-lg:min-w-0 max-lg:flex-1">
          <span className="mb-1 block text-xs font-semibold text-gris">Comprar hasta</span>
          <input name="maximo" type="number" min="0" step="1" defaultValue={0} className={campo} />
        </label>
        <button type="submit" disabled={pendiente} className={`${compacto ? "min-h-9" : "min-h-11"} rounded-lg bg-naranjo px-4 text-sm max-lg:w-full font-semibold text-white shadow-sm transition hover:bg-naranjo-suave disabled:opacity-60`}>
          Guardar aviso
        </button>
      </form>
      {error && <p className="text-sm text-rose-600">{error}</p>}
    </div>
  );
}
