import Link from "next/link";
import { porPartes } from "@/lib/fin/partes";
import { notFound } from "next/navigation";
import { IconArrowLeft, IconTrash } from "@tabler/icons-react";
import { RUTA_FIN, cargarVista, contextoFin, contactosDeProyecto, infoProyecto, RUTA_VENTAS, RUTA_COMPRAS } from "@/lib/fin/datos";
import { eliminarProyectoAction } from "../../acciones-config";
import { clp, clpCorto, fechaCl } from "@/lib/fin/reglas";
import CodigoProyecto from "@/components/fin/CodigoProyecto";
import { etiquetaTipoProyecto } from "@/lib/fin/modelo";
import { TABLA_ESCRITORIO, TARJETA } from "@/lib/estilos";
import { BOTON_MOVIL_SEC, DatosMovil, ListaMovil, PlegableMovil, TarjetaMovil } from "@/components/movil/piezas";
import { Chip, Kpi, Monto, Seccion, TD, TH, TONO_ETAPA, tonoPaso } from "@/components/fin/piezas";
import { BotonAccion, ConVentana } from "@/components/fin/ui";
import { BOTON_SEC, ITEM_MENU } from "@/components/fin/estilos";
import MenuOpciones from "@/components/MenuOpciones";
import FormProyecto from "@/components/fin/FormProyecto";

export const dynamic = "force-dynamic";

const pct = (x: number | null) => (x === null ? "—" : `${(x * 100).toLocaleString("es-CL", { maximumFractionDigits: 1 })}%`);

export default async function ProyectoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [v, ctx] = await Promise.all([cargarVista(), contextoFin()]);
  const p = v.proyectos.find((x) => x.id === id);
  if (!p) notFound();
  const hitos = v.hitos.filter((h) => h.proyectoId === id);
  const compras = v.compras.filter((c) => c.proyectoId === id);
  const movs = porPartes(v.movimientos).filter((m) => m.proyectoId === id);
  const c = p.cifras;
  const eliminable = ctx.usuario.rol === "admin" && !p.esGeneral;
  const formEditar = <FormProyecto p={p} clientes={contactosDeProyecto(v.contrapartes)} tipos={[...new Set(v.proyectos.map((x) => x.tipo))]} />;
  const listos = hitos.filter((h) => h.etapa === "Lista para facturar");
  return (
    <>
    {/* Celular: nombre, vendido y margen arriba; lo que falta; 5 datos; hitos, compras y banco plegados. */}
    <div className="space-y-5 lg:hidden">
      <header className={`${TARJETA} p-4`}>
        <p className="text-xs text-gris">{p.codigo} · {etiquetaTipoProyecto(p.tipo)}</p>
        <h2 className="mt-0.5 text-lg font-bold leading-snug text-tinta">{p.nombre}</h2>
        <div className="mt-2 flex items-end justify-between gap-3">
          <p className="font-condensed text-[2.1rem] font-bold leading-none tabular-nums text-tinta">{clpCorto(c.vendido)}</p>
          <p className="text-right text-sm">
            <span className={`block font-semibold ${p.estado === "activo" ? "text-ok" : "text-gris"}`}>{p.estado === "activo" ? "Activo" : "Cerrado"}</span>
            <span className={`font-bold tabular-nums ${(c.margenPct ?? 1) < 0.2 ? "text-alerta" : "text-ok"}`}>Margen {pct(c.margenPct)}</span>
          </p>
        </div>
      </header>
      {listos.length > 0 && (
        <ListaMovil>
          {listos.map((h) => (
            <TarjetaMovil key={h.id} href={`${RUTA_VENTAS}/hito/${h.id}`} titulo={`Facturar ${h.codigo}`} derecha={<Monto valor={h.neto} />} estado={<span className="text-naranjo">Listo</span>} meta={h.periodo ?? h.descripcion} />
          ))}
        </ListaMovil>
      )}
      <div className="flex items-center gap-2">
        <ConVentana boton="Editar" titulo={`Editar ${p.nombre}`} className={`${BOTON_MOVIL_SEC} min-w-0 flex-1`}>{formEditar}</ConVentana>
        {eliminable && (
          <MenuOpciones className="shrink-0 [&>button]:min-h-12">
            <BotonAccion accion={eliminarProyectoAction.bind(null, id)} motivo="¿Por qué se elimina este proyecto?" titulo="Eliminar el proyecto (solo administrador, solo si está vacío)" volverA={`${RUTA_FIN}/proyectos`} className={`${ITEM_MENU} text-alerta`}>
              <IconTrash size={15} /> Eliminar proyecto
            </BotonAccion>
          </MenuOpciones>
        )}
      </div>
      <DatosMovil
        filas={[
          ["Cliente", p.esGeneral ? "Interno" : p.mandanteId ? v.nombreDe.get(p.mandanteId) ?? "—" : "Sin contacto"],
          ["Por facturar", clp(c.porFacturar)],
          ["Por cobrar", clp(c.porCobrar)],
          ["Comprometido", clp(c.comprometido)],
          ["Presupuesto disponible", c.disponible === null ? "Sin presupuesto" : <span key="d" className={c.disponible < 0 ? "text-alerta" : ""}>{clp(c.disponible)}</span>],
          ["Fechas", p.fechaInicio ? `${fechaCl(p.fechaInicio)} → ${fechaCl(p.fechaTermino)}` : null],
        ]}
      />
      <div className="space-y-2.5">
        <PlegableMovil titulo="Hitos" resumen={`${hitos.length}`}>
          <ListaMovil vacio="Sin hitos.">
            {hitos.map((h) => (
              <TarjetaMovil key={h.id} href={`${RUTA_VENTAS}/hito/${h.id}`} titulo={h.periodo ?? h.descripcion} derecha={<Monto valor={h.neto} />} estado={h.etapa} meta={h.factura ? `N° ${h.factura.folio} · saldo ${clp(h.saldo ?? 0)}` : h.codigo} />
            ))}
          </ListaMovil>
        </PlegableMovil>
        <PlegableMovil titulo="Compras" resumen={`${compras.length}`}>
          <ListaMovil vacio="Sin compras.">
            {compras.map((x) => (
              <TarjetaMovil key={x.id} href={`${RUTA_COMPRAS}?q=${x.codigo}`} titulo={x.proveedorNombre ?? x.codigo} derecha={<Monto valor={x.comprometidoNeto} />} meta={`${x.codigo} · ${x.paso}`} />
            ))}
          </ListaMovil>
        </PlegableMovil>
        {movs.length > 0 && (
          <PlegableMovil titulo="Banco y tarjeta" resumen={`${movs.length}`}>
            <ListaMovil>
              {movs.map((m) => (
                <TarjetaMovil key={m.id} titulo={m.glosa} derecha={<Monto valor={m.monto} />} meta={fechaCl(m.fecha)} />
              ))}
            </ListaMovil>
          </PlegableMovil>
        )}
        {p.descripcion && <PlegableMovil titulo="Descripción"><p className="text-sm text-tinta">{p.descripcion}</p></PlegableMovil>}
      </div>
    </div>

    <div className="space-y-6 max-lg:hidden">
      <Link href={`${RUTA_FIN}/proyectos`} className="inline-flex items-center gap-1.5 text-xs font-semibold text-gris hover:text-naranjo max-lg:min-h-11"><IconArrowLeft size={14} /> Proyectos</Link>
      <header className={`${TARJETA} flex flex-wrap items-start gap-4 p-5 max-lg:gap-3 max-lg:p-4`}>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-gris">{p.esGeneral ? p.codigo : <CodigoProyecto info={infoProyecto(p, v.contrapartes)} />} <span>{etiquetaTipoProyecto(p.tipo)} · {p.estado}</span></p>
          <h2 className="text-lg font-extrabold text-tinta">{p.nombre}</h2>
          <p className="text-sm text-gris">{p.esGeneral ? "Interno" : p.mandanteId ? `${v.nombreDe.get(p.mandanteId) ?? ""}${(() => { const m = contactosDeProyecto(v.contrapartes).find((c) => c.id === p.mandanteId)?.mandantes ?? []; return m.length ? ` · Mandante: ${m.join(", ")}` : ""; })()}` : "Sin contacto"}{p.fechaInicio ? ` · ${fechaCl(p.fechaInicio)} → ${fechaCl(p.fechaTermino)}` : ""}</p>
          {p.descripcion && <p className="mt-1 text-sm text-tinta">{p.descripcion}</p>}
        </div>
        {/* Solo el administrador del sistema, y solo un proyecto vacío (la acción lo vuelve a exigir). */}
        {ctx.usuario.rol === "admin" && !p.esGeneral && (
          <BotonAccion accion={eliminarProyectoAction.bind(null, id)} motivo="¿Por qué se elimina este proyecto?" titulo="Eliminar el proyecto (solo administrador, solo si está vacío)" volverA={`${RUTA_FIN}/proyectos`} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/[0.06] px-3 py-2 text-xs font-semibold text-alerta transition hover:bg-rose-500/[0.12] disabled:opacity-50 max-lg:hidden">
            <IconTrash size={14} /> Eliminar proyecto
          </BotonAccion>
        )}
        {/* Celular: «Editar» a lo ancho y eliminar en «Opciones». */}
        <ConVentana boton="Editar" titulo={`Editar ${p.nombre}`} className={`${BOTON_SEC} max-lg:min-h-11 max-lg:flex-1`}>{formEditar}</ConVentana>
      </header>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Kpi etiqueta="Vendido" valor={clpCorto(c.vendido)} />
        <Kpi etiqueta="Facturado" valor={clpCorto(c.facturado)} />
        <Kpi etiqueta="Por facturar" valor={clpCorto(c.porFacturar)} />
        <Kpi etiqueta="Por cobrar" valor={clpCorto(c.porCobrar)} />
        <Kpi etiqueta="Comprometido" valor={clpCorto(c.comprometido)} />
        <Kpi etiqueta="Presupuesto disponible" valor={c.disponible === null ? "—" : clpCorto(c.disponible)} detalle={c.disponible === null ? "sin presupuesto (Editar)" : undefined} tono={c.disponible !== null && c.disponible < 0 ? "text-alerta" : "text-tinta"} />
        <Kpi etiqueta="Margen" valor={pct(c.margenPct)} detalle={clp(c.margen)} tono={(c.margenPct ?? 1) < 0.2 ? "text-alerta" : "text-ok"} ayuda="Vendido − compras comprometidas (sin mano de obra propia aún)" />
      </div>
      <Seccion titulo={`Hitos (${hitos.length})`}>
        <div className={`${TABLA_ESCRITORIO} overflow-x-auto rounded-xl border border-borde bg-superficie`}>
          <table className="w-full min-w-[44rem] text-sm">
            <thead><tr className="border-b border-borde"><th className={TH}>Hito</th><th className={TH}>Etapa</th><th className={`${TH} text-right`}>Neto</th><th className={TH}>Factura</th><th className={`${TH} text-right`}>Saldo</th></tr></thead>
            <tbody className="divide-y divide-borde">{hitos.map((h) => <tr key={h.id}><td className={TD}><Link href={`${RUTA_VENTAS}/hito/${h.id}`} className="font-semibold hover:text-naranjo">{h.codigo} · {h.periodo ?? h.descripcion}</Link></td><td className={TD}><Chip texto={h.etapa} tono={TONO_ETAPA[h.etapa]} /></td><td className={`${TD} text-right`}><Monto valor={h.neto} /></td><td className={`${TD} text-xs`}>{h.factura ? `N° ${h.factura.folio}` : "—"}</td><td className={`${TD} text-right`}><Monto valor={h.saldo} /></td></tr>)}</tbody>
          </table>
          {hitos.length === 0 && <p className="p-6 text-center text-xs text-gris">Sin hitos.</p>}
        </div>
      </Seccion>
      <Seccion titulo={`Compras (${compras.length})`}>
        <div className={`${TABLA_ESCRITORIO} overflow-x-auto rounded-xl border border-borde bg-superficie`}>
          <table className="w-full min-w-[44rem] text-sm">
            <thead><tr className="border-b border-borde"><th className={TH}>Compra</th><th className={TH}>Siguiente paso</th><th className={TH}>Proveedor</th><th className={`${TH} text-right`}>Comprometido</th></tr></thead>
            <tbody className="divide-y divide-borde">{compras.map((x) => <tr key={x.id}><td className={TD}><Link href={`${RUTA_COMPRAS}?q=${x.codigo}`} className="font-semibold hover:text-naranjo">{x.codigo}</Link> · {x.descripcion}</td><td className={TD}><Chip texto={x.paso} tono={tonoPaso(x.paso)} /></td><td className={`${TD} max-w-[12rem] truncate`}>{x.proveedorNombre ?? "—"}</td><td className={`${TD} text-right`}><Monto valor={x.comprometidoNeto} /></td></tr>)}</tbody>
          </table>
          {compras.length === 0 && <p className="p-6 text-center text-xs text-gris">Sin compras.</p>}
        </div>
      </Seccion>
      {movs.length > 0 && (
        <Seccion titulo={`Movimientos del banco y tarjeta (${movs.length})`}>
          <ul className={`${TARJETA} divide-y divide-borde text-sm`}>{movs.map((m) => <li key={m.id} className="flex gap-3 px-4 py-2 max-lg:gap-2 max-lg:px-3"><span className="w-20 text-xs text-gris max-lg:w-auto max-lg:shrink-0">{fechaCl(m.fecha)}</span><span className="flex-1 truncate max-lg:min-w-0">{m.glosa}</span><span className="text-xs text-gris max-lg:hidden">{m.categoriaNombre}{m.subcategoriaNombre ? ` › ${m.subcategoriaNombre}` : ""}</span><Monto valor={m.monto} /></li>)}</ul>
        </Seccion>
      )}
    </div>
    </>
  );
}
