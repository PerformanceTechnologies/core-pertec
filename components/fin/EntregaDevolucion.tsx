"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconAlertTriangle, IconArrowBackUp, IconBellRinging, IconCamera, IconCheck, IconLink, IconLoader2, IconPhoto, IconTruckDelivery, IconX } from "@tabler/icons-react";
import VentanaModal from "@/components/inventario/VentanaModal";
import MenuOpciones from "@/components/MenuOpciones";
import MasAcciones from "@/components/fin/MasAcciones";
import { BOTON_MOVIL } from "@/components/movil/piezas";
import PlazoArriendo from "@/components/fin/PlazoArriendo";
import { avisar, confirmar } from "@/components/fin/dialogos";
import { BOTON, BOTON_SEC, CAMPO, ITEM_MENU } from "@/components/fin/estilos";
import { subirUno } from "@/components/leads/subir-uno";
import { TARJETA } from "@/lib/estilos";
import { ETIQUETA_RESULTADO, diasHastaFecha, etiquetaDevolucion, sinEntregaRegistrada, type ResultadoDevolucion, type TipoRegistro } from "@/lib/fin/arriendo-registros-modelo";
import type { PanelArriendo, RegistroVista } from "@/lib/fin/arriendo-registros";
import { avisarDevolucionArriendoAction, crearRegistroArriendoAction, eliminarRegistroArriendoAction, enlazarProductoLineaAction, marcarCobradoArriendoAction, validarRegistroArriendoAction } from "@/app/(protegido)/gestion-financiera/acciones-arriendo";

const fmt = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
const fechaCl = (iso: string) => iso.split("-").reverse().join("-");
const entidadDeFotos = (t: TipoRegistro) => (t === "entrega" ? "arriendo_entrega" : "arriendo_devolucion");
const NOMBRE: Record<TipoRegistro, string> = { entrega: "Entrega", devolucion: "Devolución" };
const TONO_RESULTADO: Record<ResultadoDevolucion, string> = {
  ok: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  danado: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  no_devuelto: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
};
// En el celular los campos miden 44 px y la letra 15 px (en pantalla grande, compactos como siempre).
const CAMPO_C = `${CAMPO} !min-h-0 !h-9 !px-2.5 !py-0 text-[13px] max-lg:!h-11 max-lg:text-[15px]`;
/** Pie de los formularios: en el celular queda fijo abajo de la ventana, con el botón principal a lo ancho. */
const PIE_FORM = "flex justify-end gap-2 border-t border-borde pt-3 max-lg:sticky max-lg:bottom-0 max-lg:-mx-5 max-lg:-mb-5 max-lg:bg-superficie max-lg:px-5 max-lg:pb-[calc(.75rem+env(safe-area-inset-bottom))] max-lg:[&>[type=submit]]:min-h-12 max-lg:[&>[type=submit]]:flex-1";
const hoyCl = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" });

/** Sube las fotos de un registro, una a una, a su subcarpeta de SharePoint. Devuelve cuántas fallaron. */
async function subirFotos(tipo: TipoRegistro, registroId: string, fotos: File[]): Promise<{ fallaron: string[] }> {
  const fallaron: string[] = [];
  for (const f of fotos) {
    const r = await subirUno(f, { entidadTipo: entidadDeFotos(tipo), entidadId: registroId, tipo: "foto" }, () => {});
    if (r.error) fallaron.push(`${f.name} (${r.error})`);
  }
  return { fallaron };
}

/**
 * Entrega y devolución de un arriendo: lo cotizado, lo entregado y lo pendiente por producto; cada registro con su
 * detalle y sus fotos (se ven en una ventana); y los equipos no devueltos, para volver a cobrarlos. Validar un registro
 * mueve el inventario (ver lib/fin/arriendo-registros.ts).
 */
export default function EntregaDevolucion({ panel, puedeAvisar = false, puedeExtender = puedeAvisar }: {
  panel: PanelArriendo;
  /** Ventas y Finanzas pueden avisarle a bodega que los equipos se van a devolver. */
  puedeAvisar?: boolean;
  /** Ventas y Finanzas pueden extender el arriendo (crea un hito que se cobra). */
  puedeExtender?: boolean;
}) {
  const [formulario, setFormulario] = useState<TipoRegistro | null>(null);
  const [avisando, setAvisando] = useState(false);
  const [verId, setVerId] = useState<string | null>(null);
  const hayParaEntregar = panel.productos.some((p) => p.porEntregar > 0);
  const hayPendiente = panel.productos.some((p) => p.cuenta.pendiente > 0);
  const noDevueltos = panel.registros.filter((r) => r.estado === "validado").flatMap((r) => r.lineas.filter((l) => l.resultado === "no_devuelto").map((l) => ({ ...l, fecha: r.fecha })));
  const ver = panel.registros.find((r) => r.id === verId) ?? null;

  // El hito de una extensión no lleva entrega ni devolución: solo dice de qué arriendo es.
  if (panel.plazo?.esExtensionDe) {
    return <div className={TARJETA}><PlazoArriendo plazo={panel.plazo} codigo={panel.hito.codigo} cliente={panel.hito.clienteNombre} cerrado={false} puedeExtender={puedeExtender} /></div>;
  }

  if (panel.productos.length === 0) {
    return (
      <div className="space-y-3">
        <div className={`${TARJETA} p-4 text-sm text-gris`}>
          <p className="flex items-start gap-2"><IconAlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" /> La cotización de este arriendo no tiene productos del inventario enlazados. {panel.sinEnlace.length > 0 ? "Enlaza cada línea con su producto para poder registrar la entrega y la devolución." : "Elige los productos desde el inventario en cada línea de la cotización."}</p>
        </div>
        {panel.sinEnlace.length > 0 && <EnlazarLineas panel={panel} />}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className={`${TARJETA} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-2 border-b border-borde px-4 py-3">
          <div className="min-w-[min(100%,14rem)] flex-1">
            <p className="text-sm font-bold text-tinta">{panel.cerrado ? "Arriendo devuelto" : "Equipos del arriendo"}</p>
            <p className="text-xs text-gris">{panel.hito.codigo}{panel.hito.clienteNombre ? ` · ${panel.hito.clienteNombre}` : ""}</p>
          </div>
          <span className="contents max-lg:hidden">
            <button type="button" onClick={() => setFormulario("entrega")} disabled={!hayParaEntregar} className={BOTON} title={hayParaEntregar ? undefined : "Ya se entregó todo lo cotizado"}><IconTruckDelivery size={15} /> Registrar entrega</button>
            <button type="button" onClick={() => setFormulario("devolucion")} disabled={!hayPendiente} className={BOTON_SEC} title={hayPendiente ? undefined : "No hay equipos pendientes de devolver"}><IconArrowBackUp size={15} /> Registrar devolución</button>
            {puedeAvisar && !panel.cerrado && <button type="button" onClick={() => setAvisando(true)} className={BOTON_SEC}><IconBellRinging size={15} /> {panel.aviso ? "Volver a avisar a bodega" : "Avisar a bodega"}</button>}
          </span>
          {/* Celular: lo que toca ahora a lo ancho (entregar mientras falte; si no, devolver); lo demás en «Opciones». */}
          {(hayParaEntregar || hayPendiente || (puedeAvisar && !panel.cerrado)) && (
            <div className="flex w-full items-center gap-2 lg:hidden">
              {hayParaEntregar ? (
                <button type="button" onClick={() => setFormulario("entrega")} className={`${BOTON_MOVIL} flex-1`}><IconTruckDelivery size={18} /> Registrar entrega</button>
              ) : hayPendiente ? (
                <button type="button" onClick={() => setFormulario("devolucion")} className={`${BOTON_MOVIL} flex-1`}><IconArrowBackUp size={18} /> Registrar devolución</button>
              ) : <span className="flex-1" />}
              {((hayParaEntregar && hayPendiente) || (puedeAvisar && !panel.cerrado)) && (
                <MenuOpciones className="shrink-0">
                  {hayParaEntregar && hayPendiente && <button type="button" onClick={() => setFormulario("devolucion")} className={ITEM_MENU}><IconArrowBackUp size={15} className="text-gris" /> Registrar devolución</button>}
                  {puedeAvisar && !panel.cerrado && <button type="button" onClick={() => setAvisando(true)} className={ITEM_MENU}><IconBellRinging size={15} className="text-gris" /> {panel.aviso ? "Volver a avisar a bodega" : "Avisar a bodega"}</button>}
                </MenuOpciones>
              )}
            </div>
          )}
        </div>
        {panel.plazo && <PlazoArriendo plazo={panel.plazo} codigo={panel.hito.codigo} cliente={panel.hito.clienteNombre} cerrado={panel.cerrado} puedeExtender={puedeExtender} />}
        {/* Celular: una fila por equipo (lo pendiente a la derecha; el resto de la cuenta en gris). */}
        <ul className="divide-y divide-borde/60 text-[13px] lg:hidden">
          {panel.productos.map((p) => (
            <li key={p.productoId} className="px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 font-semibold text-tinta">{p.nombre}</p>
                <span className={`shrink-0 font-bold tabular-nums ${p.cuenta.pendiente > 0 ? "text-tinta" : "text-gris-suave"}`}>{p.cuenta.pendiente > 0 ? `${fmt(p.cuenta.pendiente)} afuera` : "—"}</span>
              </div>
              <p className="mt-0.5 text-xs text-gris">
                {fmt(p.cuenta.entregado)} de {fmt(p.cotizado)} entregado · {fmt(p.cuenta.devueltoBueno + p.cuenta.devueltoDanado)} devuelto
                {p.cuenta.devueltoDanado > 0 && <span className="text-amber-700 dark:text-amber-300"> ({fmt(p.cuenta.devueltoDanado)} dañado)</span>}
                {p.cuenta.noDevuelto > 0 && <span className="font-bold text-rose-600"> · no devuelto {fmt(p.cuenta.noDevuelto)}</span>}
              </p>
            </li>
          ))}
        </ul>
        <div className="overflow-x-auto max-lg:hidden">
          <table className="w-full min-w-[34rem] text-[13px]">
            <thead>
              <tr className="text-left text-[10px] font-semibold uppercase tracking-wide text-gris">
                <th className="px-4 py-2">Equipo</th><th className="px-2 py-2 text-right">Cotizado</th><th className="px-2 py-2 text-right">Entregado</th><th className="px-2 py-2 text-right">Devuelto</th><th className="px-2 py-2 text-right">No devuelto</th><th className="px-4 py-2 text-right">Pendiente</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borde/60">
              {panel.productos.map((p) => (
                <tr key={p.productoId}>
                  <td className="px-4 py-2"><span className="font-semibold text-tinta">{p.nombre}</span>{p.sku && <span className="block font-mono text-[11px] text-gris">{p.sku}</span>}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-gris">{fmt(p.cotizado)}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-gris">{fmt(p.cuenta.entregado)}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-gris">{fmt(p.cuenta.devueltoBueno + p.cuenta.devueltoDanado)}{p.cuenta.devueltoDanado > 0 && <span className="block text-[10px] text-amber-700 dark:text-amber-300">{fmt(p.cuenta.devueltoDanado)} dañado</span>}</td>
                  <td className={`px-2 py-2 text-right tabular-nums ${p.cuenta.noDevuelto > 0 ? "font-bold text-rose-600" : "text-gris"}`}>{fmt(p.cuenta.noDevuelto)}</td>
                  <td className={`px-4 py-2 text-right font-bold tabular-nums ${p.cuenta.pendiente > 0 ? "text-tinta" : "text-gris-suave"}`}>{fmt(p.cuenta.pendiente)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {panel.aviso && !panel.cerrado && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-sm text-tinta">
          <IconBellRinging size={16} className="shrink-0 text-sky-600" />
          <p className="min-w-0 flex-1">
            <b className="text-sky-700 dark:text-sky-300">Devolución anunciada para el {fechaCl(panel.aviso.fechaEstimada)}</b> ({etiquetaDevolucion(diasHastaFecha(hoyCl(), panel.aviso.fechaEstimada))}).
            <span className="block text-xs text-gris max-lg:hidden">Avisó {panel.aviso.enviadoPor.split("@")[0]}{panel.aviso.nota ? ` · ${panel.aviso.nota}` : ""}</span>
          </p>
          {!puedeAvisar && hayPendiente && <button type="button" onClick={() => setFormulario("devolucion")} className={BOTON}><IconArrowBackUp size={15} /> Registrar devolución</button>}
        </div>
      )}
      {sinEntregaRegistrada(panel.registros) && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-tinta">
          <IconAlertTriangle size={16} className="shrink-0 text-amber-600" />
          <p className="min-w-0 flex-1"><b className="text-amber-700 dark:text-amber-300">Sin entrega registrada.</b><span className="max-lg:hidden"> El seguimiento todavía no cuenta estos equipos como afuera. Si ya salieron, regístralo (puedes marcar «ya salió antes» para no mover el inventario).</span></p>
          <button type="button" onClick={() => setFormulario("entrega")} disabled={!hayParaEntregar} className={`${BOTON_SEC} max-lg:hidden`}><IconTruckDelivery size={15} /> Registrar entrega</button>
        </div>
      )}
      {panel.sinEnlace.length > 0 && <EnlazarLineas panel={panel} />}
      {noDevueltos.length > 0 && <NoDevueltos lineas={noDevueltos} />}

      <div className={`${TARJETA} divide-y divide-borde`}>
        {panel.registros.length === 0 && <p className="px-4 py-5 text-center text-sm text-gris">Todavía no hay entregas ni devoluciones registradas.</p>}
        {[...panel.registros].reverse().map((r) => <FilaRegistro key={r.id} r={r} abrir={() => setVerId(r.id)} />)}
      </div>

      {formulario && <FormularioRegistro key={formulario} tipo={formulario} panel={panel} alCerrar={() => setFormulario(null)} />}
      {ver && <DetalleRegistro r={ver} alCerrar={() => setVerId(null)} />}
      {avisando && <FormularioAviso panel={panel} alCerrar={() => setAvisando(false)} />}
    </div>
  );
}

function ChipEstado({ r }: { r: RegistroVista }) {
  return r.estado === "validado"
    ? <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Validado</span>
    : <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">Pendiente de validar</span>;
}

function ChipSinMovimiento() {
  return <span title="Se registró como «ya salió antes»: no movió el inventario." className="rounded-full bg-tinta/[0.06] px-2 py-0.5 text-[11px] font-semibold text-gris">Sin movimiento de inventario</span>;
}

/** Líneas de una cotización aceptada escritas a mano: se enlazan al producto del inventario para poder seguirlas. */
function EnlazarLineas({ panel }: { panel: PanelArriendo }) {
  return (
    <div className={`${TARJETA} p-4`}>
      <p className="flex items-center gap-2 text-sm font-bold text-tinta"><IconLink size={16} className="text-naranjo" /> Enlazar con el inventario</p>
      <p className="mb-2 text-xs text-gris max-lg:hidden">Estas líneas se escribieron a mano. Elige el producto del inventario de cada una: no cambia el texto, el precio ni los montos de la cotización.</p>
      <ul className="space-y-2">{panel.sinEnlace.map((l) => <FilaEnlace key={l.id} l={l} catalogo={panel.catalogo} />)}</ul>
    </div>
  );
}

function FilaEnlace({ l, catalogo }: { l: PanelArriendo["sinEnlace"][number]; catalogo: PanelArriendo["catalogo"] }) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [productoId, setProductoId] = useState("");
  const enlazar = () => {
    if (!productoId) return avisar("Elige el producto.");
    iniciar(async () => {
      const r = await enlazarProductoLineaAction(l.id, productoId);
      if (!r.ok) return avisar(r.error);
      avisar("Línea enlazada con el inventario.", "ok");
      router.refresh();
    });
  };
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-xl border border-borde p-2.5">
      <span className="min-w-0 flex-1 basis-48 text-sm text-tinta"><b>{fmt(l.cantidad)}</b> × {l.descripcion}</span>
      <select value={productoId} onChange={(e) => setProductoId(e.target.value)} aria-label={`Producto del inventario para ${l.descripcion}`} className={`${CAMPO_C} max-w-xs flex-1 max-lg:max-w-none max-lg:basis-full`}>
        <option value="">Elige el producto…</option>
        {catalogo.map((p) => <option key={p.id} value={p.id}>{p.sku ? `[${p.sku}] ` : ""}{p.nombre}</option>)}
      </select>
      <button type="button" onClick={enlazar} disabled={pendiente || !productoId} className={`${BOTON_SEC} max-lg:w-full`}>{pendiente ? <IconLoader2 size={15} className="animate-spin" /> : <IconLink size={15} />} Enlazar</button>
    </li>
  );
}

function FilaRegistro({ r, abrir }: { r: RegistroVista; abrir: () => void }) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const resumen = r.lineas.map((l) => `${fmt(l.cantidad)} ${l.producto}${l.resultado ? ` (${ETIQUETA_RESULTADO[l.resultado].toLowerCase()})` : ""}`).join(" · ");

  const validar = async () => {
    const ok = await confirmar({
      titulo: `¿Validar la ${NOMBRE[r.tipo].toLowerCase()}?`,
      ayuda: r.tipo === "entrega" ? "Los equipos salen de la bodega y quedan con el cliente en el inventario." : "Lo bueno entra al stock y lo dañado a «No operativo» de la bodega. Lo no devuelto queda anotado para cobrarlo.",
      boton: "Validar",
    });
    if (!ok) return;
    iniciar(async () => {
      const x = await validarRegistroArriendoAction(r.id);
      if (!x.ok) return avisar(x.error);
      avisar(x.cerrado ? "Devolución validada: el arriendo quedó terminado." : `${NOMBRE[r.tipo]} validada.`, "ok");
      router.refresh();
    });
  };
  const eliminar = async () => {
    if (!(await confirmar({ titulo: `¿Eliminar este registro de ${NOMBRE[r.tipo].toLowerCase()}?`, ayuda: "Se borran también sus fotos. No ha movido inventario.", boton: "Eliminar", peligro: true }))) return;
    iniciar(async () => {
      const x = await eliminarRegistroArriendoAction(r.id);
      if (!x.ok) return avisar(x.error);
      router.refresh();
    });
  };

  return (
    <>
    {/* Celular: toda la fila abre las fotos y el detalle; a la vista solo «Validar» (si falta) y el resto en «⋯». */}
    <div className="lg:hidden">
      <button type="button" onClick={abrir} className="flex w-full items-start gap-3 px-4 py-3 text-left active:bg-tinta/[0.03]">
        <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${r.tipo === "entrega" ? "bg-sky-500/12 text-sky-700 dark:text-sky-300" : "bg-violet-500/12 text-violet-700 dark:text-violet-300"}`}>
          {r.tipo === "entrega" ? <IconTruckDelivery size={19} /> : <IconArrowBackUp size={19} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-3">
            <span className="min-w-0 truncate text-[15px] font-semibold text-tinta">{NOMBRE[r.tipo]}</span>
            <span className="shrink-0 text-sm font-semibold tabular-nums text-tinta">{fechaCl(r.fecha)}</span>
          </span>
          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-gris">
            <span className={`shrink-0 font-semibold ${r.estado === "validado" ? "text-ok" : "text-amber-700 dark:text-amber-300"}`}>{r.estado === "validado" ? "Validado" : "Por validar"}</span>
            <span aria-hidden>·</span>
            <span className="min-w-0 truncate">{resumen || "Sin equipos"}{r.fotos.length > 0 ? ` · ${r.fotos.length} foto(s)` : ""}</span>
          </span>
        </span>
      </button>
      {r.estado === "borrador" && (
        <div className="flex items-center gap-2 px-4 pb-3">
          <button type="button" onClick={validar} disabled={pendiente} className={`${BOTON} flex-1`}>{pendiente ? <IconLoader2 size={15} className="animate-spin" /> : <IconCheck size={15} />} Validar</button>
          <MasAcciones>
            <button type="button" onClick={eliminar} disabled={pendiente} className={`${BOTON_SEC} text-alerta`}><IconX size={15} /> Eliminar registro</button>
          </MasAcciones>
        </div>
      )}
    </div>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 max-lg:hidden">
      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${r.tipo === "entrega" ? "bg-sky-500/12 text-sky-700 dark:text-sky-300" : "bg-violet-500/12 text-violet-700 dark:text-violet-300"}`}>
        {r.tipo === "entrega" ? <IconTruckDelivery size={17} /> : <IconArrowBackUp size={17} />}
      </span>
      <div className="min-w-0 flex-1 basis-56">
        <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-tinta">{NOMBRE[r.tipo]} · {fechaCl(r.fecha)} <ChipEstado r={r} />{r.sinMovimiento && <ChipSinMovimiento />}</p>
        <p className="truncate text-xs text-gris" title={resumen}>{resumen}</p>
        <p className="text-[11px] text-gris-suave">{r.almacen ?? "Sin bodega"} · {r.registradoPor?.split("@")[0]}{r.validadoPor ? ` · validó ${r.validadoPor.split("@")[0]}` : ""}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={abrir} className={BOTON_SEC}><IconPhoto size={15} /> Fotos y detalle{r.fotos.length > 0 ? ` (${r.fotos.length})` : ""}</button>
        {r.estado === "borrador" && (
          <>
            <button type="button" onClick={validar} disabled={pendiente} className={BOTON}>{pendiente ? <IconLoader2 size={15} className="animate-spin" /> : <IconCheck size={15} />} Validar</button>
            <button type="button" onClick={eliminar} disabled={pendiente} aria-label="Eliminar el registro" title="Eliminar" className="grid h-9 w-9 place-items-center rounded-lg text-gris transition hover:bg-rose-500/10 hover:text-rose-600"><IconX size={16} /></button>
          </>
        )}
      </div>
    </div>
    </>
  );
}

function NoDevueltos({ lineas }: { lineas: (RegistroVista["lineas"][number] & { fecha: string })[] }) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  return (
    <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/[0.07] p-4">
      <p className="flex items-center gap-2 text-sm font-bold text-rose-700 dark:text-rose-300"><IconAlertTriangle size={16} /> Equipos no devueltos: por cobrar</p>
      <ul className="mt-2 space-y-1.5">
        {lineas.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 text-tinta"><b>{fmt(l.cantidad)}</b> × {l.producto}<span className="text-xs text-gris"> · anotado el {fechaCl(l.fecha)}{l.nota ? ` · ${l.nota}` : ""}</span></span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-gris max-lg:min-h-11 max-lg:text-sm">
              <input type="checkbox" checked={l.cobrado} disabled={pendiente} onChange={(e) => iniciar(async () => { const x = await marcarCobradoArriendoAction(l.id, e.target.checked); if (!x.ok) avisar(x.error); else router.refresh(); })} className="accent-[var(--color-naranjo)]" />
              {l.cobrado ? "Cobrado" : "Marcar como cobrado"}
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Miniaturas de las fotos elegidas, con su botón para quitarlas. */
function FotosElegidas({ fotos, quitar }: { fotos: File[]; quitar: (i: number) => void }) {
  const urls = useMemo(() => fotos.map((f) => URL.createObjectURL(f)), [fotos]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  if (!fotos.length) return null;
  return (
    <ul className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
      {fotos.map((f, i) => (
        <li key={`${f.name}-${i}`} className="relative aspect-square overflow-hidden rounded-lg border border-borde bg-tinta/[0.04]">
          {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local de un archivo recién elegido */}
          <img src={urls[i]} alt={f.name} className="h-full w-full object-cover" />
          <button type="button" onClick={() => quitar(i)} aria-label={`Quitar ${f.name}`} className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/60 text-white"><IconX size={13} /></button>
        </li>
      ))}
    </ul>
  );
}

function SelectorDeFotos({ fotos, ponerFotos }: { fotos: File[]; ponerFotos: (f: File[]) => void }) {
  const entrada = useRef<HTMLInputElement>(null);
  return (
    <div>
      <input ref={entrada} type="file" multiple accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { ponerFotos([...fotos, ...Array.from(e.target.files ?? [])]); e.target.value = ""; }} />
      <button type="button" onClick={() => entrada.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-borde px-4 py-4 text-sm font-semibold text-tinta transition hover:border-naranjo/50">
        <IconCamera size={20} className="text-naranjo" /> Tomar o elegir fotos
      </button>
      <FotosElegidas fotos={fotos} quitar={(i) => ponerFotos(fotos.filter((_, j) => j !== i))} />
    </div>
  );
}

type Linea = { ok: string; danado: string; noDevuelto: string; nota: string; cantidad: string };

function FormularioRegistro({ tipo, panel, alCerrar }: { tipo: TipoRegistro; panel: PanelArriendo; alCerrar: () => void }) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fotos, setFotos] = useState<File[]>([]);
  const [validar, setValidar] = useState(tipo === "entrega");
  const [fecha, setFecha] = useState(hoyCl());
  const [almacenId, setAlmacenId] = useState(panel.registros.at(-1)?.almacen ? panel.almacenes.find((a) => a.nombre === panel.registros.at(-1)!.almacen)?.id ?? "" : "");
  const [guia, setGuia] = useState("");
  const [sinMover, setSinMover] = useState(false);
  const [detalle, setDetalle] = useState("");
  const filas = panel.productos.filter((p) => (tipo === "entrega" ? p.porEntregar > 0 : p.cuenta.pendiente > 0));
  const [lineas, setLineas] = useState<Record<string, Linea>>(() => Object.fromEntries(filas.map((p) => [p.productoId, { ok: "", danado: "", noDevuelto: "", nota: "", cantidad: tipo === "entrega" ? String(p.porEntregar) : "" }])));
  const cambiar = (id: string, c: Partial<Linea>) => setLineas((x) => ({ ...x, [id]: { ...x[id], ...c } }));

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    const fd = new FormData();
    fd.set("fecha", fecha);
    fd.set("almacenId", sinMover ? "" : almacenId);
    if (sinMover) fd.set("sinMovimiento", "1");
    fd.set("guiaDespacho", guia);
    fd.set("detalle", detalle);
    fd.set("lineas", JSON.stringify(filas.map((p) => (tipo === "entrega" ? { productoId: p.productoId, cantidad: lineas[p.productoId].cantidad } : { productoId: p.productoId, ...lineas[p.productoId] }))));
    const r = await crearRegistroArriendoAction(panel.hito.id, tipo, fd);
    if (!r.ok || !r.id) { setEnviando(false); return setError(r.ok ? "No se pudo crear el registro." : r.error); }
    const sub = await subirFotos(tipo, r.id, fotos);
    let mensaje = `${NOMBRE[tipo]} registrada.`;
    if (validar) {
      const v = await validarRegistroArriendoAction(r.id);
      mensaje = v.ok ? (v.cerrado ? "Devolución validada: el arriendo quedó terminado." : `${NOMBRE[tipo]} validada.`) : `Registrada, pero no se pudo validar: ${v.error}`;
      if (!v.ok) avisar(mensaje);
      else avisar(mensaje, "ok");
    } else avisar(mensaje, "ok");
    if (sub.fallaron.length) avisar(`No se pudieron subir ${sub.fallaron.length} foto(s): ${sub.fallaron.join(", ")}. Súbelas desde «Fotos y detalle».`);
    setEnviando(false);
    router.refresh();
    alCerrar();
  };

  return (
    <VentanaModal abierta alCerrar={enviando ? () => {} : alCerrar} titulo={tipo === "entrega" ? "Registrar entrega" : "Registrar devolución"} descripcion={`${panel.hito.codigo}${panel.hito.clienteNombre ? ` · ${panel.hito.clienteNombre}` : ""}`} ancho="max-w-2xl" completaEnMovil>
      <form onSubmit={enviar} className="space-y-4">
        {tipo === "entrega" && (
          <label className="flex items-start gap-2 rounded-xl border border-borde px-3 py-2.5 text-sm text-tinta">
            <input type="checkbox" checked={sinMover} onChange={(e) => setSinMover(e.target.checked)} className="mt-0.5 accent-[var(--color-naranjo)]" />
            <span>Estos equipos ya salieron antes: solo registrar<span className="block text-xs text-gris max-lg:hidden">Para arriendos que empezaron antes de usar este registro. Queda anotado como entregado, pero no baja el stock de ninguna bodega.</span></span>
          </label>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block"><span className="mb-1 block text-[11px] font-semibold text-gris">Fecha *</span><input type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} className={CAMPO_C} /></label>
          {!sinMover && (
            <label className="block sm:col-span-2"><span className="mb-1 block text-[11px] font-semibold text-gris">{tipo === "entrega" ? "Sale de la bodega *" : "Vuelve a la bodega *"}</span>
              <select required value={almacenId} onChange={(e) => setAlmacenId(e.target.value)} className={CAMPO_C}><option value="">Elige la bodega…</option>{panel.almacenes.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}</select>
            </label>
          )}
        </div>

        <div>
          <p className="mb-1.5 text-xs font-semibold text-gris">{tipo === "entrega" ? "Qué sale" : "Cómo vuelve cada equipo"}</p>
          <ul className="space-y-2">
            {filas.map((p) => {
              const l = lineas[p.productoId];
              return (
                <li key={p.productoId} className="rounded-xl border border-borde p-3">
                  <p className="text-sm font-semibold text-tinta">{p.nombre} <span className="text-xs font-normal text-gris">· {tipo === "entrega" ? `por entregar ${fmt(p.porEntregar)}` : `pendientes ${fmt(p.cuenta.pendiente)}`}{p.unidad ? ` ${p.unidad}` : ""}</span></p>
                  {tipo === "entrega" ? (
                    <label className="mt-2 block max-w-[10rem] max-lg:max-w-none"><span className="mb-1 block text-[11px] font-semibold text-gris">Cantidad</span><input type="number" min="0" max={p.porEntregar} step="any" inputMode="decimal" value={l.cantidad} onChange={(e) => cambiar(p.productoId, { cantidad: e.target.value })} className={CAMPO_C} /></label>
                  ) : (
                    <>
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        {([["ok", "Buen estado"], ["danado", "Dañado"], ["noDevuelto", "No devuelto"]] as const).map(([k, et]) => (
                          <label key={k} className="block"><span className="mb-1 block text-[11px] font-semibold text-gris">{et}</span><input type="number" min="0" max={p.cuenta.pendiente} step="any" inputMode="decimal" value={l[k]} onChange={(e) => cambiar(p.productoId, { [k]: e.target.value })} className={CAMPO_C} placeholder="0" /></label>
                        ))}
                      </div>
                      <input value={l.nota} onChange={(e) => cambiar(p.productoId, { nota: e.target.value })} maxLength={300} className={`${CAMPO_C} mt-2`} placeholder="Nota de este equipo (opcional): qué le pasó, qué falta…" />
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          {tipo === "devolucion" && (
            <>
              <button type="button" onClick={() => setLineas(Object.fromEntries(filas.map((p) => [p.productoId, { ...lineas[p.productoId], ok: String(p.cuenta.pendiente), danado: "", noDevuelto: "" }])))} className="mt-2 text-xs font-semibold text-naranjo hover:underline max-lg:min-h-11 max-lg:w-full max-lg:rounded-xl max-lg:border max-lg:border-naranjo/40 max-lg:text-sm">Todo vuelve en buen estado</button>
              <p className="mt-2 flex items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-tinta/80 max-lg:hidden"><IconAlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600" /><span>Lo que vuelve en buen estado entra al stock. Lo dañado entra a la bodega pero aparte, en «No operativo», sin sumar al stock. Lo no devuelto no entra y queda anotado en el hito para cobrarlo. El producto solo queda «no operativo» si no le queda ninguna unidad buena.</span></p>
            </>
          )}
        </div>

        {tipo === "entrega" && <label className="block"><span className="mb-1 block text-[11px] font-semibold text-gris">N° de guía de despacho (opcional)</span><input value={guia} onChange={(e) => setGuia(e.target.value)} maxLength={40} className={CAMPO_C} /></label>}
        <label className="block"><span className="mb-1 block text-[11px] font-semibold text-gris">{tipo === "entrega" ? "Detalle: cómo salen los equipos" : "Detalle: cómo llegaron los equipos"}</span>
          <textarea value={detalle} onChange={(e) => setDetalle(e.target.value)} rows={3} maxLength={4000} className={`${CAMPO} min-h-20 resize-y text-[13px]`} placeholder={tipo === "entrega" ? "Estado, accesorios, cables, número de serie…" : "Estado al llegar, golpes, faltantes, limpieza…"} />
        </label>
        <div><p className="mb-1.5 text-xs font-semibold text-gris">Fotos <span className="font-normal max-lg:hidden">(se guardan en SharePoint, en la carpeta del hito)</span></p><SelectorDeFotos fotos={fotos} ponerFotos={setFotos} /></div>

        <label className="flex items-start gap-2 text-sm text-tinta"><input type="checkbox" checked={validar} onChange={(e) => setValidar(e.target.checked)} className="mt-0.5 accent-[var(--color-naranjo)] max-lg:size-5" /><span>{tipo === "entrega" ? "Confirmar la entrega ahora (mueve el inventario)" : "Validar la devolución ahora (mueve el inventario)"}<span className="block text-xs text-gris max-lg:hidden">Si no, queda pendiente y la valida cualquiera con acceso, después de revisar las fotos.</span></span></label>

        {error && <p role="alert" className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-600">{error}</p>}
        <div className={PIE_FORM}>
          <button type="button" onClick={alCerrar} disabled={enviando} className={`${BOTON_SEC} max-lg:hidden`}>Cancelar</button>
          <button type="submit" disabled={enviando || filas.length === 0} className={BOTON}>{enviando ? <IconLoader2 size={15} className="animate-spin" /> : <IconCheck size={15} />} {enviando ? "Guardando…" : validar ? (tipo === "entrega" ? "Registrar y confirmar" : "Registrar y validar") : "Registrar"}</button>
        </div>
      </form>
    </VentanaModal>
  );
}

/** El registro completo en una ventana: detalle, equipos con su resultado y las fotos (se amplían al tocarlas). */
function DetalleRegistro({ r, alCerrar }: { r: RegistroVista; alCerrar: () => void }) {
  const router = useRouter();
  const [ampliada, setAmpliada] = useState<string | null>(null);
  const [nuevas, setNuevas] = useState<File[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const url = (id: string) => `/api/gestion-financiera/adjunto/${id}`;

  const subir = async () => {
    setSubiendo(true);
    const x = await subirFotos(r.tipo, r.id, nuevas);
    setSubiendo(false);
    if (x.fallaron.length) avisar(`No se pudieron subir: ${x.fallaron.join(", ")}`);
    else avisar("Fotos guardadas en SharePoint.", "ok");
    setNuevas([]);
    router.refresh();
  };

  return (
    <VentanaModal abierta alCerrar={alCerrar} titulo={`${NOMBRE[r.tipo]} · ${fechaCl(r.fecha)}`} descripcion={`${r.almacen ?? "Sin bodega"} · registró ${r.registradoPor?.split("@")[0] ?? "—"}${r.validadoPor ? ` · validó ${r.validadoPor.split("@")[0]}` : ""}`} ancho="max-w-3xl" completaEnMovil>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2"><ChipEstado r={r} />{r.sinMovimiento && <ChipSinMovimiento />}{r.guiaDespacho && <span className="rounded-full bg-tinta/[0.06] px-2.5 py-0.5 text-[11px] font-semibold text-gris">Guía {r.guiaDespacho}</span>}</div>
        <div>
          <p className="mb-1 text-xs font-semibold text-gris">Equipos</p>
          <ul className="divide-y divide-borde rounded-xl border border-borde text-sm">
            {r.lineas.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1"><b>{fmt(l.cantidad)}</b> × {l.producto}{l.nota && <span className="block text-xs text-gris">{l.nota}</span>}</span>
                {l.resultado && <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONO_RESULTADO[l.resultado]}`}>{ETIQUETA_RESULTADO[l.resultado]}</span>}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold text-gris">Detalle</p>
          <p className="whitespace-pre-line rounded-xl bg-tinta/[0.03] px-3 py-2.5 text-sm text-tinta">{r.detalle ?? <span className="text-gris">Sin detalle.</span>}</p>
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold text-gris">Fotos ({r.fotos.length})</p>
          {ampliada ? (
            <div className="space-y-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- foto protegida del Core, sin optimizador */}
              <img src={url(ampliada)} alt="Foto ampliada" className="mx-auto max-h-[60vh] rounded-xl object-contain" />
              <div className="flex justify-between gap-2"><button type="button" onClick={() => setAmpliada(null)} className={BOTON_SEC}>Volver a las fotos</button><a href={url(ampliada)} target="_blank" rel="noopener" className={BOTON_SEC}>Abrir en otra pestaña</a></div>
            </div>
          ) : r.fotos.length > 0 ? (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {r.fotos.map((f) => (
                <li key={f.id}>
                  <button type="button" onClick={() => setAmpliada(f.id)} className="block aspect-square w-full overflow-hidden rounded-lg border border-borde bg-tinta/[0.04] transition hover:border-naranjo/50" title={f.nombre}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- foto protegida del Core, sin optimizador */}
                    <img src={url(f.id)} alt={f.nombre} loading="lazy" className="h-full w-full object-cover" />
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-gris">Todavía no hay fotos.</p>}
        </div>
        {r.estado === "borrador" && (
          <div className="space-y-2 border-t border-borde pt-3">
            <p className="text-xs font-semibold text-gris">Agregar fotos</p>
            <SelectorDeFotos fotos={nuevas} ponerFotos={setNuevas} />
            {nuevas.length > 0 && <div className="flex justify-end"><button type="button" onClick={subir} disabled={subiendo} className={`${BOTON} max-lg:w-full`}>{subiendo ? <IconLoader2 size={15} className="animate-spin" /> : <IconCheck size={15} />} Subir {nuevas.length} foto(s)</button></div>}
          </div>
        )}
      </div>
    </VentanaModal>
  );
}

/** Aviso a bodega: fecha estimada y nota. Le llega a los administradores de inventario por la campana, Mi Día y correo. */
function FormularioAviso({ panel, alCerrar }: { panel: PanelArriendo; alCerrar: () => void }) {
  const router = useRouter();
  const [enviando, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fecha, setFecha] = useState(panel.aviso?.fechaEstimada ?? hoyCl());
  const [nota, setNota] = useState("");
  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const fd = new FormData();
    fd.set("fecha", fecha);
    fd.set("nota", nota);
    iniciar(async () => {
      const r = await avisarDevolucionArriendoAction(panel.hito.id, fd);
      if (!r.ok) return setError(r.error);
      avisar(r.mensaje ?? "Aviso enviado.", "ok");
      router.refresh();
      alCerrar();
    });
  };
  return (
    <VentanaModal abierta alCerrar={enviando ? () => {} : alCerrar} titulo="Avisar a bodega" descripcion={`${panel.hito.codigo}${panel.hito.clienteNombre ? ` · ${panel.hito.clienteNombre}` : ""}`} ancho="max-w-lg" completaEnMovil>
      <form onSubmit={enviar} className="space-y-4">
        <p className="text-sm text-gris max-lg:hidden">Avisa que los equipos se van a devolver, para que bodega esté lista y valide la recepción.</p>
        <label className="block"><span className="mb-1 block text-[11px] font-semibold text-gris">Fecha en que se devuelven *</span><input type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} className={CAMPO_C} /></label>
        <label className="block"><span className="mb-1 block text-[11px] font-semibold text-gris">Nota para bodega (opcional)</span>
          <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={3} maxLength={600} className={`${CAMPO} min-h-20 resize-y text-[13px]`} placeholder="Quién los trae, a qué hora, qué esperan que revisen…" />
        </label>
        {panel.destinatariosAviso.length > 0 ? (
          <p className="rounded-lg bg-sky-500/10 px-3 py-2 text-xs text-tinta/80">Le llegará a <b>{panel.destinatariosAviso.map((c) => c.split("@")[0]).join(", ")}</b> (administradores de inventario) por la campana, Mi Día y correo.</p>
        ) : (
          <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-tinta/80"><IconAlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600" /> No hay administradores de inventario a quienes avisar. Asigna el rol «Administrador de inventario» en Usuarios.</p>
        )}
        {error && <p role="alert" className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-600">{error}</p>}
        <div className={PIE_FORM}>
          <button type="button" onClick={alCerrar} disabled={enviando} className={`${BOTON_SEC} max-lg:hidden`}>Cancelar</button>
          <button type="submit" disabled={enviando || panel.destinatariosAviso.length === 0} className={BOTON}>{enviando ? <IconLoader2 size={15} className="animate-spin" /> : <IconBellRinging size={15} />} Enviar aviso</button>
        </div>
      </form>
    </VentanaModal>
  );
}
