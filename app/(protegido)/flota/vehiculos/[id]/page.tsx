import Link from "next/link";
import { notFound } from "next/navigation";
import { IconArrowLeft, IconFileText, IconFiles, IconLayoutDashboard, IconGauge, IconHistory, IconSteeringWheel, IconTool } from "@tabler/icons-react";
import FormularioVehiculo from "@/components/flota/FormularioVehiculo";
import FormularioServicio from "@/components/flota/FormularioServicio";
import FormularioContrato from "@/components/flota/FormularioContrato";
import { AsignarConductor, DarDeBaja, RegistrarLectura, SelectorEstado } from "@/components/flota/AccionesVehiculo";
import { AccionesContrato, AccionesServicio } from "@/components/flota/AccionesFila";
import { ChipEstado, ChipVencimiento, IconoVehiculo, PALABRA_ESTADO, Patente } from "@/components/flota/Visual";
import { AccionesContratoMovil, AccionesServicioMovil } from "@/components/flota/AccionesMovil";
import MenuOpciones from "@/components/MenuOpciones";
import { ITEM_MENU } from "@/components/fin/estilos";
import { BOTON_MOVIL, ChipsMovil, CifraMovil, DatosMovil, FilaPendiente, ListaMovil, PlegableMovil, TarjetaMovil } from "@/components/movil/piezas";
import Documentacion from "@/components/flota/Documentacion";
import {
  listarAsignaciones,
  listarContratos,
  listarDocumentos,
  listarLecturas,
  listarMarcas,
  listarModelos,
  listarServicios,
  listarTiposDocumento,
  obtenerVehiculo,
} from "@/lib/flota";
import {
  armarDocumentos,
  avanceDocumentos,
  diasHasta,
  estadoVencimiento,
  ETIQUETA_CATEGORIA,
  ETIQUETA_COMBUSTIBLE,
  ETIQUETA_ESTADO_SERVICIO,
  ETIQUETA_FRECUENCIA,
  ETIQUETA_PROPIEDAD,
  ETIQUETA_TIPO_CONTRATO,
  ETIQUETA_TIPO_SERVICIO,
  formatearMonto,
  formatearNumero,
  nombreVehiculo,
  resumirCostos,
} from "@/lib/flota-modelo";
import { TABLA_ESCRITORIO, TARJETA } from "@/lib/estilos";

export const dynamic = "force-dynamic";

const fechaCl = (f: string) => new Date(f + "T00:00:00").toLocaleDateString("es-CL");

export default async function FichaVehiculoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const enDocumentos = (await searchParams).tab === "documentos";
  const v = await obtenerVehiculo(id);
  if (!v) notFound();
  const [lecturas, servicios, contratos, asignaciones, marcas, modelos, tipos, documentos] = await Promise.all([
    listarLecturas(id),
    listarServicios({ vehiculoId: id }),
    listarContratos({ vehiculoId: id }),
    listarAsignaciones(id),
    listarMarcas(),
    listarModelos(),
    listarTiposDocumento(),
    listarDocumentos(id),
  ]);
  const documentacion = armarDocumentos(tipos, documentos);
  const filasDoc = [...documentacion.base, ...documentacion.acreditacion];
  const avanceDoc = avanceDocumentos(filasDoc);
  const alertasDoc = filasDoc.filter((f) => f.estado === "vencido" || f.estado === "por_vencer").length;
  const minimo = { id: v.id, patente: v.patente, nombre: nombreVehiculo(v) };
  const anio = new Date().getFullYear();
  const costoAnio = resumirCostos([v], servicios, contratos, `${anio}-01-01`, `${anio}-12-31`);
  const costoTotal = resumirCostos([v], servicios, contratos, "1950-01-01", new Date().toISOString().slice(0, 10));
  const baja = v.estado === "baja";
  const porTerminar = servicios.filter((s) => s.estado === "programado" || s.estado === "en_curso").length;
  const faltanDoc = avanceDoc.total - avanceDoc.listos;
  const palabra = PALABRA_ESTADO[v.estado];
  const fechaCorta = (f: string) => new Date(f + "T00:00:00").toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "2-digit" });

  return (
    <div className="space-y-5 max-lg:space-y-3">
      {/* ── Celular: el vehículo y su estado, grande; y la ficha o sus documentos ── */}
      <div className="space-y-3 lg:hidden">
        <CifraMovil
          etiqueta={nombreVehiculo(v)}
          valor={palabra.texto}
          tono={palabra.color}
          detalle={<span className="flex items-center gap-2"><Patente patente={v.patente} chica /> {v.conductor ?? "Sin conductor"}</span>}
        />
        <ChipsMovil
          opciones={[
            { href: `/flota/vehiculos/${v.id}`, texto: "Ficha", activo: !enDocumentos },
            { href: `/flota/vehiculos/${v.id}?tab=documentos`, texto: "Documentos", activo: enDocumentos, cantidad: alertasDoc || undefined },
          ]}
        />
      </div>

      <div className="space-y-5 max-lg:hidden">
      <Link href="/flota/vehiculos" className="inline-flex items-center gap-1 text-sm font-semibold text-gris transition hover:text-tinta max-lg:min-h-11">
        <IconArrowLeft size={16} /> Volver a vehículos
      </Link>

      {/* ── Cabecera ── */}
      <header className="banda-contraste overflow-hidden rounded-2xl px-6 py-6 max-sm:px-4 max-sm:py-4 sm:px-8">
        <div className="flex flex-wrap items-start gap-5 max-lg:gap-3">
          <span className="max-sm:hidden"><IconoVehiculo categoria={v.categoria} estado={v.estado} grande /></span>
          <div className="min-w-0 flex-1">
            <Patente patente={v.patente} />
            <h2 className="texto-banda mt-2 font-condensed text-3xl max-sm:text-2xl font-bold uppercase leading-tight tracking-tight">{nombreVehiculo(v)}</h2>
            <p className="texto-banda-65 mt-1 text-sm">
              {[v.categoria ? ETIQUETA_CATEGORIA[v.categoria] : null, v.anio, v.color, ETIQUETA_COMBUSTIBLE[v.combustible], ETIQUETA_PROPIEDAD[v.propiedad]]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ChipEstado estado={v.estado} />
            {!baja && <FormularioVehiculo marcas={marcas} modelos={modelos} vehiculo={v} />}
          </div>
        </div>
        <dl className="borde-banda mt-6 grid grid-cols-2 gap-x-8 gap-y-4 rounded-xl border px-5 py-4 max-lg:mt-4 max-lg:gap-x-4 max-lg:gap-y-3 max-lg:px-4 max-lg:py-3 sm:grid-cols-4">
          <Dato etiqueta="Odómetro" valor={v.odometro !== null ? `${formatearNumero(v.odometro)} ${v.unidadOdometro}` : "—"} />
          <Dato etiqueta="Conductor" valor={v.conductor ?? "Sin asignar"} />
          <Dato etiqueta={`Costo ${anio}`} valor={formatearMonto(costoAnio.total)} />
          <Dato etiqueta="Costo total" valor={formatearMonto(costoTotal.total)} />
        </dl>
      </header>

      {/* ── Pestañas de la ficha ── */}
      <nav className="flex gap-1 border-b border-borde">
        {[
          { href: `/flota/vehiculos/${v.id}`, texto: "Resumen", on: !enDocumentos, Icono: IconLayoutDashboard, extra: null },
          {
            href: `/flota/vehiculos/${v.id}?tab=documentos`, texto: "Documentos", on: enDocumentos, Icono: IconFiles,
            extra: alertasDoc > 0 ? { t: String(alertasDoc), tono: "bg-rose-500 text-white" } : { t: `${avanceDoc.listos}/${avanceDoc.total}`, tono: "bg-tinta/[0.06] text-gris" },
          },
        ].map((t) => (
          <Link
            key={t.texto}
            href={t.href}
            scroll={false}
            className={`-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2.5 max-lg:min-h-11 max-lg:flex-1 max-lg:justify-center text-sm font-semibold transition ${
              t.on ? "border-naranjo text-tinta" : "border-transparent text-gris hover:text-tinta"
            }`}
          >
            <t.Icono size={16} stroke={1.75} /> {t.texto}
            {t.extra && <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${t.extra.tono}`}>{t.extra.t}</span>}
          </Link>
        ))}
      </nav>
      </div>

      {enDocumentos ? (
        <Documentacion vehiculoId={v.id} secciones={documentacion} editable={!baja} />
      ) : (
      <>
      {/* ── Celular: lo que falta, una acción, 6 datos y el resto plegado ── */}
      <div className="space-y-5 lg:hidden">
        {(alertasDoc > 0 || faltanDoc > 0 || porTerminar > 0) && (
          <section className="space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-gris">Lo que falta</h2>
            {alertasDoc > 0 && (
              <FilaPendiente cantidad={alertasDoc} texto={alertasDoc === 1 ? "Documento vencido o por vencer" : "Documentos vencidos o por vencer"} href={`/flota/vehiculos/${v.id}?tab=documentos`} tono="alerta" />
            )}
            {faltanDoc > alertasDoc && (
              <FilaPendiente cantidad={faltanDoc} texto={faltanDoc === 1 ? "Documento por cargar" : "Documentos por cargar"} href={`/flota/vehiculos/${v.id}?tab=documentos`} />
            )}
            {porTerminar > 0 && (
              <FilaPendiente cantidad={porTerminar} texto={porTerminar === 1 ? "Servicio por terminar" : "Servicios por terminar"} href="#servicios-movil" tono="info" />
            )}
          </section>
        )}

        {!baja && (
          <div className="flex items-center gap-2">
            <FormularioServicio vehiculo={minimo} claseBoton={`${BOTON_MOVIL} flex-1`} texto="Registrar servicio" />
            <MenuOpciones className="shrink-0">
              <FormularioServicio vehiculo={minimo} tipoInicial="combustible" claseBoton={ITEM_MENU} texto="Cargar combustible" />
              <FormularioContrato vehiculo={minimo} claseBoton={ITEM_MENU} texto="Nuevo contrato" />
              <FormularioVehiculo marcas={marcas} modelos={modelos} vehiculo={v} claseBoton={ITEM_MENU} texto="Editar datos" />
              <DarDeBaja id={v.id} />
            </MenuOpciones>
          </div>
        )}

        <DatosMovil
          filas={[
            ["Odómetro", v.odometro !== null ? `${formatearNumero(v.odometro)} ${v.unidadOdometro}` : "—"],
            ["Conductor", v.conductor ?? "Sin asignar"],
            ["Faena", v.faena],
            ["Documentos", `${avanceDoc.listos} de ${avanceDoc.total}`],
            [`Costo ${anio}`, formatearMonto(costoAnio.total)],
            ["Costo total", formatearMonto(costoTotal.total)],
          ]}
        />

        <div className="space-y-2.5">
          <div id="servicios-movil" className="scroll-mt-20">
            <PlegableMovil titulo="Servicios" resumen={servicios.length || "Ninguno"} abierto={porTerminar > 0}>
              <ListaMovil vacio="Sin servicios registrados.">
                {servicios.map((s) => (
                  <TarjetaMovil
                    key={s.id}
                    apagada={s.estado === "cancelado"}
                    titulo={ETIQUETA_TIPO_SERVICIO[s.tipo]}
                    derecha={formatearMonto(s.costo)}
                    estado={s.estado !== "hecho" ? <span className={s.estado === "cancelado" ? "text-gris" : "text-sky-700"}>{ETIQUETA_ESTADO_SERVICIO[s.estado]}</span> : undefined}
                    meta={[fechaCorta(s.fecha), s.proveedor].filter(Boolean).join(" · ")}
                    pie={<AccionesServicioMovil id={s.id} vehiculoId={v.id} estado={s.estado} />}
                  />
                ))}
              </ListaMovil>
            </PlegableMovil>
          </div>
          <PlegableMovil titulo="Contratos" resumen={contratos.length || "Ninguno"}>
            <ListaMovil vacio="Sin contratos. Agrega el seguro o el leasing.">
              {contratos.map((c) => (
                <TarjetaMovil
                  key={c.id}
                  apagada={c.cerrado}
                  titulo={`${ETIQUETA_TIPO_CONTRATO[c.tipo]}${c.proveedor ? ` · ${c.proveedor}` : ""}`}
                  derecha={formatearMonto(c.costoRecurrente)}
                  estado={c.cerrado ? <span className="text-gris">Cerrado</span> : <EstadoVence fecha={c.fin} />}
                  meta={c.fin ? `hasta ${fechaCorta(c.fin)}` : "sin término"}
                  pie={<AccionesContratoMovil id={c.id} vehiculoId={v.id} cerrado={c.cerrado} />}
                />
              ))}
            </ListaMovil>
          </PlegableMovil>
          <PlegableMovil titulo="Conductor" resumen={v.conductor ?? "Sin asignar"}>
            <div className="space-y-3">
              {!baja && <div className="[&_button]:min-h-12 [&_button]:w-full [&_button]:justify-center"><AsignarConductor id={v.id} conductor={v.conductor} faena={v.faena} /></div>}
              {asignaciones.length > 0 && (
                <ul className="divide-y divide-borde text-sm">
                  {asignaciones.slice(0, 6).map((a) => (
                    <li key={a.id} className="flex min-h-11 items-center justify-between gap-2">
                      <span className="truncate text-tinta">{a.conductor}</span>
                      <span className="shrink-0 text-xs text-gris">{fechaCorta(a.desde)} – {a.hasta ? fechaCorta(a.hasta) : "hoy"}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </PlegableMovil>
          <PlegableMovil titulo="Odómetro" resumen={lecturas.length ? `${lecturas.length} lecturas` : "Sin lecturas"}>
            <div className="space-y-3">
              {!baja && <RegistrarLectura id={v.id} unidad={v.unidadOdometro} ultima={v.odometro} />}
              <ul className="divide-y divide-borde text-sm">
                {lecturas.slice(0, 8).map((l) => (
                  <li key={l.id} className="flex min-h-11 items-center justify-between gap-3">
                    <span className="text-xs text-gris">{fechaCorta(l.fecha)}</span>
                    <span className="font-semibold tabular-nums text-tinta">{formatearNumero(l.valor)} {v.unidadOdometro}</span>
                  </li>
                ))}
              </ul>
            </div>
          </PlegableMovil>
          {!baja && (
            <PlegableMovil titulo="Cambiar estado" resumen={palabra.texto}>
              <SelectorEstado id={v.id} estado={v.estado} />
            </PlegableMovil>
          )}
          <PlegableMovil titulo="Más datos">
            <DatosMovil
              filas={[
                ["Tipo", v.categoria ? ETIQUETA_CATEGORIA[v.categoria] : null],
                ["Año", v.anio ? String(v.anio) : null],
                ["Color", v.color],
                ["Combustible", ETIQUETA_COMBUSTIBLE[v.combustible]],
                ["Propiedad", ETIQUETA_PROPIEDAD[v.propiedad]],
                ["Chasis", v.numeroChasis ? <span className="font-mono text-xs">{v.numeroChasis}</span> : null],
                ["Motor", v.numeroMotor ? <span className="font-mono text-xs">{v.numeroMotor}</span> : null],
                ["Adquirido", v.fechaAdquisicion ? fechaCl(v.fechaAdquisicion) : null],
                ["Valor de compra", v.valorCompra > 0 ? formatearMonto(v.valorCompra) : null],
              ]}
            />
            {v.notas && <p className="mt-3 whitespace-pre-line text-sm text-tinta">{v.notas}</p>}
          </PlegableMovil>
        </div>
      </div>

      <div className="space-y-5 max-lg:hidden">
      {!baja && (
        <div className="flex flex-wrap items-center gap-3">
          <SelectorEstado id={v.id} estado={v.estado} />
          <div className="ml-auto flex flex-wrap gap-2 max-lg:w-full max-lg:flex-nowrap max-lg:[&>*]:flex-1 max-lg:[&_button]:w-full max-lg:[&_button]:justify-center">
            <FormularioServicio vehiculo={minimo} />
            <FormularioContrato vehiculo={minimo} />
          </div>
        </div>
      )}

      <div className="grid gap-5 max-lg:gap-3 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-5 max-lg:space-y-3">
          {/* ── Documentos, en corto: el detalle va en su pestaña ── */}
          <Link href={`/flota/vehiculos/${v.id}?tab=documentos`} scroll={false} className={`${TARJETA} group flex flex-wrap items-center gap-4 p-4 transition hover:border-naranjo/40`}>
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-naranjo/10 text-naranjo"><IconFiles size={22} stroke={1.75} /></span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-tinta">Documentos</p>
              <p className="text-xs text-gris">
                {avanceDoc.listos} de {avanceDoc.total} al día{alertasDoc > 0 ? ` · ${alertasDoc} vencido${alertasDoc > 1 ? "s" : ""} o por vencer` : ""}
              </p>
            </div>
            <div className="h-2 w-32 overflow-hidden rounded-full bg-tinta/[0.06] max-sm:w-full">
              <div className={`h-full rounded-full ${avanceDoc.listos === avanceDoc.total ? "bg-emerald-500" : "bg-naranjo"}`} style={{ width: `${avanceDoc.total ? (avanceDoc.listos / avanceDoc.total) * 100 : 0}%` }} />
            </div>
            <span className="text-xs font-semibold text-gris group-hover:text-naranjo max-sm:hidden">Ver documentos →</span>
          </Link>

          {/* ── Servicios ── */}
          <Bloque titulo={`Servicios · ${servicios.length}`} Icono={IconTool}>
            {servicios.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-gris">Sin servicios registrados.</p>
            ) : (
              <>
              {/* Celular: un servicio por fila, sin columnas; las acciones a la derecha. */}
              <ul className="divide-y divide-borde lg:hidden">
                {servicios.map((s) => (
                  <li key={s.id} className={`flex items-center gap-2 px-4 py-2.5 ${s.estado === "cancelado" ? "opacity-50" : ""}`}>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-start justify-between gap-3">
                        <span className="min-w-0 truncate text-sm font-semibold text-tinta">{ETIQUETA_TIPO_SERVICIO[s.tipo]}{s.descripcion ? ` · ${s.descripcion}` : ""}</span>
                        <span className="shrink-0 text-sm font-bold tabular-nums text-tinta">{formatearMonto(s.costo)}</span>
                      </p>
                      <p className="truncate text-xs text-gris">
                        {fechaCl(s.fecha)}{s.estado !== "hecho" ? ` · ${ETIQUETA_ESTADO_SERVICIO[s.estado]}` : ""}{s.proveedor ? ` · ${s.proveedor}` : ""}
                      </p>
                    </div>
                    <AccionesServicio id={s.id} vehiculoId={v.id} estado={s.estado} />
                  </li>
                ))}
              </ul>
              <div className={`${TABLA_ESCRITORIO} overflow-x-auto`}>
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-borde">
                    {servicios.map((s) => (
                      <tr key={s.id} className={s.estado === "cancelado" ? "opacity-50" : ""}>
                        <td className="whitespace-nowrap px-4 py-2.5 text-xs text-gris">{fechaCl(s.fecha)}</td>
                        <td className="px-4 py-2.5">
                          <span className="font-semibold text-tinta">{ETIQUETA_TIPO_SERVICIO[s.tipo]}</span>
                          {s.estado !== "hecho" && <span className="ml-2 rounded bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-700">{ETIQUETA_ESTADO_SERVICIO[s.estado]}</span>}
                          <span className="block text-xs text-gris">{[s.descripcion, s.proveedor, s.odometro !== null ? `${formatearNumero(s.odometro)} ${v.unidadOdometro}` : null].filter(Boolean).join(" · ")}</span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums text-tinta">{formatearMonto(s.costo)}</td>
                        <td className="px-2 py-2.5 text-right"><AccionesServicio id={s.id} vehiculoId={v.id} estado={s.estado} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </Bloque>

          {/* ── Contratos ── */}
          <Bloque titulo={`Contratos · ${contratos.length}`} Icono={IconFileText}>
            {contratos.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-gris">Sin contratos. Agrega el seguro o el leasing para que avise antes de vencer.</p>
            ) : (
              <ul className="divide-y divide-borde">
                {contratos.map((c) => (
                  <li key={c.id} className={`flex flex-wrap items-center gap-3 px-4 py-3 max-lg:gap-2 ${c.cerrado ? "opacity-50" : ""}`}>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-tinta">
                        {ETIQUETA_TIPO_CONTRATO[c.tipo]}{c.proveedor ? ` · ${c.proveedor}` : ""}
                        {c.referencia && <span className="ml-2 font-mono text-xs text-gris">{c.referencia}</span>}
                      </p>
                      <p className="text-xs text-gris">
                        {fechaCl(c.inicio)} → {c.fin ? fechaCl(c.fin) : "indefinido"} · {formatearMonto(c.costoRecurrente)} {ETIQUETA_FRECUENCIA[c.frecuencia].toLowerCase()}
                      </p>
                    </div>
                    {c.cerrado ? <span className="text-[11px] font-bold uppercase text-gris">Cerrado</span> : <ChipVencimiento fecha={c.fin} corto />}
                    <AccionesContrato id={c.id} vehiculoId={v.id} cerrado={c.cerrado} />
                  </li>
                ))}
              </ul>
            )}
          </Bloque>
        </div>

        <div className="space-y-5 max-lg:space-y-3">
          {/* ── Conductor ── */}
          <Bloque titulo="Conductor" Icono={IconSteeringWheel}>
            <div className="space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-tinta">{v.conductor ?? "Sin conductor"}</p>
                  {v.faena && <p className="text-xs text-gris">{v.faena}</p>}
                </div>
                {!baja && <AsignarConductor id={v.id} conductor={v.conductor} faena={v.faena} />}
              </div>
              {asignaciones.length > 0 && (
                <div>
                  <p className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-gris"><IconHistory size={13} /> Historial</p>
                  <ul className="space-y-1 text-xs">
                    {asignaciones.slice(0, 6).map((a) => (
                      <li key={a.id} className="flex justify-between gap-2">
                        <span className="truncate text-tinta">{a.conductor}{a.faena ? ` · ${a.faena}` : ""}</span>
                        <span className="shrink-0 text-gris">{fechaCl(a.desde)} – {a.hasta ? fechaCl(a.hasta) : "hoy"}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Bloque>

          {/* ── Odómetro ── */}
          <Bloque titulo="Odómetro" Icono={IconGauge}>
            <div className="space-y-4 p-4">
              {!baja && <RegistrarLectura id={v.id} unidad={v.unidadOdometro} ultima={v.odometro} />}
              {lecturas.length === 0 ? (
                <p className="text-center text-sm text-gris">Sin lecturas todavía.</p>
              ) : (
                <ul className="divide-y divide-borde rounded-lg border border-borde text-sm">
                  {lecturas.slice(0, 8).map((l, i) => {
                    const anterior = lecturas[i + 1]?.valor;
                    return (
                      <li key={l.id} className="flex items-center justify-between gap-3 px-3 py-2">
                        <span className="text-xs text-gris">{fechaCl(l.fecha)}</span>
                        <span className="font-semibold tabular-nums text-tinta">
                          {formatearNumero(l.valor)} {v.unidadOdometro}
                          {anterior !== undefined && <span className="ml-2 text-xs font-normal text-emerald-600">+{formatearNumero(l.valor - anterior)}</span>}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </Bloque>

          {(v.numeroChasis || v.numeroMotor || v.fechaAdquisicion || v.valorCompra > 0 || v.notas) && (
            <Bloque titulo="Datos de compra" Icono={IconFileText}>
              <dl className="grid grid-cols-2 gap-3 p-4 text-sm">
                {v.numeroChasis && <Fila e="Chasis" v={v.numeroChasis} mono />}
                {v.numeroMotor && <Fila e="Motor" v={v.numeroMotor} mono />}
                {v.fechaAdquisicion && <Fila e="Adquirido" v={fechaCl(v.fechaAdquisicion)} />}
                {v.valorCompra > 0 && <Fila e="Valor de compra" v={formatearMonto(v.valorCompra)} />}
                {v.notas && <div className="col-span-2"><dt className="text-xs text-gris">Notas</dt><dd className="whitespace-pre-line text-tinta">{v.notas}</dd></div>}
              </dl>
            </Bloque>
          )}

          {!baja && (
            <div className="flex justify-end">
              <DarDeBaja id={v.id} />
            </div>
          )}
        </div>
      </div>
      </div>
      </>
      )}
    </div>
  );
}

/** El vencimiento de un contrato como una palabra con color (celular). */
function EstadoVence({ fecha }: { fecha: string | null }) {
  const e = estadoVencimiento(fecha);
  const d = diasHasta(fecha);
  if (e === "vencido") return <span className="text-rose-700">Vencido</span>;
  if (e === "por_vencer") return <span className="text-amber-700">{d === 0 ? "Vence hoy" : `En ${d} d`}</span>;
  if (e === "sin_fecha") return <span className="text-gris">Abierto</span>;
  return <span className="text-emerald-700">Vigente</span>;
}

function Bloque({ titulo, Icono, children }: { titulo: string; Icono: typeof IconTool; children: React.ReactNode }) {
  return (
    <section className={`${TARJETA} overflow-hidden`}>
      <h3 className="flex items-center gap-2 border-b border-borde px-4 py-3 text-xs font-bold uppercase tracking-wide text-gris">
        <Icono size={15} /> {titulo}
      </h3>
      {children}
    </section>
  );
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div>
      <dt className="texto-banda-45 text-[11px] font-semibold uppercase tracking-wide">{etiqueta}</dt>
      <dd className="texto-banda mt-1 truncate font-condensed text-xl font-bold tabular-nums">{valor}</dd>
    </div>
  );
}

function Fila({ e, v, mono }: { e: string; v: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-gris">{e}</dt>
      <dd className={`text-tinta ${mono ? "font-mono text-xs" : ""}`}>{v}</dd>
    </div>
  );
}
