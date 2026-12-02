"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconRefresh } from "@tabler/icons-react";
import { actualizarEstadosSiiAction } from "@/app/(protegido)/gestion-financiera/acciones-dte";

const BOTON = "inline-flex h-9 items-center gap-1.5 rounded-lg bg-tinta/[0.06] px-3 text-[13px] font-semibold hover:bg-tinta/[0.1] disabled:opacity-60";

/**
 * Pregunta al SII por lo emitido que sigue «Enviado al SII». Si hay documentos así en la lista, lo hace solo al abrirse
 * la pantalla (una vez); además queda el botón para repetirlo a mano.
 */
export default function ActualizarEstadoSii({ pendientes }: { pendientes: number }) {
  const router = useRouter();
  const [ocupado, iniciar] = useTransition();
  const [mensaje, setMensaje] = useState<string | null>(null);
  const yaCorrio = useRef(false);

  const actualizar = () =>
    iniciar(async () => {
      const r = await actualizarEstadosSiiAction();
      setMensaje(r.ok ? r.mensaje ?? null : r.error);
      router.refresh();
    });

  useEffect(() => {
    if (pendientes > 0 && !yaCorrio.current) {
      yaCorrio.current = true;
      actualizar();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendientes]);

  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" className={BOTON} disabled={ocupado} onClick={actualizar} title="Pregunta al SII si aceptó los documentos enviados">
        <IconRefresh size={15} className={ocupado ? "animate-spin" : ""} /> {ocupado ? "Consultando…" : "Estado en el SII"}
      </button>
      {mensaje && <span className="text-[12px] text-gris" role="status">{mensaje}</span>}
    </span>
  );
}
