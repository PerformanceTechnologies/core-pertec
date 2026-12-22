"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconRefresh } from "@tabler/icons-react";
import { avisar } from "@/components/fin/dialogos";
import { sincronizarCesionesAction, traerCesionesOdooAction } from "@/app/(protegido)/gestion-financiera/acciones-dte";
import { BOTON_SEC } from "@/components/fin/estilos";

/**
 * Trae las cesiones a la lista de Cesiones: de SimpleFactura (también las hechas directo en su plataforma, con su estado en el
 * SII) o de Odoo (las que se hicieron antes del Core). La de SimpleFactura corre sola, una vez, al abrir «Cesiones» (en
 * silencio) y trae también las de Odoo; cada botón queda para repetirlo.
 */
export default function SincronizarCesiones({ className = BOTON_SEC, fuente = "simplefactura" }: { className?: string; fuente?: "simplefactura" | "odoo" }) {
  const router = useRouter();
  const [ocupado, iniciar] = useTransition();
  const yaCorrio = useRef(false);
  const correr = (avisa: boolean, ambas = false) =>
    iniciar(async () => {
      const acciones = fuente === "odoo" ? [traerCesionesOdooAction] : ambas ? [sincronizarCesionesAction, traerCesionesOdooAction] : [sincronizarCesionesAction];
      let hayCambios = false;
      for (const accion of acciones) {
        const r = await accion();
        if (avisa || (r.ok && /nueva|actualizada|cobradas/.test(r.mensaje ?? ""))) avisar(r.ok ? r.mensaje ?? "Listo." : r.error, r.ok ? "info" : "error");
        hayCambios = hayCambios || r.ok;
      }
      if (hayCambios) router.refresh();
    });
  useEffect(() => {
    if (fuente === "simplefactura" && !yaCorrio.current) {
      yaCorrio.current = true;
      correr(false, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const titulo = fuente === "odoo" ? "Trae las cesiones que se hicieron en Odoo, con su fecha" : "Trae las cesiones hechas en SimpleFactura y el estado que les da el SII";
  return (
    <button type="button" className={className} disabled={ocupado} onClick={() => correr(true)} title={titulo}>
      <IconRefresh size={15} className={`${ocupado ? "animate-spin " : ""}text-gris`} /> {ocupado ? "Consultando…" : fuente === "odoo" ? "Traer cesiones de Odoo" : "Traer cesiones de SimpleFactura"}
    </button>
  );
}
