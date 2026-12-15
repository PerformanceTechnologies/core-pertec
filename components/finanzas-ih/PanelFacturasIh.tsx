"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  IconArrowLeft,
  IconRefresh,
  IconSearch,
  IconChevronUp,
  IconChevronDown,
  IconInfoCircle,
  IconX,
  IconFileTypeXml,
  IconFileTypePdf,
} from "@tabler/icons-react";
import type { FinanzasIhDocumentoFila } from "@/lib/finanzas-ih/finanzas-ih";
import { nombreArchivoIh } from "@/lib/finanzas-ih/nombre-archivo";
import ModalFacturaIhVenta from "./ModalFacturaIhVenta";
import ModalFacturaIhCompra from "./ModalFacturaIhCompra";
import { CAMPO, TABLA_ESCRITORIO } from "@/lib/estilos";
import MenuOpciones from "@/components/MenuOpciones";
import { CifraMovil, DatosMovil, ListaMovil, PlegableMovil } from "@/components/movil/piezas";
import { BuscadorMovil, ChipsBotonMovil, TarjetaBotonMovil } from "@/components/finanzas/movil";

const ETIQUETAS_TIPO_DOCUMENTO: Record<string, string> = {
  factura_afecta: "Factura",
  factura_exenta: "Factura exenta",
  nota_credito: "Nota de crédito",
  nota_debito: "Nota de débito",
  guia_despacho: "Guía de despacho",
  boleta: "Boleta",
  boleta_honorarios: "Boleta de honorarios",
};

// Mismo estado que usa el Registro de Compras y Ventas del SII para un
// documento (solo aplica a los que vienen del RCV -- fuente "rcv"; los que
// vienen de la carga historica o del Portal MIPYME no tienen este dato).
const ETIQUETAS_ESTADO: Record<string, string> = {
  registro: "Registro",
  pendiente: "Pendiente",
  no_incluir: "No incluir",
  reclamado: "Reclamado",
};

const CLASES_ESTADO: Record<string, string> = {
  registro: "bg-teal/10 text-teal",
  pendiente: "bg-naranjo-suave/15 text-naranjo",
  no_incluir: "bg-gris/15 text-gris",
  reclamado: "bg-red-500/10 text-red-600",
};

/** Celular: el estado como una palabra con color (sin pastilla). */
const TEXTO_ESTADO: Record<string, string> = {
  registro: "text-teal",
  pendiente: "text-naranjo",
  no_incluir: "text-gris",
  reclamado: "text-red-600",
};

const DEFINICIONES_ESTADO: Record<string, string> = {
  registro: "El documento quedó registrado en el Registro de Compras y Ventas del SII sin observaciones.",
  pendiente: "El documento está pendiente de que el receptor lo acepte, reclame o venza el plazo (8 días desde su recepción).",
  no_incluir: "El receptor marcó el documento para no incluirlo en su Registro de Compras.",
  reclamado: "El receptor reclamó (rechazó) el documento ante el SII.",
};

const TITULO_LEYENDA_ESTADO = Object.entries(DEFINICIONES_ESTADO)
  .map(([clave, definicion]) => `${ETIQUETAS_ESTADO[clave]}: ${definicion}`)
  .join("\n\n");

// Mismo agrupamiento que GRUPOS_TIPO_DTE en Facturas Historicas (facturas
// afecta/exenta bajo un solo filtro "Facturas").
const GRUPOS_TIPO: Record<string, { etiqueta: string; tipos: string[] | null }> = {
  todos: { etiqueta: "Todos los documentos", tipos: null },
  facturas: { etiqueta: "Facturas (todas)", tipos: ["factura_afecta", "factura_exenta"] },
  facturas_afectas: { etiqueta: "Facturas afectas", tipos: ["factura_afecta"] },
  facturas_exentas: { etiqueta: "Facturas exentas", tipos: ["factura_exenta"] },
  notas_credito: { etiqueta: "Notas de crédito", tipos: ["nota_credito"] },
  notas_debito: { etiqueta: "Notas de débito", tipos: ["nota_debito"] },
  guias: { etiqueta: "Guías de despacho", tipos: ["guia_despacho"] },
  boletas: { etiqueta: "Boletas", tipos: ["boleta"] },
  boletas_honorarios: { etiqueta: "Boletas de honorarios", tipos: ["boleta_honorarios"] },
};

type ClaveGrupoTipo = keyof typeof GRUPOS_TIPO;

function formatearMonto(valor: number | null): string {
  if (valor === null) return "-";
  return valor.toLocaleString("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
}

function urlDescargaIh(itemId: string, tipo: "xml" | "pdf", documento: FinanzasIhDocumentoFila): string {
  const params = new URLSearchParams({
    id: itemId,
    tipo,
    descarga: "1",
    nombre: nombreArchivoIh(documento, tipo),
  });
  return `/api/finanzas-ih/archivo?${params.toString()}`;
}

function formatearFecha(valor: string | null): string {
  if (!valor) return "-";
  const [anio, mes, dia] = valor.split("-");
  return `${dia}-${mes}-${anio}`;
}

function hoyIso(): string {
  const ahora = new Date();
  return `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, "0")}-${String(ahora.getDate()).padStart(2, "0")}`;
}

function exportarCsv(documentos: FinanzasIhDocumentoFila[]) {
  const encabezados = [
    "Empresa", "Tipo documento", "Dirección", "RUT", "Razón social", "Folio",
    "Fecha emisión", "Monto Neto", "Monto Exento", "Monto IVA", "Monto Total", "Estado SII",
  ];
  const filas = documentos.map((d) => [
    d.empresa,
    ETIQUETAS_TIPO_DOCUMENTO[d.tipo_documento] ?? d.tipo_documento,
    d.direccion ?? "",
    d.rut_contraparte,
    d.razon_social_contraparte ?? "",
    d.folio,
    d.fecha_emision ?? "",
    d.monto_neto ?? 0,
    d.monto_exento ?? 0,
    d.monto_iva ?? 0,
    d.monto_total ?? 0,
    d.estado_sii ? (ETIQUETAS_ESTADO[d.estado_sii] ?? d.estado_sii) : "",
  ]);
  const csv = [encabezados, ...filas]
    .map((fila) => fila.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";"))
    .join("\n");
  const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `facturas-ih-${hoyIso()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function PanelFacturasIh({
  documentos,
  ultimaEjecucionExitosa,
}: {
  documentos: FinanzasIhDocumentoFila[];
  ultimaEjecucionExitosa: { ejecutado_en: string } | null;
}) {
  const [filtroEmpresa, setFiltroEmpresa] = useState<"todas" | "IH" | "IL">("IH");
  const [direccion, setDireccion] = useState<"venta" | "compra">("compra");
  const [grupoTipo, setGrupoTipo] = useState<ClaveGrupoTipo>("todos");
  const [busqueda, setBusqueda] = useState("");
  const [ordenFecha, setOrdenFecha] = useState<"desc" | "asc">("desc");
  const [actualizando, setActualizando] = useState(false);
  const [errorActualizar, setErrorActualizar] = useState<string | null>(null);
  const [estadoSync, setEstadoSync] = useState<"idle" | "esperando" | "listo" | "fallo" | "sin_confirmar">("idle");
  const [seleccionado, setSeleccionado] = useState<FinanzasIhDocumentoFila | null>(null);
  const [resumenAbierto, setResumenAbierto] = useState<"tipo" | "estado" | "afecta_exenta" | "empresa" | null>(null);
  const router = useRouter();
  const intervaloPollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const documentosFiltrados = useMemo(() => {
    const termino = busqueda.trim().toLowerCase();
    const tiposPermitidos = GRUPOS_TIPO[grupoTipo].tipos;

    return documentos
      .filter((d) => {
        if (filtroEmpresa !== "todas" && d.empresa !== filtroEmpresa) return false;
        if (d.direccion !== direccion) return false;
        if (tiposPermitidos && !tiposPermitidos.includes(d.tipo_documento)) return false;
        if (termino) {
          const enRut = d.rut_contraparte.toLowerCase().includes(termino);
          const enNombre = (d.razon_social_contraparte ?? "").toLowerCase().includes(termino);
          const enFolio = String(d.folio).includes(termino);
          if (!enRut && !enNombre && !enFolio) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const fa = a.fecha_emision ?? "";
        const fb = b.fecha_emision ?? "";
        if (fa === fb) return 0;
        if (fa === "") return 1;
        if (fb === "") return -1;
        return ordenFecha === "desc" ? (fa < fb ? 1 : -1) : fa < fb ? -1 : 1;
      });
  }, [documentos, filtroEmpresa, direccion, grupoTipo, busqueda, ordenFecha]);

  // Resumenes de las tarjetas: siguen la pestana Venta/Compra siempre; los
  // de tipo y afecta/exenta ademas siguen la empresa elegida arriba (Todas/
  // IH/IL) -- el de "por empresa" a proposito NO la sigue, esa tarjeta
  // existe justamente para comparar IH contra IL.
  const universoDireccion = useMemo(() => documentos.filter((d) => d.direccion === direccion), [documentos, direccion]);
  const universoEmpresaDireccion = useMemo(
    () => universoDireccion.filter((d) => filtroEmpresa === "todas" || d.empresa === filtroEmpresa),
    [universoDireccion, filtroEmpresa]
  );

  const conteoPorTipo = useMemo(() => {
    const conteo: Record<string, number> = {};
    for (const d of universoEmpresaDireccion) conteo[d.tipo_documento] = (conteo[d.tipo_documento] ?? 0) + 1;
    return conteo;
  }, [universoEmpresaDireccion]);

  const conteoAfectaExenta = useMemo(
    () => ({
      afecta: universoEmpresaDireccion.filter((d) => d.tipo_documento === "factura_afecta").length,
      exenta: universoEmpresaDireccion.filter((d) => d.tipo_documento === "factura_exenta").length,
    }),
    [universoEmpresaDireccion]
  );

  const conteoPorEmpresa = useMemo(
    () => ({
      IH: universoDireccion.filter((d) => d.empresa === "IH").length,
      IL: universoDireccion.filter((d) => d.empresa === "IL").length,
    }),
    [universoDireccion]
  );

  // Solo los documentos que vienen del RCV traen estado_sii (ver
  // DEFINICIONES_ESTADO arriba) -- los de portal_mipyme/carga_historica no
  // se cuentan aca (no tendria sentido un "sin estado" mezclado).
  const conteoPorEstado = useMemo(() => {
    const conteo: Record<string, number> = {};
    for (const d of universoEmpresaDireccion) {
      if (d.estado_sii) conteo[d.estado_sii] = (conteo[d.estado_sii] ?? 0) + 1;
    }
    return conteo;
  }, [universoEmpresaDireccion]);
  const totalConEstado = Object.values(conteoPorEstado).reduce((acc, n) => acc + n, 0);

  // La sincronizacion real corre en GitHub Actions, no en Vercel (superaba
  // los 60s del plan Hobby, ver .github/workflows/finanzas-ih-cron.yml) --
  // este boton solo la encola (workflow_dispatch) y no espera a que
  // termine. Para saber cuando terminó DE VERDAD (y si salió bien), se hace
  // polling de /api/finanzas-ih/estado hasta ver las 2 filas que deja una
  // corrida completa (RCV+Portal MIPYME, y Boletas de Honorarios -- ver
  // scripts/sincronizar-finanzas-ih.mts) o una fallida.
  async function actualizarAhora() {
    setActualizando(true);
    setErrorActualizar(null);
    setEstadoSync("idle");
    if (intervaloPollingRef.current) clearInterval(intervaloPollingRef.current);

    // Un poco antes del click, por si el reloj del navegador esta adelantado
    // respecto al del servidor -- mejor no perderse una fila por unos segundos.
    const desdeIso = new Date(Date.now() - 5_000).toISOString();

    try {
      const resp = await fetch("/api/finanzas-ih/actualizar", { method: "POST" });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error ?? "No se pudo encolar la actualización.");
      setEstadoSync("esperando");

      let intentos = 0;
      const maximoIntentos = 36; // 36 x 5s = 3 minutos de margen
      intervaloPollingRef.current = setInterval(async () => {
        intentos += 1;
        try {
          const respEstado = await fetch(`/api/finanzas-ih/estado?desde=${encodeURIComponent(desdeIso)}`);
          const datosEstado = await respEstado.json();
          const ejecuciones: { exito: boolean; mensaje_error: string | null }[] = datosEstado.ejecuciones ?? [];
          const fallo = ejecuciones.find((e) => !e.exito);

          if (fallo) {
            clearInterval(intervaloPollingRef.current!);
            setEstadoSync("fallo");
            setErrorActualizar(fallo.mensaje_error ?? "La sincronización terminó con error.");
            router.refresh();
          } else if (ejecuciones.length >= 2) {
            clearInterval(intervaloPollingRef.current!);
            setEstadoSync("listo");
            router.refresh();
          } else if (intentos >= maximoIntentos) {
            clearInterval(intervaloPollingRef.current!);
            setEstadoSync("sin_confirmar");
            router.refresh();
          }
        } catch {
          // Un fallo de red puntual no corta el polling, sigue intentando.
        }
      }, 5_000);
    } catch (err) {
      setErrorActualizar(err instanceof Error ? err.message : "Error desconocido");
    } finally {
      setActualizando(false);
    }
  }

  const totalFiltrado = documentosFiltrados.reduce((acc, d) => acc + (d.monto_total ?? 0), 0);
  const ocupado = actualizando || estadoSync === "esperando";

  return (
    <div>
      {/* Celular: cuánto hay (una cifra), Compras/Ventas, un buscador y la lista. Empresa, tipo, orden y CSV en
          «Opciones»; los resúmenes y el «Actualizar con el SII», plegados al final. */}
      <div className="space-y-4 lg:hidden">
        <CifraMovil
          etiqueta={`${direccion === "venta" ? "Ventas" : "Compras"} · ${filtroEmpresa === "todas" ? "IH e IL" : filtroEmpresa}`}
          valor={formatearMonto(totalFiltrado)}
          detalle={`${documentosFiltrados.length} documento${documentosFiltrados.length === 1 ? "" : "s"}${ultimaEjecucionExitosa ? ` · leído ${new Date(ultimaEjecucionExitosa.ejecutado_en).toLocaleString("es-CL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : ""}`}
          secundarias={[
            { etiqueta: "Pendientes", valor: conteoPorEstado.pendiente ?? 0, tono: (conteoPorEstado.pendiente ?? 0) > 0 ? "text-naranjo" : "" },
            { etiqueta: "Reclamados", valor: conteoPorEstado.reclamado ?? 0, tono: (conteoPorEstado.reclamado ?? 0) > 0 ? "text-red-600" : "" },
          ]}
        />
        <ChipsBotonMovil
          valor={direccion}
          alElegir={setDireccion}
          opciones={[
            { valor: "compra", texto: "Compras" },
            { valor: "venta", texto: "Ventas" },
          ]}
        />
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <BuscadorMovil valor={busqueda} alCambiar={setBusqueda} placeholder="Folio, RUT o razón social" />
          </div>
          <MenuOpciones className="shrink-0">
            <div className="space-y-3 px-1 py-2">
              <label className="block text-sm font-semibold text-tinta">
                Empresa
                <select value={filtroEmpresa} onChange={(e) => setFiltroEmpresa(e.target.value as typeof filtroEmpresa)} className={`${CAMPO} mt-1`}>
                  <option value="IH">IH</option>
                  <option value="IL">IL</option>
                  <option value="todas">Todas</option>
                </select>
              </label>
              <label className="block text-sm font-semibold text-tinta">
                Documento
                <select value={grupoTipo} onChange={(e) => setGrupoTipo(e.target.value as ClaveGrupoTipo)} className={`${CAMPO} mt-1`}>
                  {Object.entries(GRUPOS_TIPO).map(([clave, { etiqueta }]) => <option key={clave} value={clave}>{etiqueta}</option>)}
                </select>
              </label>
              <label className="block text-sm font-semibold text-tinta">
                Orden
                <select value={ordenFecha} onChange={(e) => setOrdenFecha(e.target.value as "desc" | "asc")} className={`${CAMPO} mt-1`}>
                  <option value="desc">Más nuevos primero</option>
                  <option value="asc">Más antiguos primero</option>
                </select>
              </label>
            </div>
            <button type="button" onClick={() => exportarCsv(documentosFiltrados)} className="flex w-full items-center rounded-lg px-3 font-semibold text-tinta active:bg-tinta/[0.05]">
              Exportar CSV
            </button>
          </MenuOpciones>
        </div>
        <ListaMovil vacio={`No hay ${direccion === "venta" ? "ventas" : "compras"} con ese filtro.`}>
          {documentosFiltrados.map((d) => (
            <TarjetaBotonMovil
              key={d.id}
              alTocar={() => setSeleccionado(d)}
              titulo={d.razon_social_contraparte ?? d.rut_contraparte}
              derecha={formatearMonto(d.monto_total)}
              estado={d.estado_sii ? <span className={TEXTO_ESTADO[d.estado_sii]}>{ETIQUETAS_ESTADO[d.estado_sii] ?? d.estado_sii}</span> : undefined}
              meta={`${filtroEmpresa === "todas" ? `${d.empresa} · ` : ""}${ETIQUETAS_TIPO_DOCUMENTO[d.tipo_documento] ?? d.tipo_documento} N° ${d.folio} · ${formatearFecha(d.fecha_emision)}`}
            />
          ))}
        </ListaMovil>
        <PlegableMovil titulo="Resumen" resumen={`${universoEmpresaDireccion.length} doc.`}>
          <div className="space-y-3">
            <DatosMovil
              tambienEscritorio
              filas={Object.entries(GRUPOS_TIPO)
                .filter(([clave]) => !["todos", "facturas"].includes(clave))
                .map(([, grupo]) => [grupo.etiqueta, (grupo.tipos ?? []).reduce((acc, t) => acc + (conteoPorTipo[t] ?? 0), 0)] as [string, React.ReactNode])}
            />
            {totalConEstado > 0 && (
              <DatosMovil tambienEscritorio filas={Object.entries(ETIQUETAS_ESTADO).map(([clave, etiqueta]) => [`Estado: ${etiqueta}`, conteoPorEstado[clave] ?? 0] as [string, React.ReactNode])} />
            )}
            <DatosMovil tambienEscritorio filas={[["IH", conteoPorEmpresa.IH], ["IL", conteoPorEmpresa.IL]]} />
          </div>
        </PlegableMovil>
        <PlegableMovil titulo="Actualizar con el SII" resumen="Se lee solo" abierto={estadoSync !== "idle" || Boolean(errorActualizar)}>
          <div className="space-y-2">
            <button type="button" onClick={actualizarAhora} disabled={ocupado} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-borde bg-superficie px-4 text-[15px] font-semibold text-tinta disabled:opacity-50">
              <IconRefresh size={18} stroke={2} className={ocupado ? "animate-spin" : ""} aria-hidden />
              {actualizando ? "Encolando…" : estadoSync === "esperando" ? "Sincronizando…" : "Actualizar ahora"}
            </button>
            {estadoSync === "esperando" && <p className="text-xs text-teal">Tarda 1 a 2 minutos.</p>}
            {estadoSync === "listo" && <p className="text-xs text-teal">Listo: datos actualizados.</p>}
            {estadoSync === "sin_confirmar" && <p className="text-xs text-gris">Sigue corriendo; revisa en unos minutos.</p>}
            {errorActualizar && <p className="text-xs text-red-600">{errorActualizar}</p>}
          </div>
        </PlegableMovil>
      </div>

      <div className="max-lg:hidden">
      <Link
        href="/finanzas"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-tinta/60 hover:text-naranjo"
      >
        <IconArrowLeft size={14} stroke={2} aria-hidden />
        Volver a Finanzas
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="block etiqueta-seccion">Herramientas Finanzas</span>
          <h1 className="mt-2 font-condensed text-2xl font-bold uppercase text-tinta">SII Documentos IH - IL</h1>
          <p className="mt-1 max-w-2xl text-xs text-tinta/50 max-lg:hidden">
            Factura afecta/exenta, notas de crédito/débito y guías de despacho de IH e IL, con su XML o PDF
            respaldado en SharePoint.
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5 max-lg:w-full max-lg:items-stretch">
          <button
            onClick={actualizarAhora}
            disabled={actualizando || estadoSync === "esperando"}
            className="inline-flex items-center gap-1.5 rounded-lg border border-borde bg-white px-3 py-1.5 text-xs font-medium text-tinta/70 hover:border-naranjo/40 hover:text-naranjo disabled:opacity-50 max-lg:min-h-11 max-lg:justify-center"
          >
            <IconRefresh
              size={13}
              stroke={2}
              className={actualizando || estadoSync === "esperando" ? "animate-spin" : ""}
              aria-hidden
            />
            {actualizando ? "Encolando..." : estadoSync === "esperando" ? "Sincronizando..." : "Actualizar con SII ahora"}
          </button>
          <span className="text-[11px] text-tinta/45">
            {ultimaEjecucionExitosa
              ? `Última actualización: ${new Date(ultimaEjecucionExitosa.ejecutado_en).toLocaleString("es-CL")}`
              : "Todavía no se ha ejecutado la actualización automática."}
          </span>
          {estadoSync === "esperando" && (
            <span className="text-[11px] text-teal">Sincronizando con el SII, esto tarda 1-2 minutos...</span>
          )}
          {estadoSync === "listo" && (
            <span className="text-[11px] text-teal">Sincronización terminada — datos actualizados.</span>
          )}
          {estadoSync === "sin_confirmar" && (
            <span className="text-[11px] text-tinta/45">
              Sigue corriendo hace más de lo normal, revisa en unos minutos.
            </span>
          )}
          {errorActualizar && <span className="text-[11px] text-red-600">{errorActualizar}</span>}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3 max-lg:mt-4">
        <div className="inline-flex gap-1 rounded-lg border border-borde bg-crema/50 p-1 max-lg:w-full max-lg:[&>*]:flex-1">
          {(["todas", "IH", "IL"] as const).map((valor) => (
            <button
              key={valor}
              onClick={() => setFiltroEmpresa(valor)}
              className={`rounded-md px-4 py-1.5 text-sm font-semibold transition-colors max-lg:min-h-10 ${
                filtroEmpresa === valor
                  ? "bg-tinta text-white shadow-sm"
                  : "text-tinta/55 hover:bg-white hover:text-tinta"
              }`}
            >
              {valor === "todas" ? "Todas" : valor}
            </button>
          ))}
        </div>

        <div className="flex gap-2 max-lg:w-full max-lg:[&>*]:min-h-11 max-lg:[&>*]:flex-1">
          <button
            onClick={() => setDireccion("venta")}
            className={`rounded-lg px-4 py-2 text-sm font-semibold uppercase ${
              direccion === "venta" ? "bg-naranjo text-white" : "border border-borde bg-white text-tinta/60"
            }`}
          >
            Venta
          </button>
          <button
            onClick={() => setDireccion("compra")}
            className={`rounded-lg px-4 py-2 text-sm font-semibold uppercase ${
              direccion === "compra" ? "bg-naranjo text-white" : "border border-borde bg-white text-tinta/60"
            }`}
          >
            Compra
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <button
          onClick={() => setResumenAbierto("tipo")}
          className="rounded-lg border border-naranjo/25 bg-naranjo/5 px-3 py-3 text-left text-xs font-semibold text-naranjo shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-naranjo/10 hover:shadow-md hover:shadow-naranjo/20"
        >
          Documentos por tipo
        </button>
        <button
          onClick={() => setResumenAbierto("estado")}
          className="rounded-lg border border-teal/25 bg-teal/5 px-3 py-3 text-left text-xs font-semibold text-teal shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-teal/10 hover:shadow-md hover:shadow-teal/20"
        >
          Estado SII
        </button>
        <button
          onClick={() => setResumenAbierto("afecta_exenta")}
          className="rounded-lg border border-naranjo-suave/30 bg-naranjo-suave/10 px-3 py-3 text-left text-xs font-semibold text-naranjo-suave shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-naranjo-suave/15 hover:shadow-md hover:shadow-naranjo-suave/20"
        >
          Facturas afectas vs. exentas
        </button>
        <button
          onClick={() => setResumenAbierto("empresa")}
          className="rounded-lg border border-teal-suave/30 bg-teal-suave/10 px-3 py-3 text-left text-xs font-semibold text-teal-suave shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-teal-suave/15 hover:shadow-md hover:shadow-teal-suave/20"
        >
          Documentos por empresa
        </button>
      </div>

      {resumenAbierto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-tinta/40 p-4">
          <div className="w-full max-w-sm rounded-xl border border-borde bg-white p-4 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div className="inline-flex items-center gap-1 text-[11px] uppercase text-tinta/50">
                {resumenAbierto === "tipo" && (
                  <>
                    Documentos por tipo · {direccion === "venta" ? "Venta" : "Compra"}
                    {filtroEmpresa !== "todas" ? ` · ${filtroEmpresa}` : ""}
                  </>
                )}
                {resumenAbierto === "estado" && (
                  <>
                    Estado SII · {direccion === "venta" ? "Venta" : "Compra"}
                    {filtroEmpresa !== "todas" ? ` · ${filtroEmpresa}` : ""}
                    <IconInfoCircle size={12} stroke={2} className="text-tinta/40" title={TITULO_LEYENDA_ESTADO} />
                  </>
                )}
                {resumenAbierto === "afecta_exenta" && (
                  <>
                    Facturas afectas vs. exentas · {direccion === "venta" ? "Venta" : "Compra"}
                    {filtroEmpresa !== "todas" ? ` · ${filtroEmpresa}` : ""}
                  </>
                )}
                {resumenAbierto === "empresa" && <>Documentos por empresa · {direccion === "venta" ? "Venta" : "Compra"}</>}
              </div>
              <button
                type="button"
                onClick={() => setResumenAbierto(null)}
                aria-label="Cerrar"
                className="-m-3 grid h-11 w-11 shrink-0 place-items-center rounded-full text-tinta/40 hover:text-tinta"
              >
                <IconX size={16} stroke={2} />
              </button>
            </div>

            {resumenAbierto === "tipo" && (
              <dl className="mt-2 divide-y divide-borde text-xs">
                {Object.entries(GRUPOS_TIPO)
                  .filter(([clave]) => clave !== "todos")
                  .map(([clave, grupo]) => {
                    const total = (grupo.tipos ?? []).reduce((acc, t) => acc + (conteoPorTipo[t] ?? 0), 0);
                    return (
                      <div key={clave} className="flex items-center justify-between py-1">
                        <dt className="text-tinta/60">{grupo.etiqueta}</dt>
                        <dd className="font-semibold text-tinta">{total}</dd>
                      </div>
                    );
                  })}
              </dl>
            )}

            {resumenAbierto === "estado" &&
              (totalConEstado === 0 ? (
                <p className="mt-2 text-xs text-tinta/45">
                  Ninguno de estos documentos viene del Registro de Compras y Ventas.
                </p>
              ) : (
                <dl className="mt-2 divide-y divide-borde text-xs">
                  {Object.entries(ETIQUETAS_ESTADO).map(([clave, etiqueta]) => (
                    <div key={clave} className="flex items-center justify-between py-1">
                      <dt className="text-tinta/60">{etiqueta}</dt>
                      <dd className="font-semibold text-tinta">{conteoPorEstado[clave] ?? 0}</dd>
                    </div>
                  ))}
                </dl>
              ))}

            {resumenAbierto === "afecta_exenta" && (
              <dl className="mt-2 divide-y divide-borde text-xs">
                <div className="flex items-center justify-between py-1">
                  <dt className="text-tinta/60">Afectas</dt>
                  <dd className="font-semibold text-tinta">{conteoAfectaExenta.afecta}</dd>
                </div>
                <div className="flex items-center justify-between py-1">
                  <dt className="text-tinta/60">Exentas</dt>
                  <dd className="font-semibold text-tinta">{conteoAfectaExenta.exenta}</dd>
                </div>
              </dl>
            )}

            {resumenAbierto === "empresa" && (
              <dl className="mt-2 divide-y divide-borde text-xs">
                <div className="flex items-center justify-between py-1">
                  <dt className="text-tinta/60">IH</dt>
                  <dd className="font-semibold text-tinta">{conteoPorEmpresa.IH}</dd>
                </div>
                <div className="flex items-center justify-between py-1">
                  <dt className="text-tinta/60">IL</dt>
                  <dd className="font-semibold text-tinta">{conteoPorEmpresa.IL}</dd>
                </div>
              </dl>
            )}
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1 max-w-md max-lg:min-w-0 max-lg:max-w-none max-lg:basis-full">
          <IconSearch size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-tinta/40" />
          <input
            type="text"
            placeholder="Buscar por folio, RUT o razón social..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="w-full rounded-lg border border-borde bg-white py-2 pl-9 pr-3 text-sm text-tinta placeholder:text-tinta/40 focus:border-naranjo focus:outline-none"
          />
        </div>
        <select
          value={grupoTipo}
          onChange={(e) => setGrupoTipo(e.target.value as ClaveGrupoTipo)}
          className="rounded-lg border border-borde bg-white px-3 py-2 text-sm text-tinta focus:border-naranjo focus:outline-none max-lg:min-h-11"
        >
          {Object.entries(GRUPOS_TIPO).map(([clave, { etiqueta }]) => (
            <option key={clave} value={clave}>
              {etiqueta}
            </option>
          ))}
        </select>
        <button
          onClick={() => exportarCsv(documentosFiltrados)}
          className="ml-auto text-xs font-medium text-tinta/60 hover:text-naranjo"
        >
          Exportar CSV
        </button>
      </div>
      </div>

      <div className={`mt-4 overflow-x-auto rounded-xl border border-borde bg-white ${TABLA_ESCRITORIO}`}>
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="border-b border-borde bg-crema/60 text-xs uppercase text-tinta/50">
            <tr>
              {filtroEmpresa === "todas" && <th className="px-4 py-3">Empresa</th>}
              <th className="px-4 py-3">Documento</th>
              <th className="px-4 py-3">Folio</th>
              <th className="px-4 py-3">{direccion === "venta" ? "RUT receptor" : "RUT proveedor"}</th>
              <th className="px-4 py-3">Razón social</th>
              <th className="px-4 py-3">
                <button
                  onClick={() => setOrdenFecha((o) => (o === "desc" ? "asc" : "desc"))}
                  className="inline-flex items-center gap-1 uppercase text-tinta/50 hover:text-naranjo"
                >
                  Fecha
                  {ordenFecha === "desc" ? <IconChevronDown size={13} stroke={2.5} /> : <IconChevronUp size={13} stroke={2.5} />}
                </button>
              </th>
              <th className="px-4 py-3 text-right">Monto total</th>
              <th className="px-4 py-3">
                <span className="inline-flex items-center gap-1">
                  Estado
                  <IconInfoCircle size={13} stroke={2} className="text-tinta/40" title={TITULO_LEYENDA_ESTADO} />
                </span>
              </th>
              <th className="px-4 py-3 text-right">Archivos</th>
            </tr>
          </thead>
          <tbody>
            {documentosFiltrados.map((d) => (
              <tr
                key={d.id}
                onClick={() => setSeleccionado(d)}
                className="cursor-pointer border-b border-borde last:border-0 hover:bg-crema/40"
              >
                {filtroEmpresa === "todas" && (
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-tinta/5 px-2 py-0.5 text-[11px] font-semibold uppercase text-tinta/70">
                      {d.empresa}
                    </span>
                  </td>
                )}
                <td className="px-4 py-3 text-tinta/60">{ETIQUETAS_TIPO_DOCUMENTO[d.tipo_documento] ?? d.tipo_documento}</td>
                <td className="px-4 py-3 text-tinta/60">{d.folio}</td>
                <td className="px-4 py-3 text-tinta/60">{d.rut_contraparte}</td>
                <td className="px-4 py-3 font-medium text-tinta">{d.razon_social_contraparte ?? "-"}</td>
                <td className="px-4 py-3 text-tinta/60">{formatearFecha(d.fecha_emision)}</td>
                <td className="px-4 py-3 text-right text-tinta">{formatearMonto(d.monto_total)}</td>
                <td className="px-4 py-3">
                  {d.estado_sii ? (
                    <span
                      title={DEFINICIONES_ESTADO[d.estado_sii]}
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${CLASES_ESTADO[d.estado_sii]}`}
                    >
                      {ETIQUETAS_ESTADO[d.estado_sii] ?? d.estado_sii}
                    </span>
                  ) : (
                    <span className="text-[11px] text-tinta/35">-</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                    {d.xml_sharepoint_item_id && (
                      <a
                        href={urlDescargaIh(d.xml_sharepoint_item_id, "xml", d)}
                        title="Descargar XML"
                        className="rounded p-1 text-tinta/40 hover:bg-naranjo/10 hover:text-naranjo"
                      >
                        <IconFileTypeXml size={16} stroke={1.8} />
                      </a>
                    )}
                    {d.pdf_sharepoint_item_id && (
                      <a
                        href={urlDescargaIh(d.pdf_sharepoint_item_id, "pdf", d)}
                        title="Descargar factura (PDF)"
                        className="rounded p-1 text-tinta/40 hover:bg-teal/10 hover:text-teal"
                      >
                        <IconFileTypePdf size={16} stroke={1.8} />
                      </a>
                    )}
                    {!d.xml_sharepoint_item_id && !d.pdf_sharepoint_item_id && (
                      <span className="text-[11px] text-tinta/30">-</span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {documentosFiltrados.length === 0 && (
              <tr>
                <td colSpan={filtroEmpresa === "todas" ? 9 : 8} className="px-4 py-6 text-center text-tinta/50">
                  No hay documentos de {direccion === "venta" ? "venta" : "compra"} que coincidan con el filtro.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {seleccionado && seleccionado.direccion === "venta" && (
        <ModalFacturaIhVenta documento={seleccionado} onCerrar={() => setSeleccionado(null)} />
      )}
      {seleccionado && seleccionado.direccion === "compra" && (
        <ModalFacturaIhCompra documento={seleccionado} onCerrar={() => setSeleccionado(null)} />
      )}
    </div>
  );
}
