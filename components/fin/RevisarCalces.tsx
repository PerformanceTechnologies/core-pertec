"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconArrowRight, IconLoader2 } from "@tabler/icons-react";
import { conciliarCargosSugeridosAction, conciliarSugeridosAction } from "@/app/(protegido)/gestion-financiera/acciones-tesoreria";
import { clp, fechaCl } from "@/lib/fin/reglas";
import { BOTON, BOTON_SEC } from "./ui";
import { avisar } from "./dialogos";

/**
 * Un movimiento del banco y las facturas con que calza justo (mismo RUT y monto exacto): lo que se revisa antes de conciliar.
 * Un abono calza con facturas emitidas (el cliente paga); un cargo, con facturas recibidas (se le paga al proveedor).
 */
export interface CalceSugerido {
  sentido: "abono" | "cargo";
  movimiento: { id: string; fecha: string; glosa: string; monto: number; rut: string | null };
  /** `cliente` es el cliente (abono) o el proveedor (cargo). */
  documentos: { id: string; etiqueta: string; cliente: string; rut: string; fechaEmision: string; monto: number; porConciliar: boolean }[];
  /** Lo que suman las facturas (igual al monto del movimiento). */
  suma: number;
  /** Solo cargos sin RUT: el proveedor se reconoció por su nombre en la glosa (una pista más débil que el RUT: viene sin marcar). */
  porNombre?: { nombre: string; palabra: string };
  /** Solo cargos: número del pago programado que ya existe para esas facturas y que se marca pagado en vez de crear otro («PAG-000012»). */
  pagoProgramado?: string | null;
}

/** «12345678-5» → «12.345.678-5». */
function rutBonito(rut: string | null | undefined): string {
  const limpio = (rut ?? "").replace(/[^0-9kK]/g, "").toUpperCase();
  if (limpio.length < 2) return rut ?? "";
  return `${limpio.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}-${limpio.slice(-1)}`;
}

/**
 * La ventana para REVISAR antes de conciliar: cada abono del banco con las facturas que paga, sus montos, el cliente y la
 * fecha de cada una, y una casilla para dejar fuera lo que no convenza. Recién al confirmar se registra el cobro de cada
 * factura y se liga al banco (el servidor vuelve a comprobar que todo siga calzando).
 */
export default function RevisarCalces({ calces, alCerrar, desmarcarPorNombre = true }: { calces: CalceSugerido[]; alCerrar?: () => void; /** Los calces por nombre vienen sin marcar (se pide una elección expresa); desde un solo movimiento que la persona abrió a propósito, vienen marcados. */ desmarcarPorNombre?: boolean }) {
  const router = useRouter();
  // La lista es de un solo sentido: o todos abonos o todos cargos (cada uno se concilia con su propia acción).
  const cargos = calces[0]?.sentido === "cargo";
  const t = cargos
    ? { mov: "Cargo del banco", movs: "cargos", uno: "cargo", incluir: "Incluir este cargo", quien: "proveedor", factura: "Factura que paga", facturas: "facturas que paga", emitida: "recibida", accion: conciliarCargosSugeridosAction, registro: "el pago de cada factura" }
    : { mov: "Abono del banco", movs: "abonos", uno: "abono", incluir: "Incluir este abono", quien: "cliente", factura: "Factura que paga", facturas: "facturas que paga", emitida: "emitida", accion: conciliarSugeridosAction, registro: "el cobro de cada factura" };
  const [quitados, setQuitados] = useState<Set<string>>(() => new Set(desmarcarPorNombre ? calces.filter((c) => c.porNombre).map((c) => c.movimiento.id) : []));
  const hayNombre = calces.some((c) => c.porNombre);
  const todosNombre = calces.length > 0 && calces.every((c) => c.porNombre);
  const [pendiente, iniciar] = useTransition();
  const elegidos = calces.filter((c) => !quitados.has(c.movimiento.id));
  const total = elegidos.reduce((s, c) => s + c.suma, 0);
  const facturas = elegidos.reduce((s, c) => s + c.documentos.length, 0);
  const alternar = (id: string) => setQuitados((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="space-y-3 text-sm">
      {todosNombre ? (
        <p className="text-[12px] text-gris">
          Estos {t.movs} <strong className="text-tinta">no traen el RUT del {t.quien}</strong>. Se proponen porque el <strong className="text-tinta">nombre del {t.quien} aparece en la glosa</strong> y el <strong className="text-tinta">monto es idéntico</strong>{" "}
          a lo que se le debe. Es una pista más débil que el RUT: <strong className="text-tinta">marca solo los que reconozcas</strong>.
        </p>
      ) : (
        <p className="text-[12px] text-gris">
          Revisa que cada {t.uno} del banco corresponda a las facturas de su derecha. Calzan porque el <strong className="text-tinta">RUT del {t.quien} es el mismo</strong> y el <strong className="text-tinta">monto es idéntico</strong>.
          Quita la casilla de lo que no te convenza: no se concilia.
          {hayNombre && <> Los marcados <strong className="text-tinta">«Por nombre»</strong> no traen RUT (se reconocieron por el nombre en la glosa): vienen sin marcar y los eliges tú.</>}
        </p>
      )}
      {calces.length > 1 && (
        <div className="flex items-center gap-3 text-[12px]">
          <button type="button" className="font-semibold text-naranjo hover:underline" onClick={() => setQuitados(new Set())}>Marcar todos</button>
          <button type="button" className="font-semibold text-naranjo hover:underline" onClick={() => setQuitados(new Set(calces.map((c) => c.movimiento.id)))}>Quitar todos</button>
        </div>
      )}

      <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
        {calces.map((c) => {
          const marcado = !quitados.has(c.movimiento.id);
          return (
            <label key={c.movimiento.id} className={`grid cursor-pointer gap-3 rounded-xl border p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1.2fr)] sm:items-center ${marcado ? (c.porNombre ? "border-amber-500/40 bg-amber-500/[0.06]" : "border-emerald-500/40 bg-emerald-500/[0.05]") : "border-borde opacity-60"}`}>
              <input type="checkbox" checked={marcado} onChange={() => alternar(c.movimiento.id)} aria-label={t.incluir} />
              <span className="min-w-0">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-gris">{t.mov} · {fechaCl(c.movimiento.fecha)}</span>
                <span className="block break-words text-[13px] font-semibold text-tinta">{c.movimiento.glosa}</span>
                <span className={`block text-[15px] font-bold tabular-nums ${cargos ? "text-alerta" : "text-ok"}`}>{clp(c.movimiento.monto)}</span>
                {c.movimiento.rut && <span className="block text-[11px] text-gris">RUT {rutBonito(c.movimiento.rut)}</span>}
                {c.porNombre && <span className="mt-0.5 inline-flex rounded-full bg-amber-500/12 px-2 py-0.5 text-[10.5px] font-semibold text-aviso" title="El cargo no trae RUT: se reconoció al proveedor por una palabra de su nombre que está en la glosa.">Por nombre · «{c.porNombre.palabra}» está en el nombre del proveedor</span>}
              </span>
              <IconArrowRight size={18} className="hidden text-gris sm:block" />
              <span className="min-w-0">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-gris">{c.documentos.length === 1 ? t.factura : `${c.documentos.length} ${t.facturas}`}</span>
                <ul className="space-y-1">
                  {c.documentos.map((d) => (
                    <li key={d.id} className="text-[13px]">
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-bold text-tinta">{d.etiqueta}</span>
                        <span className="text-[11px] text-gris">{t.emitida} {fechaCl(d.fechaEmision)}</span>
                        {d.porConciliar && <span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-[10.5px] font-semibold text-violet-700">por conciliar</span>}
                        <span className="ml-auto font-semibold tabular-nums">{clp(d.monto)}</span>
                      </span>
                      <span className="block break-words text-[12px] text-gris">{d.cliente} · RUT {rutBonito(d.rut)}</span>
                    </li>
                  ))}
                </ul>
                {c.pagoProgramado && <span className="mt-1 block text-[11.5px] text-gris">Ya tiene el pago programado <strong className="text-tinta">{c.pagoProgramado}</strong>: se marca pagado con este cargo (no se crea otro).</span>}
              </span>
            </label>
          );
        })}
      </div>

      <div className="rounded-xl border border-borde bg-tinta/[0.03] p-3 text-[12px] text-gris">
        <p>
          <strong className="text-tinta">Qué pasa al confirmar:</strong> se registra {t.registro} y se liga al {t.uno} del banco; las facturas quedan en{" "}
          <strong className="text-tinta">{cargos ? "«Pagado · conciliado»" : "«Cobrado · conciliado»"}</strong>. Si algo no te cuadra después, en la vista <strong className="text-tinta">«Conciliados»</strong> aparece un botón <strong className="text-tinta">Deshacer</strong> que sirve durante 7 días.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="flex-1 text-[13px]">
          {elegidos.length === 0 ? (
            <span className="text-gris">No hay ningún {t.uno} marcado.</span>
          ) : (
            <>
              Se conciliarán <strong>{elegidos.length}</strong> {elegidos.length === 1 ? t.uno : t.movs} con <strong>{facturas}</strong> {facturas === 1 ? "factura" : "facturas"} por <strong>{clp(total)}</strong>.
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
              const r = await t.accion(elegidos.map((c) => ({ movimientoId: c.movimiento.id, documentoIds: c.documentos.map((d) => d.id) })));
              if (!r.ok) return avisar(r.error);
              if (r.mensaje) avisar(r.mensaje, "ok");
              router.refresh();
              alCerrar?.();
            })
          }
        >
          {pendiente && <IconLoader2 size={14} className="animate-spin" />} Confirmar y conciliar {elegidos.length > 0 ? `(${elegidos.length})` : ""}
        </button>
      </div>
    </div>
  );
}
