"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconLoader2 } from "@tabler/icons-react";
import { conciliarNominaAction, datosNominaAction } from "@/app/(protegido)/gestion-financiera/acciones-tesoreria";
import { asignarPago, nombreDeFraccion, type CandidataDePago, type DatosNomina, type MotivoSinCalce, type PagoSinCalce } from "@/lib/fin/nomina-calce";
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
  monto_no_calza: "el monto no calza con ninguna factura abierta",
  ambigua: "hay varias facturas que suman justo este monto: elige cuál",
  disputada: "otro pago de esta nómina reclama la misma factura: elige cuál",
  sin_facturas_abiertas: "no tiene facturas recibidas abiertas",
  pago_programado_distinto: "ya tiene un pago programado que no calza igual",
};

function textoRazon(c: CandidataDePago): { texto: string; tono: string }[] {
  return c.razones.map((r) =>
    r === "mismo_monto"
      ? { texto: "Mismo monto del pago", tono: "bg-emerald-500/10 text-ok" }
      : r === "fraccion"
        ? { texto: `El pago es ${nombreDeFraccion(c.divisor ?? 2)} de la factura`, tono: "bg-sky-500/10 text-sky-700 dark:text-sky-300" }
        : { texto: "Monto parecido", tono: "bg-amber-500/12 text-aviso" },
  );
}

/** Lo que pasa si el pago de la línea se aplica a las facturas elegidas: el reparto, o por qué no se puede. */
function vistaPrevia(s: PagoSinCalce, elegidas: CandidataDePago[]) {
  const reparto = asignarPago(s.monto, elegidas.map((c) => ({ id: c.id, fechaEmision: c.fechaEmision, pendiente: c.pendiente })));
  const problema =
    reparto.sobra > 0
      ? `Las facturas elegidas suman ${clp(elegidas.reduce((t, c) => t + c.pendiente, 0))} y el pago es de ${clp(s.monto)}: elige otra más.`
      : reparto.sinUsar.length > 0
        ? "Elegiste una factura de más: el pago ya queda aplicado a las primeras."
        : null;
  return { reparto, problema };
}

/**
 * La ventana para REVISAR la nómina de un cargo del banco antes de conciliarla: una nómina es un solo cargo que paga a muchos, y
 * acá se ven los pagos a PROVEEDORES. Los que calzan exacto con una factura recibida (mismo RUT y monto idéntico) vienen marcados;
 * los que no (paga una parte de una factura, hay dos iguales, una diferencia) se resuelven ELIGIENDO la factura entre las abiertas
 * de ese proveedor, con la razón de cada una y lo que queda de saldo. Los pagos a personas (sueldos) no se muestran: solo cuántos
 * son y cuánto suman. Al confirmar, a cada proveedor le nace su pago, todos ligados a este cargo; el servidor vuelve a comprobar
 * todo. Hay «Deshacer» durante 7 días.
 */
export default function RevisarNomina({ movimiento, alCerrar }: { movimiento: { id: string; fecha: string; glosa: string; monto: number }; alCerrar?: () => void }) {
  const router = useRouter();
  const [datos, setDatos] = useState<DatosNomina | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [quitados, setQuitados] = useState<Set<string>>(new Set());
  // Pagos que no calzaban exacto: las facturas que se eligieron para cada uno y cuáles tienen la lista abierta.
  const [elecciones, setElecciones] = useState<Record<string, string[]>>({});
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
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
  const exactos = datos.pagos.filter((p) => !quitados.has(p.idLinea));
  // Los pagos elegidos a mano: eligieron facturas; los que además cuadran (el pago alcanza y no sobra ninguna) se pueden aplicar.
  const manuales = datos.sinCalce
    .map((s) => {
      const sel = elecciones[s.idLinea] ?? [];
      const elegidas = s.candidatas.filter((c) => sel.includes(c.id));
      return { s, elegidas, ...(elegidas.length > 0 ? vistaPrevia(s, elegidas) : { reparto: null, problema: null }) };
    })
    .filter((x) => x.elegidas.length > 0);
  const manualesValidos = manuales.filter((x) => !x.problema);
  const conProblema = manuales.length - manualesValidos.length;
  const suma = exactos.reduce((t, p) => t + p.monto, 0) + manualesValidos.reduce((t, x) => t + x.s.monto, 0);
  const nPagos = exactos.length + manualesValidos.length;
  const facturas = exactos.reduce((t, p) => t + p.documentos.length, 0) + manualesValidos.reduce((t, x) => t + (x.reparto?.aplicaciones.length ?? 0), 0);
  const quedan = total - suma;
  const alternar = (id: string) =>
    setQuitados((x) => {
      const n = new Set(x);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const alternarFactura = (idLinea: string, idDoc: string) =>
    setElecciones((e) => {
      const actual = e[idLinea] ?? [];
      return { ...e, [idLinea]: actual.includes(idDoc) ? actual.filter((x) => x !== idDoc) : [...actual, idDoc] };
    });
  const alternarLista = (idLinea: string) =>
    setAbiertos((x) => {
      const n = new Set(x);
      if (n.has(idLinea)) n.delete(idLinea);
      else n.add(idLinea);
      return n;
    });
  const conCandidatas = datos.sinCalce.filter((s) => s.candidatas.length > 0);
  const sinCandidatas = datos.sinCalce.filter((s) => s.candidatas.length === 0);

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
        Este cargo del banco es <strong className="text-tinta">una nómina de pago masivo</strong>: el banco informa a quién pagó cada monto. Los pagos a{" "}
        <strong className="text-tinta">proveedores</strong> que calzan con una factura recibida (<strong className="text-tinta">mismo RUT y monto idéntico</strong>) vienen marcados. Los que no calzan exacto
        los resuelves tú, eligiendo la factura. Quita la casilla de lo que no te convenza.
      </p>

      {datos.pagos.length === 0 && conCandidatas.length === 0 ? (
        <p className="rounded-xl border border-borde px-3 py-6 text-center text-[13px] text-gris">
          Ningún pago de esta nómina a proveedores tiene facturas recibidas abiertas con que calzar. Pueden ser sueldos u otros pagos, o facturas que todavía no están en el Core.
        </p>
      ) : (
        datos.pagos.length > 0 && (
          <div>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gris">Calzan justo · {datos.pagos.length}</p>
            <ul className="max-h-[32vh] divide-y divide-borde overflow-y-auto rounded-xl border border-borde">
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
          </div>
        )
      )}

      {conCandidatas.length > 0 && (
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gris">No calzan exacto: elige la factura · {conCandidatas.length}</p>
          <ul className="max-h-[36vh] divide-y divide-borde overflow-y-auto rounded-xl border border-borde">
            {conCandidatas.map((s) => {
              const sel = elecciones[s.idLinea] ?? [];
              const m = manuales.find((x) => x.s.idLinea === s.idLinea);
              const abierto = abiertos.has(s.idLinea);
              return (
                <li key={s.idLinea} className={m && !m.problema ? "bg-emerald-500/[0.05]" : ""}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-[13px] font-semibold text-tinta">{s.nombre}</span>
                      <span className="block text-[11px] text-gris">RUT {rutBonito(s.rut)} · {MOTIVO[s.motivo]}{s.pagoProgramado ? ` (${s.pagoProgramado})` : ""}</span>
                    </span>
                    <span className="text-[14px] font-bold tabular-nums text-tinta">{clp(s.monto)}</span>
                    <button type="button" onClick={() => alternarLista(s.idLinea)} aria-expanded={abierto} className={sel.length > 0 ? BOTON_SEC : `${BOTON_SEC} !border-naranjo/50`}>
                      {sel.length > 0 ? `${sel.length} ${sel.length === 1 ? "factura elegida" : "facturas elegidas"}` : "Elegir factura…"}
                    </button>
                  </div>
                  {abierto && (
                    <ul className="mx-3 mb-2 divide-y divide-borde rounded-lg border border-borde bg-superficie">
                      {s.candidatas.map((c) => (
                        <li key={c.id}>
                          <label className={`grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-2.5 py-1.5 ${sel.includes(c.id) ? "bg-naranjo/[0.06]" : "hover:bg-tinta/[0.03]"}`}>
                            <input type="checkbox" checked={sel.includes(c.id)} onChange={() => alternarFactura(s.idLinea, c.id)} aria-label={`Elegir ${c.etiqueta}`} />
                            <span className="min-w-0">
                              <span className="flex flex-wrap items-baseline gap-x-2">
                                <span className="text-[13px] font-bold text-tinta">{c.etiqueta}</span>
                                <span className="text-[11.5px] text-gris">recibida {fechaCl(c.fechaEmision)}</span>
                                {c.porConciliar && <span className="rounded-full bg-violet-500/10 px-1.5 py-px text-[10px] font-semibold text-violet-700">por conciliar</span>}
                              </span>
                              {c.razones.length > 0 && (
                                <span className="flex flex-wrap gap-1">
                                  {textoRazon(c).map((r) => (
                                    <span key={r.texto} className={`rounded-full px-1.5 py-px text-[10px] font-semibold ${r.tono}`}>{r.texto}</span>
                                  ))}
                                </span>
                              )}
                            </span>
                            <span className="text-right text-[13px] font-semibold tabular-nums">{clp(c.pendiente)}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                  {m && (
                    <div className="mx-3 mb-2 text-[12px]">
                      {m.problema ? (
                        <p className="font-semibold text-alerta">{m.problema}</p>
                      ) : (
                        <ul className="space-y-0.5 text-gris">
                          {m.reparto?.aplicaciones.map((a) => {
                            const c = s.candidatas.find((x) => x.id === a.documentoId)!;
                            return (
                              <li key={a.documentoId}>
                                <strong className="text-tinta">{c.etiqueta}</strong>: se aplican <strong className="text-tinta">{clp(a.monto)}</strong>
                                {a.saldoQueda > 0 ? (
                                  <span className="text-aviso"> · queda un saldo de {clp(a.saldoQueda)} por pagar{c.porConciliar ? " (se daba por pagada: ya no)" : ""}</span>
                                ) : (
                                  <span className="text-ok"> · queda pagada</span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {(sinCandidatas.length > 0 || datos.otras.n > 0 || datos.noPagadas.n > 0) && (
        <details className="rounded-xl border border-borde text-[12.5px]">
          <summary className="cursor-pointer select-none px-3 py-2 font-semibold text-tinta">Lo que no se concilia aquí · {sinCandidatas.length + datos.otras.n + datos.noPagadas.n}</summary>
          <div className="space-y-2 border-t border-borde px-3 py-2 text-gris">
            {sinCandidatas.length > 0 && (
              <div>
                <p className="mb-0.5 font-semibold text-tinta">Proveedores sin facturas abiertas con que calzar ({sinCandidatas.length})</p>
                <ul className="space-y-0.5">
                  {sinCandidatas.slice(0, 40).map((s) => (
                    <li key={s.idLinea} className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-semibold text-tinta">{s.nombre}</span>
                      <span>RUT {rutBonito(s.rut)}</span>
                      <span className="tabular-nums">{clp(s.monto)}</span>
                      <span>· {MOTIVO[s.motivo]}</span>
                    </li>
                  ))}
                </ul>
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
          <strong className="text-tinta">Qué pasa al confirmar:</strong> a cada proveedor marcado le nace su pago (ya pagado), con sus facturas, y todos quedan ligados a este cargo. Cuando el pago cubre la factura completa, queda en{" "}
          <strong className="text-tinta">«Pagado · conciliado»</strong>; cuando paga solo una parte, la factura queda con su saldo por pagar. El cargo queda conciliado por lo que tiene factura; lo demás de la nómina sigue sin factura. Si algo
          no te cuadra después, en la vista <strong className="text-tinta">«Conciliados»</strong> aparece un botón <strong className="text-tinta">Deshacer</strong> que sirve durante 7 días.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="min-w-0 flex-1 text-[13px]">
          {nPagos === 0 ? (
            <span className="text-gris">No hay ningún pago marcado.</span>
          ) : (
            <>
              Se conciliarán <strong>{nPagos}</strong> {nPagos === 1 ? "pago" : "pagos"} con <strong>{facturas}</strong> {facturas === 1 ? "factura" : "facturas"} por <strong>{clp(suma)}</strong>
              {" "}de {clp(total)}.{quedan > 0 && <span className="text-aviso"> Quedan {clp(quedan)} de la nómina sin factura.</span>}
            </>
          )}
          {conProblema > 0 && <span className="text-alerta"> {conProblema} {conProblema === 1 ? "pago con la elección incompleta no se incluye" : "pagos con la elección incompleta no se incluyen"}.</span>}
        </span>
        <button type="button" className={BOTON_SEC} onClick={() => alCerrar?.()} disabled={pendiente}>Cancelar</button>
        <button
          type="button"
          disabled={pendiente || nPagos === 0}
          className={BOTON}
          onClick={() =>
            iniciar(async () => {
              const r = await conciliarNominaAction(movimiento.id, [
                ...exactos.map((p) => ({ idLinea: p.idLinea })),
                ...manualesValidos.map((x) => ({ idLinea: x.s.idLinea, documentoIds: x.elegidas.map((c) => c.id) })),
              ]);
              if (!r.ok) return avisar(r.error);
              if (r.mensaje) avisar(r.mensaje, "ok");
              router.refresh();
              alCerrar?.();
            })
          }
        >
          {pendiente && <IconLoader2 size={14} className="animate-spin" />} Conciliar {nPagos > 0 ? `(${nPagos})` : ""}
        </button>
      </div>
    </div>
  );
}
