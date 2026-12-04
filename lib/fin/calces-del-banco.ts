import { documentosParaCalce, etiquetaDoc, movimientosParaCalce, resolverPagoProgramado, sugerenciasDeAbonos, sugerenciasDeCargos } from "./conciliacion-auto";
import type { VistaFin } from "./datos";
import type { CalceSugerido } from "@/components/fin/RevisarCalces";

/**
 * Los abonos y cargos del banco que calzan EXACTO con sus facturas (mismo RUT y monto), con lo que se necesita para revisarlos:
 * movimiento, facturas y, en un cargo, el pago programado que ya existía. Es una ayuda: si algo raro en los datos hiciera fallar
 * el cálculo, devuelve vacío y la pantalla sigue funcionando sin sugerencias. La usan Tesorería (desde el movimiento) y Compras
 * (desde la factura): las dos ofrecen lo mismo y escriben lo mismo.
 */
export function calcesDelBanco(v: VistaFin): Record<string, CalceSugerido> {
  const salida: Record<string, CalceSugerido> = {};
  try {
    const docs = documentosParaCalce(v.documentos);
    const porId = new Map(docs.map((d) => [d.id, d]));
    const movs = movimientosParaCalce(v.movimientos);
    const movPorId = new Map(movs.map((m) => [m.id, m]));
    const agregar = (sentido: CalceSugerido["sentido"], sugerencias: ReturnType<typeof sugerenciasDeAbonos>) => {
      for (const s of sugerencias) {
        const mov = movPorId.get(s.movimientoId);
        const ds = s.documentoIds.map((id) => porId.get(id)).filter((d): d is NonNullable<typeof d> => Boolean(d));
        if (!mov || ds.length !== s.documentoIds.length) continue;
        let pagoProgramado: string | null = null;
        if (sentido === "cargo") {
          const r = resolverPagoProgramado(ds, mov.monto, v.pagos);
          if (r.tipo === "choca") continue;
          if (r.tipo === "liga") pagoProgramado = r.numero;
        }
        salida[s.movimientoId] = {
          sentido,
          suma: s.suma,
          pagoProgramado,
          movimiento: { id: mov.id, fecha: mov.fecha, glosa: mov.glosa, monto: mov.monto, rut: mov.contraparteRut },
          documentos: ds.map((d) => ({ id: d.id, etiqueta: etiquetaDoc(d), cliente: d.razonSocial ?? d.rutContraparte, rut: d.rutContraparte, fechaEmision: d.fechaEmision, monto: d.pendiente, porConciliar: d.porConciliar })),
        };
      }
    };
    agregar("abono", sugerenciasDeAbonos(movs, docs));
    agregar("cargo", sugerenciasDeCargos(movs, docs));
  } catch (e) {
    console.warn("[fin] sugerencias de conciliación:", e instanceof Error ? e.message : e);
    return {};
  }
  return salida;
}
