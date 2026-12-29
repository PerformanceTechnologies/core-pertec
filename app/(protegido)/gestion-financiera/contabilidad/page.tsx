import Link from "next/link";
import { IconLock, IconLockOpen } from "@tabler/icons-react";
import { RUTA_FIN, asientosGuardados, cargarVista, cuentasContables, entradaContable, estadoPeriodo } from "@/lib/fin/datos";
import { clp, fechaCl, finDeMes, inicioDeMes, mesLargo } from "@/lib/fin/reglas";
import { balanceComprobacion, documentosSinAsiento, estadoResultados, generarAsientos } from "@/lib/fin/contabilidad";
import { DTE_CORTO } from "@/lib/fin/modelo";
import { TABLA_ESCRITORIO, TARJETA } from "@/lib/estilos";
import { cerrarPeriodoAction, contabilizarPeriodoAction } from "../acciones-tesoreria";
import { Banda, Pestanas, Seccion, TD, TH } from "@/components/fin/piezas";
import { BotonAccion } from "@/components/fin/ui";
import { BOTON, BOTON_SEC, ITEM_MENU } from "@/components/fin/estilos";
import MenuOpciones from "@/components/MenuOpciones";
import { BOTON_MOVIL, BOTON_MOVIL_SEC, ChipsMovil, CifraMovil, ListaMovil, PlegableMovil, TarjetaMovil } from "@/components/movil/piezas";

export const dynamic = "force-dynamic";

export default async function ContabilidadPage({ searchParams }: { searchParams: Promise<{ ver?: string; mes?: string }> }) {
  const sp = await searchParams;
  const v = await cargarVista();
  const desde = /^\d{4}-\d{2}$/.test(sp.mes ?? "") ? `${sp.mes}-01` : inicioDeMes(v.hoy);
  const hasta = finDeMes(desde);
  const [anio, mes] = [Number(desde.slice(0, 4)), Number(desde.slice(5, 7))];
  const [guardados, periodo, nombres] = await Promise.all([asientosGuardados(v.empresa.id, desde, hasta), estadoPeriodo(v.empresa.id, anio, mes), cuentasContables(v.empresa.id)]);
  const propuestos = generarAsientos(entradaContable(v), desde, hasta);
  const yaGuardados = new Set(guardados.map((a) => `${a.origenTipo}|${a.origenId}`));
  const pendientes = propuestos.filter((a) => !yaGuardados.has(`${a.origenTipo}|${a.origenId}`)).length;
  const base = guardados.length ? guardados : propuestos;
  const saldos = balanceComprobacion(base);
  const er = estadoResultados(saldos);
  const ver = sp.ver ?? "diario";
  const activa = Boolean(v.flags.contabilidad_activa);
  const meses = Array.from({ length: 12 }, (_, i) => inicioDeMes(v.hoy, -i));
  const libro = (dir: "emitido" | "recibido") => v.documentos.filter((d) => d.direccion === dir && d.estado === "vigente" && d.tipoDte !== 52 && d.fechaEmision >= desde && d.fechaEmision <= hasta);
  const signo = (d: { tipoDte: number }) => (d.tipoDte === 61 ? -1 : 1);
  const iva = (dir: "emitido" | "recibido") => libro(dir).reduce((s, d) => s + signo(d) * d.iva, 0);
  // Lo que está en los libros y no propone asiento se avisa con su causa, en vez de omitirlo en silencio.
  const { descuadrados, porConciliar } = documentosSinAsiento([...libro("emitido"), ...libro("recibido")], propuestos);
  const avisoPorConciliar = porConciliar.length === 1
    ? "Un documento «por conciliar» aún no genera asiento: se contabiliza al ligarlo con su movimiento del banco."
    : `${porConciliar.length} documentos «por conciliar» aún no generan asiento: se contabilizan al ligarlos con sus movimientos del banco.`;
  const url = (k: string) => `${RUTA_FIN}/contabilidad?ver=${k}&mes=${desde.slice(0, 7)}`;
  const nombre = (c: string) => nombres.get(c) ?? c;
  // Las acciones del período, con la clase según dónde van (barra de escritorio, botón grande o «Opciones» en el celular).
  const puedeContabilizar = periodo.estado !== "cerrado" && activa;
  const botonContabilizar = (clase: string) => <BotonAccion accion={contabilizarPeriodoAction.bind(null, anio, mes)} className={clase} confirmar={`Contabilizar ${mesLargo(desde)}: se guardan los asientos propuestos que falten.`}>Contabilizar mes{pendientes > 0 ? ` (${pendientes})` : ""}</BotonAccion>;
  const botonPeriodo = (clase: string) =>
    periodo.estado !== "cerrado" ? (
      <BotonAccion accion={cerrarPeriodoAction.bind(null, anio, mes, true)} className={clase} confirmar={`Cerrar ${mesLargo(desde)}: no se podrán registrar documentos con fecha en ese mes.`}><IconLock size={14} /> Cerrar período</BotonAccion>
    ) : (
      <BotonAccion accion={cerrarPeriodoAction.bind(null, anio, mes, false)} className={clase} motivo="¿Por qué se reabre el período?"><IconLockOpen size={14} /> Reabrir</BotonAccion>
    );

  const ivaMes = iva("emitido") - iva("recibido");
  const vencido = periodo.estado !== "cerrado" && desde < inicioDeMes(v.hoy);

  return (
    <div className="space-y-3">
      {/* Celular: la cifra del mes (IVA a pagar), lo pendiente, UNA acción y las vistas como chips. */}
      <div className="space-y-5 lg:hidden">
        <form className="flex items-center gap-2">
          <input type="hidden" name="ver" value={ver} />
          <select name="mes" defaultValue={desde.slice(0, 7)} aria-label="Mes" className="min-h-11 min-w-0 flex-1 rounded-xl border border-borde bg-superficie px-3 text-[15px] font-semibold capitalize text-tinta">
            {meses.map((m) => <option key={m} value={m.slice(0, 7)}>{mesLargo(m)}</option>)}
          </select>
          <button className="min-h-11 rounded-xl border border-borde bg-superficie px-5 text-sm font-semibold text-tinta">Ver</button>
        </form>
        <CifraMovil
          etiqueta={ivaMes >= 0 ? "IVA a pagar del mes" : "Remanente de IVA"}
          valor={clp(Math.abs(ivaMes))}
          detalle="Estimación F29: débito − crédito"
          secundarias={[
            { etiqueta: "Resultado", valor: clp(er.resultado), tono: er.resultado < 0 ? "text-alerta" : "" },
            { etiqueta: "Período", valor: periodo.estado === "cerrado" ? "Cerrado" : "Abierto", tono: vencido ? "text-aviso" : "" },
          ]}
        />
        {descuadrados.length > 0 && (
          <PlegableMovil titulo="No generan asiento" resumen={<span className="font-semibold text-alerta">{descuadrados.length}</span>}>
            <p className="mb-2 text-xs text-gris">El total no es neto + exento + IVA. Corrígelos antes de contabilizar.</p>
            <ul className="space-y-1.5 text-sm">
              {descuadrados.map((d) => (
                <li key={d.id} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate text-tinta">{DTE_CORTO[d.tipoDte] ?? d.tipoDte} {d.folio} · {d.razonSocial ?? "—"}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{clp(d.total)}</span>
                </li>
              ))}
            </ul>
          </PlegableMovil>
        )}
        {porConciliar.length > 0 && <p className="text-xs text-gris">{avisoPorConciliar}</p>}
        <div className="flex items-center gap-2">
          {puedeContabilizar ? (
            <>
              <div className="flex-1">{botonContabilizar(BOTON_MOVIL)}</div>
              <MenuOpciones className="shrink-0">{botonPeriodo(ITEM_MENU)}</MenuOpciones>
            </>
          ) : (
            <div className="flex-1">{botonPeriodo(vencido ? BOTON_MOVIL : BOTON_MOVIL_SEC)}</div>
          )}
        </div>
        <ChipsMovil
          opciones={[
            { href: url("diario"), texto: "Diario", activo: ver === "diario" },
            { href: url("libros"), texto: "Libros", activo: ver === "libros" },
            { href: url("balance"), texto: "Balance", activo: ver === "balance" },
            { href: url("mayor"), texto: "Mayor", activo: ver === "mayor" },
          ]}
        />
      </div>

      <div className="max-lg:hidden">
      <Banda
        compacta
        etiqueta={`Contabilidad · ${mesLargo(desde)}`}
        valor={clp(er.resultado)}
        bajada={activa ? "Contabilidad integrada: cada documento propone su asiento; al contabilizar el mes quedan guardados." : "Modo contador externo: aquí ves los libros de compra y venta, el IVA del mes y los asientos propuestos para el contador. Se activa la contabilidad integrada en Configuración."}
        cifras={[
          { etiqueta: "Ingresos", valor: clp(er.ingresos) },
          { etiqueta: "Costos y gastos", valor: clp(er.gastos) },
          { etiqueta: "IVA débito − crédito", valor: clp(iva("emitido") - iva("recibido")), detalle: "Estimación F29" },
          { etiqueta: "Período", valor: periodo.estado === "cerrado" ? "Cerrado" : "Abierto", alerta: periodo.estado !== "cerrado" && desde < inicioDeMes(v.hoy) },
        ]}
      />
      </div>
      <div className="flex flex-wrap items-center gap-2 max-lg:hidden">
        <form className="flex items-center gap-2 max-lg:w-full"><input type="hidden" name="ver" value={ver} /><select name="mes" defaultValue={desde.slice(0, 7)} className="rounded-lg border border-borde bg-superficie px-2.5 py-2 text-xs max-lg:min-h-11 max-lg:min-w-0 max-lg:flex-1">{meses.map((m) => <option key={m} value={m.slice(0, 7)}>{mesLargo(m)}</option>)}</select><button className="rounded-lg border border-borde px-3 py-2 text-xs font-semibold max-lg:min-h-11 max-lg:px-5">Ver</button></form>
        <Pestanas base={url("diario")} actual={ver} opciones={[{ clave: "diario", etiqueta: "Libro diario" }, { clave: "mayor", etiqueta: "Mayor" }, { clave: "balance", etiqueta: "Balance y EERR" }, { clave: "libros", etiqueta: "Libros compra/venta" }]} />
        <span className="flex-1 max-lg:hidden" />
        <span className="contents max-lg:hidden">
          {puedeContabilizar && botonContabilizar(BOTON)}
          {botonPeriodo(BOTON_SEC)}
        </span>
      </div>

      {descuadrados.length > 0 && (
        <div className="rounded-xl border-l-[3px] border-amber-500 bg-amber-500/[0.07] px-4 py-3 text-xs text-aviso max-lg:hidden">
          <p className="font-semibold">{descuadrados.length === 1 ? "Un documento no genera asiento" : `${descuadrados.length} documentos no generan asiento`}: su total no es neto + exento + IVA. Corrígelo antes de contabilizar.</p>
          <p className="mt-1">{descuadrados.map((d) => `${DTE_CORTO[d.tipoDte] ?? d.tipoDte} ${d.folio} · ${d.razonSocial ?? "—"} (total ${clp(d.total)}, neto + exento + IVA ${clp(d.neto + d.exento + d.iva)})`).join(" · ")}</p>
        </div>
      )}

      {porConciliar.length > 0 && <p className="text-xs text-gris max-lg:hidden">{avisoPorConciliar}</p>}

      {ver === "diario" && (
        <>
        {/* Celular: un asiento por fila (glosa y total); sus líneas, al tocarlo. */}
        <ul className="space-y-2.5 lg:hidden">
          {base.map((a, i) => (
            <li key={i}>
              <details className="group rounded-xl border border-borde bg-superficie">
                <summary className="flex min-h-12 cursor-pointer list-none items-start gap-3 p-3.5 [&::-webkit-details-marker]:hidden">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold text-tinta">{a.glosa}</p>
                    <p className="mt-0.5 text-xs text-gris">{fechaCl(a.fecha)} · {"numero" in a ? `N° ${a.numero}` : "Propuesto"}</p>
                  </div>
                  <span className="shrink-0 font-bold tabular-nums text-tinta">{clp(a.lineas.reduce((t, l) => t + (l.debe || 0), 0))}</span>
                </summary>
                <ul className="divide-y divide-borde/60 border-t border-borde px-3.5 text-xs">
                  {a.lineas.map((l, k) => (
                    <li key={k} className="flex items-center gap-3 py-2">
                      <span className="min-w-0 flex-1 leading-snug text-tinta">{nombre(l.cuenta)}</span>
                      <span className="shrink-0 tabular-nums text-tinta">{l.debe ? `D ${clp(l.debe)}` : `H ${clp(l.haber)}`}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
          {base.length === 0 && <li className="rounded-xl border border-dashed border-borde px-4 py-8 text-center text-sm text-gris">Sin asientos este mes.</li>}
        </ul>
        <div className="max-lg:hidden">
        <Seccion titulo={guardados.length ? `Asientos contabilizados (${guardados.length})` : `Asientos propuestos (${propuestos.length})`}>
          <div className="space-y-2">
            {base.map((a, i) => (
              <div key={i} className={`${TARJETA} overflow-hidden`}>
                {/* Encabezado: número (o «Propuesto»), fecha y total arriba; la glosa completa debajo (no se corta). */}
                <div className="border-b border-borde px-3 py-2 text-xs sm:px-4">
                  <p className="flex items-baseline gap-2">
                    <span className="font-semibold text-tinta">{"numero" in a ? a.numero : "Propuesto"}</span>
                    <span className="tabular-nums text-gris">{fechaCl(a.fecha)}</span>
                    <span className="ml-auto font-semibold tabular-nums text-tinta">{clp(a.lineas.reduce((t, l) => t + (l.debe || 0), 0))}</span>
                  </p>
                  <p className="mt-0.5 leading-snug text-tinta/80">{a.glosa}</p>
                </div>
                {/* Anchos fijos: Debe y Haber quedan en la misma columna en todos los asientos. */}
                <table className="w-full table-fixed text-xs">
                  <colgroup><col className="w-[3.4rem] sm:w-20" /><col /><col className="w-[5.3rem] sm:w-32" /><col className="w-[5.3rem] sm:w-32" /></colgroup>
                  <thead><tr className="text-[10px] font-semibold uppercase tracking-wide text-gris-suave"><th className="py-1 pl-3 text-left font-semibold sm:pl-4" colSpan={2}>Cuenta</th><th className="px-2 py-1 text-right font-semibold">Debe</th><th className="py-1 pl-2 pr-3 text-right font-semibold sm:pr-4">Haber</th></tr></thead>
                  <tbody>{a.lineas.map((l, k) => <tr key={k} className="border-t border-borde/50"><td className="py-1.5 pl-3 font-mono text-[11px] text-gris sm:pl-4">{l.cuenta}</td><td className="py-1.5 pl-1.5 pr-1 leading-snug text-tinta">{nombre(l.cuenta)}</td><td className="px-2 py-1.5 text-right tabular-nums text-tinta">{l.debe ? clp(l.debe) : ""}</td><td className="py-1.5 pl-2 pr-3 text-right tabular-nums text-tinta sm:pr-4">{l.haber ? clp(l.haber) : ""}</td></tr>)}</tbody>
                </table>
              </div>
            ))}
            {base.length === 0 && <p className={`${TARJETA} p-6 text-center text-sm text-gris`}>Sin movimientos contables en el mes. Los movimientos «Por aclarar» no generan asiento.</p>}
          </div>
        </Seccion>
        </div>
        </>
      )}
      {ver === "mayor" && (
        <div className="space-y-3">
          {saldos.map((s) => (
            <details key={s.cuenta} className={`${TARJETA} overflow-hidden`}>
              <summary className="flex cursor-pointer items-baseline gap-3 px-3 py-2.5 text-sm sm:px-4 max-lg:py-3"><span className="font-mono text-xs text-gris">{s.cuenta}</span><span className="min-w-0 flex-1 font-semibold leading-snug text-tinta">{nombre(s.cuenta)}</span><span className="tabular-nums max-sm:hidden">D {clp(s.debe)}</span><span className="tabular-nums max-sm:hidden">H {clp(s.haber)}</span><span className="text-right font-bold tabular-nums sm:w-32">{clp(s.deudor - s.acreedor)}</span></summary>
              <ul className="border-t border-borde text-xs">{base.flatMap((a) => a.lineas.filter((l) => l.cuenta === s.cuenta).map((l, k) => <li key={`${a.glosa}${k}${a.fecha}`} className="flex flex-wrap gap-x-3 px-3 py-1.5 sm:flex-nowrap sm:px-4 sm:py-1"><span className="w-20 tabular-nums text-gris">{fechaCl(a.fecha)}</span><span className="min-w-0 flex-1 truncate max-sm:order-last max-sm:basis-full">{a.glosa}</span><span className="text-right tabular-nums max-sm:ml-auto sm:w-28">{l.debe ? `D ${clp(l.debe)}` : ""}</span><span className="text-right tabular-nums sm:w-28">{l.haber ? `H ${clp(l.haber)}` : ""}</span></li>))}</ul>
            </details>
          ))}
        </div>
      )}
      {ver === "balance" && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          {/* Celular: una tarjeta por cuenta con su saldo; si cuadra, en una palabra. */}
          <ListaMovil>
            {saldos.map((s) => (
              <TarjetaMovil key={s.cuenta} titulo={nombre(s.cuenta)} derecha={clp(s.deudor - s.acreedor)} meta={<span className="font-mono">{s.cuenta}</span>} />
            ))}
            <TarjetaMovil
              titulo="Totales"
              derecha={clp(saldos.reduce((t, s) => t + s.debe, 0))}
              estado={saldos.reduce((t, s) => t + s.debe - s.haber, 0) === 0 ? <span className="text-ok">Cuadra</span> : <span className="text-alerta">No cuadra</span>}
            />
          </ListaMovil>
          <div className={`${TABLA_ESCRITORIO} overflow-x-auto rounded-xl border border-borde bg-superficie`}>
            <table className="w-full min-w-[40rem] text-sm">
              <thead><tr className="border-b border-borde"><th className={TH}>Cuenta</th><th className={`${TH} text-right`}>Debe</th><th className={`${TH} text-right`}>Haber</th><th className={`${TH} text-right`}>Deudor</th><th className={`${TH} text-right`}>Acreedor</th></tr></thead>
              <tbody className="divide-y divide-borde">{saldos.map((s) => <tr key={s.cuenta}><td className={TD}><span className="font-mono text-xs text-gris">{s.cuenta}</span> {nombre(s.cuenta)}</td><td className={`${TD} text-right tabular-nums`}>{clp(s.debe)}</td><td className={`${TD} text-right tabular-nums`}>{clp(s.haber)}</td><td className={`${TD} text-right tabular-nums`}>{s.deudor ? clp(s.deudor) : ""}</td><td className={`${TD} text-right tabular-nums`}>{s.acreedor ? clp(s.acreedor) : ""}</td></tr>)}</tbody>
              <tfoot><tr className="border-t-2 border-borde font-bold"><td className={TD}>Totales {saldos.reduce((t, s) => t + s.debe - s.haber, 0) === 0 ? "✓ cuadra" : "⚠ no cuadra"}</td><td className={`${TD} text-right tabular-nums`}>{clp(saldos.reduce((t, s) => t + s.debe, 0))}</td><td className={`${TD} text-right tabular-nums`}>{clp(saldos.reduce((t, s) => t + s.haber, 0))}</td><td className={`${TD} text-right tabular-nums`}>{clp(saldos.reduce((t, s) => t + s.deudor, 0))}</td><td className={`${TD} text-right tabular-nums`}>{clp(saldos.reduce((t, s) => t + s.acreedor, 0))}</td></tr></tfoot>
            </table>
          </div>
          <div className={`${TARJETA} space-y-2 p-5 text-sm max-lg:order-first max-lg:p-4`}>
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-gris">Estado de resultados</p>
            <p className="flex justify-between"><span>Ingresos</span><span className="tabular-nums">{clp(er.ingresos)}</span></p>
            <p className="flex justify-between"><span>Costos y gastos</span><span className="tabular-nums">− {clp(er.gastos)}</span></p>
            <p className="flex justify-between border-t border-borde pt-2 font-bold"><span>Resultado</span><span className={`tabular-nums ${er.resultado < 0 ? "text-alerta" : "text-ok"}`}>{clp(er.resultado)}</span></p>
          </div>
        </div>
      )}
      {ver === "libros" && (
        <div className="grid gap-5 xl:grid-cols-2">
          {(["emitido", "recibido"] as const).map((dir) => (
            <Seccion key={dir} titulo={dir === "emitido" ? `Libro de ventas · IVA débito ${clp(iva("emitido"))}` : `Libro de compras · IVA crédito ${clp(iva("recibido"))}`}>
              {/* Celular: una tarjeta por documento: contraparte y total; documento, fecha e IVA en gris. */}
              <ListaMovil vacio="Sin documentos en el mes.">
                {libro(dir).map((d) => (
                  <TarjetaMovil key={d.id} titulo={d.razonSocial ?? "—"} derecha={clp(signo(d) * d.total)} meta={`${DTE_CORTO[d.tipoDte] ?? d.tipoDte} ${d.folio} · ${fechaCl(d.fechaEmision)} · IVA ${clp(signo(d) * d.iva)}`} />
                ))}
              </ListaMovil>
              <div className={`${TABLA_ESCRITORIO} overflow-x-auto rounded-xl border border-borde bg-superficie`}>
                <table className="w-full min-w-[34rem] text-xs">
                  <thead><tr className="border-b border-borde"><th className={TH}>Doc.</th><th className={TH}>Fecha</th><th className={TH}>Contraparte</th><th className={`${TH} text-right`}>Neto</th><th className={`${TH} text-right`}>IVA</th><th className={`${TH} text-right`}>Total</th></tr></thead>
                  <tbody className="divide-y divide-borde">{libro(dir).map((d) => <tr key={d.id}><td className={TD}>{DTE_CORTO[d.tipoDte] ?? d.tipoDte} {d.folio}</td><td className={TD}>{fechaCl(d.fechaEmision)}</td><td className={`${TD} max-w-[12rem] truncate`}>{d.razonSocial} <span className="text-gris">{d.rutContraparte}</span></td><td className={`${TD} text-right tabular-nums`}>{clp(signo(d) * (d.neto + d.exento))}</td><td className={`${TD} text-right tabular-nums`}>{clp(signo(d) * d.iva)}</td><td className={`${TD} text-right tabular-nums`}>{clp(signo(d) * d.total)}</td></tr>)}</tbody>
                </table>
                {libro(dir).length === 0 && <p className="p-5 text-center text-xs text-gris">Sin documentos en el mes.</p>}
              </div>
            </Seccion>
          ))}
          <p className="text-[11px] text-gris max-lg:hidden xl:col-span-2">Cuadratura con el Registro de Compras y Ventas del SII: compara estos libros con la pantalla <Link href="/finanzas/facturacion?ver=archivo" className="font-semibold text-naranjo">Facturación › Archivo</Link> del Core.</p>
        </div>
      )}
    </div>
  );
}
