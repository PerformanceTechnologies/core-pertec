"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { IconCloudDownload, IconLoader2 } from "@tabler/icons-react";
import { avisar } from "@/components/fin/dialogos";

const BOTON_MINI = "inline-flex h-9 items-center gap-1.5 rounded-lg bg-tinta/[0.06] px-3 text-[13px] font-semibold hover:bg-tinta/[0.1] disabled:opacity-60";

/**
 * Recibidos «Sin archivo»: busca su PDF y XML en Odoo y los deja enlazados (ver lib/fin/dte/recibidos-odoo.ts).
 * Puede tardar unos minutos; al terminar, recarga la lista. Solo administradores.
 */
export default function TraerDeOdoo({ sinArchivo }: { sinArchivo: number }) {
  const router = useRouter();
  const [trabajando, setTrabajando] = useState(false);
  const traer = async () => {
    setTrabajando(true);
    try {
      const res = await fetch("/api/finanzas/dte/recibidos-odoo?formato=json", { cache: "no-store" });
      const r = await res.json().catch(() => null);
      if (!res.ok || !r || r.error) return avisar(r?.error ?? "No se pudo traer desde Odoo.");
      const partes = [`${r.completados} ${r.completados === 1 ? "documento quedó" : "documentos quedaron"} con PDF y XML desde Odoo.`];
      if (r.deSimpleFactura) partes.push(`${r.deSimpleFactura} con su PDF original desde SimpleFactura.`);
      const quedan = r.sinArchivo - r.completados - r.deSimpleFactura;
      if (quedan > 0 && !r.pendientes) partes.push(`${quedan} no están ni en Odoo ni en SimpleFactura: se ven con un resumen del SII hasta que se suba el original.`);
      if (r.errores?.length) partes.push(`${r.errores.length} con error.`);
      if (r.pendientes > 0) partes.push(`Faltan ${r.pendientes}: vuelve a apretar para seguir.`);
      avisar(partes.join(" "), r.errores?.length ? "error" : "ok");
      router.refresh();
    } catch {
      avisar("Se cortó la conexión. Vuelve a intentarlo: lo ya traído no se repite.");
    } finally {
      setTrabajando(false);
    }
  };
  return (
    <button type="button" onClick={traer} disabled={trabajando} className={BOTON_MINI} title="Busca en Odoo el PDF y el XML de los recibidos que están «Sin archivo»">
      {trabajando ? <IconLoader2 size={15} className="animate-spin" /> : <IconCloudDownload size={15} />}
      {trabajando ? "Trayendo archivos…" : `Traer archivos${sinArchivo ? ` (${sinArchivo} sin archivo)` : ""}`}
    </button>
  );
}
