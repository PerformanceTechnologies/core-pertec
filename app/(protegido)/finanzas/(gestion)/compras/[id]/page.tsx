import Link from "next/link";
import { notFound } from "next/navigation";
import { IconArrowLeft, IconDownload, IconFileTypePdf, IconHistory, IconPaperclip, IconPencil, IconSend, IconTrash } from "@tabler/icons-react";
import { RUTA_COMPRAS, adjuntosDe, cargarVista, contextoFin, historialDeCompra } from "@/lib/fin/datos";
import { clp, fechaCl, type PasoCompra } from "@/lib/fin/reglas";
import { formatoMonto, totalesOc } from "@/lib/fin/oc-modelo";
import { DTE_CORTO } from "@/lib/fin/modelo";
import { LISTA_MOVIL, TABLA_ESCRITORIO, TARJETA, TARJETA_MOVIL } from "@/lib/estilos";
import MenuOpciones from "@/components/MenuOpciones";
import { anularCompraAction, aprobarComprasAction, devolverCompraAction, eliminarCompraAction, enviarAAprobacionAction, marcarOcEnviadaAction, reactivarCompraAction, visarComprasAction } from "@/app/(protegido)/gestion-financiera/acciones-compras";
import { permisosDeUsuario } from "@/lib/fin/flujos";
import { lineasDeCompra, resumenDeCompra, tasaIvaDe } from "@/lib/fin/oc-datos";
import ResumenOc from "@/components/fin/ResumenOc";
import { BotonEnviarOc } from "@/components/fin/EnviarOc";
import EnlaceOc from "@/components/fin/EnlaceOc";
import { estadoEnlace, ultimoEnlaceDeCompra } from "@/lib/fin/oc-enlace";
import { Chip, Monto, Seccion, TD, TH, tonoPaso } from "@/components/fin/piezas";
import { BotonAccion, SubirAdjunto } from "@/components/fin/ui";
import EnlaceAdjunto from "@/components/fin/EnlaceAdjunto";
import { BOTON, BOTON_SEC, ITEM_MENU } from "@/components/fin/estilos";
import { BOTON_MOVIL, BOTON_MOVIL_SEC, DatosMovil, ListaMovil, PlegableMovil, TarjetaMovil } from "@/components/movil/piezas";

export const dynamic = "force-dynamic";

const ETIQUETA_ACCION: Record<string, string> = {
  crear: "Creada", editar: "Editada", enviar_aprobacion: "A aprobación", aprobar: "Aprobada", visar: "Visada", devolver: "Devuelta", rechazar: "Rechazada", anular: "Anulada",
  reactivar: "Reactivada", oc_enviada: "OC enviada", respuesta_proveedor: "Respuesta del proveedor", recepcion: "Recepción", diferencia: "Diferencia aceptada",
  reabrir_respuesta: "Respuesta reabierta", programar: "Pago programado", pagar: "Pago hecho", modificacion_proveedor: "Pide modificar",
};

/** En el celular el estado es UNA palabra con color (el paso completo se lee en «Lo que falta»). */
const PALABRA_PASO: Record<PasoCompra, [string, string]> = {
  "Borrador: enviar a aprobación": ["Borrador", "text-gris"],
  "Devuelta: corregir y reenviar": ["Devuelta", "text-alerta"],
  "Falta aprobación JP o gerente": ["Por aprobar", "text-aviso"],
  "Falta visado de Finanzas": ["Por visar", "text-aviso"],
  "Emitir OC al proveedor": ["Por emitir", "text-naranjo"],
  "Enviar OC al proveedor": ["Por enviar", "text-naranjo"],
  "Esperar respuesta del proveedor": ["Esperando", "text-info"],
  "OC rechazada por el proveedor": ["Rechazada", "text-alerta"],
  "Esperar recepción conforme": ["Por recibir", "text-info"],
  "Esperar factura del proveedor": ["Sin factura", "text-info"],
  "Factura sin OC: regularizar": ["Sin OC", "text-alerta"],
  "Revisar diferencia con la OC": ["Revisar", "text-alerta"],
  "Vencida: programar pago ya": ["Vencida", "text-alerta"],
  "Programar pago": ["Por pagar", "text-naranjo"],
  "Pago programado": ["Programada", "text-info"],
  Pagada: ["Pagada", "text-ok"],
  Anulada: ["Anulada", "text-gris"],
  "Histórica (Odoo)": ["Histórica", "text-gris"],
};

const cuando = (iso: string) => new Date(iso).toLocaleString("es-CL", { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short" });

export default async function CompraPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [v, ctx] = await Promise.all([cargarVista(), contextoFin()]);
  const c = v.compras.find((x) => x.id === id);
  if (!c) notFound();
  const facturas = v.documentos.filter((d) => d.compraIds.includes(id));
  const idsFacturas = new Set(facturas.map((d) => d.id));
  const pagos = v.pagos.filter((p) => p.aplicaciones.some((a) => idsFacturas.has(a.documentoId)));
  const [historial, adjuntos, enlace] = await Promise.all([historialDeCompra(ctx.empresa.id, id, [...idsFacturas], pagos.map((p) => p.id)), adjuntosDe("compra", id), c.ocNumero ? ultimoEnlaceDeCompra(id) : Promise.resolve(null)]);
  const puede = await permisosDeUsuario(ctx);
  const yoCorreo = ctx.usuario.correo.toLowerCase();
  const esSuya = ctx.usuario.rol === "admin" || (c.solicitante ?? "").toLowerCase() === yoCorreo || (c.creadoPor ?? "").toLowerCase() === yoCorreo;
  const resumen = c.formatoOc ? resumenDeCompra(c, await lineasDeCompra(id), await tasaIvaDe(ctx.empresa.id)) : null;
  if (resumen && c.proveedorId) {
    const rut = v.contrapartes.find((x) => x.id === c.proveedorId)?.rut ?? null;
    if (resumen.proveedor) resumen.proveedor = { ...resumen.proveedor, rut };
  }
  const aprobando = c.paso === "Falta aprobación JP o gerente" && puede.compras_aprobador;
  const visando = c.paso === "Falta visado de Finanzas" && puede.compras_visador;
  const editable = c.formatoOc && esSuya && (c.paso === "Borrador: enviar a aprobación" || c.paso === "Devuelta: corregir y reenviar");
  // En el celular quedan a la vista solo las acciones que hacen avanzar la compra; el resto va en «Opciones».
  const enviarOc = c.paso === "Enviar OC al proveedor" && puede.compras_visador;
  const hayPrincipal = editable || aprobando || visando || enviarOc;
  const puedeAnular = !c.estadoOverride && (esSuya || puede.compras_aprobador || puede.compras_visador);
  const quien = (u: string | null) => u?.split("@")[0] ?? "—";

  // Quién hizo cada paso que pasa por personas: puede haber más de uno (titular y suplentes).
  const personas = [
    { rotulo: "Solicitó", acciones: ["crear"] },
    { rotulo: "Aprobó", acciones: ["aprobar"] },
    { rotulo: "Visó", acciones: ["visar"] },
    { rotulo: "Recibió", acciones: ["recepcion"] },
    { rotulo: "Pagó", acciones: ["pagar"] },
  ].map((p) => ({ ...p, eventos: historial.filter((h) => p.acciones.includes(h.accion)) }));

  // Celular: el monto que importa (total con IVA de la OC, o el neto cotizado si no tiene formato de OC) y el estado en una palabra.
  const totalOc = resumen ? formatoMonto(totalesOc(resumen.lineas, resumen.tasaIva, resumen.moneda).total, resumen.moneda) : null;
  const [palabra, tonoPalabra] = c.estadoOverride ? [c.estadoOverride === "rechazada" ? "Rechazada" : "Anulada", "text-gris"] : PALABRA_PASO[c.paso] ?? [c.paso, "text-gris"];
  const verOc = c.ocNumero ? "Ver OC" : "Ver borrador";
  const conOpciones = c.formatoOc || ctx.usuario.rol === "admin";

  return (
    <>
    {/* ── Celular: qué es, cuánto y cómo va; lo que falta con su botón; datos clave; lo demás plegado. ── */}
    <div className="space-y-5 lg:hidden">
      <section className={`${TARJETA} p-4`}>
        <p className="truncate text-xs text-gris">{c.codigo}{c.ocNumero ? ` · ${c.ocNumero}` : ""}</p>
        <h2 className="mt-0.5 text-lg font-bold leading-snug text-tinta [overflow-wrap:anywhere]">{c.descripcion}</h2>
        <div className="mt-3 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className={`text-sm font-semibold ${tonoPalabra}`}>{palabra}</p>
            <p className="truncate text-xs text-gris">{c.proveedorNombre ?? "Sin proveedor"}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="font-condensed text-[1.75rem] font-bold leading-none tabular-nums text-tinta">{totalOc ?? clp(c.netoCotizado ?? 0)}</p>
            <p className="mt-0.5 text-[11px] text-gris">{totalOc ? "total con IVA" : "neto cotizado"}</p>
          </div>
        </div>
      </section>

      {/* Lo que falta: el paso en palabras y, si te toca, su botón. */}
      {!c.estadoOverride && c.paso !== "Pagada" && c.paso !== "Histórica (Odoo)" && (
        <section className="space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-gris">Lo que falta</p>
          <p className="text-[15px] font-semibold text-tinta">{c.paso}</p>
          {c.devueltaMotivo && c.paso === "Devuelta: corregir y reenviar" && <p className="text-sm text-alerta">«{c.devueltaMotivo}»</p>}
          {editable && (
            <>
              <BotonAccion accion={enviarAAprobacionAction.bind(null, id)} className={BOTON_MOVIL} confirmar="¿Enviar a aprobación? Después ya no se puede editar, salvo que la devuelvan."><IconSend size={18} /> Enviar a aprobación</BotonAccion>
              <Link href={`${RUTA_COMPRAS}/${id}/editar`} className={BOTON_MOVIL_SEC}><IconPencil size={18} /> Editar</Link>
            </>
          )}
          {aprobando && <BotonAccion accion={aprobarComprasAction.bind(null, [id])} className={BOTON_MOVIL}>Aprobar</BotonAccion>}
          {visando && <BotonAccion accion={visarComprasAction.bind(null, [id])} className={BOTON_MOVIL}>Visar y emitir OC</BotonAccion>}
          {enviarOc && <BotonEnviarOc id={id} className={BOTON_MOVIL} />}
        </section>
      )}
      {c.motivo && c.estadoOverride && <p className="text-sm text-gris">Motivo: {c.motivo}</p>}

      {conOpciones && (
        <div className="flex items-center gap-2">
          {c.formatoOc && <a href={`/api/finanzas/compras/${id}/oc-pdf`} target="_blank" rel="noopener" className={`${BOTON_MOVIL_SEC} flex-1`}><IconFileTypePdf size={18} /> {verOc}</a>}
          <MenuOpciones className={c.formatoOc ? "shrink-0" : "flex-1 [&>button]:w-full"}>
            {c.formatoOc && (
              <>
                {enviarOc && <BotonAccion accion={marcarOcEnviadaAction.bind(null, id)} className={ITEM_MENU} confirmar="¿Ya se la enviaste al proveedor por otro medio? Queda marcada como enviada, sin mandar correo.">Ya la envié</BotonAccion>}
                {(aprobando || visando) && <BotonAccion accion={devolverCompraAction.bind(null, id)} className={ITEM_MENU} motivo={`¿Por qué se devuelve ${c.codigo}? Le llega a quien la creó, para que la corrija.`}>Devolver</BotonAccion>}
                {c.ocNumero && !c.estadoOverride && !c.ocRespuesta && puede.compras_visador && <div data-quedar><EnlaceOc id={id} className={ITEM_MENU} /></div>}
                <a href={`/api/finanzas/compras/${id}/oc-pdf?descargar=1`} className={ITEM_MENU}><IconDownload size={15} className="text-gris" /> Descargar PDF</a>
                {puedeAnular && <BotonAccion accion={anularCompraAction.bind(null, id)} className={ITEM_MENU} motivo={`¿Por qué se anula ${c.codigo}? Queda en el registro y un administrador puede reactivarla.`}>Anular</BotonAccion>}
                {ctx.usuario.rol === "admin" && c.estadoOverride && <BotonAccion accion={reactivarCompraAction.bind(null, id)} className={ITEM_MENU} confirmar={`¿Reactivar ${c.codigo}? Vuelve al flujo donde estaba.`}>Reactivar</BotonAccion>}
              </>
            )}
            {ctx.usuario.rol === "admin" && (
              <BotonAccion accion={eliminarCompraAction.bind(null, id)} motivo={`¿Por qué se elimina ${c.codigo}?`} volverA={RUTA_COMPRAS} className={`${ITEM_MENU} text-alerta`}>
                <IconTrash size={15} /> Eliminar solicitud
              </BotonAccion>
            )}
          </MenuOpciones>
        </div>
      )}

      {/* El enlace de confirmación del proveedor, en una línea. */}
      {c.formatoOc && enlace && (() => {
        const est = estadoEnlace(enlace);
        if (enlace.respuesta === "modificacion")
          return (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/[0.08] px-4 py-3 text-sm">
              <p className="font-semibold text-tinta">{enlace.respuestaNombre} pidió modificar la OC</p>
              {enlace.respuestaComentario && <p className="mt-1 line-clamp-4 whitespace-pre-line text-tinta/80">«{enlace.respuestaComentario}»</p>}
            </div>
          );
        if (enlace.respuesta === "aceptada") return <p className="rounded-xl bg-emerald-500/[0.08] px-4 py-3 text-sm text-tinta"><strong>{enlace.respuestaNombre}</strong> confirmó la OC</p>;
        if (est === "vigente") return <p className="rounded-xl bg-tinta/[0.04] px-4 py-3 text-xs text-gris">{enlace.vistoEn ? "El proveedor abrió el enlace, aún sin responder." : "El proveedor aún no abre el enlace."}</p>;
        return null;
      })()}

      <DatosMovil
        filas={[
          ["Proveedor", c.proveedorNombre ?? "Sin proveedor"],
          ["Proyecto", c.proyectoNombre ?? (c.formatoOc && !c.enviadaAprobacionEn ? "Sin proyecto" : "General")],
          ["OC", c.ocNumero],
          ["Solicitó", c.solicitanteNombre ?? (c.solicitante ? quien(c.solicitante) : null)],
          ["Se necesita para", c.fechaRequerida ? fechaCl(c.fechaRequerida) : null],
          ["Neto cotizado", totalOc ? clp(c.netoCotizado ?? 0) : null],
        ]}
      />

      <div className="space-y-2.5">
        {resumen && (
          <PlegableMovil titulo="Detalle de la OC" resumen={`${resumen.lineas.length} ${resumen.lineas.length === 1 ? "ítem" : "ítems"}`}>
            <ResumenOc r={resumen} sinEncabezado />
          </PlegableMovil>
        )}
        {facturas.length > 0 && (
          <PlegableMovil titulo="Facturas" resumen={facturas.length}>
            <ListaMovil>
              {facturas.map((d) => (
                <TarjetaMovil
                  key={d.id}
                  apagada={d.estado === "anulado"}
                  titulo={`${DTE_CORTO[d.tipoDte] ?? d.tipoDte} N° ${d.folio}`}
                  derecha={<Monto valor={d.total} />}
                  estado={d.estado === "anulado" ? <span className="text-gris">Anulada</span> : d.saldo > 0 ? <span className="text-tinta">Falta {clp(d.saldo)}</span> : <span className="text-ok">Pagada</span>}
                  meta={`vence ${fechaCl(d.fechaVencimiento)}`}
                />
              ))}
            </ListaMovil>
          </PlegableMovil>
        )}
        <PlegableMovil titulo="Respaldos" resumen={adjuntos.length || undefined}>
          <div className="space-y-3">
            {adjuntos.length > 0 && <ul className="divide-y divide-borde text-sm">{adjuntos.map((a) => <li key={a.id} className="flex min-h-11 items-center"><EnlaceAdjunto id={a.id} nombre={a.nombre} /></li>)}</ul>}
            <SubirAdjunto entidadTipo="compra" entidadId={id} tipo="cotizacion_proveedor" texto="Adjuntar cotización" />
          </div>
        </PlegableMovil>
        <PlegableMovil titulo="Quién hizo qué">
          <dl className="divide-y divide-borde text-sm">
            {personas.map((p) => (
              <div key={p.rotulo} className="flex min-h-11 items-center justify-between gap-4 py-2">
                <dt className="text-gris">{p.rotulo}</dt>
                <dd className="text-right font-semibold text-tinta">{p.eventos.length === 0 ? <span className="font-normal text-gris-suave">Pendiente</span> : p.eventos.map((e) => quien(e.usuario)).join(", ")}</dd>
              </div>
            ))}
          </dl>
        </PlegableMovil>
        <PlegableMovil titulo="Historial" resumen={historial.length || undefined}>
          {historial.length === 0 ? (
            <p className="text-sm text-gris">Sin movimientos registrados.</p>
          ) : (
            <ol className="space-y-3 text-sm">
              {historial.map((x) => (
                <li key={x.id}>
                  <p className="font-semibold text-tinta">{ETIQUETA_ACCION[x.accion] ?? x.accion}{x.sobre !== "compra" && <span className="font-normal text-gris"> · {x.sobre === "factura" ? "factura" : "pago"}</span>}</p>
                  <p className="text-xs text-gris">{cuando(x.creadoEn)} · {quien(x.usuario)}</p>
                  {x.motivo && <p className="text-xs text-gris">Motivo: {x.motivo}</p>}
                </li>
              ))}
            </ol>
          )}
        </PlegableMovil>
      </div>
    </div>

    {/* ── Escritorio: sin cambios. ── */}
    <div className="space-y-6 max-lg:hidden">
      <Link href={RUTA_COMPRAS} className="inline-flex items-center gap-1.5 text-xs font-semibold text-gris hover:text-naranjo"><IconArrowLeft size={14} /> Compras y pagos</Link>

      <header className={`${TARJETA} flex flex-wrap items-start gap-4 p-5 max-lg:gap-3 max-lg:p-4`}>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-gris">{c.codigo} · {c.proyectoNombre ?? (c.formatoOc && !c.enviadaAprobacionEn ? "Sin proyecto" : "General")}{c.ocNumero ? ` · ${c.ocNumero}` : ""}</p>
          <h2 className="text-lg font-extrabold text-tinta">{c.descripcion}</h2>
          <p className="text-sm text-gris">{c.proveedorNombre ?? "Sin proveedor"} · neto cotizado {clp(c.netoCotizado ?? 0)}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Chip texto={c.estadoOverride ? (c.estadoOverride === "rechazada" ? "Rechazada" : "Anulada") : c.paso} tono={tonoPaso(c.paso)} />
            {c.motivo && <span className="text-xs text-gris">Motivo: {c.motivo}</span>}
          </div>
        </div>
        {/* Solo el administrador del sistema (la acción lo vuelve a exigir en el servidor). */}
        {ctx.usuario.rol === "admin" && (
          <BotonAccion
            accion={eliminarCompraAction.bind(null, id)}
            motivo={`¿Por qué se elimina ${c.codigo}?`}
            titulo="Eliminar (solo administrador)"
            volverA={RUTA_COMPRAS}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/[0.06] px-3 py-2 text-xs font-semibold text-alerta transition hover:bg-rose-500/[0.12] disabled:opacity-50"
          >
            <IconTrash size={14} /> Eliminar solicitud
          </BotonAccion>
        )}
      </header>

      {c.formatoOc && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {editable && (
              <>
                <Link href={`${RUTA_COMPRAS}/${id}/editar`} className={BOTON_SEC}><IconPencil size={14} /> Editar</Link>
                <BotonAccion accion={enviarAAprobacionAction.bind(null, id)} className={BOTON} confirmar="¿Enviar a aprobación? Después ya no se puede editar, salvo que la devuelvan."><IconSend size={14} /> Enviar a aprobación</BotonAccion>
              </>
            )}
            {aprobando && <BotonAccion accion={aprobarComprasAction.bind(null, [id])} className={BOTON}>Aprobar</BotonAccion>}
            {visando && <BotonAccion accion={visarComprasAction.bind(null, [id])} className={BOTON}>Visar y emitir OC</BotonAccion>}
            {enviarOc && (
              <>
                <BotonEnviarOc id={id} />
                <BotonAccion accion={marcarOcEnviadaAction.bind(null, id)} className={`${BOTON_SEC} max-lg:hidden`} confirmar="¿Ya se la enviaste al proveedor por otro medio? Queda marcada como enviada, sin mandar correo.">Ya la envié</BotonAccion>
              </>
            )}
            <div className="contents max-lg:hidden">
            {(aprobando || visando) && <BotonAccion accion={devolverCompraAction.bind(null, id)} motivo={`¿Por qué se devuelve ${c.codigo}? Le llega a quien la creó, para que la corrija.`}>Devolver</BotonAccion>}
            {c.ocNumero && !c.estadoOverride && !c.ocRespuesta && puede.compras_visador && <EnlaceOc id={id} />}
            </div>
            <a href={`/api/finanzas/compras/${id}/oc-pdf`} target="_blank" rel="noopener" className={`${BOTON_SEC} ${hayPrincipal ? "max-lg:hidden" : "max-lg:min-h-11 max-lg:flex-1"}`}><IconFileTypePdf size={14} /> {c.ocNumero ? "Ver OC" : "Ver borrador"}</a>
            <div className="contents max-lg:hidden">
            <a href={`/api/finanzas/compras/${id}/oc-pdf?descargar=1`} className={BOTON_SEC}><IconDownload size={14} /> Descargar</a>
            <span className="flex-1" />
            {puedeAnular && <BotonAccion accion={anularCompraAction.bind(null, id)} motivo={`¿Por qué se anula ${c.codigo}? Queda en el registro y un administrador puede reactivarla.`}>Anular</BotonAccion>}
            {ctx.usuario.rol === "admin" && c.estadoOverride && <BotonAccion accion={reactivarCompraAction.bind(null, id)} confirmar={`¿Reactivar ${c.codigo}? Vuelve al flujo donde estaba.`}>Reactivar</BotonAccion>}
            </div>
          </div>
          {/* Lo que pasó con el enlace de confirmación que recibió el proveedor (el último). */}
          {enlace && (() => {
            const est = estadoEnlace(enlace);
            if (enlace.respuesta === "modificacion")
              return (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/[0.08] px-4 py-3 text-sm">
                  <p className="font-semibold text-tinta">{enlace.respuestaNombre} pidió modificar la OC <span className="font-normal text-gris">· {cuando(enlace.respondidoEn!)}</span></p>
                  {enlace.respuestaComentario && <p className="mt-1 whitespace-pre-line text-tinta/80">«{enlace.respuestaComentario}»</p>}
                  <p className="mt-1 text-xs text-gris">Corrige lo que corresponda y vuelve a enviarla: el proveedor recibe un enlace nuevo.</p>
                </div>
              );
            if (enlace.respuesta === "aceptada")
              return <p className="rounded-xl bg-emerald-500/[0.08] px-4 py-2.5 text-sm text-tinta"><strong>{enlace.respuestaNombre}</strong> confirmó la OC desde el enlace · {cuando(enlace.respondidoEn!)}{enlace.respuestaComentario ? ` · «${enlace.respuestaComentario}»` : ""}</p>;
            if (est === "vigente")
              return <p className="rounded-xl bg-tinta/[0.04] px-4 py-2.5 text-xs text-gris">Enlace de confirmación enviado {cuando(enlace.creadoEn)} · {enlace.vistoEn ? `el proveedor lo abrió ${cuando(enlace.vistoEn)}, aún sin responder` : "el proveedor aún no lo abre"}.</p>;
            return null;
          })()}
          {resumen && <section className={`${TARJETA} p-4 sm:p-5`}><ResumenOc r={resumen} /></section>}
        </>
      )}

      <Seccion titulo="Quién hizo qué">
        <div className="grid grid-cols-2 gap-3 max-lg:gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {personas.map((p) => (
            <div key={p.rotulo} className={`${TARJETA} p-3`}>
              <p className="text-[11px] font-bold uppercase tracking-wide text-gris">{p.rotulo}</p>
              {p.eventos.length === 0 ? <p className="mt-1 text-sm text-gris-suave">Pendiente</p> : p.eventos.map((e) => (
                <p key={e.id} className="mt-1 text-sm"><span className="font-semibold text-tinta">{quien(e.usuario)}</span><span className="block text-[11px] text-gris">{cuando(e.creadoEn)}</span></p>
              ))}
            </div>
          ))}
        </div>
      </Seccion>

      <Seccion titulo="Respaldos" icono={<IconPaperclip size={15} />} accion={<SubirAdjunto entidadTipo="compra" entidadId={id} tipo="cotizacion_proveedor" texto="Adjuntar cotización" />}>
        <ul className={`${TARJETA} divide-y divide-borde text-sm`}>
          {adjuntos.map((a) => <li key={a.id} className="px-4 py-2"><EnlaceAdjunto id={a.id} nombre={a.nombre} /></li>)}
          {adjuntos.length === 0 && <li className="px-4 py-3 text-xs text-gris">Aquí queda la cotización del proveedor y cualquier otro respaldo.</li>}
        </ul>
      </Seccion>

      <Seccion titulo="Historial" icono={<IconHistory size={15} />}>
        <ol className={`${TARJETA} divide-y divide-borde text-sm`}>
          {historial.map((x) => (
            <li key={x.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-2.5">
              <span className="w-36 shrink-0 text-xs tabular-nums text-gris max-lg:w-auto">{cuando(x.creadoEn)}</span>
              <span className="min-w-28 shrink-0"><Chip texto={ETIQUETA_ACCION[x.accion] ?? x.accion} tono="bg-tinta/[0.06] text-tinta" />{x.sobre !== "compra" && <span className="ml-1 text-[10px] text-gris">{x.sobre === "factura" ? "factura" : "pago"}</span>}</span>
              <span className="min-w-0 flex-1 text-tinta">{x.detalle ?? x.accion}{x.motivo && <span className="block text-xs text-gris">Motivo: {x.motivo}</span>}</span>
              <span className="text-xs font-semibold text-gris">{quien(x.usuario)}</span>
            </li>
          ))}
          {historial.length === 0 && <li className="px-4 py-3 text-gris">Sin movimientos registrados (la solicitud es anterior al historial).</li>}
        </ol>
      </Seccion>

      {facturas.length > 0 && (
        <Seccion titulo="Facturas">
          {/* Celular: una tarjeta por factura. */}
          <ul className={LISTA_MOVIL}>
            {facturas.map((d) => (
              <li key={d.id} className={`${TARJETA_MOVIL} ${d.estado === "anulado" ? "opacity-50" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 truncate font-semibold text-tinta">{DTE_CORTO[d.tipoDte] ?? d.tipoDte} N° {d.folio}</p>
                  <span className="shrink-0 font-bold tabular-nums text-tinta"><Monto valor={d.total} /></span>
                </div>
                <p className="mt-0.5 text-xs text-gris">{fechaCl(d.fechaEmision)} · vence {fechaCl(d.fechaVencimiento)} · {d.saldo > 0 ? <>falta {clp(d.saldo)}</> : "pagada"}</p>
              </li>
            ))}
          </ul>
          <div className={`${TABLA_ESCRITORIO} overflow-x-auto rounded-xl border border-borde bg-superficie`}>
            <table className="w-full text-sm">
              <thead><tr className="border-b border-borde"><th className={TH}>Documento</th><th className={TH}>Emisión / vence</th><th className={`${TH} text-right`}>Total</th><th className={`${TH} text-right`}>Saldo</th></tr></thead>
              <tbody className="divide-y divide-borde">
                {facturas.map((d) => (
                  <tr key={d.id} className={d.estado === "anulado" ? "opacity-50" : ""}>
                    <td className={TD}><span className="rounded bg-tinta/[0.06] px-1.5 py-0.5 text-[10px] font-bold">{DTE_CORTO[d.tipoDte] ?? d.tipoDte}</span> <span className="font-semibold text-tinta">{d.folio}</span></td>
                    <td className={`${TD} text-xs text-gris`}>{fechaCl(d.fechaEmision)} · vence {fechaCl(d.fechaVencimiento)}</td>
                    <td className={`${TD} text-right font-semibold`}><Monto valor={d.total} /></td>
                    <td className={`${TD} text-right`}><Monto valor={d.saldo} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Seccion>
      )}
    </div>
    </>
  );
}
