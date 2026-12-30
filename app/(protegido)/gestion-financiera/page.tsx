import Link from "next/link";
import { IconCalendarStats, IconChartBar, IconClock, IconFolders, IconTargetArrow, IconUsers } from "@tabler/icons-react";
import { RUTA_FIN, cargarComercial, cargarVista, RUTA_VENTAS, RUTA_COMPRAS } from "@/lib/fin/datos";
import { entradaPanel } from "@/lib/fin/panel-entrada";
import { proyeccionBase } from "@/lib/fin/panel-proyeccion";
import { clp, clpCorto, diaChile, diasEntre, fechaCl, sumarDias } from "@/lib/fin/reglas";
import { ETAPAS_OPORTUNIDAD } from "@/lib/fin/modelo";
import { LISTA_MOVIL, TABLA_ESCRITORIO, TARJETA, TARJETA_MOVIL } from "@/lib/estilos";
import { COLOR_ETAPA, Monto, Seccion } from "@/components/fin/piezas";
import { AtencionHoy, CajaHoy, Cifras, PrimerosPasos } from "@/components/fin/ResumenArriba";
import { BOTON_MOVIL, CifraMovil, DatosMovil, FilaPendiente, ListaMovil, PlegableMovil, TarjetaMovil, TodoAlDia } from "@/components/movil/piezas";

export const dynamic = "force-dynamic";

const pct = (x: number | null) => (x === null ? "—" : `${(x * 100).toLocaleString("es-CL", { maximumFractionDigits: 1 })}%`);

/** Tramos de antigüedad: por vencer, 1–30, 31–60, 61–90, más de 90 días. */
function aging(items: { vence: string | null; monto: number }[], hoy: string) {
  const t = [0, 0, 0, 0, 0];
  for (const x of items) {
    if (x.monto <= 0) continue;
    const d = x.vence ? diasEntre(x.vence, hoy) : 0;
    t[d <= 0 ? 0 : d <= 30 ? 1 : d <= 60 ? 2 : d <= 90 ? 3 : 4] += x.monto;
  }
  return t;
}
const TRAMOS = ["Por vencer", "1–30 días", "31–60", "61–90", "+90"];
const COLOR_TRAMO = ["#0ea5e9", "#f59e0b", "#f97316", "#e11d48", "#9f1239"];

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const diaMes = (f: string) => `${Number(f.slice(8))} ${MESES[Number(f.slice(5, 7)) - 1]}`;

export default async function ResumenFinanzasPage() {
  const [v, com] = await Promise.all([cargarVista(), cargarComercial()]);
  const d = v.dashboard;
  // Sin cuentas no hay caja inicial: la proyección no es real y no debe alarmar.
  const sinCuentas = v.cuentas.length === 0;
  // La misma proyección que Gerencia, con sus supuestos de partida.
  const proy = sinCuentas ? null : proyeccionBase(entradaPanel(v));
  const mesesEnRojo = proy?.cierres.filter((c) => c.falta).length ?? 0;
  const mesActual = v.hoy.slice(0, 7);
  const ventasMes = v.documentos.filter((x) => x.direccion === "emitido" && x.estado === "vigente" && x.fechaEmision.startsWith(mesActual) && [33, 34].includes(x.tipoDte)).reduce((s, x) => s + x.neto + x.exento, 0);
  const anioPasado = `${Number(mesActual.slice(0, 4)) - 1}${mesActual.slice(4)}`;
  const ventasAnioPasado = v.documentos.filter((x) => x.direccion === "emitido" && x.estado === "vigente" && x.fechaEmision.startsWith(anioPasado) && [33, 34].includes(x.tipoDte)).reduce((s, x) => s + x.neto + x.exento, 0);
  const activos = v.proyectos.filter((p) => p.estado === "activo" && !p.esGeneral);
  const vendidoActivos = activos.reduce((s, p) => s + p.cifras.vendido, 0);
  const margenActivos = vendidoActivos ? activos.reduce((s, p) => s + p.cifras.margen, 0) / vendidoActivos : null;
  const mandantes = d.porMandante.filter((m) => m.terminadoSinFacturar || m.porCobrar).sort((a, b) => b.porCobrar + b.terminadoSinFacturar - a.porCobrar - a.terminadoSinFacturar).slice(0, 10);
  const nombre = (id: string | null) => (id ? v.nombreDe.get(id) ?? "—" : "Sin cliente");

  const agingCxc = aging(v.hitos.filter((h) => h.factura && !h.anulado).map((h) => ({ vence: h.vence, monto: h.saldo ?? 0 })), v.hoy);
  const agingCxp = aging(v.compras.filter((c) => c.facturaTotal !== null && !c.fechaPagoReal && !c.anulada && c.paso !== "Histórica (Odoo)").map((c) => ({ vence: c.facturaVence, monto: c.montoFlujo })), v.hoy);
  const maxEtapa = Math.max(...d.porEtapa.map((e) => e.monto), 1);
  const maxFlujo = Math.max(...(proy?.cierres ?? []).flatMap((c) => [c.entra, c.sale, Math.abs(c.caja)]), v.p.minimoCaja, 1);

  const abiertas = com.oportunidades.filter((o) => !["ganada", "perdida"].includes(o.etapa));
  const ponderado = abiertas.reduce((s, o) => s + (o.montoEstimado * o.probabilidad) / 100, 0);
  const cerradas = com.oportunidades.filter((o) => ["ganada", "perdida"].includes(o.etapa));
  const conversion = cerradas.length ? cerradas.filter((o) => o.etapa === "ganada").length / cerradas.length : null;

  // ── Atención hoy: lo que pide acción, priorizado ──
  const sinGestion = v.hitos.filter((h) => h.etapa === "Vencida" && (h.diasVencida ?? 0) > 7);
  const facturasSinOcPorReclamar = v.documentos.filter((x) => x.direccion === "recibido" && x.estado === "vigente" && x.diasParaReclamo !== null && x.diasParaReclamo >= 0 && v.compras.some((c) => c.paso === "Factura sin OC: regularizar" && c.documentoIds.includes(x.id)));
  const atencion = [
    { n: d.movimientosEscalar, texto: "movimientos del banco para escalar", href: `${RUTA_FIN}/tesoreria?ver=escalar`, tono: "rose" },
    { n: d.movimientosPorAclarar, texto: "movimientos por aclarar", href: `${RUTA_FIN}/tesoreria`, tono: "amber" },
    { n: d.facturasSinOc, texto: `facturas sin OC${facturasSinOcPorReclamar.length ? ` (la más urgente: ${Math.min(...facturasSinOcPorReclamar.map((x) => x.diasParaReclamo!))} días para reclamar)` : ""}`, href: `${RUTA_COMPRAS}`, tono: "rose" },
    { n: v.compras.filter((c) => c.paso === "Falta visado de Finanzas").length, texto: "compras esperando visado", href: `${RUTA_COMPRAS}?ver=visar`, tono: "amber" },
    { n: v.compras.filter((c) => c.paso === "Falta aprobación JP o gerente").length, texto: "compras esperando aprobación", href: `${RUTA_COMPRAS}?ver=aprobar`, tono: "amber" },
    { n: v.hitos.filter((h) => h.etapa === "Lista para facturar").length, texto: `hitos listos para facturar (${clpCorto(d.listoParaFacturar)})`, href: `${RUTA_VENTAS}?etapa=Lista para facturar`, tono: "naranjo" },
    { n: sinGestion.length, texto: "facturas vencidas hace más de 7 días", href: `${RUTA_VENTAS}?etapa=Vencida`, tono: "rose" },
    { n: v.cesiones.filter((c) => c.estado === "Cliente pagó: confirmar con el factor").length, texto: "cesiones: cliente pagó, confirmar con el factor", href: `${RUTA_FIN}/tesoreria?ver=factoring`, tono: "amber" },
    { n: v.hitos.filter((h) => h.tipoFlujo === "Por facturar" && h.fechaAceptacion && !h.fechaFlujo && !h.anulado).length, texto: "trabajos por facturar sin fecha estimada de pago", href: `${RUTA_VENTAS}?sinFecha=1`, tono: "slate" },
    { n: mesesEnRojo, texto: "meses con FALTA CAJA en la proyección", href: `${RUTA_FIN}/gastos#caja`, tono: "rose" },
  ].filter((x) => x.n > 0);

  // Primeros pasos: se muestran hasta que la empresa tenga cuentas, una cartola y algo registrado.
  const primerosPasos = [
    { titulo: "Crea tus cuentas", texto: "Banco, tarjeta y caja, con el saldo de hoy. La tarjeta va con su deuda en negativo.", listo: v.cuentas.length > 0, href: `${RUTA_FIN}/configuracion?ver=cuentas`, boton: "Crear cuentas" },
    { titulo: "Importa la cartola", texto: "El CSV o Excel que bajas del banco. Si la vuelves a subir, no se duplica.", listo: Boolean(v.ultimaImportacion) || v.movimientos.length > 0, href: `${RUTA_FIN}/tesoreria`, boton: "Ir a Tesorería" },
    { titulo: "Registra ventas y compras", texto: "Una oportunidad o cotización en Leads, o una solicitud en Compras. El resumen se arma solo.", listo: v.hitos.length > 0 || v.compras.length > 0 || com.oportunidades.length > 0, href: "/leads", boton: "Ir a Leads" },
  ];
  const listos = primerosPasos.filter((x) => x.listo).length;

  const siguientePaso = primerosPasos.find((x) => !x.listo);

  return (
    <>
    {/* Celular: primero lo que hay que hacer (con su número), después la caja en grande; el resto, plegado. */}
    <div className="space-y-6 lg:hidden">
      {siguientePaso && (
        <section aria-label="Primeros pasos" className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-gris">Paso {listos + 1} de {primerosPasos.length}</p>
          <Link href={siguientePaso.href} className={BOTON_MOVIL}>{siguientePaso.titulo}</Link>
        </section>
      )}

      <section aria-label="Qué hay que hacer" className="space-y-2.5">
        <h2 className="font-condensed text-2xl font-bold uppercase leading-none text-tinta">¿Qué hay que hacer?</h2>
        {atencion.length === 0 ? (
          <TodoAlDia />
        ) : (
          <ul className="space-y-2.5">
            {atencion.map((a) => (
              <li key={a.texto}>
                <FilaPendiente cantidad={a.n} texto={a.texto.replace(/ \(.*\)$/, "").replace(/^./, (c) => c.toUpperCase())} href={a.href} tono={a.tono === "rose" ? "alerta" : a.tono === "slate" ? "info" : "naranjo"} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <CifraMovil
        etiqueta="Caja en bancos hoy"
        valor={clp(d.cajaBancos)}
        detalle={v.ultimaImportacion ? `Banco al ${fechaCl(diaChile(v.ultimaImportacion))}` : "Aún no se importa ninguna cartola"}
        secundarias={[
          { etiqueta: "Te deben", valor: clpCorto(d.porCobrar) },
          { etiqueta: "Debes", valor: clpCorto(d.porPagar), tono: d.porPagarVencido > 0 ? "text-alerta" : "" },
        ]}
      />

      <div className="space-y-2.5">
        {proy && (
          <PlegableMovil titulo="Caja próximos 90 días" resumen={proy.bajoMinimo ? <span className="font-semibold text-alerta">Falta caja</span> : "Alcanza"}>
            <DatosMovil
              filas={proy.cierres.map((c): [string, React.ReactNode] => [
                `Al ${diaMes(c.fecha)}`,
                <span key={c.fecha} className={`tabular-nums ${c.falta ? "text-alerta" : ""}`}>{clp(c.caja)}</span>,
              ])}
            />
            <p className="mt-2 text-[11px] text-gris">Estimación: facturas abiertas más ventas, compras y sueldos promedio.</p>
            <Link href={`${RUTA_FIN}/gastos#caja`} className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-naranjo">Ver en Gerencia</Link>
          </PlegableMovil>
        )}
        <PlegableMovil titulo="Por cobrar y por pagar">
          <DatosMovil
            filas={[
              ["Te deben (vencido)", <Link key="a" href={`${RUTA_VENTAS}?ver=facturas`} className="tabular-nums text-alerta">{clp(d.porCobrarVencido)}</Link>],
              ["Listo para facturar", <Link key="b" href={`${RUTA_VENTAS}?etapa=Lista para facturar`} className="tabular-nums">{clp(d.listoParaFacturar)}</Link>],
              ["Debes (vencido)", <Link key="c" href={`${RUTA_COMPRAS}?ver=facturas`} className="tabular-nums text-alerta">{clp(d.porPagarVencido)}</Link>],
              ["Vence en 30 días", <span key="d" className="tabular-nums">{clp(d.porPagar30)}</span>],
              ["Ventas del mes (neto)", <span key="e" className="tabular-nums">{clp(ventasMes)}</span>],
              ["Margen proyectos activos", pct(margenActivos)],
            ]}
          />
        </PlegableMovil>
        {mandantes.length > 0 && (
          <PlegableMovil titulo="Quién te debe" resumen={`${mandantes.length}`}>
            <ListaMovil>
              {mandantes.map((m) => (
                <TarjetaMovil
                  key={m.clienteId ?? "-"}
                  titulo={nombre(m.clienteId)}
                  derecha={clpCorto(m.porCobrar)}
                  estado={m.vencido ? <span className="text-alerta">Vencido {clpCorto(m.vencido)}</span> : undefined}
                  meta={m.terminadoSinFacturar ? `Sin facturar ${clpCorto(m.terminadoSinFacturar)}` : "Al día"}
                />
              ))}
            </ListaMovil>
          </PlegableMovil>
        )}
        {activos.length > 0 && (
          <PlegableMovil titulo="Proyectos activos" resumen={`${activos.length}`}>
            <ListaMovil>
              {[...activos].sort((a, b) => b.cifras.vendido - a.cifras.vendido).slice(0, 8).map((p) => (
                <TarjetaMovil
                  key={p.id}
                  href={`${RUTA_FIN}/proyectos/${p.id}`}
                  titulo={p.nombre}
                  derecha={<span className={(p.cifras.margenPct ?? 0) < 0.2 ? "text-alerta" : "text-ok"}>{pct(p.cifras.margenPct)}</span>}
                  meta={`Vendido ${clpCorto(p.cifras.vendido)}`}
                />
              ))}
            </ListaMovil>
          </PlegableMovil>
        )}
      </div>
    </div>

    <div className="space-y-7 max-lg:hidden">
      {listos < primerosPasos.length && <PrimerosPasos empresa={v.empresa.nombre} pasos={primerosPasos} />}

      <CajaHoy
        caja={d.cajaBancos}
        deudaTarjeta={d.deudaTarjeta}
        actualizado={v.ultimaImportacion ? fechaCl(diaChile(v.ultimaImportacion)) : null}
        cierres={(proy?.cierres ?? []).map((c) => ({ etiqueta: diaMes(c.fecha), caja: c.caja, falta: c.falta }))}
        punto={proy ? { caja: proy.minimo.caja, fecha: fechaCl(proy.minimo.fecha), bajoDesde: proy.bajoMinimo ? fechaCl(proy.bajoMinimo) : null } : null}
        sinCuentas={sinCuentas}
        minimoCaja={v.p.minimoCaja}
      />

      <Cifras
        entra={{
          porCobrar: d.porCobrar, vencido: d.porCobrarVencido, cedido: d.porCobrarCedido, terminado: d.terminadoSinFacturar, listo: d.listoParaFacturar, factoring: d.cedidasVigentes,
          href: { cobrar: `${RUTA_VENTAS}?ver=facturas`, terminado: `${RUTA_VENTAS}?etapa=Lista para facturar`, factoring: `${RUTA_FIN}/tesoreria?ver=factoring` },
        }}
        sale={{ porPagar: d.porPagar, vencido: d.porPagarVencido, prox30: d.porPagar30, href: `${RUTA_COMPRAS}?ver=facturas` }}
        mes={{ ventas: ventasMes, anioPasado: ventasAnioPasado, margen: pct(margenActivos), vendido: vendidoActivos, href: { ventas: `${RUTA_VENTAS}?ver=facturas`, proyectos: `${RUTA_FIN}/proyectos` } }}
      />

      <AtencionHoy items={atencion} rutinas={`${RUTA_FIN}/rutinas`} />

      {/* ── Proyección y embudo ── */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Seccion titulo="Proyección de caja · 90 días" icono={<IconCalendarStats size={15} />} accion={<Link href={`${RUTA_FIN}/gastos#caja`} className="text-xs font-semibold text-naranjo hover:underline">Ver en Gerencia</Link>}>
          <div className={`${TARJETA} p-5 max-sm:p-4`}>
            {!proy ? (
              <p className="py-12 text-center text-[13px] text-gris">Cuando crees tus cuentas, aquí verás la caja de los próximos 90 días.</p>
            ) : (
              <>
                <div className="grid gap-4 max-sm:gap-2" style={{ gridTemplateColumns: `repeat(${proy.cierres.length}, minmax(0, 1fr))` }}>
                  {proy.cierres.map((c) => (
                    <div key={c.fecha} className="flex flex-col items-center gap-2">
                      <div className="relative flex h-44 w-full items-end justify-center gap-1.5">
                        <div className="animar-crecer w-5 rounded-t bg-emerald-500/80" style={{ height: `${(c.entra / maxFlujo) * 100}%` }} title={`Entradas ${clp(c.entra)}`} />
                        <div className="animar-crecer w-5 rounded-t bg-rose-500/70" style={{ height: `${(c.sale / maxFlujo) * 100}%` }} title={`Salidas ${clp(c.sale)}`} />
                        <div className={`animar-crecer w-5 rounded-t ${c.caja < v.p.minimoCaja ? "bg-rose-600" : "bg-naranjo"}`} style={{ height: `${(Math.max(0, c.caja) / maxFlujo) * 100}%` }} title={`Caja ${clp(c.caja)}`} />
                        <div className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-tinta/30" style={{ bottom: `${(v.p.minimoCaja / maxFlujo) * 100}%` }} title={`Mínimo ${clp(v.p.minimoCaja)}`} />
                      </div>
                      <p className="text-xs font-bold text-tinta">Al {diaMes(c.fecha)}</p>
                      <p className={`text-[11px] font-semibold tabular-nums ${c.falta ? "text-alerta" : "text-ok"}`}>{c.falta ? "FALTA CAJA" : "Alcanza"} {clpCorto(c.caja)}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-borde pt-3 text-[11px] text-gris">
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-emerald-500/80" /> Entradas</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-rose-500/70" /> Salidas</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-naranjo" /> Caja</span>
                  <span className="inline-flex items-center gap-1"><span className="h-0 w-3 border-t-2 border-dashed border-tinta/40" /> Mínimo de caja</span>
                </p>
              </>
            )}
          </div>
        </Seccion>

        <Seccion titulo="Ventas por etapa" icono={<IconChartBar size={15} />}>
          <div className={`${TARJETA} space-y-2 p-5`}>
            {d.porEtapa.map((e) => (
              <Link key={e.etapa} href={`${RUTA_VENTAS}?etapa=${encodeURIComponent(e.etapa)}`} className="group block">
                <div className="flex items-baseline gap-2 text-xs">
                  <span className="min-w-0 flex-1 truncate font-semibold text-tinta group-hover:text-naranjo">{e.etapa}</span>
                  <span className="tabular-nums text-gris">{e.n}</span>
                  <span className="w-16 text-right font-semibold tabular-nums text-tinta">{clpCorto(e.monto)}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-tinta/[0.06]">
                  <div className="animar-llenar h-full rounded-full" style={{ width: `${(e.monto / maxEtapa) * 100}%`, background: COLOR_ETAPA[e.etapa] }} />
                </div>
              </Link>
            ))}
          </div>
        </Seccion>
      </div>

      {/* ── Aging ── */}
      <div className="grid gap-6 lg:grid-cols-2">
        {[{ t: "Antigüedad de cuentas por cobrar", a: agingCxc }, { t: "Antigüedad de cuentas por pagar", a: agingCxp }].map(({ t, a }) => {
          const total = a.reduce((s, x) => s + x, 0);
          return (
            <Seccion key={t} titulo={t} icono={<IconClock size={15} />}>
              <div className={`${TARJETA} p-5`}>
                <div className="animar-llenar flex h-4 overflow-hidden rounded-full bg-tinta/[0.06]">
                  {a.map((x, i) => (x > 0 ? <div key={i} style={{ width: `${(x / (total || 1)) * 100}%`, background: COLOR_TRAMO[i] }} title={`${TRAMOS[i]}: ${clp(x)}`} /> : null))}
                </div>
                <div className="mt-3 grid grid-cols-5 gap-2 text-center max-sm:gap-1">
                  {a.map((x, i) => (
                    <div key={i}>
                      <p className="text-[10px] text-gris">{TRAMOS[i]}</p>
                      <p className="text-xs font-bold tabular-nums" style={{ color: x > 0 ? COLOR_TRAMO[i] : undefined }}>{clpCorto(x)}</p>
                    </div>
                  ))}
                </div>
              </div>
            </Seccion>
          );
        })}
      </div>

      {/* ── Mandantes y proyectos ── */}
      <div className="grid gap-6 xl:grid-cols-2">
        <Seccion titulo="Saldos por mandante" icono={<IconUsers size={15} />}>
          {/* Celular: una tarjeta por mandante con lo por cobrar a la vista. */}
          <ul className={LISTA_MOVIL}>
            {mandantes.map((m) => (
              <li key={m.clienteId ?? "-"} className={TARJETA_MOVIL}>
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 truncate font-semibold text-tinta">{nombre(m.clienteId)}</p>
                  <span className="shrink-0 font-bold tabular-nums text-tinta"><Monto valor={m.porCobrar} corto /></span>
                </div>
                <p className="mt-0.5 text-xs text-gris">
                  Sin facturar {clpCorto(m.terminadoSinFacturar)} · {m.vencido ? <span className="font-semibold text-alerta">vencido {clpCorto(m.vencido)}</span> : "nada vencido"}
                </p>
              </li>
            ))}
            {d.porMandante.length === 0 && <li className={`${TARJETA_MOVIL} text-center text-xs text-gris`}>Sin hitos todavía.</li>}
          </ul>
          <div className={`${TABLA_ESCRITORIO} ${TARJETA} overflow-x-auto`}>
            <table className="w-full text-sm">
              <thead><tr className="border-b border-borde text-left text-[11px] font-semibold uppercase tracking-wide text-gris"><th className="px-4 py-2.5">Mandante</th><th className="px-3 py-2.5 text-right">Terminado sin facturar</th><th className="px-3 py-2.5 text-right">Por cobrar</th><th className="px-4 py-2.5 text-right">Vencido</th></tr></thead>
              <tbody className="divide-y divide-borde">
                {mandantes.map((m) => (
                  <tr key={m.clienteId ?? "-"}>
                    <td className="max-w-[14rem] truncate px-4 py-2 font-semibold text-tinta">{nombre(m.clienteId)}</td>
                    <td className="px-3 py-2 text-right"><Monto valor={m.terminadoSinFacturar} corto /></td>
                    <td className="px-3 py-2 text-right"><Monto valor={m.porCobrar} corto /></td>
                    <td className="px-4 py-2 text-right"><Monto valor={m.vencido} corto tono={m.vencido ? "text-alerta font-semibold" : ""} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {d.porMandante.length === 0 && <p className="p-6 text-center text-xs text-gris">Sin hitos todavía.</p>}
          </div>
        </Seccion>
        <Seccion titulo="Rentabilidad por proyecto" icono={<IconFolders size={15} />}>
          <ul className={`${TARJETA} divide-y divide-borde`}>
            {activos.sort((a, b) => b.cifras.vendido - a.cifras.vendido).slice(0, 8).map((p) => {
              const uso = p.presupuestoCostos ? p.cifras.comprometido / p.presupuestoCostos : null;
              return (
                <li key={p.id}>
                  <Link href={`${RUTA_FIN}/proyectos/${p.id}`} className="block px-4 py-2.5 hover:bg-tinta/[0.02]">
                    <div className="flex items-baseline gap-2 text-sm">
                      <span className="min-w-0 flex-1 truncate font-semibold text-tinta">{p.nombre}</span>
                      <span className="text-xs tabular-nums text-gris">vendido {clpCorto(p.cifras.vendido)}</span>
                      <span className={`w-14 text-right text-xs font-bold tabular-nums ${(p.cifras.margenPct ?? 0) < 0.2 ? "text-alerta" : "text-ok"}`}>{pct(p.cifras.margenPct)}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-tinta/[0.06]">
                      {uso === null ? <div className="h-full w-full bg-slate-300/40" title="Sin presupuesto" /> : <div className={`h-full rounded-full ${uso > 1 ? "bg-rose-500" : uso > 0.85 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${Math.min(100, uso * 100)}%` }} title={`Presupuesto usado ${pct(uso)}`} />}
                    </div>
                  </Link>
                </li>
              );
            })}
            {activos.length === 0 && <li className="p-6 text-center text-xs text-gris">Sin proyectos activos.</li>}
          </ul>
        </Seccion>
      </div>

      {/* ── CRM ── */}
      <Seccion titulo="Pipeline comercial" icono={<IconTargetArrow size={15} />} accion={<Link href={"/leads"} className="text-xs font-semibold text-naranjo hover:underline">Ver leads</Link>}>
        <div className={`${TARJETA} grid gap-4 p-5 md:grid-cols-[minmax(0,1fr)_14rem]`}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ETAPAS_OPORTUNIDAD.filter((e) => !["ganada", "perdida"].includes(e.clave)).map((e) => {
              const xs = abiertas.filter((o) => o.etapa === e.clave);
              return (
                <div key={e.clave} className="rounded-xl border border-borde px-3 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-gris">{e.etiqueta} · {e.probabilidad}%</p>
                  <p className="font-condensed text-xl font-bold tabular-nums text-tinta">{clpCorto(xs.reduce((s, o) => s + o.montoEstimado, 0))}</p>
                  <p className="text-[11px] text-gris">{xs.length} oportunidad{xs.length === 1 ? "" : "es"}</p>
                </div>
              );
            })}
          </div>
          <div className="rounded-xl bg-naranjo/[0.07] px-4 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-naranjo">Forecast ponderado</p>
            <p className="font-condensed text-2xl font-bold tabular-nums text-tinta">{clpCorto(ponderado)}</p>
            <p className="text-[11px] text-gris">Tasa de conversión {pct(conversion)} · cierres próximos 30 días: {abiertas.filter((o) => o.fechaCierre && o.fechaCierre <= sumarDias(v.hoy, 30)).length}</p>
          </div>
        </div>
      </Seccion>
    </div>
    </>
  );
}
