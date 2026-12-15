"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconCheck, IconLock, IconLockOpen, IconTrash } from "@tabler/icons-react";
import MasAcciones from "@/components/fin/MasAcciones";
import { cambiarEstadoServicioAction, cerrarContratoAction, eliminarServicioAction } from "@/app/(protegido)/flota/acciones";
import type { EstadoServicio } from "@/lib/flota-modelo";

// Las acciones de una tarjeta de Flota en el celular: UNA a la vista, con texto, y el resto en «⋯».
// Las mismas acciones de AccionesFila (escritorio), sin cambiar nada de lo que hacen.

const VISIBLE = "inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-borde bg-superficie px-3.5 text-sm font-semibold text-tinta transition active:scale-[.99] disabled:opacity-50";
const EN_MENU = "flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-medium transition hover:bg-tinta/[0.05] disabled:opacity-50";

function useCorrer() {
  const [pendiente, iniciar] = useTransition();
  const router = useRouter();
  const correr = (f: () => Promise<{ ok: boolean; error?: string }>) =>
    iniciar(async () => {
      const r = await f();
      if (r.ok) router.refresh();
      else alert(r.error);
    });
  return { pendiente, correr };
}

/** Servicio: «Listo» si está pendiente; «Eliminar» en «⋯». */
export function AccionesServicioMovil({ id, vehiculoId, estado }: { id: string; vehiculoId: string; estado: EstadoServicio }) {
  const { pendiente, correr } = useCorrer();
  return (
    <>
      {(estado === "programado" || estado === "en_curso") && (
        <button type="button" disabled={pendiente} onClick={() => correr(() => cambiarEstadoServicioAction(id, "hecho", vehiculoId))} className={`${VISIBLE} mr-auto text-emerald-700`}>
          <IconCheck size={16} /> Marcar hecho
        </button>
      )}
      <MasAcciones>
        <button
          type="button"
          disabled={pendiente}
          onClick={() => confirm("¿Eliminar este servicio?") && correr(() => eliminarServicioAction(id, vehiculoId))}
          className={`${EN_MENU} text-rose-600`}
        >
          <IconTrash size={16} /> Eliminar
        </button>
      </MasAcciones>
    </>
  );
}

/** Contrato: cerrar o reabrir, en «⋯» (es raro y no se hace a diario). */
export function AccionesContratoMovil({ id, vehiculoId, cerrado }: { id: string; vehiculoId: string; cerrado: boolean }) {
  const { pendiente, correr } = useCorrer();
  return (
    <MasAcciones>
      <button type="button" disabled={pendiente} onClick={() => correr(() => cerrarContratoAction(id, !cerrado, vehiculoId))} className={`${EN_MENU} text-tinta`}>
        {cerrado ? <IconLockOpen size={16} /> : <IconLock size={16} />} {cerrado ? "Reabrir contrato" : "Cerrar contrato"}
      </button>
    </MasAcciones>
  );
}
