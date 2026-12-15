import Link from "next/link";
import { IconClockDollar, IconTrendingDown, IconTrendingUp } from "@tabler/icons-react";
import { ETIQUETA_PAGO, HOLGURA_RIESGOSO, MINIMO_FACTURAS, TONO_PAGO, type ComportamientoPago } from "@/lib/fin/comportamiento-pago";
import { clp, fechaCl } from "@/lib/fin/reglas";

// Cómo paga un cliente (lib/fin/comportamiento-pago.ts): la tarjeta de la ficha del contacto y la línea corta de
// las cotizaciones.

const CHIP: Record<ReturnType<typeof tono>, string> = {
  ok: "bg-emerald-500/12 text-ok",
  aviso: "bg-amber-500/14 text-aviso",
  alerta: "bg-rose-500/12 text-alerta",
  gris: "bg-slate-500/10 text-gris",
};
const tono = (p: ComportamientoPago) => TONO_PAGO[p.etiqueta];

export function ChipPago({ pago }: { pago: ComportamientoPago }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${CHIP[tono(pago)]}`} title={pago.motivo}>
      {ETIQUETA_PAGO[pago.etiqueta]}
    </span>
  );
}

/** «Hace 6 meses pagaba a 34 días», si cambió al menos 5 días. */
function Tendencia({ pago }: { pago: ComportamientoPago }) {
  if (pago.diasRecientes === null || pago.diasAntes === null || Math.abs(pago.diasRecientes - pago.diasAntes) < 5) return null;
  const peor = pago.diasRecientes > pago.diasAntes;
  const Icono = peor ? IconTrendingUp : IconTrendingDown;
  return (
    <p className={`mt-1 inline-flex items-center gap-1 text-xs font-semibold ${peor ? "text-alerta" : "text-ok"}`}>
      <Icono size={14} /> {peor ? "Paga más lento" : "Paga más rápido"}: {pago.diasRecientes} días los últimos 6 meses, {pago.diasAntes} los 6 anteriores
    </p>
  );
}

/** Una barra por factura pagada: su alto es lo que tardó; en rojo, las que pasaron el plazo por más de 30 días. */
function Barras({ pago }: { pago: ComportamientoPago }) {
  if (pago.serie.length < 2) return null;
  const tope = Math.max(...pago.serie.map((s) => s.dias), pago.plazo, 1);
  const alto = (d: number) => `${Math.max(4, Math.round((d / tope) * 100))}%`;
  return (
    <div className="mt-4">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gris">Días que tardó cada factura</p>
      <div className="relative mt-2 flex h-14 items-end gap-[3px]" role="img" aria-label={`Últimas ${pago.serie.length} facturas pagadas`}>
        <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-gris-suave" style={{ bottom: alto(pago.plazo) }} title={`Plazo: ${pago.plazo} días`} />
        {pago.serie.map((s) => (
          <div
            key={`${s.folio}-${s.fechaPago}`}
            className={`min-w-[4px] flex-1 rounded-t-sm ${s.dias > pago.plazo + HOLGURA_RIESGOSO ? "bg-alerta" : s.dias > pago.plazo ? "bg-naranjo/70" : "bg-ok/70"}`}
            style={{ height: alto(s.dias) }}
            title={`Factura ${s.folio}: emitida el ${fechaCl(s.fechaEmision)}, pagada el ${fechaCl(s.fechaPago)} (${s.dias} días)`}
          />
        ))}
      </div>
      <p className="mt-1 text-[11px] text-gris">Las últimas {pago.serie.length} pagadas. La línea punteada es el plazo de {pago.plazo} días.</p>
    </div>
  );
}

/** La tarjeta de la ficha del contacto, una por empresa con facturas a este cliente. */
export function TarjetaPagoCliente({ pago, empresa, clase }: { pago: ComportamientoPago; empresa?: string; clase: string }) {
  const sobre = pago.diasPromedio === null ? null : pago.diasPromedio - pago.plazo;
  return (
    <section className={`${clase} p-5 max-lg:p-4`}>
      <h3 className="flex flex-wrap items-center gap-2 text-sm font-bold text-tinta">
        <IconClockDollar size={18} className="text-naranjo" /> Cómo paga
        {empresa && <span className="text-xs font-normal text-gris">a {empresa}</span>}
        <span className="ml-auto"><ChipPago pago={pago} /></span>
      </h3>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gris">Paga en promedio a</p>
          <p className="font-condensed text-3xl font-bold leading-tight tabular-nums text-tinta">{pago.diasPromedio === null ? "—" : `${pago.diasPromedio} días`}</p>
          <p className={`text-xs ${sobre !== null && sobre > 0 ? "text-aviso" : "text-gris"}`}>
            Plazo pactado: {pago.plazo} días{sobre !== null && sobre > 0 ? ` · ${sobre} de atraso` : ""}
          </p>
          <p className="mt-0.5 text-[11px] text-gris">{pago.pagadas} {pago.pagadas === 1 ? "factura pagada" : "facturas pagadas"} en los últimos 12 meses</p>
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gris">Impago vencido</p>
          <p className={`font-condensed text-3xl font-bold leading-tight tabular-nums ${pago.vencidas ? "text-alerta" : "text-tinta"}`}>{pago.vencidas ? clp(pago.montoVencido) : "Nada"}</p>
          {pago.vencidas > 0 && <p className="text-xs text-alerta">{pago.vencidas} {pago.vencidas === 1 ? "factura" : "facturas"} · la más antigua con {pago.maxDiasVencida} días de atraso</p>}
        </div>
      </div>
      <Tendencia pago={pago} />
      <Barras pago={pago} />
      <p className="mt-3 text-xs text-gris">{pago.motivo}</p>
    </section>
  );
}

/** Una línea para la cabecera de una cotización: cuánto tarda y su etiqueta, con enlace a la ficha. */
export function LineaPagoCliente({ pago, clienteId }: { pago: ComportamientoPago; clienteId: string }) {
  const hay = pago.pagadas >= MINIMO_FACTURAS && pago.diasPromedio !== null;
  return (
    <Link href={`/finanzas/contactos/${clienteId}`} className="inline-flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-gris hover:text-naranjo" title={pago.motivo}>
      <ChipPago pago={pago} />
      <span>
        {hay ? `Paga en promedio a ${pago.diasPromedio} días (plazo ${pago.plazo})` : `Pocas facturas pagadas para saber cómo paga`}
        {pago.vencidas > 0 ? ` · ${clp(pago.montoVencido)} vencido` : ""}
      </span>
    </Link>
  );
}
