"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { IconAlertTriangle, IconArrowDownRight, IconArrowUpRight, IconCalendar, IconChevronRight, IconClockExclamation, IconFileUnknown, IconReceipt2, IconTag, IconX } from "@tabler/icons-react";
import { SIN_PROYECTO, SIN_TIPO, filtrarGastos, sumaDe, totalesPor, type FiltroGastos, type ItemGasto } from "@/lib/fin/panel-gastos";
import {
  TRAMOS, bancoDe, cambio, comparable, dentro, facturasDe, pendienteDe, periodos, porMes, principales, suma, tramoDe,
  type FacturaPanel, type MesPanel, type MovimientoPanel, type PeriodoId, type Rango,
} from "@/lib/fin/panel-gerencia";
import { calendario, concentracion, fijosDe, fijosDelMes, fijosSalidos, proyeccionCaja, supuestosDe, ventasPorEstado, type EstadoCliente, type OtroFlujo, type Supuestos } from "@/lib/fin/panel-proyeccion";
import { clp, clpCorto, diasEntre, fechaCl, finDeMes, inicioDeMes } from "@/lib/fin/reglas";
import { TARJETA } from "@/lib/estilos";
import Barras from "./Barras";
import Calendario from "./Calendario";
import Concentracion from "./Concentracion";
import Cajon, { type ContenidoCajon, type FilaCajon } from "./Cajon";
import Globo, { Linea } from "./Globo";
import Grafico, { nombreMes, type Vista } from "./Grafico";
import Pendientes from "./Pendientes";
import Posicion from "./Posicion";
import Proyeccion from "./Proyeccion";
import TablaCruzada from "./TablaCruzada";

export interface DatosGerencia {
  hoy: string;
  facturas: (FacturaPanel & { href: string | null })[];
  movimientos: MovimientoPanel[];
  gastos: ItemGasto[];
  proyectos: { id: string; nombre: string; activo: boolean; general: boolean }[];
  categorias: { id: string; nombre: string; subcategorias: { id: string; nombre: string }[] }[];
  cuentas: { nombre: string; saldo: number; fecha: string | null }[];
  honorariosSinProyecto: number | null;
  conciliaDesde: string | null;
  ultimoBanco: string | null;
  /** RUT de cada cliente con contrato en el Core: activo si le queda alguno abierto. Los que no están no tienen contrato. */
  contratos: Record<string, "activo" | "terminado">;
  plazos: { cobro: number; pago: number; minimoCaja: number; deudaTarjeta: number };
  /** Excedentes de factoring y partidas escritas en el flujo de Tesorería. */
  otros: OtroFlujo[];
  fijosCargados: Record<string, number>;
}

export type Eleccion = { id: PeriodoId } | { id: "medida"; rango: Rango };

const ORIGEN = { banco: "Banco", rendicion: "Rendición", factoring: "Factoring", honorarios: "Honorarios" } as const;
const TIPO_DOC: Record<number, string> = { 33: "Factura", 34: "Factura exenta", 56: "Nota de débito", 61: "Nota de crédito" };

export default function PanelGerencia({ datos, inicial }: { datos: DatosGerencia; inicial: Eleccion }) {
  const { hoy, facturas, movimientos, gastos } = datos;
  const lista = useMemo(() => periodos(hoy), [hoy]);
  const [eleccion, setEleccion] = useState<Eleccion>(inicial);
  const [filtro, setFiltro] = useState<FiltroGastos>({});
  const [vista, setVista] = useState<Vista>("facturas");
  const [cajon, setCajon] = useState<ContenidoCajon | null>(null);
  const [fechas, setFechas] = useState(inicial.id === "medida");
  const [tabla, setTabla] = useState(false);

  const rango = eleccion.id === "medida" ? eleccion.rango : lista.find((p) => p.id === eleccion.id)!.rango;
  const nombreRango =
    eleccion.id !== "medida"
      ? lista.find((p) => p.id === eleccion.id)!.nombre
      : rango.desde === inicioDeMes(rango.desde) && rango.hasta === finDeMes(rango.desde)
        ? nombreMes(rango.desde.slice(0, 7))
        : `${fechaCl(rango.desde)} a ${fechaCl(rango.hasta)}`;

  const elegir = (e: Eleccion) => {
    setEleccion(e);
    // La dirección queda igual que lo que se ve, para poder compartirla; sin volver a pedir nada al servidor.
    window.history.replaceState(null, "", e.id === "medida" ? `?desde=${e.rango.desde}&hasta=${e.rango.hasta}` : `?p=${e.id}`);
  };

  // ── Cifras del periodo ──
  const primerDato = useMemo(() => [...facturas.map((f) => f.fecha), ...movimientos.map((m) => m.fecha)].sort()[0] ?? null, [facturas, movimientos]);
  const previo = comparable(rango, hoy, primerDato);
  const ventas = facturasDe(facturas, true, rango);
  const totalVentas = suma(ventas, (f) => f.neto);
  const compras = facturasDe(facturas, false, rango);
  const delPeriodo = gastos.filter((g) => dentro(g.fecha, rango));
  const gastado = sumaDe(delPeriodo);
  const banco = bancoDe(movimientos, rango);
  const sinClasificar = movimientos.filter((m) => m.clase === "sin" && m.monto < 0 && dentro(m.fecha, rango));
  const montoSin = suma(sinClasificar, (m) => -m.monto);
  const cobrar = pendienteDe(facturas, true, hoy);
  const pagar = pendienteDe(facturas, false, hoy);
  const caja = suma(datos.cuentas, (c) => c.saldo);
  const fechaCaja = datos.cuentas.map((c) => c.fecha ?? "").sort().at(-1) || null;

  const deltaVentas = previo ? cambio(totalVentas, suma(facturasDe(facturas, true, previo), (f) => f.neto)) : null;
  // El gasto solo se compara si los dos tramos están casi completos: con salidas sin clasificar, el cambio sería falso.
  const completo = (r: Rango) => {
    const b = bancoDe(movimientos, r);
    return b.sale === 0 || b.salePor.sin / b.sale <= 0.2;
  };
  const deltaGasto = previo && completo(rango) && completo(previo) ? cambio(gastado, sumaDe(gastos.filter((g) => dentro(g.fecha, previo)))) : null;

  // ── Lo que viene, siempre desde hoy ──
  const estadoDe = useMemo(() => (rut: string): EstadoCliente => datos.contratos[rut] ?? "sin", [datos.contratos]);
  const base = useMemo(() => supuestosDe(hoy, facturas, movimientos, estadoDe), [hoy, facturas, movimientos, estadoDe]);
  const [ajuste, setAjuste] = useState<Supuestos | null>(null);
  const supuestos = ajuste ?? base.supuestos;
  const [mesPagado, setMesPagado] = useState(false);
  const salidoEsteMes = fijosSalidos(movimientos, hoy);
  const fijosPagados = mesPagado ? Infinity : salidoEsteMes;
  const proyeccion = proyeccionCaja({ fijosPagados, hoy, caja, deudaTarjeta: datos.plazos.deudaTarjeta, facturas, supuestos, plazoCobro: datos.plazos.cobro, plazoPago: datos.plazos.pago, minimoCaja: datos.plazos.minimoCaja, otros: datos.otros, fijosCargados: datos.fijosCargados });
  const agenda = calendario(facturas, hoy);

  // ── Nombres ──
  const nombreProyecto = (id: string) => (id === SIN_PROYECTO ? "Sin proyecto" : datos.proyectos.find((p) => p.id === id)?.nombre ?? "Proyecto");
  const nombreCategoria = (id: string) => (id === SIN_TIPO ? "Sin tipo de gasto" : datos.categorias.find((c) => c.id === id)?.nombre ?? "Categoría");
  const nombreSub = (id: string | null) => (id ? datos.categorias.flatMap((c) => c.subcategorias).find((s) => s.id === id)?.nombre ?? "Subcategoría" : "Sin subcategoría");

  // ── Detalles ──
  const filaFactura = (f: (typeof facturas)[number], monto: number): FilaCajon => {
    const atraso = f.saldo > 0 ? diasEntre(f.vence, hoy) : 0;
    return {
      id: f.id, titulo: f.nombre, monto, fecha: f.fecha, href: f.href,
      sub: `${TIPO_DOC[f.tipo] ?? "Documento"} ${f.folio} · emitida ${fechaCl(f.fecha)}${f.saldo > 0 ? ` · vence ${fechaCl(f.vence)}` : ""}`,
      alerta: atraso > 0 ? `Vencida hace ${atraso} día(s)` : null,
    };
  };
  const abrirPendientes = (titulo: string, sub: string, suyas: FacturaPanel[]) =>
    setCajon({ titulo, sub, filas: (suyas as typeof facturas).map((f) => filaFactura(f, f.saldo)) });
  const abrirPeriodo = (titulo: string, suyas: FacturaPanel[]) =>
    setCajon({ titulo, sub: `${nombreRango} · neto, sin IVA`, filas: ([...suyas].sort((a, b) => b.neto - a.neto) as typeof facturas).map((f) => filaFactura(f, f.neto)) });
  const abrirGastos = (titulo: string, items: ItemGasto[]) =>
    setCajon({
      titulo,
      sub: `${nombreRango} · pagado, con IVA`,
      filas: [...items].sort((a, b) => b.monto - a.monto).map((i) => ({
        id: i.id, titulo: i.texto, monto: i.monto, fecha: i.fecha, href: i.href,
        sub: `${fechaCl(i.fecha)} · ${nombreProyecto(i.proyectoId)} · ${nombreCategoria(i.categoriaId)}${i.subcategoriaId ? ` / ${nombreSub(i.subcategoriaId)}` : ""} · ${ORIGEN[i.origen]}${i.detalle ? ` · ${i.detalle}` : ""}`,
      })),
    });
  const tituloFiltro = (f: FiltroGastos) =>
    [f.proyectoId !== undefined ? nombreProyecto(f.proyectoId) : null, f.categoriaId !== undefined ? nombreCategoria(f.categoriaId) : null, f.subcategoriaId !== undefined ? nombreSub(f.subcategoriaId) : null]
      .filter(Boolean).join(" · ") || "Todos los gastos";

  // ── Gráfico: el año del periodo, hasta el mes en curso y con seis meses como mínimo ──
  const anios = [rango.desde.slice(0, 4), rango.hasta.slice(0, 4)];
  const topeGrafico = finDeMes(hoy);
  const meses = porMes(facturas, movimientos, gastos, anios[0] === anios[1]
    // En los primeros meses del año se arrastran los del anterior, para que «Este mes» no quede con una sola barra.
    ? { desde: anios[0] === hoy.slice(0, 4) ? [`${anios[0]}-01-01`, inicioDeMes(hoy, -5)].sort()[0] : `${anios[0]}-01-01`, hasta: `${anios[0]}-12-31` < topeGrafico ? `${anios[0]}-12-31` : topeGrafico }
    : { desde: inicioDeMes(rango.desde), hasta: rango.hasta < topeGrafico ? rango.hasta : topeGrafico });

  // ── Gasto: «en qué» responde al proyecto elegido y «dónde» a la categoría, así cada lista conserva sus opciones ──
  const baseQue = filtrarGastos(delPeriodo, { proyectoId: filtro.proyectoId });
  const enQue = totalesPor(baseQue, (i) => i.categoriaId).map((x) => ({
    ...x, nombre: nombreCategoria(x.id),
    hijos: totalesPor(baseQue.filter((i) => i.categoriaId === x.id), (i) => i.subcategoriaId ?? "").map((s) => ({ ...s, nombre: nombreSub(s.id || null) })),
  }));
  const porProyecto = totalesPor(filtrarGastos(delPeriodo, { categoriaId: filtro.categoriaId, subcategoriaId: filtro.subcategoriaId }), (i) => i.proyectoId);
  const donde = [...porProyecto, ...datos.proyectos.filter((p) => p.activo && !porProyecto.some((x) => x.id === p.id)).map((p) => ({ id: p.id, monto: 0 }))].map((x) => ({ ...x, nombre: nombreProyecto(x.id) }));
  const filtrados = filtrarGastos(delPeriodo, filtro);
  const hayFiltro = filtro.proyectoId !== undefined || filtro.categoriaId !== undefined;

  // ── Para atender ──
  const vencidas = (p: typeof cobrar) => p.facturas.filter((f) => f.vence < hoy);
  const semana = pagar.facturas.filter((f) => tramoDe(f.vence, hoy) === "semana");
  const atender = [
    cobrar.vencido > 0 && { id: "cobrar", Icono: IconClockExclamation, tono: "text-alerta", texto: `${vencidas(cobrar).length} factura(s) por cobrar vencidas`, monto: cobrar.vencido, accion: () => abrirPendientes("Por cobrar vencido", "Emitidas y sin cobro registrado", vencidas(cobrar)) },
    pagar.vencido > 0 && { id: "pagar", Icono: IconAlertTriangle, tono: "text-alerta", texto: `${vencidas(pagar).length} factura(s) por pagar vencidas`, monto: pagar.vencido, accion: () => abrirPendientes("Por pagar vencido", "Recibidas y sin pago registrado", vencidas(pagar)) },
    semana.length > 0 && { id: "semana", Icono: IconCalendar, tono: "text-aviso", texto: `${semana.length} por pagar en los próximos 7 días`, monto: suma(semana, (f) => f.saldo), accion: () => abrirPendientes("Por pagar en 7 días", "Ordenadas por vencimiento", semana) },
    montoSin > 0 && { id: "sin", Icono: IconTag, tono: "text-aviso", texto: `${sinClasificar.length} salida(s) del banco sin clasificar`, monto: montoSin, href: "/gestion-financiera/tesoreria" },
    Boolean(datos.honorariosSinProyecto) && { id: "honorarios", Icono: IconReceipt2, tono: "text-aviso", texto: `${datos.honorariosSinProyecto} boleta(s) de honorarios sin proyecto`, monto: null, href: "/finanzas/facturacion?ver=honorarios&estado=sin-proyecto" },
    cobrar.porConciliar.n + pagar.porConciliar.n > 0 && { id: "conciliar", Icono: IconFileUnknown, tono: "text-gris", texto: `${cobrar.porConciliar.n + pagar.porConciliar.n} facturas antiguas por conciliar`, monto: null, href: "/gestion-financiera/tesoreria" },
  ].filter(Boolean) as { id: string; Icono: typeof IconTag; tono: string; texto: string; monto: number | null; href?: string; accion?: () => void }[];

  const reparto = concentracion(facturas, rango, estadoDe);
  const proveedores = principales(facturas, false, rango);
  const pastilla = (activa: boolean) => `shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold transition max-lg:min-h-11 ${activa ? "texto-sobre-contraste bg-tinta" : "bg-tinta/[0.06] text-tinta/75 hover:text-tinta"}`;

  return (
    <div className="space-y-4">
      {/* Periodo: una fila que manda en todo el panel. */}
      <div className="space-y-2">
        <div className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 py-0.5 [scrollbar-width:none]">
          {lista.filter((p) => p.id !== "anio-anterior" || (primerDato && primerDato <= p.rango.hasta)).map((p) => (
            <button key={p.id} type="button" aria-pressed={eleccion.id === p.id} onClick={() => elegir({ id: p.id })} className={pastilla(eleccion.id === p.id)}>{p.nombre}</button>
          ))}
          <button type="button" aria-pressed={eleccion.id === "medida"} aria-expanded={fechas} onClick={() => setFechas(!fechas)} className={`${pastilla(eleccion.id === "medida")} inline-flex items-center gap-1.5`}>
            <IconCalendar size={14} /> {eleccion.id === "medida" ? nombreRango : "Fechas"}
          </button>
          <span className="ml-auto shrink-0 pl-3 text-[11px] text-gris max-lg:hidden">{datos.ultimoBanco ? `Banco al ${fechaCl(datos.ultimoBanco)}` : "Sin banco cargado"}</span>
        </div>
        {fechas && (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const desde = String(fd.get("desde"));
              const hasta = String(fd.get("hasta"));
              if (desde && hasta && desde <= hasta) elegir({ id: "medida", rango: { desde, hasta } });
            }}
          >
            {(["desde", "hasta"] as const).map((n) => (
              <label key={n} className="flex items-center gap-1.5 text-xs text-gris">
                {n === "desde" ? "Desde" : "Hasta"}
                <input key={rango[n]} type="date" name={n} defaultValue={rango[n]} required className="h-10 rounded-lg border border-borde bg-superficie px-2 text-base text-tinta lg:text-sm" />
              </label>
            ))}
            <button className="h-10 rounded-lg bg-naranjo px-4 text-xs font-bold text-white transition active:scale-[0.97]">Aplicar</button>
          </form>
        )}
      </div>

      {/* Las cinco cifras, en una sola pieza. Cada una abre su detalle. */}
      <div className={`${TARJETA} grid grid-cols-2 overflow-hidden lg:grid-cols-5`}>
        <Cifra
          etiqueta="Caja en bancos" valor={caja} ancha
          pie={fechaCaja ? `Saldo al ${fechaCl(fechaCaja)}` : "Sin saldo informado"}
          ayuda={<><span className="mb-1 block font-bold">Saldo informado por el banco</span>{datos.cuentas.map((c) => <Linea key={c.nombre} nombre={c.nombre} valor={clp(c.saldo)} />)}</>}
          alTocar={() => setCajon({ titulo: "Movimientos del banco", sub: `${nombreRango} · entradas en positivo`, filas: movimientos.filter((m) => dentro(m.fecha, rango)).sort((a, b) => b.fecha.localeCompare(a.fecha)).map((m) => ({ id: m.id, titulo: m.glosa, sub: `${fechaCl(m.fecha)} · ${m.cuenta}${m.clase === "sin" ? " · sin clasificar" : ""}`, monto: m.monto, fecha: m.fecha, href: "/gestion-financiera/tesoreria" })) })}
        />
        <Cifra
          etiqueta="Ventas netas" valor={totalVentas} delta={deltaVentas} subeEsBueno
          dibujo={<Tendencia meses={meses} valor={(m) => m.ventas} color="bg-teal" rango={rango} />}
          pie={deltaVentas === null ? `${ventas.length} documento(s)` : "vs. tramo anterior"}
          ayuda={<><span className="mb-1 block font-bold">Facturado en el periodo</span><span className="block opacity-75">Facturas emitidas según el SII, sin IVA y menos notas de crédito.</span></>}
          alTocar={() => abrirPeriodo("Ventas del periodo", ventas)}
        />
        <Cifra
          etiqueta="Gastado" valor={gastado} delta={deltaGasto}
          dibujo={<Tendencia meses={meses} valor={(m) => m.gasto} color="bg-naranjo" rango={rango} />}
          pie={montoSin > 0 ? `Faltan ${clpCorto(montoSin)} por clasificar` : deltaGasto === null ? "Pagado, con IVA" : "vs. tramo anterior"}
          tonoPie={montoSin > 0 ? "text-aviso" : undefined}
          ayuda={<><span className="mb-1 block font-bold">Plata que ya salió</span><Linea nombre="En las cifras" valor={clp(gastado)} /><Linea nombre="Banco sin clasificar" valor={clp(montoSin)} /></>}
          alTocar={() => abrirGastos("Gastos del periodo", delPeriodo)}
        />
        <Cifra
          etiqueta="Por cobrar" valor={cobrar.total}
          dibujo={<Vencido total={cobrar.total} vencido={cobrar.vencido} />}
          pie={cobrar.vencido > 0 ? `${clpCorto(cobrar.vencido)} vencido` : `${cobrar.facturas.length} factura(s), nada vencido`}
          tonoPie={cobrar.vencido > 0 ? "text-alerta" : undefined}
          ayuda={<><span className="mb-1 block font-bold">Facturas emitidas abiertas, a hoy</span><Linea nombre="Vencido" valor={clp(cobrar.vencido)} /><Linea nombre="Por vencer" valor={clp(cobrar.total - cobrar.vencido)} /></>}
          alTocar={() => abrirPendientes("Por cobrar", "Facturas emitidas abiertas, por vencimiento", cobrar.facturas)}
        />
        <Cifra
          etiqueta="Por pagar" valor={pagar.total}
          dibujo={<Vencido total={pagar.total} vencido={pagar.vencido} />}
          pie={pagar.vencido > 0 ? `${clpCorto(pagar.vencido)} vencido` : `${pagar.facturas.length} factura(s), nada vencido`}
          tonoPie={pagar.vencido > 0 ? "text-alerta" : undefined}
          ayuda={<><span className="mb-1 block font-bold">Facturas recibidas abiertas, a hoy</span><Linea nombre="Vencido" valor={clp(pagar.vencido)} /><Linea nombre="Por vencer" valor={clp(pagar.total - pagar.vencido)} /></>}
          alTocar={() => abrirPendientes("Por pagar", "Facturas recibidas abiertas, por vencimiento", pagar.facturas)}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className={`${TARJETA} flex flex-col p-4 lg:col-span-2 lg:p-5`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-tinta">Mes a mes</h3>
            <div className="flex rounded-lg bg-tinta/[0.06] p-0.5">
              {([["facturas", "Ventas y compras"], ["banco", "Banco"]] as const).map(([id, nombre]) => (
                <button key={id} type="button" aria-pressed={vista === id} onClick={() => setVista(id)} className={`rounded-md px-3 py-1.5 text-xs font-bold transition max-lg:min-h-10 ${vista === id ? "bg-superficie text-tinta shadow-sm" : "text-gris hover:text-tinta"}`}>{nombre}</button>
              ))}
            </div>
          </div>
          <Grafico
            meses={meses}
            vista={vista}
            elegidos={(m) => m >= rango.desde.slice(0, 7) && m <= rango.hasta.slice(0, 7)}
            alElegir={(m) => elegir(eleccion.id === "medida" && rango.desde === `${m}-01` && rango.hasta === finDeMes(`${m}-01`) ? { id: "anio" } : { id: "medida", rango: { desde: `${m}-01`, hasta: finDeMes(`${m}-01`) } })}
          />
          <p className="mt-2 text-[11px] text-gris">
            {vista === "facturas" ? "Netas, sin IVA. Las compras son facturas recibidas; no incluyen sueldos ni impuestos." : `${nombreRango}: entraron ${clpCorto(banco.entra)} y salieron ${clpCorto(banco.sale)}, sin contar traspasos propios.`}
          </p>
        </section>

        <div className="space-y-4">
        <Posicion caja={caja} porCobrar={cobrar.total} porPagar={pagar.total} />
        <section className={`${TARJETA} p-4 lg:p-5`}>
          <h3 className="mb-2 text-sm font-bold text-tinta">Para atender</h3>
          {atender.length === 0 ? (
            <p className="rounded-lg bg-tinta/[0.03] px-3 py-6 text-center text-sm text-gris">No hay nada pendiente.</p>
          ) : (
            <ul className="divide-y divide-borde">
              {atender.map((a) => {
                const cuerpo = (
                  <>
                    <a.Icono size={17} stroke={1.8} className={`mt-0.5 shrink-0 ${a.tono}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] leading-snug text-tinta">{a.texto}</span>
                      {a.monto !== null && <span className="block text-[13px] font-bold tabular-nums text-tinta">{clp(a.monto)}</span>}
                    </span>
                    <IconChevronRight size={15} className="mt-0.5 shrink-0 text-gris transition group-hover:translate-x-0.5" />
                  </>
                );
                const clase = "group flex w-full items-start gap-2.5 rounded-lg px-1.5 py-2.5 text-left transition hover:bg-tinta/[0.04]";
                return <li key={a.id}>{a.href ? <Link href={a.href} className={clase}>{cuerpo}</Link> : <button type="button" onClick={a.accion} className={clase}>{cuerpo}</button>}</li>;
              })}
            </ul>
          )}
        </section>
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-5">
        <div className="min-w-0 lg:col-span-3">
          <Proyeccion
            datos={proyeccion} supuestos={supuestos} base={base.supuestos} minimo={datos.plazos.minimoCaja}
            desdeHasta={`${nombreMes(base.tramo.desde.slice(0, 7))} a ${nombreMes(base.tramo.hasta.slice(0, 7))}`}
            alCambiar={setAjuste}
            esteMes={{ nombre: nombreMes(hoy.slice(0, 7)), pagado: mesPagado, salido: salidoEsteMes, falta: fijosDelMes(fijosDe(supuestos.fijos, datos.fijosCargados, hoy), fijosPagados), alMarcar: setMesPagado }}
          />
        </div>
        <div className="min-w-0 lg:col-span-2">
          <Calendario datos={agenda} hoy={hoy} alAbrir={(titulo, lista) => abrirPendientes(titulo, "Facturas abiertas, por vencimiento", lista)} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Pendientes
          titulo="Por cobrar" quienes="Quién debe más" pendiente={cobrar} desde={datos.conciliaDesde}
          alTodo={() => abrirPendientes("Por cobrar", "Facturas emitidas abiertas, por vencimiento", cobrar.facturas)}
          alTramo={(t) => abrirPendientes("Por cobrar", TRAMOS.find((x) => x.id === t)!.nombre, cobrar.facturas.filter((f) => tramoDe(f.vence, hoy) === t))}
          alQuien={(rut) => abrirPendientes(cobrar.porQuien.find((q) => q.rut === rut)!.nombre, "Facturas por cobrar", cobrar.facturas.filter((f) => f.rut === rut))}
        />
        <Pendientes
          titulo="Por pagar" quienes="A quién se le debe más" pendiente={pagar} desde={datos.conciliaDesde}
          alTodo={() => abrirPendientes("Por pagar", "Facturas recibidas abiertas, por vencimiento", pagar.facturas)}
          alTramo={(t) => abrirPendientes("Por pagar", TRAMOS.find((x) => x.id === t)!.nombre, pagar.facturas.filter((f) => tramoDe(f.vence, hoy) === t))}
          alQuien={(rut) => abrirPendientes(pagar.porQuien.find((q) => q.rut === rut)!.nombre, "Facturas por pagar", pagar.facturas.filter((f) => f.rut === rut))}
        />
      </div>

      <section className={`${TARJETA} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-2 px-4 pt-4 lg:px-5">
          <h3 className="text-sm font-bold text-tinta">En qué y dónde se gastó</h3>
          {hayFiltro && (
            <button type="button" onClick={() => setFiltro({})} className="inline-flex items-center gap-1.5 rounded-full bg-naranjo/[0.1] px-3 py-1 text-xs font-semibold text-tinta max-lg:min-h-11">
              {tituloFiltro(filtro)} <IconX size={13} />
            </button>
          )}
          <button type="button" disabled={filtrados.length === 0} onClick={() => abrirGastos(tituloFiltro(filtro), filtrados)} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-borde px-3 py-1.5 text-xs font-bold text-tinta transition hover:border-naranjo/50 disabled:opacity-40 max-lg:min-h-11">
            Ver {filtrados.length} gasto(s) · {clpCorto(sumaDe(filtrados))} <IconChevronRight size={14} />
          </button>
        </div>
        <div className="grid gap-x-6 gap-y-4 px-2 pb-4 pt-3 lg:grid-cols-2 lg:px-3">
          <div>
            <p className="mb-1 px-2 text-xs font-semibold text-gris">En qué</p>
            <Barras
              filas={enQue} elegido={filtro.categoriaId} hijoElegido={filtro.subcategoriaId === undefined ? undefined : filtro.subcategoriaId ?? ""}
              alElegir={(id) => setFiltro(filtro.categoriaId === id ? { proyectoId: filtro.proyectoId } : { proyectoId: filtro.proyectoId, categoriaId: id })}
              alElegirHijo={(id) => setFiltro({ ...filtro, subcategoriaId: filtro.subcategoriaId === (id || null) ? undefined : id || null })}
              vacio="No hay gastos clasificados en este periodo."
            />
          </div>
          <div>
            <p className="mb-1 px-2 text-xs font-semibold text-gris">Dónde</p>
            <Barras filas={donde} elegido={filtro.proyectoId} alElegir={(id) => setFiltro({ ...filtro, proyectoId: filtro.proyectoId === id ? undefined : id })} vacio="No hay proyectos." />
          </div>
        </div>
        <button type="button" aria-expanded={tabla} onClick={() => setTabla(!tabla)} className="flex w-full items-center justify-center gap-1.5 border-t border-borde py-2.5 text-xs font-semibold text-naranjo hover:bg-naranjo/[0.04] max-lg:min-h-11">
          <IconChevronRight size={14} className={`transition ${tabla ? "rotate-90" : ""}`} /> Categoría por proyecto
        </button>
        {tabla && <TablaCruzada items={delPeriodo} categorias={[...datos.categorias.map((c) => c.id), SIN_TIPO]} nombreProyecto={nombreProyecto} nombreCategoria={nombreCategoria} nombreSub={nombreSub} alAbrir={(f) => abrirGastos(tituloFiltro(f), filtrarGastos(delPeriodo, f))} />}
      </section>

      <Concentracion
        datos={reparto}
        meses={ventasPorEstado(facturas, meses.map((m) => m.mes), estadoDe)}
        periodo={nombreRango}
        alCliente={(rut) => abrirPeriodo(reparto.clientes.find((c) => c.rut === rut)!.nombre, ventas.filter((f) => f.rut === rut))}
        alEstado={(e) => abrirPeriodo(e === "activo" ? "Ventas con contrato activo" : e === "terminado" ? "Ventas de contratos terminados" : "Ventas sin contrato en el Core", ventas.filter((f) => estadoDe(f.rut) === e))}
      />

      <section className={`${TARJETA} p-4 lg:p-5`}>
        <h3 className="text-sm font-bold text-tinta">A quién se le compra</h3>
        <p className="mb-2 text-xs text-gris">{nombreRango} · neto</p>
        <Barras filas={proveedores.map((c) => ({ id: c.rut, nombre: c.nombre, monto: c.monto, n: c.n }))} alElegir={(rut) => abrirPeriodo(proveedores.find((c) => c.rut === rut)!.nombre, compras.filter((f) => f.rut === rut))} vacio="Sin compras en este periodo." />
      </section>

      <details className={`${TARJETA} group px-4 py-3 text-xs text-gris lg:px-5`}>
        <summary className="flex cursor-pointer list-none items-center gap-1.5 font-semibold text-tinta max-lg:min-h-9">
          <IconChevronRight size={14} className="transition group-open:rotate-90" /> Cómo se calcula
        </summary>
        <ul className="mt-2 max-w-[75ch] list-disc space-y-1 pl-5">
          <li>Ventas y compras: facturas del SII (emitidas y recibidas), sin IVA y menos notas de crédito.</li>
          <li>Por cobrar y por pagar: facturas abiertas según lo conciliado en Tesorería. Si una ya se pagó y no está conciliada, sigue apareciendo.</li>
          <li>Gastado: salidas del banco clasificadas, boletas de informes de rendición aprobados, costo del factoring y retención de honorarios. No cuenta traspasos, financiamiento ni fondos por rendir.</li>
          <li>El cambio contra el tramo anterior del gasto solo aparece cuando casi todo el banco de ambos tramos está clasificado.</li>
          <li>Los sueldos todavía no se reparten por contrato: quedan en el proyecto general.</li>
          <li>Vencimientos: casi ninguna factura trae la fecha; se calcula con el plazo de cada cliente o proveedor, o el plazo general.</li>
          <li>Contrato activo o terminado: según el estado de los proyectos de cada cliente en Proyectos.</li>
        </ul>
      </details>

      {cajon && <Cajon key={cajon.titulo + cajon.sub} contenido={cajon} alCerrar={() => setCajon(null)} />}
    </div>
  );
}

/** Una de las cinco cifras. */
function Cifra({ etiqueta, valor, pie, tonoPie = "text-gris", ayuda, alTocar, delta, dibujo, subeEsBueno = false, ancha = false }: {
  etiqueta: string;
  valor: number;
  pie: string;
  tonoPie?: string;
  ayuda: React.ReactNode;
  alTocar: () => void;
  delta?: number | null;
  dibujo?: React.ReactNode;
  subeEsBueno?: boolean;
  ancha?: boolean;
}) {
  const sube = (delta ?? 0) >= 0;
  return (
    <Globo contenido={ayuda} className={`flex border-borde max-lg:border-t lg:border-l lg:first:border-l-0 ${ancha ? "max-lg:col-span-2 max-lg:border-t-0" : "max-lg:odd:border-l"}`}>
      <button type="button" onClick={alTocar} className="flex w-full min-w-0 flex-col items-start justify-start px-4 py-3 text-left transition hover:bg-tinta/[0.03] active:bg-tinta/[0.06] max-sm:px-3">
        <span className="text-xs font-semibold text-gris">{etiqueta}</span>
        <span className={`animar-cifra mt-0.5 block max-w-full truncate font-condensed font-bold tabular-nums leading-tight text-tinta ${ancha ? "text-[1.7rem] max-lg:text-3xl" : "text-[1.7rem] max-sm:text-[1.35rem]"}`}>{clp(valor)}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11.5px]">
          {delta !== null && delta !== undefined && (
            <span className={`inline-flex items-center font-bold ${sube === subeEsBueno ? "text-ok" : "text-aviso"}`}>
              {sube ? <IconArrowUpRight size={13} /> : <IconArrowDownRight size={13} />}{Math.abs(delta)}%
            </span>
          )}
          <span className={tonoPie}>{pie}</span>
        </span>
        {dibujo && <span aria-hidden className="mt-auto block w-full pt-2">{dibujo}</span>}
      </button>
    </Globo>
  );
}

/** Los meses del gráfico en miniatura; los del periodo elegido van a color pleno. */
function Tendencia({ meses, valor, color, rango }: { meses: MesPanel[]; valor: (m: MesPanel) => number; color: string; rango: Rango }) {
  const mayor = Math.max(1, ...meses.map(valor));
  return (
    <span className="flex h-6 items-end gap-[2px]">
      {meses.map((m) => {
        const dentroDelRango = m.mes >= rango.desde.slice(0, 7) && m.mes <= rango.hasta.slice(0, 7);
        return <span key={m.mes} className={`min-w-0 max-w-3 flex-1 rounded-t-[2px] ${color} ${dentroDelRango ? "" : "opacity-25"}`} style={{ height: `${Math.max(6, (valor(m) / mayor) * 100)}%` }} />;
      })}
    </span>
  );
}

/** Cuánto de lo pendiente ya venció. */
function Vencido({ total, vencido }: { total: number; vencido: number }) {
  if (total <= 0) return null;
  return (
    <span className="flex h-1.5 gap-[2px] overflow-hidden rounded-[4px]">
      {vencido > 0 && <span className="bg-alerta" style={{ width: `${(vencido / total) * 100}%` }} />}
      <span className="flex-1 bg-tinta/20" />
    </span>
  );
}
