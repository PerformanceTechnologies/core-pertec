import { clp, fechaCl } from "@/lib/fin/reglas";
import type { cargarVista } from "@/lib/fin/datos";
import { listaConciliada, type FilaConciliada } from "@/lib/fin/conciliaciones-lista";
import { LISTA_MOVIL, TABLA_ESCRITORIO, TARJETA, TARJETA_MOVIL } from "@/lib/estilos";
import { Kpi, Seccion, TD, TH } from "./piezas";

type V = Awaited<ReturnType<typeof cargarVista>>;

// Lo ya conciliado: cada abono del banco ligado a las facturas que cobró, y cada cargo ligado a las facturas que pagó.
// Solo lee. La regla vive en lib/fin/conciliaciones-lista.ts.

const FILAS = 500;

export default function TablaConciliaciones({ v }: { v: V }) {
  const { cobros, pagos } = listaConciliada({ cobros: v.cobros, pagos: v.pagos, movimientos: v.movimientos, documentos: v.documentos });
  return (
    <div className="space-y-6">
      <div className={`${TARJETA} space-y-1 p-4 text-sm`}>
        <p className="font-semibold text-tinta">Conciliaciones con facturas</p>
        <p className="text-gris max-lg:hidden">
          Cada movimiento del banco que ya quedó ligado a sus facturas, con el cobro o pago que lo registra. Del más reciente al más antiguo, sin el límite de la bandeja del banco.
          Si conciliaste por error, usa «Deshacer» en Banco diario › Conciliados (sirve durante 7 días) o anula el cobro desde Ventas.
        </p>
      </div>
      <Bloque titulo="Abonos del banco ↔ facturas emitidas (cobros)" etiqueta="Cobro" filas={cobros} vacio="Todavía no hay abonos conciliados con facturas." />
      <Bloque titulo="Cargos del banco ↔ facturas recibidas (pagos)" etiqueta="Pago" filas={pagos} vacio="Todavía no hay cargos conciliados con facturas." />
    </div>
  );
}

function Bloque({ titulo, etiqueta, filas, vacio }: { titulo: string; etiqueta: string; filas: FilaConciliada[]; vacio: string }) {
  if (filas.length === 0) return <Seccion titulo={titulo}><p className="text-sm text-gris">{vacio}</p></Seccion>;
  const total = filas.reduce((s, f) => s + f.monto, 0);
  const facturas = filas.reduce((s, f) => s + f.documentos.length, 0);
  // Una nómina del banco es UN movimiento con varios pagos: los movimientos se cuentan sin repetir.
  const movimientos = new Set(filas.map((f) => f.movimientoId)).size;
  return (
    <Seccion titulo={titulo}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi etiqueta="Movimientos conciliados" valor={String(movimientos)} detalle={`con ${facturas} ${facturas === 1 ? "factura" : "facturas"}${filas.length > movimientos ? ` en ${filas.length} ${etiqueta === "Pago" ? "pagos" : "cobros"}` : ""}`} />
        <Kpi etiqueta="Monto" valor={clp(total)} />
        <Kpi etiqueta="Más reciente" valor={fechaCl(filas[0].fecha)} detalle={`el más antiguo: ${fechaCl(filas[filas.length - 1].fecha)}`} />
      </div>
      {/* Celular: una tarjeta por conciliación: glosa y monto arriba; fecha, cobro/pago y facturas abajo. */}
      <ul className={`${LISTA_MOVIL} mt-3`}>
        {filas.slice(0, FILAS).map((f) => (
          <li key={f.id} className={TARJETA_MOVIL}>
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 truncate font-semibold text-tinta">{f.glosa ?? <span className="text-gris-suave">(movimiento fuera de la vista)</span>}</p>
              <span className="shrink-0 font-bold tabular-nums text-tinta">{clp(f.monto)}</span>
            </div>
            <p className="mt-0.5 text-xs text-gris">
              {fechaCl(f.fecha)} · {f.numero} · {f.documentos.map((d) => d.etiqueta).join(", ")}
              {f.compartido && <> · parte de un movimiento con varios {f.tipo === "pago" ? "pagos" : "cobros"}</>}
            </p>
            {f.documentos[0] && <p className="truncate text-xs text-gris">{[...new Set(f.documentos.map((d) => d.nombre))].join(", ")}</p>}
          </li>
        ))}
      </ul>
      <div className={`${TABLA_ESCRITORIO} ${TARJETA} mt-3 overflow-x-auto`}>
        <table className="w-full min-w-[60rem] text-sm">
          <thead>
            <tr className="border-b border-borde">
              <th className={TH}>Fecha</th><th className={TH}>Movimiento del banco</th><th className={`${TH} text-right`}>Monto</th><th className={TH}>{etiqueta}</th><th className={TH}>Facturas</th>
            </tr>
          </thead>
          <tbody>
            {filas.slice(0, FILAS).map((f) => (
              <tr key={f.id} className="border-b border-borde/60 last:border-0">
                <td className={`${TD} whitespace-nowrap text-gris`}>{fechaCl(f.fecha)}</td>
                <td className={`${TD} max-w-[20rem] truncate`} title={f.glosa ?? ""}>{f.glosa ?? <span className="text-gris-suave">(movimiento fuera de la vista)</span>}</td>
                <td className={`${TD} whitespace-nowrap text-right font-semibold tabular-nums`}>
                  {clp(f.monto)}
                  {f.compartido && <span className="block text-[11px] font-normal text-gris">parte de un movimiento con varios {f.tipo === "pago" ? "pagos" : "cobros"}</span>}
                </td>
                <td className={`${TD} whitespace-nowrap`}>
                  <span className="font-semibold text-tinta">{f.numero}</span>
                  {f.referencia && <span className="block max-w-[14rem] truncate text-[11px] text-gris" title={f.referencia}>{f.referencia}</span>}
                </td>
                <td className={TD}>
                  <ul className="space-y-0.5">
                    {f.documentos.map((d) => (
                      <li key={d.id} className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-semibold text-tinta">{d.etiqueta}</span>
                        <span className="max-w-[18rem] truncate text-gris" title={d.nombre}>{d.nombre}</span>
                        <span className="tabular-nums text-gris">{clp(d.monto)}</span>
                      </li>
                    ))}
                  </ul>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filas.length > FILAS && <p className="mt-1.5 text-[11px] text-gris">Se muestran los {FILAS} más recientes de {filas.length}.</p>}
    </Seccion>
  );
}
