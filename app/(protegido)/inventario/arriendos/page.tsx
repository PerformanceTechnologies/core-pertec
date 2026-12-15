import Link from "next/link";
import { IconAlertTriangle, IconBellRinging, IconTruckDelivery } from "@tabler/icons-react";
import IntroSeccion from "@/components/inventario/IntroSeccion";
import EntregaDevolucion from "@/components/fin/EntregaDevolucion";
import { exigirAccesoApp } from "@/lib/autorizacion";
import { hoyEnSantiago } from "@/lib/graph-calendario";
import { diasHastaFecha, etiquetaDevolucion, ordenarArriendosPorDevolucion } from "@/lib/fin/arriendo-registros-modelo";
import { hitosDeArriendoAbiertos, panelDeHito } from "@/lib/fin/arriendo-registros";
import { TARJETA } from "@/lib/estilos";
import { contextoFinApi, contextoLeadsApi } from "@/lib/fin/datos";

export const dynamic = "force-dynamic";

/**
 * Los arriendos abiertos, con su entrega y devolución: la pantalla de bodega. Quien recibe los equipos de vuelta
 * revisa cómo llegaron, sube las fotos y valida la devolución; eso devuelve el stock al inventario.
 */
export default async function ArriendosPage() {
  await exigirAccesoApp("inventario");
  let hitos: Awaited<ReturnType<typeof hitosDeArriendoAbiertos>> = [];
  let error: string | null = null;
  try { hitos = ordenarArriendosPorDevolucion(await hitosDeArriendoAbiertos()); } catch (e) { error = e instanceof Error ? e.message.replace(/^\[fin\]\s*/, "") : "No se pudieron leer los arriendos."; }
  const paneles = await Promise.all(hitos.map((h) => panelDeHito(h.id).then((p) => ({ h, p, error: null as string | null })).catch((e) => ({ h, p: null, error: e instanceof Error ? e.message.replace(/^\[fin\]\s*/, "") : "No se pudo leer este arriendo." }))));

  // Extender crea un hito que se cobra: solo Ventas (Leads) o Finanzas, aunque la pantalla sea de Inventario.
  const puedeExtender = Boolean((await contextoFinApi()) ?? (await contextoLeadsApi()));
  const hoy = hoyEnSantiago().iso;
  const fechaCl = (iso: string) => iso.split("-").reverse().join("-");
  const conAviso = hitos.filter((h) => h.fechaAviso).length;

  return (
    <div className="space-y-4">
      {!error && paneles.length > 0 && (
        <p className="text-xs text-gris lg:hidden">
          {paneles.length} {paneles.length === 1 ? "arriendo abierto" : "arriendos abiertos"} · los que vuelven primero, arriba
        </p>
      )}
      <div className="max-lg:hidden"><IntroSeccion Icono={IconTruckDelivery} tono="bg-naranjo/12 text-naranjo" titulo="Arriendos" bajada="Los equipos que están con clientes, los que se devuelven primero arriba. Registra cómo salen y cómo vuelven, con fotos, y valida la devolución para que el stock regrese al inventario." /></div>
      {conAviso > 0 && <p className="flex items-center gap-2 px-1 text-sm text-tinta"><IconBellRinging size={16} className="text-sky-600" /> {conAviso} {conAviso === 1 ? "arriendo tiene" : "arriendos tienen"} una devolución anunciada.</p>}
      {error && <p role="alert" className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-tinta"><IconAlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" />{error}</p>}
      {!error && paneles.length === 0 && <div className={`${TARJETA} p-10 text-center text-sm text-gris`}>No hay arriendos abiertos.</div>}
      {paneles.map(({ h, p, error: e }) => (
        <section key={h.id} className="space-y-2">
          <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-sm font-bold text-tinta max-lg:text-[15px]">
            {h.codigo}{h.cliente ? ` · ${h.cliente}` : ""}<span className="text-xs font-normal text-gris">{h.cotizacion ?? ""}</span>
            {h.fechaAviso ? (
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${diasHastaFecha(hoy, h.fechaAviso) < 0 ? "bg-rose-500/12 text-rose-700 dark:text-rose-300" : "bg-sky-500/12 text-sky-700 dark:text-sky-300"}`}>Se devuelve el {fechaCl(h.fechaAviso)} · {etiquetaDevolucion(diasHastaFecha(hoy, h.fechaAviso))}</span>
            ) : null}
          </h3>
          {p ? <EntregaDevolucion panel={p} puedeExtender={puedeExtender} /> : <p role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-tinta">{e}</p>}
        </section>
      ))}
      <p className="px-1 text-xs text-gris max-lg:hidden">Las cotizaciones y los hitos de cada arriendo están en <Link href="/leads" className="font-semibold text-naranjo hover:underline">Leads</Link> y en Ventas y cobranza.</p>
    </div>
  );
}
