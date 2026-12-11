"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconRefresh } from "@tabler/icons-react";
import { avisar } from "@/components/fin/dialogos";
import { actualizarEstadosSiiAction } from "@/app/(protegido)/gestion-financiera/acciones-dte";

const BOTON = "inline-flex h-9 items-center gap-1.5 rounded-lg bg-tinta/[0.06] px-3 text-[13px] font-semibold hover:bg-tinta/[0.1] disabled:opacity-60";

/**
 * Pregunta al SII por lo emitido que sigue «Enviado al SII». Si hay documentos así en la lista, lo hace solo al abrirse
 * la pantalla (una vez); además queda el botón para repetirlo a mano.
 */
export default function ActualizarEstadoSii({ pendientes, className = BOTON }: { pendientes: number; className?: string }) {
  const router = useRouter();
  const [ocupado, iniciar] = useTransition();
  const yaCorrio = useRef(false);

  // A mano: avisa el resultado. Solo al abrir la pantalla: calla (si cambió algo, la lista se refresca sola).
  const actualizar = (avisa: boolean) =>
    iniciar(async () => {
      const r = await actualizarEstadosSiiAction();
      if (avisa) avisar(r.ok ? r.mensaje ?? "Listo." : r.error, r.ok ? "info" : "error");
      router.refresh();
    });

  useEffect(() => {
    if (pendientes > 0 && !yaCorrio.current) {
      yaCorrio.current = true;
      actualizar(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendientes]);

  return (
    <button type="button" className={className} disabled={ocupado} onClick={() => actualizar(true)} title="Pregunta al SII si aceptó los documentos enviados">
      <IconRefresh size={15} className={ocupado ? "animate-spin" : ""} /> {ocupado ? "Consultando…" : "Estado SII"}
    </button>
  );
}
