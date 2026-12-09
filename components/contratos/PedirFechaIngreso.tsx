"use client";

import { useState, useTransition } from "react";
import { IconAlertTriangle } from "@tabler/icons-react";
import type { EstadoForm } from "@/lib/contratos/acreditacion-modelo";

/**
 * El contrato ya está subido pero falta la fecha de ingreso, que es lo que hace contar a la persona como
 * contratada en la dotación. Se pide ahí mismo, sin ir a la pestaña Datos.
 */
export default function PedirFechaIngreso({
  personaId,
  hoy,
  guardar,
}: {
  personaId: string;
  hoy: string;
  guardar: (personaId: string, fecha: string) => Promise<EstadoForm>;
}) {
  const [fecha, setFecha] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        iniciar(async () => {
          const r = await guardar(personaId, fecha);
          if (r.error) setError(r.error);
        });
      }}
      className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3"
    >
      <p className="flex min-w-0 flex-1 items-center gap-2 text-sm text-amber-800">
        <IconAlertTriangle size={16} className="shrink-0" />
        El contrato está subido. Falta la fecha de ingreso para que cuente como contratada.
      </p>
      <input
        type="date"
        required
        value={fecha}
        max={`${Number(hoy.slice(0, 4)) + 3}${hoy.slice(4)}`}
        onChange={(e) => setFecha(e.target.value)}
        aria-label="Fecha de ingreso"
        className="h-9 rounded-lg border border-borde bg-superficie px-2 text-sm text-tinta"
      />
      <button
        type="submit"
        disabled={guardando || !fecha}
        className="h-9 rounded-lg bg-azul px-3 text-xs font-bold uppercase tracking-wide text-white transition hover:opacity-90 disabled:opacity-50"
      >
        {guardando ? "Guardando..." : "Guardar"}
      </button>
      {error && <p className="w-full text-xs text-red-700">{error}</p>}
    </form>
  );
}
