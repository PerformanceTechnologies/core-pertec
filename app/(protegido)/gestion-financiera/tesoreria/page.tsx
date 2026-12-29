import Link from "next/link";
import { porPartes } from "@/lib/fin/partes";
import { IconBuildingBank, IconCreditCard, IconPlus } from "@tabler/icons-react";
import { RUTA_FIN, cargarVista, RUTA_VENTAS, RUTA_COMPRAS, gastosRendidos, ultimoLoteAceptado } from "@/lib/fin/datos";
import { CONCEPTOS_MANUALES, clp, clpCorto, fechaCl, finDeMes, inicioDeMes, mesLargo, type EstadoFactoring, type MesFlujo } from "@/lib/fin/reglas";
import { TABLA_ESCRITORIO, TARJETA } from "@/lib/estilos";
import { actualizarSaldoAction, guardarPartidaAction } from "../acciones-config";
import { actualizarCesionAction, crearMovimientoAction, crearOperacionFactoringAction, deshacerConciliacionAction, deshacerConciliacionCargosAction, deshacerLoteAction } from "../acciones-tesoreria";
import { Banda, Chip, Monto, Pestanas, Seccion, TD, TH, Vacio, tonoFactoring } from "@/components/fin/piezas";
import { BotonAccion, Campo, CampoEnLinea, ConVentana, FormAccion } from "@/components/fin/ui";
import { BOTON, BOTON_SEC, CAMPO, ITEM_MENU } from "@/components/fin/estilos";
import MenuOpciones from "@/components/MenuOpciones";
import MasAcciones from "@/components/fin/MasAcciones";
import { BOTON_MOVIL, ChipsMovil, CifraMovil, DatosMovil, ListaMovil, PlegableMovil, TarjetaMovil } from "@/components/movil/piezas";
import BandejaBanco, { ImportarCartola } from "@/components/fin/BandejaBanco";
import ResumenCategorias from "@/components/fin/ResumenCategorias";
import TablaConciliaciones from "@/components/fin/TablaConciliaciones";
import { calcesDelBanco } from "@/lib/fin/calces-del-banco";
import { ultimaConciliacionEnLote } from "@/lib/fin/conciliar-abonos";
import { ultimaConciliacionDeCargosEnLote } from "@/lib/fin/conciliar-cargos";
import { resumenNominasDeMovimientos } from "@/lib/fin/conciliar-nomina";
import { LISTA, resumenPorCategoria } from "@/lib/fin/clasificacion";
import { sugeridosParaRevisar } from "@/lib/fin/sugeridos-revision";

export const dynamic = "force-dynamic";

/** El botón «Deshacer» de las tandas en bloque: chico, para que la tarjeta ocupe poco. */
const BOTON_MINI = "inline-flex shrink-0 items-center rounded-lg border border-borde bg-superficie px-2.5 py-1 text-[11.5px] font-semibold text-tinta transition hover:border-naranjo/50 disabled:opacity-50";

/** Celular: el estado de una cesión en una palabra con color. */
const PALABRA_FACTORING: Record<EstadoFactoring, [string, string]> = {
  Vigente: ["Vigente", "text-info"],
  "En mora: cobrar al cliente": ["En mora", "text-alerta"],
  "Cliente pagó: confirmar con el factor": ["Confirmar", "text-aviso"],
  "Esperando excedente": ["Excedente", "text-aviso"],
  Liquidada: ["Liquidada", "text-ok"],
};

/** Cuántos movimientos muestra la bandeja del banco por página. */
const MOVIMIENTOS_POR_PAGINA = 300;

export default async function TesoreriaPage({ searchParams }: { searchParams: Promise<{ ver?: string; mes?: string; pag?: string }> }) {
  const sp = await searchParams;
  const v = await cargarVista();
  const ver = sp.ver ?? "banco";
  // Los avisos de «Deshacer» (tandas en bloque de los últimos 7 días) viven en «Conciliados»: solo ahí se leen y se muestran.
  const verAvisosDeshacer = ver === "conciliados";
  const ultimoLote = verAvisosDeshacer ? await ultimoLoteAceptado(v.empresa.id) : null;
  const porAclarar = v.movimientos.filter((m) => m.estado === "Por aclarar");
  const pestanaBanco = ["banco", "sugeridos", "conciliados", "escalar"].includes(ver);
  const movs =
    ver === "sugeridos" ? v.movimientos.filter((m) => m.sugerencia && !m.categoriaId)
    : ver === "conciliados" ? v.movimientos.filter((m) => m.estado !== "Por aclarar")
    : ver === "escalar" ? v.movimientos.filter((m) => m.escalar)
    : porAclarar;
  // La bandeja muestra de a MOVIMIENTOS_POR_PAGINA, del más reciente al más antiguo: «Más antiguos» sigue con los demás.
  const paginas = Math.max(1, Math.ceil(movs.length / MOVIMIENTOS_POR_PAGINA));
  const pag = Math.min(Math.max(1, Number.parseInt(sp.pag ?? "1", 10) || 1), paginas);
  const visibles = movs.slice((pag - 1) * MOVIMIENTOS_POR_PAGINA, pag * MOVIMIENTOS_POR_PAGINA);
  const hrefPagina = (n: number) => `${RUTA_FIN}/tesoreria?${ver === "banco" ? "" : `ver=${ver}&`}pag=${n}`;
  const nConciliaciones = v.cobros.filter((c) => c.estado !== "anulado" && c.movimientoId).length + v.pagos.filter((p) => p.estado === "pagado" && p.movimientoId).length;
  // «Mostrando 1–300 de 626» y los enlaces para seguir hacia los más antiguos (o volver). Arriba va dentro de la barra de filtros
  // (una sola línea, con el rango de fechas al pasar el mouse); abajo, al final de la bandeja, va completo.
  const hayPaginas = movs.length > MOVIMIENTOS_POR_PAGINA && visibles.length > 0;
  const primero = (pag - 1) * MOVIMIENTOS_POR_PAGINA + 1;
  const ultimo = (pag - 1) * MOVIMIENTOS_POR_PAGINA + visibles.length;
  const enlacesPagina = (
    <>
      {pag > 1 && <Link href={hrefPagina(pag - 1)} scroll={false} className="rounded-full border border-borde bg-superficie px-3 py-1 text-xs font-semibold text-tinta hover:border-naranjo/50">← Más recientes</Link>}
      {pag < paginas && <Link href={hrefPagina(pag + 1)} scroll={false} className="rounded-full border border-borde bg-superficie px-3 py-1 text-xs font-semibold text-tinta hover:border-naranjo/50">Más antiguos →</Link>}
    </>
  );
  const pagerBarra = hayPaginas ? (
    <>
      <span className="text-xs text-gris" title={`Del ${fechaCl(visibles[0].fecha)} al ${fechaCl(visibles[visibles.length - 1].fecha)}`}>
        Mostrando <b className="text-tinta">{primero}–{ultimo}</b> de <b className="text-tinta">{movs.length}</b>
      </span>
      {enlacesPagina}
    </>
  ) : null;
  const pager = hayPaginas ? (
    <div className="flex flex-wrap items-center gap-2 text-xs text-gris">
      <span>
        Mostrando <b className="text-tinta">{primero}–{ultimo}</b> de <b className="text-tinta">{movs.length}</b> movimientos
        (del {fechaCl(visibles[0].fecha)} al {fechaCl(visibles[visibles.length - 1].fecha)})
      </span>
      <span className="flex-1" />
      {enlacesPagina}
    </div>
  ) : null;
  // Pagos que todavía no se ligan a un movimiento del banco: la bandeja avisa «Calza con pago …» cuando el monto es igual.
  const pagosSinBanco = v.pagos
    .filter((p) => (p.estado === "programado" || p.estado === "pagado") && !p.movimientoId)
    // Un programado cuya factura ya se pagó por otro lado no se ofrece (se pagaría dos veces).
    .filter((p) => p.estado !== "programado" || p.aplicaciones.length === 0 || p.aplicaciones.some((a) => (v.documentos.find((d) => d.id === a.documentoId)?.saldo ?? 0) > 0))
    .map((p) => ({ id: p.id, numero: p.numero, monto: p.monto }));
  const cuentasActivas = v.cuentas.filter((c) => c.activa);
  // Los abonos y cargos que calzan justo con sus facturas (mismo RUT y monto) y la última tanda conciliada de cada uno, para poder deshacerla.
  const calces = pestanaBanco ? calcesDelBanco(v) : {};
  // Los movimientos con sugerencia completa de todo el banco (no solo de la página que se ve), para revisarlos antes de aceptarlos.
  const sugeridosRevision = pestanaBanco ? sugeridosParaRevisar(v.movimientos, v.categorias, v.subcategorias, v.proyectos) : [];
  const ultimaConciliacion = verAvisosDeshacer ? await ultimaConciliacionEnLote(v.empresa.id) : null;
  // Los cargos de esta página que son una nómina de pago masivo del banco (con cuántos pagos a proveedores calzan con facturas).
  const nominas = pestanaBanco ? await resumenNominasDeMovimientos(v, visibles.map((m) => m.id)) : {};
  const ultimaConciliacionCargos = verAvisosDeshacer ? await ultimaConciliacionDeCargosEnLote(v.empresa.id) : null;

  // El saldo de cada cuenta va bajo el total de la banda (antes, una franja aparte). Con una sola cuenta de banco el saldo es el mismo
  // total, así que no se repite; con varias, o con una tarjeta, se muestra el de cada una.
  const detalleCuentas =
    cuentasActivas.length > 0 ? (
      <div className="flex flex-col gap-0.5">
        {cuentasActivas.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-gris">
            {c.tipo === "tarjeta" ? <IconCreditCard size={12} /> : <IconBuildingBank size={12} />}
            <span className="font-semibold">{c.nombre} {c.numeroEnmascarado}</span>
            {(cuentasActivas.length > 1 || c.tipo === "tarjeta") && <span className="font-bold tabular-nums text-tinta">{clp(c.saldoBanco)}</span>}
            <span>· según banco al {fechaCl(c.fechaSaldo)}{c.saldoCalculado !== c.saldoBanco && <> · calculado {clp(c.saldoCalculado)}</>}</span>
            <ConVentana boton="Actualizar saldo" titulo={`Saldo de ${c.nombre}`} className="toque font-semibold text-naranjo hover:underline">
              {(
                <FormAccion accion={actualizarSaldoAction.bind(null, c.id)} textoBoton="Guardar">
                  <Campo etiqueta={c.tipo === "tarjeta" ? "Saldo (negativo = deuda)" : "Saldo según el banco"}><input name="saldoBanco" defaultValue={c.saldoBanco} className={CAMPO} /></Campo>
                  <Campo etiqueta="Al día"><input name="fechaSaldo" type="date" defaultValue={v.hoy} className={CAMPO} /></Campo>
                </FormAccion>
              )}
            </ConVentana>
          </div>
        ))}
      </div>
    ) : null;

  // Agregar un movimiento a mano: el mismo formulario en la barra (escritorio) y en «Opciones» (celular).
  const formMovimiento = (
    <FormAccion accion={crearMovimientoAction} textoBoton="Agregar">
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Cuenta"><select name="cuentaId" className={CAMPO}>{cuentasActivas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></Campo>
        <Campo etiqueta="Fecha"><input name="fecha" type="date" defaultValue={v.hoy} className={CAMPO} /></Campo>
        <Campo etiqueta="Glosa del banco" className="sm:col-span-2"><input name="glosa" required className={CAMPO} /></Campo>
        <Campo etiqueta="Monto" ayuda="+ abono / − cargo"><input name="monto" required className={CAMPO} placeholder="-185000" /></Campo>
        <Campo etiqueta="N° documento"><input name="numeroDocumento" className={CAMPO} /></Campo>
      </div>
    </FormAccion>
  );

  const nSugeridos = v.movimientos.filter((m) => m.sugerencia && !m.categoriaId).length;
  const T = `${RUTA_FIN}/tesoreria`;

  return (
    <div className="space-y-2">
      {/* Celular: la caja de hoy en grande, lo pendiente debajo y las vistas como chips. */}
      <div className="space-y-4 pb-1 lg:hidden">
        <CifraMovil
          etiqueta="Caja en bancos"
          valor={clp(v.cajaBancos)}
          detalle={v.ultimaImportacion ? `Según la última cartola` : "Aún no se importa ninguna cartola"}
          secundarias={[
            { etiqueta: "Por aclarar", valor: porAclarar.length, tono: porAclarar.length ? "text-aviso" : "" },
            { etiqueta: "Para escalar", valor: v.dashboard.movimientosEscalar, tono: v.dashboard.movimientosEscalar ? "text-alerta" : "" },
          ]}
        />
        {cuentasActivas.length > 0 && (
          <PlegableMovil titulo="Saldo por cuenta" resumen={`${cuentasActivas.length}`}>
            <ul className="space-y-3">
              {cuentasActivas.map((c) => (
                <li key={c.id} className="flex items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-tinta">{c.nombre}</span>
                    <span className="block text-xs text-gris">al {fechaCl(c.fechaSaldo)}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-bold tabular-nums text-tinta">{clp(c.saldoBanco)}</span>
                    <ConVentana boton="Actualizar" titulo={`Saldo de ${c.nombre}`} className="toque text-xs font-semibold text-naranjo">
                      {(
                        <FormAccion accion={actualizarSaldoAction.bind(null, c.id)} textoBoton="Guardar">
                          <Campo etiqueta={c.tipo === "tarjeta" ? "Saldo (negativo = deuda)" : "Saldo según el banco"}><input name="saldoBanco" defaultValue={c.saldoBanco} className={CAMPO} /></Campo>
                          <Campo etiqueta="Al día"><input name="fechaSaldo" type="date" defaultValue={v.hoy} className={CAMPO} /></Campo>
                        </FormAccion>
                      )}
                    </ConVentana>
                  </span>
                </li>
              ))}
            </ul>
          </PlegableMovil>
        )}
        <ChipsMovil
          opciones={[
            { href: T, texto: "Banco", activo: pestanaBanco, cantidad: porAclarar.length },
            { href: `${T}?ver=conciliaciones`, texto: "Conciliaciones", activo: ver === "conciliaciones" },
            { href: `${T}?ver=categorias`, texto: "Categorías", activo: ver === "categorias" },
            { href: `${T}?ver=factoring`, texto: "Factoring", activo: ver === "factoring" },
            { href: `${T}?ver=flujo`, texto: "Flujo", activo: ver === "flujo" },
          ]}
        />
      </div>

      <div className="space-y-2 max-lg:hidden">
      <Banda
        compacta
        densa
        etiqueta="Tesorería"
        valor={clp(v.cajaBancos)}
        detalle={detalleCuentas}
        bajada="Caja en bancos según la última cartola. Cada día: carga la cartola de ayer y deja cada movimiento explicado."
        pasos={[
          { titulo: "Importar cartola", ayuda: "CSV o Excel del banco; no se duplica" },
          { titulo: "Aceptar sugerencias", ayuda: "Reglas y movimientos anteriores proponen la clasificación", n: v.movimientos.filter((m) => m.sugerencia && !m.categoriaId).length, href: `${RUTA_FIN}/tesoreria?ver=sugeridos`, alerta: true },
          { titulo: "Clasificar y ligar", ayuda: "Categoría y subcategoría, o ligar a un cobro o pago", n: porAclarar.length, href: `${RUTA_FIN}/tesoreria` },
          { titulo: "Aclarar lo desconocido", ayuda: "Asigna a quién preguntar", n: v.dashboard.movimientosEscalar, href: `${RUTA_FIN}/tesoreria?ver=escalar`, alerta: true },
        ]}
        cifras={[
          { etiqueta: "Por aclarar", valor: String(porAclarar.length), detalle: clp(v.dashboard.montoPorAclarar), alerta: porAclarar.length > 0 },
          { etiqueta: "Para escalar", valor: String(v.dashboard.movimientosEscalar), alerta: v.dashboard.movimientosEscalar > 0 },
          { etiqueta: "Deuda tarjeta", valor: clpCorto(v.deudaTarjeta) },
          { etiqueta: "Factoring vigente", valor: clpCorto(v.dashboard.cedidasVigentes) },
        ]}
      />

      <Pestanas
        base={`${RUTA_FIN}/tesoreria`}
        actual={pestanaBanco ? "banco" : ver}
        opciones={[{ clave: "banco", etiqueta: "Banco diario", n: porAclarar.length }, { clave: "conciliaciones", etiqueta: "Conciliaciones", n: nConciliaciones }, { clave: "categorias", etiqueta: "Por categoría" }, { clave: "factoring", etiqueta: "Factoring", n: v.cesiones.filter((c) => c.estado !== "Liquidada").length }, { clave: "flujo", etiqueta: "Flujo de caja" }]}
      />
      </div>

      {pestanaBanco && (
        <>
          {cuentasActivas.length === 0 && <Vacio titulo="Primero, tus cuentas" texto="Crea tus cuentas de banco y tarjeta con el saldo de hoy; después importas aquí sus cartolas." icono={<IconBuildingBank size={24} stroke={1.6} />}><Link href={`${RUTA_FIN}/configuracion?ver=cuentas`} className={BOTON}>Crear cuentas</Link></Vacio>}

          {/* Celular: UNA acción a lo ancho (importar la cartola), «Movimiento a mano» en Opciones y la bandeja como chips. */}
          {cuentasActivas.length > 0 && (
            <div className="space-y-3 lg:hidden">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1"><ImportarCartola movil cuentas={cuentasActivas.map((c) => ({ id: c.id, nombre: c.nombre }))} /></div>
                <MenuOpciones className="shrink-0 [&>button]:min-h-12">
                  <ConVentana boton={<><IconPlus size={15} className="text-gris" /> Movimiento a mano</>} titulo="Agregar movimiento" className={ITEM_MENU}>
                    {formMovimiento}
                  </ConVentana>
                </MenuOpciones>
              </div>
              <ChipsMovil
                opciones={[
                  { href: T, texto: "Por aclarar", activo: ver === "banco", cantidad: porAclarar.length },
                  { href: `${T}?ver=sugeridos`, texto: "Sugeridos", activo: ver === "sugeridos", cantidad: nSugeridos },
                  { href: `${T}?ver=escalar`, texto: "Escalar", activo: ver === "escalar", cantidad: v.dashboard.movimientosEscalar },
                  { href: `${T}?ver=conciliados`, texto: "Listos", activo: ver === "conciliados" },
                ]}
              />
            </div>
          )}
          {/* Una sola barra: los filtros del banco a la izquierda; importar la cartola y agregar un movimiento a la derecha. */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 max-lg:hidden">
            {/* Celular: los filtros en una sola fila que se desliza de lado. */}
            <div className="flex flex-wrap gap-1.5 max-lg:-mx-1 max-lg:w-full max-lg:flex-nowrap max-lg:overflow-x-auto max-lg:px-1 [scrollbar-width:none]">
              {[["banco", `Por aclarar · ${porAclarar.length}`], ["sugeridos", `Sugeridos · ${v.movimientos.filter((m) => m.sugerencia && !m.categoriaId).length}`], ["escalar", `Escalar · ${v.dashboard.movimientosEscalar}`], ["conciliados", "Conciliados"]].map(([k, t]) => (
                <Link key={k} href={k === "banco" ? `${RUTA_FIN}/tesoreria` : `${RUTA_FIN}/tesoreria?ver=${k}`} scroll={false} className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold max-lg:inline-flex max-lg:min-h-11 max-lg:items-center max-lg:px-4 ${ver === k ? "border-tinta bg-tinta text-superficie" : "border-borde bg-superficie text-gris hover:text-tinta"}`}>{t}</Link>
              ))}
            </div>
            <span className="flex-1 max-lg:hidden" />
            {/* El paginador de arriba solo en escritorio: en el celular queda el de abajo. */}
            <span className="contents max-lg:hidden">{pagerBarra}</span>
            <div className="max-lg:min-w-0 max-lg:flex-1"><ImportarCartola cuentas={cuentasActivas.map((c) => ({ id: c.id, nombre: c.nombre }))} /></div>
            <ConVentana boton={<><IconPlus size={15} /> Movimiento a mano</>} titulo="Agregar movimiento" className={`${BOTON_SEC} max-lg:hidden`}>
              {formMovimiento}
            </ConVentana>
            <MenuOpciones className="shrink-0 lg:hidden">
              <ConVentana boton={<><IconPlus size={15} className="text-gris" /> Movimiento a mano</>} titulo="Agregar movimiento" className={ITEM_MENU}>
                {formMovimiento}
              </ConVentana>
            </MenuOpciones>
          </div>
          {/* Lo hecho en bloque que todavía se puede deshacer (7 días): solo en «Conciliados», en una sola tarjeta. */}
          {(ultimoLote || ultimaConciliacion || ultimaConciliacionCargos) && (
            <div className="divide-y divide-borde rounded-xl border border-borde bg-superficie text-[12.5px]">
              <p className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-gris">Hecho en bloque · se puede deshacer durante 7 días</p>
              {ultimoLote && (
                <div className="flex items-center gap-3 px-3 py-1.5">
                  <span className="min-w-0 flex-1 text-tinta">
                    Se aceptaron {ultimoLote.movimientos} sugerencia(s) en bloque el {new Date(ultimoLote.creadoEn).toLocaleString("es-CL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" })}{ultimoLote.usuario ? ` (${ultimoLote.usuario})` : ""}.
                  </span>
                  <BotonAccion
                    accion={deshacerLoteAction.bind(null, ultimoLote.id)}
                    confirmar={`¿Deshacer? Los ${ultimoLote.movimientos} movimiento(s) vuelven a «Por aclarar», salvo los que alguien haya cambiado después a mano.`}
                    className={BOTON_MINI}
                  >
                    Deshacer
                  </BotonAccion>
                </div>
              )}
              {ultimaConciliacion && (
                <div className="flex items-center gap-3 px-3 py-1.5">
                  <span className="min-w-0 flex-1 text-tinta">
                    Se {ultimaConciliacion.abonos === 1 ? "concilió 1 abono" : `conciliaron ${ultimaConciliacion.abonos} abonos`} con {ultimaConciliacion.abonos === 1 ? "su factura" : "sus facturas"} el {new Date(ultimaConciliacion.creadoEn).toLocaleString("es-CL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" })}
                    {ultimaConciliacion.usuario ? ` (${ultimaConciliacion.usuario})` : ""}.{" "}
                    <Link href={`${RUTA_FIN}/tesoreria?ver=conciliaciones`} className="font-semibold text-naranjo hover:underline">Ver todas las conciliaciones</Link>
                  </span>
                  <BotonAccion
                    accion={deshacerConciliacionAction.bind(null, ultimaConciliacion.id)}
                    confirmar={`¿Deshacer? ${ultimaConciliacion.abonos === 1 ? "El cobro se anula" : `Los ${ultimaConciliacion.abonos} cobros se anulan`} y ${ultimaConciliacion.abonos === 1 ? "el abono vuelve" : "los abonos vuelven"} a quedar sin ligar; las facturas que estaban «por conciliar» vuelven a estarlo.`}
                    className={BOTON_MINI}
                  >
                    Deshacer
                  </BotonAccion>
                </div>
              )}
              {ultimaConciliacionCargos && (
                <div className="flex items-center gap-3 px-3 py-1.5">
                  <span className="min-w-0 flex-1 text-tinta">
                    Se {ultimaConciliacionCargos.cargos === 1 ? "concilió 1 cargo" : `conciliaron ${ultimaConciliacionCargos.cargos} cargos`} con{" "}
                    {ultimaConciliacionCargos.pagos > ultimaConciliacionCargos.cargos ? `${ultimaConciliacionCargos.pagos} pagos a proveedores` : ultimaConciliacionCargos.cargos === 1 ? "su factura recibida" : "sus facturas recibidas"} el {new Date(ultimaConciliacionCargos.creadoEn).toLocaleString("es-CL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" })}
                    {ultimaConciliacionCargos.usuario ? ` (${ultimaConciliacionCargos.usuario})` : ""}.{" "}
                    <Link href={`${RUTA_FIN}/tesoreria?ver=conciliaciones`} className="font-semibold text-naranjo hover:underline">Ver todas las conciliaciones</Link>
                  </span>
                  <BotonAccion
                    accion={deshacerConciliacionCargosAction.bind(null, ultimaConciliacionCargos.id)}
                    confirmar={`¿Deshacer? ${ultimaConciliacionCargos.pagos === 1 ? "El pago se anula" : `Los ${ultimaConciliacionCargos.pagos} pagos se anulan`} (o vuelven a quedar programados, si ya lo estaban) y ${ultimaConciliacionCargos.cargos === 1 ? "el cargo vuelve" : "los cargos vuelven"} a quedar sin ligar; las facturas que estaban «por conciliar» vuelven a estarlo.`}
                    className={BOTON_MINI}
                  >
                    Deshacer
                  </BotonAccion>
                </div>
              )}
            </div>
          )}
          {movs.length === 0 ? (
            <Vacio titulo={v.movimientos.length ? "Nada en esta bandeja ✓" : "Aún no hay movimientos"} texto={v.movimientos.length ? undefined : "Importa tu primera cartola (CSV o Excel del banco o de la tarjeta)."} />
          ) : (
            <>
            <BandejaBanco
              movimientos={visibles}
              categorias={v.categorias.filter((c) => c.activa).sort((a, b) => a.orden - b.orden).map((c) => ({ id: c.id, nombre: c.nombre, sentido: c.sentido, requiereProyecto: c.requiereProyecto, afectaResultado: c.afectaResultado }))}
              subcategorias={v.subcategorias.filter((s) => s.activa).map((s) => ({ id: s.id, categoriaId: s.categoriaId, nombre: s.nombre }))}
              proyectos={v.proyectos.filter((p) => p.estado === "activo").map((p) => ({ id: p.id, nombre: p.nombre }))}
              pagos={pagosSinBanco}
              calces={calces}
              nominas={nominas}
              proyectoGeneralId={v.proyectos.find((p) => p.esGeneral)?.id ?? null}
              divisionDisponible={v.divisionDisponible}
              sugeridosRevision={sugeridosRevision}
              mostrarAvisos={ver !== "conciliados"}
              paraIa={v.movimientos.filter((m) => !m.categoriaId && !m.sugerencia && !m.iaRevisado && !/^\s*n[oó]mina/i.test(m.glosa)).length}
            />
            {pager}
            </>
          )}
        </>
      )}

      {ver === "conciliaciones" && <TablaConciliaciones v={v} />}

      {ver === "categorias" && <PorCategoria v={v} mes={sp.mes} />}

      {ver === "factoring" && <Factoring v={v} />}
      {ver === "flujo" && <FlujoCaja v={v} />}
    </div>
  );
}

type V = Awaited<ReturnType<typeof cargarVista>>;

/** El mes elegido (?mes=AAAA-MM) por categoría; por omisión, el mes en curso. */
async function PorCategoria({ v, mes }: { v: V; mes?: string }) {
  const actual = inicioDeMes(v.hoy);
  const desde = mes && /^\d{4}-\d{2}$/.test(mes) && `${mes}-01` <= actual ? `${mes}-01` : actual;
  // Las boletas rendidas suman como gasto; por eso la transferencia del fondo por rendir no suma (si no, se contaría dos veces).
  const rendidos = await gastosRendidos(v.empresa.id, desde, finDeMes(desde));
  const noSuman = new Set(v.subcategorias.filter((s) => s.nombre === LISTA.fondoPorRendir).map((s) => s.id));
  const r = resumenPorCategoria(porPartes(v.movimientos), v.categorias, v.subcategorias, desde, finDeMes(desde), { rendidos, noSuman });
  const siguiente = inicioDeMes(desde, 1);
  return (
    <ResumenCategorias
      r={r}
      base={`${RUTA_FIN}/tesoreria?ver=categorias`}
      mesAnterior={inicioDeMes(desde, -1).slice(0, 7)}
      mesSiguiente={siguiente <= actual ? siguiente.slice(0, 7) : null}
    />
  );
}

function Factoring({ v }: { v: V }) {
  const cedibles = v.documentos.filter((d) => d.direccion === "emitido" && d.estado === "vigente" && [33, 34].includes(d.tipoDte) && !d.cedido && d.saldo > 0);
  const vigentes = v.cesiones.filter((c) => c.estado !== "Liquidada");
  const porFactor = [...new Set(vigentes.map((c) => c.factorNombre))].map((f) => {
    const xs = vigentes.filter((c) => c.factorNombre === f);
    return { f, nominal: xs.reduce((s, c) => s + c.nominal, 0), anticipos: xs.reduce((s, c) => s + c.anticipo, 0), mora: xs.reduce((s, c) => s + c.moraEstimada, 0), excedentes: xs.reduce((s, c) => s + c.montoFlujo, 0) };
  });
  const guardar = (id: string, campo: string) => actualizarCesionAction.bind(null, id, campo);
  const formOperacion = (
    v.factores.length === 0 ? (
              <p className="text-sm text-gris">Primero crea el factor en Configuración.</p>
            ) : (
              <FormAccion accion={crearOperacionFactoringAction} textoBoton="Ceder facturas">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Campo etiqueta="Factor"><select name="factorId" className={CAMPO}>{v.factores.filter((f) => f.activo).map((f) => <option key={f.id} value={f.id}>{f.nombre} · {Math.round(f.pctAnticipoDefault * 100)}%</option>)}</select></Campo>
                  <Campo etiqueta="N° operación (liquidación)"><input name="numero" className={CAMPO} placeholder="Vacío = correlativo" /></Campo>
                  <Campo etiqueta="Recurso"><select name="recurso" className={CAMPO}><option value="con">Con recurso</option><option value="sin">Sin recurso</option></select></Campo>
                  <Campo etiqueta="Fecha cesión"><input name="fechaCesion" type="date" defaultValue={v.hoy} className={CAMPO} /></Campo>
                  <Campo etiqueta="% anticipo" ayuda="Vacío = el del factor"><input name="pctAnticipo" className={CAMPO} placeholder="90" /></Campo>
                  <Campo etiqueta="Costo cobrado (interés + comisión + gastos)"><input name="costoTotal" className={CAMPO} /></Campo>
                  <Campo etiqueta="Fecha anticipo recibido"><input name="fechaAnticipo" type="date" className={CAMPO} /></Campo>
                </div>
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-gris">Facturas a ceder (vigentes, con saldo, no cedidas)</p>
                  <ul className="max-h-64 divide-y divide-borde overflow-auto rounded-xl border border-borde">
                    {cedibles.map((d) => (
                      <li key={d.id}><label className="flex items-center gap-3 px-3 py-2 text-sm"><input type="checkbox" name="documentoIds" value={d.id} /><span className="flex-1">N° {d.folio} · {d.razonSocial}</span><span className="tabular-nums text-gris">{clp(d.saldo)}</span></label></li>
                    ))}
                    {cedibles.length === 0 && <li className="px-3 py-4 text-xs text-gris">No hay facturas que ceder.</li>}
                  </ul>
                </div>
              </FormAccion>
            )
  );
  const vigentesNominal = vigentes.reduce((s, c) => s + c.nominal, 0);
  const excedentes = vigentes.reduce((s, c) => s + c.montoFlujo, 0);
  return (
    <div className="space-y-5">
      {/* Celular: cuánto hay cedido, UNA acción a lo ancho y «Ceder electrónicamente» en Opciones. */}
      <div className="space-y-4 lg:hidden">
        {vigentes.length > 0 && (
          <CifraMovil
            etiqueta="Cedido vigente"
            valor={clp(vigentesNominal)}
            secundarias={[
              { etiqueta: "Excedentes", valor: clpCorto(excedentes), tono: "text-ok" },
              { etiqueta: "Mora estimada", valor: clpCorto(porFactor.reduce((s, x) => s + x.mora, 0)), tono: porFactor.some((x) => x.mora) ? "text-alerta" : "" },
            ]}
          />
        )}
        <div className="flex items-center gap-2">
          <ConVentana boton={<><IconPlus size={18} /> Nueva operación</>} titulo="Nueva operación de factoring" ancho="max-w-3xl" className={`${BOTON_MOVIL} min-w-0 flex-1`}>
            {formOperacion}
          </ConVentana>
          <MenuOpciones className="shrink-0 [&>button]:min-h-12">
            <Link href="/finanzas/facturacion?ver=cesiones" className={ITEM_MENU}>Ceder electrónicamente</Link>
          </MenuOpciones>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 max-lg:hidden">
        <p className="flex-1 text-sm text-gris max-lg:hidden">Una fila por factura cedida. La fecha real de pago del cliente es la clave para confirmar con el factor y no pagar mora que no corresponde.</p>
        <Link href="/finanzas/facturacion?ver=cesiones" className={`${BOTON_SEC} max-lg:hidden`}>Ceder electrónicamente</Link>
        <MenuOpciones className="shrink-0 lg:hidden">
          <Link href="/finanzas/facturacion?ver=cesiones" className={ITEM_MENU}>Ceder electrónicamente</Link>
        </MenuOpciones>
        <ConVentana boton={<><IconPlus size={15} /> Nueva operación</>} titulo="Nueva operación de factoring" ancho="max-w-3xl" className={BOTON}>
          {formOperacion}
        </ConVentana>
      </div>

      {porFactor.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 max-lg:hidden">
          {porFactor.map((x) => (
            <div key={x.f} className={`${TARJETA} p-4`}>
              <p className="font-bold text-tinta">{x.f}</p>
              <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <div><dt className="text-gris">Nominal vigente</dt><dd className="font-semibold tabular-nums">{clp(x.nominal)}</dd></div>
                <div><dt className="text-gris">Anticipos vigentes</dt><dd className="font-semibold tabular-nums">{clp(x.anticipos)}</dd></div>
                <div><dt className="text-gris">Mora estimada</dt><dd className={`font-semibold tabular-nums ${x.mora ? "text-alerta" : ""}`}>{clp(x.mora)}</dd></div>
                <div><dt className="text-gris">Excedentes por recibir</dt><dd className="font-semibold tabular-nums text-ok">{clp(x.excedentes)}</dd></div>
              </dl>
            </div>
          ))}
        </div>
      )}

      {v.cesiones.length === 0 ? (
        <Vacio titulo="Sin facturas cedidas" texto="Cuando cedas facturas a un factor, crea aquí la operación eligiendo cuáles fueron. Antes, crea el factor en Configuración." icono={<IconCreditCard size={24} stroke={1.6} />} />
      ) : (
        <>
        {/* Celular: una tarjeta por cesión. A la vista, la fecha real de pago del cliente (la clave); lo demás en «⋯». */}
        <ListaMovil>
          {v.cesiones.map((c) => (
            <TarjetaMovil
              key={c.id}
              titulo={c.clienteNombre ?? "—"}
              derecha={<Monto valor={c.nominal} />}
              estado={<span className={PALABRA_FACTORING[c.estado][1]}>{PALABRA_FACTORING[c.estado][0]}</span>}
              meta={`N° ${c.folio} · vence ${fechaCl(c.vence)}`}
              apagada={c.estado === "Liquidada"}
              pie={
                <>
                  <label className="flex min-w-0 flex-1 items-center gap-2 text-xs font-semibold text-gris">Cliente pagó<CampoEnLinea tipo="date" valor={c.fechaPagoReal} guardar={guardar(c.id, "fecha_pago_cliente")} ancho="w-36" /></label>
                  <MasAcciones>
                    <p className="px-1 text-xs text-gris">{c.estado}</p>
                    <p className="px-1 text-xs text-gris">Op. {c.operacionNumero} · {c.factorNombre} · anticipo {clp(c.anticipo)} · excedente {clp(c.excedenteEsperado)}</p>
                    <label className="flex items-center justify-between gap-2 px-1 text-xs text-gris">Factor confirma<CampoEnLinea tipo="date" valor={c.factorConfirmaFecha} guardar={guardar(c.id, "factor_confirma_fecha")} ancho="w-32" /></label>
                    <label className="flex items-center justify-between gap-2 px-1 text-xs text-gris">Mora cobrada<CampoEnLinea valor={c.moraCobrada === null ? null : String(c.moraCobrada)} guardar={guardar(c.id, "mora_cobrada")} placeholder="cobrada" ancho="w-32" /></label>
                    <label className="flex items-center justify-between gap-2 px-1 text-xs text-gris">Excedente recibido<CampoEnLinea tipo="date" valor={c.excedenteRecibidoFecha} guardar={guardar(c.id, "excedente_fecha")} ancho="w-32" /></label>
                  </MasAcciones>
                </>
              }
            />
          ))}
        </ListaMovil>
        <div className={`${TABLA_ESCRITORIO} overflow-x-auto rounded-xl border border-borde bg-superficie`}>
          <table className="w-full min-w-[86rem] text-sm">
            <thead><tr className="border-b border-borde"><th className={TH}>Operación</th><th className={TH}>Factura</th><th className={`${TH} text-right`}>Nominal</th><th className={`${TH} text-right`}>Anticipo / neto</th><th className={TH}>Vence / estimada</th><th className={TH}>Pago real cliente</th><th className={TH}>Factor confirma</th><th className={TH}>Mora</th><th className={`${TH} text-right`}>Excedente</th><th className={TH}>Excedente recibido</th><th className={TH}>Estado</th></tr></thead>
            <tbody className="divide-y divide-borde">
              {v.cesiones.map((c) => (
                <tr key={c.id}>
                  <td className={`${TD} text-xs`}><span className="font-semibold text-tinta">{c.operacionNumero}</span><span className="block text-gris">{c.factorNombre} · {c.recurso === "con" ? "con" : "sin"} recurso · {fechaCl(c.fechaCesion)}</span></td>
                  <td className={`${TD} text-xs`}>N° {c.folio}<span className="block max-w-[12rem] truncate text-gris">{c.clienteNombre}</span></td>
                  <td className={`${TD} text-right`}><Monto valor={c.nominal} /></td>
                  <td className={`${TD} text-right text-xs`}><Monto valor={c.anticipo} /><span className="block text-gris">neto {clp(c.netoRecibido)}</span></td>
                  <td className={`${TD} text-xs text-gris`}>{fechaCl(c.vence)}<span className="block">est. {fechaCl(c.fechaEstimadaPago)}</span></td>
                  <td className={TD}><CampoEnLinea tipo="date" valor={c.fechaPagoReal} guardar={guardar(c.id, "fecha_pago_cliente")} ancho="w-32" /></td>
                  <td className={TD}><CampoEnLinea tipo="date" valor={c.factorConfirmaFecha} guardar={guardar(c.id, "factor_confirma_fecha")} ancho="w-32" /></td>
                  <td className={`${TD} text-xs`}>{c.diasMora ? <span className="text-alerta">{c.diasMora} d · {clp(c.moraEstimada)}</span> : "—"}<div className="mt-1"><CampoEnLinea valor={c.moraCobrada === null ? null : String(c.moraCobrada)} guardar={guardar(c.id, "mora_cobrada")} placeholder="cobrada" ancho="w-24" /></div></td>
                  <td className={`${TD} text-right`}><Monto valor={c.excedenteEsperado} /></td>
                  <td className={TD}><CampoEnLinea tipo="date" valor={c.excedenteRecibidoFecha} guardar={guardar(c.id, "excedente_fecha")} ancho="w-32" /></td>
                  <td className={TD}><Chip texto={c.estado} tono={tonoFactoring(c.estado)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
    </div>
  );
}

function FlujoCaja({ v }: { v: V }) {
  const f = v.flujo;
  // Facturas que la caja espera más tarde que su vencimiento, porque el cliente suele pagar después del plazo.
  const porHistorial = v.hitos.filter((h) => h.flujoPorHistorial);
  const montoPorHistorial = porHistorial.reduce((s, h) => s + h.montoFlujo, 0);
  const enMes = (fecha: string | null, i: number) => Boolean(fecha && (i === 0 ? fecha <= finDeMes(f.meses[0].mes) : fecha >= f.meses[i].mes && fecha <= finDeMes(f.meses[i].mes)));
  const detalle = {
    cobrosFacturadas: (i: number) => v.hitos.filter((h) => h.tipoFlujo === "Facturada" && h.montoFlujo && enMes(h.fechaFlujo, i)).map((h) => ({ t: `${h.codigo} · ${h.clienteNombre ?? ""} · N° ${h.factura?.folio}${h.flujoPorHistorial ? " · según cómo paga el cliente" : ""}`, m: h.montoFlujo, f: h.fechaFlujo, href: `${RUTA_VENTAS}/hito/${h.id}` })),
    cobrosPorFacturar: (i: number) => v.hitos.filter((h) => h.tipoFlujo === "Por facturar" && h.montoFlujo && enMes(h.fechaFlujo, i)).map((h) => ({ t: `${h.codigo} · ${h.clienteNombre ?? ""} · ${h.etapa}`, m: h.montoFlujo, f: h.fechaFlujo, href: `${RUTA_VENTAS}/hito/${h.id}` })),
    excedentesFactoring: (i: number) => v.cesiones.filter((c) => c.montoFlujo && enMes(c.fechaFlujo, i)).map((c) => ({ t: `Op. ${c.operacionNumero} · N° ${c.folio}`, m: c.montoFlujo, f: c.fechaFlujo, href: `${RUTA_FIN}/tesoreria?ver=factoring` })),
    pagosProveedores: (i: number) => v.compras.filter((c) => c.montoFlujo && enMes(c.fechaFlujo, i)).map((c) => ({ t: `${c.codigo} · ${c.proveedorNombre ?? ""} · ${c.paso}`, m: c.montoFlujo, f: c.fechaFlujo, href: `${RUTA_COMPRAS}?q=${c.codigo}` })),
  } as const;
  const fila = (etiqueta: string, clave: keyof MesFlujo, signo: "+" | "−" | "", calc?: keyof typeof detalle, manual?: string, fuerte = false) => (
    <tr className={fuerte ? "bg-tinta/[0.03] font-bold" : ""}>
      <td className="px-4 py-2 text-sm text-tinta">{signo && <span className="mr-1 text-gris">{signo}</span>}{etiqueta}{manual && <span className="ml-1.5 rounded bg-amber-400/20 px-1 text-[10px] font-semibold text-aviso">manual</span>}</td>
      {f.meses.map((m, i) => (
        <td key={m.mes} className={`px-3 py-2 text-right text-sm tabular-nums ${manual ? "bg-amber-300/[0.08]" : ""}`}>
          {calc && Number(m[clave]) ? (
            <details className="group relative inline-block text-left">
              <summary className="cursor-pointer list-none text-right hover:text-naranjo [&::-webkit-details-marker]:hidden">{clp(Number(m[clave]))}</summary>
              <ul className="absolute right-0 z-30 mt-1 w-80 rounded-xl border border-borde bg-superficie p-2 text-xs font-normal shadow-xl">
                {detalle[calc](i).map((x, k) => <li key={k}><a href={x.href} className="flex gap-2 rounded px-2 py-1 hover:bg-tinta/[0.04]"><span className="flex-1 truncate">{x.t}</span><span className="text-gris">{fechaCl(x.f)}</span><span className="tabular-nums">{clpCorto(x.m)}</span></a></li>)}
              </ul>
            </details>
          ) : manual ? (
            <CampoManual mes={m.mes} concepto={manual} valor={Number(m[clave])} />
          ) : (
            <span className={Number(m[clave]) < 0 ? "text-alerta" : ""}>{typeof m[clave] === "number" ? clp(Number(m[clave])) : String(m[clave])}</span>
          )}
        </td>
      ))}
    </tr>
  );
  const peor = f.meses.reduce((x, y) => (y.holgura < x.holgura ? y : x), f.meses[0]);
  const formPartida = (
    <FormAccion accion={guardarPartidaAction} textoBoton="Guardar">
      <div className="grid gap-3 sm:grid-cols-3">
        <Campo etiqueta="Concepto"><select name="concepto" className={CAMPO}>{CONCEPTOS_MANUALES.map((c) => <option key={c.clave} value={c.clave}>{c.etiqueta}</option>)}</select></Campo>
        <Campo etiqueta="Mes"><select name="mes" className={CAMPO}>{f.meses.map((m) => <option key={m.mes} value={m.mes}>{mesLargo(m.mes)}</option>)}</select></Campo>
        <Campo etiqueta="Monto"><input name="monto" className={CAMPO} /></Campo>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="repetir" /> Repetir los 11 meses siguientes (cuota fija)</label>
    </FormAccion>
  );
  return (
    <div className="space-y-4">
      <p className="text-sm text-gris max-lg:hidden">Parte con la caja real de hoy, suma lo que se espera cobrar y resta lo que se espera pagar. Mes 1 incluye lo atrasado. Toca una cifra calculada para ver de dónde sale; las filas ámbar se escriben.</p>
      {/* Celular: la holgura del peor mes en grande; cada mes en una tarjeta de dos líneas; el detalle al tocarlo. */}
      <div className="space-y-5 lg:hidden">
        <CifraMovil
          etiqueta={peor.holgura < 0 ? `Falta caja en ${mesLargo(peor.mes).split(" ")[0]}` : "Holgura mínima"}
          valor={clp(peor.holgura)}
          tono={peor.holgura < 0 ? "text-alerta" : "text-ok"}
          detalle={`Caja final de ${mesLargo(peor.mes).split(" ")[0]} menos el mínimo de caja`}
        />
        <ul className="space-y-2.5">
          {f.meses.map((m, i) => (
            <li key={m.mes}>
              <details className="group rounded-xl border border-borde bg-superficie">
                <summary className="flex cursor-pointer list-none items-start gap-3 p-3.5 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold capitalize text-tinta">{mesLargo(m.mes)}{i === 0 ? " (desde hoy)" : ""}</span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-xs text-gris">
                      <span className={`font-semibold ${m.alerta === "OK" ? "text-ok" : "text-alerta"}`}>{m.alerta === "OK" ? "Alcanza" : "Falta caja"}</span>
                      <span aria-hidden>·</span>
                      <span className="tabular-nums">holgura {clpCorto(m.holgura)}</span>
                    </span>
                  </span>
                  <span className={`shrink-0 font-bold tabular-nums ${m.cajaFinal < 0 ? "text-alerta" : "text-tinta"}`}>{clp(m.cajaFinal)}</span>
                </summary>
                <div className="border-t border-borde p-3">
                  <DatosMovil
                    filas={[
                      ["Caja al inicio", <span key="i" className="tabular-nums">{clp(m.cajaInicio)}</span>],
                      ["+ Entradas", <span key="e" className="tabular-nums text-ok">{clp(m.totalEntradas)}</span>],
                      ["− Salidas", <span key="s" className="tabular-nums text-alerta">{clp(m.totalSalidas)}</span>],
                      ["Caja al final", <span key="f" className="tabular-nums">{clp(m.cajaFinal)}</span>],
                    ]}
                  />
                </div>
              </details>
            </li>
          ))}
        </ul>
        <PlegableMovil titulo="Fuera del flujo" resumen={clpCorto(f.porFacturarSinFecha + f.comprasSinVisar)}>
          <ul className="space-y-3 text-sm">
            <li><Link href={`${RUTA_VENTAS}?sinFecha=1`} className="flex min-h-11 items-center gap-3"><span className="flex-1 text-tinta">Por facturar sin fecha</span><span className="font-semibold tabular-nums">{clp(f.porFacturarSinFecha)}</span></Link></li>
            <li><Link href={`${RUTA_COMPRAS}?ver=visar`} className="flex min-h-11 items-center gap-3"><span className="flex-1 text-tinta">Compras sin visar</span><span className="font-semibold tabular-nums">{clp(f.comprasSinVisar)}</span></Link></li>
            {porHistorial.length > 0 && <li className="text-xs text-gris">{porHistorial.length} {porHistorial.length === 1 ? "factura" : "facturas"} ({clp(montoPorHistorial)}) se esperan para cuando el cliente suele pagar, no para su vencimiento.</li>}
          </ul>
        </PlegableMovil>
        <PlegableMovil titulo="Cargar una partida manual">{formPartida}</PlegableMovil>
      </div>
      <div className={`${TABLA_ESCRITORIO} overflow-x-auto rounded-xl border border-borde bg-superficie`}>
        <table className="w-full min-w-[46rem]">
          <thead><tr className="border-b border-borde"><th className={TH}>Concepto</th>{f.meses.map((m, i) => <th key={m.mes} className={`${TH} text-right first-letter:uppercase`}>{mesLargo(m.mes)}{i === 0 ? " (desde hoy)" : ""}</th>)}</tr></thead>
          <tbody className="divide-y divide-borde">
            {fila("Caja al inicio", "cajaInicio", "", undefined, undefined, true)}
            {fila("Cobros de facturas emitidas (no cedidas)", "cobrosFacturadas", "+", "cobrosFacturadas")}
            {fila("Cobros por facturar (con fecha estimada)", "cobrosPorFacturar", "+", "cobrosPorFacturar")}
            {fila("Excedentes de factoring", "excedentesFactoring", "+", "excedentesFactoring")}
            {fila("Anticipos de factoring planificados", "anticiposFactoring", "+", undefined, "anticipos_factoring")}
            {fila("Otros ingresos", "otrosIngresos", "+", undefined, "otros_ingresos")}
            {fila("Total entradas", "totalEntradas", "", undefined, undefined, true)}
            {fila("Pagos a proveedores", "pagosProveedores", "−", "pagosProveedores")}
            {fila("Remuneraciones", "remuneraciones", "−", undefined, "remuneraciones")}
            {fila("Impuestos (IVA, PPM, retenciones)", "impuestos", "−", undefined, "impuestos")}
            {fila("Créditos, leasing y otros", "creditos", "−", undefined, "creditos_leasing")}
            <tr><td className="px-4 py-2 text-sm text-tinta"><span className="mr-1 text-gris">−</span>Pago tarjeta de crédito <span className="text-[10px] text-gris">(mes 1: deuda actual)</span></td>{f.meses.map((m, i) => <td key={m.mes} className={`px-3 py-2 text-right text-sm tabular-nums ${i > 0 ? "bg-amber-300/[0.08]" : ""}`}>{i === 0 ? clp(m.pagoTarjeta) : <CampoManual mes={m.mes} concepto="pago_tarjeta" valor={m.pagoTarjeta} />}</td>)}</tr>
            {fila("Total salidas", "totalSalidas", "", undefined, undefined, true)}
            {fila("Caja al final", "cajaFinal", "", undefined, undefined, true)}
            {fila("Mínimo de caja (política)", "minimo", "")}
            <tr className="font-bold">
              <td className="px-4 py-2 text-sm">Holgura</td>
              {f.meses.map((m) => <td key={m.mes} className={`px-3 py-2 text-right text-sm tabular-nums ${m.holgura < 0 ? "bg-rose-500/[0.08] text-alerta" : "text-ok"}`}>{clp(m.holgura)}<span className="block text-[10px]">{m.alerta}</span></td>)}
            </tr>
          </tbody>
        </table>
      </div>
      <div className="grid gap-3 md:grid-cols-2 max-lg:hidden">
        <Seccion titulo="Informativo (no incluido)">
          <ul className={`${TARJETA} divide-y divide-borde text-sm`}>
            <li className="flex items-center gap-3 px-4 py-2.5"><span className="flex-1">Trabajos por facturar sin fecha estimada</span><span className="font-semibold tabular-nums">{clp(f.porFacturarSinFecha)}</span><Link href={`${RUTA_VENTAS}?sinFecha=1`} className="text-xs font-semibold text-naranjo">Asignar fecha</Link></li>
            <li className="flex items-center gap-3 px-4 py-2.5"><span className="flex-1">Compras sin visar</span><span className="font-semibold tabular-nums">{clp(f.comprasSinVisar)}</span><Link href={`${RUTA_COMPRAS}?ver=visar`} className="text-xs font-semibold text-naranjo">Revisar</Link></li>
            {porHistorial.length > 0 && (
              <li className="px-4 py-2.5 text-xs text-gris">
                Sí incluido, pero corrido: {porHistorial.length} {porHistorial.length === 1 ? "factura" : "facturas"} por {clp(montoPorHistorial)} se esperan para cuando el cliente suele pagar (fecha de factura + sus días promedio), no para su vencimiento. Con una fecha estimada de pago en el hito, manda esa.
              </li>
            )}
          </ul>
        </Seccion>
        <Seccion titulo="Cargar una partida manual">
          <div className={`${TARJETA} p-4`}>
            {formPartida}
          </div>
        </Seccion>
      </div>
    </div>
  );
}

function CampoManual({ mes, concepto, valor }: { mes: string; concepto: string; valor: number }) {
  const guardar = async (v: string) => {
    "use server";
    const fd = new FormData();
    fd.set("mes", mes);
    fd.set("concepto", concepto);
    fd.set("monto", v || "0");
    return guardarPartidaAction(fd);
  };
  return <CampoEnLinea valor={String(valor)} guardar={guardar} ancho="w-28 text-right" />;
}
