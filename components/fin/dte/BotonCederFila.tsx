"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { IconArrowsExchange } from "@tabler/icons-react";
import { confirmar } from "@/components/fin/dialogos";

/**
 * «Ceder» al final de la fila de Emitidos. Pide confirmar dos veces y recién entonces lleva a Cesiones, con la ventana de
 * ceder abierta y esta factura marcada. Aquí no se cede nada: la cesión se completa (y se vuelve a confirmar) allá.
 */
export default function BotonCederFila({ ruta, documentoId, folio, cliente, total, bloqueo }: { ruta: string; documentoId: string; folio: string; cliente: string; total: string; bloqueo?: string | null }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const ceder = async () => {
    if (ocupado) return;
    setOcupado(true);
    const primera = await confirmar({ titulo: `¿Quieres ceder la factura N° ${folio}?`, ayuda: `${cliente} · ${total}`, boton: "Sí, ceder" });
    const segunda = primera && (await confirmar({ titulo: `Confirma otra vez: ceder la factura N° ${folio}`, ayuda: "Una cesión queda inscrita en el SII y no se deshace desde el Core. Ahora irás a elegir el factor.", boton: "Ir a ceder", peligro: true }));
    setOcupado(false);
    if (segunda) router.push(`${ruta}?ver=cesiones&ceder=${documentoId}`);
  };
  return (
    <button
      type="button"
      onClick={ceder}
      disabled={Boolean(bloqueo)}
      title={bloqueo ?? "Ceder esta factura (factoring)"}
      className="inline-flex items-center gap-1 rounded-md border border-naranjo/40 px-2 py-1 text-[11px] font-semibold text-naranjo hover:bg-naranjo/10 disabled:cursor-not-allowed disabled:border-borde disabled:text-gris-suave disabled:hover:bg-transparent"
    >
      <IconArrowsExchange size={13} /> Ceder
    </button>
  );
}
