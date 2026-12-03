"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconLoader2 } from "@tabler/icons-react";
import { conciliarNominaAction, datosNominaAction } from "@/app/(protegido)/gestion-financiera/acciones-tesoreria";
import type { DatosNomina, MotivoSinCalce } from "@/lib/fin/nomina-calce";
import { clp, fechaCl } from "@/lib/fin/reglas";
import { BOTON, BOTON_SEC } from "./ui";
import { avisar } from "./dialogos";

/** «12345678-5» → «12.345.678-5». */
function rutBonito(rut: string | null | undefined): string {
  const limpio = (rut ?? "").replace(/[^0-9kK]/g, "").toUpperCase();
  if (limpio.length < 2) return rut ?? "";
  return `${limpio.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}-${limpio.slice(-1)}`;
}

const MOTIVO: Record<MotivoSinCalce, string> = {
  monto_no_calza: "ninguna factura abierta suma justo este monto",
  sin_facturas_abiertas: "no tiene facturas recibidas abiertas",
  pago_programado_distinto: "ya tiene un pago programado que no calza igual",
};

/**
 * La ventana para REVISAR la nómina de un cargo del banco antes de conciliarla: una nómina es un solo cargo que paga a muchos, y
 * acá se ven los pagos a PROVEEDORES que calzan con una factura recibida (mismo RUT y monto exacto), con una casilla por pago.
 * Los pagos a personas (sueldos) no se muestran: solo cuántos son y cuánto suman. Al confirmar, a cada proveedor le nace su pago,
 * todos ligados a este cargo; el servidor vuelve a comprobar que todo siga calzando. Hay «Deshacer» durante 7 días.
 */
export default function RevisarNomina({ movimiento, alCerrar }: { movimiento: { id: string; fecha: string; glosa: string; monto: number }; alCerrar?: () => void }) {
  const router = useRouter();
  const [datos, setDatos] = useState<DatosNomina | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [quitados, setQuitados] = useState<Set<string>>(new Set());
  const [pendiente, iniciar] = useTransition();

  useEffect(() => {
    let vigente = true;
    datosNominaAction(movimiento.id).then((r) => {
      if (!vigente) return;
      if (r.ok) setDatos(r.datos);
      else setError(r.error);
    });
    return () => {
      vigente = false;
    };
  }, [movimiento.id]);

  if (error) return <p className="rounded-xl bg-rose-500/[0.08] px-3 py-3 text-[13px] font-medium text-alerta">{error}</p>;
  if (!datos) return <p className="flex items-center justify-center gap-2 py-10 text-[13px] text-gris"><IconLoader2 size={16} className="animate-spin" /> Leyendo la nómina…</p>;

  const total = Math.abs(movimiento.monto);
  const elegidos = datos.pagos.filter((p) => !quitados.has(p.idLinea));
  const suma = elegidos.reduce((s, p) => s + p.monto, 0);
  const facturas = elegidos.reduce((s, p) => s + p.documentos.length, 0);
  const quedan = total - suma;
  const alternar = (id: string) =>
    setQuitados((x) => {
      const n = new Set(x);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 rounded-xl bg-tinta/[0.04] px-3 py-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-gris">Nómina {datos.nomina.idNomina}</span>
        <span className="min-w-0 flex-1 text-[12.5px] text-tinta">
          {datos.nomina.fechaPago ? `pagada el ${fechaCl(datos.nomina.fechaPago)} · ` : ""}{datos.nomina.estado} · {datos.nomina.pagos} {datos.nomina.pagos === 1 ? "pago" : "pagos"}
          {datos.nomina.descripcion ? ` · ${datos.nomina.descripcion}` : ""}
        </span>
        <span className="text-[15px] font-bold tabular-nums text-alerta">{clp(movimiento.monto)}</span>
      </div>

      <p className="text-[12px] text-gris">
        Este cargo del banco es <strong className="text-tinta">una nómina de pago masivo</strong>: el banco informa a quién pagó cada monto. Abajo están los pagos a{" "}
        <strong className="text-tinta">proveedores</strong> que calzan con una factura recibida porque el <strong className="text-tinta">RUT es el mismo</strong> y el{" "}
        <strong className="text-tinta">monto es idéntico</strong>. Quita la casilla de lo que no te convenza.
      </p>

      {datos.pagos.length === 0 ? (
        <p className="rounded-xl border border-borde px-3 py-6 text-center text-[13px] text-gris">
          Ningún pago de esta nómina calza con una factura recibida abierta (mismo RUT y monto exacto). Pueden ser sueldos u otros pagos, o facturas que todavía no están en el Core.
        </p>
      ) : (
        <ul className="max-h-[40vh] divide-y divide-borde overflow-y-auto rounded-xl border border-borde">
          {datos.pagos.map((p) => {
            const marcado = !quitados.has(p.idLinea);
            return (
              <li key={p.idLinea}>
                <label className={`grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2 ${marcado ? "bg-emerald-500/[0.05]" : "opacity-60"}`}>
                  <input type="checkbox" checked={marcado} onChange={() => alternar(p.idLinea)} aria-label={`Incluir el pago a ${p.nombre}`} />
                  <span className="min-w-0">
                    <span className="block break-words text-[13px] font-semibold text-tinta">{p.nombre}</span>
                    <span className="block text-[11px] text-gris">RUT {rutBonito(p.rut)}</span>
                    <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px]">
                      {p.documentos.map((d) => (
                        <span key={d.id}>
                          <span className="font-bold text-tinta">{d.etiqueta}</span> <span className="text-gris">recibida {fechaCl(d.fechaEmision)}</span>
                          {d.porConciliar && <span className="ml-1 rounded-full bg-violet-500/10 px-1.5 py-px text-[10px] font-semibold text-violet-700">por conciliar</span>}
                        </span>
                      ))}
                    </span>
                    {p.pagoProgramado && <span className="block text-[11.5px] text-gris">Ya tiene el pago programado <strong className="text-tinta">{p.pagoProgramado}</strong>: se marca pagado (no se crea otro).</span>}
                  </span>
                  <span className="text-right text-[14px] font-bold tabular-nums text-tinta">{clp(p.monto)}</span>
                </label>
              </li>
            );
          })}
        </ul>
      )}

      {(datos.sinCalce.length > 0 || datos.otras.n > 0 || datos.noPagadas.n > 0) && (
        <details className="rounded-xl border border-borde text-[12.5px]">
          <summary className="cursor-pointer select-none px-3 py-2 font-semibold text-tinta">
            Lo que no se concilia de un clic · {datos.sinCalce.length + datos.otras.n + datos.noPagadas.n}
          </summary>
          <div className="space-y-2 border-t border-borde px-3 py-2 text-gris">
            {datos.sinCalce.length > 0 && (
              <div>
                <p className="mb-0.5 font-semibold text-tinta">Proveedores cuyo pago no calza con una factura ({datos.sinCalce.length})</p>
                <ul className="space-y-0.5">
                  {datos.sinCalce.slice(0, 40).map((s) => (
                    <li key={s.idLinea} className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-semibold text-tinta">{s.nombre}</span>
                      <span>RUT {rutBonito(s.rut)}</span>
                      <span className="tabular-nums">{clp(s.monto)}</span>
                      <span>· {MOTIVO[s.motivo]}{s.pagoProgramado ? ` (${s.pagoProgramado})` : ""}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-0.5">Estos se concilian a mano.</p>
              </div>
            )}
            {datos.otras.n > 0 && (
              <p>
                <strong className="text-tinta">{datos.otras.n}</strong> {datos.otras.n === 1 ? "pago" : "pagos"} a personas o RUT que no son proveedores en el Core, por <strong className="text-tinta">{clp(datos.otras.monto)}</strong>
                {" "}(sueldos, anticipos u otros): no se muestran aquí.
              </p>
            )}
            {datos.noPagadas.n > 0 && (
              <p>
                <strong className="text-tinta">{datos.noPagadas.n}</strong> {datos.noPagadas.n === 1 ? "pago que el banco no ejecutó" : "pagos que el banco no ejecutó"} (rechazados o en proceso), por{" "}
                <strong className="text-tinta">{clp(datos.noPagadas.monto)}</strong>.
              </p>
            )}
          </div>
        </details>
      )}

      <div className="rounded-xl border border-borde bg-tinta/[0.03] p-3 text-[12px] text-gris">
        <p>
          <strong className="text-tinta">Qué pasa al confirmar:</strong> a cada proveedor marcado le nace su pago (ya pagado), con sus facturas, y todos quedan ligados a este cargo. Sus facturas pasan a{" "}
          <strong className="text-tinta">«Pagado · conciliado»</strong>. El cargo queda conciliado por lo que tiene factura; lo demás de la nómina sigue sin factura. Si algo no te cuadra después, aparece un botón{" "}
          <strong className="text-tinta">Deshacer</strong> que sirve durante 7 días.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="min-w-0 flex-1 text-[13px]">
          {elegidos.length === 0 ? (
            <span className="text-gris">No hay ningún pago marcado.</span>
          ) : (
            <>
              Se conciliarán <strong>{elegidos.length}</strong> {elegidos.length === 1 ? "pago" : "pagos"} con <strong>{facturas}</strong> {facturas === 1 ? "factura" : "facturas"} por <strong>{clp(suma)}</strong>
              {" "}de {clp(total)}.{quedan > 0 && <span className="text-aviso"> Quedan {clp(quedan)} de la nómina sin factura.</span>}
            </>
          )}
        </span>
        <button type="button" className={BOTON_SEC} onClick={() => alCerrar?.()} disabled={pendiente}>Cancelar</button>
        <button
          type="button"
          disabled={pendiente || elegidos.length === 0}
          className={BOTON}
          onClick={() =>
            iniciar(async () => {
              const r = await conciliarNominaAction(movimiento.id, elegidos.map((p) => p.idLinea));
              if (!r.ok) return avisar(r.error);
              if (r.mensaje) avisar(r.mensaje, "ok");
              router.refresh();
              alCerrar?.();
            })
          }
        >
          {pendiente && <IconLoader2 size={14} className="animate-spin" />} Conciliar {elegidos.length > 0 ? `(${elegidos.length})` : ""}
        </button>
      </div>
    </div>
  );
}
