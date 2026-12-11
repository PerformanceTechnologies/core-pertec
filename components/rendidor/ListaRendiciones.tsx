"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { IconChevronRight, IconReceipt2, IconSearch, IconTrash } from "@tabler/icons-react";
import VentanaModal from "@/components/inventario/VentanaModal";
import { CAMPO, TARJETA } from "@/lib/estilos";
import { esEditable, saldoRendicion } from "@/lib/permisos-rendidor";
import type { EstadoRendicion, ResumenRendicion } from "@/lib/rendidor/tipos";
import { ChipEstadoRendicion, ESTILO_ESTADO_RENDICION, money } from "@/components/rendidor/Visual";
import type { Resultado } from "@/app/(protegido)/rendir-gastos/acciones";

type Filtro = "todas" | EstadoRendicion;

const FILTROS: { k: Filtro; texto: string }[] = [
  { k: "todas", texto: "Todas" },
  { k: "borrador", texto: "Borradores" },
  { k: "enviada", texto: "En revisión" },
  { k: "rechazada", texto: "Rechazadas" },
  { k: "aprobada", texto: "Por pagar" },
  { k: "pagada", texto: "Pagadas" },
  { k: "cargada_odoo", texto: "Históricas" },
];

const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" });

/** La lista de rendiciones con filtros por estado, búsqueda y, para quien revisa, «solo mías». */
export default function ListaRendiciones({
  rendiciones,
  revisa,
  filtroInicial = "todas",
  borrar,
}: {
  rendiciones: ResumenRendicion[];
  revisa: boolean;
  filtroInicial?: Filtro;
  borrar: (id: string) => Promise<Resultado>;
}) {
  const [filtro, setFiltro] = useState<Filtro>(filtroInicial);
  const [buscar, setBuscar] = useState("");
  const [soloMias, setSoloMias] = useState(false);
  const q = buscar.trim().toLowerCase();

  const base = rendiciones.filter((r) => !soloMias || r.esMia);
  const visibles = base
    .filter((r) => filtro === "todas" || r.estado === filtro)
    .filter((r) => !q || `${r.tituloRendicion} ${r.nombreQuienRinde}`.toLowerCase().includes(q));
  const cuenta = (k: Filtro) => (k === "todas" ? base.length : base.filter((r) => r.estado === k).length);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex flex-wrap gap-1.5 max-lg:-mx-1 max-lg:w-[calc(100%+0.5rem)] max-lg:flex-nowrap max-lg:overflow-x-auto max-lg:px-1 [scrollbar-width:none]">
          {FILTROS.filter((f) => f.k === "todas" || cuenta(f.k) > 0 || f.k === filtro).map((f) => (
            <button
              key={f.k}
              type="button"
              onClick={() => setFiltro(f.k)}
              className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition max-lg:min-h-10 ${
                filtro === f.k ? "border-tinta bg-tinta text-superficie" : "border-borde bg-superficie text-gris hover:border-naranjo/50 hover:text-tinta"
              }`}
            >
              {f.texto} <span className="opacity-60">{cuenta(f.k)}</span>
            </button>
          ))}
        </div>
        <div className="ml-auto flex w-full flex-wrap items-center gap-3 sm:w-auto">
          {revisa && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-gris">
              <input type="checkbox" checked={soloMias} onChange={(e) => setSoloMias(e.target.checked)} className="accent-naranjo" />
              Solo mías
            </label>
          )}
          <div className="relative w-full sm:w-56">
            <IconSearch size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gris" />
            <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar por título o persona" className={`${CAMPO} !h-9 pl-9 max-lg:!h-11`} />
          </div>
        </div>
      </div>

      {visibles.length === 0 ? (
        <div className={`${TARJETA} flex flex-col items-center gap-2 px-6 py-8 text-center`}>
          <IconReceipt2 size={28} stroke={1.5} className="text-gris-suave" />
          <p className="text-sm text-gris">{rendiciones.length === 0 ? "Todavía no hay rendiciones. Crea la primera con «Nueva rendición»." : "Ninguna rendición en este filtro."}</p>
        </div>
      ) : (
        // Celular: cada informe es una tarjeta (mismo componente, otra presentación).
        <div className="overflow-hidden rounded-lg border border-borde bg-superficie max-lg:overflow-visible max-lg:border-0 max-lg:bg-transparent">
          <div className="hidden lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_5.5rem_7.5rem_6rem_7rem_8.5rem_3.75rem] items-center gap-2.5 border-b border-borde bg-tinta/[0.03] py-1 pl-4 pr-3 text-[10px] font-semibold uppercase tracking-wide text-gris lg:grid">
            <span>Informe</span><span>Persona</span><span>Gastos</span><span>Fecha</span><span className="text-right">Total</span><span>Saldo</span><span>Estado</span><span />
          </div>
          <ul className="divide-y divide-borde max-lg:space-y-2.5 max-lg:divide-y-0">
            {visibles.map((r) => (
              <Fila key={r.id} r={r} revisa={revisa} borrar={borrar} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Fila({ r, revisa, borrar }: { r: ResumenRendicion; revisa: boolean; borrar: (id: string) => Promise<Resultado> }) {
  const [pendiente, iniciar] = useTransition();
  const router = useRouter();
  const saldo = saldoRendicion(r.totalGastos, r.montoAsignado);
  const puedeBorrar = revisa || (r.esMia && esEditable(r.estado));
  const fecha = r.pagadaEn ?? r.revisadaEn ?? r.enviadaEn ?? r.creadoEn;
  const queFecha = r.pagadaEn ? (r.fondoId ? "Cerrada" : "Pagada") : r.revisadaEn ? "Revisada" : r.enviadaEn ? "Enviada" : "Creada";

  const [confirmando, setConfirmando] = useState(false);
  const [errorBorrado, setErrorBorrado] = useState<string | null>(null);

  function eliminar() {
    iniciar(async () => {
      const res = await borrar(r.id);
      if (res.ok) {
        setConfirmando(false);
        router.refresh();
      } else setErrorBorrado(res.error);
    });
  }

  const salgoTexto = r.montoAsignado > 0 && !r.fondoId ? (saldo > 0 ? `Reembolsar ${money(saldo)}` : saldo < 0 ? `Reintegrar ${money(-saldo)}` : "Cuadra con el fondo") : "";
  const salgoTono = saldo > 0 ? "text-emerald-600" : saldo < 0 ? "text-amber-700" : "text-gris";
  return (
    <li className={`group relative transition hover:bg-tinta/[0.02] max-lg:overflow-hidden max-lg:rounded-xl max-lg:border max-lg:border-borde max-lg:bg-superficie ${pendiente ? "opacity-50" : ""}`}>
      <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: ESTILO_ESTADO_RENDICION[r.estado].barra }} />
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-0.5 py-1.5 pl-4 pr-3 text-[13px] leading-tight max-lg:gap-y-2 max-lg:py-3 max-lg:pr-3.5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_5.5rem_7.5rem_6rem_7rem_8.5rem_3.75rem]">
        <Link href={`/rendir-gastos/${r.id}`} className="min-w-0">
          <span className="block truncate font-bold text-tinta group-hover:text-naranjo">{r.tituloRendicion}</span>
          <span className="block truncate text-[11px] text-gris lg:hidden">{r.nombreQuienRinde} · {r.cantidadGastos} {r.cantidadGastos === 1 ? "comprobante" : "comprobantes"} · {queFecha} {fechaCorta(fecha)}</span>
          {r.estado === "rechazada" && r.motivoRechazo && <span className="block truncate text-[11px] text-rose-600">Motivo: {r.motivoRechazo}</span>}
        </Link>
        <span className="hidden truncate text-xs text-tinta lg:block">{r.nombreQuienRinde}</span>
        <span className="hidden text-xs tabular-nums text-gris lg:block">{r.cantidadGastos} {r.cantidadGastos === 1 ? "gasto" : "gastos"}</span>
        <span className="hidden whitespace-nowrap text-xs text-gris lg:block">{queFecha} {fechaCorta(fecha)}</span>
        <span className="text-right font-semibold tabular-nums text-tinta">{money(r.totalGastos)}</span>
        <span className={`hidden truncate text-[11px] tabular-nums lg:block ${salgoTono}`}>{salgoTexto || "—"}</span>
        <span className="hidden lg:block"><ChipEstadoRendicion estado={r.estado} /></span>
        <span className="col-span-2 flex items-center justify-end gap-1 lg:col-span-1">
          <span className="mr-auto lg:hidden"><ChipEstadoRendicion estado={r.estado} /></span>
          {puedeBorrar && (
            <button type="button" onClick={() => { setErrorBorrado(null); setConfirmando(true); }} disabled={pendiente} title="Borrar" aria-label="Borrar informe" className="grid h-6 w-6 max-lg:size-10 place-items-center rounded text-gris-suave opacity-0 transition max-lg:opacity-100 hover:bg-rose-500/10 hover:text-rose-500 focus:opacity-100 group-hover:opacity-100">
              <IconTrash size={14} />
            </button>
          )}
          <Link href={`/rendir-gastos/${r.id}`} aria-label="Abrir" className="text-gris-suave group-hover:text-naranjo max-lg:grid max-lg:size-10 max-lg:place-items-center">
            <IconChevronRight size={15} />
          </Link>
        </span>
      </div>
      <VentanaModal abierta={confirmando} alCerrar={() => !pendiente && setConfirmando(false)} titulo="Eliminar informe" descripcion={`«${r.tituloRendicion}» se borra con sus ${r.cantidadGastos} ${r.cantidadGastos === 1 ? "comprobante" : "comprobantes"}. No se puede deshacer.`} ancho="max-w-md">
        <div className="space-y-4">
          {errorBorrado && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-600">{errorBorrado}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" disabled={pendiente} onClick={() => setConfirmando(false)} className="inline-flex min-h-10 items-center rounded-lg border border-borde px-4 text-sm font-semibold text-gris hover:text-tinta">Cancelar</button>
            <button type="button" disabled={pendiente} onClick={eliminar} className="inline-flex min-h-10 items-center rounded-lg bg-rose-600 px-5 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50">Eliminar informe</button>
          </div>
        </div>
      </VentanaModal>
    </li>
  );
}
