"use client";

import { useEffect, useState, useTransition } from "react";
import { IconAlertTriangle } from "@tabler/icons-react";
import type { EstadoForm } from "@/lib/contratos/acreditacion-modelo";
import type { FechasLeidas } from "@/lib/contratos/fechas-ia";

/**
 * El contrato ya está subido pero falta la fecha de ingreso, que es lo que hace contar a la persona como
 * contratada en la dotación. Se pide ahí mismo, sin ir a la pestaña Datos.
 */
export default function PedirFechaIngreso({
  personaId,
  hoy,
  guardar,
  leer,
}: {
  personaId: string;
  hoy: string;
  guardar: (personaId: string, fecha: string) => Promise<EstadoForm>;
  /** Lee el contrato con IA y propone la fecha (no guarda: la persona la confirma con «Guardar»). */
  leer?: (personaId: string) => Promise<{ fechas?: FechasLeidas; error?: string }>;
}) {
  const [fecha, setFecha] = useState("");
  const [lectura, setLectura] = useState<{ leyendo: boolean; cita?: string | null; nada?: boolean } | null>(null);

  // Se lee una vez por sesión y persona: cada lectura es una llamada a la IA, y quien no guarda
  // y vuelve a la ficha no necesita que se lea de nuevo (la fecha propuesta igual se puede escribir).
  useEffect(() => {
    if (!leer) return;
    const llave = `fecha-ingreso-leida:${personaId}`;
    try {
      const guardada = sessionStorage.getItem(llave);
      if (guardada) {
        const r = JSON.parse(guardada) as { fecha: string | null; cita: string | null };
        /* eslint-disable react-hooks/set-state-in-effect -- se restaura lo leído antes, una vez al montar */
        if (r.fecha) setFecha(r.fecha);
        setLectura({ leyendo: false, cita: r.cita, nada: !r.fecha });
        /* eslint-enable react-hooks/set-state-in-effect */
        return;
      }
    } catch {}
    let vivo = true;
    setLectura({ leyendo: true });
    leer(personaId)
      .then((r) => {
        if (!vivo) return;
        const propuesta = r.fechas?.fechaIngreso ?? null;
        if (propuesta) setFecha((f) => f || propuesta);
        setLectura({ leyendo: false, cita: r.fechas?.cita, nada: !propuesta });
        try {
          sessionStorage.setItem(llave, JSON.stringify({ fecha: propuesta, cita: r.fechas?.cita ?? null }));
        } catch {}
      })
      .catch(() => vivo && setLectura({ leyendo: false, nada: true }));
    return () => {
      vivo = false;
    };
  }, [leer, personaId]);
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
      {lectura && (
        <p className="w-full text-xs text-amber-800/90">
          {lectura.leyendo
            ? "Leyendo la fecha de ingreso del contrato…"
            : lectura.nada
              ? "No se encontró la fecha de ingreso en el contrato: escríbela a mano."
              : <>Fecha leída del contrato; revísala y pulsa «Guardar».{lectura.cita && <> Dice: «{lectura.cita}»</>}</>}
        </p>
      )}
      {error && <p className="w-full text-xs text-red-700">{error}</p>}
    </form>
  );
}
