import Link from "next/link";
import { IconCheck, IconDownload, IconEye, IconFileSpreadsheet, IconFileTypeXml, IconFolder, IconRotate } from "@tabler/icons-react";
import { documentosCedidos, estadosSii, ligarConLibros, listarArchivo, resumirArchivo, todasDelArchivo, type ClaseDte, type FilaArchivo, type TiposArchivo } from "@/lib/fin/dte/archivo";
import { Paginador, ThOrden, conParametros, leerEstado, ordenarYPaginar } from "@/components/fin/TablaOrdenable";
import { cargarVista } from "@/lib/fin/datos";
import { DTE_CORTO } from "@/lib/fin/modelo";
import { clp, fechaCl } from "@/lib/fin/reglas";
import { marcarPorConciliarAction } from "@/app/(protegido)/gestion-financiera/acciones-tesoreria";
import { Monto, TD, TH, Vacio } from "@/components/fin/piezas";
import { BotonAccion } from "@/components/fin/ui";
import { CAMPO, ITEM_MENU } from "@/components/fin/estilos";
import { TARJETA } from "@/lib/estilos";
import MenuOpciones from "@/components/MenuOpciones";
import { ListaMovil, PlegableMovil, TarjetaMovil } from "@/components/movil/piezas";
import { Palabra, SII_PALABRA, type TonoPalabra } from "./movil";
import SubirDocumento from "./SubirDocumento";
import ActualizarEstadoSii from "./ActualizarEstadoSii";
import BotonEnviarDte from "./EnviarDocumento";
import BotonCederFila from "./BotonCederFila";
import { TONO_SII } from "./tonos";
import { ETIQUETA_ESTADO_SII, type EstadoSii } from "@/lib/fin/dte/modelo";

const COLUMNAS = ["fecha", "folio", "documento", "nombre", "total", "libros", "archivos"] as const;
/** Los tipos de documento por los que se puede filtrar la lista (las guías tienen su propia pestaña). */
export const TIPOS_FILTRO_DTE = [
  { codigo: 33, texto: "Factura" },
  { codigo: 34, texto: "Factura exenta" },
  { codigo: 52, texto: "Guía de despacho" },
  { codigo: 61, texto: "Nota de crédito" },
  { codigo: 56, texto: "Nota de débito" },
] as const;
const CAMPO_MINI = `${CAMPO} min-h-9! py-1! text-[13px]`;
const BOTON_MINI_TXT = "inline-flex h-9 items-center gap-1.5 rounded-lg bg-tinta/[0.06] px-3 text-[13px] font-semibold hover:bg-tinta/[0.1]";
const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const SII_CORTO: Record<string, string> = { aceptado: "Aceptado", aceptado_reparos: "Con reparos", rechazado: "Rechazado", pendiente: "Enviado", desconocido: "Sin estado" };
const BOTON_ACCION = "inline-flex rounded-md border border-dashed border-tinta/25 p-1 text-tinta/70 hover:border-naranjo/60 hover:bg-naranjo/[0.06] hover:text-naranjo";
const BOTON_MINI = "inline-flex rounded-md bg-tinta/[0.06] p-1 text-tinta/75 hover:bg-tinta/[0.1]";
const ICONO_FILA = "inline-flex rounded-md p-1.5";
/** Celdas de la tabla de Emitidos: más angostas que las del resto, para que la fila quepa entera. */
const TDC = `${TD} px-2!`;

/**
 * Archivo de documentos tributarios: todo lo emitido y recibido (histórico y nuevo) con su PDF y XML en SharePoint.
 * Lista o resumen por periodo y contraparte, Excel con el mismo filtro, subida manual y, para lo que está en los
 * libros, su estado de pago (pagado por conciliar / pendiente).
 */
export default async function ArchivoDocumentos({
  empresaId, ruta, clase, anio, mes, q, vista, tipos = "todos", tipoDte = null, pestana = "archivo", modo, conClase = true, orden = {}, porCeder,
}: {
  /** Orden y página de la URL (?orden=&dir=&pag=). */
  orden?: { orden?: string; dir?: string; pag?: string };
  empresaId: string; ruta: string; clase: ClaseDte; anio: number | null; mes: number | null; q: string; vista: "lista" | "resumen";
  /** Qué tipos muestra (la pestaña Guías solo las guías; Emitidos, todo menos guías). */
  tipos?: TiposArchivo;
  /** Un tipo de documento en particular (?tipo=61); null = todos los de `tipos`. */
  tipoDte?: number | null;
  /** La pestaña de Facturación donde vive (para que los filtros y enlaces no la cambien). */
  pestana?: string;
  modo?: string;
  /** Muestra el cambio Emitidos / Recibidos (solo en «Archivo y consultas»). */
  conClase?: boolean;
  /** Las facturas que se pueden ceder (id del documento → la emitió SimpleFactura). Sin esto no se muestra la columna. */
  porCeder?: Map<string, boolean>;
}) {
  const base = `${ruta}?ver=${pestana}${modo ? `&modo=${modo}` : ""}`;
  const filtro = `clase=${clase}&tipos=${tipos}${tipoDte ? `&tipo=${tipoDte}` : ""}${anio ? `&anio=${anio}` : ""}${mes ? `&mes=${mes}` : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  const estado = leerEstado(orden, COLUMNAS, { orden: "fecha", dir: "desc" });
  const aqui = `${base}&vista=${vista}&${filtro}${estado.orden !== "fecha" || estado.dir !== "desc" ? `&orden=${estado.orden}&dir=${estado.dir}` : ""}${estado.pag > 1 ? `&pag=${estado.pag}` : ""}`;
  // Los años del selector salen de todo el archivo (no del filtro); la lista, de todo lo filtrado (para ordenar y sumar).
  const [{ anios }, todas] = await Promise.all([listarArchivo(empresaId, { clase, tipos, anio: null, mes: null, q: "", limite: 1 }), todasDelArchivo(empresaId, { clase, tipos, tipoDte, anio, mes, q })]);
  const resumen = vista === "resumen" ? resumirArchivo(todas, Boolean(anio), tipos === "guias") : null;
  const v = vista === "lista" && todas.some((f) => f.documentoId) ? await cargarVista() : null;
  const docDe = new Map((v?.documentos ?? []).map((d) => [d.id, d]));
  const soloGuias = tipos === "guias";
  const suma = todas.reduce((s, f) => s + (f.tipoDte === 61 ? -(f.total ?? 0) : f.tipoDte === 52 && !soloGuias ? 0 : f.total ?? 0), 0);
  // Estado en los libros, para ordenar: solo archivo < pendiente < por conciliar < pagado y conciliado.
  const rangoLibros = (f: FilaArchivo) => {
    const d = f.documentoId ? docDe.get(f.documentoId) : undefined;
    if (!f.documentoId) return 0;
    if (!d || [61, 52].includes(d.tipoDte)) return 1;
    return d.porConciliar ? 3 : d.saldo > 0 ? 2 : 4;
  };
  const clave = (f: FilaArchivo): number | string | null => {
    switch (estado.orden) {
      case "documento": return `${String(f.tipoDte ?? 0).padStart(3, "0")}-${(f.folio ?? "").padStart(12, "0")}`;
      case "folio": return Number(f.folio) || null;
      case "nombre": return (f.nombre ?? f.rut ?? "").trim().toLowerCase() || null;
      case "total": return f.total === null ? null : f.tipoDte === 61 ? -f.total : f.total;
      case "libros": return rangoLibros(f);
      case "archivos": return (f.pdf ? 2 : 0) + (f.xml ? 1 : 0);
      default: return f.fecha;
    }
  };
  const { pagina: filas, total, paginas, pag } = ordenarYPaginar(todas, clave, estado);
  await ligarConLibros(empresaId, filas);
  // Estado en el SII de lo emitido con el proveedor: lo que sigue «Enviado» se consulta solo al abrir la pantalla.
  const siiDe = clase === "emitido" ? await estadosSii(filas.map((f) => f.documentoId).filter((x): x is string => Boolean(x))) : new Map();
  // Las facturas cedidas (factoring) llevan una etiqueta «Cedida»; su estado de pago es «cobrado» (ver cesiones-cobro).
  const cedidasDe = clase === "emitido" ? await documentosCedidos(empresaId, filas.map((f) => f.documentoId).filter((x): x is string => Boolean(x))) : new Set<string>();
  const esCedida = (documentoId: string | null) => Boolean(documentoId && (cedidasDe.has(documentoId) || docDe.get(documentoId)?.cedido));
  const porConsultar = [...siiDe.values()].filter((x) => x.estado === "pendiente" || x.estado === "desconocido").length;
  const baseTabla = conParametros(aqui, { pag: null });
  const quien = clase === "emitido" ? "Cliente" : "Proveedor";
  const hiddenComunes = (
    <>
      <input type="hidden" name="ver" value={pestana} />
      {modo && <input type="hidden" name="modo" value={modo} />}
      <input type="hidden" name="vista" value={vista} />
      <input type="hidden" name="clase" value={clase} />
      <input type="hidden" name="tipos" value={tipos} />
      {(estado.orden !== "fecha" || estado.dir !== "desc") && <><input type="hidden" name="orden" value={estado.orden} /><input type="hidden" name="dir" value={estado.dir} /></>}
    </>
  );
  const filtrosActivos = [tipoDte ? TIPOS_FILTRO_DTE.find((t) => t.codigo === tipoDte)?.texto : null, mes ? MESES[mes - 1] : null, anio].filter(Boolean).join(" · ");
  return (
    <div className="space-y-2 max-lg:space-y-3">
      {/* Celular: un buscador a lo ancho y «Opciones»; tipo, año y mes plegados. */}
      <div className="space-y-2.5 lg:hidden">
        {conClase && (
          <div className="flex rounded-full bg-tinta/[0.05] p-1 text-sm font-semibold">
            {(["emitido", "recibido"] as const).map((c) => (
              <Link key={c} href={`${base}&vista=${vista}&clase=${c}${anio ? `&anio=${anio}` : ""}`} className={`flex min-h-10 flex-1 items-center justify-center rounded-full px-3 ${clase === c ? "bg-superficie text-tinta shadow-sm" : "text-tinta/60"}`}>
                {c === "emitido" ? "Emitidos" : "Recibidos"}
              </Link>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2">
          <form className="min-w-0 flex-1">
            {hiddenComunes}
            {tipoDte && <input type="hidden" name="tipo" value={tipoDte} />}
            {anio && <input type="hidden" name="anio" value={anio} />}
            {mes && <input type="hidden" name="mes" value={mes} />}
            <input name="q" type="search" defaultValue={q} placeholder={clase === "emitido" ? "Buscar folio, cliente o RUT" : "Buscar folio, proveedor o RUT"} className={`${CAMPO} min-h-12! text-[15px]`} />
          </form>
          <MenuOpciones className="shrink-0">
            <Link href={`${base}&vista=${vista === "lista" ? "resumen" : "lista"}&${filtro}`} className={ITEM_MENU}><IconFolder size={15} className="text-gris" /> {vista === "lista" ? "Ver resumen por periodo" : "Ver la lista"}</Link>
            <a href={`/api/finanzas/dte/archivo/excel?${filtro}`} className={ITEM_MENU}><IconFileSpreadsheet size={15} className="text-gris" /> Descargar Excel</a>
            {/* pendientes=0: la consulta automática ya la hace el botón de escritorio (montado aunque esté oculto). */}
            {clase === "emitido" && <ActualizarEstadoSii pendientes={0} className={ITEM_MENU} />}
            <SubirDocumento className={ITEM_MENU} />
          </MenuOpciones>
        </div>
        <PlegableMovil titulo="Filtrar" resumen={filtrosActivos || "Todo"}>
          <form className="space-y-2.5">
            {hiddenComunes}
            {q && <input type="hidden" name="q" value={q} />}
            {pestana !== "guias" && (
              <select name="tipo" defaultValue={tipoDte ?? ""} className={CAMPO} aria-label="Tipo de documento">
                <option value="">Todos los tipos</option>
                {TIPOS_FILTRO_DTE.map((t) => <option key={t.codigo} value={t.codigo}>{t.texto}</option>)}
              </select>
            )}
            <div className="grid grid-cols-2 gap-2.5">
              <select name="anio" defaultValue={anio ?? ""} className={CAMPO} aria-label="Año">
                <option value="">Todos los años</option>
                {anios.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
              <select name="mes" defaultValue={mes ?? ""} className={CAMPO} aria-label="Mes">
                <option value="">Todos los meses</option>
                {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </div>
            <button className="flex min-h-12 w-full items-center justify-center rounded-xl bg-tinta text-[15px] font-semibold text-crema">Aplicar</button>
            {filtrosActivos && <Link href={`${base}&vista=${vista}&clase=${clase}&tipos=${tipos}`} className="flex min-h-11 items-center justify-center text-sm font-semibold text-naranjo">Quitar filtros</Link>}
          </form>
        </PlegableMovil>
      </div>

      <div className="flex flex-wrap items-center gap-2 max-lg:hidden">
        {conClase && <div className="flex rounded-full bg-tinta/[0.05] p-1 text-[13px] font-semibold max-lg:w-full max-lg:[&>*]:flex-1 max-lg:[&>*]:text-center">
          {(["emitido", "recibido"] as const).map((c) => (
            <Link key={c} href={`${base}&vista=${vista}&clase=${c}${anio ? `&anio=${anio}` : ""}`} className={`rounded-full px-3 py-1 ${clase === c ? "bg-superficie text-tinta shadow-sm" : "text-tinta/60"}`}>
              {c === "emitido" ? "Emitidos" : "Recibidos (proveedores)"}
            </Link>
          ))}
        </div>}
        {/* En el celular: la búsqueda y «Filtrar» arriba, los selectores abajo, a lo ancho. */}
        <form className="flex flex-wrap items-center gap-2 max-lg:grid max-lg:w-full max-lg:grid-cols-4">
          <input type="hidden" name="ver" value={pestana} />
          {modo && <input type="hidden" name="modo" value={modo} />}
          <input type="hidden" name="vista" value={vista} />
          <input type="hidden" name="clase" value={clase} />
          <input type="hidden" name="tipos" value={tipos} />
          {(estado.orden !== "fecha" || estado.dir !== "desc") && <><input type="hidden" name="orden" value={estado.orden} /><input type="hidden" name="dir" value={estado.dir} /></>}
          {pestana !== "guias" && (
            <div className="w-40 max-lg:col-span-2 max-lg:w-auto">
              <select name="tipo" defaultValue={tipoDte ?? ""} className={CAMPO_MINI} aria-label="Tipo de documento">
                <option value="">Todos los tipos</option>
                {TIPOS_FILTRO_DTE.map((t) => <option key={t.codigo} value={t.codigo}>{t.texto}</option>)}
              </select>
            </div>
          )}
          <div className="w-28 max-lg:w-auto">
            <select name="anio" defaultValue={anio ?? ""} className={CAMPO_MINI}>
              <option value="">Todos los años</option>
              {anios.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
          <div className="w-20 max-lg:w-auto">
            <select name="mes" defaultValue={mes ?? ""} className={CAMPO_MINI}>
              <option value="">Mes</option>
              {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
          </div>
          <div className="w-44 max-lg:order-first max-lg:col-span-3 max-lg:w-auto"><input name="q" defaultValue={q} placeholder={clase === "emitido" ? "Folio, cliente o RUT…" : "Folio, proveedor o RUT…"} className={CAMPO_MINI} /></div>
          <button className={`${BOTON_MINI_TXT} max-lg:order-first max-lg:justify-center`}>Filtrar</button>
        </form>
        <span className="flex-1 max-lg:hidden" />
        <div className="flex flex-wrap items-center gap-2 max-lg:w-full">
        <div className="flex rounded-full bg-tinta/[0.05] p-1 text-[13px] font-semibold max-lg:flex-1 max-lg:[&>*]:flex-1 max-lg:[&>*]:text-center">
          {(["lista", "resumen"] as const).map((x) => (
            <Link key={x} href={`${base}&vista=${x}&${filtro}`} className={`rounded-full px-3 py-1 max-lg:py-1.5 ${vista === x ? "bg-superficie text-tinta shadow-sm" : "text-tinta/60"}`}>
              {x === "lista" ? "Lista" : "Resumen"}
            </Link>
          ))}
        </div>
        {/* Escritorio: todo a la vista. Celular: Excel, Estado SII y Subir en «Opciones». */}
        <div className="contents max-lg:hidden">
        <a href={`/api/finanzas/dte/archivo/excel?${filtro}`} className={BOTON_MINI_TXT}>
          <IconFileSpreadsheet size={15} /> Excel
        </a>
        {clase === "emitido" && <ActualizarEstadoSii pendientes={porConsultar} />}
        <SubirDocumento />
        </div>
        </div>
      </div>

      {resumen ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className={`${TARJETA} overflow-x-auto p-0`}>
            <h3 className="px-4 pt-4 text-sm font-bold text-tinta max-lg:pb-2">Por {anio ? "mes" : "año"}</h3>
            {/* Celular: una fila por periodo (neto a la derecha; el desglose en gris). */}
            <ul className="divide-y divide-borde border-t border-borde lg:hidden">
              {resumen.periodos.map((p) => (
                <li key={p.periodo} className="px-4 py-2.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-semibold text-tinta">{anio && p.periodo.length === 7 ? `${MESES[Number(p.periodo.slice(5)) - 1]} ${p.periodo.slice(0, 4)}` : p.periodo}</span>
                    <span className="shrink-0 font-bold tabular-nums text-tinta"><Monto valor={p.neto} /></span>
                  </div>
                  <p className="mt-0.5 text-xs text-gris">{p.documentos} docs. · {soloGuias ? "valor" : "facturado"} {clp(p.facturas)}{p.notasCredito ? ` · NC −${clp(p.notasCredito)}` : ""}</p>
                </li>
              ))}
            </ul>
            <table className="w-full text-sm max-lg:hidden">
              <thead><tr className="border-b border-borde"><th className={TH}>{anio ? "Mes" : "Año"}</th><th className={`${TH} text-right`}>Docs.</th><th className={`${TH} text-right`}>{soloGuias ? "Valor" : "Facturado"}</th><th className={`${TH} text-right`}>Notas de crédito</th><th className={`${TH} text-right`}>Neto</th></tr></thead>
              <tbody className="divide-y divide-borde">
                {resumen.periodos.map((p) => (
                  <tr key={p.periodo}>
                    <td className={`${TD} font-semibold`}>{anio && p.periodo.length === 7 ? `${MESES[Number(p.periodo.slice(5)) - 1]} ${p.periodo.slice(0, 4)}` : p.periodo}</td>
                    <td className={`${TD} text-right`}>{p.documentos}</td>
                    <td className={`${TD} text-right`}><Monto valor={p.facturas} /></td>
                    <td className={`${TD} text-right text-gris`}>{p.notasCredito ? <Monto valor={-p.notasCredito} /> : "—"}</td>
                    <td className={`${TD} text-right font-semibold`}><Monto valor={p.neto} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className={`${TARJETA} overflow-x-auto p-0`}>
            <h3 className="px-4 pt-4 text-sm font-bold text-tinta max-lg:pb-2">{clase === "emitido" ? "Principales clientes" : "Principales proveedores"}</h3>
            <ul className="divide-y divide-borde border-t border-borde lg:hidden">
              {resumen.contrapartes.map((c) => (
                <li key={`${c.rut}-${c.nombre}`}>
                  <Link href={`${base}&vista=lista&clase=${clase}&tipos=${tipos}${anio ? `&anio=${anio}` : ""}&q=${encodeURIComponent(c.rut ?? c.nombre)}`} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2.5">
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-semibold text-tinta">{c.nombre}</span>
                      <span className="text-xs text-gris">{c.documentos} docs.</span>
                    </span>
                    <span className="shrink-0 font-bold tabular-nums text-tinta"><Monto valor={c.neto} /></span>
                  </Link>
                </li>
              ))}
            </ul>
            <table className="w-full text-sm max-lg:hidden">
              <thead><tr className="border-b border-borde"><th className={TH}>{quien}</th><th className={`${TH} text-right`}>Docs.</th><th className={`${TH} text-right`}>Neto de NC</th></tr></thead>
              <tbody className="divide-y divide-borde">
                {resumen.contrapartes.map((c) => (
                  <tr key={`${c.rut}-${c.nombre}`}>
                    <td className={`${TD} max-w-[18rem]`}>
                      <Link href={`${base}&vista=lista&clase=${clase}&tipos=${tipos}${anio ? `&anio=${anio}` : ""}&q=${encodeURIComponent(c.rut ?? c.nombre)}`} className="block truncate hover:text-naranjo">{c.nombre}</Link>
                      {c.rut && <span className="font-mono text-[10px] text-gris">{c.rut}</span>}
                    </td>
                    <td className={`${TD} text-right`}>{c.documentos}</td>
                    <td className={`${TD} text-right font-semibold`}><Monto valor={c.neto} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <p className="text-[11px] text-gris max-lg:hidden lg:col-span-2">{soloGuias ? "Valor declarado en las guías (no es venta: respalda el traslado)." : "Montos totales (con IVA). No incluye guías de despacho. Las notas de crédito restan."}</p>
        </div>
      ) : filas.length === 0 ? (
        <Vacio
          titulo="Sin documentos en el archivo"
          texto={anio || q || tipoDte ? "Nada calza con el filtro." : "Aquí aparecen los documentos emitidos y recibidos con su PDF y XML: el histórico ordenado, lo que llega del SII y lo que se emita o se suba."}
          icono={<IconFolder size={24} stroke={1.6} />}
        >
          {(anio || q || tipoDte) && <Link href={`${base}&clase=${clase}&tipos=${tipos}`} className="text-[13px] font-semibold text-naranjo">Quitar filtro</Link>}
        </Vacio>
      ) : (
        <>
          <p className="text-[12px] text-gris max-lg:text-xs">
            {total.toLocaleString("es-CL")} documento(s) · {soloGuias ? "valor trasladado" : "total neto de NC"} <strong className="text-tinta"><Monto valor={suma} /></strong>
          </p>
          <div className="max-lg:hidden"><Paginador base={baseTabla} pag={pag} paginas={paginas} total={total} /></div>
          {/* Celular: una tarjeta por documento con lo que importa (folio, monto, quién, estado). Toca para abrirlo. */}
          <ListaMovil>
            {filas.map((f) => {
              const d = f.documentoId ? docDe.get(f.documentoId) : undefined;
              const conSaldo = d && ![61, 52].includes(d.tipoDte);
              const e = f.documentoId ? siiDe.get(f.documentoId) : undefined;
              const sii = clase === "emitido" && e ? SII_PALABRA[e.estado as EstadoSii] ?? SII_PALABRA.desconocido : null;
              // Una sola palabra: el SII si hay problema; si no, cómo va el pago; si no, el SII.
              const pago: { texto: string; tono: TonoPalabra } | null = !d || !conSaldo ? null : d.porConciliar
                ? { texto: "Por conciliar", tono: "violeta" }
                : d.saldo > 0
                  ? { texto: clase === "emitido" ? "Por cobrar" : "Por pagar", tono: "aviso" }
                  : { texto: clase === "emitido" ? "Cobrada" : "Pagada", tono: "ok" };
              const palabra = sii && (sii.tono === "alerta" || sii.tono === "aviso") ? sii : pago ?? sii;
              return (
                <TarjetaMovil
                  key={f.id}
                  href={`${ruta}/documento/${f.id}?volver=${encodeURIComponent(aqui)}`}
                  titulo={f.nombre ?? f.rut ?? "—"}
                  derecha={f.total === null ? "—" : <Monto valor={f.tipoDte === 61 ? -f.total : f.total} />}
                  estado={palabra ? <Palabra texto={palabra.texto} tono={palabra.tono} /> : undefined}
                  meta={`${(f.tipoDte && DTE_CORTO[f.tipoDte]) ?? f.tipoDte ?? "?"} N° ${f.folio ?? "—"} · ${f.fecha ? fechaCl(f.fecha) : "sin fecha"}${esCedida(f.documentoId) ? " · Cedida" : ""}`}
                />
              );
            })}
          </ListaMovil>
          <div className="hidden overflow-x-auto rounded-2xl border border-borde/70 bg-superficie shadow-[0_1px_2px_rgba(23,20,17,0.04)] lg:block">
            <table className="w-full text-sm [&_th]:px-2!">
              <thead className="bg-tinta/[0.03]">
                <tr className="border-b border-borde">
                  <ThOrden base={aqui} columna="folio" e={estado}>Documento</ThOrden>
                  <ThOrden base={aqui} columna="fecha" e={estado}>Fecha</ThOrden>
                  <ThOrden base={aqui} columna="nombre" e={estado}>{clase === "emitido" && tipos === "guias" ? "Destinatario" : quien}</ThOrden>
                  <ThOrden base={aqui} columna="total" e={estado} alinear="right">Total</ThOrden>
                  {clase === "emitido" && <th className={TH}>En el SII</th>}
                  <ThOrden base={aqui} columna="libros" e={estado}>En los libros</ThOrden>
                  <ThOrden base={aqui} columna="archivos" e={estado}>Archivos</ThOrden>
                  {porCeder && <th className={TH}><span className="sr-only">Ceder</span></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-borde/70">
                {filas.map((f) => {
                  const d = f.documentoId ? docDe.get(f.documentoId) : undefined;
                  const conSaldo = d && ![61, 52].includes(d.tipoDte);
                  const e = f.documentoId ? siiDe.get(f.documentoId) : undefined;
                  return (
                    <tr key={f.id} className="transition-colors hover:bg-tinta/[0.025]">
                      <td className={`${TDC} whitespace-nowrap align-middle`}>
                        <Link href={`${ruta}/documento/${f.id}?volver=${encodeURIComponent(aqui)}`} className="group inline-flex items-center gap-1.5">
                          <span className="rounded-md bg-tinta/[0.07] px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-tinta/80">{(f.tipoDte && DTE_CORTO[f.tipoDte]) ?? f.tipoDte ?? "?"}</span>
                          <span className="font-semibold tabular-nums text-tinta group-hover:text-naranjo">N° {f.folio ?? "—"}</span>
                        </Link>
                        {esCedida(f.documentoId) && <span className="mt-0.5 block w-fit rounded-full bg-sky-500/12 px-1.5 py-0.5 text-[9.5px] font-bold uppercase leading-none tracking-wide text-sky-700 dark:text-sky-300" title="Esta factura está cedida (factoring)">Cedida</span>}
                      </td>
                      <td className={`${TDC} whitespace-nowrap align-middle text-xs tabular-nums text-gris`}>{f.fecha ? fechaCl(f.fecha) : "—"}</td>
                      <td className={`${TDC} align-middle`}>
                        <span className="block max-w-[11rem] truncate xl:max-w-[16rem] 2xl:max-w-[24rem] font-medium text-tinta" title={f.nombre ?? undefined}>{f.nombre ?? "—"}</span>
                        {f.rut && <span className="font-mono text-[10.5px] text-gris">{f.rut}</span>}
                      </td>
                      <td className={`${TDC} whitespace-nowrap text-right align-middle font-semibold tabular-nums`}>{f.total === null ? "—" : <Monto valor={f.tipoDte === 61 ? -f.total : f.total} />}</td>
                      {clase === "emitido" && (
                        <td className={`${TDC} whitespace-nowrap align-middle text-xs`}>
                          {e ? (
                            <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONO_SII[e.estado as EstadoSii] ?? TONO_SII.desconocido}`} title={`${ETIQUETA_ESTADO_SII[e.estado as EstadoSii] ?? e.estado}${e.detalle ? ` · ${e.detalle}` : ""}`}>
                              <span className="h-1.5 w-1.5 rounded-full bg-current" />
                              {SII_CORTO[e.estado] ?? e.estado}
                            </span>
                          ) : <span className="text-gris-suave">—</span>}
                        </td>
                      )}
                      <td className={`${TDC} whitespace-nowrap align-middle text-xs`}>
                        {!d ? (
                          <span className="text-gris">{f.documentoId ? "Registrado" : "Solo archivo"}</span>
                        ) : !conSaldo ? (
                          <span className="text-gris">Registrado</span>
                        ) : d.porConciliar ? (
                          <span className="flex items-center gap-1">
                            <span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300">{clase === "emitido" ? "Cobrado" : "Pagado"} · por conciliar</span>
                            <BotonAccion accion={marcarPorConciliarAction.bind(null, d.id, false)} confirmar={`¿Marcar el documento ${d.folio} como pendiente? Volverá a contar como ${clase === "emitido" ? "por cobrar" : "por pagar"}.`} titulo="Marcar pendiente" className={BOTON_MINI}><IconRotate size={13} aria-label="Marcar pendiente" /></BotonAccion>
                          </span>
                        ) : d.saldo > 0 ? (
                          <span className="flex items-center gap-1.5">
                            <span className="rounded-full bg-amber-500/12 px-2 py-0.5 text-[11px] font-semibold text-aviso dark:text-amber-300">{d.aplicado > 0 ? `Pendiente ${clp(d.saldo)}` : "Pendiente"}</span>
                            {d.aplicado === 0 && <BotonAccion accion={marcarPorConciliarAction.bind(null, d.id, true)} titulo={`${clase === "emitido" ? "Marcar cobrado" : "Marcar pagado"}: anota que este documento ya ${clase === "emitido" ? "se cobró" : "se pagó"}. Queda «por conciliar» hasta que aparezca en el banco.`} className={BOTON_ACCION}><IconCheck size={13} aria-label={clase === "emitido" ? "Marcar cobrado" : "Marcar pagado"} /></BotonAccion>}
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-ok dark:text-emerald-300">{clase === "emitido" ? "Cobrado" : "Pagado"} · conciliado</span>
                        )}
                      </td>
                      <td className={`${TDC} whitespace-nowrap align-middle`}>
                        <span className="flex items-center text-[12px] font-semibold">
                          {(f.pdf || f.xml) && (
                            <Link href={`${ruta}/documento/${f.id}?volver=${encodeURIComponent(aqui)}`} className={`${ICONO_FILA} bg-naranjo/10 text-naranjo hover:bg-naranjo/20`} title="Ver" aria-label="Ver">
                              <IconEye size={15} />
                            </Link>
                          )}
                          {f.pdf && (
                            <a href={`/api/finanzas/dte/archivo/${f.id}/pdf?descargar=1`} download className={`${ICONO_FILA} text-naranjo hover:bg-naranjo/10`} title="Descargar el PDF" aria-label="Descargar el PDF">
                              <IconDownload size={15} />
                            </a>
                          )}
                          {f.xml && (
                            <a href={`/api/finanzas/dte/archivo/${f.id}/xml`} className={`${ICONO_FILA} text-tinta/70 hover:bg-tinta/[0.07]`} title="Descargar el XML" aria-label="Descargar el XML">
                              <IconFileTypeXml size={15} />
                            </a>
                          )}
                          {clase === "emitido" && (f.pdf || f.xml) && <BotonEnviarDte fuente={{ archivo: f.id }} variante="icono" />}
                          {!f.pdf && !f.xml && <span className="px-2 text-gris" title="Llegó del SII sin archivo: súbelo o se traerá con SimpleFactura">—</span>}
                        </span>
                      </td>
                      {porCeder && (
                        <td className={`${TDC} whitespace-nowrap text-right align-middle`}>
                          {d && d.tipoDte === 33 && !d.porConciliar && d.saldo > 0 && porCeder.has(d.id) && !esCedida(d.id) && (
                            <BotonCederFila ruta={ruta} documentoId={d.id} folio={d.folio} cliente={f.nombre ?? d.razonSocial ?? "—"} total={clp(d.total)}
                              bloqueo={porCeder.get(d.id) ? null : "Emitida con Odoo: SimpleFactura no puede ceder lo que no emitió. Se cede desde el portal del SII."} />
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Paginador base={baseTabla} pag={pag} paginas={paginas} total={total} />
        </>
      )}
    </div>
  );
}
