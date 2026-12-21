import Link from "next/link";
import { IconFilePlus, IconPlus, IconTargetArrow } from "@tabler/icons-react";
import { RUTA_LEADS, cargarComercial, cargarVistaLeads, contextoLeads } from "@/lib/fin/datos";
import { clp, clpCorto, fechaCl } from "@/lib/fin/reglas";
import { ETIQUETA_ESTADO_COTIZACION, ETIQUETA_TIPO_VENTA } from "@/lib/fin/modelo";
import { Banda, Chip, Monto, Pestanas, TD, TH, Vacio } from "@/components/fin/piezas";
import { BOTON, ITEM_MENU } from "@/components/fin/estilos";
import { TABLA_ESCRITORIO } from "@/lib/estilos";
import MenuOpciones from "@/components/MenuOpciones";
import { BOTON_MOVIL, ChipsMovil, CifraMovil, FilaPendiente, ListaMovil, TarjetaMovil } from "@/components/movil/piezas";
import { Palabra } from "@/components/leads/piezas-movil";
import TableroLeads from "@/components/leads/TableroLeads";

export const dynamic = "force-dynamic";

const TONO_COT: Record<string, string> = {
  borrador: "bg-slate-500/10 text-gris", enviada: "bg-sky-500/10 text-info", aceptada: "bg-emerald-500/12 text-ok",
  rechazada: "bg-rose-500/12 text-alerta", vencida: "bg-amber-500/12 text-aviso", anulada: "bg-slate-500/10 text-slate-500", reemplazada: "bg-slate-500/10 text-slate-500",
};

/** Estado de una cotización en una palabra con color (celular). */
const PALABRA_COT: Record<string, "ok" | "alerta" | "aviso" | "info" | "gris"> = {
  borrador: "gris", enviada: "info", aceptada: "ok", rechazada: "alerta", vencida: "aviso", anulada: "gris", reemplazada: "gris",
};

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ ver?: string; estado?: string; foco?: string }> }) {
  const sp = await searchParams;
  const [ctx, v, com] = await Promise.all([contextoLeads(), cargarVistaLeads(), cargarComercial()]);
  const ver = ["tablero", "tabla", "cotizaciones"].includes(sp.ver ?? "") ? (sp.ver as "tablero" | "tabla" | "cotizaciones") : "tablero";
  const clientes = v.contrapartes.map((c) => ({ id: c.id, nombre: c.nombre, rut: c.rut }));
  const abiertas = com.oportunidades.filter((o) => !["ganada", "perdida"].includes(o.etapa));
  const ponderado = abiertas.reduce((s, o) => s + (o.montoEstimado * o.probabilidad) / 100, 0);
  const cerradas = com.oportunidades.filter((o) => ["ganada", "perdida"].includes(o.etapa));
  const ganadas = cerradas.filter((o) => o.etapa === "ganada").length;
  const conversion = cerradas.length ? Math.round((ganadas / cerradas.length) * 100) : null;
  // Las traídas de Odoo son solo registro: no cuentan en nada, se ven en su propio filtro.
  const historicas = com.cotizaciones.filter((c) => c.historica);
  const cots = com.cotizaciones.filter((c) => !c.historica);
  const verHistoricas = sp.estado === "historicas";
  const enviadas = cots.filter((c) => c.estado === "enviada");
  const vence = (c: { fecha: string; validezDias: number }) => new Date(Date.parse(`${c.fecha}T12:00:00Z`) + c.validezDias * 86_400_000).toISOString().slice(0, 10);

  // Celular: lo que hay que hacer, arriba. Solo cuenta lo abierto.
  const atrasados = abiertas.filter((o) => o.proximoPasoFecha && o.proximoPasoFecha < v.hoy).length;
  const estadoCot = (c: (typeof cots)[number]) => (c.estado === "enviada" && vence(c) < v.hoy ? "vencida" : c.estado);
  const porResponder = cots.filter((c) => estadoCot(c) === "enviada").length;
  const cotVencidas = cots.filter((c) => estadoCot(c) === "vencida").length;
  const pendientes = [
    { clave: "atrasados", texto: "Leads con el próximo paso atrasado", cantidad: atrasados, href: `${RUTA_LEADS}?foco=atrasados`, tono: "alerta" as const },
    { clave: "vencidas", texto: "Cotizaciones vencidas sin respuesta", cantidad: cotVencidas, href: `${RUTA_LEADS}?ver=cotizaciones&estado=vencida`, tono: "naranjo" as const },
    { clave: "enviadas", texto: "Cotizaciones esperando respuesta", cantidad: porResponder, href: `${RUTA_LEADS}?ver=cotizaciones&estado=enviada`, tono: "info" as const },
  ].filter((p) => p.cantidad > 0);
  const filtroCot = ["enviada", "vencida", "aceptada", "borrador"].includes(sp.estado ?? "") ? sp.estado! : "";
  const cotMovil = verHistoricas ? historicas : cots.filter((c) => !filtroCot || estadoCot(c) === filtroCot);
  const hrefCot = (e: string) => `${RUTA_LEADS}?ver=cotizaciones${e ? `&estado=${e}` : ""}`;

  return (
    <div className="space-y-3 max-lg:space-y-5">
      {/* ── Celular: qué hay que hacer, una acción y la lista ─────────────── */}
      <div className="space-y-5 lg:hidden">
        {pendientes.length > 0 ? (
          <section aria-label="Pendientes" className="space-y-2.5">
            {pendientes.map((p) => <FilaPendiente key={p.clave} cantidad={p.cantidad} texto={p.texto} href={p.href} tono={p.tono} />)}
          </section>
        ) : (
          <CifraMovil
            etiqueta="Negocios abiertos"
            valor={clpCorto(abiertas.reduce((s, o) => s + o.montoEstimado, 0))}
            secundarias={[
              { etiqueta: "Ponderado", valor: clpCorto(ponderado) },
              { etiqueta: "Conversión", valor: conversion === null ? "—" : `${conversion}%` },
            ]}
          />
        )}
        <div className="flex items-center gap-2">
          {ver === "cotizaciones"
            ? <Link href={`${RUTA_LEADS}/cotizaciones/nueva`} className={BOTON_MOVIL}><IconFilePlus size={18} /> Nueva cotización</Link>
            : <Link href="/leads/nuevo" className={BOTON_MOVIL}><IconPlus size={18} /> Nuevo lead</Link>}
          <MenuOpciones className="shrink-0">
            {ver === "cotizaciones"
              ? <Link href="/leads/nuevo" className={ITEM_MENU}><IconPlus size={15} className="text-gris" /> Nuevo lead</Link>
              : <Link href={`${RUTA_LEADS}/cotizaciones/nueva`} className={ITEM_MENU}><IconFilePlus size={15} className="text-gris" /> Nueva cotización</Link>}
            <Link href="/finanzas/ventas" className={ITEM_MENU}>Ventas y cobranza</Link>
          </MenuOpciones>
        </div>
        <ChipsMovil
          opciones={[
            { href: RUTA_LEADS, texto: "Leads", activo: ver !== "cotizaciones", cantidad: abiertas.length },
            { href: `${RUTA_LEADS}?ver=cotizaciones`, texto: "Cotizaciones", activo: ver === "cotizaciones" },
          ]}
        />
        {ver === "cotizaciones" && (
          <>
            <ChipsMovil
              opciones={[
                { href: hrefCot(""), texto: "Todas", activo: !filtroCot && !verHistoricas },
                { href: hrefCot("enviada"), texto: "Esperando", activo: filtroCot === "enviada", cantidad: porResponder },
                { href: hrefCot("vencida"), texto: "Vencidas", activo: filtroCot === "vencida", cantidad: cotVencidas },
                { href: hrefCot("aceptada"), texto: "Aceptadas", activo: filtroCot === "aceptada" },
                { href: hrefCot("borrador"), texto: "Borradores", activo: filtroCot === "borrador" },
                ...(historicas.length ? [{ href: hrefCot("historicas"), texto: "Históricas (Odoo)", activo: verHistoricas, cantidad: historicas.length }] : []),
              ]}
            />
            <ListaMovil vacio={cots.length || historicas.length ? "Ninguna cotización con ese filtro." : "Todavía no hay cotizaciones."}>
              {cotMovil.map((c) => {
                const e = c.historica ? c.estado : estadoCot(c);
                return (
                  <TarjetaMovil
                    key={c.id}
                    href={`${RUTA_LEADS}/cotizaciones/${c.id}`}
                    titulo={c.clienteId ? v.nombreDe.get(c.clienteId) : "Sin cliente"}
                    derecha={clp(c.total)}
                    estado={<Palabra texto={e === "vencida" ? "Vencida" : ETIQUETA_ESTADO_COTIZACION[c.estado]} tono={PALABRA_COT[e] ?? "gris"} />}
                    meta={`${c.numero}${c.version > 1 ? ` V${c.version}` : ""} · ${c.historica ? `Odoo · ${fechaCl(c.fecha)}` : e === "aceptada" ? c.titulo : `vence ${fechaCl(vence(c))}`}`}
                  />
                );
              })}
            </ListaMovil>
          </>
        )}
      </div>

      <div className="space-y-3 max-lg:hidden">
      <Banda
        compacta
        etiqueta="Leads y oportunidades"
        valor={clpCorto(abiertas.reduce((s, o) => s + o.montoEstimado, 0))}
        bajada="Negocios abiertos, por su monto estimado."
        pasos={[
          { titulo: "Lead", ayuda: "Un cliente interesado", n: abiertas.length, href: `${RUTA_LEADS}` },
          { titulo: "Cotización", ayuda: "PDF y envío por correo", n: enviadas.length, href: `${RUTA_LEADS}?ver=cotizaciones` },
          { titulo: "Aceptación", ayuda: "Nacen el proyecto y los hitos" },
          { titulo: "Ventas y cobranza", ayuda: "Se factura y se cobra", href: "/finanzas/ventas" },
        ]}
        cifras={[
          { etiqueta: "Forecast ponderado", valor: clpCorto(ponderado) },
          { etiqueta: "Leads abiertos", valor: String(abiertas.length) },
          { etiqueta: "Cotizaciones enviadas", valor: String(enviadas.length), detalle: clpCorto(enviadas.reduce((s, c) => s + c.total, 0)) },
          { etiqueta: "Conversión", valor: conversion === null ? "—" : `${conversion}%`, detalle: cerradas.length ? `${ganadas} ganadas de ${cerradas.length} cerradas` : "sin cierres aún" },
        ]}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Pestanas base={RUTA_LEADS} actual={ver} opciones={[{ clave: "tablero", etiqueta: "Tablero", n: com.oportunidades.length }, { clave: "tabla", etiqueta: "Leads" }, { clave: "cotizaciones", etiqueta: "Cotizaciones", n: cots.length }]} />
        <span className="flex-1" />
        <Link href={`${RUTA_LEADS}/cotizaciones/nueva`} className={BOTON}><IconFilePlus size={15} /> Nueva cotización</Link>
        <Link href="/leads/nuevo" className={BOTON}><IconPlus size={15} /> Nuevo lead</Link>
      </div>
      </div>

      {ver !== "cotizaciones" ? (
        com.oportunidades.length === 0 ? (
          <Vacio titulo="Todavía no hay leads" texto="Un lead es un cliente interesado. Créalo con «Nuevo lead» y arrástralo entre etapas a medida que avanza." icono={<IconTargetArrow size={24} stroke={1.6} />} />
        ) : (
          <TableroLeads oportunidades={com.oportunidades} clientes={clientes} hoy={v.hoy} vista={ver} yo={ctx.usuario.correo} esAdmin={ctx.usuario.rol === "admin"} foco={sp.foco === "atrasados" ? "atrasados" : undefined} />
        )
      ) : cots.length === 0 && historicas.length === 0 ? (
        <div className="max-lg:hidden"><Vacio titulo="Todavía no hay cotizaciones" texto="Crea una con «Nueva cotización». Al aceptarla nacen el proyecto y los hitos que se facturan." icono={<IconFilePlus size={24} stroke={1.6} />} /></div>
      ) : (
        <>
          {historicas.length > 0 && (
            <div className="flex gap-1.5 max-lg:hidden">
              {[
                { href: hrefCot(""), texto: "Actuales", n: cots.length, activo: !verHistoricas },
                { href: hrefCot("historicas"), texto: "Históricas (Odoo)", n: historicas.length, activo: verHistoricas },
              ].map((f) => (
                <Link key={f.texto} href={f.href} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${f.activo ? "bg-tinta text-superficie" : "bg-tinta/[0.05] text-gris hover:bg-tinta/[0.09] hover:text-tinta"}`}>
                  {f.texto} <span className="opacity-60">{f.n}</span>
                </Link>
              ))}
            </div>
          )}
          <div className={`${TABLA_ESCRITORIO} overflow-x-auto rounded-xl border border-borde bg-superficie`}>
            <table className="w-full min-w-[56rem] text-sm">
              <thead><tr className="border-b border-borde"><th className={TH}>Cotización</th><th className={TH}>Cliente</th><th className={TH}>Tipo</th><th className={TH}>Fecha / validez</th><th className={TH}>Estado</th><th className={`${TH} text-right`}>Total</th></tr></thead>
              <tbody className="divide-y divide-borde">
                {(verHistoricas ? historicas : cots).map((c) => (
                  <tr key={c.id} className="hover:bg-tinta/[0.02]">
                    <td className={TD}><Link href={`${RUTA_LEADS}/cotizaciones/${c.id}`} className="font-semibold text-tinta hover:text-naranjo">{c.numero}{c.version > 1 ? ` V${c.version}` : ""}</Link><span className="block max-w-[18rem] truncate text-[11px] text-gris">{c.titulo}</span></td>
                    <td className={`${TD} max-w-[14rem] truncate`}>{c.clienteId ? v.nombreDe.get(c.clienteId) : "—"}</td>
                    <td className={`${TD} text-xs`}>{ETIQUETA_TIPO_VENTA[c.tipo]}</td>
                    <td className={`${TD} text-xs text-gris`}>{fechaCl(c.fecha)}{!c.historica && <span className="block">vence {fechaCl(vence(c))}</span>}</td>
                    <td className={TD}>{c.historica && <span className="mr-1 rounded-full bg-tinta/[0.06] px-2 py-0.5 text-[10px] font-semibold text-gris">Odoo</span>}<Chip texto={!c.historica && c.estado === "enviada" && vence(c) < v.hoy ? "Vencida" : ETIQUETA_ESTADO_COTIZACION[c.estado]} tono={!c.historica && c.estado === "enviada" && vence(c) < v.hoy ? TONO_COT.vencida : TONO_COT[c.estado]} />{c.enviadaEn && <span className="mt-0.5 block text-[10px] text-gris">enviada {fechaCl(c.enviadaEn.slice(0, 10))}</span>}</td>
                    <td className={`${TD} text-right font-semibold`}><Monto valor={c.total} /><span className="block text-[10px] font-normal text-gris">neto {clp(c.neto)}</span></td>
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
