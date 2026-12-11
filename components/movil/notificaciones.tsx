"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { IconPointFilled } from "@tabler/icons-react";
import type { Notificacion } from "@/lib/buzon";
import type { Empresa } from "@/lib/empresas-modelo";
import { crearSondeo } from "@/lib/sondeo-cliente";
import { cambiarEmpresaAction } from "@/app/(protegido)/cambiar-empresa";
import { listarMisNotificacionesAction, marcarNotificacionesLeidasAction } from "@/app/(protegido)/buzon/acciones";

// Las notificaciones de la persona, compartidas por la campana del escritorio (BuzonNotificaciones)
// y la Bandeja del celular: una sola consulta cada 2 minutos para las dos.

const sondeo = crearSondeo<Notificacion[] | null>(() => listarMisNotificacionesAction(), null, 120_000);

/** Las notificaciones sin leer (null mientras cargan). `empresaId`: al cambiar de empresa se vuelven a pedir. */
export function useNotificaciones(empresaId?: string) {
  return sondeo.useDato(empresaId).valor;
}

/** La saca de la lista al instante; el servidor la marca como vista por detrás. */
export function descartarNotificacion(id: string) {
  sondeo.cambiar((l) => (l ? l.filter((n) => n.id !== id) : l));
  marcarNotificacionesLeidasAction([id]).catch(() => {});
}

export function descartarTodas(ids: string[]) {
  sondeo.cambiar(() => []);
  if (ids.length) marcarNotificacionesLeidasAction(ids).catch(() => {});
}

const COLOR_SEVERIDAD: Record<string, string> = {
  info: "text-teal",
  alerta: "text-amber-500",
  urgente: "text-rose-500",
};

function haceCuanto(iso: string): string {
  const seg = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (seg < 60) return "recién";
  const min = Math.round(seg / 60);
  if (min < 60) return `hace ${min} min`;
  const hrs = Math.round(min / 60);
  if (hrs < 24) return `hace ${hrs} h`;
  return `hace ${Math.round(hrs / 24)} d`;
}

/**
 * La lista de notificaciones. Abrir una la descarta; si es de otra empresa, primero se cambia a
 * esa empresa y después se abre. `grande`: filas más altas, para el dedo (Bandeja del celular).
 */
export function ListaNotificaciones({
  notis,
  activa,
  empresas,
  alAbrir,
  grande = false,
}: {
  notis: Notificacion[] | null;
  activa: Empresa | null;
  empresas: Empresa[];
  alAbrir?: () => void;
  grande?: boolean;
}) {
  const router = useRouter();
  const otraEmpresa = (id?: string | null) => (id && id !== activa?.id ? (empresas.find((e) => e.id === id) ?? null) : null);

  if (notis === null) return <p className="px-4 py-6 text-center text-xs text-gris">Cargando…</p>;
  if (notis.length === 0) return <p className="px-4 py-6 text-center text-xs text-gris">Estás al día: no tienes notificaciones pendientes.</p>;

  return (
    <>
      {notis.map((n) => {
        const otra = otraEmpresa(n.empresa_id);
        const cuerpo = (
          <div className={`group flex gap-2.5 px-4 hover:bg-tinta/[0.03] ${grande ? "py-3.5" : "py-3"}`}>
            <IconPointFilled size={12} className={`mt-1 shrink-0 ${COLOR_SEVERIDAD[n.severidad] ?? COLOR_SEVERIDAD.info}`} />
            <div className="min-w-0">
              {otra && (
                <span className="mb-0.5 inline-block rounded-full bg-amber-500/15 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-amber-700">{otra.nombre}</span>
              )}
              <p className={`font-medium text-tinta ${grande ? "text-[15px]" : "text-sm"}`}>{n.titulo}</p>
              {n.cuerpo && <p className="mt-0.5 text-xs text-gris">{n.cuerpo}</p>}
              <p className="mt-1 text-[11px] text-gris-suave">{haceCuanto(n.creado_en)}</p>
            </div>
          </div>
        );
        return n.enlace ? (
          <Link
            key={n.id}
            href={n.enlace}
            onClick={(e) => {
              descartarNotificacion(n.id);
              alAbrir?.();
              if (otra && n.enlace) {
                e.preventDefault();
                const destino = n.enlace;
                void cambiarEmpresaAction(otra.slug).then(() => router.push(destino));
              }
            }}
            className="block"
          >
            {cuerpo}
          </Link>
        ) : (
          <button key={n.id} type="button" onClick={() => descartarNotificacion(n.id)} className="block w-full text-left" title="Marcar como leída">
            {cuerpo}
          </button>
        );
      })}
    </>
  );
}
