import Link from "next/link";
import { notFound } from "next/navigation";
import {
  IconAdjustmentsHorizontal,
  IconAlertTriangle,
  IconArchive,
  IconArrowLeft,
  IconBell,
  IconBuildingWarehouse,
  IconCoins,
  IconHistory,
  IconListNumbers,
  IconMapPin,
  IconReceipt,
  IconTag,
  type Icon,
} from "@tabler/icons-react";
import FormularioProducto from "@/components/inventario/FormularioProducto";
import FormularioLote from "@/components/inventario/FormularioLote";
import FormularioRegla from "@/components/inventario/FormularioRegla";
import FormularioAjuste from "@/components/inventario/FormularioAjuste";
import BotonVentana from "@/components/inventario/BotonVentana";
import FotosProducto from "@/components/inventario/FotosProducto";
import VerCertificado from "@/components/inventario/VerCertificado";
import { BotonArchivar, BotonRestaurar } from "@/components/inventario/BotonesArchivado";
import ChipArrendado from "@/components/inventario/ChipArrendado";
import NoOperativas from "@/components/inventario/NoOperativas";
import { noOperativasDeProducto } from "@/lib/inventario-no-operativo";
import { ChipEstadoOperativo, tonoDeTexto } from "@/components/inventario/Visual";
import { IconoTile, type TonoIcono } from "@/components/contactos/Visual";
import { exigirAccesoApp } from "@/lib/autorizacion";
import { arriendosPorProducto } from "@/lib/fin/arriendos";
import { textoArriendo, type ArriendoVigente } from "@/lib/fin/arriendos-modelo";
import { puedeArchivar } from "@/lib/inventario-archivado";
import { fotosDeProducto, leerMinimoGeneral, listarCategorias, listarUbicaciones, listarUnidades, obtenerFichaProducto } from "@/lib/inventario";
import {
  ETIQUETA_CERTIFICADO,
  ETIQUETA_SEGUIMIENTO,
  ETIQUETA_TIPO_PRODUCTO,
  diasHasta,
  estadoCertificado,
  formatearCantidad,
  formatearMonto,
  porVencer,
} from "@/lib/inventario-modelo";
import { TABLA_ESCRITORIO, TARJETA } from "@/lib/estilos";
import MenuOpciones from "@/components/MenuOpciones";
import { BOTON_MOVIL, CifraMovil, DatosMovil, ListaMovil, PlegableMovil, TarjetaMovil } from "@/components/movil/piezas";

export const dynamic = "force-dynamic";

export default async function FichaProductoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const usuario = await exigirAccesoApp("inventario");
  const [ficha, categorias, unidades, ubicaciones, fotos, general, puedeAdministrar, arriendos, noOperativas] = await Promise.all([
    obtenerFichaProducto(id),
    listarCategorias(),
    listarUnidades(),
    listarUbicaciones(),
    fotosDeProducto(id),
    leerMinimoGeneral(),
    puedeArchivar(usuario),
    arriendosPorProducto().catch(() => new Map<string, ArriendoVigente[]>()),
    // Sin la migración de «No operativo» la ficha igual se ve, solo sin ese bloque.
    noOperativasDeProducto(id).catch(() => []),
  ]);
  const arrendado = arriendos.get(id) ?? [];
  if (!ficha) notFound();

  const { producto, stock, aMano, lotes, reglas, movimientos } = ficha;
  const abrevUni = unidades.find((u) => u.id === producto.unidadId)?.abreviacion ?? "";
  const nombreCat = categorias.find((c) => c.id === producto.categoriaId)?.nombre;
  const nombreUbi = new Map(ubicaciones.map((u) => [u.id, u.nombre]));
  const esFisico = producto.tipo !== "servicio";
  // Un archivado se ve completo (ficha, stock, historial) pero no se edita ni se mueve: para eso, primero se restaura.
  const archivado = !producto.activo;

  const certificado = ETIQUETA_CERTIFICADO[estadoCertificado(producto)];

  const estadoMovil =
    producto.estadoOperativo === "no_operativo" ? <span className="text-rose-700 dark:text-rose-300">No operativo</span>
    : arrendado.length > 0 ? <span className="text-amber-700 dark:text-amber-300">Arrendado</span>
    : <span className="text-emerald-700 dark:text-emerald-300">Operativo</span>;
  const certMalo = ["falta", "vencido", "por_vencer", "sin_fecha"].includes(estadoCertificado(producto));
  const historial = movimientos.map((m) => (
    <TarjetaMovil
      key={m.id}
      href={`/inventario/operaciones/${m.transferenciaId}`}
      titulo={<span className="font-mono">{m.referencia}</span>}
      derecha={formatearCantidad(m.cantidad)}
      estado={m.estado === "hecho" ? <span className="text-emerald-700 dark:text-emerald-300">Hecho</span> : m.estado === "cancelado" ? <span className="text-rose-700 dark:text-rose-300">Cancelado</span> : "Borrador"}
      meta={`${nombreUbi.get(m.ubicacionOrigenId) ?? "—"} → ${nombreUbi.get(m.ubicacionDestinoId) ?? "—"}`}
    />
  ));

  return (
    <>
    {/* ── Celular: qué es y cuánto hay, lo que falta, los datos y lo demás plegado ── */}
    <div className="space-y-5 lg:hidden">
      {archivado && (
        <div role="status" className="flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
          <IconArchive size={20} className="shrink-0 text-amber-600" />
          <p className="min-w-0 flex-1 text-[15px] font-semibold text-amber-700">Archivado</p>
          {puedeAdministrar && <BotonRestaurar productoId={producto.id} nombre={producto.nombre} />}
        </div>
      )}

      <header>
        <h2 className="text-xl font-extrabold leading-tight tracking-tight text-tinta">{producto.nombre}</h2>
        <p className="mt-1 text-xs text-gris">
          {producto.sku ? <span className="font-mono">{producto.sku}</span> : "Sin código"}
          {producto.marca ? ` · ${producto.marca}` : ""}
          {" · "}<span className="font-semibold">{estadoMovil}</span>
        </p>
      </header>

      {esFisico ? (
        <CifraMovil
          etiqueta="Hay en bodega"
          valor={`${formatearCantidad(aMano)} ${abrevUni}`.trim()}
          tono={aMano <= 0 ? "text-gris" : ""}
          secundarias={[
            { etiqueta: "Costo c/u", valor: formatearMonto(producto.costo) },
            { etiqueta: "Vale todo", valor: formatearMonto(aMano * producto.costo) },
          ]}
        />
      ) : (
        <CifraMovil etiqueta="Precio de venta" valor={formatearMonto(producto.precio)} detalle="Servicio: no ocupa bodega" />
      )}

      {/* Lo que falta: el certificado, si está pendiente. */}
      {certMalo && certificado && !archivado && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
          <IconAlertTriangle size={20} className="shrink-0 text-amber-600" />
          <p className="min-w-0 flex-1 text-[15px] font-semibold text-tinta">{certificado.texto}</p>
        </div>
      )}
      {arrendado.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm">
          <p className="font-semibold text-amber-700">Arrendado ahora</p>
          {arrendado.map((a) => (
            <Link key={a.cotizacionId} href={`/leads/cotizaciones/${a.cotizacionId}`} className="flex min-h-11 items-center gap-2 text-tinta">
              <span className="font-semibold">{a.numero}</span>
              <span className="min-w-0 truncate text-xs text-gris">{textoArriendo(a, abrevUni || "un", false)}</span>
            </Link>
          ))}
        </div>
      )}
      {noOperativas.length > 0 && <NoOperativas productoId={producto.id} unidad={abrevUni || "un"} filas={noOperativas.map((n) => ({ almacenId: n.almacenId, almacen: n.almacen, cantidad: n.cantidad }))} />}

      {!archivado && (
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1 [&>button]:w-full">
            <FormularioProducto categorias={categorias} unidades={unidades} ubicaciones={ubicaciones} producto={producto} claseBoton={BOTON_MOVIL} />
          </div>
          {(puedeAdministrar || producto.tieneCertificado) && (
            <MenuOpciones className="shrink-0">
              {producto.tieneCertificado && <VerCertificado productoId={producto.id} nombre={producto.certificadoNombre} vence={producto.certificadoVence} />}
              {puedeAdministrar && <BotonArchivar productoId={producto.id} nombre={producto.nombre} />}
            </MenuOpciones>
          )}
        </div>
      )}

      <DatosMovil
        filas={[
          ["Tipo", ETIQUETA_TIPO_PRODUCTO[producto.tipo]],
          ["Categoría", nombreCat],
          ["Precio venta", esFisico ? formatearMonto(producto.precio) : null],
          ["Seguimiento", producto.seguimiento !== "ninguno" ? ETIQUETA_SEGUIMIENTO[producto.seguimiento] : null],
          ["Certificado", certificado && !certMalo ? certificado.texto.replace("Certificado ", "") : null],
        ]}
      />

      <div className="space-y-2.5">
        {esFisico && (
          <PlegableMovil titulo="¿Dónde está?" resumen={`${stock.length} ${stock.length === 1 ? "bodega" : "bodegas"}`}>
            {stock.length === 0 ? (
              <p className="text-sm text-gris">Todavía no hay nada guardado.</p>
            ) : (
              <DatosMovil
                tambienEscritorio
                filas={stock.map((s) => [s.ubicacion.nombre, `${formatearCantidad(s.cantidad)} ${abrevUni}${s.reservado > 0 ? ` (${formatearCantidad(s.reservado)} apartado)` : ""}`] as [string, React.ReactNode])}
              />
            )}
          </PlegableMovil>
        )}
        {esFisico && !archivado && (
          <PlegableMovil titulo="Corregir la cantidad">
            <FormularioAjuste producto={{ id: producto.id, nombre: producto.nombre }} ubicaciones={ubicaciones} lotes={lotes} />
          </PlegableMovil>
        )}
        {esFisico && !archivado && (
          <PlegableMovil titulo="Aviso de mínimo" resumen={reglas.length ? "Propio" : general.minimo > 0 ? `General: ${formatearCantidad(general.minimo)}` : "Sin aviso"}>
            <FormularioRegla productoId={producto.id} ubicaciones={ubicaciones} reglas={reglas} />
          </PlegableMovil>
        )}
        {esFisico && producto.seguimiento !== "ninguno" && (
          <PlegableMovil titulo={producto.seguimiento === "serie" ? "Números de serie" : "Lotes"} resumen={String(lotes.length)}>
            {lotes.length > 0 && (
              <DatosMovil
                tambienEscritorio
                filas={lotes.map((l) => {
                  const d = diasHasta(l.fechaVencimiento);
                  return [l.nombre, l.fechaVencimiento ? <span className={porVencer(l.fechaVencimiento) ? "text-amber-600" : "font-normal text-gris"}>vence {l.fechaVencimiento}{d !== null && d < 0 ? " (vencido)" : ""}</span> : "—"] as [string, React.ReactNode];
                })}
              />
            )}
            {!archivado && <div className="mt-3"><FormularioLote productoId={producto.id} seguimiento={producto.seguimiento} /></div>}
          </PlegableMovil>
        )}
        <PlegableMovil titulo="Fotos" resumen={String(fotos.length)}>
          <FotosProducto productoId={producto.id} fotos={fotos} />
        </PlegableMovil>
        <PlegableMovil titulo="Historial" resumen={String(movimientos.length)}>
          <ListaMovil vacio="Todavía no se ha movido.">{historial}</ListaMovil>
        </PlegableMovil>
        {producto.descripcion && (
          <PlegableMovil titulo="Descripción">
            <p className="text-sm leading-relaxed text-gris">{producto.descripcion}</p>
          </PlegableMovil>
        )}
      </div>
    </div>

    <div className="space-y-3 max-lg:hidden">
      <Link href="/inventario/productos" className="inline-flex items-center gap-1 max-lg:min-h-11 text-sm font-semibold text-gris transition hover:text-tinta">
        <IconArrowLeft size={16} /> Volver a productos
      </Link>

      {archivado && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-tinta">
          <IconArchive size={20} className="shrink-0 text-amber-600" />
          <p className="min-w-0 flex-1">
            <span className="font-bold text-amber-700">Este producto está archivado</span>
            {producto.archivadoEn ? ` desde el ${new Date(producto.archivadoEn).toLocaleDateString("es-CL", { day: "2-digit", month: "long", year: "numeric" })}` : ""}
            {producto.archivadoPor ? ` (por ${producto.archivadoPor})` : ""}. No aparece en el catálogo ni se puede usar en operaciones nuevas, pero conserva su historial.
            {!puedeAdministrar && " Solo un administrador puede restaurarlo."}
          </p>
          {puedeAdministrar && <BotonRestaurar productoId={producto.id} nombre={producto.nombre} />}
        </div>
      )}

      {/* Cabecera: la foto, qué es y sus acciones. Debajo, una franja con las cuatro cifras. */}
      <section className={`${TARJETA} p-4`}>
        <div className="flex gap-4">
          <div className="shrink-0">
            <FotosProducto productoId={producto.id} fotos={fotos} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-xl font-extrabold leading-tight tracking-tight text-tinta">{producto.nombre}</h2>
                <p className="mt-0.5 text-[13px] text-gris">
                  {producto.sku ? <>Código <span className="font-mono text-tinta">{producto.sku}</span></> : "Sin código"}
                  {producto.marca ? ` · Marca ${producto.marca}` : ""}
                </p>
              </div>
              {!archivado && (
                <div className="flex shrink-0 flex-wrap items-start justify-end gap-1.5 [&_button]:px-2.5! [&_button]:py-1.5! [&_button]:text-[13px]!">
                  <FormularioProducto categorias={categorias} unidades={unidades} ubicaciones={ubicaciones} producto={producto} />
                  {producto.tieneCertificado && <VerCertificado productoId={producto.id} nombre={producto.certificadoNombre} vence={producto.certificadoVence} />}
                  {puedeAdministrar && <BotonArchivar productoId={producto.id} nombre={producto.nombre} />}
                </div>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <ChipEstadoOperativo estado={producto.estadoOperativo} />
              {arrendado.length > 0 && <ChipArrendado lineas={arrendado.map((a) => textoArriendo(a, abrevUni || "un"))} />}
              <span className="rounded-full bg-tinta/[0.06] px-2.5 py-0.5 text-[11px] font-semibold text-gris">{ETIQUETA_TIPO_PRODUCTO[producto.tipo]}</span>
              {nombreCat && <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${tonoDeTexto(nombreCat)}`}>{nombreCat}</span>}
              {producto.seguimiento !== "ninguno" && (
                <span className="rounded-full bg-tinta/[0.06] px-2.5 py-0.5 text-[11px] font-semibold text-gris">{ETIQUETA_SEGUIMIENTO[producto.seguimiento]}</span>
              )}
              {certificado && <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${certificado.tono}`}>{certificado.texto}</span>}
            </div>
            {producto.descripcion && <p className="mt-2 max-w-3xl text-[13px] leading-snug text-gris line-clamp-2">{producto.descripcion}</p>}
            {arrendado.length > 0 && (
              <div role="status" className="mt-2 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-tinta">
                <IconAlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-600" />
                <div className="min-w-0">
                  <span className="font-bold text-amber-700">Arrendado ahora</span>
                  {arrendado.map((a) => (
                    <p key={a.cotizacionId} className="text-gris">
                      <Link href={`/leads/cotizaciones/${a.cotizacionId}`} className="font-semibold text-tinta underline-offset-2 hover:underline">{a.numero}</Link>
                      {" · "}{textoArriendo(a, abrevUni || "un", false)}
                    </p>
                  ))}
                </div>
              </div>
            )}
            {noOperativas.length > 0 && <NoOperativas productoId={producto.id} unidad={abrevUni || "un"} filas={noOperativas.map((n) => ({ almacenId: n.almacenId, almacen: n.almacen, cantidad: n.cantidad }))} />}
          </div>
        </div>

        <dl className="mt-3 grid grid-cols-2 divide-x divide-borde overflow-hidden rounded-lg bg-tinta/[0.03] lg:grid-cols-4">
          <Dato Icono={IconBuildingWarehouse} etiqueta="Hay en bodega" valor={esFisico ? `${formatearCantidad(aMano)} ${abrevUni}`.trim() : "—"} destacado />
          <Dato Icono={IconReceipt} etiqueta="Nos cuesta (c/u)" valor={formatearMonto(producto.costo)} />
          <Dato Icono={IconTag} etiqueta="Lo vendemos a (c/u)" valor={formatearMonto(producto.precio)} />
          <Dato Icono={IconCoins} etiqueta="Vale todo lo que hay" valor={formatearMonto(aMano * producto.costo)} />
        </dl>
      </section>

      {/* Bodegas y lotes lado a lado; si no hay lotes, las bodegas ocupan todo. */}
      {esFisico && (
        <div className={`grid gap-3 lg:items-start ${producto.seguimiento !== "ninguno" ? "lg:grid-cols-2" : ""}`}>
          <Bloque
            Icono={IconMapPin}
            tono="azul"
            titulo="¿Dónde está?"
            ayuda="Cuánto hay en cada bodega."
            accion={
              !archivado && (
                <>
                  <BotonVentana
                    etiqueta="Corregir cantidad"
                    icono={<IconAdjustmentsHorizontal size={15} />}
                    titulo="Corregir la cantidad"
                    descripcion="¿Contaste y hay otra cantidad? Escríbela y el sistema ajusta la diferencia."
                  >
                    <FormularioAjuste producto={{ id: producto.id, nombre: producto.nombre }} ubicaciones={ubicaciones} lotes={lotes} />
                  </BotonVentana>
                  <BotonVentana
                    etiqueta="Aviso de mínimo"
                    icono={<IconBell size={15} />}
                    titulo="Avísame cuando quede poco"
                    descripcion={
                      reglas.length
                        ? "Este producto tiene su propio mínimo: si hay menos, aparece en «Reabastecimiento»."
                        : general.minimo > 0
                          ? `Usa el aviso general: con menos de ${formatearCantidad(general.minimo)} aparece en «Reabastecimiento». Si este necesita otro número, ponlo aquí.`
                          : "Todavía no hay un aviso general (se pone en Inventario › Configuración). Si quieres uno solo para este producto, ponlo aquí."
                    }
                  >
                    <FormularioRegla productoId={producto.id} ubicaciones={ubicaciones} reglas={reglas} />
                  </BotonVentana>
                </>
              )
            }
          >
            {stock.length === 0 ? (
              <p className="rounded-lg bg-tinta/[0.03] px-3 py-3 text-center text-[13px] text-gris">Todavía no hay nada guardado. Usa «Corregir cantidad» para anotar lo que tienes.</p>
            ) : (
              <ul className="divide-y divide-borde rounded-lg border border-borde">
                {stock.map((s) => (
                  <li key={s.ubicacion.id} className="flex items-center gap-3 px-3 py-1.5 text-sm">
                    <span className="flex-1 text-tinta">{s.ubicacion.nombre}</span>
                    {s.reservado > 0 && <span className="text-xs tabular-nums text-gris">{formatearCantidad(s.reservado)} apartado</span>}
                    <span className="font-bold tabular-nums text-tinta">{formatearCantidad(s.cantidad)} {abrevUni}</span>
                  </li>
                ))}
              </ul>
            )}
          </Bloque>

          {producto.seguimiento !== "ninguno" && (
            <Bloque
              Icono={IconListNumbers}
              tono="verde"
              titulo={producto.seguimiento === "serie" ? "Números de serie" : "Lotes"}
              ayuda={producto.seguimiento === "serie" ? "Cada unidad con su número, para saber cuál es cuál." : "Cada lote con su vencimiento."}
            >
              {lotes.length > 0 && (
                <ul className="mb-2 divide-y divide-borde rounded-lg border border-borde">
                  {lotes.map((l) => {
                    const d = diasHasta(l.fechaVencimiento);
                    return (
                      <li key={l.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                        <span className="flex-1 font-mono text-tinta">{l.nombre}</span>
                        {l.fechaVencimiento && (
                          <span className={`text-xs ${porVencer(l.fechaVencimiento) ? "font-semibold text-amber-600" : "text-gris"}`}>
                            vence {l.fechaVencimiento}{d !== null && d < 0 ? " (vencido)" : ""}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {!archivado && <FormularioLote productoId={producto.id} seguimiento={producto.seguimiento} />}
            </Bloque>
          )}
        </div>
      )}

      {/* Historial */}
      <Bloque Icono={IconHistory} tono="azul" titulo="Historial" ayuda="Cada vez que este producto entró, salió o se movió de bodega.">
        {movimientos.length === 0 ? (
          <p className="rounded-lg bg-tinta/[0.03] px-3 py-3 text-center text-[13px] text-gris">Todavía no se ha movido.</p>
        ) : (
          <>
          <div className={`${TABLA_ESCRITORIO} max-h-96 overflow-auto rounded-lg border border-borde`}>
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-superficie">
                <tr className="border-b border-borde text-left text-xs font-semibold text-gris">
                  <th className="px-3 py-2">Documento</th>
                  <th className="px-3 py-2">Desde → hacia</th>
                  <th className="px-3 py-2 text-right">Cantidad</th>
                  <th className="px-3 py-2">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borde">
                {movimientos.map((m) => (
                  <tr key={m.id}>
                    <td className="px-3 py-1.5">
                      <Link href={`/inventario/operaciones/${m.transferenciaId}`} className="font-mono font-semibold text-azul hover:underline">{m.referencia}</Link>
                    </td>
                    <td className="px-3 py-1.5 text-gris">
                      {nombreUbi.get(m.ubicacionOrigenId) ?? "—"} → {nombreUbi.get(m.ubicacionDestinoId) ?? "—"}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-tinta">{formatearCantidad(m.cantidad)}</td>
                    <td className="px-3 py-1.5 text-xs text-gris">{m.estado === "hecho" ? "Hecho" : m.estado === "cancelado" ? "Cancelado" : "Borrador"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </Bloque>
    </div>
    </>
  );
}

/** Una sección de la ficha: ícono, título en palabras simples y una línea que explica para qué sirve. */
function Bloque({ Icono, tono, titulo, ayuda, accion, children }: { Icono: Icon; tono: TonoIcono; titulo: string; ayuda: string; accion?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className={`${TARJETA} p-4`}>
      <div className="mb-3 flex items-center gap-2.5">
        <IconoTile Icono={Icono} tono={tono} tamano="chico" />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold leading-tight text-tinta">{titulo}</h3>
          <p className="text-xs leading-snug text-gris">{ayuda}</p>
        </div>
        {accion && <div className="flex shrink-0 flex-wrap justify-end gap-1.5">{accion}</div>}
      </div>
      {children}
    </section>
  );
}

function Dato({ Icono, etiqueta, valor, destacado = false }: { Icono: Icon; etiqueta: string; valor: string; destacado?: boolean }) {
  return (
    <div className={`px-3 py-2 ${destacado ? "bg-naranjo/[0.07]" : ""}`}>
      <dt className="flex items-center gap-1.5 text-[11px] text-gris">
        <Icono size={13} stroke={1.8} className={destacado ? "text-naranjo" : "text-gris-suave"} />
        {etiqueta}
      </dt>
      <dd className="text-base font-extrabold tabular-nums text-tinta">{valor}</dd>
    </div>
  );
}
