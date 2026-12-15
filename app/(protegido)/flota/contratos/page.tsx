import Link from "next/link";
import { IconFileText } from "@tabler/icons-react";
import IntroSeccion from "@/components/inventario/IntroSeccion";
import FormularioContrato from "@/components/flota/FormularioContrato";
import { AccionesContrato } from "@/components/flota/AccionesFila";
import { ChipVencimiento, Patente } from "@/components/flota/Visual";
import { listarContratos, listarVehiculos } from "@/lib/flota";
import { ETIQUETA_FRECUENCIA, ETIQUETA_TIPO_CONTRATO, diasHasta, estadoVencimiento, formatearMonto, nombreVehiculo } from "@/lib/flota-modelo";
import { TABLA_ESCRITORIO, TARJETA } from "@/lib/estilos";
import { AccionesContratoMovil } from "@/components/flota/AccionesMovil";
import { BOTON_MOVIL, ChipsMovil, CifraMovil, FilaPendiente, ListaMovil, TarjetaMovil } from "@/components/movil/piezas";

export const dynamic = "force-dynamic";

const fechaCl = (f: string) => new Date(f + "T00:00:00").toLocaleDateString("es-CL");

export default async function ContratosPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const { ver } = await searchParams;
  const [todos, vehiculos] = await Promise.all([listarContratos(), listarVehiculos()]);
  const cerrados = ver === "cerrados";
  const contratos = todos.filter((c) => c.cerrado === cerrados);
  const vehiculo = new Map(vehiculos.map((v) => [v.id, v]));
  const enServicio = vehiculos.filter((v) => v.estado !== "baja").map((v) => ({ id: v.id, patente: v.patente, nombre: nombreVehiculo(v) }));
  const mensual = todos
    .filter((c) => !c.cerrado)
    .reduce((s, c) => s + (c.frecuencia === "mensual" ? c.costoRecurrente : c.frecuencia === "anual" ? c.costoRecurrente / 12 : 0), 0);

  const activos = todos.filter((c) => !c.cerrado);
  const porVencer = activos.filter((c) => ["vencido", "por_vencer"].includes(estadoVencimiento(c.fin)));
  const fechaCorta = (f: string) => new Date(f + "T00:00:00").toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "2-digit" });
  const palabraVence = (fin: string | null) => {
    const e = estadoVencimiento(fin);
    const d = diasHasta(fin);
    if (e === "vencido") return <span className="text-rose-700">Vencido</span>;
    if (e === "por_vencer") return <span className="text-amber-700">{d === 0 ? "Vence hoy" : `En ${d} d`}</span>;
    if (e === "sin_fecha") return <span className="text-gris">Abierto</span>;
    return <span className="text-emerald-700">Vigente</span>;
  };

  return (
    <>
    {/* ── Celular ── */}
    <div className="space-y-5 lg:hidden">
      {porVencer.length > 0 && (
        <FilaPendiente
          cantidad={porVencer.length}
          texto={porVencer.length === 1 ? "1 contrato vencido o por vencer" : `${porVencer.length} contratos vencidos o por vencer`}
          href={cerrados ? "/flota/contratos#contratos-movil" : "#contratos-movil"}
          tono="alerta"
        />
      )}
      <CifraMovil etiqueta="Compromiso mensual" valor={formatearMonto(mensual)} detalle={`${activos.length} contrato${activos.length === 1 ? "" : "s"} activo${activos.length === 1 ? "" : "s"}`} />
      {enServicio.length > 0 && <FormularioContrato vehiculos={enServicio} claseBoton={BOTON_MOVIL} texto="Nuevo contrato" />}
      <div id="contratos-movil" className="scroll-mt-20 space-y-2.5">
        <ChipsMovil
          opciones={[
            { href: "/flota/contratos", texto: "Activos", activo: !cerrados },
            { href: "/flota/contratos?ver=cerrados", texto: "Cerrados", activo: cerrados },
          ]}
        />
        <ListaMovil vacio={cerrados ? "No hay contratos cerrados." : "Sin contratos activos."}>
          {contratos.map((c) => {
            const v = vehiculo.get(c.vehiculoId);
            return (
              <TarjetaMovil
                key={c.id}
                href={`/flota/vehiculos/${c.vehiculoId}`}
                titulo={`${ETIQUETA_TIPO_CONTRATO[c.tipo]}${c.proveedor ? ` · ${c.proveedor}` : ""}`}
                derecha={formatearMonto(c.costoRecurrente)}
                estado={c.cerrado ? <span className="text-gris">Cerrado</span> : palabraVence(c.fin)}
                meta={[v?.patente, c.fin ? `hasta ${fechaCorta(c.fin)}` : null].filter(Boolean).join(" · ")}
                pie={<AccionesContratoMovil id={c.id} vehiculoId={c.vehiculoId} cerrado={c.cerrado} />}
              />
            );
          })}
        </ListaMovil>
      </div>
    </div>

    <div className="space-y-4 max-lg:hidden">
      <IntroSeccion
        Icono={IconFileText}
        tono="bg-indigo-500/10 text-indigo-600"
        titulo="Contratos"
        bajada="Leasing, seguros, arriendos y GPS de cada vehículo. El tablero avisa 30 días antes de que terminen."
      >
        <div className="flex flex-wrap items-center gap-3">
          {enServicio.length > 0 && <FormularioContrato vehiculos={enServicio} />}
          <span className="text-sm text-gris">Compromiso mensual: <strong className="text-tinta">{formatearMonto(mensual)}</strong></span>
        </div>
      </IntroSeccion>

      <div className="flex gap-1.5">
        {[{ k: "", t: "Activos" }, { k: "cerrados", t: "Cerrados" }].map((f) => (
          <Link
            key={f.k}
            href={f.k ? `/flota/contratos?ver=${f.k}` : "/flota/contratos"}
            className={`shrink-0 max-lg:inline-flex max-lg:min-h-11 max-lg:items-center rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${(ver ?? "") === f.k ? "border-tinta bg-tinta text-superficie" : "border-borde bg-superficie text-gris hover:border-naranjo/50 hover:text-tinta"}`}
          >
            {f.t}
          </Link>
        ))}
      </div>

      {contratos.length === 0 ? (
        <div className={`${TARJETA} p-10 text-center text-sm text-gris`}>{cerrados ? "No hay contratos cerrados." : "Sin contratos activos."}</div>
      ) : (
        <>
        <div className={`${TARJETA} ${TABLA_ESCRITORIO} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-borde text-left text-[11px] font-semibold uppercase tracking-wide text-gris">
                  <th className="px-4 py-3">Vehículo</th>
                  <th className="px-4 py-3">Contrato</th>
                  <th className="px-4 py-3">Vigencia</th>
                  <th className="px-4 py-3 text-right">Cuota</th>
                  <th className="px-4 py-3">Vence</th>
                  <th className="px-2 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borde">
                {contratos.map((c) => {
                  const v = vehiculo.get(c.vehiculoId);
                  return (
                    <tr key={c.id} className="transition hover:bg-tinta/[0.02]">
                      <td className="px-4 py-3">
                        {v && (
                          <Link href={`/flota/vehiculos/${v.id}`} className="flex items-center gap-2 hover:text-naranjo">
                            <Patente patente={v.patente} chica />
                            <span className="truncate text-xs text-gris">{nombreVehiculo(v)}</span>
                          </Link>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-tinta">{ETIQUETA_TIPO_CONTRATO[c.tipo]}</span>
                        <span className="block text-xs text-gris">{[c.proveedor, c.referencia].filter(Boolean).join(" · ") || "—"}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-gris">{fechaCl(c.inicio)} → {c.fin ? fechaCl(c.fin) : "indefinido"}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-tinta">
                        {formatearMonto(c.costoRecurrente)} <span className="text-xs text-gris">{ETIQUETA_FRECUENCIA[c.frecuencia].toLowerCase()}</span>
                      </td>
                      <td className="px-4 py-3">{c.cerrado ? <span className="text-xs text-gris">Cerrado</span> : <ChipVencimiento fecha={c.fin} corto />}</td>
                      <td className="px-2 py-3 text-right"><AccionesContrato id={c.id} vehiculoId={c.vehiculoId} cerrado={c.cerrado} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}
    </div>
    </>
  );
}
