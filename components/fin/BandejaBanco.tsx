"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { IconChevronDown, IconLink, IconSparkles, IconUpload, IconWand } from "@tabler/icons-react";
import { pedirSugerenciasIaAction } from "@/app/(protegido)/gestion-financiera/acciones-tesoreria";
import { clp, fechaCl } from "@/lib/fin/reglas";
import type { MovimientoVista } from "@/lib/fin/datos";
import { ETIQUETA_ORIGEN } from "@/lib/fin/clasificacion";
import type { SugeridoRevision } from "@/lib/fin/sugeridos-revision";
import type { ResumenNomina } from "@/lib/fin/nomina-calce";
import { Chip } from "./piezas";
import type { OpcionCategoria, OpcionSubcategoria } from "./SelectorClasificacion";
import { BOTON, BOTON_SEC, BotonAccion, ConVentana } from "./ui";
import PanelMovimiento from "./PanelMovimiento";
import RevisarCalces, { type CalceSugerido } from "./RevisarCalces";
import RevisarSugerencias from "./RevisarSugerencias";
import { BOTON_MOVIL } from "@/components/movil/piezas";

export type { CalceSugerido };

interface Ref { id: string; nombre: string }

/** Subir la cartola de una cuenta (CSV o Excel). Detecta columnas y no duplica lo ya cargado. */
export function ImportarCartola({ cuentas, movil = false }: { cuentas: Ref[]; /** Celular: el botón a lo ancho (la acción principal) y la cuenta arriba, solo si hay más de una. */ movil?: boolean }) {
  const router = useRouter();
  const [cuenta, setCuenta] = useState(cuentas[0]?.id ?? "");
  const [estado, setEstado] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  if (cuentas.length === 0) return <p className="text-xs text-gris">Para importar cartolas, crea primero tus cuentas en <Link href="/gestion-financiera/configuracion?ver=cuentas" className="font-semibold text-naranjo hover:underline">Configuración → Cuentas</Link>.</p>;
  const subir = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setSubiendo(true);
    setEstado(null);
    const fd = new FormData();
    fd.set("archivo", f);
    fd.set("cuentaId", cuenta);
    const r = await fetch("/api/gestion-financiera/cartola", { method: "POST", body: fd }).then((x) => x.json()).catch(() => ({ error: "No se pudo subir." }));
    setSubiendo(false);
    e.target.value = "";
    if (r.error) setEstado(`⚠ ${r.error}`);
    else {
      setEstado(`✓ ${r.nuevas} movimiento(s) nuevos · ${r.duplicadas} ya estaban en el Core (cartolas anteriores o el banco automático), no se duplicaron${r.omitidas ? ` · ${r.omitidas} fila(s) sin datos` : ""}`);
      router.refresh();
    }
  };
  if (movil)
    return (
      <div className="space-y-2">
        {cuentas.length > 1 && (
          <select value={cuenta} onChange={(e) => setCuenta(e.target.value)} aria-label="Cuenta" className="min-h-12 w-full rounded-xl border border-borde bg-superficie px-3 text-[15px] text-tinta">
            {cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        )}
        <label className={`${BOTON_MOVIL} cursor-pointer ${subiendo ? "pointer-events-none opacity-60" : ""}`}>
          <IconUpload size={18} /> {subiendo ? "Importando…" : "Importar cartola"}
          <input type="file" accept=".csv,.xlsx,.txt" className="sr-only" onChange={subir} />
        </label>
        {estado && <p className={`text-xs ${estado.startsWith("⚠") ? "text-alerta" : "text-ok"}`}>{estado}</p>}
      </div>
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* Celular: cuenta y botón llenan la fila, con alto táctil. */}
      <select value={cuenta} onChange={(e) => setCuenta(e.target.value)} className="rounded-lg border border-borde bg-superficie px-2.5 py-2 text-xs max-lg:min-h-11 max-lg:min-w-0 max-lg:flex-1">
        {cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
      </select>
      <label className={`${BOTON} cursor-pointer max-lg:min-h-11 max-lg:shrink-0 ${subiendo ? "pointer-events-none opacity-60" : ""}`}>
        <IconUpload size={15} /> {subiendo ? "Importando…" : "Importar cartola"}
        <input
          type="file"
          accept=".csv,.xlsx,.txt"
          className="sr-only"
          onChange={subir}
        />
      </label>
      {estado && <span className={`text-xs max-lg:basis-full ${estado.startsWith("⚠") ? "text-alerta" : "text-ok"}`}>{estado}</span>}
    </div>
  );
}

/**
 * La bandeja del banco diario: cada movimiento con su clasificación sugerida (un clic), y al abrirlo, categoría y
 * subcategoría de la lista maestra, proyecto, a quién preguntar, respaldo, «es un cobro / es un pago» y guardar regla.
 */
export default function BandejaBanco({ movimientos, categorias, subcategorias, proyectos, pagos, paraIa = 0, calces = {}, sugeridosRevision = [], nominas = {}, mostrarAvisos = true, proyectoGeneralId = null, divisionDisponible = false }: {
  movimientos: MovimientoVista[];
  /** Abonos (con facturas emitidas) y cargos (con facturas recibidas) que calzan exacto, por id de movimiento (de todo el banco, no solo de lo que se ve). */
  calces?: Record<string, CalceSugerido>;
  /** Los avisos de acciones en bloque (calces, IA, sugerencias): son trabajo pendiente, así que no se muestran en «Conciliados». */
  mostrarAvisos?: boolean;
  /** Los cargos que son una nómina de pago masivo del banco, por id de movimiento (cuántos pagos a proveedores calzan con facturas). */
  nominas?: Record<string, ResumenNomina>;
  proyectoGeneralId?: string | null;
  divisionDisponible?: boolean;
  /** Movimientos sin clasificar con una sugerencia completa (de todo el banco), para revisarlos y aceptarlos en bloque. */
  sugeridosRevision?: SugeridoRevision[];
  /** Pendientes que la IA todavía no revisa (sin clasificar, sin sugerencia, no nóminas). */
  paraIa?: number;
  categorias: OpcionCategoria[];
  subcategorias: OpcionSubcategoria[];
  proyectos: Ref[];
  /** Pagos programados o hechos que aún no se ligan al banco: solo para avisar «Calza con pago …» cuando el monto es igual. */
  pagos: { id: string; numero: string; monto: number }[];
}) {
  const [abierto, setAbierto] = useState<string | null>(null);
  // Al abrir uno (sobre todo con «Guardar y siguiente») se deja a la vista, sin saltos si ya lo está.
  useEffect(() => {
    if (abierto) document.getElementById(`mov-${abierto}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [abierto]);
  const nombreCat = (id: string) => categorias.find((c) => c.id === id)?.nombre ?? "";
  const nombreSub = (id: string | null) => (id ? subcategorias.find((s) => s.id === id)?.nombre ?? null : null);
  const nSeguras = sugeridosRevision.filter((x) => x.segura).length;
  // Del más reciente al más antiguo, como la bandeja.
  const todosLosCalces = Object.values(calces).sort((a, b) => b.movimiento.fecha.localeCompare(a.movimiento.fecha));
  const calcesAbonos = todosLosCalces.filter((c) => c.sentido === "abono");
  const calcesCargos = todosLosCalces.filter((c) => c.sentido === "cargo" && !c.porNombre);
  // Cargos sin RUT que calzan por el nombre del proveedor en la glosa: una pista más débil, así que van en su propio aviso y sin marcar.
  const calcesPorNombre = todosLosCalces.filter((c) => c.sentido === "cargo" && c.porNombre);
  return (
    <div className="space-y-1.5">
      {/* Los avisos de acciones en bloque, compactos y en dos columnas: cada uno abre su ventana de revisión. */}
      {mostrarAvisos && (
      <div className="grid gap-1.5 lg:grid-cols-2 lg:[&>*:last-child:nth-child(odd)]:col-span-2">
        {calcesAbonos.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl [&>:last-child]:ml-auto border border-emerald-500/40 bg-emerald-500/[0.07] px-3 py-1.5 text-[12.5px]">
            <IconLink size={16} className="shrink-0 text-ok" />
            <span className="min-w-0 flex-1 text-tinta max-lg:hidden" title="Se abre una ventana para revisarlos; no se concilia nada hasta que confirmes.">
              <b>{calcesAbonos.length}</b> {calcesAbonos.length === 1 ? "abono calza" : "abonos calzan"} justo con {calcesAbonos.length === 1 ? "su factura" : "sus facturas"} (mismo cliente y monto). Se revisan antes de conciliar.
            </span>
            <span className="min-w-0 flex-1 text-[13px] text-tinta lg:hidden"><b>{calcesAbonos.length}</b> {calcesAbonos.length === 1 ? "abono calza" : "abonos calzan"} con su factura</span>
            <ConVentana
              boton={calcesAbonos.length === 1 ? "Revisar y conciliar" : `Revisar y conciliar (${calcesAbonos.length})`}
              titulo="Revisar antes de conciliar los abonos"
              descripcion="Estos abonos del banco calzan con facturas emitidas por RUT y monto exacto."
              ancho="max-w-4xl"
              className={`${BOTON} shrink-0 !px-3 !py-1.5`}
            >
              {(cerrar) => <RevisarCalces calces={calcesAbonos} alCerrar={cerrar} />}
            </ConVentana>
          </div>
        )}
        {calcesCargos.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl [&>:last-child]:ml-auto border border-emerald-500/40 bg-emerald-500/[0.07] px-3 py-1.5 text-[12.5px]">
            <IconLink size={16} className="shrink-0 text-ok" />
            <span className="min-w-0 flex-1 text-tinta max-lg:hidden" title="Se abre una ventana para revisarlos; no se concilia nada hasta que confirmes.">
              <b>{calcesCargos.length}</b> {calcesCargos.length === 1 ? "cargo calza" : "cargos calzan"} justo con {calcesCargos.length === 1 ? "una factura recibida" : "facturas recibidas"} (mismo proveedor y monto). Se revisan antes de conciliar.
            </span>
            <span className="min-w-0 flex-1 text-[13px] text-tinta lg:hidden"><b>{calcesCargos.length}</b> {calcesCargos.length === 1 ? "cargo calza" : "cargos calzan"} con su factura</span>
            <ConVentana
              boton={calcesCargos.length === 1 ? "Revisar y conciliar el cargo" : `Revisar y conciliar cargos (${calcesCargos.length})`}
              titulo="Revisar antes de conciliar los cargos"
              descripcion="Estos cargos del banco calzan con facturas recibidas por RUT del proveedor y monto exacto."
              ancho="max-w-4xl"
              className={`${BOTON} shrink-0 !px-3 !py-1.5`}
            >
              {(cerrar) => <RevisarCalces calces={calcesCargos} alCerrar={cerrar} />}
            </ConVentana>
          </div>
        )}
        {calcesPorNombre.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl [&>:last-child]:ml-auto border border-amber-500/40 bg-amber-500/[0.07] px-3 py-1.5 text-[12.5px]">
            <IconLink size={16} className="shrink-0 text-aviso" />
            <span className="min-w-0 flex-1 text-tinta max-lg:hidden" title="No traen RUT: el nombre del proveedor está en la glosa y el monto es idéntico. Se abre una ventana para revisarlos; no se concilia nada hasta que confirmes.">
              <b>{calcesPorNombre.length}</b> {calcesPorNombre.length === 1 ? "cargo podría ser el pago de una factura" : "cargos podrían ser pagos de facturas"} por el nombre en la glosa (sin RUT). Los eliges tú.
            </span>
            <span className="min-w-0 flex-1 text-[13px] text-tinta lg:hidden"><b>{calcesPorNombre.length}</b> {calcesPorNombre.length === 1 ? "posible pago" : "posibles pagos"} por nombre</span>
            <ConVentana
              boton={calcesPorNombre.length === 1 ? "Revisar por nombre" : `Revisar por nombre (${calcesPorNombre.length})`}
              titulo="Revisar cargos que calzan por nombre"
              descripcion="Estos cargos no traen RUT: se proponen por el nombre del proveedor en la glosa y el monto exacto."
              ancho="max-w-4xl"
              className={`${BOTON_SEC} shrink-0 !px-3 !py-1.5`}
            >
              {(cerrar) => <RevisarCalces calces={calcesPorNombre} alCerrar={cerrar} />}
            </ConVentana>
          </div>
        )}
        {paraIa > 0 && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl [&>:last-child]:ml-auto border border-borde bg-superficie px-3 py-1.5 text-[12.5px]">
            <IconSparkles size={16} className="shrink-0 text-naranjo" />
            <span className="min-w-0 flex-1 text-tinta max-lg:hidden">
              {paraIa} movimiento(s) sin sugerencia. La IA los revisa cada mañana; si no quieres esperar, pídelo ahora. Solo sugiere: tú decides.
            </span>
            <span className="min-w-0 flex-1 text-[13px] text-tinta lg:hidden"><b>{paraIa}</b> sin sugerencia</span>
            <BotonAccion accion={() => pedirSugerenciasIaAction()} className={`${BOTON_SEC} shrink-0 !px-3 !py-1.5`}>
              <IconSparkles size={14} /> Sugerir con IA
            </BotonAccion>
          </div>
        )}
        {sugeridosRevision.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl [&>:last-child]:ml-auto border border-violet-400/40 bg-violet-500/[0.06] px-3 py-1.5 text-[12.5px]">
            <IconWand size={16} className="shrink-0 text-violet-600" />
            <span className="min-w-0 flex-1 text-tinta max-lg:hidden" title="Se abre una ventana para revisarlas; no se clasifica nada hasta que confirmes.">
              <b>{sugeridosRevision.length}</b> {sugeridosRevision.length === 1 ? "con clasificación sugerida" : "con clasificación sugerida"} · <b>{nSeguras}</b> {nSeguras === 1 ? "segura" : "seguras"} (reglas, anteriores iguales o IA con 90 % o más); las demás, una por una. Se revisan antes de aplicar.
            </span>
            <span className="min-w-0 flex-1 text-[13px] text-tinta lg:hidden"><b>{sugeridosRevision.length}</b> con sugerencia</span>
            <ConVentana
              boton={`Revisar y aceptar (${sugeridosRevision.length})`}
              titulo="Revisar antes de aceptar las sugerencias"
              descripcion="Estos movimientos quedan con la categoría que se les sugiere; tú eliges cuáles."
              ancho="max-w-5xl"
              className={`${BOTON} shrink-0 !px-3 !py-1.5`}
            >
              {(cerrar) => <RevisarSugerencias sugeridos={sugeridosRevision} alCerrar={cerrar} />}
            </ConVentana>
          </div>
        )}
      </div>
      )}
      <ul className="divide-y divide-borde rounded-xl border border-borde bg-superficie max-lg:space-y-2.5 max-lg:divide-y-0 max-lg:border-0 max-lg:bg-transparent">
        {movimientos.map((m, i) => {
          const sug = m.sugerencia && !m.categoriaId ? m.sugerencia : null;
          const textoSug = sug ? nombreSub(sug.subcategoriaId) ?? nombreCat(sug.categoriaId) : null;
          const calce = calces[m.id];
          const pagosCalzan = m.monto < 0 && !calce ? pagos.filter((p) => p.monto === -m.monto) : [];
          // Celular: el estado en una palabra con color y UNA pista (lo que más ayuda a resolverlo).
          const palabra = m.escalar ? "Escalar" : m.estado === "Por aclarar" ? "Por aclarar" : "Conciliado";
          const tonoPalabra = m.escalar ? "text-alerta" : m.estado === "Por aclarar" ? "text-aviso" : "text-ok";
          const pista = calce ? (calce.porNombre ? "Posible pago de factura" : "Calza con su factura")
            : pagosCalzan.length > 0 ? `Calza con pago ${pagosCalzan[0].numero}`
            : m.partes ? (m.restoDividido ? "Dividido, falta clasificar" : "Dividido")
            : nominas[m.id] ? "Nómina del banco"
            : sug && textoSug ? `Sugerido: ${textoSug}`
            : m.categoriaNombre ? (m.subcategoriaNombre ?? m.categoriaNombre)
            : m.cuentaNombre;
          return (
            // El movimiento abierto se distingue del resto: barra naranja a la izquierda, borde y fondo teñidos (todos llevan la barra
            // transparente para que al abrir uno no se corra nada).
            <li
              key={m.id}
              id={`mov-${m.id}`}
              className={`border-l-4 transition-colors max-lg:overflow-hidden max-lg:rounded-xl max-lg:border max-lg:bg-superficie ${abierto === m.id ? "relative z-[1] border-l-naranjo bg-naranjo/[0.07] ring-1 ring-inset ring-naranjo/40 dark:bg-naranjo/[0.12] max-lg:border-naranjo/60" : "border-l-transparent max-lg:border-borde"}`}
            >
              <button type="button" onClick={() => setAbierto(abierto === m.id ? null : m.id)} className={`flex w-full flex-wrap items-center gap-x-2.5 gap-y-1 px-3 py-1.5 text-left transition max-lg:hidden ${abierto === m.id ? "bg-naranjo/[0.06]" : "hover:bg-tinta/[0.02]"}`}>
                {/* En el celular: glosa, monto y flecha en la primera línea (siempre en el mismo lugar); fecha y etiquetas abajo. */}
                <span className="w-[4.6rem] text-[11.5px] tabular-nums text-gris max-sm:w-auto">{fechaCl(m.fecha)}</span>
                <span className="min-w-0 flex-1 max-sm:-order-3 max-sm:basis-[calc(100%-9rem)]">
                  <span className="block truncate text-[13px] font-semibold leading-tight text-tinta">{m.glosa}</span>
                  <span className="block truncate text-[10.5px] leading-tight text-gris">
                    {m.cuentaNombre}
                    {m.categoriaNombre && ` · ${m.categoriaNombre}${m.subcategoriaNombre ? ` › ${m.subcategoriaNombre}` : ""}`}
                    {m.faltaSubcategoria && " · falta la subcategoría"}
                    {m.partes && ` · dividido en ${m.partes.length}${m.restoDividido ? ` · falta ${clp(m.restoDividido)}` : ""}`}
                    {m.clasificadoPor && m.clasificadoPor !== "manual" && ` · ${ETIQUETA_ORIGEN[m.clasificadoPor].toLowerCase()}`}
                    {m.proyectoNombre && ` · ${m.proyectoNombre}`}
                    {m.responsable && ` · preguntar a ${m.responsable}`}
                  </span>
                </span>
                {sug && textoSug && (
                  <span title={sug.motivo}>
                    <Chip
                      texto={sug.origen === "ia" ? `IA: ${textoSug} · ${Math.round((sug.confianza ?? 0) * 100)} %` : `Sugerido: ${textoSug}`}
                      tono={sug.origen === "ia" ? "bg-naranjo/10 text-naranjo" : "bg-violet-500/10 text-violet-700"}
                    />
                  </span>
                )}
                {nominas[m.id] && (
                  <Chip
                    texto={
                      nominas[m.id].proveedores > 0
                        ? `Nómina · ${nominas[m.id].proveedores} ${nominas[m.id].proveedores === 1 ? "pago calza" : "pagos calzan"} con facturas${nominas[m.id].porElegir > 0 ? ` · ${nominas[m.id].porElegir} por elegir` : ""}`
                        : nominas[m.id].porElegir > 0
                          ? `Nómina · ${nominas[m.id].porElegir} ${nominas[m.id].porElegir === 1 ? "pago" : "pagos"} por elegir factura`
                          : `Nómina · ${nominas[m.id].pagos} ${nominas[m.id].pagos === 1 ? "pago" : "pagos"}`
                    }
                    tono={nominas[m.id].proveedores > 0 ? "bg-emerald-500/10 text-ok" : nominas[m.id].porElegir > 0 ? "bg-amber-500/12 text-aviso" : "bg-tinta/[0.06] text-gris"}
                  />
                )}
                {calce && <Chip texto={`${calce.porNombre ? "Posible: " : "Calza con "}${calce.documentos.map((d) => d.etiqueta).join(" + ")} · ${calce.documentos[0].cliente}`} tono={calce.porNombre ? "bg-amber-500/12 text-aviso" : "bg-emerald-500/10 text-ok"} />}
                {pagosCalzan.length > 0 && <Chip texto={`Calza con pago ${pagosCalzan[0].numero}`} tono="bg-emerald-500/10 text-ok" />}
                <Chip
                  texto={m.escalar ? `Escalar · ${m.diasSinAclarar} días` : m.estado === "Por aclarar" ? `Por aclarar${m.diasSinAclarar ? ` · ${m.diasSinAclarar} d` : ""}` : m.estado}
                  tono={m.escalar ? "bg-rose-500/12 text-alerta" : m.estado === "Por aclarar" ? "bg-amber-500/12 text-aviso" : "bg-emerald-500/12 text-ok"}
                />
                <span className={`w-28 text-right text-[13px] font-semibold tabular-nums max-sm:-order-2 max-sm:ml-auto max-sm:w-auto ${m.monto < 0 ? "text-alerta" : "text-ok"}`}>{clp(m.monto)}</span>
                <IconChevronDown size={14} className={`text-gris transition max-sm:-order-1 ${abierto === m.id ? "rotate-180" : ""}`} />
              </button>
              <button type="button" onClick={() => setAbierto(abierto === m.id ? null : m.id)} aria-expanded={abierto === m.id} className={`flex w-full items-start gap-3 px-3.5 py-3 text-left lg:hidden ${abierto === m.id ? "bg-naranjo/[0.06]" : "active:bg-tinta/[0.03]"}`}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-tinta">{m.glosa}</span>
                  <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-gris">
                    <span className={`shrink-0 font-semibold ${tonoPalabra}`}>{palabra}</span>
                    <span aria-hidden>·</span>
                    <span className="shrink-0 tabular-nums">{fechaCl(m.fecha)}</span>
                    <span aria-hidden>·</span>
                    <span className="min-w-0 truncate">{pista}</span>
                  </span>
                </span>
                <span className={`shrink-0 font-bold tabular-nums ${m.monto < 0 ? "text-alerta" : "text-ok"}`}>{clp(m.monto)}</span>
              </button>
              {abierto === m.id && (
                <PanelMovimiento
                  m={m}
                  sug={m.sugerencia}
                  calce={calce}
                  nomina={nominas[m.id]}
                  categorias={categorias}
                  subcategorias={subcategorias}
                  proyectos={proyectos}
                  proyectoGeneralId={proyectoGeneralId}
                  divisionDisponible={divisionDisponible}
                  siguienteId={movimientos[i + 1]?.id ?? null}
                  alCerrar={() => setAbierto(null)}
                  alAbrir={setAbierto}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
