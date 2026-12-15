import Link from "next/link";
import { notFound } from "next/navigation";
import { IconArrowLeft, IconFileText, IconFolder, IconLink, IconPhone, IconTrash, IconX } from "@tabler/icons-react";
import { RUTA_LEADS, adjuntosDe, cargarComercial, cargarVistaLeads, contextoLeads } from "@/lib/fin/datos";
import { clp, fechaCl } from "@/lib/fin/reglas";
import { ETAPAS_OPORTUNIDAD, ETIQUETA_ESTADO_COTIZACION } from "@/lib/fin/modelo";
import { TARJETA } from "@/lib/estilos";
import { Chip } from "@/components/fin/piezas";
import { FormLead, HistorialLead } from "@/components/leads/FormLead";
import { ListaDocumentacion } from "@/components/leads/Documentacion";
import SubirDocumentacion from "@/components/leads/SubirDocumentacion";
import { BotonAccion, Campo, ConVentana, FormAccion } from "@/components/fin/ui";
import { BOTON_SEC, CAMPO, ITEM_MENU } from "@/components/fin/estilos";
import MenuOpciones from "@/components/MenuOpciones";
import { BOTON_MOVIL, DatosMovil, ListaMovil, PlegableMovil, TarjetaMovil } from "@/components/movil/piezas";
import { Palabra } from "@/components/leads/piezas-movil";
import { asignarCotizacionALeadAction, eliminarOportunidadAction, quitarCotizacionDeLeadAction } from "../acciones";

const cerradaSinCotizar = (etapa: string) => etapa === "perdida";

export const dynamic = "force-dynamic";

/** Un lead en su propia página (como la cotización): datos editables y su documentación. */
export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [ctx, v, com] = await Promise.all([contextoLeads(), cargarVistaLeads(), cargarComercial()]);
  const o = com.oportunidades.find((x) => x.id === id);
  if (!o) notFound();
  const adjuntos = await adjuntosDe("oportunidad", id);
  const clientes = v.contrapartes.map((c) => ({ id: c.id, nombre: c.nombre, rut: c.rut }));
  const cliente = o.clienteId ? v.nombreDe.get(o.clienteId) : null;
  const delLead = com.cotizaciones.filter((x) => x.oportunidadId === id);
  // Para asignar: las que no están en este lead y siguen vigentes; primero las que no tienen lead.
  const candidatas = com.cotizaciones
    .filter((x) => x.oportunidadId !== id && !["reemplazada", "anulada"].includes(x.estado))
    .sort((a, b) => Number(Boolean(a.oportunidadId)) - Number(Boolean(b.oportunidadId)) || b.numero.localeCompare(a.numero));
  const etapa = (ETAPAS_OPORTUNIDAD as readonly { clave: string; etiqueta: string }[]).find((e) => e.clave === o.etapa)?.etiqueta ?? o.etapa;
  const abierto = !["ganada", "perdida"].includes(o.etapa);
  const atrasado = abierto && Boolean(o.proximoPasoFecha && o.proximoPasoFecha < v.hoy);
  const tel = o.contactoTelefono?.replace(/[^\d+]/g, "");
  const destino = `Gestión financiera / ${ctx.empresa.nombre} / Ventas / ${cliente ?? "Sin cliente"}`;
  // La ventana para asignar una cotización: la misma en el celular («Opciones») y en el escritorio.
  const asignar = (className: string) => (
    <ConVentana boton={<><IconLink size={14} /> Asignar cotización</>} titulo={`Asignar una cotización a ${o.codigo}`} descripcion="Elige una cotización que ya existe. No cambia sus hitos ni sus montos." ancho="max-w-xl" className={className}>
      {candidatas.length === 0 ? <p className="text-sm text-gris">No hay otras cotizaciones vigentes.</p> : (
        <FormAccion accion={asignarCotizacionALeadAction.bind(null, id)} textoBoton="Asignar">
          <Campo etiqueta="Cotización">
            <select name="cotizacionId" required defaultValue="" className={CAMPO}>
              <option value="" disabled>Elige una…</option>
              {candidatas.map((x) => <option key={x.id} value={x.id}>{x.numero}{x.version > 1 ? ` V${x.version}` : ""} · {x.titulo} · {clp(x.total)} · {ETIQUETA_ESTADO_COTIZACION[x.estado]}{x.oportunidadId ? ` · ya está en ${com.oportunidades.find((p) => p.id === x.oportunidadId)?.codigo ?? "otro lead"}` : " · sin lead"}</option>)}
            </select>
          </Campo>
        </FormAccion>
      )}
    </ConVentana>
  );

  return (
    <>
    {/* ── Celular: quién y cuánto, qué sigue, los datos clave y lo demás plegado ── */}
    <div className="space-y-5 lg:hidden">
      <header className={`${TARJETA} p-4`}>
        <p className="text-xs font-semibold">
          {o.etapa === "ganada" ? <Palabra texto="Ganado" tono="ok" /> : o.etapa === "perdida" ? <Palabra texto="Perdido" tono="alerta" /> : <Palabra texto={etapa} tono="info" />}
          <span className="text-gris"> · {o.codigo}</span>
        </p>
        <h2 className="mt-1 text-lg font-bold leading-snug text-tinta [overflow-wrap:anywhere]">{o.nombre}</h2>
        <p className="text-sm text-gris">{cliente ?? "Sin cliente"}</p>
        <p className="mt-2 font-condensed text-[2rem] font-bold leading-none tabular-nums text-tinta">{clp(o.montoEstimado)}</p>
      </header>

      {abierto && o.proximoPaso && (
        <section className={`rounded-xl border p-4 ${atrasado ? "border-rose-500/30 bg-rose-500/[0.06]" : "border-borde bg-superficie"}`}>
          <p className={`text-xs font-semibold uppercase tracking-wide ${atrasado ? "text-alerta" : "text-gris"}`}>{atrasado ? "Atrasado" : "Lo que sigue"}</p>
          <p className="mt-1 text-[15px] font-semibold text-tinta">{o.proximoPaso}</p>
          {o.proximoPasoFecha && <p className="text-xs text-gris">{fechaCl(o.proximoPasoFecha)}</p>}
        </section>
      )}

      <div className="flex items-center gap-2">
        {abierto && delLead.length === 0
          ? <Link href={`/leads/cotizaciones/nueva?oportunidad=${id}`} className={BOTON_MOVIL}><IconFileText size={18} /> Crear cotización</Link>
          : tel
            ? <a href={`tel:${tel}`} className={BOTON_MOVIL}><IconPhone size={18} /> Llamar{o.contactoNombre ? ` a ${o.contactoNombre.split(" ")[0]}` : ""}</a>
            : <SubirDocumentacion entidadTipo="oportunidad" entidadId={id} destino={destino} className={BOTON_MOVIL} />}
        <MenuOpciones className="shrink-0">
          {abierto && delLead.length > 0 && <Link href={`/leads/cotizaciones/nueva?oportunidad=${id}`} className={ITEM_MENU}><IconFileText size={15} className="text-gris" /> Crear cotización</Link>}
          {abierto && delLead.length === 0 && tel && <a href={`tel:${tel}`} className={ITEM_MENU}><IconPhone size={15} className="text-gris" /> Llamar</a>}
          {(tel || (abierto && delLead.length === 0)) && <SubirDocumentacion entidadTipo="oportunidad" entidadId={id} destino={destino} className={ITEM_MENU} />}
          {asignar(ITEM_MENU)}
          {o.proyectoId && <Link href={`/gestion-financiera/proyectos/${o.proyectoId}`} className={ITEM_MENU}><IconFolder size={15} className="text-gris" /> Ver proyecto</Link>}
          {ctx.usuario.rol === "admin" && (
            <BotonAccion accion={eliminarOportunidadAction.bind(null, o.id)} volverA="/leads?ver=tabla" motivo="¿Por qué se elimina este lead?" titulo="Eliminar el lead (solo administrador)" className={`${ITEM_MENU} !text-alerta`}>
              <IconTrash size={15} /> Eliminar lead
            </BotonAccion>
          )}
        </MenuOpciones>
      </div>

      <DatosMovil
        filas={[
          ["Contacto", o.contactoNombre],
          ["Teléfono", o.contactoTelefono],
          ["Correo", o.contactoCorreo && <span className="break-all">{o.contactoCorreo}</span>],
          ["Cierre estimado", o.fechaCierre && fechaCl(o.fechaCierre)],
          ["Probabilidad", `${o.probabilidad}%`],
          ["Responsable", o.responsable?.split("@")[0]],
          ["Motivo de pérdida", o.etapa === "perdida" && o.motivoPerdida],
        ]}
      />

      {delLead.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-gris">Cotizaciones</h3>
          <ListaMovil>
            {delLead.map((x) => (
              <TarjetaMovil
                key={x.id}
                href={`/leads/cotizaciones/${x.id}`}
                titulo={x.titulo}
                derecha={clp(x.total)}
                estado={<Palabra texto={ETIQUETA_ESTADO_COTIZACION[x.estado]} tono={x.estado === "aceptada" ? "ok" : x.estado === "enviada" ? "info" : x.estado === "rechazada" ? "alerta" : "gris"} />}
                meta={`${x.numero}${x.version > 1 ? ` V${x.version}` : ""} · ${fechaCl(x.fecha)}`}
              />
            ))}
          </ListaMovil>
        </section>
      )}

      <HistorialLead id={id} />
      <PlegableMovil titulo="Editar datos">
        <FormLead o={o} clientes={clientes} esAdmin={ctx.usuario.rol === "admin"} soloFormulario />
      </PlegableMovil>
      <PlegableMovil titulo="Documentos" resumen={adjuntos.length ? String(adjuntos.length) : "ninguno"}>
        <ListaDocumentacion adjuntos={adjuntos} sinTitulo />
      </PlegableMovil>
    </div>

    <div className="space-y-5 max-lg:hidden">
      <Link href={`${RUTA_LEADS}?ver=tabla`} className="inline-flex items-center gap-1.5 text-xs font-semibold text-gris hover:text-naranjo max-lg:min-h-11"><IconArrowLeft size={14} /> Leads</Link>
      <header className={`${TARJETA} flex flex-wrap items-start gap-4 p-5 max-lg:gap-3 max-lg:p-4`}>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-gris">{o.codigo}</p>
          <h2 className="text-lg font-extrabold text-tinta [overflow-wrap:break-word]">{o.nombre}</h2>
          <p className="text-sm text-gris">{cliente ?? "Sin cliente"}</p>
          <div className="mt-2"><Chip texto={etapa} tono="bg-slate-500/10 text-gris" /></div>
        </div>
        <div className="flex flex-col items-end gap-2 max-lg:w-full max-lg:flex-row max-lg:items-center max-lg:justify-between">
          <p className="font-condensed text-3xl max-lg:text-2xl font-bold tabular-nums text-tinta">{clp(o.montoEstimado)}</p>
          <SubirDocumentacion entidadTipo="oportunidad" entidadId={id} destino={destino} />
        </div>
      </header>

      <section className={`${TARJETA} space-y-3 p-5 max-lg:p-4`}>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex-1 text-sm font-bold text-tinta max-lg:w-full max-lg:flex-none">Cotizaciones de este lead</h3>
          {asignar(`${BOTON_SEC} max-lg:min-h-11 max-lg:flex-1`)}
          {!cerradaSinCotizar(o.etapa) && <Link href={`/leads/cotizaciones/nueva?oportunidad=${id}`} className={`${BOTON_SEC} max-lg:min-h-11 max-lg:flex-1`}>Crear cotización</Link>}
        </div>
        {delLead.length === 0 ? <p className="text-sm text-gris">Todavía no tiene cotizaciones.</p> : (
          <ul className="divide-y divide-borde text-sm">
            {delLead.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <Link href={`/leads/cotizaciones/${x.id}`} className="font-semibold text-naranjo hover:underline">{x.numero}{x.version > 1 ? ` V${x.version}` : ""}</Link>
                <span className="min-w-0 flex-1 truncate text-tinta">{x.titulo}</span>
                <Chip texto={ETIQUETA_ESTADO_COTIZACION[x.estado]} tono={x.estado === "aceptada" ? "bg-emerald-500/12 text-ok" : "bg-slate-500/10 text-gris"} />
                <span className="tabular-nums text-gris">{clp(x.total)} · {fechaCl(x.fecha)}</span>
                <BotonAccion accion={quitarCotizacionDeLeadAction.bind(null, x.id)} confirmar={`¿Sacar ${x.numero} de este lead? La cotización no se borra: queda sin lead.`} titulo="Sacar de este lead" className="grid h-7 w-7 place-items-center rounded-lg text-gris transition hover:bg-slate-500/10 hover:text-alerta max-lg:size-11"><IconX size={14} /></BotonAccion>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className={`${TARJETA} p-5 max-lg:p-4`}>
          <FormLead o={o} clientes={clientes} esAdmin={ctx.usuario.rol === "admin"} />
        </section>
        <ListaDocumentacion adjuntos={adjuntos} />
      </div>
    </div>
    </>
  );
}
