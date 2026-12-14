import Link from "next/link";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import type { FilaResumen, ResumenCategorias as Resumen } from "@/lib/fin/clasificacion";
import { clp, mesLargo } from "@/lib/fin/reglas";
import { TARJETA } from "@/lib/estilos";
import { CifraMovil } from "@/components/movil/piezas";

/**
 * El mes del banco por categoría, como lo lee Finanzas: arriba el resultado (ingresos y gastos), aparte lo que mueve caja
 * pero no es ingreso ni gasto (Financiamiento y Traspasos Internos) y al final lo que falta clasificar. Cada categoría se
 * abre para ver sus subcategorías.
 */
export default function ResumenCategorias({ r, base, mesAnterior, mesSiguiente }: { r: Resumen; base: string; mesAnterior: string; mesSiguiente: string | null }) {
  const neto = r.totalIngresos - r.totalEgresos;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`${base}&mes=${mesAnterior}`} scroll={false} className="grid h-8 w-8 place-items-center rounded-lg border border-borde bg-superficie text-gris hover:text-tinta max-lg:h-11 max-lg:w-11" aria-label="Mes anterior">
          <IconChevronLeft size={16} />
        </Link>
        <h2 className="min-w-[10rem] text-center max-lg:min-w-0 max-lg:flex-1 text-[15px] font-bold text-tinta first-letter:uppercase">{mesLargo(r.desde)}</h2>
        {mesSiguiente ? (
          <Link href={`${base}&mes=${mesSiguiente}`} scroll={false} className="grid h-8 w-8 place-items-center rounded-lg border border-borde bg-superficie text-gris hover:text-tinta max-lg:h-11 max-lg:w-11" aria-label="Mes siguiente">
            <IconChevronRight size={16} />
          </Link>
        ) : (
          <span className="h-8 w-8 max-lg:h-11 max-lg:w-11" />
        )}
        <p className="flex-1 text-xs text-gris max-lg:hidden">
          El banco del mes y las boletas de los informes aprobados de Rendir gastos, según su clasificación. Financiamiento, Traspasos Internos y la transferencia de
          los fondos por rendir no suman en el resultado (el gasto real lo traen las boletas).
        </p>
      </div>

      {/* Celular: una cifra (el resultado) con ingresos y gastos debajo; lo por clasificar va en el aviso de abajo. */}
      <CifraMovil
        etiqueta="Resultado de caja"
        valor={clp(neto)}
        tono={neto < 0 ? "text-alerta" : ""}
        secundarias={[
          { etiqueta: "Ingresos", valor: clp(r.totalIngresos), tono: "text-ok" },
          { etiqueta: "Gastos", valor: clp(-r.totalEgresos), tono: "text-alerta" },
        ]}
      />
      <div className="grid gap-3 max-lg:hidden sm:grid-cols-4">
        <Cifra etiqueta="Ingresos" valor={r.totalIngresos} tono="text-ok" />
        <Cifra etiqueta="Gastos" valor={-r.totalEgresos} tono="text-alerta" />
        <Cifra etiqueta="Resultado de caja" valor={neto} tono={neto < 0 ? "text-alerta" : "text-tinta"} />
        <Cifra
          etiqueta="Por clasificar"
          valor={r.porAclarar.ingresos - r.porAclarar.egresos}
          detalle={`${r.porAclarar.movimientos} movimiento(s)`}
          tono={r.porAclarar.movimientos > 0 ? "text-aviso" : "text-gris"}
        />
      </div>

      <Tabla titulo="Ingresos y gastos" filas={r.resultado} vacio="Sin movimientos clasificados este mes." />
      {r.sinResultado.length > 0 && <Tabla titulo="No es ingreso ni gasto (Financiamiento y Traspasos Internos)" filas={r.sinResultado} />}
      {r.porAclarar.movimientos > 0 && (
        <>
          <p className="text-xs text-aviso max-lg:hidden">
            Faltan {r.porAclarar.movimientos} movimiento(s) por clasificar en este mes. Mientras estén pendientes, los totales no están completos.
          </p>
          <p className="text-sm font-semibold text-aviso lg:hidden">Faltan {r.porAclarar.movimientos} por clasificar: los totales no están completos.</p>
        </>
      )}
      {r.rendidoSinTipo.boletas > 0 && (
        <p className="text-xs text-aviso max-lg:hidden">
          {r.rendidoSinTipo.boletas} boleta(s) rendida(s) por {clp(r.rendidoSinTipo.monto)} no tienen tipo de gasto de Finanzas y no suman arriba. Se completa en el informe, en Rendir gastos.
        </p>
      )}
    </div>
  );
}

function Cifra({ etiqueta, valor, tono, detalle }: { etiqueta: string; valor: number; tono: string; detalle?: string }) {
  return (
    <div className={`${TARJETA} p-4 max-sm:p-3`}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gris">{etiqueta}</p>
      <p className={`mt-1 font-condensed text-2xl font-bold tabular-nums max-sm:text-xl ${tono}`}>{clp(valor)}</p>
      {detalle && <p className="text-[11px] text-gris">{detalle}</p>}
    </div>
  );
}

/** Columnas: en escritorio nombre, entradas, salidas y movimientos; en el celular, nombre y los montos apilados. */
const COLUMNAS = "grid-cols-[minmax(0,1fr)_7rem_7rem_3.5rem] max-lg:grid-cols-[minmax(0,1fr)_auto]";

/** Celular: entradas y salidas en una sola columna, una sobre otra (solo las que hay). */
function MontosMovil({ ingresos, egresos, tenue = false }: { ingresos: number; egresos: number; tenue?: boolean }) {
  return (
    <span className="text-right tabular-nums lg:hidden">
      {ingresos ? <span className={`block ${tenue ? "text-gris" : "text-ok"}`}>{clp(ingresos)}</span> : null}
      {egresos ? <span className={`block ${tenue ? "text-gris" : "text-alerta"}`}>{clp(-egresos)}</span> : null}
      {!ingresos && !egresos ? <span className="text-gris">—</span> : null}
    </span>
  );
}

function Tabla({ titulo, filas, vacio }: { titulo: string; filas: FilaResumen[]; vacio?: string }) {
  return (
    <section className={`${TARJETA} overflow-hidden`}>
      <div className={`grid ${COLUMNAS} gap-2 border-b border-borde bg-tinta/[0.03] px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-gris`}>
        <span>{titulo}</span>
        <span className="text-right lg:hidden">Monto</span>
        <span className="text-right max-lg:hidden">Entradas</span>
        <span className="text-right max-lg:hidden">Salidas</span>
        <span className="text-right max-lg:hidden">Mov.</span>
      </div>
      {filas.length === 0 && vacio && <p className="px-4 py-4 text-xs text-gris">{vacio}</p>}
      {filas.map((f) => (
        <details key={f.categoriaId ?? f.nombre} className="group border-b border-borde last:border-b-0">
          <summary className={`grid cursor-pointer list-none ${COLUMNAS} gap-2 px-4 py-2.5 text-sm hover:bg-tinta/[0.02] [&::-webkit-details-marker]:hidden max-lg:min-h-11 max-lg:items-center`}>
            <span className="truncate font-semibold text-tinta">
              <span className="mr-1.5 inline-block text-gris transition group-open:rotate-90">›</span>
              {f.nombre}
            </span>
            <MontosMovil ingresos={f.ingresos} egresos={f.egresos} />
            <span className="text-right tabular-nums text-ok max-lg:hidden">{f.ingresos ? clp(f.ingresos) : "—"}</span>
            <span className="text-right tabular-nums text-alerta max-lg:hidden" title={f.rendido ? `${clp(f.rendido)} vienen de boletas rendidas` : undefined}>{f.egresos ? clp(-f.egresos) : "—"}</span>
            <span className="text-right tabular-nums text-gris max-lg:hidden">{f.movimientos}</span>
          </summary>
          <ul className="bg-tinta/[0.015] pb-1">
            {f.subcategorias.map((s) => (
              <li key={s.subcategoriaId ?? "sin"} className={`grid ${COLUMNAS} gap-2 px-4 py-1.5 pl-9 text-xs`}>
                <span className={`truncate ${s.subcategoriaId ? "text-tinta" : "text-aviso"}`}>
                  {s.nombre}
                  {s.rendido > 0 && <span className="text-gris"> · {s.rendido === s.egresos ? "rendido" : `incl. ${clp(s.rendido)} rendido`}</span>}
                </span>
                <MontosMovil ingresos={s.ingresos} egresos={s.egresos} tenue />
                <span className="text-right tabular-nums text-gris max-lg:hidden">{s.ingresos ? clp(s.ingresos) : "—"}</span>
                <span className="text-right tabular-nums text-gris max-lg:hidden">{s.egresos ? clp(-s.egresos) : "—"}</span>
                <span className="text-right tabular-nums text-gris max-lg:hidden">{s.movimientos}</span>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}
