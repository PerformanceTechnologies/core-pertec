import Link from "next/link";
import { IconArrowsExchange, IconPlus } from "@tabler/icons-react";
import IntroSeccion, { Pistas } from "@/components/inventario/IntroSeccion";
import { listarTransferencias } from "@/lib/inventario";
import { ETIQUETA_CLASE, type ClaseOperacion } from "@/lib/inventario-modelo";
import { TABLA_ESCRITORIO, TARJETA } from "@/lib/estilos";
import { ChipEstado, IconoClase } from "@/components/inventario/Visual";
import MenuOpciones from "@/components/MenuOpciones";
import { BOTON_MOVIL, ChipsMovil, ListaMovil, TarjetaMovil } from "@/components/movil/piezas";
import { OPCION_MOVIL, PalabraEstado } from "@/components/inventario/Movil";

export const dynamic = "force-dynamic";

const FILTROS: { clave: string; etiqueta: string }[] = [
  { clave: "", etiqueta: "Todas" },
  { clave: "recepcion", etiqueta: "Recepciones" },
  { clave: "entrega", etiqueta: "Entregas" },
  { clave: "interna", etiqueta: "Internas" },
  { clave: "ajuste", etiqueta: "Ajustes" },
];

export default async function OperacionesPage({ searchParams }: { searchParams: Promise<{ clase?: string; ver?: string }> }) {
  const { clase, ver } = await searchParams;
  const transferencias = await listarTransferencias(clase ? { clase: clase as ClaseOperacion } : {});
  // Celular: «Por validar» es un chip más (solo filtra la lista del celular).
  const porValidar = transferencias.filter((t) => t.estado === "borrador" || t.estado === "listo");
  const soloPendientes = ver === "pendientes";
  const listaMovil = soloPendientes ? porValidar : transferencias;
  const chips = [
    { href: "/inventario/operaciones", texto: "Todas", activo: !clase && !soloPendientes },
    { href: `/inventario/operaciones?ver=pendientes${clase ? `&clase=${clase}` : ""}`, texto: "Por validar", activo: soloPendientes, cantidad: porValidar.length },
    { href: "/inventario/operaciones?clase=recepcion", texto: "Entradas", activo: clase === "recepcion" && !soloPendientes },
    { href: "/inventario/operaciones?clase=entrega", texto: "Salidas", activo: clase === "entrega" && !soloPendientes },
    { href: "/inventario/operaciones?clase=interna", texto: "Internas", activo: clase === "interna" && !soloPendientes },
  ];

  return (
    <>
    {/* ── Celular: una acción, chips y la lista ── */}
    <div className="space-y-5 lg:hidden">
      <div className="flex items-center gap-2">
        <Link href={`/inventario/operaciones/nueva${clase ? `?clase=${clase}` : ""}`} className={`${BOTON_MOVIL} flex-1`}>
          <IconPlus size={18} /> Nueva operación
        </Link>
        <MenuOpciones className="shrink-0">
          <Link href="/inventario/operaciones/nueva?clase=recepcion" className={OPCION_MOVIL}>Recepción (entra)</Link>
          <Link href="/inventario/operaciones/nueva?clase=entrega" className={OPCION_MOVIL}>Entrega (sale)</Link>
          <Link href="/inventario/operaciones/nueva?clase=interna" className={OPCION_MOVIL}>Transferencia interna</Link>
          <Link href="/inventario/ajustes" className={OPCION_MOVIL}>Ajuste de stock</Link>
          <Link href="/inventario/operaciones?clase=ajuste" className={OPCION_MOVIL}>Ver solo ajustes</Link>
        </MenuOpciones>
      </div>
      <div className="space-y-2.5">
        <ChipsMovil opciones={chips} />
        <ListaMovil vacio={soloPendientes ? "Nada por validar." : `No hay operaciones${clase ? " de este tipo" : ""} todavía.`}>
          {listaMovil.map((t) => (
            <TarjetaMovil
              key={t.id}
              href={`/inventario/operaciones/${t.id}`}
              titulo={<span className="font-mono">{t.referencia}</span>}
              derecha={<span className="text-xs font-semibold text-gris">{new Date(t.creadoEn).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}</span>}
              estado={<PalabraEstado estado={t.estado} />}
              meta={`${ETIQUETA_CLASE[t.clase]}${t.contraparte ? ` · ${t.contraparte}` : ""}`}
            />
          ))}
        </ListaMovil>
      </div>
    </div>

    <div className="space-y-4 max-lg:hidden">
      <IntroSeccion compacto
        Icono={IconArrowsExchange}
        tono="bg-violet-500/10 text-violet-600"
        titulo="Operaciones"
        bajada="Todo lo que entra, sale o se mueve entre bodegas. Cada operación es un documento con su número."
        accion={{ href: "/inventario/operaciones/nueva", texto: "Nueva operación", Icono: IconPlus }}
      >
        <Pistas items={["Crea la operación", "Revisa los productos", "Valida para mover el stock"]} />
      </IntroSeccion>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1.5 max-lg:-mx-1 max-lg:flex-nowrap max-lg:overflow-x-auto max-lg:px-1 [scrollbar-width:none]">
          {FILTROS.map((f) => {
            const on = (clase ?? "") === f.clave;
            return (
              <Link
                key={f.clave}
                href={f.clave ? `/inventario/operaciones?clase=${f.clave}` : "/inventario/operaciones"}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition max-lg:inline-flex max-lg:min-h-11 max-lg:items-center ${on ? "border-tinta bg-tinta text-superficie" : "border-borde bg-superficie text-gris hover:border-naranjo/50 hover:text-tinta"}`}
              >
                {f.etiqueta}
              </Link>
            );
          })}
        </div>
      </div>

      {transferencias.length === 0 ? (
        <div className={`${TARJETA} p-10 text-center`}>
          <p className="text-sm text-gris">No hay operaciones{clase ? " de este tipo" : ""} todavía.</p>
          <Link href={`/inventario/operaciones/nueva${clase ? `?clase=${clase}` : ""}`} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-naranjo hover:underline">
            <IconPlus size={16} /> Crear la primera
          </Link>
        </div>
      ) : (
        <>
        <div className={`${TARJETA} ${TABLA_ESCRITORIO} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-borde text-left text-[11px] font-semibold uppercase tracking-wide text-gris">
                  <th className="px-3 py-2">Documento</th>
                  <th className="px-3 py-2">Contraparte</th>
                  <th className="px-3 py-2">Fecha</th>
                  <th className="px-3 py-2">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borde">
                {transferencias.map((t) => (
                  <tr key={t.id} className="transition hover:bg-tinta/[0.02]">
                    <td className="px-3 py-1.5">
                      <Link href={`/inventario/operaciones/${t.id}`} className="flex items-center gap-3">
                        <IconoClase clase={t.clase} chico />
                        <span>
                          <span className="block font-mono font-bold text-tinta hover:text-naranjo">{t.referencia}</span>
                          <span className="block text-xs text-gris">{ETIQUETA_CLASE[t.clase]}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-3 py-1.5 text-gris">{t.contraparte ?? "—"}</td>
                    <td className="px-3 py-1.5 text-gris">{new Date(t.creadoEn).toLocaleDateString("es-CL")}</td>
                    <td className="px-3 py-1.5"><ChipEstado estado={t.estado} /></td>
                  </tr>
                ))}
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
