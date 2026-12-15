import Link from "next/link";
import type { CotizacionResumen } from "@/lib/cotizador";
import { money, pct } from "@/lib/cotizador/formato";
import { puedeEnCotizador, type RolCotizador } from "@/lib/permisos-cotizador";
import FormularioCotizacion from "./FormularioCotizacion";
import TablaCotizaciones from "./TablaCotizaciones";
import ImportarPropuesta from "./ImportarPropuesta";
import DetalleCotizaciones from "./DetalleCotizaciones";
import { crearCotizacionAction } from "@/app/(protegido)/cotizador/acciones";
import MenuOpciones from "@/components/MenuOpciones";
import { BOTON_MOVIL, CifraMovil } from "@/components/movil/piezas";
import { ITEM_MENU } from "@/components/fin/estilos";

export default function PanelCotizador({
  cotizaciones,
  rol,
  autores,
  nueva = false,
}: {
  cotizaciones: CotizacionResumen[];
  rol: RolCotizador;
  /** id → nombre de quien creó cada cotización; solo llega cuando mira el admin. */
  autores?: Record<string, string>;
  /** Celular: «Nueva cotización» abre el formulario (?nueva=1). */
  nueva?: boolean;
}) {
  const puedeCrear = puedeEnCotizador(rol, "crear_cotizacion");
  const puedeEliminar = puedeEnCotizador(rol, "eliminar_cotizacion");
  const puedeAdministrarParametros = puedeEnCotizador(rol, "administrar_parametros_legales");

  // Los KPI se calculan SOLO sobre cotizaciones reales: una cotización de
  // ejemplo (es_demo) tiene cifras ilustrativas, y dejarla dentro inflaba el
  // monto cotizado del portafolio con plata que no existe.
  const reales = cotizaciones.filter((c) => !c.esDemo);
  const nDemos = cotizaciones.length - reales.length;

  const totalNeto = reales.reduce((acc, c) => acc + (c.summary?.ecoTotalNeto ?? 0), 0);
  const adjudicadas = reales.filter((c) => c.estado === "adjudicada" || c.estado === "emitida").length;
  const margenProm = reales.length
    ? reales.reduce((acc, c) => acc + (c.summary?.margenEfectivoTotal ?? 0), 0) / reales.length
    : 0;
  const notaDemo = nDemos > 0 ? ` · ${nDemos} de ejemplo excluida${nDemos === 1 ? "" : "s"}` : "";

  return (
    // El <main> del core no tiene tope de ancho: sin esto, en un monitor de
    // 1900px los filtros y el título se estiran a todo lo largo.
    <div className="animar-entrada max-w-[1500px]">
      <Link
        href="/"
        // En el celular ya está «Volver al Core» arriba: este solo en pantallas grandes.
        className="hidden text-xs font-medium text-tinta/50 transition-colors hover:text-naranjo focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-naranjo lg:inline"
      >
        ← Volver al inicio
      </Link>

      {/* ── Celular: la cifra, una acción y lo demás en «Opciones» (el título ya está arriba) ── */}
      <div className="space-y-5 lg:hidden">
        <CifraMovil
          etiqueta="Cotizado · neto/mes"
          valor={money(totalNeto)}
          detalle={`${reales.length} cotizaci${reales.length === 1 ? "ón" : "ones"}`}
          secundarias={[
            { etiqueta: "Adjudicación", valor: cotizaciones.length ? pct(adjudicadas / cotizaciones.length, 0) : "—" },
            { etiqueta: "Margen prom.", valor: pct(margenProm), tono: "text-teal" },
          ]}
        />
        {puedeCrear && !nueva && (
          <Link href="/cotizador?nueva=1" className={BOTON_MOVIL}>+ Nueva cotización</Link>
        )}
      </div>

      <div className="mt-3 flex flex-col gap-4 max-lg:hidden lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <span className="etiqueta-seccion">Cotizador</span>
          {/* Tamaño de display y tracking cerrado: es el título de la página, no
              un subtítulo. Y en dos líneas, que a 2xl en una sola se leía como un
              párrafo en negrita. */}
          <h1 className="mt-2 max-w-[24ch] font-condensed text-3xl font-bold uppercase leading-[0.95] tracking-tight text-tinta sm:text-4xl">
            Cotizaciones
            <span className="block text-tinta/40">Servicios de vulcanización</span>
          </h1>
        </div>

        {/* Los enlaces de administración en fila y no apilados en una columna
            angosta: apilados a la derecha del título formaban una segunda columna
            de texto que competía con él. */}
        {/* Celular: chips en una fila con scroll lateral. */}
        <nav className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium max-lg:-mx-4 max-lg:flex-nowrap max-lg:gap-2 max-lg:overflow-x-auto max-lg:px-4 max-lg:[scrollbar-width:none] lg:shrink-0">
          <Link
            href="/cotizador/catalogos"
            className="text-tinta/55 transition-colors hover:text-naranjo focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-naranjo max-lg:inline-flex max-lg:min-h-11 max-lg:shrink-0 max-lg:items-center max-lg:rounded-full max-lg:border max-lg:border-borde max-lg:bg-superficie max-lg:px-4"
          >
            Catálogos →
          </Link>
          <Link
            href="/cotizador/empresas"
            className="text-tinta/55 transition-colors hover:text-naranjo focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-naranjo max-lg:inline-flex max-lg:min-h-11 max-lg:shrink-0 max-lg:items-center max-lg:rounded-full max-lg:border max-lg:border-borde max-lg:bg-superficie max-lg:px-4"
          >
            Empresas →
          </Link>
          {puedeAdministrarParametros && (
            <Link
              href="/cotizador/parametros"
              className="text-tinta/55 transition-colors hover:text-naranjo focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-naranjo max-lg:inline-flex max-lg:min-h-11 max-lg:shrink-0 max-lg:items-center max-lg:rounded-full max-lg:border max-lg:border-borde max-lg:bg-superficie max-lg:px-4"
            >
              Parámetros legales →
            </Link>
          )}
        </nav>
      </div>

      {/* Los tres KPI pasan a una cinta de segmentos, igual que en Rendir Gastos
          y Mi Día: mismos tintes, menos alto, y la tabla queda más arriba. Los
          rótulos salen de la caja alta — competían con el título y con los
          encabezados de la tabla. */}
      <dl className="mt-8 grid grid-cols-1 max-lg:hidden overflow-hidden rounded-2xl border border-borde sm:grid-cols-3">
        <div className="border-b border-borde bg-naranjo/[0.06] px-5 py-4 max-lg:px-4 max-lg:py-3 sm:border-b-0 sm:border-r">
          <dt className="text-xs font-medium text-tinta/55">Monto cotizado · neto/mes</dt>
          <dd className="mt-1 font-condensed text-2xl font-bold leading-none tracking-tight tabular-nums text-tinta sm:text-3xl">
            {money(totalNeto)}
          </dd>
          <dd className="mt-1.5 text-[11px] text-tinta/45">
            {reales.length} cotizaci{reales.length === 1 ? "ón" : "ones"}
            {notaDemo}
          </dd>
        </div>
        <div className="border-b border-borde bg-gris/[0.08] px-5 py-4 max-lg:px-4 max-lg:py-3 sm:border-b-0 sm:border-r">
          <dt className="text-xs font-medium text-tinta/55">Tasa de adjudicación</dt>
          <dd className="mt-1 font-condensed text-2xl font-bold leading-none tracking-tight tabular-nums text-naranjo sm:text-3xl">
            {cotizaciones.length ? pct(adjudicadas / cotizaciones.length, 0) : "—"}
          </dd>
          <dd className="mt-1.5 text-[11px] text-tinta/45">
            {adjudicadas} de {cotizaciones.length} adjudicadas o emitidas
          </dd>
        </div>
        <div className="bg-teal/[0.06] px-5 py-4 max-lg:px-4 max-lg:py-3">
          <dt className="text-xs font-medium text-tinta/55">Margen efectivo promedio</dt>
          <dd className="mt-1 font-condensed text-2xl font-bold leading-none tracking-tight tabular-nums text-teal sm:text-3xl">
            {pct(margenProm)}
          </dd>
          <dd className="mt-1.5 text-[11px] text-tinta/45">sobre costo mensual total</dd>
        </div>
      </dl>

      {/* El detalle cuelga de la cinta de KPI porque es el detalle de eso mismo:
          los tres números de arriba dicen cuánto hay, el modal dice dónde está
          trabado, quién concentra el monto y qué tiene el margen más flaco. */}
      <div className="max-lg:hidden"><DetalleCotizaciones cotizaciones={cotizaciones} /></div>

      {puedeCrear && (
        <details open={nueva || undefined} className={`group mt-6 max-lg:mt-4 ${nueva ? "" : "max-lg:hidden"}`}>
          {/* El cuadrado naranjo gira 45 grados al abrirse, así que la cruz pasa a
              ser una equis y el mismo elemento sirve de abrir y de cerrar. */}
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-2xl border border-borde bg-crema/60 px-4 py-3.5 transition-colors hover:border-naranjo/50 hover:bg-naranjo/[0.06] group-open:rounded-b-none group-open:border-b-transparent group-open:bg-superficie">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-naranjo text-base font-bold leading-none text-white transition-transform duration-200 group-open:rotate-45">
              +
            </span>
            <span className="font-condensed text-base font-bold uppercase tracking-wide text-tinta">
              Nueva cotización
            </span>
          </summary>
          <div className="rounded-b-2xl border border-t-0 border-borde bg-superficie px-4 pb-5">
            <div className="border-t border-borde pt-4">
              <FormularioCotizacion accion={crearCotizacionAction} textoBoton="Crear cotización" />
            </div>
          </div>
        </details>
      )}

      {/* Debajo de "Nueva cotización" porque es lo mismo con otro punto de
          partida: en vez de una obra en blanco, una propuesta ya escrita. */}
      {puedeCrear && <div className="max-lg:hidden"><ImportarPropuesta /></div>}

      <TablaCotizaciones
        cotizaciones={cotizaciones}
        puedeEliminar={puedeEliminar}
        autores={autores}
        opcionesMovil={
          <MenuOpciones className="shrink-0">
            {puedeCrear && <ImportarPropuesta />}
            <DetalleCotizaciones cotizaciones={cotizaciones} />
            <Link href="/cotizador/catalogos" className={ITEM_MENU}>Catálogos</Link>
            <Link href="/cotizador/empresas" className={ITEM_MENU}>Empresas</Link>
            {puedeAdministrarParametros && <Link href="/cotizador/parametros" className={ITEM_MENU}>Parámetros legales</Link>}
          </MenuOpciones>
        }
      />
    </div>
  );
}
