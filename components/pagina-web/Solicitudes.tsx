"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconBrandWhatsapp, IconMail, IconRefresh } from "@tabler/icons-react";
import VentanaModal from "@/components/inventario/VentanaModal";
import { CAMPO, PASTILLA_ESTADO, TABLA_ESCRITORIO, TARJETA } from "@/lib/estilos";
import {
  enlaceWhatsAppSolicitud,
  ESTADOS_SOLICITUD,
  TIPOS_SOLICITUD,
  type Solicitud,
} from "@/lib/pagina-web-modelo";
import { actualizarSolicitudAction, eliminarSolicitudAction } from "@/app/(protegido)/pagina-web/acciones";
import { PieFormulario } from "./Catalogo";
import MenuOpciones from "@/components/MenuOpciones";
import { BOTON_MOVIL, BOTON_MOVIL_SEC, DatosMovil, TodoAlDia } from "@/components/movil/piezas";
import { useEsMovil } from "@/components/movil/use-es-movil";
import { ChipsBoton, EnlaceSitio, TarjetaBoton } from "./MovilPaginaWeb";

// CAMPO trae w-full, y sumarle w-auto no basta: cuál de las dos gana lo decide el orden
// del CSS de Tailwind, no el de las clases. Para los filtros se le saca el w-full.
const FILTRO = `${CAMPO.replace("w-full", "")} w-full sm:w-60`;

const etiquetaTipo = (t: string) => TIPOS_SOLICITUD.find((x) => x.valor === t)?.etiqueta ?? t;
const estado = (v: string) => ESTADOS_SOLICITUD.find((e) => e.valor === v) ?? ESTADOS_SOLICITUD[0];
// Armada a mano desde las partes numéricas: toLocaleString da textos distintos en Node y
// en el navegador ("a. m." con espacios de distinto tipo) y React reclama la diferencia
// al hidratar. Con hora de Santiago, para que no dependa de dónde corre el servidor.
const FORMATO_FECHA = new Intl.DateTimeFormat("es-CL", {
  timeZone: "America/Santiago",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const fecha = (iso: string) => {
  if (!iso) return "—";
  const p = Object.fromEntries(FORMATO_FECHA.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day}-${p.month}-${p.year} ${p.hour}:${p.minute}`;
};
/** En el celular, la fecha corta de la tarjeta: «12-03». */
const fechaCorta = (iso: string) => (iso ? fecha(iso).slice(0, 5) : "");
/** El estado como una palabra con color (celular). */
const COLOR_ESTADO: Record<string, string> = {
  nuevo: "text-naranjo",
  en_proceso: "text-cian-texto",
  ganado: "text-teal",
  perdido: "text-red-700 dark:text-red-400",
  cerrado: "text-gris",
};

/** Las solicitudes que llegan del formulario de contacto de pertec.cl. */
export default function Solicitudes({ solicitudes, estadoInicial }: { solicitudes: Solicitud[]; estadoInicial?: string }) {
  const router = useRouter();
  const [refrescando, iniciar] = useTransition();
  const [filtroTipo, setFiltroTipo] = useState("todos");
  const [filtroEstado, setFiltroEstado] = useState(
    estadoInicial && ESTADOS_SOLICITUD.some((e) => e.valor === estadoInicial) ? estadoInicial : "todos",
  );
  const [abierta, setAbierta] = useState<Solicitud | null>(null);

  const visibles = solicitudes.filter(
    (s) => (filtroTipo === "todos" || s.tipo === filtroTipo) && (filtroEstado === "todos" || s.estado === filtroEstado),
  );

  const nuevas = solicitudes.filter((s) => s.estado === "nuevo").length;

  return (
    <div className="space-y-4">
      {/* ── Celular: chips de estado en una fila; el tipo y refrescar, en «Opciones». ── */}
      <div className="space-y-3 lg:hidden">
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 text-sm text-gris">
            {nuevas > 0 ? (
              <><b className="font-semibold text-naranjo">{nuevas}</b> sin responder</>
            ) : (
              `${visibles.length} de ${solicitudes.length}`
            )}
          </p>
          <MenuOpciones className="shrink-0">
            <label className="block px-1 pb-2">
              <span className="mb-1 block text-xs font-semibold text-gris">Tipo</span>
              <select className={CAMPO} value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} aria-label="Tipo">
                <option value="todos">Todos los tipos</option>
                {TIPOS_SOLICITUD.map((t) => (
                  <option key={t.valor} value={t.valor}>{t.etiqueta}</option>
                ))}
              </select>
            </label>
            <button type="button" onClick={() => iniciar(() => router.refresh())} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-tinta hover:bg-tinta/[0.05]">
              <IconRefresh size={17} className={refrescando ? "animate-spin" : ""} aria-hidden /> Refrescar
            </button>
            <EnlaceSitio />
          </MenuOpciones>
        </div>
        <ChipsBoton
          valor={filtroEstado}
          alCambiar={setFiltroEstado}
          opciones={[
            { valor: "todos", texto: "Todas" },
            ...ESTADOS_SOLICITUD.map((e) => ({ valor: e.valor as string, texto: e.etiqueta, cantidad: e.valor === "nuevo" ? nuevas : undefined })),
          ]}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 max-lg:hidden">
        <select className={FILTRO} value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} aria-label="Tipo">
          <option value="todos">Todos los tipos</option>
          {TIPOS_SOLICITUD.map((t) => (
            <option key={t.valor} value={t.valor}>{t.etiqueta}</option>
          ))}
        </select>
        <select className={FILTRO} value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)} aria-label="Estado">
          <option value="todos">Todos los estados</option>
          {ESTADOS_SOLICITUD.map((e) => (
            <option key={e.valor} value={e.valor}>{e.etiqueta}</option>
          ))}
        </select>
        <span className="flex-1" />
        <p className="text-sm text-gris">{visibles.length} de {solicitudes.length}</p>
        <button
          type="button"
          onClick={() => iniciar(() => router.refresh())}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-gris transition hover:bg-borde/60 hover:text-tinta"
        >
          <IconRefresh size={15} className={refrescando ? "animate-spin" : ""} aria-hidden /> Refrescar
        </button>
      </div>

      {visibles.length === 0 && filtroEstado === "nuevo" && solicitudes.length > 0 && (
        <TodoAlDia texto="Todo al día: no hay solicitudes sin responder." />
      )}
      {visibles.length === 0 ? (
        <div className={`${TARJETA} p-10 text-center text-sm text-gris ${filtroEstado === "nuevo" && solicitudes.length > 0 ? "max-lg:hidden" : ""}`}>
          {solicitudes.length === 0 ? "Todavía no llegan solicitudes del sitio." : "Ninguna solicitud con esos filtros."}
        </div>
      ) : (
        <>
        {/* Celular: una tarjeta por solicitud (quién · cuándo · estado en una palabra); tocarla abre el detalle. */}
        <ul className="space-y-2.5 lg:hidden">
          {visibles.map((s) => {
            const e = estado(s.estado);
            return (
              <TarjetaBoton
                key={s.id}
                titulo={s.nombre}
                derecha={fechaCorta(s.created_at)}
                estado={<span className={COLOR_ESTADO[e.valor] ?? "text-gris"}>{e.etiqueta}</span>}
                meta={s.empresa || etiquetaTipo(s.tipo)}
                apagada={e.valor === "cerrado" || e.valor === "perdido"}
                alAbrir={() => setAbierta(s)}
              />
            );
          })}
        </ul>
        <div className={`${TABLA_ESCRITORIO} ${TARJETA} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-borde text-left text-xs font-semibold uppercase tracking-wide text-gris">
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Nombre</th>
                  <th className="px-4 py-3">Empresa</th>
                  <th className="px-4 py-3">Contacto</th>
                  <th className="px-4 py-3">Fecha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borde">
                {visibles.map((s) => {
                  const e = estado(s.estado);
                  return (
                    <tr key={s.id} onClick={() => setAbierta(s)} className="cursor-pointer transition hover:bg-borde/30">
                      <td className="px-4 py-3"><span className={`${PASTILLA_ESTADO} ${e.clase}`}>{e.etiqueta}</span></td>
                      <td className="whitespace-nowrap px-4 py-3 text-gris">{etiquetaTipo(s.tipo)}</td>
                      <td className="px-4 py-3 font-semibold text-tinta">{s.nombre}</td>
                      <td className="px-4 py-3 text-gris">{s.empresa || "—"}</td>
                      <td className="px-4 py-3 text-xs text-gris">
                        <span className="block">{s.email}</span>
                        <span className="block">{s.telefono}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-gris">{fecha(s.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}

      {abierta && <DetalleSolicitud key={abierta.id} s={abierta} alCerrar={() => setAbierta(null)} />}
    </div>
  );
}

function DetalleSolicitud({ s, alCerrar }: { s: Solicitud; alCerrar: () => void }) {
  const router = useRouter();
  const [estadoSel, setEstado] = useState<string>(s.estado);
  const [notas, setNotas] = useState(s.notas_internas);
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  const cambiado = estadoSel !== s.estado || notas !== s.notas_internas;
  const whatsapp = useMemo(() => enlaceWhatsAppSolicitud(s), [s]);
  const movil = useEsMovil();
  const e0 = estado(s.estado);

  const cerrar = () => {
    if (cambiado && !confirm("Hay cambios sin guardar. ¿Cerrar igual?")) return;
    alCerrar();
  };
  const listo = () => {
    alCerrar();
    router.refresh();
  };

  const filas: [string, string][] = [
    ["Tipo", etiquetaTipo(s.tipo)],
    ["Empresa", s.empresa],
    ["Correo", s.email],
    ["Teléfono", s.telefono],
    ["Servicio", s.servicio],
    ["Tipo de equipo", s.tipo_equipo],
    ["Ancho de correa", s.ancho_correa],
    ["Recibida", fecha(s.created_at)],
  ];

  return (
    <VentanaModal
      abierta
      alCerrar={cerrar}
      titulo={s.nombre}
      descripcion={movil ? undefined : "Lo que envió el cliente no se edita; el estado y las notas son internos."}
      completaEnMovil
    >
      <div className="space-y-4 px-5 py-4">
        {/* ── Celular: estado, responder (lo que falta) y 4–6 datos. ── */}
        <div className="space-y-3 lg:hidden">
          <p className="text-sm text-gris">
            <span className={`font-semibold ${COLOR_ESTADO[e0.valor] ?? ""}`}>{e0.etiqueta}</span> · {fecha(s.created_at)}
          </p>
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noreferrer" className={BOTON_MOVIL}>
              <IconBrandWhatsapp size={19} aria-hidden /> Responder por WhatsApp
            </a>
          )}
          {s.email && (
            <a href={`mailto:${s.email}`} className={whatsapp ? BOTON_MOVIL_SEC : BOTON_MOVIL}>
              <IconMail size={19} aria-hidden /> Responder por correo
            </a>
          )}
          {s.mensaje && <p className="whitespace-pre-wrap rounded-xl bg-crema p-3 text-sm text-tinta [overflow-wrap:anywhere]">{s.mensaje}</p>}
          <DatosMovil
            filas={[
              ["Tipo", etiquetaTipo(s.tipo)],
              ["Empresa", s.empresa],
              ["Teléfono", s.telefono],
              // Una línea con «…» (el correo completo sale al tocarlo): con break-all quedaba «.co» arriba y «m» abajo.
              ["Correo", s.email && <a href={`mailto:${s.email}`} title={s.email} className="block truncate text-azul">{s.email}</a>],
              ["Servicio", s.servicio],
              ["Equipo", [s.tipo_equipo, s.ancho_correa].filter(Boolean).join(" · ")],
            ]}
          />
        </div>

        <dl className="grid max-lg:hidden gap-x-4 gap-y-2 text-sm sm:grid-cols-[9rem_1fr]">
          {filas.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-xs font-semibold text-gris">{k}</dt>
              <dd className="break-words text-tinta">{v}</dd>
            </div>
          ))}
        </dl>
        {s.mensaje && <p className="whitespace-pre-wrap rounded-lg bg-crema p-3 text-sm text-tinta [overflow-wrap:anywhere] max-lg:hidden">{s.mensaje}</p>}

        <div className="flex flex-wrap gap-2 max-lg:hidden">
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-borde px-3 text-xs font-semibold text-tinta transition hover:border-teal hover:text-teal">
              <IconBrandWhatsapp size={16} aria-hidden /> Abrir en WhatsApp
            </a>
          )}
          {s.email && (
            <a href={`mailto:${s.email}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-borde px-3 text-xs font-semibold text-tinta transition hover:border-azul hover:text-azul">
              <IconMail size={16} aria-hidden /> Responder por correo
            </a>
          )}
        </div>

        <div className="grid gap-3 border-t border-borde pt-4">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-tinta/80">Estado</span>
            <select className={CAMPO} value={estadoSel} onChange={(e) => setEstado(e.target.value)}>
              {ESTADOS_SOLICITUD.map((e) => (
                <option key={e.valor} value={e.valor}>{e.etiqueta}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-tinta/80">Notas internas</span>
            <textarea className={`${CAMPO} min-h-24`} rows={4} value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="No las ve el cliente." />
          </label>
        </div>
        {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-400">{error}</p>}
      </div>
      <PieFormulario
        eliminar={() => {
          if (!confirm(`¿Eliminar la solicitud de ${s.nombre}? No se puede deshacer.`)) return;
          iniciar(async () => {
            const r = await eliminarSolicitudAction(s.id);
            if (!r.ok) return setError(r.error);
            listo();
          });
        }}
        cancelar={cerrar}
        guardar={() =>
          iniciar(async () => {
            const r = await actualizarSolicitudAction(s.id, estadoSel, notas);
            if (!r.ok) return setError(r.error);
            listo();
          })
        }
        ocupado={guardando}
        textoOcupado="Guardando…"
      />
    </VentanaModal>
  );
}
