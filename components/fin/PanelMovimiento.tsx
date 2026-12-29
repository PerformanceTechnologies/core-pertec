"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconChevronDown, IconLink, IconListDetails, IconLoader2, IconSearch, IconWand } from "@tabler/icons-react";
import { categorizarMovimientoAction, conciliarMovimientoAction, quitarDivisionAction, reglaDesdeMovimientoAction } from "@/app/(protegido)/gestion-financiera/acciones-tesoreria";
import { clp } from "@/lib/fin/reglas";
import type { MovimientoVista } from "@/lib/fin/datos";
import type { ResumenNomina } from "@/lib/fin/nomina-calce";
import SelectorClasificacion, { type OpcionCategoria, type OpcionSubcategoria } from "./SelectorClasificacion";
import RevisarCalces, { type CalceSugerido } from "./RevisarCalces";
import ElegirDocumentos from "./ElegirDocumentos";
import RevisarNomina from "./RevisarNomina";
import DividirNomina from "./DividirNomina";
import { BOTON, BOTON_SEC, BotonAccion, ConVentana, SubirAdjunto } from "./ui";
import { pedirTexto } from "./dialogos";

interface Ref {
  id: string;
  nombre: string;
}

/** Campo suelto del formulario de «Más datos»: etiqueta chica arriba y un campo bajo. */
const CAMPO_C =
  "min-h-9 w-full rounded-lg border border-transparent bg-tinta/[0.05] px-2.5 py-1.5 text-[13px] text-tinta placeholder:text-gris-suave transition hover:bg-tinta/[0.07] focus:border-cian/60 focus:bg-superficie focus:outline-none focus:ring-2 focus:ring-cian/15";

function Etiqueta({ texto, children }: { texto: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-0.5 block text-[10.5px] font-semibold uppercase tracking-wide text-gris">{texto}</span>
      {children}
    </label>
  );
}

/** El número del paso: «1» documento, «2» clasificar. */
function Paso({ n, titulo, ayuda }: { n: number; titulo: string; ayuda: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-naranjo/10 text-[11px] font-bold text-naranjo">{n}</span>
      <span className="text-[13px] font-bold text-tinta">{titulo}</span>
      <span className="text-[11.5px] text-gris">{ayuda}</span>
    </div>
  );
}

/**
 * Lo que se abre al tocar un movimiento del banco, en tres pasos y compacto:
 *   1 · ¿Es el pago de una factura? Se concilia con su documento (la ventana sugiere los que podrían ser) y el movimiento se
 *       clasifica solo con lo del documento. Si ya calza justo con uno, se avisa y se concilia con un clic.
 *   2 · ¿O solo clasificarlo? Categoría y subcategoría de la lista maestra, proyecto y «tiene respaldo»: con esas tres cosas el
 *       movimiento sale de «Por aclarar». El resto de los datos (a quién preguntar, documento, rendición, comentario) va plegado.
 *   3 · Otras acciones: respaldo adjunto, guardar una regla para los próximos, o dejarlo conciliado sin documento.
 */
export default function PanelMovimiento({
  m, sug, calce, nomina, categorias, subcategorias, proyectos, proyectoGeneralId = null, divisionDisponible = false, siguienteId, alCerrar, alAbrir,
}: {
  m: MovimientoVista;
  sug: MovimientoVista["sugerencia"];
  calce?: CalceSugerido;
  /** Si el cargo es una nómina de pago masivo del banco: cuántos pagos a proveedores calzan con sus facturas. */
  nomina?: ResumenNomina;
  categorias: OpcionCategoria[];
  subcategorias: OpcionSubcategoria[];
  proyectos: Ref[];
  proyectoGeneralId?: string | null;
  /** Falso mientras no exista la tabla de partes (migración 0032). */
  divisionDisponible?: boolean;
  /** El movimiento que sigue en la lista, para «Guardar y siguiente». */
  siguienteId: string | null;
  alCerrar: () => void;
  alAbrir: (id: string) => void;
}) {
  const conciliado = m.conciliaciones > 0;
  const abono = m.monto > 0;
  const botonDividir = (texto: string, clase: string) => (
    <ConVentana boton={texto} titulo="Dividir el cargo" descripcion="Cada pago de la nómina con su categoría y proyecto." ancho="max-w-3xl" className={clase}>
      {(cerrar) => <DividirNomina movimientoId={m.id} categorias={categorias} subcategorias={subcategorias} proyectos={proyectos} proyectoGeneralId={proyectoGeneralId} alCerrar={cerrar} />}
    </ConVentana>
  );
  return (
    <div className="space-y-2.5 border-t border-naranjo/30 px-4 py-3">
      {m.partes && (
        <section className="rounded-xl border border-naranjo/40 bg-superficie p-2.5">
          <p className="text-[13px] font-bold text-tinta">
            Cargo dividido en {m.partes.length} {m.partes.length === 1 ? "parte" : "partes"}
            {m.restoDividido ? <span className="font-normal text-aviso"> · falta clasificar {clp(m.restoDividido)}</span> : null}
          </p>
          <ul className="mt-1 divide-y divide-borde/60 text-[12.5px] text-tinta">
            {m.partes.map((p) => (
              <li key={p.idLinea} className="flex gap-3 py-1">
                <span className="min-w-0 flex-1">
                  {p.categoriaNombre}{p.subcategoriaNombre ? ` › ${p.subcategoriaNombre}` : ""}{p.proyectoNombre ? ` · ${p.proyectoNombre}` : ""}
                  {p.pago && <span className="text-ok"> · factura ligada ({p.pago.numero})</span>}
                </span>
                <span className="shrink-0 tabular-nums">{clp(p.monto)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap gap-2">
            {botonDividir("Cambiar la división", BOTON)}
            {!m.partes.some((p) => p.pago) && (
              <BotonAccion accion={() => quitarDivisionAction(m.id)} confirmar="¿Quitar la división? El cargo vuelve a como estaba antes." className={BOTON_SEC}>
                Quitar división
              </BotonAccion>
            )}
          </div>
          {m.partes.some((p) => p.pago) && <p className="mt-1.5 text-[11.5px] text-gris">Para quitar la división, primero anula sus pagos en Compras y pagos.</p>}
        </section>
      )}
      {nomina && !conciliado && !m.partes && (
        <section className="rounded-xl border border-naranjo/40 bg-superficie p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <IconListDetails size={18} className="shrink-0 text-naranjo" />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-bold text-tinta">Este cargo es una nómina de pagos <span className="font-normal text-gris">(N.º {nomina.idNomina} · {nomina.pagos} {nomina.pagos === 1 ? "pago" : "pagos"})</span></p>
              <p className="text-[11.5px] text-gris">
                {nomina.proveedores > 0
                  ? `${nomina.proveedores} ${nomina.proveedores === 1 ? "pago a proveedor calza" : "pagos a proveedores calzan"} con su factura (${clp(nomina.suma)} de ${clp(nomina.total)}). Revísalos y concilia el cargo de una vez.`
                  : "Ningún pago de esta nómina calza exacto con una factura recibida abierta."}
                {nomina.porElegir > 0 && ` ${nomina.porElegir} ${nomina.porElegir === 1 ? "pago a proveedor no calza exacto" : "pagos a proveedores no calzan exacto"}: eliges la factura (pagos parciales, facturas iguales…).`}
                {nomina.proveedores === 0 && nomina.porElegir === 0 && " Igual puedes revisar su contenido."}
              </p>
            </div>
            <ConVentana
              boton={<><IconListDetails size={14} /> Revisar la nómina</>}
              titulo="Revisar la nómina antes de conciliar"
              descripcion="Los pagos de esta nómina a proveedores que calzan con una factura recibida."
              ancho="max-w-3xl"
              className={nomina.proveedores > 0 || nomina.porElegir > 0 ? BOTON : BOTON_SEC}
            >
              {(cerrar) => <RevisarNomina movimiento={{ id: m.id, fecha: m.fecha, glosa: m.glosa, monto: m.monto }} alCerrar={cerrar} />}
            </ConVentana>
            {divisionDisponible && m.monto < 0 && botonDividir("Dividir el cargo", BOTON_SEC)}
          </div>
        </section>
      )}
      {m.partes ? null : conciliado ? (
        <p className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] px-3 py-2 text-[12.5px] text-tinta">
          <IconLink size={15} className="shrink-0 text-ok" /> Este movimiento ya está conciliado con un documento. Aquí abajo puedes corregir su clasificación.
        </p>
      ) : (
        <section className="rounded-xl border border-borde bg-superficie p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1">
              <Paso n={1} titulo={abono ? "¿Es el cobro de una factura?" : "¿Es el pago de una factura?"} ayuda="Concíliala con su documento y el movimiento se clasifica solo." />
            </div>
            <ConVentana
              boton={<><IconSearch size={14} /> Buscar documento…</>}
              titulo="Conciliar con documentos"
              descripcion={abono ? "Facturas emitidas que podrían ser. Elige una o varias." : "Facturas recibidas que podrían ser. Elige una o varias."}
              ancho="max-w-3xl"
              className={calce ? BOTON_SEC : BOTON}
            >
              {(cerrar) => <ElegirDocumentos movimiento={{ id: m.id, fecha: m.fecha, glosa: m.glosa, monto: m.monto }} alCerrar={cerrar} />}
            </ConVentana>
          </div>
          {calce && (
            <div className={`mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border px-2.5 py-1.5 ${calce.porNombre ? "border-amber-500/40 bg-amber-500/[0.07]" : "border-emerald-500/40 bg-emerald-500/[0.07]"}`}>
              <IconLink size={15} className={`shrink-0 ${calce.porNombre ? "text-aviso" : "text-ok"}`} />
              <span className={`text-[11px] font-semibold uppercase tracking-wide ${calce.porNombre ? "text-aviso" : "text-ok"}`}>{calce.porNombre ? "Posible por nombre" : "Calza justo"}</span>
              <span className="min-w-0 flex-1 text-[12.5px] text-tinta">
                <span className="font-semibold">{calce.documentos.map((d) => d.etiqueta).join(" + ")}</span> · {calce.documentos[0].cliente} · <span className="tabular-nums">{clp(calce.suma)}</span>
                {calce.documentos.some((d) => d.porConciliar) && <span className="ml-1.5 rounded-full bg-violet-500/10 px-1.5 py-px text-[10px] font-semibold text-violet-700">por conciliar</span>}
                {calce.porNombre && <span className="text-gris"> · sin RUT: «{calce.porNombre.palabra}» está en el nombre del proveedor y el monto es idéntico</span>}
                {calce.pagoProgramado && <span className="text-gris"> · ya tiene el pago programado {calce.pagoProgramado}: se marca pagado</span>}
              </span>
              <ConVentana
                boton="Revisar y conciliar"
                titulo={calce.sentido === "cargo" ? "Revisar antes de conciliar el cargo" : "Revisar antes de conciliar el abono"}
                descripcion={calce.sentido === "cargo" ? (calce.porNombre ? "Este cargo no trae RUT: se propone por el nombre del proveedor en la glosa y el monto exacto." : "Este cargo del banco calza con facturas recibidas por RUT del proveedor y monto exacto.") : "Este abono del banco calza con facturas emitidas por RUT y monto exacto."}
                ancho="max-w-3xl"
                className={BOTON}
              >
                {(cerrar) => <RevisarCalces calces={[calce]} alCerrar={cerrar} desmarcarPorNombre={false} />}
              </ConVentana>
            </div>
          )}
        </section>
      )}

      {!m.partes && (
        <section className="rounded-xl border border-borde bg-superficie p-2.5">
          <FormClasificar m={m} sug={sug} categorias={categorias} subcategorias={subcategorias} proyectos={proyectos} haySiguiente={Boolean(siguienteId)} alGuardar={(siguiente) => (siguiente && siguienteId ? alAbrir(siguienteId) : alCerrar())} paso={conciliado ? null : 2} />
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-gris">Otras acciones</span>
        <SubirAdjunto entidadTipo="movimiento" entidadId={m.id} tipo="comprobante" texto="Adjuntar respaldo" />
        {m.categoriaId && !m.faltaSubcategoria && (
          <>
            <BotonAccion
              accion={async () => {
                const patron = await pedirTexto({
                  titulo: "¿Qué texto de la glosa reconoce este tipo de movimiento?",
                  ayuda: "Los próximos movimientos que lo contengan se clasificarán solos, con esta misma categoría y subcategoría.",
                  inicial: m.glosa.split(/\s+/).slice(0, 3).join(" "),
                  boton: "Guardar regla",
                });
                if (!patron) return { ok: true };
                return reglaDesdeMovimientoAction(m.id, "texto", patron);
              }}
              titulo="Los próximos movimientos con este texto en la glosa se clasificarán solos"
              className={BOTON_SEC}
            >
              <IconWand size={14} /> Regla por texto
            </BotonAccion>
            {m.contraparteRut && (
              <BotonAccion accion={() => reglaDesdeMovimientoAction(m.id, "rut", "")} titulo="Los próximos movimientos de este RUT se clasificarán solos" className={BOTON_SEC}>
                <IconWand size={14} /> Regla por RUT {m.contraparteRut}
              </BotonAccion>
            )}
          </>
        )}
        {m.estado === "Por aclarar" && m.categoriaId && !m.faltaSubcategoria && (
          <BotonAccion accion={() => conciliarMovimientoAction(m.id, "otro", null)} titulo="Lo deja conciliado sin ligarlo a ninguna factura" className={BOTON_SEC}>
            Conciliar sin documento
          </BotonAccion>
        )}
      </div>
    </div>
  );
}

/** El formulario de clasificar: categoría, subcategoría y proyecto en una fila, «tiene respaldo» a la vista y el resto plegado. */
function FormClasificar({
  m, sug, categorias, subcategorias, proyectos, haySiguiente, alGuardar, paso,
}: {
  m: MovimientoVista;
  sug: MovimientoVista["sugerencia"];
  categorias: OpcionCategoria[];
  subcategorias: OpcionSubcategoria[];
  proyectos: Ref[];
  haySiguiente: boolean;
  alGuardar: (siguiente: boolean) => void;
  paso: number | null;
}) {
  const router = useRouter();
  const formulario = useRef<HTMLFormElement>(null);
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [mas, setMas] = useState(Boolean(m.responsable || m.documentoRef || m.comentario));

  const guardar = (siguiente: boolean) => {
    if (!formulario.current) return;
    // Los campos de «Más datos» siguen en el formulario aunque estén plegados: así guardar no borra lo que ya tenían.
    const fd = new FormData(formulario.current);
    setError(null);
    iniciar(async () => {
      const r = await categorizarMovimientoAction(m.id, fd);
      if (!r.ok) return setError(r.error);
      router.refresh();
      alGuardar(siguiente);
    });
  };

  return (
    <form
      ref={formulario}
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        guardar(false);
      }}
    >
      {paso ? <Paso n={paso} titulo="¿O solo clasificarlo?" ayuda="Categoría y subcategoría; con «tiene respaldo» sale de «Por aclarar»." /> : <Paso n={1} titulo="Clasificación" ayuda="Categoría y subcategoría; con «tiene respaldo» sale de «Por aclarar»." />}
      {sug && (
        <p className={`line-clamp-2 text-[11.5px] ${sug.origen === "ia" ? "text-naranjo" : "text-violet-700"}`} title={sug.motivo}>
          {sug.origen === "ia" ? sug.motivo.replace(/[.\s]+$/, "") : `Sugerencia: ${sug.motivo.replace(/[.\s]+$/, "")}`}. Ya viene elegida: revísala y guarda.
        </p>
      )}
      <SelectorClasificacion
        monto={m.monto}
        categorias={categorias}
        subcategorias={subcategorias}
        categoriaInicial={m.categoriaId ?? sug?.categoriaId ?? null}
        subcategoriaInicial={m.categoriaId ? m.subcategoriaId ?? null : sug?.subcategoriaId ?? null}
        extra={
          <Etiqueta texto="Proyecto">
            <select name="proyectoId" defaultValue={m.proyectoId ?? sug?.proyectoId ?? ""} className={CAMPO_C}>
              <option value="">—</option>
              {proyectos.map((p) => (
                <option key={p.id} value={p.id}>{p.nombre}</option>
              ))}
            </select>
          </Etiqueta>
        }
      />
      <div className={`grid gap-2 sm:grid-cols-2 lg:grid-cols-4 ${mas ? "" : "hidden"}`}>
        <Etiqueta texto="A quién preguntar"><input name="responsable" defaultValue={m.responsable ?? ""} placeholder="Titular de la tarjeta, JP…" className={CAMPO_C} /></Etiqueta>
        <Etiqueta texto="Documento relacionado"><input name="documentoRef" defaultValue={m.documentoRef ?? ""} placeholder="Factura, OC, nómina…" className={CAMPO_C} /></Etiqueta>
        <Etiqueta texto="Rendición (Rendir Gastos)"><input name="rendicionRef" placeholder="N° o nombre" className={CAMPO_C} /></Etiqueta>
        <Etiqueta texto="Comentario"><input name="comentario" defaultValue={m.comentario ?? ""} className={CAMPO_C} /></Etiqueta>
      </div>
      {error && <p role="alert" className="rounded-lg bg-rose-500/[0.08] px-2.5 py-1.5 text-[12.5px] font-medium text-alerta">{error}</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex items-center gap-1.5 text-[13px] text-tinta" title="Sin respaldo el movimiento sigue «Por aclarar»">
          <input type="checkbox" name="tieneRespaldo" defaultChecked={m.tieneRespaldo} /> Tiene respaldo <span className="hidden text-[11px] text-gris sm:inline">(boleta, factura o comprobante)</span>
        </label>
        <button type="button" onClick={() => setMas((x) => !x)} className="inline-flex items-center gap-1 text-[12px] font-semibold text-naranjo hover:underline" aria-expanded={mas}>
          Más datos <IconChevronDown size={13} className={`transition ${mas ? "rotate-180" : ""}`} />
        </button>
        <span className="flex-1" />
        {haySiguiente && (
          <button type="button" disabled={pendiente} onClick={() => guardar(true)} className={BOTON_SEC}>
            Guardar y siguiente →
          </button>
        )}
        <button type="submit" disabled={pendiente} className={BOTON}>
          {pendiente && <IconLoader2 size={14} className="animate-spin" />} Guardar
        </button>
      </div>
    </form>
  );
}
