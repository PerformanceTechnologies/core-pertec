import Link from "next/link";
import { IconAlertTriangle, IconFlask, IconInfoCircle } from "@tabler/icons-react";
import { CifraMovil, FilaPendiente } from "@/components/movil/piezas";

// -----------------------------------------------------------------------------
//  Encabezado compacto de Facturación electrónica: una tarjeta de dos líneas (cifra + estado arriba, recorrido abajo)
//  y los avisos en una sola fila. Propio de Facturación: la Banda compartida de Finanzas no cambia.
// -----------------------------------------------------------------------------

export interface PasoFacturacion {
  titulo: string;
  ayuda: string;
  n: number;
  href: string;
  alerta?: boolean;
}

const PILDORA = "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold";

export default function EncabezadoFacturacion({
  valor, detalle, info, prueba, bloqueo, urgentes, sinRegistrar, pasos, pendientes = [],
}: {
  valor: string;
  detalle: string;
  /** Explicación larga (queda en el icono de información, no ocupa una línea). */
  info: string;
  prueba: boolean;
  /** Por qué no se puede emitir todavía, o null si está listo. */
  bloqueo: string | null;
  urgentes: number;
  sinRegistrar: number;
  pasos: PasoFacturacion[];
  /** Celular: lo que hay que hacer, cada cosa con su número. Sin pendientes se muestra la cifra del mes. */
  pendientes?: { n: number; texto: string; href: string; tono?: "naranjo" | "alerta" | "info" }[];
}) {
  const porHacer = pendientes.filter((p) => p.n > 0);
  return (
    <div className="space-y-2">
      {/* Celular: primero lo que hay que hacer; si no hay nada, cuánto se emitió este mes. */}
      <div className="space-y-2.5 lg:hidden">
        {porHacer.length > 0 ? (
          porHacer.map((p) => <FilaPendiente key={p.href} cantidad={p.n} texto={p.texto} href={p.href} tono={p.tono} />)
        ) : (
          <CifraMovil etiqueta={`Emitido este mes${prueba ? " · pruebas" : ""}`} valor={valor} detalle="Neto de notas de crédito" />
        )}
      </div>
      <section className="overflow-hidden max-lg:hidden rounded-2xl border border-borde/60 bg-superficie shadow-[0_1px_2px_rgba(23,20,17,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 px-4 py-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-gris">
              Emitido este mes{prueba ? " · pruebas" : ""}
              <span title={info} className="cursor-help text-gris-suave" aria-label={info}><IconInfoCircle size={14} /></span>
            </p>
            <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5">
              <span className="animar-cifra font-condensed text-[2rem] font-bold leading-none tabular-nums text-tinta">{valor}</span>
              <span className="text-[11.5px] leading-tight text-gris">{detalle.replace(/^Emitido este mes( \(pruebas\))?, /, "")}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`${PILDORA} ${prueba ? "bg-violet-500/10 text-violet-700 dark:text-violet-300" : "bg-emerald-500/12 text-ok"}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />Ambiente: {prueba ? "Pruebas" : "Producción"}</span>
            <span className={`${PILDORA} ${bloqueo ? "bg-amber-500/12 text-aviso" : "bg-emerald-500/12 text-ok"}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{bloqueo ? "Por configurar" : "Listo para emitir"}</span>
            <span className={`${PILDORA} ${urgentes > 0 ? "bg-naranjo/10 text-naranjo" : "bg-tinta/[0.05] text-tinta/70 max-lg:hidden"}`}>Recibidos urgentes: {urgentes}</span>
            <span className={`${PILDORA} bg-tinta/[0.05] text-tinta/70 ${sinRegistrar === 0 ? "max-lg:hidden" : ""}`}>Sin registrar en Compras: {sinRegistrar}</span>
          </div>
        </div>
        {/* En el celular, los pasos en una fila que se desliza (no cinco filas apiladas). */}
        <ol className="grid grid-cols-1 divide-borde/60 border-t border-borde/60 bg-tinta/[0.015] min-[480px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 lg:divide-x max-lg:flex max-lg:divide-x max-lg:overflow-x-auto max-lg:[scrollbar-width:none]" aria-label="Cómo avanza">
          {pasos.map((p, i) => {
            const pendiente = p.n > 0;
            return (
              <li key={p.titulo} className="min-w-0 max-lg:w-48 max-lg:shrink-0">
                <Link href={p.href} scroll={false} className="flex min-w-0 items-center gap-2.5 px-3.5 py-2.5 transition hover:bg-tinta/[0.04]" title={`${p.titulo} · ${p.ayuda}`}>
                  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold tabular-nums ${p.alerta && pendiente ? "bg-naranjo text-white" : pendiente ? "bg-naranjo/12 text-naranjo" : "bg-tinta/[0.06] text-gris"}`}>{i + 1}</span>
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate text-[12.5px] font-semibold text-tinta">{p.titulo}</span>
                    <span className="block truncate text-[10.5px] text-gris">{p.ayuda}</span>
                  </span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${p.alerta && pendiente ? "bg-naranjo text-white" : pendiente ? "bg-naranjo/12 text-naranjo" : "bg-tinta/[0.06] text-gris"}`}>{p.n}</span>
                </Link>
              </li>
            );
          })}
        </ol>
      </section>

      {(prueba || bloqueo) && (
        <div className={`grid gap-2 ${prueba && bloqueo ? "lg:grid-cols-2" : ""}`}>
          {prueba && (
            <p className="flex items-start gap-2 rounded-xl border border-violet-500/30 bg-violet-500/[0.06] px-3 py-1.5 text-[12px] leading-snug text-violet-800 dark:text-violet-200">
              <IconFlask size={15} className="mt-px shrink-0" />
              <span><strong>Ambiente de pruebas.</strong><span className="lg:hidden"> Sin valor tributario.</span><span className="max-lg:hidden"> Lo emitido no tiene valor tributario</span><span className="max-lg:hidden"> ni toca hitos, saldos, flujo ni contabilidad. Para producción, el administrador cambia el ambiente en Administración › Integraciones.</span></span>
            </p>
          )}
          {bloqueo && (
            <p className="flex items-start gap-2 rounded-xl bg-amber-500/[0.08] px-3 py-1.5 text-[12px] leading-snug text-aviso">
              <IconAlertTriangle size={15} className="mt-px shrink-0" />
              <span className="max-lg:line-clamp-2">{bloqueo}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
