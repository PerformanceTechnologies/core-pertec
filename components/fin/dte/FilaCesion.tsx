"use client";

import { useEffect, useState } from "react";
import { IconArrowsExchange, IconLoader2 } from "@tabler/icons-react";
import VentanaModal from "@/components/inventario/VentanaModal";
import { IconoTile } from "@/components/contactos/Visual";
import { trazaCesionAction } from "@/app/(protegido)/gestion-financiera/acciones-dte";

export interface DetalleCesion {
  folio: string;
  tipo: string;
  estado: "enviando" | "cedida" | "error" | "rechazada";
  etiquetaEstado: string;
  cliente: string | null;
  fechaEmision: string | null;
  totalFactura: string | null;
  monto: string;
  vencimiento: string | null;
  cesionarioNombre: string;
  cesionarioRut: string;
  cesionarioDireccion: string | null;
  cesionarioCorreo: string | null;
  cedenteCorreo: string | null;
  trackId: string | null;
  estadoSii: string | null;
  origen: string;
  creada: string;
  actualizada: string | null;
  error: string | null;
  prueba: boolean;
  /** Id de la cesión y si tiene el AEC guardado (para descargarlo). */
  id: string;
  tieneAec: boolean;
  autorizado: string | null;
  contactoCesionario: string | null;
  correoDeudor: string | null;
  fechaCesion: string | null;
  /** Si se hizo en Odoo: el asiento de Odoo (su historial no está en SimpleFactura). */
  odoo: string | null;
}

const TONO: Record<DetalleCesion["estado"], string> = {
  cedida: "bg-emerald-500/12 text-ok",
  enviando: "bg-amber-500/12 text-aviso",
  rechazada: "bg-rose-500/12 text-alerta",
  error: "bg-rose-500/12 text-alerta",
};

function Dato({ etiqueta, valor, mono = false }: { etiqueta: string; valor: string | null | undefined; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-gris">{etiqueta}</dt>
      <dd className={`break-words text-[13px] text-tinta ${mono ? "font-mono text-[12px]" : ""}`}>{valor || <span className="text-gris-suave">—</span>}</dd>
    </div>
  );
}

function Traza({ folio }: { folio: string }) {
  const [estado, setEstado] = useState<"cargando" | "listo" | "error">("cargando");
  const [eventos, setEventos] = useState<{ fecha: string; descripcion: string }[]>([]);
  const [mensaje, setMensaje] = useState("");
  useEffect(() => {
    let vigente = true;
    trazaCesionAction(folio).then((r) => {
      if (!vigente) return;
      if (r.ok) {
        setEventos(r.eventos);
        setEstado("listo");
      } else {
        setMensaje(r.error);
        setEstado("error");
      }
    });
    return () => {
      vigente = false;
    };
  }, [folio]);
  if (estado === "cargando") return <p className="flex items-center gap-2 text-xs text-gris"><IconLoader2 size={14} className="animate-spin" /> Consultando el historial en SimpleFactura…</p>;
  if (estado === "error") return <p className="text-xs text-aviso">No se pudo leer el historial: {mensaje}</p>;
  if (!eventos.length) return <p className="text-xs text-gris">SimpleFactura no tiene eventos para esta factura (si la cesión se hizo desde el Core, puede no aparecer allí).</p>;
  return (
    <ol className="space-y-2 border-l-2 border-borde pl-3">
      {eventos.map((e, i) => (
        <li key={i} className="text-[12.5px] leading-snug">
          <span className="block text-[11px] font-semibold text-gris">{e.fecha.replace("T", " ").slice(0, 16)}</span>
          <span className="text-tinta">{e.descripcion}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * Una fila de la lista de cesiones: al hacer clic se abre el detalle (factura, cesionario, estado en el SII, TrackId y el
 * historial que lleva SimpleFactura). Las celdas son las de siempre, que vienen del servidor.
 */
export default function FilaCesion({ d, children }: { d: DetalleCesion; children: React.ReactNode }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <tr
        onClick={() => setAbierta(true)}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setAbierta(true))}
        tabIndex={0}
        aria-label={`Ver el detalle de la cesión de la factura ${d.folio}`}
        className="cursor-pointer transition-colors hover:bg-tinta/[0.03] focus-visible:bg-tinta/[0.03] focus-visible:outline-none"
      >
        {children}
      </tr>
      {abierta && (
        <VentanaModal abierta={abierta} alCerrar={() => setAbierta(false)} titulo={`Cesión de la ${d.tipo} N° ${d.folio}`} descripcion={`A ${d.cesionarioNombre}`} ancho="max-w-2xl" variante="hoja" completaEnMovil icono={<IconoTile Icono={IconArrowsExchange} tono="marca" />}>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${TONO[d.estado]}`}>{d.etiquetaEstado}</span>
              {d.prueba && <span className="rounded-full bg-violet-500/10 px-2.5 py-1 text-xs font-semibold text-violet-700">Prueba</span>}
              <span className="text-xs text-gris">{d.origen}</span>
            </div>
            {d.error && <p className="rounded-xl bg-rose-500/[0.08] px-3 py-2 text-[13px] text-alerta">{d.error}</p>}
            <section>
              <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-gris">La factura</h3>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
                <Dato etiqueta="Documento" valor={`${d.tipo} N° ${d.folio}`} />
                <Dato etiqueta="Cliente (deudor)" valor={d.cliente} />
                <Dato etiqueta="Emisión" valor={d.fechaEmision} />
                <Dato etiqueta="Total de la factura" valor={d.totalFactura} />
                <Dato etiqueta="Monto cedido" valor={d.monto} />
                <Dato etiqueta="Vencimiento" valor={d.vencimiento} />
              </dl>
            </section>
            <section>
              <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-gris">El cesionario (factor)</h3>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
                <Dato etiqueta="Razón social" valor={d.cesionarioNombre} />
                <Dato etiqueta="RUT" valor={d.cesionarioRut} mono />
                <Dato etiqueta="Correo" valor={d.cesionarioCorreo} />
                <Dato etiqueta="Dirección" valor={d.cesionarioDireccion} />
              </dl>
            </section>
            <section>
              <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-gris">La cesión</h3>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
                <Dato etiqueta="Estado en el SII" valor={d.estadoSii} />
                <Dato etiqueta="TrackId del SII" valor={d.trackId} mono />
                <Dato etiqueta="Creada" valor={d.creada} />
                <Dato etiqueta="Última actualización" valor={d.actualizada} />
                <Dato etiqueta="Correo del cedente" valor={d.cedenteCorreo} />
                <Dato etiqueta="Persona autorizada" valor={d.autorizado} />
                <Dato etiqueta="Fecha de la cesión" valor={d.fechaCesion} />
                <Dato etiqueta="Contacto en el cesionario" valor={d.contactoCesionario} />
                <Dato etiqueta="Correo del deudor" valor={d.correoDeudor} />
              </dl>
            </section>
            {d.tieneAec && <a href={`/api/finanzas/dte/cesion/${d.id}/aec`} className="inline-flex items-center rounded-lg bg-tinta/[0.06] px-3 py-1.5 text-[13px] font-semibold text-tinta hover:bg-tinta/[0.1]">Descargar el AEC (XML)</a>}
            {d.odoo ? (
              <p className="rounded-xl bg-sky-500/[0.08] px-3 py-2 text-[12.5px] text-tinta">Esta cesión se hizo en Odoo (asiento {d.odoo}) antes de que el Core emitiera las facturas. Su historial en el SII se ve en el portal del SII.</p>
            ) : (
              <section>
                <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-gris">Historial en SimpleFactura y el SII</h3>
                <Traza folio={d.folio} />
              </section>
            )}
          </div>
        </VentanaModal>
      )}
    </>
  );
}
