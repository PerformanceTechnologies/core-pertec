"use client";

import { useState } from "react";
import VentanaModal from "@/components/inventario/VentanaModal";

/**
 * Un botón chico que abre su contenido en una ventana pequeña. Para lo que se hace de vez en
 * cuando (corregir una cantidad, fijar un aviso) y no tiene por qué ocupar la ficha todo el tiempo.
 * El contenido se monta solo mientras la ventana está abierta.
 */
export default function BotonVentana({
  etiqueta,
  icono,
  titulo,
  descripcion,
  ancho = "max-w-md",
  children,
}: {
  etiqueta: string;
  icono: React.ReactNode;
  titulo: string;
  descripcion?: string;
  /** Una clase `max-w-*` de Tailwind. */
  ancho?: string;
  children: React.ReactNode;
}) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setAbierta(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-borde px-2.5 py-1.5 text-[13px] font-semibold text-tinta transition hover:border-cian hover:text-azul"
      >
        {icono}
        {etiqueta}
      </button>
      <VentanaModal abierta={abierta} alCerrar={() => setAbierta(false)} titulo={titulo} descripcion={descripcion} ancho={ancho} variante="hoja">
        {children}
      </VentanaModal>
    </>
  );
}
