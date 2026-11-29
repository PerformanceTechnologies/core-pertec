import Link from "next/link";
import { IconAlertTriangle, IconTruckDelivery } from "@tabler/icons-react";
import IntroSeccion from "@/components/inventario/IntroSeccion";
import EntregaDevolucion from "@/components/fin/EntregaDevolucion";
import { exigirAccesoApp } from "@/lib/autorizacion";
import { hitosDeArriendoAbiertos, panelDeHito } from "@/lib/fin/arriendo-registros";
import { TARJETA } from "@/lib/estilos";

export const dynamic = "force-dynamic";

/**
 * Los arriendos abiertos, con su entrega y devolución: la pantalla de bodega. Quien recibe los equipos de vuelta
 * revisa cómo llegaron, sube las fotos y valida la devolución; eso devuelve el stock al inventario.
 */
export default async function ArriendosPage() {
  await exigirAccesoApp("inventario");
  let hitos: Awaited<ReturnType<typeof hitosDeArriendoAbiertos>> = [];
  let error: string | null = null;
  try { hitos = await hitosDeArriendoAbiertos(); } catch (e) { error = e instanceof Error ? e.message.replace(/^\[fin\]\s*/, "") : "No se pudieron leer los arriendos."; }
  const paneles = await Promise.all(hitos.map((h) => panelDeHito(h.id).then((p) => ({ h, p, error: null as string | null })).catch((e) => ({ h, p: null, error: e instanceof Error ? e.message.replace(/^\[fin\]\s*/, "") : "No se pudo leer este arriendo." }))));

  return (
    <div className="space-y-4">
      <IntroSeccion Icono={IconTruckDelivery} tono="bg-naranjo/12 text-naranjo" titulo="Arriendos" bajada="Los equipos que están con clientes. Registra cómo salen y cómo vuelven, con fotos, y valida la devolución para que el stock regrese al inventario." />
      {error && <p role="alert" className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-tinta"><IconAlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" />{error}</p>}
      {!error && paneles.length === 0 && <div className={`${TARJETA} p-10 text-center text-sm text-gris`}>No hay arriendos abiertos.</div>}
      {paneles.map(({ h, p, error: e }) => (
        <section key={h.id} className="space-y-2">
          <h3 className="px-1 text-sm font-bold text-tinta">{h.codigo}{h.cliente ? ` · ${h.cliente}` : ""}<span className="ml-2 text-xs font-normal text-gris">{h.cotizacion ?? ""}</span></h3>
          {p ? <EntregaDevolucion panel={p} /> : <p role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-tinta">{e}</p>}
        </section>
      ))}
      <p className="px-1 text-xs text-gris">Las cotizaciones y los hitos de cada arriendo están en <Link href="/leads" className="font-semibold text-naranjo hover:underline">Leads</Link> y en Ventas y cobranza.</p>
    </div>
  );
}
