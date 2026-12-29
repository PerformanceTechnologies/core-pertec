"use client";

import { IconBuildingBank, IconLink, IconListDetails } from "@tabler/icons-react";
import { clp, fechaCl } from "@/lib/fin/reglas";
import type { EstadoPagoFactura, PagoHecho } from "@/lib/fin/pago-de-facturas";
import { ConVentana } from "./ui";
import RevisarCalces, { type CalceSugerido } from "./RevisarCalces";
import RevisarNomina from "./RevisarNomina";

/** Lo que muestra la columna «Pago» de una factura recibida (todo calculado en el servidor). */
export interface FilaPagoFactura {
  estado: EstadoPagoFactura;
  pendiente: number;
  pagos: PagoHecho[];
  programado: string | null;
  /** El cargo del banco que calza justo con esta factura, listo para revisarlo y conciliar (la misma ventana de Tesorería). */
  calce: CalceSugerido | null;
  /** El pago de nómina que la paga o podría pagarla. `texto` ya trae el porqué si no calza exacto. */
  nomina: { movimiento: { id: string; fecha: string; glosa: string; monto: number }; monto: number; exacta: boolean; texto: string } | null;
}

const ESTADO: Record<EstadoPagoFactura, { texto: string; tono: string }> = {
  pagada: { texto: "Pagada", tono: "bg-emerald-500/12 text-ok" },
  saldada: { texto: "Saldada", tono: "bg-tinta/[0.06] text-gris" },
  pagada_sin_banco: { texto: "Pagada · sin ligar al banco", tono: "bg-amber-500/12 text-aviso" },
  por_conciliar: { texto: "Pagada antes del Core · por ligar", tono: "bg-violet-500/10 text-violet-700" },
  parcial: { texto: "Pago parcial", tono: "bg-amber-500/12 text-aviso" },
  abierta: { texto: "Sin pagar", tono: "bg-tinta/[0.06] text-gris" },
};

const BOTON_MINI = "inline-flex shrink-0 items-center gap-1 rounded-lg border border-naranjo/40 bg-superficie px-2 py-0.5 text-[11px] font-semibold text-naranjo transition hover:bg-naranjo/10";

/**
 * La columna «Pago» de Facturas recibidas: cómo está la factura (pagada con qué cargo, parcial, sin pagar…) y, si sigue abierta,
 * el cargo del banco o el pago de nómina que la paga, con el botón para revisarlo y conciliar. Las ventanas son las mismas de
 * Tesorería (el servidor vuelve a comprobar todo al confirmar, y queda una tanda con «Deshacer» de 7 días).
 */
export default function PagoDeFactura({ fila, puedeConciliar }: { fila: FilaPagoFactura; puedeConciliar: boolean }) {
  const e = ESTADO[fila.estado];
  const hechos = fila.pagos.length;
  const detalle =
    fila.estado === "pagada" ? (fila.pagos.find((p) => p.movimientoId)?.fecha ? `cargo del ${fechaCl(fila.pagos.find((p) => p.movimientoId)?.fecha)}` : "ligada al banco")
    : fila.estado === "parcial" ? `falta ${clp(fila.pendiente)}`
    : fila.estado === "por_conciliar" ? `falta ligar ${clp(fila.pendiente)}`
    : fila.estado === "abierta" && fila.programado ? `programado ${fila.programado}`
    : null;
  const titulo = hechos > 0 ? fila.pagos.map((p) => `${p.numero}${p.fecha ? ` · ${fechaCl(p.fecha)}` : ""} · ${clp(p.monto)}${p.factor ? ` · factoring ${p.factor}` : ""}`).join("\n") : undefined;
  const factores = [...new Set(fila.pagos.flatMap((p) => (p.factor ? [p.factor] : [])))];

  return (
    <div className="flex min-w-[13rem] flex-col items-start gap-1">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5" title={titulo}>
        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${e.tono}`}>{e.texto}</span>
        {detalle && <span className="text-[11px] text-gris">{detalle}</span>}
      </div>
      {factores.length > 0 && <p className="text-[11px] text-gris">Factoring · pagado a <strong className="font-semibold text-tinta">{factores.join(", ")}</strong></p>}

      {fila.calce && (
        <div className="flex items-start gap-1.5 text-[11.5px] text-tinta">
          <IconLink size={13} className={`mt-0.5 shrink-0 ${fila.calce.porNombre ? "text-aviso" : "text-ok"}`} />
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              {fila.calce.porNombre ? "Posible: cargo del" : "Calza con el cargo del"} <strong>{fechaCl(fila.calce.movimiento.fecha)}</strong> · <span className="tabular-nums">{clp(fila.calce.suma)}</span>
              {fila.calce.porNombre && <span className="text-gris"> (sin RUT: el nombre está en la glosa)</span>}
            </span>
            {puedeConciliar && (
              <ConVentana
                boton="Revisar y conciliar"
                titulo="Revisar antes de conciliar el cargo"
                descripcion="Este cargo del banco calza con esta factura por RUT del proveedor y monto exacto."
                ancho="max-w-3xl"
                className={BOTON_MINI}
              >
                {(cerrar) => <RevisarCalces calces={[fila.calce as CalceSugerido]} alCerrar={cerrar} desmarcarPorNombre={false} />}
              </ConVentana>
            )}
          </div>
        </div>
      )}

      {fila.nomina && (
        <div className="flex items-start gap-1.5 text-[11.5px] text-tinta">
          <IconBuildingBank size={13} className={`mt-0.5 shrink-0 ${fila.nomina.exacta ? "text-ok" : "text-aviso"}`} />
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              {fila.nomina.exacta ? "Está en la nómina del" : "Posible pago en la nómina del"} <strong>{fechaCl(fila.nomina.movimiento.fecha)}</strong> · <span className="tabular-nums">{clp(fila.nomina.monto)}</span>
              {!fila.nomina.exacta && fila.nomina.texto && <span className="text-gris"> ({fila.nomina.texto})</span>}
            </span>
            {puedeConciliar && (
              <ConVentana
                boton={<><IconListDetails size={13} /> {fila.nomina.exacta ? "Revisar nómina" : "Elegir factura"}</>}
                titulo="Revisar la nómina antes de conciliar"
                descripcion="Los pagos de esta nómina a proveedores que calzan con una factura recibida."
                ancho="max-w-3xl"
                className={BOTON_MINI}
              >
                {(cerrar) => <RevisarNomina movimiento={fila.nomina!.movimiento} alCerrar={cerrar} />}
              </ConVentana>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
