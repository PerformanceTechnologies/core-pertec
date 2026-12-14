"use client";

import { useEffect } from "react";
import type { FacturaSiiFila } from "@/lib/finanzas";
import HojaInferior from "@/components/HojaInferior";
import { useEsMovil } from "@/components/movil/use-es-movil";
import { BOTON_MOVIL_SEC, DatosMovil, PlegableMovil } from "@/components/movil/piezas";
import { CabeceraDetalleMovil } from "./movil";

const ETIQUETAS_ESTADO: Record<string, string> = {
  registro: "Registro",
  aceptado: "Aceptada",
  pendiente: "Pendiente",
  no_incluir: "No incluir",
  // Las dos palabras, que aca caben: esto es una lista de etiqueta y valor, no una celda
  // de la tabla —donde el mismo texto partia la fila en dos y hubo que acortarlo—. En el
  // SII un rechazo del receptor es uno de los tres reclamos (al contenido, o por falta
  // parcial o total de mercaderia), no un estado aparte.
  reclamado: "Reclamada o rechazada",
};

/** Celular: el estado como una palabra con color. */
const TEXTO_ESTADO: Record<string, string> = {
  registro: "text-teal",
  aceptado: "text-teal",
  pendiente: "text-naranjo",
  no_incluir: "text-gris",
  reclamado: "text-red-600",
};

const ETIQUETAS_DTE: Record<number, string> = {
  33: "Factura Electrónica",
  34: "Factura no Afecta o Exenta Electrónica",
};

function formatearMonto(valor: number | null): string {
  if (valor === null) return "-";
  return valor.toLocaleString("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
}

function formatearFecha(valor: string | null): string {
  if (!valor) return "-";
  const [anio, mes, dia] = valor.split("-");
  return `${dia}-${mes}-${anio}`;
}

function formatearFechaHora(valor: string | null): string {
  if (!valor) return "-";
  return new Date(valor).toLocaleString("es-CL");
}

export default function ModalFactura({
  factura,
  onCerrar,
}: {
  factura: FacturaSiiFila;
  onCerrar: () => void;
}) {
  // La hoja se monta solo en el celular: así en pantalla grande no bloquea el scroll ni duplica el Esc.
  const movil = useEsMovil();
  useEffect(() => {
    const alPresionarTecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCerrar();
    };
    window.addEventListener("keydown", alPresionarTecla);
    return () => window.removeEventListener("keydown", alPresionarTecla);
  }, [onCerrar]);

  const filas: [string, string][] = [
    ["Tipo", factura.tipo_documento === "compra" ? "Compra" : "Venta"],
    ["Documento", ETIQUETAS_DTE[factura.codigo_dte] ?? String(factura.codigo_dte)],
    ["RUT contraparte", factura.rut_contraparte],
    ["Razón social", factura.razon_social ?? "-"],
    ["Folio", String(factura.folio)],
    ["Estado", ETIQUETAS_ESTADO[factura.estado] ?? factura.estado],
    ["Fecha documento", formatearFecha(factura.fecha_docto)],
    ["Fecha recepción", formatearFechaHora(factura.fecha_recepcion)],
    // Solo en ventas, y solo si pasó: el acuse y el reclamo son actos del receptor. La
    // fila no se dibuja cuando no hay fecha, así que en una compra no aparece.
    ...(factura.fecha_acuse ? [["Acuse del cliente", formatearFecha(factura.fecha_acuse)] as [string, string]] : []),
    ...(factura.fecha_reclamo
      ? [["Reclamada o rechazada el", formatearFecha(factura.fecha_reclamo)] as [string, string]]
      : []),
    ["Monto exento", formatearMonto(factura.monto_exento)],
    ["Monto neto", formatearMonto(factura.monto_neto)],
    ["Monto IVA recuperable", formatearMonto(factura.monto_iva_recuperable)],
    ["Monto IVA no recuperable", formatearMonto(factura.monto_iva_no_recuperable)],
    ["Monto total", formatearMonto(factura.monto_total)],
    ["Período SII", factura.periodo],
  ];

  return (
    <>
    {/* Celular: hoja desde abajo. Quién, cuánto y en qué estado; 5 datos clave y el resto plegado. */}
    {movil && <HojaInferior abierta alCerrar={onCerrar} etiqueta={`Factura folio ${factura.folio}`}>
      <div className="space-y-4 pb-2">
        <CabeceraDetalleMovil
          antetitulo={`${factura.tipo_documento === "compra" ? "Compra" : "Venta"} · ${factura.codigo_dte === 34 ? "Factura exenta" : "Factura"} N° ${factura.folio}`}
          titulo={factura.razon_social ?? factura.rut_contraparte}
          monto={formatearMonto(factura.monto_total)}
          estado={<span className={TEXTO_ESTADO[factura.estado]}>{ETIQUETAS_ESTADO[factura.estado] ?? factura.estado}</span>}
        />
        <DatosMovil
          filas={[
            ["RUT", factura.rut_contraparte],
            ["Fecha", formatearFecha(factura.fecha_docto)],
            ["Neto", formatearMonto(factura.monto_neto)],
            ["IVA", formatearMonto(factura.monto_iva_recuperable)],
            ["Período SII", factura.periodo],
          ]}
        />
        <PlegableMovil titulo="Todos los datos">
          <dl className="divide-y divide-borde text-sm">
            {filas.map(([etiqueta, valor]) => (
              <div key={etiqueta} className="flex items-center justify-between gap-4 py-2">
                <dt className="text-gris">{etiqueta}</dt>
                <dd className="text-right font-medium text-tinta">{valor}</dd>
              </div>
            ))}
          </dl>
        </PlegableMovil>
        <button type="button" onClick={onCerrar} className={BOTON_MOVIL_SEC}>Cerrar</button>
      </div>
    </HojaInferior>}
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-tinta/40 p-4 max-lg:hidden"
      onClick={onCerrar}
    >
      <div
        className="w-full max-w-md rounded-xl border border-borde bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <h2 className="font-condensed text-lg font-bold uppercase text-tinta">
            Folio {factura.folio}
          </h2>
          <button
            onClick={onCerrar}
            className="rounded-full p-1 text-tinta/50 hover:bg-crema hover:text-tinta"
            aria-label="Cerrar"
          >
            ✕
          </button>
        </div>

        <dl className="mt-4 divide-y divide-borde text-sm">
          {filas.map(([etiqueta, valor]) => (
            <div key={etiqueta} className="flex items-center justify-between py-2">
              <dt className="text-tinta/55">{etiqueta}</dt>
              <dd className="font-medium text-tinta">{valor}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
    </>
  );
}
