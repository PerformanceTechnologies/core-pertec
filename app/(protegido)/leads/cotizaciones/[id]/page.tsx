import Link from "next/link";
import { notFound } from "next/navigation";
import { IconAlertTriangle, IconArrowLeft, IconBan, IconCheck, IconCopy, IconDownload, IconFileTypePdf, IconSend, IconTargetArrow, IconThumbDown, IconTrash } from "@tabler/icons-react";
import MenuOpciones from "@/components/MenuOpciones";
import { arriendosParaCliente } from "@/lib/fin/arriendos";
import { RUTA_FIN, RUTA_LEADS, adjuntosDe, cargarComercial, cargarVistaLeads, contextoLeads, historialDe, infoProyecto, lineasDeCotizacion, productosInventario, RUTA_VENTAS } from "@/lib/fin/datos";
import { clp, fechaCl } from "@/lib/fin/reglas";
import { ETIQUETA_ESTADO_COTIZACION, ETIQUETA_TIPO_VENTA, lineaNeta } from "@/lib/fin/modelo";
import { TABLA_ESCRITORIO, TARJETA, TARJETA_MOVIL } from "@/lib/estilos";
import { BOTON_MOVIL, DatosMovil, PlegableMovil } from "@/components/movil/piezas";
import { Palabra } from "@/components/leads/piezas-movil";
import { LineaPagoCliente } from "@/components/fin/PagoCliente";

const RELACION = "inline-flex max-w-full items-center gap-1 rounded-md bg-tinta/[0.04] px-2 py-1 text-tinta/85 transition hover:bg-naranjo/10";
import { aceptarCotizacionAction, cambiarEstadoCotizacionAction, nuevaVersionCotizacionAction } from "../../../gestion-financiera/acciones-ventas";
import { Chip, Seccion } from "@/components/fin/piezas";
import { BotonAccion, Campo, ConVentana, FormAccion } from "@/components/fin/ui";
import { BOTON, CAMPO, ITEM_MENU } from "@/components/fin/estilos";
import EditorCotizacion from "@/components/leads/EditorCotizacion";
import EntregaDevolucion from "@/components/fin/EntregaDevolucion";
import { panelDeHito } from "@/lib/fin/arriendo-registros";
import { plantillasDeCondiciones } from "@/lib/fin/plantillas-condiciones";
import { estadoEnlaceCotizacion, ultimoEnlaceDeCotizacion } from "@/lib/fin/cotizacion-enlace";
import EnlaceOc from "@/components/fin/EnlaceOc";
import { BotonEnviarCotizacion } from "@/components/leads/EnviarCotizacion";
import HistorialCotizacion from "@/components/leads/HistorialCotizacion";
import { asignarLeadACotizacionAction, eliminarCotizacionAction, eliminarCotizacionConHitosAction } from "../../acciones";
import { ListaDocumentacion } from "@/components/leads/Documentacion";
import SubirDocumentacion from "@/components/leads/SubirDocumentacion";

export const dynamic = "force-dynamic";

export default async function CotizacionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [v, com, ctx] = await Promise.all([cargarVistaLeads(), cargarComercial(), contextoLeads()]);
  const c = com.cotizaciones.find((x) => x.id === id);
  if (!c) notFound();
  const [lineas, adjuntos, historial, productos, plantillas, enlace, arrendados] = await Promise.all([lineasDeCotizacion(id), adjuntosDe("cotizacion", id), historialDe(ctx.empresa.id, id), productosInventario(), plantillasDeCondiciones(ctx.empresa.id), ultimoEnlaceDeCotizacion(id), arriendosParaCliente(id)]);
  // Las traídas de Odoo (históricas) solo se consultan: sin enviar, aceptar, versionar ni cambiar estado.
  const editable = !c.historica && ["borrador", "enviada"].includes(c.estado);
  const hitos = v.hitos.filter((h) => h.cotizacionId === id);
  // Entrega y devolución de cada hito de arriendo de esta cotización (si falta la migración, se dice qué hacer).
  const paneles = c.tipo === "arriendo" && c.estado === "aceptada"
    ? await Promise.all(hitos.filter((h) => h.tipo === "arriendo" && !h.anulado).map((h) => panelDeHito(h.id).then((p) => ({ id: h.id, p, error: null as string | null })).catch((e) => ({ id: h.id, p: null, error: e instanceof Error ? e.message.replace(/^\[fin\]\s*/, "") : "No se pudo leer la entrega y devolución." }))))
    : [];
  const cliente = c.clienteId ? v.nombreDe.get(c.clienteId) : null;
  // Cómo paga este cliente: a la vista mientras se negocia (plazo, anticipo), no una vez aceptada.
  const pagoCliente = c.clienteId && editable ? v.pagoClientes.get(c.clienteId) ?? null : null;
  // Cotización de una extensión de arriendo: al aceptarla no crea proyecto ni hitos, confirma el hito de la extensión.
  const hitoExtension = c.extensionHitoId ? v.hitos.find((h) => h.id === c.extensionHitoId) ?? null : null;
  const destino = `Gestión financiera / ${ctx.empresa.nombre} / Ventas / ${cliente ?? "Sin cliente"}`;
  // Lo secundario: va en «Opciones», igual en el escritorio y en el celular.
  const opciones = (
    <>
          <a href={`/api/leads/cotizaciones/${id}/pdf`} target="_blank" rel="noopener" className={ITEM_MENU}><IconFileTypePdf size={15} className="text-gris" /> Ver PDF</a>
          <a href={`/api/leads/cotizaciones/${id}/pdf?descargar=1`} className={ITEM_MENU}><IconDownload size={15} className="text-gris" /> Descargar PDF</a>
          {editable && <div data-quedar><EnlaceOc id={id} ruta={`/api/leads/cotizaciones/${id}/enlace`} texto="Copiar enlace de aceptación" className={ITEM_MENU} ayuda="El enlace con que el cliente acepta la cotización o pide modificarla, para mandarlo por otro medio (por correo ya va como botón)" /></div>}
          <SubirDocumentacion entidadTipo="cotizacion" entidadId={id} destino={destino} className={ITEM_MENU} />
          <ConVentana boton={<><IconTargetArrow size={15} className="text-gris" /> {c.oportunidadId ? "Cambiar lead" : "Asignar a un lead"}</>} titulo={`Lead de ${c.numero}`} descripcion="Sirve para ver esta cotización dentro del lead. No cambia hitos ni montos." ancho="max-w-md" className={ITEM_MENU}>
            {(
              <FormAccion accion={asignarLeadACotizacionAction.bind(null, id)} textoBoton="Guardar">
                <Campo etiqueta="Lead"><select name="oportunidadId" defaultValue={c.oportunidadId ?? ""} className={CAMPO}><option value="">Sin lead</option>{com.oportunidades.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nombre}</option>)}</select></Campo>
              </FormAccion>
            )}
          </ConVentana>
          {!c.historica && (c.estado === "borrador" || editable || (c.estado !== "aceptada" && c.estado !== "reemplazada")) && <hr className="my-1 border-borde" />}
          {!c.historica && c.estado === "borrador" && <BotonAccion accion={cambiarEstadoCotizacionAction.bind(null, id, "enviada")} className={ITEM_MENU}><IconSend size={15} className="text-gris" /> Marcar enviada</BotonAccion>}
          {!c.historica && c.estado !== "aceptada" && c.estado !== "reemplazada" && <BotonAccion accion={nuevaVersionCotizacionAction.bind(null, id)} irA={`${RUTA_LEADS}/cotizaciones/`} confirmar="Se crea una nueva versión (V+1) y esta queda reemplazada." className={ITEM_MENU}><IconCopy size={15} className="text-gris" /> Nueva versión</BotonAccion>}
          {editable && <BotonAccion accion={cambiarEstadoCotizacionAction.bind(null, id, "rechazada")} motivo="¿Por qué la rechazó el cliente?" className={ITEM_MENU}><IconThumbDown size={15} className="text-gris" /> Marcar rechazada</BotonAccion>}
          {editable && <BotonAccion accion={cambiarEstadoCotizacionAction.bind(null, id, "anulada")} motivo="¿Por qué se anula?" className={ITEM_MENU}><IconBan size={15} className="text-gris" /> Anular</BotonAccion>}
          {/* Solo el administrador del sistema (la acción lo vuelve a exigir en el servidor). */}
          {ctx.usuario.rol === "admin" && (
            <>
              <hr className="my-1 border-borde" />
              <BotonAccion
                accion={(hitos.length > 0 ? eliminarCotizacionConHitosAction : eliminarCotizacionAction).bind(null, id)}
                motivo={hitos.length > 0 ? `¿Por qué se elimina? Se borrarán también sus ${hitos.length} hito(s) de venta` : "¿Por qué se elimina esta cotización?"}
                titulo="Eliminar (solo administrador)"
                volverA={`${RUTA_LEADS}?ver=cotizaciones`}
                className={`${ITEM_MENU} !text-alerta hover:!bg-rose-500/[0.08]`}
              >
                <IconTrash size={15} /> {hitos.length > 0 ? "Eliminar cotización y sus hitos" : "Eliminar"}
              </BotonAccion>
            </>
          )}
    </>
  );
  // La ventana de aceptar: la misma en el escritorio (botón naranjo) y en el celular (botón a lo ancho u «Opciones»).
  const aceptar = (className: string, boton: React.ReactNode) =>
    c.extensionHitoId ? (
      <ConVentana boton={boton} titulo={`Aceptar ${c.numero}`} descripcion={`Confirma el hito ${hitoExtension?.codigo ?? "de la extensión"}: no crea proyecto ni hitos nuevos.`} ancho="max-w-xl" className={className}>
            {(
              <FormAccion accion={aceptarCotizacionAction.bind(null, id)} textoBoton="Aceptar extensión">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo etiqueta="Fecha de aceptación *"><input name="fechaAceptacion" type="date" required defaultValue={v.hoy} className={CAMPO} /></Campo>
                  <Campo etiqueta="N° de una OC nueva" ayuda={hitoExtension?.ocClienteNumero ? `Vacío = se sigue con la OC ${hitoExtension.ocClienteNumero} del arriendo. Si el cliente emitió otra, escríbela aquí.` : "Vacío = sin OC todavía: es requisito para facturar."}><input name="ocCliente" className={CAMPO} /></Campo>
                </div>
              </FormAccion>
            )}
          </ConVentana>
    ) : (
      <ConVentana boton={boton} titulo={`Aceptar ${c.numero}`} descripcion="Crea el proyecto (si hace falta) y los hitos a facturar, en un solo paso." ancho="max-w-2xl" className={className}>
            {(
              <FormAccion accion={aceptarCotizacionAction.bind(null, id)} textoBoton="Aceptar y generar hitos">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo etiqueta="Fecha de aceptación *"><input name="fechaAceptacion" type="date" required defaultValue={v.hoy} className={CAMPO} /></Campo>
                  <Campo etiqueta="N° OC del cliente" ayuda="Vacío = camino «sin OC»: llegará después y es requisito para facturar"><input name="ocCliente" className={CAMPO} /></Campo>
                </div>
                {!c.proyectoId && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Campo etiqueta="Proyecto">
                      <select name="proyectoId" className={CAMPO} defaultValue=""><option value="">Crear uno nuevo</option>{v.proyectos.filter((p) => p.estado === "activo" && !p.esGeneral).map((p) => { const i = infoProyecto(p, v.contrapartes); return <option key={p.id} value={p.id} title={i.datos.map((d) => `${d.etiqueta}: ${d.valor}`).join("\n")}>{i.codigo} · {p.nombre}</option>; })}</select>
                    </Campo>
                    <Campo etiqueta="Nombre del proyecto nuevo"><input name="nombreProyecto" defaultValue={c.titulo} className={CAMPO} /></Campo>
                    <Campo etiqueta="Tipo de proyecto"><select name="tipoProyecto" defaultValue={c.tipo === "arriendo" ? "arriendo" : c.tipo === "venta" ? "venta" : "contrato"} className={CAMPO}><option value="contrato">Contrato</option><option value="spot">Spot</option><option value="arriendo">Arriendo</option><option value="venta">Venta</option></select></Campo>
                  </div>
                )}
                <fieldset className="space-y-2 rounded-xl border border-borde p-3">
                  <legend className="px-1 text-xs font-semibold text-gris">¿Cómo se factura?</legend>
                  <label className="flex items-center gap-2 text-sm"><input type="radio" name="modo" value="unica" defaultChecked={c.tipo !== "arriendo" || c.arriendoUnidad === "dia"} /> Un solo hito («Única»)</label>
                  <label className="flex flex-wrap items-center gap-2 text-sm"><input type="radio" name="modo" value="partes" /> En <input name="partes" defaultValue={3} className="w-14 rounded border border-borde px-1.5 py-0.5 text-center" /> hitos iguales</label>
                  <label className="flex flex-wrap items-center gap-2 text-sm"><input type="radio" name="modo" value="mensual" defaultChecked={c.tipo === "arriendo" && c.arriendoUnidad !== "dia"} /> {c.tipo === "arriendo" ? "Un hito por mes de arriendo" : "EDP mensuales"} del <input name="desde" type="date" defaultValue={v.hoy} className="rounded border border-borde px-1.5 py-0.5" /> al <input name="hasta" type="date" className="rounded border border-borde px-1.5 py-0.5" /></label>
                  <label className="ml-6 flex items-center gap-2 text-xs text-gris">Monto por mes (opcional; vacío = repartir el neto) <input name="montoMensual" className="w-32 rounded border border-borde px-1.5 py-0.5" /></label>
                </fieldset>
                <p className="text-[11px] text-gris">Adjunta la evidencia de aceptación (correo o firma del cliente) en «Documentación» después de aceptar.</p>
              </FormAccion>
            )}
          </ConVentana>
    );

  const vence = new Date(Date.parse(`${c.fecha}T12:00:00Z`) + c.validezDias * 86_400_000).toISOString().slice(0, 10);
  const vencida = !c.historica && c.estado === "enviada" && vence < v.hoy;
  const correos = c.enviadaA ? c.enviadaA.split(/[,;]\s*/).filter(Boolean) : [];
  const lead = c.oportunidadId ? com.oportunidades.find((o) => o.id === c.oportunidadId) : null;
  const proyecto = c.proyectoId ? v.proyectos.find((p) => p.id === c.proyectoId) : null;
  // Celular: la acción que toca según el estado; la otra (si hay), al menú.
  const principalMovil =
    editable && (c.extensionHitoId || c.estado === "enviada") ? aceptar(BOTON_MOVIL, <><IconCheck size={18} /> {c.extensionHitoId ? "Aceptar extensión" : "Aceptar cotización"}</>)
    : c.historica ? null
    : c.estado === "borrador" ? <BotonEnviarCotizacion id={id} texto="Enviar al cliente" className={BOTON_MOVIL} />
    : c.estado === "aceptada" ? <BotonEnviarCotizacion id={id} texto="Enviar copia" className={BOTON_MOVIL} />
    : null;
  const extraMovil =
    !c.historica && c.estado === "borrador" && !c.extensionHitoId ? aceptar(ITEM_MENU, <><IconCheck size={15} className="text-gris" /> Aceptar cotización</>)
    : editable ? <BotonEnviarCotizacion id={id} texto={c.enviadaEn ? "Reenviar por correo" : "Enviar por correo"} className={ITEM_MENU} />
    : null;

  return (
    <>
    {/* ── Celular: qué es, cuánto y en qué está; la acción que sigue; los datos; lo demás plegado ── */}
    <div className="space-y-5 lg:hidden">
      <header className={`${TARJETA} p-4`}>
        <p className="text-xs font-semibold">
          <Palabra texto={vencida ? "Vencida" : ETIQUETA_ESTADO_COTIZACION[c.estado]} tono={vencida ? "aviso" : c.estado === "aceptada" ? "ok" : c.estado === "enviada" ? "info" : c.estado === "rechazada" ? "alerta" : "gris"} />
          <span className="text-gris"> · {c.numero}{c.version > 1 ? ` V${c.version}` : ""}{c.historica ? " · histórica (Odoo)" : ""}</span>
        </p>
        <h2 className="mt-1 text-lg font-bold leading-snug text-tinta [overflow-wrap:anywhere]">{c.titulo}</h2>
        <p className="text-sm text-gris">{cliente ?? "Sin cliente"}</p>
        {pagoCliente && c.clienteId && <div className="mt-1"><LineaPagoCliente pago={pagoCliente} clienteId={c.clienteId} /></div>}
        <p className="mt-2 font-condensed text-[2rem] font-bold leading-none tabular-nums text-tinta">{clp(c.total)}</p>
        <p className="mt-1 text-xs text-gris">neto {clp(c.neto)} + IVA</p>
      </header>
      {enlace && estadoEnlaceCotizacion(enlace) === "vigente" && !enlace.respuesta && c.enviadaEn && (
        <p className="text-sm text-gris">{enlace.vistoEn ? "El cliente ya la abrió, aún sin responder." : "El cliente aún no abre el enlace."}</p>
      )}
      <div className="flex items-center gap-2">
        {principalMovil}
        <MenuOpciones className={principalMovil ? "shrink-0" : "w-full"}>
          {extraMovil}
          {opciones}
        </MenuOpciones>
      </div>
      <DatosMovil
        filas={[
          ["Tipo", ETIQUETA_TIPO_VENTA[c.tipo]],
          ["Fecha", fechaCl(c.fecha)],
          [c.estado === "aceptada" ? "Aceptada" : c.historica ? "Fecha" : "Vence", c.estado === "aceptada" ? fechaCl(c.fechaAceptacion) : c.historica ? fechaCl(c.fecha) : <span className={vencida ? "text-aviso" : ""}>{fechaCl(vence)}</span>],
          ["Enviada a", correos.length > 0 && <span className="break-all">{correos[0]}{correos.length > 1 ? ` y ${correos.length - 1} más` : ""}</span>],
          ["Lead", lead && <Link href={`${RUTA_LEADS}/${lead.id}`} className="text-naranjo">{lead.codigo}</Link>],
          ["Proyecto", proyecto && <Link href={`${RUTA_FIN}/proyectos/${proyecto.id}`} className="text-naranjo">{infoProyecto(proyecto, v.contrapartes).codigo}</Link>],
          ["Hitos", hitos.length > 0 && <Link href={RUTA_VENTAS} className="text-naranjo">{hitos.length}</Link>],
          ["Motivo", c.motivo],
        ]}
      />
    </div>

    <div className="space-y-5">
      <Link href={`${RUTA_LEADS}?ver=cotizaciones`} className="inline-flex items-center gap-1.5 text-xs font-semibold text-gris hover:text-naranjo max-lg:hidden"><IconArrowLeft size={14} /> Cotizaciones</Link>
      <section className={`${TARJETA} max-lg:hidden`}>
      <header className="flex flex-wrap items-start gap-x-4 gap-y-3 p-4 sm:p-5">
        <div className="min-w-[min(100%,16rem)] flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-gris">{c.numero}{c.version > 1 ? ` · versión ${c.version}` : ""} · {ETIQUETA_TIPO_VENTA[c.tipo]}</p>
          <h2 className="text-lg font-extrabold text-tinta">{c.titulo}</h2>
          <p className="text-sm text-gris">{cliente ?? "Sin cliente"} · {fechaCl(c.fecha)}{c.historica ? "" : ` · válida ${c.validezDias} días`}{c.fechaAceptacion ? ` · aceptada el ${fechaCl(c.fechaAceptacion)}` : ""}</p>
          {pagoCliente && c.clienteId && <div className="mt-1"><LineaPagoCliente pago={pagoCliente} clienteId={c.clienteId} /></div>}
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
            <Chip texto={ETIQUETA_ESTADO_COTIZACION[c.estado]} tono={c.estado === "aceptada" ? "bg-emerald-500/12 text-ok" : "bg-slate-500/10 text-gris"} />
            {c.historica && <Chip texto="Histórica (Odoo) · solo consulta" tono="bg-slate-500/10 text-gris" />}
            {c.enviadaA && (() => {
              const correos = c.enviadaA.split(/[,;]\s*/).filter(Boolean);
              return <span className="text-xs text-gris" title={correos.join("\n")}>Enviada{c.enviadaEn ? ` el ${new Date(c.enviadaEn).toLocaleDateString("es-CL", { timeZone: "America/Santiago" })}` : ""} a {correos[0]}{correos.length > 1 ? ` y ${correos.length - 1} más` : ""}</span>;
            })()}
            {c.motivo && <span className="text-xs text-gris">Motivo: {c.motivo}</span>}
          </div>
          {enlace && estadoEnlaceCotizacion(enlace) === "vigente" && !enlace.respuesta && (
            <p className="mt-1 text-xs text-gris">Enlace de aceptación: {enlace.vistoEn ? `el cliente lo abrió el ${new Date(enlace.vistoEn).toLocaleString("es-CL", { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short" })}, aún sin responder` : "el cliente aún no lo abre"}.</p>
          )}
        </div>
        <div className="sm:text-right">
          <p className="font-condensed text-3xl font-bold tabular-nums text-tinta max-lg:text-2xl">{clp(c.total)}</p>
          <p className="text-xs text-gris">neto {clp(c.neto)} · IVA {clp(c.iva)}</p>
        </div>
      </header>
        {/* Con qué se relaciona: lead, proyecto, hitos (todo con el mismo estilo). */}
        {(c.oportunidadId || hitos.length > 0 || c.proyectoId || hitoExtension) && (
          <div className="flex flex-wrap gap-1.5 border-t border-borde px-4 py-2.5 text-xs sm:px-5">
            {c.oportunidadId && <Link href={`${RUTA_LEADS}/${c.oportunidadId}`} className={RELACION}><span className="text-gris">Lead</span> <span className="truncate">{com.oportunidades.find((o) => o.id === c.oportunidadId)?.nombre}</span></Link>}
            {c.proyectoId && (() => { const pr = v.proyectos.find((p) => p.id === c.proyectoId); return pr ? <Link href={`${RUTA_FIN}/proyectos/${c.proyectoId}`} className={RELACION}><span className="text-gris">Proyecto</span> <span className="font-mono font-semibold">{infoProyecto(pr, v.contrapartes).codigo}</span></Link> : null; })()}
            {hitoExtension && <Link href={`/finanzas/ventas/hito/${hitoExtension.id}`} className={RELACION}><span className="text-gris">Extiende</span> hito {hitoExtension.codigo}{hitoExtension.ocClienteNumero ? ` · OC ${hitoExtension.ocClienteNumero}` : ""}</Link>}
            {hitos.length > 0 && <Link href={`${RUTA_VENTAS}`} className={RELACION}><span className="text-gris">{hitos.length === 1 ? "Hito" : `${hitos.length} hitos`}</span> {hitos.map((h) => h.codigo).join(", ")}</Link>}
          </div>
        )}
        {/* Acciones: a la vista solo lo principal (naranjo); lo demás, en «Opciones». */}
        <div className="flex items-center gap-2 border-t border-borde px-4 py-3 sm:px-5">
        {editable && aceptar(`${BOTON} max-lg:min-h-11 max-sm:flex-1`, <><IconCheck size={15} /> Aceptar<span className="max-sm:hidden"> {c.extensionHitoId ? "extensión" : "cotización"}</span></>)}
        {editable && <BotonEnviarCotizacion id={id} texto={<>{c.enviadaEn ? "Reenviar" : "Enviar"}<span className="max-sm:hidden"> por correo</span></>} className={`${BOTON} max-lg:min-h-11 max-sm:flex-1`} />}
        {!c.historica && c.estado === "aceptada" && <BotonEnviarCotizacion id={id} texto={<>Enviar copia<span className="max-sm:hidden"> por correo</span></>} className={`${BOTON} max-lg:min-h-11 max-sm:flex-1`} />}
        <MenuOpciones className="ml-auto shrink-0">
          {opciones}
        </MenuOpciones>
        </div>
      </section>


      {/* El enlace con que el cliente acepta o pide modificar (va como botón en el correo; aquí, para copiarlo) y su estado. */}
      {enlace?.respuesta && (
        <div className="space-y-2">
          {enlace && (() => {
            const cuando = (iso: string) => new Date(iso).toLocaleString("es-CL", { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short" });
            if (enlace.respuesta === "modificacion")
              return (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/[0.08] px-4 py-3 text-sm">
                  <p className="font-semibold text-tinta">{enlace.respuestaNombre} pidió modificar la cotización <span className="font-normal text-gris">· {cuando(enlace.respondidoEn!)}</span></p>
                  {enlace.respuestaComentario && <p className="mt-1 whitespace-pre-line text-tinta/80">«{enlace.respuestaComentario}»</p>}
                  <p className="mt-1 text-xs text-gris">Corrígela o crea una nueva versión y vuelve a enviarla: el cliente recibe un enlace nuevo.</p>
                </div>
              );
            if (enlace.respuesta === "aceptada")
              return <p className="rounded-xl bg-emerald-500/[0.08] px-4 py-2.5 text-sm text-tinta"><strong>{enlace.respuestaNombre}</strong> aceptó la cotización desde el enlace · {cuando(enlace.respondidoEn!)}{enlace.respuestaOc ? ` · OC ${enlace.respuestaOc}` : ""}{enlace.respuestaComentario ? ` · «${enlace.respuestaComentario}»` : ""}</p>;
            return null;
          })()}
        </div>
      )}

      {editable ? (
        <EditorCotizacion
          inicial={{ id, titulo: c.titulo, clienteId: c.clienteId, oportunidadId: c.oportunidadId, proyectoId: c.proyectoId, tipo: c.tipo, fecha: c.fecha, validezDias: c.validezDias, condicionPagoDias: c.condicionPagoDias, requiereOc: c.requiereOc, requiereEdp: c.requiereEdp, requiereHes: c.requiereHes, notas: c.notas, condicionesGenerales: c.condicionesGenerales, atencion: c.atencion, correoAtencion: c.correoAtencion, plazoEntrega: c.plazoEntrega, formaPago: c.formaPago, descuentoGeneralTipo: c.descuentoGeneralTipo, descuentoGeneralValor: c.descuentoGeneralValor, incluirDatosPago: c.incluirDatosPago, arriendoUnidad: c.arriendoUnidad, lineas }}
          clientes={v.contrapartes.map((x) => ({ id: x.id, nombre: x.nombre, rut: x.rut }))}
          perfiles={Object.fromEntries([...v.perfiles.values()].map((p) => [p.contactoId, { condicion: p.condicionVentaDias, oc: p.requiereOc, edp: p.requiereEdp, hes: p.requiereHes }]))}
          productos={productos}
          arrendados={arrendados}
          proyectos={v.proyectos.filter((p) => p.estado === "activo" && !p.esGeneral).map((p) => ({ id: p.id, nombre: p.nombre, info: infoProyecto(p, v.contrapartes) }))}
          oportunidades={com.oportunidades.map((o) => ({ id: o.id, nombre: o.nombre }))}
          tasaIva={v.p.tasaIva}
          proyectoGeneralId={v.proyectos.find((p) => p.esGeneral)?.id ?? null}
          plantillas={plantillas}
          yo={{ correo: ctx.usuario.correo, admin: ctx.usuario.rol === "admin" }}
        />
      ) : (
        <>
        {/* Celular: el detalle, plegado (solo lectura). */}
        <PlegableMovil titulo="Detalle" resumen={`${lineas.length} ${lineas.length === 1 ? "línea" : "líneas"}`}>
        <ul className="space-y-2.5">
          {lineas.map((l, i) => (
            <li key={i} className={TARJETA_MOVIL}>
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 break-words font-semibold text-tinta">{l.descripcion}{l.exento ? " (exento)" : ""}</p>
                <span className="shrink-0 font-bold tabular-nums text-tinta">{clp(lineaNeta(l))}</span>
              </div>
              <p className="mt-0.5 text-xs text-gris">{l.cantidad} {l.unidad}{l.meses ? ` × ${l.meses} ${c.arriendoUnidad === "dia" ? (l.meses === 1 ? "día" : "días") : l.meses === 1 ? "mes" : "meses"}` : ""} · {clp(l.precioUnitario)} c/u</p>
            </li>
          ))}
        </ul>
        </PlegableMovil>
        <div className={`${TARJETA} ${TABLA_ESCRITORIO} overflow-x-auto`}>
          <table className="w-full min-w-[40rem] text-sm">
            <thead><tr className="border-b border-borde text-left text-[11px] font-semibold uppercase tracking-wide text-gris"><th className="px-4 py-2.5">Descripción</th><th className="px-3 py-2.5 text-right">Cantidad</th><th className="px-3 py-2.5 text-right">Precio</th><th className="px-4 py-2.5 text-right">Neto</th></tr></thead>
            <tbody className="divide-y divide-borde">{lineas.map((l, i) => <tr key={i}><td className="px-4 py-2">{l.descripcion}{l.exento ? " (exento)" : ""}</td><td className="px-3 py-2 text-right tabular-nums">{l.cantidad} {l.unidad}{l.meses ? ` × ${l.meses} ${c.arriendoUnidad === "dia" ? (l.meses === 1 ? "día" : "días") : l.meses === 1 ? "mes" : "meses"}` : ""}</td><td className="px-3 py-2 text-right tabular-nums">{clp(l.precioUnitario)}</td><td className="px-4 py-2 text-right font-semibold tabular-nums">{clp(lineaNeta(l))}</td></tr>)}</tbody>
          </table>
        </div>
        </>
      )}

      {paneles.map((x) => (
        <Seccion key={x.id} titulo="Entrega y devolución">
          {x.p ? <EntregaDevolucion panel={x.p} puedeAvisar /> : <p role="alert" className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-tinta"><IconAlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" />{x.error}</p>}
        </Seccion>
      ))}

      <PlegableMovil titulo="Documentos" resumen={adjuntos.length ? String(adjuntos.length) : "ninguno"}>
        <ListaDocumentacion adjuntos={adjuntos} sinTitulo />
      </PlegableMovil>
      <PlegableMovil titulo="Historial">
        <HistorialCotizacion historial={historial} />
      </PlegableMovil>
      <div className="grid gap-5 max-lg:hidden lg:grid-cols-2">
        <ListaDocumentacion adjuntos={adjuntos} />
        <Seccion titulo="Historial">
          <HistorialCotizacion historial={historial} />
        </Seccion>
      </div>
    </div>
    </>
  );
}
