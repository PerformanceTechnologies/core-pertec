"use client";

import { useState } from "react";
import { IconCertificate, IconExternalLink, IconLoader2 } from "@tabler/icons-react";
import VentanaModal from "@/components/inventario/VentanaModal";
import { verCertificadoAction } from "@/app/(protegido)/inventario/acciones";

/** «Ver certificado»: abre el certificado del producto en una ventana, sin descargarlo. */
export default function VerCertificado({ productoId, nombre, vence, claseBoton }: { productoId: string; nombre: string | null; vence: string | null; claseBoton?: string }) {
  const [abierta, setAbierta] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const esImagen = /\.(png|jpe?g|webp)$/i.test(nombre ?? "");

  async function abrir() {
    setAbierta(true);
    setError(null);
    setCargando(true);
    // El enlace dura 5 minutos: se pide uno nuevo cada vez que se abre.
    const r = await verCertificadoAction(productoId, true);
    setCargando(false);
    if (r.ok) setUrl(r.url);
    else setError(r.error);
  }

  const fecha = vence ? vence.split("-").reverse().join("-") : null;

  return (
    <>
      <button
        type="button"
        onClick={abrir}
        className={claseBoton ?? "inline-flex max-lg:min-h-11 items-center gap-1.5 rounded-lg border border-borde px-3 py-2 text-sm font-semibold text-gris transition hover:border-emerald-500/60 hover:text-emerald-700"}
      >
        <IconCertificate size={16} /> Ver certificado
      </button>
      <VentanaModal abierta={abierta} alCerrar={() => { setAbierta(false); setUrl(null); }} titulo="Certificado" descripcion={[nombre, fecha ? `Vence el ${fecha}` : null].filter(Boolean).join(" · ") || undefined} ancho="max-w-4xl">
        {cargando ? (
          <div className="grid h-[70vh] place-items-center text-gris"><IconLoader2 className="animate-spin" /></div>
        ) : error ? (
          <p className="text-sm text-rose-600">{error}</p>
        ) : url ? (
          <div className="space-y-2">
            {esImagen ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt={nombre ?? "Certificado"} className="mx-auto max-h-[70vh] w-auto rounded-lg border border-borde" />
            ) : (
              <iframe src={url} title={nombre ?? "Certificado"} className="h-[70vh] w-full rounded-lg border border-borde bg-white" />
            )}
            <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-gris hover:text-tinta">
              <IconExternalLink size={14} /> Abrir en otra pestaña
            </a>
          </div>
        ) : null}
      </VentanaModal>
    </>
  );
}
