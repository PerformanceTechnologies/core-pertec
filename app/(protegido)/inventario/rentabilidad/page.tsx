import Link from "next/link";
import { IconAlertTriangle, IconCoin } from "@tabler/icons-react";
import IntroSeccion from "@/components/inventario/IntroSeccion";
import { ChipsMovil, CifraMovil, ListaMovil, PlegableMovil, TarjetaMovil } from "@/components/movil/piezas";
import { TABLA_ESCRITORIO, TARJETA } from "@/lib/estilos";
import { contextoFinApi } from "@/lib/fin/datos";
import { clp, fechaCl } from "@/lib/fin/reglas";
import { rentabilidadDeEmpresa } from "@/lib/fin/rentabilidad-equipos-datos";
import type { RentaEquipo, ResumenRenta } from "@/lib/fin/rentabilidad-equipos";

export const dynamic = "force-dynamic";

const ORDENES = {
  ingresos: "Más facturan",
  uso: "Más arrendados",
  recuperado: "Menos recuperados",
  parados: "Parados",
} as const;
type Orden = keyof typeof ORDENES;

const pct = (x: number) => `${Math.round(x * 100)}%`;
const montoCorto = (n: number) =>
  Math.abs(n) >= 1_000_000 ? `$${(n / 1_000_000).toLocaleString("es-CL", { maximumFractionDigits: 1 })} M` : Math.abs(n) >= 10_000 ? `$${Math.round(n / 1000).toLocaleString("es-CL")} mil` : clp(n);
const unidades = (n: number) => `${n.toLocaleString("es-CL", { maximumFractionDigits: 2 })} ${n === 1 ? "unidad" : "unidades"}`;
/** Verde desde 60% de uso, ámbar desde 30%, rojo bajo eso. */
const tonoUso = (u: number | null) => (u === null ? "bg-gris-suave" : u >= 0.6 ? "bg-ok" : u >= 0.3 ? "bg-amber-500" : "bg-alerta");

function ordenar(r: ResumenRenta, orden: Orden): RentaEquipo[] {
  const lista = orden === "parados" ? [...r.parados] : [...r.equipos];
  if (orden === "uso") lista.sort((a, b) => (b.uso ?? -1) - (a.uso ?? -1));
  if (orden === "recuperado") lista.sort((a, b) => (a.recuperado ?? Infinity) - (b.recuperado ?? Infinity));
  if (orden === "parados") lista.sort((a, b) => b.inversion - a.inversion);
  return lista;
}

function Barra({ valor, tono }: { valor: number; tono: string }) {
  return (
    <div className="h-2 w-full min-w-16 overflow-hidden rounded-full bg-tinta/[0.07]">
      <div className={`h-full rounded-full ${tono}`} style={{ width: `${Math.max(2, Math.min(100, Math.round(valor * 100)))}%` }} />
    </div>
  );
}

function Recuperado({ e }: { e: RentaEquipo }) {
  if (e.recuperado === null) return <span className="text-xs text-gris" title="El producto tiene costo 0 en el inventario">Sin costo cargado</span>;
  if (e.recuperado >= 1) return <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-ok">Pagado · {pct(e.recuperado)}</span>;
  return (
    <div>
      <Barra valor={e.recuperado} tono="bg-naranjo" />
      <p className="mt-1 text-[11px] text-gris">
        {pct(e.recuperado)}
        {e.mesesParaRecuperar !== null ? ` · faltan ~${e.mesesParaRecuperar} ${e.mesesParaRecuperar === 1 ? "mes" : "meses"}` : " · sin facturación en 12 meses"}
      </p>
    </div>
  );
}

export default async function RentabilidadPage({ searchParams }: { searchParams: Promise<{ orden?: string }> }) {
  const { orden: o } = await searchParams;
  const orden: Orden = o && o in ORDENES ? (o as Orden) : "ingresos";

  const ctx = await contextoFinApi();
  if (!ctx) {
    return (
      <div className={`${TARJETA} p-8 text-center text-sm text-gris`}>
        La rentabilidad se calcula con la facturación: para verla necesitas acceso a Gestión financiera y estar en una empresa que la use.
      </div>
    );
  }
  let r: ResumenRenta | null = null;
  let error: string | null = null;
  try {
    r = await rentabilidadDeEmpresa(ctx);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  if (!r) return <p role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-tinta">{error}</p>;

  const lista = ordenar(r, orden);
  const invParados = r.parados.reduce((s, e) => s + e.inversion, 0);
  const href = (x: Orden) => (x === "ingresos" ? "/inventario/rentabilidad" : `/inventario/rentabilidad?orden=${x}`);
  const avisoSinEnlace = r.sinEnlace12 > 0 && (
    <p className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-tinta">
      <IconAlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" />
      <span>{clp(r.sinEnlace12)} facturados en los últimos 12 meses vienen de arriendos cuyas líneas no tienen producto del inventario: no se le asignan a ningún equipo. Se enlazan en la entrega del arriendo (Inventario › Arriendos).</span>
    </p>
  );
  const comoSeCalcula = (
    <ul className="list-disc space-y-1 pl-4 text-xs text-gris">
      <li><b className="text-tinta">Facturado:</b> lo facturado de cada hito de arriendo (neto, sin IVA), repartido entre los productos de la cotización según el valor de cada línea. El flete y otras líneas sin producto no se le cargan a ningún equipo.</li>
      <li><b className="text-tinta">Uso:</b> días arrendados en los últimos 12 meses según el período de cada hito, por la cantidad, dividido por las unidades × 365.</li>
      <li><b className="text-tinta">Inversión:</b> el costo del producto en el inventario × las unidades propias (en bodega, no operativas y arrendadas). No incluye mantenciones ni reparaciones: el Core todavía no las registra por equipo.</li>
      <li><b className="text-tinta">Recuperado:</b> todo lo facturado desde siempre dividido por la inversión. Lo que falta se estima al ritmo de los últimos 12 meses.</li>
    </ul>
  );

  if (r.equipos.length === 0) {
    return (
      <div className={`${TARJETA} grid place-items-center gap-3 p-14 text-center`}>
        <IconCoin size={40} stroke={1.4} className="text-gris-suave" />
        <p className="text-sm font-semibold text-tinta">Todavía no hay equipos con arriendos</p>
        <p className="max-w-md text-xs text-gris">Aparecen aquí los productos del inventario que estén en una cotización de arriendo aceptada. Si los arriendos se cotizaron con texto libre, enlaza cada línea con su producto en Inventario › Arriendos.</p>
        {avisoSinEnlace}
      </div>
    );
  }

  return (
    <>
      {/* ── Celular ── */}
      <div className="space-y-5 lg:hidden">
        <CifraMovil
          etiqueta="Facturado en arriendos · 12 meses"
          valor={montoCorto(r.ingresos12)}
          secundarias={[
            { etiqueta: "Uso promedio", valor: r.uso === null ? "—" : pct(r.uso) },
            { etiqueta: "Parados", valor: `${r.parados.length}`, tono: r.parados.length ? "text-alerta" : "" },
          ]}
        />
        <ChipsMovil opciones={(Object.keys(ORDENES) as Orden[]).map((x) => ({ href: href(x), texto: ORDENES[x], activo: orden === x, cantidad: x === "parados" ? r.parados.length : undefined }))} />
        {avisoSinEnlace}
        <ListaMovil vacio="Ningún equipo parado: todos tuvieron arriendo en los últimos 12 meses.">
          {lista.map((e) => (
            <TarjetaMovil
              key={e.producto.id}
              href={`/inventario/productos/${e.producto.id}`}
              titulo={e.producto.nombre}
              derecha={montoCorto(e.ingresos12)}
              estado={<span className={e.uso !== null && e.uso >= 0.6 ? "text-ok" : e.uso !== null && e.uso >= 0.3 ? "text-aviso" : "text-alerta"}>{e.uso === null ? "Sin unidades" : `${pct(e.uso)} del año`}</span>}
              meta={e.recuperado === null ? "Sin costo cargado" : e.recuperado >= 1 ? "Ya se pagó" : `Recuperado ${pct(e.recuperado)}`}
            />
          ))}
        </ListaMovil>
        <PlegableMovil titulo="Cómo se calcula">{comoSeCalcula}</PlegableMovil>
      </div>

      {/* ── Pantalla grande ── */}
      <div className="space-y-5 max-lg:hidden">
        <IntroSeccion
          Icono={IconCoin}
          tono="bg-naranjo/12 text-naranjo"
          titulo="Rentabilidad"
          bajada="Cuánto ha facturado cada equipo de arriendo, cuánto del año pasó arrendado y cuánto falta para que se pague solo. Sirve para decidir qué volver a comprar y qué está parado en bodega."
        />
        <div className="grid grid-cols-4 gap-3">
          {[
            ["Inversión en equipos de arriendo", montoCorto(r.inversion), `${r.equipos.length} productos`, ""],
            ["Facturado en 12 meses", montoCorto(r.ingresos12), r.inversion > 0 ? `${pct(r.ingresos12 / r.inversion)} de la inversión` : "", ""],
            ["Uso promedio del año", r.uso === null ? "—" : pct(r.uso), "días arrendados / días disponibles", ""],
            ["Parados (sin arriendo en 12 meses)", `${r.parados.length}`, r.parados.length ? `${montoCorto(invParados)} inmovilizados` : "Ninguno", r.parados.length ? "text-alerta" : ""],
          ].map(([t, v, d, tono]) => (
            <div key={t} className={`${TARJETA} p-4`}>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-gris">{t}</p>
              <p className={`mt-1 font-condensed text-3xl font-bold tabular-nums ${tono || "text-tinta"}`}>{v}</p>
              {d && <p className="mt-0.5 text-xs text-gris">{d}</p>}
            </div>
          ))}
        </div>
        {avisoSinEnlace}
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(ORDENES) as Orden[]).map((x) => (
            <Link key={x} href={href(x)} aria-current={orden === x ? "page" : undefined} className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${orden === x ? "bg-tinta text-crema" : "bg-tinta/[0.06] text-tinta/75 hover:bg-tinta/[0.1]"}`}>
              {ORDENES[x]}{x === "parados" ? ` (${r.parados.length})` : ""}
            </Link>
          ))}
        </div>
        <div className={`${TABLA_ESCRITORIO} overflow-x-auto rounded-xl border border-borde bg-superficie`}>
          <table className="w-full min-w-[60rem] text-sm">
            <thead>
              <tr className="border-b border-borde text-left text-[11px] font-semibold uppercase tracking-wide text-gris">
                <th className="px-4 py-2.5">Equipo</th>
                <th className="px-3 py-2.5">Uso del año</th>
                <th className="px-3 py-2.5 text-right">Facturado 12 meses</th>
                <th className="px-3 py-2.5 text-right">Por unidad al mes</th>
                <th className="px-3 py-2.5 text-right">Inversión</th>
                <th className="px-3 py-2.5">Recuperado</th>
                <th className="px-3 py-2.5">Último arriendo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borde">
              {lista.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-gris">Ningún equipo parado: todos tuvieron arriendo en los últimos 12 meses.</td></tr>}
              {lista.map((e) => (
                <tr key={e.producto.id} className="align-middle hover:bg-tinta/[0.02]">
                  <td className="px-4 py-3">
                    <Link href={`/inventario/productos/${e.producto.id}`} className="font-semibold text-tinta hover:text-naranjo">{e.producto.nombre}</Link>
                    <p className="text-[11px] text-gris">{[e.producto.sku, unidades(e.producto.unidades), `${e.arriendos} ${e.arriendos === 1 ? "arriendo" : "arriendos"}`].filter(Boolean).join(" · ")}</p>
                  </td>
                  <td className="w-44 px-3 py-3">
                    {e.uso === null ? <span className="text-xs text-gris">Sin unidades en stock</span> : <><Barra valor={e.uso} tono={tonoUso(e.uso)} /><p className="mt-1 text-[11px] text-gris">{pct(e.uso)} · {e.diasUnidad12.toLocaleString("es-CL")} días-unidad</p></>}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {clp(e.ingresos12)}
                    {e.porFacturar > 0 && <p className="text-[11px] text-gris">+ {clp(e.porFacturar)} por facturar</p>}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">{e.mensualPorUnidad === null ? "—" : clp(e.mensualPorUnidad)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{e.inversion > 0 ? clp(e.inversion) : <span className="text-gris">—</span>}</td>
                  <td className="w-48 px-3 py-3"><Recuperado e={e} /></td>
                  <td className="px-3 py-3 text-xs text-gris">{e.ultimoArriendo ? fechaCl(e.ultimoArriendo) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className={`${TARJETA} p-4`}>
          <p className="mb-2 text-xs font-bold text-tinta">Cómo se calcula</p>
          {comoSeCalcula}
        </div>
      </div>
    </>
  );
}
