"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { IconCalendarEvent, IconCalendarPlus, IconFileInvoice, IconLoader2 } from "@tabler/icons-react";
import VentanaModal from "@/components/inventario/VentanaModal";
import { avisar } from "@/components/fin/dialogos";
import { BOTON, BOTON_SEC, CAMPO } from "@/components/fin/estilos";
import { cobroExtension, estadoPlazo, sumarDias, textoPlazo } from "@/lib/fin/arriendo-plazo-modelo";
import type { PlazoVista } from "@/lib/fin/arriendo-plazo";
import { ajustarExtensionAction, cambiarFechasArriendoAction, cotizarExtensionAction, extenderArriendoAction } from "@/app/(protegido)/gestion-financiera/acciones-arriendo";

const fechaCl = (iso: string) => iso.split("-").reverse().join("-");
const clp = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
const hoyCl = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" });
// En el celular, campos y botones de 44 px (en pantalla grande, compactos como siempre).
const CAMPO_C = `${CAMPO} !min-h-0 !h-9 !px-2.5 !py-0 text-[13px] max-lg:!h-11 max-lg:text-[15px]`;
const BOTON_CHICO = `${BOTON_SEC} !min-h-0 !h-8 !px-2.5 text-xs max-lg:!h-11 max-lg:flex-1 max-lg:!text-sm`;
/** Pie de los formularios: en el celular queda fijo abajo de la ventana, con el botón principal a lo ancho. */
const PIE_FORM = "flex justify-end gap-2 border-t border-borde pt-3 max-lg:sticky max-lg:bottom-0 max-lg:-mx-5 max-lg:-mb-5 max-lg:bg-superficie max-lg:px-5 max-lg:pb-[calc(.75rem+env(safe-area-inset-bottom))] max-lg:[&>[type=submit]]:min-h-12 max-lg:[&>[type=submit]]:flex-1";

/**
 * El plazo del arriendo, en una línea: inicio, término y en qué día va (se calcula con la fecha de hoy, así que avanza
 * solo cada día). Con «Fechas» se corrigen a mano el inicio y el término; con «Extender», Ventas o Finanzas corren el
 * término y crean el hito que cobra el período extra.
 */
export default function PlazoArriendo({ plazo, codigo, cliente, cerrado, puedeExtender }: { plazo: PlazoVista; codigo: string; cliente: string | null; cerrado: boolean; puedeExtender: boolean }) {
  const [ventana, setVentana] = useState<"fechas" | "extender" | "ajustar" | null>(null);
  const router = useRouter();
  const [cotizando, iniciarCotizacion] = useTransition();
  const hoy = hoyCl();
  const e = estadoPlazo(plazo.desde, plazo.hastaEfectivo, hoy);
  const vencido = !cerrado && e.sobrePlazo > 0;
  const titulo = `${codigo}${cliente ? ` · ${cliente}` : ""}`;

  if (plazo.esExtensionDe) {
    const cot = plazo.cotizacionExtension;
    const cotizar = () => iniciarCotizacion(async () => {
      const r = await cotizarExtensionAction(plazo.hitoId);
      if (!r.ok) return avisar(r.error, "error");
      avisar(r.mensaje ?? "Cotización creada.", "ok");
      if (r.id) router.push(`/leads/cotizaciones/${r.id}`);
    });
    return (
      <div className="space-y-2 px-4 py-2.5">
        <p className="text-xs text-gris">
          <span className="lg:hidden">Extensión {plazo.desde && plazo.hasta ? `del ${fechaCl(plazo.desde)} al ${fechaCl(plazo.hasta)}` : ""}. Entrega y devolución en{" "}</span>
          <span className="max-lg:hidden">Este hito cobra la extensión del arriendo {plazo.desde && plazo.hasta ? `del ${fechaCl(plazo.desde)} al ${fechaCl(plazo.hasta)}` : ""}. La entrega y la devolución se registran en{" "}</span>
          <Link href={`/finanzas/ventas/hito/${plazo.esExtensionDe.id}`} className="font-semibold text-naranjo hover:underline">{plazo.esExtensionDe.codigo}</Link>.
        </p>
        {puedeExtender && (
          <div className="flex flex-wrap items-center gap-2 max-lg:flex-col max-lg:items-stretch">
            <button type="button" onClick={() => setVentana("ajustar")} className={BOTON_CHICO}><IconCalendarEvent size={14} /> Ajustar término y monto</button>
            {cot ? (
              <Link href={`/leads/cotizaciones/${cot.id}`} className={BOTON_CHICO}><IconFileInvoice size={14} /> Cotización {cot.numero} · {cot.estado}</Link>
            ) : !plazo.cotizacionExtensionFaltaMigracion && (
              <button type="button" onClick={cotizar} disabled={cotizando} className={BOTON_CHICO}>{cotizando ? <IconLoader2 size={14} className="animate-spin" /> : <IconFileInvoice size={14} />} Cotizar extensión</button>
            )}
          </div>
        )}
        {ventana === "ajustar" && plazo.desde && plazo.hasta && <FormularioAjustar plazo={plazo} desdeActual={plazo.desde} hastaActual={plazo.hasta} netoActual={plazo.extensionNeto} titulo={titulo} alCerrar={() => setVentana(null)} />}
      </div>
    );
  }

  return (
    <div className="border-b border-borde px-4 py-2.5">
      {/* Celular: en qué día va el arriendo, en grande; las fechas en una línea gris; y los dos botones a lo ancho. */}
      <div className="space-y-2.5 py-0.5 lg:hidden">
        <div>
          <p className={`text-[15px] font-semibold ${vencido ? "text-rose-700 dark:text-rose-300" : "text-tinta"}`}>{cerrado ? "Arriendo terminado" : (plazo.desde || plazo.hastaEfectivo) ? textoPlazo(e) : "Sin fechas"}</p>
          <p className="mt-0.5 text-xs text-gris">{plazo.desde ? fechaCl(plazo.desde) : "sin inicio"} al {plazo.hastaEfectivo ? fechaCl(plazo.hastaEfectivo) : "sin término"}{plazo.estimado ? " (estimado)" : ""}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setVentana("fechas")} className={BOTON_CHICO}><IconCalendarEvent size={16} /> Fechas</button>
          {puedeExtender && !cerrado && !plazo.faltaMigracion && (
            <button type="button" onClick={() => setVentana("extender")} disabled={!plazo.hastaEfectivo} className={vencido ? `${BOTON} flex-1` : BOTON_CHICO}><IconCalendarPlus size={16} /> Extender</button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 max-lg:hidden">
        <p className="min-w-0 flex-1 text-[13px] text-gris">
          <span>Inicio <b className="font-semibold text-tinta">{plazo.desde ? fechaCl(plazo.desde) : "sin fecha"}</b></span>
          <span className="mx-1.5 text-gris-suave">·</span>
          <span>Término <b className="font-semibold text-tinta">{plazo.hastaEfectivo ? fechaCl(plazo.hastaEfectivo) : "sin fecha"}</b>{plazo.estimado && <span className="text-xs"> (estimado por la cotización)</span>}</span>
          {!cerrado && (plazo.desde || plazo.hastaEfectivo) && (
            <>
              <span className="mx-1.5 text-gris-suave">·</span>
              <span className={vencido ? "font-semibold text-rose-700 dark:text-rose-300" : "text-tinta"}>{textoPlazo(e)}</span>
            </>
          )}
        </p>
        <button type="button" onClick={() => setVentana("fechas")} className={BOTON_CHICO}><IconCalendarEvent size={14} /> Fechas</button>
        {puedeExtender && !cerrado && !plazo.faltaMigracion && (
          <button type="button" onClick={() => setVentana("extender")} disabled={!plazo.hastaEfectivo} title={plazo.hastaEfectivo ? undefined : "Primero pon el término del arriendo"} className={vencido ? `${BOTON} !min-h-0 !h-8 !px-2.5 text-xs` : BOTON_CHICO}><IconCalendarPlus size={14} /> Extender</button>
        )}
      </div>
      {plazo.extensiones.length > 0 && (
        <ul className="mt-1.5 space-y-0.5 text-xs text-gris">
          {plazo.extensiones.map((x) => (
            <li key={x.id}>
              Extendido {x.desde && x.hasta ? `del ${fechaCl(x.desde)} al ${fechaCl(x.hasta)}` : ""} · {clp(x.neto)} neto ·{" "}
              <Link href={`/finanzas/ventas/hito/${x.id}`} className="font-semibold text-naranjo hover:underline">{x.codigo}</Link>
            </li>
          ))}
        </ul>
      )}
      {ventana === "fechas" && <FormularioFechas plazo={plazo} titulo={titulo} alCerrar={() => setVentana(null)} />}
      {ventana === "extender" && plazo.hastaEfectivo && <FormularioExtender plazo={plazo} desde={sumarDias(plazo.hastaEfectivo, 1)} titulo={titulo} alCerrar={() => setVentana(null)} />}
    </div>
  );
}

function FormularioFechas({ plazo, titulo, alCerrar }: { plazo: PlazoVista; titulo: string; alCerrar: () => void }) {
  const router = useRouter();
  const [guardando, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [desde, setDesde] = useState(plazo.desde ?? "");
  const [hasta, setHasta] = useState(plazo.hasta ?? (plazo.estimado ? plazo.hastaEfectivo ?? "" : ""));
  const guardar = (ev: React.FormEvent) => {
    ev.preventDefault();
    setError(null);
    const fd = new FormData();
    fd.set("desde", desde);
    fd.set("hasta", hasta);
    iniciar(async () => {
      const r = await cambiarFechasArriendoAction(plazo.hitoId, fd);
      if (!r.ok) return setError(r.error);
      avisar(r.mensaje ?? "Fechas guardadas.", "ok");
      router.refresh();
      alCerrar();
    });
  };
  return (
    <VentanaModal abierta alCerrar={guardando ? () => {} : alCerrar} titulo="Fechas del arriendo" descripcion={titulo} ancho="max-w-md" completaEnMovil>
      <form onSubmit={guardar} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="mb-1 block text-[11px] font-semibold text-gris">Inicio</span><input type="date" value={desde} onChange={(ev) => setDesde(ev.target.value)} className={CAMPO_C} /></label>
          <label className="block"><span className="mb-1 block text-[11px] font-semibold text-gris">Término</span><input type="date" value={hasta} min={desde || undefined} onChange={(ev) => setHasta(ev.target.value)} className={CAMPO_C} /></label>
        </div>
        <p className="text-xs text-gris max-lg:hidden">
          El contador de días se calcula con estas fechas. No cambia montos ni facturas.
          {plazo.extensiones.length > 0 && " Las extensiones mantienen sus propias fechas."}
        </p>
        {error && <p role="alert" className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-600">{error}</p>}
        <div className={PIE_FORM}>
          <button type="button" onClick={alCerrar} disabled={guardando} className={`${BOTON_SEC} max-lg:hidden`}>Cancelar</button>
          <button type="submit" disabled={guardando} className={BOTON}>{guardando ? <IconLoader2 size={15} className="animate-spin" /> : <IconCalendarEvent size={15} />} Guardar</button>
        </div>
      </form>
    </VentanaModal>
  );
}

function FormularioExtender({ plazo, desde, titulo, alCerrar }: { plazo: PlazoVista; desde: string; titulo: string; alCerrar: () => void }) {
  const router = useRouter();
  const [guardando, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const hoy = hoyCl();
  // Por omisión, hasta hoy si ya venció; si no, un período más (7 días o un mes).
  const [hasta, setHasta] = useState(() => (hoy >= desde ? hoy : plazo.unidad === "dia" ? sumarDias(desde, 6) : sumarDias(desde, 29)));
  const [netoEditado, setNetoEditado] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  const sugerido = useMemo(() => (plazo.tarifa && hasta >= desde ? cobroExtension(desde, hasta, plazo.unidad, plazo.tarifa) : null), [plazo, desde, hasta]);
  const neto = netoEditado ?? (sugerido ? String(sugerido.neto) : "");
  const guardar = (ev: React.FormEvent) => {
    ev.preventDefault();
    setError(null);
    const fd = new FormData();
    fd.set("hasta", hasta);
    fd.set("neto", neto);
    fd.set("nota", nota);
    iniciar(async () => {
      const r = await extenderArriendoAction(plazo.hitoId, fd);
      if (!r.ok) return setError(r.error);
      avisar(r.mensaje ?? "Arriendo extendido.", "ok");
      router.refresh();
      alCerrar();
    });
  };
  return (
    <VentanaModal abierta alCerrar={guardando ? () => {} : alCerrar} titulo="Extender arriendo" descripcion={titulo} ancho="max-w-md" completaEnMovil>
      <form onSubmit={guardar} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div><span className="mb-1 block text-[11px] font-semibold text-gris">Desde</span><p className="flex h-9 items-center text-[13px] text-tinta">{fechaCl(desde)}</p></div>
          <label className="block"><span className="mb-1 block text-[11px] font-semibold text-gris">Hasta *</span><input type="date" required value={hasta} min={desde} onChange={(ev) => setHasta(ev.target.value)} className={CAMPO_C} /></label>
        </div>
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold text-gris">Monto neto a cobrar *</span>
          <input inputMode="numeric" required value={neto ? Number(neto).toLocaleString("es-CL") : ""}onChange={(ev) => setNetoEditado(ev.target.value.replace(/[^\d]/g, ""))} className={`${CAMPO_C} tabular-nums`} placeholder="0" />
          <span className="mt-1 block text-xs text-gris">
            {sugerido
              ? <>Sugerido: {sugerido.detalle} × {clp(plazo.tarifa!.neto)} por {plazo.unidad === "dia" ? "día" : "mes"} = <b className="text-tinta">{clp(sugerido.neto)}</b>{netoEditado !== null && netoEditado !== String(sugerido.neto) && <> · <button type="button" onClick={() => setNetoEditado(null)} className="font-semibold text-naranjo hover:underline">usar el sugerido</button></>}</>
              : "La cotización no tiene tarifa por día o mes: escribe el monto."}
          </span>
        </label>
        <label className="block"><span className="mb-1 block text-[11px] font-semibold text-gris">Nota (opcional)</span><input value={nota} onChange={(ev) => setNota(ev.target.value)} maxLength={120} className={CAMPO_C} placeholder="Ej.: acordado con el cliente por correo" /></label>
        <p className="text-xs text-gris max-lg:hidden">Se crea un hito nuevo con este período y monto, en la misma cotización y OC. Se factura cuando se valida la devolución que cierra el arriendo, o antes si lo marcas terminado en Ventas y cobranza.</p>
        {error && <p role="alert" className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-600">{error}</p>}
        <div className={PIE_FORM}>
          <button type="button" onClick={alCerrar} disabled={guardando} className={`${BOTON_SEC} max-lg:hidden`}>Cancelar</button>
          <button type="submit" disabled={guardando || !neto || Number(neto) <= 0} className={BOTON}>{guardando ? <IconLoader2 size={15} className="animate-spin" /> : <IconCalendarPlus size={15} />} Extender y crear hito</button>
        </div>
      </form>
    </VentanaModal>
  );
}

function FormularioAjustar({ plazo, desdeActual, hastaActual, netoActual, titulo, alCerrar }: { plazo: PlazoVista; desdeActual: string; hastaActual: string; netoActual: number; titulo: string; alCerrar: () => void }) {
  const router = useRouter();
  const [guardando, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [desde, setDesde] = useState(desdeActual);
  const [hasta, setHasta] = useState(hastaActual);
  const [netoEditado, setNetoEditado] = useState<string | null>(null);
  const sugerido = useMemo(() => (plazo.tarifa && hasta >= desde ? cobroExtension(desde, hasta, plazo.unidad, plazo.tarifa) : null), [plazo, desde, hasta]);
  // Mientras no cambie la fecha, el monto es el actual; al cambiarla, el sugerido por la tarifa (se puede corregir).
  const neto = netoEditado ?? (hasta === hastaActual && desde === desdeActual ? String(netoActual) : sugerido ? String(sugerido.neto) : String(netoActual));
  const guardar = (ev: React.FormEvent) => {
    ev.preventDefault();
    setError(null);
    const fd = new FormData();
    fd.set("desde", desde);
    fd.set("hasta", hasta);
    fd.set("neto", neto);
    iniciar(async () => {
      const r = await ajustarExtensionAction(plazo.hitoId, fd);
      if (!r.ok) return setError(r.error);
      avisar(r.mensaje ?? "Extensión ajustada.", "ok");
      router.refresh();
      alCerrar();
    });
  };
  return (
    <VentanaModal abierta alCerrar={guardando ? () => {} : alCerrar} titulo="Ajustar la extensión" descripcion={titulo} ancho="max-w-md" completaEnMovil>
      <form onSubmit={guardar} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="mb-1 block text-[11px] font-semibold text-gris">Inicio *</span><input type="date" required value={desde} max={hasta || undefined} onChange={(ev) => { setDesde(ev.target.value); setNetoEditado(null); }} className={CAMPO_C} /></label>
          <label className="block"><span className="mb-1 block text-[11px] font-semibold text-gris">Término *</span><input type="date" required value={hasta} min={desde} onChange={(ev) => { setHasta(ev.target.value); setNetoEditado(null); }} className={CAMPO_C} /></label>
        </div>
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold text-gris">Monto neto a cobrar *</span>
          <input inputMode="numeric" required value={neto ? Number(neto).toLocaleString("es-CL") : ""} onChange={(ev) => setNetoEditado(ev.target.value.replace(/[^\d]/g, ""))} className={`${CAMPO_C} tabular-nums`} placeholder="0" />
          <span className="mt-1 block text-xs text-gris">
            {sugerido ? <>Según la tarifa de la cotización: {sugerido.detalle} × {clp(plazo.tarifa!.neto)} por {plazo.unidad === "dia" ? "día" : "mes"} = <b className="text-tinta">{clp(sugerido.neto)}</b>{neto !== String(sugerido.neto) && <> · <button type="button" onClick={() => setNetoEditado(String(sugerido.neto))} className="font-semibold text-naranjo hover:underline">usar ese monto</button></>}</> : "La cotización no tiene tarifa por día o mes: escribe el monto."}
          </span>
        </label>
        <p className="text-xs text-gris max-lg:hidden">Cambia el período y el monto de este hito. Si ya tiene factura no se puede ajustar. Si su cotización está en borrador se actualiza sola; si ya se envió o aceptó, el aviso al guardar dice qué hacer.</p>
        {error && <p role="alert" className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-600">{error}</p>}
        <div className={PIE_FORM}>
          <button type="button" onClick={alCerrar} disabled={guardando} className={`${BOTON_SEC} max-lg:hidden`}>Cancelar</button>
          <button type="submit" disabled={guardando || !neto || Number(neto) <= 0} className={BOTON}>{guardando ? <IconLoader2 size={15} className="animate-spin" /> : <IconCalendarEvent size={15} />} Guardar</button>
        </div>
      </form>
    </VentanaModal>
  );
}
