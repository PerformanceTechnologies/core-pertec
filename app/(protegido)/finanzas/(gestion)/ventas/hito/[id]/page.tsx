import Link from "next/link";
import { notFound } from "next/navigation";
import { IconAlertTriangle, IconArrowLeft, IconCheck, IconCircleDashed, IconHistory, IconMessage2, IconPaperclip, IconTruckDelivery } from "@tabler/icons-react";
import { RUTA_FIN, actividadesDe, adjuntosDe, cargarVista, contextoFin, historialDe, RUTA_VENTAS } from "@/lib/fin/datos";
import { ACCION_ETAPA, clp, fechaCl } from "@/lib/fin/reglas";
import { ETIQUETA_TRABAJO } from "@/lib/fin/modelo";
import { TARJETA } from "@/lib/estilos";
import { agregarActividadAction } from "@/app/(protegido)/gestion-financiera/acciones-config";
import { anularHitoAction, guardarHitoAction } from "@/app/(protegido)/gestion-financiera/acciones-ventas";
import { Chip, Monto, Seccion, TONO_ETAPA } from "@/components/fin/piezas";
import { BotonAccion, Campo, ComboContacto, ConVentana, FormAccion, SubirAdjunto } from "@/components/fin/ui";
import { BOTON, CAMPO, BOTON_SEC, ITEM_MENU } from "@/components/fin/estilos";
import MenuOpciones from "@/components/MenuOpciones";
import EnlaceAdjunto from "@/components/fin/EnlaceAdjunto";
import EntregaDevolucion from "@/components/fin/EntregaDevolucion";
import { BOTON_MOVIL, DatosMovil, PlegableMovil, TodoAlDia } from "@/components/movil/piezas";
import { panelDeHito } from "@/lib/fin/arriendo-registros";

export const dynamic = "force-dynamic";

export default async function HitoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [v, ctx] = await Promise.all([cargarVista(), contextoFin()]);
  const h = v.hitos.find((x) => x.id === id);
  if (!h) notFound();
  const [actividades, adjuntos, historial] = await Promise.all([actividadesDe("hito", id), adjuntosDe("hito", id), historialDe(ctx.empresa.id, id)]);
  // Entrega y devolución: solo los hitos de arriendo. Si falta la migración, se dice qué hacer en vez de romper la página.
  const panel = h.tipo === "arriendo" ? await panelDeHito(id).then((p) => ({ p, error: null as string | null })).catch((e) => ({ p: null, error: e instanceof Error ? e.message.replace(/^\[fin\]\s*/, "") : "No se pudo leer la entrega y devolución." })) : null;
  const cesion = h.factura ? v.cesiones.find((c) => c.documentoId === h.factura!.documentoId) : null;
  const cobros = h.factura ? v.cobros.filter((c) => c.aplicaciones.some((a) => a.documentoId === h.factura!.documentoId)) : [];
  const req = [
    { ok: Boolean(h.fechaAceptacion), texto: "Cotización aceptada", detalle: fechaCl(h.fechaAceptacion) },
    { ok: h.estadoTrabajo === "terminado", texto: "Trabajo terminado", detalle: ETIQUETA_TRABAJO[h.estadoTrabajo ?? ""] ?? "Sin iniciar" },
    ...(h.requiereEdp ? [{ ok: Boolean(h.edpFechaAprobacion), texto: "EDP aprobado", detalle: fechaCl(h.edpFechaAprobacion) }] : []),
    { ok: Boolean(h.ocClienteNumero), texto: "OC del cliente", detalle: h.ocClienteNumero ?? "Pendiente" },
    ...(h.requiereHes ? [{ ok: Boolean(h.hesNumero), texto: "HES", detalle: h.hesNumero ?? "Pendiente" }] : []),
    { ok: Boolean(h.factura), texto: "Factura", detalle: h.factura ? `N° ${h.factura.folio} · ${fechaCl(h.factura.fechaEmision)}` : "—" },
    { ok: h.etapa === "Cobrada", texto: "Cobrada", detalle: h.factura?.fechaPagoReal ? fechaCl(h.factura.fechaPagoReal) : "—" },
  ];
  const clientes = v.contrapartes.map((c) => ({ id: c.id, nombre: c.nombre, rut: c.rut }));
  // Editar hito: el mismo formulario en la columna (escritorio) y en «Opciones» (celular).
  const formEditar = (
    <FormAccion accion={guardarHitoAction.bind(null, h.id)} textoBoton="Guardar">
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Cliente"><ComboContacto name="clienteId" opciones={clientes} inicial={h.clienteId} /></Campo>
        <Campo etiqueta="Proyecto"><select name="proyectoId" defaultValue={h.proyectoId ?? ""} className={CAMPO}><option value="">—</option>{v.proyectos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></Campo>
        <Campo etiqueta="Descripción" className="sm:col-span-2"><input name="descripcion" defaultValue={h.descripcion} className={CAMPO} /></Campo>
        <Campo etiqueta="Período"><input name="periodo" defaultValue={h.periodo ?? ""} className={CAMPO} /></Campo>
        <Campo etiqueta="Neto"><input name="neto" defaultValue={h.neto} className={CAMPO} /></Campo>
        <Campo etiqueta="Tipo"><select name="tipo" defaultValue={h.tipo} className={CAMPO}><option value="servicio">Servicio</option><option value="arriendo">Arriendo</option><option value="venta">Venta</option></select></Campo>
        <Campo etiqueta="Aceptado el"><input name="fechaAceptacion" type="date" defaultValue={h.fechaAceptacion ?? ""} className={CAMPO} /></Campo>
        <Campo etiqueta="N° OC cliente"><input name="ocClienteNumero" defaultValue={h.ocClienteNumero ?? ""} className={CAMPO} /></Campo>
        <Campo etiqueta="Trabajo"><select name="estadoTrabajo" defaultValue={h.estadoTrabajo ?? ""} className={CAMPO}><option value="">—</option><option value="pendiente">Pendiente</option><option value="en_curso">En curso</option><option value="terminado">Terminado</option></select></Campo>
        <Campo etiqueta="EDP aprobado"><input name="edpFechaAprobacion" type="date" defaultValue={h.edpFechaAprobacion ?? ""} className={CAMPO} /></Campo>
        <Campo etiqueta="N° HES"><input name="hesNumero" defaultValue={h.hesNumero ?? ""} className={CAMPO} /></Campo>
        <Campo etiqueta="Guía de despacho"><input name="guiaDespacho" defaultValue={h.guiaDespacho ?? ""} className={CAMPO} /></Campo>
        <Campo etiqueta="Fecha estimada de pago"><input name="fechaEstimadaPago" type="date" defaultValue={h.fechaEstimadaPago ?? ""} className={CAMPO} /></Campo>
      </div>
      <div className="flex gap-4 text-sm"><label className="inline-flex items-center gap-2"><input type="checkbox" name="requiereEdp" defaultChecked={h.requiereEdp} /> Requiere EDP</label><label className="inline-flex items-center gap-2"><input type="checkbox" name="requiereHes" defaultChecked={h.requiereHes} /> Requiere HES</label></div>
      <Campo etiqueta="Motivo (obligatorio si cambias el monto)"><input name="motivo" className={CAMPO} /></Campo>
    </FormAccion>
  );
  const emitirFactura = !h.anulado && !h.factura && h.etapa === "Lista para facturar";
  const emitirGuia = !h.anulado && !h.guiaDespacho && (h.tipo === "arriendo" || h.tipo === "venta");

  // Celular: el estado como una palabra con color (el texto del tono de la etapa, sin el fondo).
  const colorEstado = h.anulado ? "text-gris" : TONO_ETAPA[h.etapa].split(" ").filter((c) => c.startsWith("text-") || c.startsWith("dark:text-")).join(" ");
  const faltan = req.filter((r) => !r.ok);
  const cobrado = h.etapa === "Cobrada";

  return (
    <>
    {/* ===== Celular: arriba qué es y cuánto; luego lo que falta con su botón; los datos clave; lo demás, plegado. ===== */}
    <div className="space-y-5 lg:hidden">
      <header className={`${TARJETA} p-4`}>
        <p className="text-xs text-gris">{h.codigo} · {h.clienteNombre ?? "Sin cliente"}</p>
        <h2 className="mt-0.5 text-[17px] font-bold leading-snug text-tinta">{h.descripcion}{h.periodo ? ` · ${h.periodo}` : ""}</h2>
        <div className="mt-3 flex items-end justify-between gap-3">
          <p className="font-condensed text-[2.1rem] font-bold leading-none tabular-nums text-tinta">{clp(h.neto)}</p>
          <span className={`pb-1 text-sm font-semibold ${colorEstado}`}>{h.anulado ? "Anulado" : h.etapa}</span>
        </div>
        <p className="mt-1 text-xs text-gris">neto · {clp(h.totalConIva)} con IVA</p>
      </header>

      {h.anulado ? null : cobrado ? (
        <TodoAlDia texto="Cobrado. No falta nada." />
      ) : (
        <section className={`${TARJETA} space-y-3 p-4`}>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gris">Lo que falta</p>
            <p className="mt-1 text-[15px] font-semibold text-tinta">{ACCION_ETAPA[h.etapa]}</p>
            {faltan.length > 0 && <p className="mt-0.5 text-xs text-gris">{faltan.map((r) => r.texto).join(" · ")}</p>}
          </div>
          {emitirFactura ? (
            <Link href={`/finanzas/facturacion/nuevo?hitos=${h.id}`} className={BOTON_MOVIL}>Emitir factura</Link>
          ) : (
            <ConVentana boton="Completar datos" titulo={`Editar ${h.codigo}`} className={BOTON_MOVIL}>{formEditar}</ConVentana>
          )}
        </section>
      )}

      {(emitirFactura || emitirGuia || !h.factura || h.anulado || cobrado) && (
        <div className="flex justify-end">
          <MenuOpciones>
            {emitirGuia && <Link href={`/finanzas/facturacion/nuevo?tipo=52&hitos=${h.id}`} className={ITEM_MENU}>Emitir guía de despacho</Link>}
            {(emitirFactura || h.anulado || cobrado) && <ConVentana boton="Editar hito" titulo={`Editar ${h.codigo}`} className={ITEM_MENU}>{formEditar}</ConVentana>}
            {!h.anulado && !h.factura && <BotonAccion accion={anularHitoAction.bind(null, h.id)} motivo={`¿Por qué se anula ${h.codigo}?`} className={ITEM_MENU}>Anular hito</BotonAccion>}
          </MenuOpciones>
        </div>
      )}

      <DatosMovil
        filas={[
          ["Cliente", h.clienteNombre ?? "—"],
          ["Proyecto", h.proyectoId ? <Link href={`${RUTA_FIN}/proyectos/${h.proyectoId}`} className="text-naranjo">{h.proyectoNombre}</Link> : "—"],
          ["Factura", h.factura ? `N° ${h.factura.folio}` : null],
          ["Vence", h.factura ? <span className={h.diasVencida ? "text-alerta" : undefined}>{fechaCl(h.vence)}{h.diasVencida ? ` · ${h.diasVencida} d vencida` : ""}</span> : null],
          ["Saldo", h.saldo !== null ? <Monto valor={h.saldo} /> : null],
          ["Cedida a", cesion ? cesion.factorNombre : null],
        ]}
      />

      <div className="space-y-2.5">
        {panel && (
          <PlegableMovil titulo="Entrega y devolución" abierto>
            {panel.p ? <EntregaDevolucion panel={panel.p} puedeAvisar /> : <p role="alert" className="flex items-start gap-2 text-sm text-tinta"><IconAlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" />{panel.error}</p>}
          </PlegableMovil>
        )}
        <PlegableMovil titulo="Requisitos" resumen={`${req.length - faltan.length} de ${req.length}`}>
          <ol className="-my-1 divide-y divide-borde">
            {req.map((r) => (
              <li key={r.texto} className="flex min-h-11 items-center gap-3 text-sm">
                {r.ok ? <IconCheck size={17} className="shrink-0 text-ok" /> : <IconCircleDashed size={17} className="shrink-0 text-gris-suave" />}
                <span className={`flex-1 ${r.ok ? "text-tinta" : "text-gris"}`}>{r.texto}</span>
                <span className="text-xs text-gris">{r.detalle}</span>
              </li>
            ))}
          </ol>
          {cobros.length > 0 && (
            <ul className="mt-2 space-y-1 border-t border-borde pt-2 text-xs text-gris">
              {cobros.map((c) => <li key={c.id}>Cobro {c.numero} · {fechaCl(c.fecha)} · {clp(c.aplicaciones.find((a) => a.documentoId === h.factura!.documentoId)?.monto ?? 0)}</li>)}
            </ul>
          )}
        </PlegableMovil>
        <PlegableMovil titulo="Gestión y comentarios" resumen={actividades.length || undefined}>
          <FormAccion accion={agregarActividadAction.bind(null, "hito", h.id)} textoBoton="Anotar" limpiar>
            <select name="tipo" className={CAMPO} defaultValue="llamada" aria-label="Tipo de gestión"><option value="llamada">Llamada</option><option value="correo">Correo</option><option value="reunion">Reunión</option><option value="nota">Nota</option></select>
            <input name="texto" required placeholder="Con quién hablaste y qué dijo…" aria-label="Qué pasó" className={CAMPO} />
            <Campo etiqueta="Prometió pagar el (opcional)"><input name="fechaPrometida" type="date" className={CAMPO} /></Campo>
          </FormAccion>
          {actividades.length > 0 && (
            <ul className="mt-4 space-y-2.5 border-t border-borde pt-3">
              {actividades.map((a) => (
                <li key={a.id} className="text-sm"><span className="text-xs text-gris">{a.tipo} · {fechaCl(a.fecha)} · {a.creadoPor?.split("@")[0]}</span><p className="text-tinta">{a.texto}</p></li>
              ))}
            </ul>
          )}
        </PlegableMovil>
        <PlegableMovil titulo="Respaldos" resumen={adjuntos.length || undefined}>
          <ul className="-my-1 divide-y divide-borde text-sm">
            {adjuntos.map((a) => <li key={a.id}><EnlaceAdjunto id={a.id} nombre={a.nombre} /></li>)}
          </ul>
          <div className={`${adjuntos.length ? "mt-3" : ""} [&_button]:min-h-12 [&_button]:w-full`}><SubirAdjunto entidadTipo="hito" entidadId={h.id} tipo="edp" texto="Subir respaldo" /></div>
        </PlegableMovil>
        <PlegableMovil titulo="Historial" resumen={historial.length || undefined}>
          {historial.length === 0 ? <p className="text-sm text-gris">Sin cambios.</p> : (
            <ul className="-my-1 max-h-80 divide-y divide-borde overflow-auto text-xs">
              {historial.map((x) => (
                <li key={x.id} className="py-2"><span className="font-semibold text-tinta">{legible(x.detalle ?? x.accion)}</span>{x.motivo && <span className="block text-gris">Motivo: {x.motivo}</span>}<span className="block text-gris-suave">{new Date(x.creadoEn).toLocaleString("es-CL", { timeZone: "America/Santiago" })} · {x.usuario?.split("@")[0]}</span></li>
              ))}
            </ul>
          )}
        </PlegableMovil>
      </div>
    </div>

    {/* ===== Escritorio: sin cambios. ===== */}
    <div className="space-y-6 max-lg:hidden">
      <Link href={`${RUTA_VENTAS}`} className="inline-flex items-center gap-1.5 text-xs font-semibold text-gris hover:text-naranjo"><IconArrowLeft size={14} /> Ventas y cobranza</Link>

      <header className={`${TARJETA} flex flex-wrap items-start gap-4 p-5 max-lg:gap-2 max-lg:p-4`}>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-gris">{h.codigo} · {h.tipo}</p>
          <h2 className="text-lg font-extrabold text-tinta">{h.descripcion}{h.periodo ? ` · ${h.periodo}` : ""}</h2>
          <p className="text-sm text-gris">{h.clienteNombre ?? "Sin cliente"} · {h.proyectoId ? <Link href={`${RUTA_FIN}/proyectos/${h.proyectoId}`} className="hover:text-naranjo">{h.proyectoNombre}</Link> : "Sin proyecto"}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Chip texto={h.anulado ? "Anulado" : h.etapa} tono={TONO_ETAPA[h.etapa]} />
            {!h.anulado && <span className="text-xs font-semibold text-naranjo">→ {ACCION_ETAPA[h.etapa]}</span>}
          </div>
        </div>
        <div className="text-right max-lg:text-left">
          <p className="font-condensed text-3xl font-bold tabular-nums text-tinta">{clp(h.neto)}</p>
          <p className="text-xs text-gris">neto · {clp(h.totalConIva)} con IVA</p>
          {h.saldo !== null && <p className="mt-1 text-sm font-semibold">Saldo <Monto valor={h.saldo} /></p>}
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <Seccion titulo="Requisitos para facturar y cobrar">
            <ol className={`${TARJETA} divide-y divide-borde`}>
              {req.map((r) => (
                <li key={r.texto} className="flex items-center gap-3 px-4 py-2.5 text-sm max-lg:min-h-11">
                  {r.ok ? <IconCheck size={17} className="text-ok" /> : <IconCircleDashed size={17} className="text-gris-suave" />}
                  <span className={`flex-1 ${r.ok ? "text-tinta" : "text-gris"}`}>{r.texto}</span>
                  <span className="text-xs text-gris">{r.detalle}</span>
                </li>
              ))}
            </ol>
            {h.factura && (
              <div className={`${TARJETA} mt-3 space-y-1 p-4 text-sm`}>
                <p>Vence el <strong>{fechaCl(h.vence)}</strong> ({h.condicion} días){h.diasVencida ? <span className="text-alerta"> · {h.diasVencida} días vencida</span> : null}</p>
                {cobros.map((c) => <p key={c.id} className="text-xs text-gris">Cobro {c.numero} · {fechaCl(c.fecha)} · {clp(c.aplicaciones.find((a) => a.documentoId === h.factura!.documentoId)?.monto ?? 0)}</p>)}
                {cesion && <p className="text-xs text-violet-700">Cedida a {cesion.factorNombre} (op. {cesion.operacionNumero}) · {cesion.estado}</p>}
              </div>
            )}
          </Seccion>

          {panel && (
            <Seccion titulo="Entrega y devolución" icono={<IconTruckDelivery size={15} />}>
              {panel.p ? <EntregaDevolucion panel={panel.p} puedeAvisar /> : <p role="alert" className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-tinta"><IconAlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" />{panel.error}</p>}
            </Seccion>
          )}

          <Seccion titulo="Gestión y comentarios" icono={<IconMessage2 size={15} />}>
            <div className={`${TARJETA} p-4`}>
              <FormAccion accion={agregarActividadAction.bind(null, "hito", h.id)} textoBoton="Anotar" limpiar>
                <div className="grid gap-3 sm:grid-cols-[8rem_minmax(0,1fr)]">
                  <select name="tipo" className={CAMPO} defaultValue="llamada"><option value="llamada">Llamada</option><option value="correo">Correo</option><option value="reunion">Reunión</option><option value="nota">Nota</option></select>
                  <input name="texto" required placeholder="Con quién hablaste y qué dijo…" className={CAMPO} />
                </div>
                <Campo etiqueta="Fecha prometida de pago (opcional)" ayuda="Actualiza la fecha estimada del hito y entra así al flujo de caja"><input name="fechaPrometida" type="date" className={`${CAMPO} max-w-xs max-lg:max-w-none`} /></Campo>
              </FormAccion>
              <ul className="mt-4 space-y-2 border-t border-borde pt-3">
                {actividades.map((a) => (
                  <li key={a.id} className="text-sm"><span className="text-[11px] font-semibold uppercase text-gris">{a.tipo} · {fechaCl(a.fecha)} · {a.creadoPor?.split("@")[0]}</span><p className="text-tinta">{a.texto}</p></li>
                ))}
                {actividades.length === 0 && <li className="text-xs text-gris">Sin gestiones anotadas.</li>}
              </ul>
            </div>
          </Seccion>
        </div>

        <aside className="space-y-6">
          <Seccion titulo="Respaldos" icono={<IconPaperclip size={15} />} accion={<SubirAdjunto entidadTipo="hito" entidadId={h.id} tipo="edp" />}>
            <ul className={`${TARJETA} divide-y divide-borde text-sm`}>
              {adjuntos.map((a) => <li key={a.id} className="px-4 py-2"><EnlaceAdjunto id={a.id} nombre={a.nombre} /></li>)}
              {adjuntos.length === 0 && <li className="px-4 py-3 text-xs text-gris">OC del cliente, EDP, HES, guía… súbelos aquí.</li>}
            </ul>
          </Seccion>
          <div className="flex flex-wrap gap-2 max-lg:hidden">
            {!h.anulado && !h.factura && h.etapa === "Lista para facturar" && <Link href={`/finanzas/facturacion/nuevo?hitos=${h.id}`} className={BOTON}>Emitir factura electrónica</Link>}
            {!h.anulado && !h.guiaDespacho && (h.tipo === "arriendo" || h.tipo === "venta") && <Link href={`/finanzas/facturacion/nuevo?tipo=52&hitos=${h.id}`} className={BOTON_SEC}>Emitir guía de despacho</Link>}
            <ConVentana boton="Editar hito" titulo={`Editar ${h.codigo}`} className={BOTON_SEC}>
              {formEditar}
            </ConVentana>
            {!h.anulado && !h.factura && <BotonAccion accion={anularHitoAction.bind(null, h.id)} motivo={`¿Por qué se anula ${h.codigo}?`}>Anular hito</BotonAccion>}
          </div>
          <Seccion titulo="Historial" icono={<IconHistory size={15} />}>
            <ul className={`${TARJETA} max-h-80 divide-y divide-borde overflow-auto text-xs`}>
              {historial.map((x) => (
                <li key={x.id} className="px-4 py-2"><span className="font-semibold text-tinta">{legible(x.detalle ?? x.accion)}</span>{x.motivo && <span className="block text-gris">Motivo: {x.motivo}</span>}<span className="block text-gris-suave">{new Date(x.creadoEn).toLocaleString("es-CL", { timeZone: "America/Santiago" })} · {x.usuario?.split("@")[0]}</span></li>
              ))}
              {historial.length === 0 && <li className="px-4 py-3 text-gris">Sin cambios registrados.</li>}
            </ul>
          </Seccion>
        </aside>
      </div>
    </div>
    </>
  );
}

// Historial anterior a los nombres en palabras: traduce el nombre de columna del principio.
const CAMPOS: Record<string, string> = {
  estado_trabajo: "Trabajo", oc_cliente_numero: "N° OC del cliente", edp_fecha_aprobacion: "EDP aprobado el", hes_numero: "N° HES",
  fecha_estimada_pago: "Fecha estimada de pago", guia_despacho: "Guía de despacho", comentario: "Comentario",
};
const TRABAJO: Record<string, string> = { pendiente: "pendiente", en_curso: "en curso", terminado: "terminado" };
function legible(texto: string): string {
  const m = /^([a-z_]+): (.*)$/.exec(texto);
  if (!m || !CAMPOS[m[1]]) return texto;
  const valor = m[1] === "estado_trabajo" ? m[2].replace(/[a-z_]+/g, (x) => TRABAJO[x] ?? x) : m[2];
  return `${CAMPOS[m[1]]}: ${valor}`;
}
