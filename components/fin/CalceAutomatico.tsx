import { DTE_CORTO } from "@/lib/fin/modelo";
import { clp, fechaCl } from "@/lib/fin/reglas";
import type { cargarVista } from "@/lib/fin/datos";
import { TARJETA } from "@/lib/estilos";
import {
  calzarMovimientos, documentosParaCalce, movimientosParaCalce, resumirCalce,
  type Calce, type DocumentoParaCalce, type MotivoSinCalce, type MovimientoParaCalce, type NivelCalce, type ResumenCalce,
} from "@/lib/fin/conciliacion-auto";
import { Chip, Kpi, Seccion, TD, TH } from "./piezas";

type V = Awaited<ReturnType<typeof cargarVista>>;

// Calce automático (prueba): mira cada abono y cargo del banco que aún no se liga a nada y propone a qué facturas corresponde,
// por RUT y monto. SOLO LEE: no cambia ningún documento ni movimiento. La regla vive en lib/fin/conciliacion-auto.ts.

const FILAS = 60;

const NIVEL: Record<NivelCalce, { texto: string; tono: string }> = {
  exacto: { texto: "Exacto", tono: "bg-emerald-500/12 text-ok dark:text-emerald-300" },
  con_diferencia: { texto: "Con diferencia", tono: "bg-amber-500/12 text-aviso dark:text-amber-300" },
  ambiguo: { texto: "Ambiguo", tono: "bg-rose-500/10 text-alerta" },
};

const MOTIVO: Record<MotivoSinCalce, { texto: string; ayuda: string }> = {
  sin_rut: { texto: "Sin RUT", ayuda: "El banco no informó quién pagó o a quién se pagó: no hay con qué cruzar." },
  rut_sin_documentos: { texto: "RUT sin facturas abiertas", ayuda: "El RUT no es de un cliente o proveedor con facturas por cobrar o pagar anteriores a ese movimiento." },
  monto_no_calza: { texto: "El monto no calza", ayuda: "Hay facturas abiertas de ese RUT, pero ninguna combinación suma el monto (pago parcial, anticipo, retención grande…)." },
};

const nombreDoc = (d: DocumentoParaCalce) => `${DTE_CORTO[d.tipoDte] ?? d.tipoDte} ${d.folio}`;
const montoDe = (n: number) => clp(Math.abs(n));

export default function CalceAutomatico({ v }: { v: V }) {
  const movs = movimientosParaCalce(v.movimientos);
  const docs = documentosParaCalce(v.documentos);
  const res = calzarMovimientos(movs, docs);
  const movPorId = new Map(movs.map((m) => [m.id, m]));
  const docPorId = new Map(docs.map((d) => [d.id, d]));
  const porLado = (lado: "emitido" | "recibido") => ({
    resumen: resumirCalce(res, movs, docs, lado),
    calces: res.calces.filter((c) => ((movPorId.get(c.movimientoId)?.monto ?? 0) > 0 ? "emitido" : "recibido") === lado),
  });
  const abonos = porLado("emitido");
  const cargos = porLado("recibido");

  return (
    <div className="space-y-6">
      <div className={`${TARJETA} space-y-1.5 p-4 text-sm text-tinta`}>
        <p className="font-semibold">Calce automático · prueba</p>
        <p className="text-gris">
          Mira cada abono y cargo del banco que todavía no está ligado a nada y busca a qué facturas corresponde, cruzando el RUT y el monto. <b className="text-tinta">Esto es una simulación: no cambia ningún documento ni movimiento.</b>{" "}
          Sirve para ver cuántos cobros y pagos calzarían solos antes de dejar que se apliquen.
        </p>
        <ul className="list-disc space-y-0.5 pl-5 text-[13px] text-gris">
          <li><b className="text-ok">Exacto</b>: hay una sola combinación de facturas de ese RUT que suma justo el monto del banco. Es lo único que más adelante podría aplicarse solo.</li>
          <li><b className="text-aviso">Con diferencia</b>: la mejor combinación difiere poco (retención, redondeo, comisión). Lo revisa una persona.</li>
          <li><b className="text-alerta">Ambiguo</b>: hay varias combinaciones posibles, o dos movimientos se disputan la misma factura. Lo decide una persona.</li>
        </ul>
      </div>

      <Lado titulo="Abonos del banco ↔ facturas emitidas (cobros)" vacioTexto="No hay abonos sin ligar." r={abonos.resumen} calces={abonos.calces} movPorId={movPorId} docPorId={docPorId} />
      <Lado titulo="Cargos del banco ↔ facturas recibidas (pagos)" vacioTexto="No hay cargos sin ligar." r={cargos.resumen} calces={cargos.calces} movPorId={movPorId} docPorId={docPorId} />
    </div>
  );
}

function Lado({ titulo, vacioTexto, r, calces, movPorId, docPorId }: {
  titulo: string; vacioTexto: string; r: ResumenCalce; calces: Calce[]; movPorId: Map<string, MovimientoParaCalce>; docPorId: Map<string, DocumentoParaCalce>;
}) {
  if (r.analizados.n === 0) return <Seccion titulo={titulo}><p className="text-sm text-gris">{vacioTexto}</p></Seccion>;
  const paraRevisar = r.con_diferencia.n + r.ambiguo.n;
  const sinCalce = r.sinCalce.sin_rut.n + r.sinCalce.rut_sin_documentos.n + r.sinCalce.monto_no_calza.n;
  const montoSin = r.sinCalce.sin_rut.monto + r.sinCalce.rut_sin_documentos.monto + r.sinCalce.monto_no_calza.monto;
  const ordenados = (nivel: NivelCalce[]) =>
    calces.filter((c) => nivel.includes(c.nivel)).sort((a, b) => (movPorId.get(b.movimientoId)?.fecha ?? "").localeCompare(movPorId.get(a.movimientoId)?.fecha ?? ""));
  const exactos = ordenados(["exacto"]);
  const revisar = ordenados(["con_diferencia", "ambiguo"]);
  const pct = (n: number) => (r.analizados.n ? `${Math.round((n / r.analizados.n) * 100)} % de los movimientos` : "");

  return (
    <Seccion titulo={titulo}>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi etiqueta="Movimientos revisados" valor={String(r.analizados.n)} detalle={clp(r.analizados.monto)} />
        <Kpi etiqueta="Exactos" valor={String(r.exacto.n)} detalle={`${clp(r.exacto.monto)} · ${pct(r.exacto.n)}`} tono="text-ok" ayuda="Se podrían aplicar solos" />
        <Kpi etiqueta="Para revisar" valor={String(paraRevisar)} detalle={`${r.con_diferencia.n} con diferencia · ${r.ambiguo.n} ambiguos`} tono={paraRevisar ? "text-aviso" : "text-tinta"} />
        <Kpi etiqueta="Sin calce" valor={String(sinCalce)} detalle={clp(montoSin)} />
      </div>
      {r.exacto.n > 0 && r.porConciliarResueltas > 0 && (
        <p className="mt-2 text-[13px] text-gris">Los exactos resolverían <b className="text-tinta">{r.porConciliarResueltas}</b> {r.porConciliarResueltas === 1 ? "factura «por conciliar»" : "facturas «por conciliar»"}.</p>
      )}

      <div className={`${TARJETA} mt-3 overflow-x-auto`}>
        <table className="w-full min-w-[40rem] text-sm">
          <thead><tr className="border-b border-borde"><th className={TH}>Sin calce</th><th className={`${TH} text-right`}>Movimientos</th><th className={`${TH} text-right`}>Monto</th><th className={TH}>Qué significa</th></tr></thead>
          <tbody>
            {(Object.keys(MOTIVO) as MotivoSinCalce[]).map((k) => (
              <tr key={k} className="border-b border-borde/60 last:border-0">
                <td className={`${TD} font-semibold`}>{MOTIVO[k].texto}</td>
                <td className={`${TD} text-right tabular-nums`}>{r.sinCalce[k].n}</td>
                <td className={`${TD} text-right tabular-nums`}>{clp(r.sinCalce[k].monto)}</td>
                <td className={`${TD} text-gris`}>{MOTIVO[k].ayuda}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Tabla titulo="Calces exactos" calces={exactos} movPorId={movPorId} docPorId={docPorId} />
      <Tabla titulo="Para revisar" calces={revisar} movPorId={movPorId} docPorId={docPorId} />
    </Seccion>
  );
}

function Tabla({ titulo, calces, movPorId, docPorId }: { titulo: string; calces: Calce[]; movPorId: Map<string, MovimientoParaCalce>; docPorId: Map<string, DocumentoParaCalce> }) {
  if (calces.length === 0) return null;
  return (
    <div className="mt-4">
      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gris">{titulo} · {calces.length}</p>
      <div className={`${TARJETA} overflow-x-auto`}>
        <table className="w-full min-w-[56rem] text-sm">
          <thead>
            <tr className="border-b border-borde">
              <th className={TH}>Fecha</th><th className={TH}>Movimiento del banco</th><th className={`${TH} text-right`}>Monto</th><th className={TH}>Facturas</th><th className={TH}>Calce</th>
            </tr>
          </thead>
          <tbody>
            {calces.slice(0, FILAS).map((c) => {
              const m = movPorId.get(c.movimientoId);
              if (!m) return null;
              return (
                <tr key={c.movimientoId} className="border-b border-borde/60 last:border-0">
                  <td className={`${TD} whitespace-nowrap text-gris`}>{fechaCl(m.fecha)}</td>
                  <td className={`${TD} max-w-[22rem] truncate`} title={m.glosa}>{m.glosa}</td>
                  <td className={`${TD} whitespace-nowrap text-right tabular-nums`}>{montoDe(m.monto)}</td>
                  <td className={TD}>
                    <ul className="space-y-0.5">
                      {c.documentoIds.map((id) => {
                        const d = docPorId.get(id);
                        if (!d) return null;
                        return (
                          <li key={id} className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold">{nombreDoc(d)}</span>
                            <span className="max-w-[16rem] truncate text-gris" title={d.razonSocial ?? d.rutContraparte}>{d.razonSocial ?? d.rutContraparte}</span>
                            <span className="tabular-nums text-gris">{clp(d.pendiente)}</span>
                            {d.porConciliar && <span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-[10.5px] font-semibold text-violet-700 dark:text-violet-300">por conciliar</span>}
                          </li>
                        );
                      })}
                    </ul>
                    {c.alternativas.length > 0 && (
                      <p className="mt-1 text-[11px] text-gris">
                        Otra opción: {c.alternativas.map((alt) => alt.map((id) => { const d = docPorId.get(id); return d ? nombreDoc(d) : "?"; }).join(" + ")).join(" · ")}
                      </p>
                    )}
                  </td>
                  <td className={`${TD} whitespace-nowrap`}>
                    <Chip texto={NIVEL[c.nivel].texto} tono={NIVEL[c.nivel].tono} />
                    {c.nivel === "con_diferencia" && (
                      <p className="mt-1 text-[11px] text-gris">El banco movió {clp(Math.abs(c.diferencia))} {c.diferencia > 0 ? "de más" : "de menos"}</p>
                    )}
                    {c.disputado && <p className="mt-1 text-[11px] text-gris">Otro movimiento reclama la misma factura</p>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {calces.length > FILAS && <p className="mt-1.5 text-[11px] text-gris">Se muestran los {FILAS} más recientes de {calces.length}.</p>}
    </div>
  );
}
