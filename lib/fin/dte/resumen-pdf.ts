import "server-only";
import { pdfDesdeDte } from "../../dte-pdf";

// PDF de resumen de un documento recibido o emitido que llegó al Core solo con los montos del SII (sin PDF ni XML).
// Se arma al abrirlo y no se guarda: no reemplaza al documento original, que se puede subir o traer después.

export async function pdfResumenSii(d: {
  clase: "emitido" | "recibido";
  tipoDte: number | null;
  folio: string | null;
  fecha: string | null;
  rut: string | null;
  nombre: string | null;
  neto: number | null;
  iva: number | null;
  exento: number | null;
  total: number | null;
  empresa: { nombre: string; rut: string | null };
}): Promise<Uint8Array> {
  const contraparte = { rut: d.rut, razonSocial: d.nombre, giro: null };
  const propia = { rut: d.empresa.rut, razonSocial: d.empresa.nombre, giro: null };
  const recibido = d.clase === "recibido";
  const receptor = recibido ? propia : contraparte;
  return pdfDesdeDte(
    {
      tipoDte: d.tipoDte,
      folio: d.folio ? Number(String(d.folio).replace(/\D/g, "")) || null : null,
      fechaEmision: d.fecha,
      rutReceptor: receptor.rut,
      razonSocialReceptor: receptor.razonSocial,
      montoExento: d.exento || null,
      montoNeto: d.neto ?? null,
      montoIva: d.iva ?? null,
      montoTotal: d.total ?? null,
      datos: {
        emisor: recibido ? contraparte : propia,
        receptor: { ...receptor, direccion: null },
        detalle: [{ nombre: "El detalle de ítems no está disponible: el SII informa solo los montos.", descripcion: null, cantidad: null, precioUnitario: null, monto: null }],
      },
    },
    {
      resumen: true,
      notas: [
        "Origen: Registro de Compras y Ventas del SII",
        recibido
          ? "Original: pídele el PDF o el XML al proveedor y súbelo con «Subir documento»; también llega solo si entra a Odoo o SimpleFactura."
          : "Original: súbelo con «Subir documento» en Facturación.",
      ],
    },
  );
}
