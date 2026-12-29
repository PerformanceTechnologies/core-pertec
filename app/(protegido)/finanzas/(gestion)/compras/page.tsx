import Link from "next/link";
import { IconFileInvoice, IconFileSearch, IconPlus, IconReceipt2, IconShoppingCart } from "@tabler/icons-react";
import { formatoMonto, totalesOc } from "@/lib/fin/oc-modelo";
import { proyectosElegibles, tiposDeGasto } from "@/lib/fin/oc-editor";
import { cargarVista, contextoFin, RUTA_COMPRAS, RUTA_VENTAS } from "@/lib/fin/datos";
import { permisosDeUsuario } from "@/lib/fin/flujos";
import { lineasDeCompras, resumenDeCompra, tasaIvaDe } from "@/lib/fin/oc-datos";
import { clp, clpCorto, conIva, fechaCl, inicioDeMes, mesLargo, sumarDias, type PasoCompra } from "@/lib/fin/reglas";
import { DTE_CORTO } from "@/lib/fin/modelo";
import { anularPagoAction, registrarFacturaCompraAction, registrarPagoAction } from "@/app/(protegido)/gestion-financiera/acciones-compras";
import { Banda, Chip, Monto, Pestanas, TD, TH, Vacio } from "@/components/fin/piezas";
import { BotonAccion, Campo, ComboContacto, ConVentana, FormAccion, SubirAdjunto } from "@/components/fin/ui";
import { BOTON, BOTON_SEC, CAMPO, ITEM_MENU } from "@/components/fin/estilos";
import MenuOpciones from "@/components/MenuOpciones";
import MasAcciones from "@/components/fin/MasAcciones";
import TablaCompras, { type HolguraCompra } from "@/components/fin/TablaCompras";
import ListaRecepcion from "@/components/fin/ListaRecepcion";
import RegistrarFacturaCompra from "@/components/fin/RegistrarFacturaCompra";
import PagoDeFactura, { type FilaPagoFactura } from "@/components/fin/PagoDeFactura";
import { calcesDelBanco } from "@/lib/fin/calces-del-banco";
import { leerNominasDeMovimientos } from "@/lib/fin/conciliar-nomina";
import { factorDeReferencia } from "@/lib/fin/factoring";
import { cumpleFiltroPago, pagoDeFacturas, textoDeRazon, type FiltroPago, type PagoDeFactura as EstadoDePago } from "@/lib/fin/pago-de-facturas";

export const dynamic = "force-dynamic";

/** El número de una OC del Core («OC-000013» → 13); null si no la tiene o es de otro formato (Odoo: P00055). */
const numeroOc = (oc: string | null | undefined): number | null => {
  const m = /^OC-(\d+)$/i.exec((oc ?? "").trim());
  return m ? Number(m[1]) : null;
};

export default async function ComprasPage({ searchParams }: { searchParams: Promise<{ ver?: string; q?: string; pago?: string }> }) {
  const sp = await searchParams;
  const [v, ctx] = await Promise.all([cargarVista(), contextoFin()]);
  const puede = await permisosDeUsuario(ctx);
  const ver = sp.ver ?? "todas";
  const vivas = v.compras.filter((c) => !c.anulada);
  const enPaso = (p: PasoCompra) => vivas.filter((c) => c.paso === p).length;
  const porAprobar = vivas.filter((c) => c.paso === "Falta aprobación JP o gerente" || (c.paso === "Factura sin OC: regularizar" && !c.aprobadoPor));
  const porVisar = vivas.filter((c) => c.paso === "Falta visado de Finanzas" || (c.paso === "Factura sin OC: regularizar" && c.aprobadoPor));
  const recibidas = v.documentos.filter((d) => d.direccion === "recibido").sort((a, b) => b.fechaEmision.localeCompare(a.fechaEmision));
  const proveedores = v.contrapartes.filter((c) => c.esProveedor || !c.esCliente).map((c) => ({ id: c.id, nombre: c.nombre, rut: c.rut }));
  const cuentas = v.cuentas.filter((c) => c.activa && c.tipo !== "tarjeta").map((c) => ({ id: c.id, nombre: c.nombre }));

  // Facturas recibidas: cómo está el pago de cada una (pagada con qué cargo, parcial, sin pagar…) y, si sigue abierta, el cargo o la
  // nómina del banco que la paga. Se calcula solo en esa pestaña. Lo que viene del banco (cargos y nóminas) solo lo ve quien concilia en
  // Tesorería: el resto ve únicamente lo que ya está registrado como pago en el Core.
  const puedeConciliar = puede.tesoreria_conciliador;
  const filtroPago: FiltroPago = (["sugerencia", "abiertas", "por_ligar", "pagadas"] as const).find((f) => f === sp.pago) ?? "todas";
  const pagoPorDoc = new Map<string, EstadoDePago>();
  const filasPago = new Map<string, FilaPagoFactura>();
  if (ver === "facturas" && recibidas.length > 0) {
    try {
      const calces = puedeConciliar ? calcesDelBanco(v) : {};
      const cargosQueCalzan = Object.values(calces)
        .filter((c) => c.sentido === "cargo")
        .map((c) => ({ movimientoId: c.movimiento.id, documentoIds: c.documentos.map((d) => d.id) }));
      const nominas = puedeConciliar ? await leerNominasDeMovimientos(v.empresa.id, v.movimientos.filter((m) => m.monto < 0 && m.conciliaciones === 0).map((m) => m.id)) : new Map();
      for (const [id, p] of pagoDeFacturas({ documentos: v.documentos, pagos: v.pagos, movimientos: v.movimientos, cargosQueCalzan, nominas })) {
        pagoPorDoc.set(id, p);
        filasPago.set(id, {
          estado: p.estado, pendiente: p.pendiente, pagos: p.pagos, programado: p.programado,
          calce: p.cargoId ? calces[p.cargoId] ?? null : null,
          nomina: p.nomina ? { movimiento: p.nomina.movimiento, monto: p.nomina.monto, exacta: p.nomina.exacta, texto: textoDeRazon(p.nomina.razon, p.nomina.divisor) } : null,
        });
      }
    } catch (e) {
      // Es una ayuda: si algo raro en los datos hiciera fallar el cálculo, la lista sigue funcionando sin la columna.
      console.warn("[fin] pago de facturas recibidas:", e instanceof Error ? e.message : e);
      pagoPorDoc.clear();
      filasPago.clear();
    }
  }
  const recibidasVista = filtroPago === "todas" ? recibidas : recibidas.filter((d) => cumpleFiltroPago(pagoPorDoc.get(d.id), filtroPago));
  // Lo que va en la tabla (pantallas grandes) y en las tarjetas (celular), definido una vez.
  const reclamoSii = (d: (typeof recibidas)[number], sinOc: boolean) =>
    sinOc && d.diasParaReclamo !== null ? (d.diasParaReclamo >= 0 ? <span className={d.diasParaReclamo <= 2 ? "font-bold text-alerta" : "text-aviso"}>{d.diasParaReclamo} día(s) para reclamar</span> : <span className="text-gris">Plazo vencido</span>) : null;
  const adjuntosRecibida = (d: (typeof recibidas)[number], compra: (typeof v.compras)[number] | undefined) => (
    <><SubirAdjunto entidadTipo="documento" entidadId={d.id} tipo="factura_pdf" texto="PDF/XML" />{compra && <> <SubirAdjunto entidadTipo="compra" entidadId={compra.id} tipo="cotizacion_proveedor" texto="Cotización" /></>}</>
  );
  const pagosOrdenados = [...v.pagos].sort((a, b) => (a.estado === "programado" ? -1 : 1) - (b.estado === "programado" ? -1 : 1) || (a.fechaProgramada ?? "").localeCompare(b.fechaProgramada ?? ""));
  const facturasDelPago = (p: (typeof v.pagos)[number]) => p.aplicaciones.map((a) => `N° ${v.documentos.find((d) => d.id === a.documentoId)?.folio ?? "?"}`).join(", ");
  const factoringDelPago = (p: (typeof v.pagos)[number]) => {
    const factor = factorDeReferencia(p.referencia);
    return factor ? <span className="block whitespace-normal text-[11px] font-normal text-gris">Factoring · pagado a {factor}</span> : null;
  };
  const marcarPagado = (p: (typeof v.pagos)[number]) => (
    <ConVentana boton="Marcar pagado" titulo={`Pago ${p.numero}`} className={BOTON_SEC}>
      {(
        <FormAccion accion={registrarPagoAction.bind(null, p.id)} textoBoton="Marcar pagado">
          <Campo etiqueta="Fecha real del pago"><input name="fecha" type="date" defaultValue={v.hoy} className={CAMPO} /></Campo>
          <Campo etiqueta="Referencia"><input name="referencia" className={CAMPO} /></Campo>
        </FormAccion>
      )}
    </ConVentana>
  );
  const accionesPago = (p: (typeof v.pagos)[number]) => (
    <>
      {p.estado === "programado" && puede.compras_pagador && marcarPagado(p)}{" "}
      {p.estado !== "anulado" && puede.compras_pagador && <BotonAccion accion={anularPagoAction.bind(null, p.id)} motivo={`¿Por qué se anula el pago ${p.numero}?`}>Anular</BotonAccion>}
    </>
  );
  const facturaSinOc = (clase: string) => (
        <ConVentana boton={<><IconFileInvoice size={15} /> Factura sin OC</>} titulo="Registrar factura de proveedor sin OC" descripcion="Queda como «Factura sin OC: regularizar» para que pase por aprobación y visado (o se reclame en el SII dentro del plazo)." className={clase}>
          {(
            <FormAccion accion={registrarFacturaCompraAction} textoBoton="Registrar">
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo etiqueta="Proveedor *"><ComboContacto name="proveedorId" opciones={proveedores} requerido /></Campo>
                <Campo etiqueta="Proyecto *"><select name="proyectoId" required className={CAMPO}><option value="">Elige el proyecto…</option>{proyectosElegibles(v).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></Campo>
                {tiposDeGasto(v).length > 0 && (
                  <Campo etiqueta="Tipo de gasto *" className="sm:col-span-2"><select name="subcategoriaId" required className={CAMPO}><option value="">Elige el tipo de gasto…</option>{tiposDeGasto(v).map((g) => <optgroup key={g.categoria} label={g.categoria}>{g.opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}</optgroup>)}</select></Campo>
                )}
                <Campo etiqueta="Folio *"><input name="folio" required className={CAMPO} /></Campo>
                <Campo etiqueta="Tipo"><select name="tipoDte" className={CAMPO}><option value="33">33 · Factura</option><option value="34">34 · Exenta</option></select></Campo>
                <Campo etiqueta="Emisión *"><input name="fechaEmision" type="date" required defaultValue={v.hoy} className={CAMPO} /></Campo>
                <Campo etiqueta="Recepción en el SII" ayuda={`Plazo de reclamo: ${v.p.plazoReclamoFacturaDias} días`}><input name="fechaRecepcion" type="date" defaultValue={v.hoy} className={CAMPO} /></Campo>
                <Campo etiqueta="Neto"><input name="neto" className={CAMPO} /></Campo>
                <Campo etiqueta="IVA" ayuda="Vacío = se calcula"><input name="iva" className={CAMPO} /></Campo>
                <Campo etiqueta="Qué se compró" className="sm:col-span-2"><input name="descripcion" className={CAMPO} /></Campo>
              </div>
            </FormAccion>
          )}
        </ConVentana>
  );
  const FILTROS_PAGO: [FiltroPago, string][] = [["todas", "Todas"], ...(puedeConciliar ? ([["sugerencia", "Con sugerencia"]] as [FiltroPago, string][]) : []), ["abiertas", "Sin pagar"], ["por_ligar", "Por ligar al banco"], ["pagadas", "Pagadas"]];

  // Widget de holgura al visar: el mes en que se pagaría y cuánto queda sobre el mínimo antes y después.
  const holguras: Record<string, HolguraCompra> = {};
  for (const c of porVisar) {
    const fechaPago = sumarDias(v.hoy, v.p.plazoPagoProveedorDias);
    const i = v.flujo.meses.findIndex((m) => m.mes === inicioDeMes(fechaPago));
    const mes = v.flujo.meses[i >= 0 ? i : v.flujo.meses.length - 1];
    // Una «Factura sin OC» ya está en el flujo como por pagar: visarla no saca caja de nuevo.
    const yaEnFlujo = c.paso === "Factura sin OC: regularizar";
    if (mes) holguras[c.id] = { mes: mesLargo(mes.mes), antes: mes.holgura, despues: yaEnFlujo ? mes.holgura : mes.holgura - conIva(c.netoCotizado ?? 0, v.p.tasaIva) };
  }
  const yo = ctx.usuario.correo.toLowerCase();
  const mias = v.compras.filter((c) => c.formatoOc && ((c.creadoPor ?? "").toLowerCase() === yo || (c.solicitante ?? "").toLowerCase() === yo));
  const devueltas = mias.filter((c) => c.paso === "Devuelta: corregir y reenviar").length;
  const q = (sp.q ?? "").toLowerCase().trim();
  const lista = (ver === "aprobar" ? porAprobar : ver === "visar" ? porVisar : ver === "mias" ? mias : v.compras).filter(
    (c) => !q || `${c.codigo} ${c.descripcion} ${c.proveedorNombre ?? ""} ${c.proyectoNombre ?? ""} ${c.ocNumero ?? ""} ${c.facturaFolio ?? ""}`.toLowerCase().includes(q),
  )
    // Orden de la lista (de arriba abajo):
    //   1. Las OC con número nuevo del Core (OC-000013…): la última OC primero.
    //   2. Lo que nace en el Core y todavía no tiene OC (en aprobación o visado): la más reciente primero.
    //   3. El historial de Odoo, siempre al final (también de la más reciente a la más antigua).
    // Se ordena por el origen real (`historica`), no por el paso: una histórica anulada se ve «Anulada» pero sigue abajo.
    .sort((x, y) => {
      const grupo = (c: typeof x) => (c.historica ? 2 : numeroOc(c.ocNumero) !== null ? 0 : 1);
      const gx = grupo(x);
      const gy = grupo(y);
      if (gx !== gy) return gx - gy;
      if (gx === 0) return (numeroOc(y.ocNumero) ?? 0) - (numeroOc(x.ocNumero) ?? 0);
      return y.creadoEn.localeCompare(x.creadoEn) || y.codigo.localeCompare(x.codigo, "es", { numeric: true });
    });

  // El resumen completo de cada solicitud con formato de OC de la lista: lo que ve quien aprueba en el popup.
  const conFormato = ver === "pagos" ? [] : lista.filter((c) => c.formatoOc);
  const resumenes: Record<string, ReturnType<typeof resumenDeCompra>> = {};
  if (conFormato.length > 0) {
    const [lineas, tasaIva] = await Promise.all([lineasDeCompras(conFormato.map((c) => c.id)), tasaIvaDe(ctx.empresa.id)]);
    for (const c of conFormato) {
      const r = resumenDeCompra(c, lineas.get(c.id) ?? [], tasaIva);
      const prov = c.proveedorId ? v.contrapartes.find((x) => x.id === c.proveedorId) : null;
      resumenes[c.id] = prov && r.proveedor ? { ...r, proveedor: { nombre: r.proveedor.nombre, rut: prov.rut } } : r;
    }
  }

  // Recepción: las OC que ya salieron al proveedor, y cuántas esperan que alguien resuelva (sin respuesta o rechazadas).
  const emitidas = v.compras.filter((c) => c.formatoOc && (c.ocEnviadaEn || c.ocEnviadaFecha));
  const porResolver = emitidas.filter((c) => !c.estadoOverride && c.ocRespuesta !== "aceptada").length;
  const totales: Record<string, string> = {};
  for (const c of emitidas) {
    const r = resumenes[c.id];
    if (r) totales[c.id] = formatoMonto(totalesOc(r.lineas, r.tasaIva, r.moneda).total, r.moneda);
  }
  // OC ya aceptadas (o compras anteriores) que esperan su factura: se registra desde Facturas recibidas.
  const esperandoFactura = vivas.filter((c) => c.paso === "Esperar factura del proveedor");

  return (
    <div className="space-y-3">
      <Banda
        compacta
        densa
        etiqueta="Compras y pagos"
        valor={clp(v.dashboard.porPagar)}
        bajada="Por pagar: facturas de proveedores recibidas que aún no se pagan."
        pasos={[
          { titulo: "Solicitud", ayuda: "Quien necesita la compra", n: enPaso("Borrador: enviar a aprobación") + enPaso("Devuelta: corregir y reenviar"), href: `${RUTA_COMPRAS}?ver=mias`, alerta: enPaso("Devuelta: corregir y reenviar") > 0 },
          { titulo: "Aprobación", ayuda: "Jefe de proyecto o gerente", n: porAprobar.length, href: `${RUTA_COMPRAS}?ver=aprobar`, alerta: true },
          { titulo: "Visado", ayuda: "Finanzas revisa la caja y emite la OC", n: porVisar.length, href: `${RUTA_COMPRAS}?ver=visar`, alerta: true },
          { titulo: "Envío", ayuda: "La OC sale al proveedor", n: enPaso("Enviar OC al proveedor") + enPaso("Emitir OC al proveedor") },
          { titulo: "Recepción", ayuda: "El proveedor acepta o rechaza", n: enPaso("Esperar respuesta del proveedor") + enPaso("OC rechazada por el proveedor") + enPaso("Esperar recepción conforme"), href: `${RUTA_COMPRAS}?ver=recepcion`, alerta: enPaso("OC rechazada por el proveedor") > 0 },
          { titulo: "Factura", ayuda: "Se compara con la OC", n: enPaso("Esperar factura del proveedor") + enPaso("Revisar diferencia con la OC"), href: `${RUTA_COMPRAS}?ver=facturas` },
          { titulo: "Pago", ayuda: "Se programa según el flujo", n: enPaso("Programar pago") + enPaso("Vencida: programar pago ya") + enPaso("Pago programado"), href: `${RUTA_COMPRAS}?ver=pagos`, alerta: enPaso("Vencida: programar pago ya") > 0 },
        ]}
        cifras={[
          { etiqueta: "Por aprobar", valor: String(porAprobar.length), alerta: porAprobar.length > 0 },
          { etiqueta: "Por visar", valor: clpCorto(v.dashboard.comprasEsperandoVisado), detalle: `${porVisar.length} compra(s)`, alerta: porVisar.length > 0 },
          { etiqueta: "Vencido", valor: clpCorto(v.dashboard.porPagarVencido), alerta: v.dashboard.porPagarVencido > 0 },
          { etiqueta: "Próximos 30 días", valor: clpCorto(v.dashboard.porPagar30) },
        ]}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Pestanas
          base={`${RUTA_COMPRAS}`}
          actual={ver}
          atenuarVacias
          opciones={[
            { clave: "todas", etiqueta: "Todas", n: vivas.length },
            { clave: "mias", etiqueta: devueltas > 0 ? "Mis solicitudes · devueltas" : "Mis solicitudes", n: devueltas > 0 ? devueltas : mias.length },
            { clave: "aprobar", etiqueta: "Por aprobar", n: porAprobar.length },
            { clave: "visar", etiqueta: "Por visar", n: porVisar.length },
            { clave: "recepcion", etiqueta: "Recepción", n: porResolver },
            { clave: "facturas", etiqueta: "Facturas recibidas", n: recibidas.length },
            { clave: "pagos", etiqueta: "Pagos", n: v.pagos.filter((p) => p.estado !== "anulado").length },
          ]}
        />
        {ver === "todas" ? (
          <form className="min-w-[12rem] flex-1 basis-full sm:max-w-xs sm:basis-auto"><input name="q" defaultValue={sp.q} placeholder="Buscar compra, proveedor, OC o folio…" title="Busca por código, proveedor, proyecto, OC o folio" className={`${CAMPO} min-h-9! py-1! text-[13px]`} /></form>
        ) : null}
        <span className="flex-1" />
        {/* Pantalla grande: los secundarios a la vista. Celular: en «Opciones», y a la vista solo «Nueva solicitud». */}
        <span className="flex flex-wrap items-center gap-2 max-lg:hidden">
          <Link href={`${RUTA_VENTAS}/solicitar-cotizacion`} className={BOTON_SEC}><IconFileSearch size={15} /> Solicitar cotización</Link>
          {facturaSinOc(BOTON_SEC)}
        </span>
        <MenuOpciones className="shrink-0 lg:hidden">
          <Link href={`${RUTA_VENTAS}/solicitar-cotizacion`} className={ITEM_MENU}><IconFileSearch size={15} className="text-gris" /> Solicitar cotización</Link>
          {facturaSinOc(ITEM_MENU)}
        </MenuOpciones>
        <Link href={`${RUTA_COMPRAS}/nueva`} className={`${BOTON} max-lg:flex-1 max-lg:justify-center`}><IconPlus size={15} /> Nueva solicitud</Link>
      </div>

      {["todas", "aprobar", "visar", "mias"].includes(ver) && (
        <>
          {lista.length === 0 ? (
            <Vacio titulo={ver === "todas" ? "Todavía no hay compras" : ver === "mias" ? "No has creado solicitudes" : "Nada pendiente aquí"} texto={ver === "todas" || ver === "mias" ? "Toda compra parte como solicitud: usa «Nueva solicitud» (arriba a la derecha). Después pasa por aprobación y visado." : "Todo al día. ✓"} icono={<IconShoppingCart size={24} stroke={1.6} />} />
          ) : (
            <TablaCompras compras={lista} cuentas={cuentas} hoy={v.hoy} holguras={holguras} modo={ver === "mias" ? "todas" : (ver as "todas" | "aprobar" | "visar")} puede={puede} esAdmin={ctx.usuario.rol === "admin"} resumenes={resumenes} />
          )}
          {ver === "todas" && lista.length > 0 && (
            <p className="text-[11px] text-gris max-lg:hidden">Para adjuntar la cotización del proveedor o la guía, ábrela en «Facturas recibidas» o usa el botón de la fila. Imprimir la OC: formato en diseño.</p>
          )}
        </>
      )}

      {ver === "recepcion" && <ListaRecepcion compras={emitidas} resumenes={resumenes} totales={totales} puede={puede} esAdmin={ctx.usuario.rol === "admin"} />}

      {ver === "facturas" && esperandoFactura.length > 0 && (
        <section className="rounded-2xl border border-borde bg-superficie p-3 sm:p-4">
          <h3 className="mb-2.5 flex items-center gap-2 text-sm font-bold text-tinta"><IconFileInvoice size={16} className="text-naranjo" /> Esperando factura <span className="text-xs font-semibold tabular-nums text-gris">{esperandoFactura.length}</span></h3>
          <p className="mb-2.5 text-xs text-gris">Órdenes que el proveedor aceptó. Cuando llegue su factura, regístrala aquí; después se programa y concilia su pago.</p>
          <ul className="divide-y divide-borde">
            {esperandoFactura.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="truncate text-sm font-semibold text-tinta"><span className="text-gris">{c.ocNumero ?? c.codigo}</span> · {c.descripcion}</p>
                  <p className="truncate text-xs text-gris">{c.proveedorNombre ?? "Sin proveedor"}{c.proyectoNombre ? ` · ${c.proyectoNombre}` : ""}{c.ocRespuestaFecha ? ` · aceptada el ${fechaCl(c.ocRespuestaFecha)}` : ""}</p>
                </div>
                <span className="text-sm font-bold tabular-nums text-tinta">{totales[c.id] ?? clp(c.montoFlujo)}</span>
                <RegistrarFacturaCompra id={c.id} codigo={c.codigo} netoCotizado={c.netoCotizado} hoy={v.hoy} principal />
              </li>
            ))}
          </ul>
        </section>
      )}

      {ver === "facturas" && (
        recibidas.length === 0 ? (
          <Vacio titulo="No hay facturas recibidas" texto="Se registran desde la compra («Registrar factura») o, si llegó sin OC, con «Factura sin OC»." icono={<IconFileInvoice size={24} stroke={1.6} />} />
        ) : (
          <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTROS_PAGO.map(([k, t]) => (
              <Link
                key={k}
                href={k === "todas" ? `${RUTA_COMPRAS}?ver=facturas` : `${RUTA_COMPRAS}?ver=facturas&pago=${k}`}
                scroll={false}
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${filtroPago === k ? "border-tinta bg-tinta text-superficie" : "border-borde bg-superficie text-gris hover:text-tinta"}`}
              >
                {t} · {k === "todas" ? recibidas.length : recibidas.filter((d) => cumpleFiltroPago(pagoPorDoc.get(d.id), k)).length}
              </Link>
            ))}
          </div>
          {/* Celular: una tarjeta por factura. Quién, cuánto, cuándo vence y cómo va el pago; adjuntos en «⋯». */}
          <ul className="space-y-2.5 lg:hidden">
            {recibidasVista.map((d) => {
              const compra = v.compras.find((c) => d.compraIds.includes(c.id));
              const sinOc = compra?.paso === "Factura sin OC: regularizar";
              const fila = filasPago.get(d.id);
              const reclamo = reclamoSii(d, sinOc);
              return (
                <li key={d.id} className={`rounded-xl border border-borde bg-superficie p-3.5 ${d.estado === "anulado" ? "opacity-50" : ""}`}>
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 truncate font-semibold text-tinta">{d.razonSocial}</p>
                    <span className="shrink-0 font-bold tabular-nums text-tinta"><Monto valor={d.total} /></span>
                  </div>
                  <p className="mt-0.5 text-xs text-gris">{DTE_CORTO[d.tipoDte] ?? d.tipoDte} N° {d.folio} · vence {fechaCl(d.fechaVencimiento)}</p>
                  {(sinOc || reclamo) && (
                    <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                      {sinOc && <Chip texto="Sin OC" tono="bg-rose-500/12 text-alerta" />}
                      {reclamo}
                    </p>
                  )}
                  <div className="mt-3 flex items-center gap-2">
                    <span className="min-w-0 flex-1 text-xs">{d.saldo > 0 ? <span className="font-semibold text-tinta">Falta {clp(d.saldo)}</span> : <span className="font-semibold text-ok">Pagada ✓</span>}</span>
                    <MasAcciones>{adjuntosRecibida(d, compra)}</MasAcciones>
                  </div>
                  {fila && <div className="mt-2.5 border-t border-borde pt-2.5 text-xs"><PagoDeFactura fila={fila} puedeConciliar={puedeConciliar} /></div>}
                </li>
              );
            })}
            {recibidasVista.length === 0 && <li className="rounded-xl border border-borde bg-superficie p-6 text-center text-sm text-gris">Ninguna factura en este filtro.</li>}
          </ul>
          <div className="hidden overflow-x-auto rounded-xl border border-borde bg-superficie lg:block">
            <table className="w-full min-w-[80rem] text-sm">
              <thead><tr className="border-b border-borde"><th className={TH}>Documento</th><th className={TH}>Proveedor</th><th className={TH}>Emisión / vence</th><th className={TH}>Compra</th><th className={`${TH} text-right`}>Total</th><th className={`${TH} text-right`}>Saldo</th><th className={TH}>Pago</th><th className={TH}>Reclamo SII</th><th className={TH} /></tr></thead>
              <tbody className="divide-y divide-borde">
                {recibidasVista.map((d) => {
                  const compra = v.compras.find((c) => d.compraIds.includes(c.id));
                  const sinOc = compra?.paso === "Factura sin OC: regularizar";
                  const fila = filasPago.get(d.id);
                  return (
                    <tr key={d.id} className={d.estado === "anulado" ? "opacity-50" : ""}>
                      <td className={TD}><span className="rounded bg-tinta/[0.06] px-1.5 py-0.5 text-[10px] font-bold">{DTE_CORTO[d.tipoDte] ?? d.tipoDte}</span> <span className="font-semibold text-tinta">{d.folio}</span></td>
                      <td className={`${TD} max-w-[16rem] truncate`}>{d.razonSocial}</td>
                      <td className={`${TD} whitespace-nowrap text-xs text-gris`}>{fechaCl(d.fechaEmision)} · vence {fechaCl(d.fechaVencimiento)}</td>
                      <td className={`${TD} text-xs`}>{compra ? <>{compra.codigo} {sinOc && <Chip texto="Sin OC" tono="bg-rose-500/12 text-alerta" />}</> : "—"}</td>
                      <td className={`${TD} text-right font-semibold`}><Monto valor={d.total} /></td>
                      <td className={`${TD} text-right`}><Monto valor={d.saldo} tono={d.saldo > 0 ? "font-semibold" : "text-ok"} /></td>
                      <td className={TD}>{fila ? <PagoDeFactura fila={fila} puedeConciliar={puedeConciliar} /> : <span className="text-xs text-gris">—</span>}</td>
                      <td className={`${TD} text-xs`}>{reclamoSii(d, sinOc) ?? "—"}</td>
                      <td className={`${TD} text-right`}>{adjuntosRecibida(d, compra)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {recibidasVista.length === 0 && <p className="p-6 text-center text-sm text-gris">Ninguna factura en este filtro.</p>}
          </div>
          </div>
        )
      )}

      {ver === "pagos" && (
        <>
          {/* Celular: una tarjeta por pago. Quién, cuánto, cuándo; «Marcar pagado» a la vista y anular en «⋯». */}
          <ul className="space-y-2.5 lg:hidden">
            {pagosOrdenados.map((p) => (
              <li key={p.id} className={`rounded-xl border border-borde bg-superficie p-3.5 ${p.estado === "anulado" ? "opacity-50" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 truncate font-semibold text-tinta">{p.proveedorId ? v.nombreDe.get(p.proveedorId) : "—"}{factoringDelPago(p)}</p>
                  <span className="shrink-0 font-bold tabular-nums text-tinta"><Monto valor={p.monto} /></span>
                </div>
                <p className="mt-0.5 text-xs text-gris">{facturasDelPago(p) || p.numero} · {p.medio}</p>
                <div className="mt-3 flex items-center gap-2">
                  <span className="min-w-0 flex-1 text-xs">
                    {p.estado === "pagado" ? <span className="font-semibold text-ok">Pagado el {fechaCl(p.fechaPago)} ✓</span> : p.estado === "anulado" ? <span className="text-gris">Anulado</span> : <span className="font-semibold text-info">Programado para el {fechaCl(p.fechaProgramada)}</span>}
                  </span>
                  {p.estado === "programado" && puede.compras_pagador && marcarPagado(p)}
                  {p.estado !== "anulado" && puede.compras_pagador && <MasAcciones><BotonAccion accion={anularPagoAction.bind(null, p.id)} motivo={`¿Por qué se anula el pago ${p.numero}?`}>Anular pago</BotonAccion></MasAcciones>}
                </div>
              </li>
            ))}
            {v.pagos.length === 0 && <li className="rounded-xl border border-borde bg-superficie p-6 text-center text-sm text-gris">Sin pagos todavía. Se programan marcando compras en la pestaña «Todas».</li>}
          </ul>
          <div className="hidden overflow-x-auto rounded-xl border border-borde bg-superficie lg:block">
            <table className="w-full min-w-[56rem] text-sm">
              <thead><tr className="border-b border-borde"><th className={TH}>Pago</th><th className={TH}>Proveedor</th><th className={TH}>Facturas</th><th className={TH}>Programado</th><th className={TH}>Pagado</th><th className={`${TH} text-right`}>Monto</th><th className={TH} /></tr></thead>
              <tbody className="divide-y divide-borde">
                {pagosOrdenados.map((p) => (
                  <tr key={p.id} className={p.estado === "anulado" ? "opacity-50" : ""}>
                    <td className={`${TD} font-semibold text-tinta`}>{p.numero}<span className="block text-[10px] font-normal text-gris">{p.medio}</span></td>
                    <td className={`${TD} max-w-[14rem] truncate`}>{p.proveedorId ? v.nombreDe.get(p.proveedorId) : "—"}{factoringDelPago(p)}</td>
                    <td className={`${TD} text-xs`}>{facturasDelPago(p)}</td>
                    <td className={`${TD} text-xs text-gris`}>{fechaCl(p.fechaProgramada)}</td>
                    <td className={`${TD} text-xs`}>{p.estado === "pagado" ? <span className="text-ok">{fechaCl(p.fechaPago)}</span> : <Chip texto={p.estado === "anulado" ? "Anulado" : "Programado"} tono={p.estado === "anulado" ? "bg-slate-500/10 text-slate-500" : "bg-sky-500/10 text-info"} />}</td>
                    <td className={`${TD} text-right font-semibold`}><Monto valor={p.monto} /></td>
                    <td className={`${TD} whitespace-nowrap text-right`}>{accionesPago(p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {v.pagos.length === 0 && <p className="p-8 text-center text-sm text-gris">Sin pagos todavía. Se programan marcando compras en la pestaña «Todas».</p>}
          </div>
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-borde px-4 py-3 text-sm text-gris">
            <IconReceipt2 size={18} className="text-naranjo" />
            <span className="flex-1">Reembolsos a empleados: las rendiciones aprobadas se revisan en Rendir Gastos (la integración para programar su pago aquí está apagada por ahora).</span>
            <Link href="/rendir-gastos?ver=aprobada" className="font-semibold text-naranjo hover:underline">Ver rendiciones por pagar</Link>
          </div>
        </>
      )}
    </div>
  );
}
