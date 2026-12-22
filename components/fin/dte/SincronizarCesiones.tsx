"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconRefresh } from "@tabler/icons-react";
import { avisar } from "@/components/fin/dialogos";
import { sincronizarCesionesAction } from "@/app/(protegido)/gestion-financiera/acciones-dte";
import { BOTON_SEC } from "@/components/fin/estilos";

/**
 * Trae de SimpleFactura las cesiones (también las hechas directo en su plataforma) y su estado en el SII. Corre solo una vez
 * al abrir «Cesiones» (en silencio) y queda el botón para repetirlo.
 */
export default function SincronizarCesiones() {
  const router = useRouter();
  const [ocupado, iniciar] = useTransition();
  const yaCorrio = useRef(false);
  const correr = (avisa: boolean) =>
    iniciar(async () => {
      const r = await sincronizarCesionesAction();
      if (avisa || (r.ok && /nueva|actualizada/.test(r.mensaje ?? ""))) avisar(r.ok ? r.mensaje ?? "Listo." : r.error, r.ok ? "info" : "error");
      router.refresh();
    });
  useEffect(() => {
    if (!yaCorrio.current) {
      yaCorrio.current = true;
      correr(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <button type="button" className={BOTON_SEC} disabled={ocupado} onClick={() => correr(true)} title="Trae las cesiones hechas en SimpleFactura y el estado que les da el SII">
      <IconRefresh size={15} className={ocupado ? "animate-spin" : ""} /> {ocupado ? "Consultando…" : "Traer cesiones de SimpleFactura"}
    </button>
  );
}
