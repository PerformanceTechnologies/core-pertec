import Link from "next/link";
import { IconFileSearch, IconPlus, IconReceipt2 } from "@tabler/icons-react";
import { cargarVista, contextoFin, ocsDeHitos, RUTA_VENTAS } from "@/lib/fin/datos";
import { listarEmisiones } from "@/lib/fin/dte/servicio";
import { ETAPAS_HITO, clp, clpCorto, fechaCl, type EtapaHito } from "@/lib/fin/reglas";
import { DTE_CORTO, TIPOS_DTE } from "@/lib/fin/modelo";
import { anularCobroAction, anularDocumentoAction, guardarHitoAction, registrarNotaAction } from "@/app/(protegido)/gestion-financiera/acciones-ventas";
import { Banda, Chip, Monto, Pestanas, TD, TH, TONO_ETAPA, Vacio } from "@/components/fin/piezas";
import { BotonAccion, Campo, ComboContacto, ConVentana, FormAccion, SubirAdjunto } from "@/components/fin/ui";
import { BOTON, BOTON_SEC, CAMPO, ITEM_MENU } from "@/components/fin/estilos";
import MenuOpciones from "@/components/MenuOpciones";
import MasAcciones from "@/components/fin/MasAcciones";
import TablaHitos from "@/components/fin/TablaHitos";
import FormCobro from "@/components/fin/FormCobro";

export const dynamic = "force-dynamic";

type Params = { ver?: string; etapa?: string; sinFecha?: string; q?: string };

export default async function VentasPage({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const [v, ctx] = await Promise.all([cargarVista(), contextoFin()]);
  const ver = sp.ver ?? "hitos";
  // Lo emitido por el Core: de cada documento, su emisión (PDF, estado SII, NC electrónica).
  const emisionDe = new Map((ver === "facturas" ? await listarEmisiones(ctx.empresa.id).catch(() => []) : []).filter((e) => e.documentoId).map((e) => [e.documentoId!, e.id]));
  const activos = v.hitos.filter((h) => !h.anulado);
  const enEtapa = (e: EtapaHito) => activos.filter((h) => h.etapa === e).length;
  const emitidos = v.documentos.filter((d) => d.direccion === "emitido").sort((a, b) => b.fechaEmision.localeCompare(a.fechaEmision));
  // Lo mismo en la tabla (pantallas grandes) y en las tarjetas (celular): una sola definición. En la tarjeta queda a la
  // vista la principal (el DTE o su PDF) y el resto va en «⋯»; la tabla las muestra todas, como siempre.
  const principalEmitido = (d: (typeof emitidos)[number]) =>
    emisionDe.has(d.id) ? <Link href={`/finanzas/facturacion/${emisionDe.get(d.id)}`} className={BOTON_SEC}>Ver DTE</Link> : <SubirAdjunto entidadTipo="documento" entidadId={d.id} tipo="factura_pdf" texto="PDF/XML" />;
  const secundariasEmitido = (d: (typeof emitidos)[number]) =>
    d.estado !== "vigente" ? null : (
      <>
        {[33, 34].includes(d.tipoDte) && <Link href={`/finanzas/facturacion/nuevo?tipo=61&ref=${d.id}`} className={BOTON_SEC} title="Emitir nota de crédito electrónica">Nota de crédito</Link>}{" "}
        <BotonAccion accion={anularDocumentoAction.bind(null, d.id)} motivo={`¿Por qué se anula el documento ${d.folio}?`}>Anular</BotonAccion>
      </>
    );
  const accionesEmitido = (d: (typeof emitidos)[number]) => (
    <>
      {principalEmitido(d)}{" "}
      {d.estado === "vigente" && [33, 34].includes(d.tipoDte) && <Link href={`/finanzas/facturacion/nuevo?tipo=61&ref=${d.id}`} className={BOTON_SEC} title="Emitir nota de crédito electrónica">NC</Link>}{" "}
      {d.estado === "vigente" && <BotonAccion accion={anularDocumentoAction.bind(null, d.id)} motivo={`¿Por qué se anula el documento ${d.folio}?`}>Anular</BotonAccion>}
    </>
  );
  const cobros = [...v.cobros].reverse();
  const aplicacionesCobro = (c: (typeof cobros)[number]) =>
    c.aplicaciones.map((a) => `N° ${v.documentos.find((d) => d.id === a.documentoId)?.folio ?? "?"} (${clpCorto(a.monto)})`).join(", ");
  const clientes = v.contrapartes.filter((c) => c.esCliente || !c.esProveedor).map((c) => ({ id: c.id, nombre: c.nombre, rut: c.rut }));
  const abiertas = emitidos
    .filter((d) => d.estado === "vigente" && [33, 34, 56].includes(d.tipoDte) && d.saldo > 0)
    .map((d) => ({ id: d.id, folio: d.folio, clienteId: d.contraparteId, clienteNombre: d.razonSocial, fechaEmision: d.fechaEmision, vence: d.fechaVencimiento, saldo: d.saldo }));

  const q = (sp.q ?? "").toLowerCase().trim();
  const filtrados = activos
    .filter((h) => !sp.etapa || h.etapa === sp.etapa)
    .filter((h) => sp.sinFecha !== "1" || (h.tipoFlujo === "Por facturar" && h.fechaAceptacion && !h.fechaFlujo))
    .filter((h) => !q || `${h.codigo} ${h.descripcion} ${h.periodo ?? ""} ${h.clienteNombre ?? ""} ${h.proyectoNombre ?? ""} ${h.factura?.folio ?? ""}`.toLowerCase().includes(q));

  return (
    <div className="space-y-3">
      <Banda
        compacta
        etiqueta="Ventas y cobranza"
        valor={clp(v.dashboard.porCobrar)}
        bajada="Por cobrar con IVA: facturas emitidas que el cliente aún no paga. Cada fila de abajo es algo que se factura: un EDP, un hito, un mes de arriendo o un spot."
        pasos={[
          { titulo: "Por iniciar", ayuda: "Cotización aceptada", n: enEtapa("Por iniciar"), href: `${RUTA_VENTAS}?etapa=Por iniciar` },
          { titulo: "En ejecución", ayuda: "Se está haciendo el trabajo", n: enEtapa("En ejecución"), href: `${RUTA_VENTAS}?etapa=En ejecución` },
          { titulo: "Requisitos", ayuda: "EDP, OC o HES del cliente", n: enEtapa("Esperando aprobación EDP") + enEtapa("Esperando OC") + enEtapa("Esperando HES") },
          { titulo: "Lista para facturar", ayuda: "Registra la factura", n: enEtapa("Lista para facturar"), href: `${RUTA_VENTAS}?etapa=Lista para facturar`, alerta: true },
          { titulo: "Por cobrar", ayuda: "Registra el cobro cuando llegue", n: enEtapa("Por cobrar") + enEtapa("Vencida"), href: `${RUTA_VENTAS}?etapa=Por cobrar`, alerta: enEtapa("Vencida") > 0 },
          { titulo: "Cobrada", n: enEtapa("Cobrada"), href: `${RUTA_VENTAS}?etapa=Cobrada` },
        ]}
        cifras={[
          { etiqueta: "Listo para facturar", valor: clpCorto(v.dashboard.listoParaFacturar), alerta: v.dashboard.listoParaFacturar > 0 },
          { etiqueta: "Terminado sin facturar", valor: clpCorto(v.dashboard.terminadoSinFacturar) },
          { etiqueta: "Vencido", valor: clpCorto(v.dashboard.porCobrarVencido), alerta: v.dashboard.porCobrarVencido > 0 },
          { etiqueta: "Cedido a factoring", valor: clpCorto(v.dashboard.porCobrarCedido) },
        ]}
      />

      <div className="flex flex-wrap items-center gap-2">
        {/* En el celular las etiquetas se acortan para que las tres pestañas quepan sin cortarse. */}
        <Pestanas base={`${RUTA_VENTAS}`} actual={ver} opciones={[{ clave: "hitos", etiqueta: <>Hitos<span className="max-sm:hidden"> por facturar / cobrar</span></>, n: activos.length }, { clave: "facturas", etiqueta: <>Facturas<span className="max-sm:hidden"> emitidas</span></>, n: emitidos.length }, { clave: "cobros", etiqueta: "Cobros", n: v.cobros.length }]} />
        <span className="flex-1" />
        {/* A la vista solo lo naranjo; lo demás, en «Opciones». */}
        <div className="flex items-center gap-2 max-sm:w-full">
        <ConVentana boton={<><IconReceipt2 size={15} /> Registrar cobro</>} titulo="Registrar cobro" ancho="max-w-3xl" className={`${BOTON} max-sm:flex-1`}>
          {<FormCobro facturas={abiertas} cuentas={v.cuentas.filter((c) => c.tipo === "banco")} hoy={v.hoy} />}
        </ConVentana>
        <MenuOpciones className="shrink-0">
        <Link href={`${RUTA_VENTAS}/solicitar-cotizacion`} className={ITEM_MENU}><IconFileSearch size={15} className="text-gris" /> Solicitar cotización</Link>
        <ConVentana boton={<><IconPlus size={15} className="text-gris" /> Nuevo hito</>} titulo="Nuevo hito facturable" descripcion="Para un trabajo spot o un hito extra. Lo normal es que nazcan al aceptar una cotización." className={ITEM_MENU}>
          {(
            <FormAccion accion={guardarHitoAction.bind(null, null)} textoBoton="Crear hito">
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo etiqueta="Cliente"><ComboContacto name="clienteId" opciones={clientes} /></Campo>
                <Campo etiqueta="Proyecto">
                  <select name="proyectoId" className={CAMPO}><option value="">—</option>{v.proyectos.filter((p) => p.estado === "activo").map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>
                </Campo>
                <Campo etiqueta="Descripción *" className="sm:col-span-2"><input name="descripcion" required className={CAMPO} /></Campo>
                <Campo etiqueta="Hito / período"><input name="periodo" placeholder="Única, EDP nov, Arriendo dic…" className={CAMPO} /></Campo>
                <Campo etiqueta="Monto neto *"><input name="neto" required inputMode="numeric" className={CAMPO} /></Campo>
                <Campo etiqueta="Tipo"><select name="tipo" className={CAMPO}><option value="servicio">Servicio</option><option value="arriendo">Arriendo</option><option value="venta">Venta</option></select></Campo>
                <Campo etiqueta="Aceptado el" ayuda="Vacío = cotización enviada"><input name="fechaAceptacion" type="date" defaultValue={v.hoy} className={CAMPO} /></Campo>
                <Campo etiqueta="N° OC cliente"><input name="ocClienteNumero" className={CAMPO} /></Campo>
                <Campo etiqueta="Trabajo"><select name="estadoTrabajo" className={CAMPO}><option value="pendiente">Pendiente</option><option value="en_curso">En curso</option><option value="terminado">Terminado</option></select></Campo>
              </div>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="inline-flex items-center gap-2"><input type="checkbox" name="requiereEdp" /> Requiere EDP</label>
                <label className="inline-flex items-center gap-2"><input type="checkbox" name="requiereHes" /> Requiere HES</label>
              </div>
            </FormAccion>
          )}
        </ConVentana>
        </MenuOpciones>
        </div>
      </div>

      {ver === "hitos" && (
        <>
          {/* Barra de etapas: clic = filtro. En el celular, una sola fila que se desliza. */}
          <div className="flex flex-wrap gap-1.5 max-lg:-mx-1 max-lg:flex-nowrap max-lg:overflow-x-auto max-lg:px-1 max-lg:[scrollbar-width:none] max-lg:[&>*]:shrink-0">
            <Link href={`${RUTA_VENTAS}`} scroll={false} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${!sp.etapa && !sp.sinFecha ? "border-tinta bg-tinta text-superficie" : "border-borde bg-superficie text-gris hover:text-tinta"}`}>Todas · {activos.length}</Link>
            {ETAPAS_HITO.map((e) => {
              const xs = activos.filter((h) => h.etapa === e);
              if (xs.length === 0) return null;
              return (
                <Link key={e} href={`${RUTA_VENTAS}?etapa=${encodeURIComponent(e)}`} scroll={false} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${sp.etapa === e ? "border-naranjo ring-2 ring-naranjo/20" : "border-transparent"} ${TONO_ETAPA[e as EtapaHito]}`}>
                  {e} · {xs.length} · {clpCorto(xs.reduce((s, h) => s + h.totalConIva, 0))}
                </Link>
              );
            })}
          </div>
          <form className="max-w-md"><input name="q" defaultValue={sp.q} placeholder="Buscar hito, cliente, proyecto o folio…" className={CAMPO} />{sp.etapa && <input type="hidden" name="etapa" value={sp.etapa} />}</form>
          {filtrados.length === 0 ? (
            <Vacio titulo={activos.length ? "Ningún hito con ese filtro" : "Todavía no hay hitos"} texto={activos.length ? "Prueba con otra etapa o borra la búsqueda." : "Los hitos nacen solos al aceptar una cotización en Leads. Para un trabajo suelto, usa «Nuevo hito»."} icono={<IconReceipt2 size={24} stroke={1.6} />}>{activos.length ? <Link href={`${RUTA_VENTAS}`} className={BOTON_SEC}>Ver todos</Link> : <Link href={"/leads"} className={BOTON}>Ir a Leads</Link>}</Vacio>
          ) : (
            <TablaHitos hitos={filtrados} tasaIva={v.p.tasaIva} hoy={v.hoy} ocs={await ocsDeHitos(ctx.empresa.id, filtrados).catch(() => ({}))} />
          )}
        </>
      )}

      {ver === "facturas" && (
        <>
          <div className="flex flex-wrap gap-2">
            <Link href="/finanzas/facturacion" className={BOTON}>Emitir nota o guía electrónica</Link>
            <ConVentana boton="Registrar nota o guía ya emitida" titulo="Registrar nota o guía" className={BOTON_SEC}>
              {(
                <FormAccion accion={registrarNotaAction} textoBoton="Registrar">
                  <input type="hidden" name="direccion" value="emitido" />
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Campo etiqueta="Tipo"><select name="tipoDte" className={CAMPO}><option value="61">61 · Nota de crédito</option><option value="56">56 · Nota de débito</option><option value="52">52 · Guía de despacho</option></select></Campo>
                    <Campo etiqueta="Folio *"><input name="folio" required className={CAMPO} /></Campo>
                    <Campo etiqueta="Fecha *"><input name="fechaEmision" type="date" required defaultValue={v.hoy} className={CAMPO} /></Campo>
                  </div>
                  <Campo etiqueta="Factura que referencia (NC/ND)">
                    <select name="documentoReferenciadoId" className={CAMPO}><option value="">—</option>{emitidos.filter((d) => [33, 34].includes(d.tipoDte) && d.estado === "vigente").map((d) => <option key={d.id} value={d.id}>N° {d.folio} · {d.razonSocial} · {clp(d.total)}</option>)}</select>
                  </Campo>
                  <Campo etiqueta="Hito (solo guía de despacho)">
                    <select name="hitoId" className={CAMPO}><option value="">—</option>{activos.filter((h) => !h.factura).map((h) => <option key={h.id} value={h.id}>{h.codigo} · {h.periodo ?? h.descripcion} · {h.clienteNombre}</option>)}</select>
                  </Campo>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Campo etiqueta="Neto"><input name="neto" inputMode="numeric" className={CAMPO} /></Campo>
                    <Campo etiqueta="IVA" ayuda="Vacío = se calcula"><input name="iva" inputMode="numeric" className={CAMPO} /></Campo>
                    <Campo etiqueta="Exento"><input name="exento" inputMode="numeric" className={CAMPO} /></Campo>
                  </div>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="reabrirHitos" /> Si la NC anula toda la factura, reabrir sus hitos para facturar de nuevo</label>
                  <Campo etiqueta="Motivo"><input name="motivo" className={CAMPO} /></Campo>
                </FormAccion>
              )}
            </ConVentana>
          </div>
          {emitidos.length === 0 ? (
            <Vacio titulo="No hay facturas emitidas" texto="Se registran desde los hitos «Lista para facturar»: márcalos y usa «Registrar factura»." icono={<IconReceipt2 size={24} stroke={1.6} />}><Link href={`${RUTA_VENTAS}?etapa=Lista para facturar`} className={BOTON_SEC}>Ver lo listo para facturar</Link></Vacio>
          ) : (
            <>
            {/* Celular: una tarjeta por documento. Quién, cuánto, cuándo vence y cuánto falta; una acción a la vista. */}
            <ul className="space-y-2.5 lg:hidden">
              {emitidos.map((d) => {
                const sinSaldo = [61, 52].includes(d.tipoDte) || (d.tipoDte === 56 && d.documentoReferenciadoId);
                return (
                  <li key={d.id} className={`rounded-xl border border-borde bg-superficie p-3.5 ${d.estado === "anulado" ? "opacity-50" : ""}`}>
                    <div className="flex items-start justify-between gap-3">
                      <p className="min-w-0 truncate font-semibold text-tinta">{d.razonSocial ?? "—"}</p>
                      <span className="shrink-0 font-bold tabular-nums text-tinta"><Monto valor={d.tipoDte === 61 ? -d.total : d.total} /></span>
                    </div>
                    <p className="mt-0.5 text-xs text-gris">
                      {DTE_CORTO[d.tipoDte] ?? d.tipoDte} N° {d.folio} · {d.fechaVencimiento ? <>vence {fechaCl(d.fechaVencimiento)}</> : fechaCl(d.fechaEmision)}
                    </p>
                    <div className="mt-3 flex items-center gap-2">
                      <span className="min-w-0 flex-1 text-xs">
                        {d.estado === "anulado" ? <Chip texto="Anulada" tono="bg-slate-500/10 text-slate-500" /> : d.cedido ? <Chip texto="Cedida" tono="bg-violet-500/10 text-violet-700" /> : sinSaldo ? <span className="text-gris">Sin saldo</span> : d.saldo > 0 ? <span className="font-semibold text-tinta">Falta {clp(d.saldo)}</span> : <span className="font-semibold text-ok">Pagada ✓</span>}
                      </span>
                      {principalEmitido(d)}
                      {d.estado === "vigente" && <MasAcciones>{secundariasEmitido(d)}</MasAcciones>}
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="hidden overflow-x-auto rounded-xl border border-borde bg-superficie lg:block">
              <table className="w-full min-w-[62rem] text-sm">
                <thead><tr className="border-b border-borde"><th className={TH}>Documento</th><th className={TH}>Cliente</th><th className={TH}>Emisión / vence</th><th className={`${TH} text-right`}>Total</th><th className={`${TH} text-right`}>Saldo</th><th className={TH}>Hitos</th><th className={TH} /></tr></thead>
                <tbody className="divide-y divide-borde">
                  {emitidos.map((d) => (
                    <tr key={d.id} className={d.estado === "anulado" ? "opacity-50" : ""}>
                      <td className={TD}><span className="rounded bg-tinta/[0.06] px-1.5 py-0.5 text-[10px] font-bold" title={TIPOS_DTE[d.tipoDte]}>{DTE_CORTO[d.tipoDte] ?? d.tipoDte}</span> <span className="font-semibold text-tinta">{d.folio}</span>{d.cedido && <Chip texto="Cedida" tono="ml-1 bg-violet-500/10 text-violet-700" />}{d.estado === "anulado" && <Chip texto="Anulada" tono="ml-1 bg-slate-500/10 text-slate-500" />}{d.referencias && <span className="block text-[10px] text-gris">{d.referencias}</span>}</td>
                      <td className={`${TD} max-w-[16rem] truncate`}>{d.razonSocial ?? "—"}</td>
                      <td className={`${TD} whitespace-nowrap text-xs text-gris`}>{fechaCl(d.fechaEmision)}{d.fechaVencimiento && <> · vence {fechaCl(d.fechaVencimiento)}</>}</td>
                      <td className={`${TD} text-right font-semibold`}><Monto valor={d.tipoDte === 61 ? -d.total : d.total} /></td>
                      <td className={`${TD} text-right`}>{[61, 52].includes(d.tipoDte) || (d.tipoDte === 56 && d.documentoReferenciadoId) ? "—" : <Monto valor={d.saldo} tono={d.saldo > 0 ? "font-semibold text-tinta" : "text-ok"} />}</td>
                      <td className={`${TD} text-xs text-gris`}>{v.hitos.filter((h) => d.hitoIds.includes(h.id)).map((h) => h.codigo).join(", ") || "—"}</td>
                      <td className={`${TD} whitespace-nowrap text-right`}>{accionesEmitido(d)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </>
      )}

      {ver === "cobros" && (
        v.cobros.length === 0 ? (
          <Vacio titulo="Aún no hay cobros" texto="Cuando el cliente pague, regístralo con «Registrar cobro» o directo desde el abono en el Banco diario." icono={<IconReceipt2 size={24} stroke={1.6} />} />
        ) : (
          <>
          {/* Celular: una tarjeta por cobro. */}
          <ul className="space-y-2.5 lg:hidden">
            {cobros.map((c) => (
              <li key={c.id} className={`rounded-xl border border-borde bg-superficie p-3.5 ${c.estado === "anulado" ? "opacity-50" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 truncate font-semibold text-tinta">{c.clienteId ? v.nombreDe.get(c.clienteId) : "—"}</p>
                  <span className="shrink-0 font-bold tabular-nums text-ok"><Monto valor={c.monto} /></span>
                </div>
                <div className="mt-0.5 flex items-center gap-2">
                  <p className="min-w-0 flex-1 text-xs text-gris">{fechaCl(c.fecha)} · {c.medio}{c.estado === "anulado" ? " · anulado" : ""}</p>
                  {c.estado !== "anulado" && (
                    <MasAcciones>
                      {c.aplicaciones.length > 0 && <p className="px-1 text-xs text-gris">Facturas: {aplicacionesCobro(c)}</p>}
                      <BotonAccion accion={anularCobroAction.bind(null, c.id)} motivo={`¿Por qué se anula el cobro ${c.numero}?`}>Anular cobro</BotonAccion>
                    </MasAcciones>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-xl border border-borde bg-superficie lg:block">
            <table className="w-full min-w-[50rem] text-sm">
              <thead><tr className="border-b border-borde"><th className={TH}>Cobro</th><th className={TH}>Cliente</th><th className={TH}>Fecha</th><th className={TH}>Facturas</th><th className={`${TH} text-right`}>Monto</th><th className={TH} /></tr></thead>
              <tbody className="divide-y divide-borde">
                {cobros.map((c) => (
                  <tr key={c.id} className={c.estado === "anulado" ? "opacity-50" : ""}>
                    <td className={`${TD} font-semibold text-tinta`}>{c.numero}{c.estado === "anulado" && <Chip texto="Anulado" tono="ml-1 bg-slate-500/10 text-slate-500" />}<span className="block text-[10px] font-normal text-gris">{c.medio}{c.referencia ? ` · ${c.referencia}` : ""}</span></td>
                    <td className={`${TD} max-w-[16rem] truncate`}>{c.clienteId ? v.nombreDe.get(c.clienteId) : "—"}</td>
                    <td className={`${TD} text-xs text-gris`}>{fechaCl(c.fecha)}</td>
                    <td className={`${TD} text-xs`}>{aplicacionesCobro(c)}</td>
                    <td className={`${TD} text-right font-semibold`}><Monto valor={c.monto} /></td>
                    <td className={`${TD} text-right`}>{c.estado !== "anulado" && <BotonAccion accion={anularCobroAction.bind(null, c.id)} motivo={`¿Por qué se anula el cobro ${c.numero}?`}>Anular</BotonAccion>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )
      )}
      <p className="text-[11px] text-gris-suave max-lg:hidden">
        Para facturar: marca los hitos «Lista para facturar» y usa <span className="font-semibold">Emitir factura electrónica</span>. Notas, guías, recibidos y cesión: <Link href="/finanzas/facturacion" className="font-semibold text-naranjo">Facturación electrónica</Link>.
      </p>
    </div>
  );
}
