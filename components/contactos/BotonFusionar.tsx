"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { IconArrowMerge, IconLoader2 } from "@tabler/icons-react";
import { fusionarContactosAction } from "@/app/(protegido)/finanzas/contactos/acciones";
import { avisar, confirmar } from "@/components/fin/dialogos";

/** Fusiona el repetido en el que se queda, con confirmación. */
export default function BotonFusionar({ quedaId, queda, repetidoId, repetido, mueve }: { quedaId: string; queda: string; repetidoId: string; repetido: string; mueve: number }) {
  const router = useRouter();
  const [fusionando, setFusionando] = useState(false);
  async function fusionar() {
    const ok = await confirmar({
      titulo: `¿Fusionar «${repetido}» en «${queda}»?`,
      ayuda: `${mueve ? `${mueve} ${mueve === 1 ? "registro pasa" : "registros pasan"} (leads, cotizaciones, personas…) a «${queda}». ` : ""}Los datos que le falten a «${queda}» se completan con los de «${repetido}», y «${repetido}» queda archivado (se puede reactivar, pero lo movido no vuelve solo).`,
      boton: "Fusionar",
    });
    if (!ok) return;
    setFusionando(true);
    const r = await fusionarContactosAction(quedaId, repetidoId);
    setFusionando(false);
    if (!r.ok) return avisar(r.error);
    avisar(`«${repetido}» quedó fusionado en «${queda}».`, "ok");
    router.refresh();
  }
  return (
    <button type="button" onClick={fusionar} disabled={fusionando} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-naranjo px-3.5 py-2 text-xs font-bold uppercase tracking-wide text-white transition hover:brightness-105 disabled:opacity-60">
      {fusionando ? <IconLoader2 size={15} className="animate-spin" /> : <IconArrowMerge size={15} />} Fusionar
    </button>
  );
}
