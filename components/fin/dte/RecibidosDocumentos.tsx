import Link from "next/link";
import { IconDownload, IconEye, IconFileSpreadsheet, IconFileTypePdf, IconInbox } from "@tabler/icons-react";
import { ligarConLibros, listarArchivo, todasDelArchivo, type FilaArchivo } from "@/lib/fin/dte/archivo";
import { claveDocumento } from "@/lib/fin/dte/libros";
import { ACCIONES_RECIBIDO } from "@/lib/fin/dte/modelo";
import type { Recibido } from "@/lib/fin/dte/servicio";
import { cargarVista } from "@/lib/fin/datos";
import { DTE_CORTO } from "@/lib/fin/modelo";
import { fechaCl } from "@/lib/fin/reglas";
import { Chip, Monto, TD, Vacio } from "@/components/fin/piezas";
import { CAMPO, ITEM_MENU } from "@/components/fin/estilos";
import MenuOpciones from "@/components/MenuOpciones";
import { ChipsMovil, ListaMovil, PlegableMovil, TarjetaMovil } from "@/components/movil/piezas";
import { Palabra, type TonoPalabra } from "./movil";
import { Paginador, ThOrden, conParametros, leerEstado, ordenarYPaginar } from "@/components/fin/TablaOrdenable";
import RespuestaSii from "./RespuestaSii";
import SubirDocumento from "./SubirDocumento";

const CAMPO_MINI = `${CAMPO} min-h-9! py-1! text-[13px]`;
const BOTON_MINI = "inline-flex h-9 items-center gap-1.5 rounded-lg bg-tinta/[0.06] px-3 text-[13px] font-semibold hover:bg-tinta/[0.1]";
const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const COLUMNAS = ["fecha", "folio", "nombre", "total", "plazo", "respuesta", "conciliacion", "archivos"] as const;
const ESTADOS = [
  { clave: "", texto: "Todos" },
  { clave: "responder", texto: "Por responder" },
  { clave: "reclamados", texto: "Reclamados" },
  { clave: "pendientes", texto: "Pendientes de pago" },
  { clave: "por_conciliar", texto: "Por conciliar" },
  { clave: "conciliados", texto: "Conciliados" },
] as const;

type Conciliacion = "fuera" | "pendiente" | "por_conciliar" | "conciliada" | "registrado";
/** La conciliación en una palabra, para la tarjeta del celular. */
const PALABRA: Record<Conciliacion, { texto: string; tono: TonoPalabra }> = {
  conciliada: { texto: "Pagada", tono: "ok" },
  por_conciliar: { texto: "Por conciliar", tono: "violeta" },
  pendiente: { texto: "Por pagar", tono: "aviso" },
  registrado: { texto: "Registrada", tono: "gris" },
  fuera: { texto: "Antigua", tono: "gris" },
};
/** En el celular, cuatro chips; «Reclamados» y «Conciliados» van en «Opciones». */
const CHIPS_MOVIL = [
  { clave: "", texto: "Todos" },
  { clave: "responder", texto: "Por responder" },
  { clave: "pendientes", texto: "Por pagar" },
  { clave: "por_conciliar", texto: "Por conciliar" },
] as const;
const ETIQUETA: Record<Conciliacion, { texto: string; tono: string }> = {
  conciliada: { texto: "Conciliada", tono: "bg-emerald-500/12 text-ok" },
  por_conciliar: { texto: "Por conciliar", tono: "bg-violet-500/10 text-violet-700 dark:text-violet-300" },
  pendiente: { texto: "Pendiente de pago", tono: "bg-amber-500/12 text-aviso" },
  registrado: { texto: "Registrada", tono: "bg-tinta/[0.06] text-tinta/70" },
  fuera: { texto: "Antes de 2026", tono: "bg-tinta/[0.04] text-gris" },
};

interface Fila extends FilaArchivo {
  recibido: Recibido | null;
  /** Fila solo de la bandeja (aún sin archivo): no tiene visor. */
  soloBandeja: boolean;
}

/**
 * Facturación › Recibidos: TODO lo que te facturan (archivo histórico, Registro de Compras del SII y, con SimpleFactura
 * conectado, lo que trae la API cada día) en una sola lista. Cada fila: su PDF, el plazo para responder, Aceptar /
 * Reclamar y si ya está conciliada en los libros.
 */
export default async function RecibidosDocumentos({ empresaId, ruta, sp, recibidos, plazoDias }: {
  empresaId: string;
  ruta: string;
  sp: { anio?: string; mes?: string; q?: string; orden?: string; dir?: string; pag?: string; estado?: string };
  recibidos: Recibido[];
  plazoDias: number;
}) {
  const anio = Number(sp.anio) || null;
  const mes = Number(sp.mes) >= 1 && Number(sp.mes) <= 12 ? Number(sp.mes) : null;
  const q = (sp.q ?? "").slice(0, 80);
  const estadoFiltro = ESTADOS.some((x) => x.clave === sp.estado) ? sp.estado ?? "" : "";
  const e = leerEstado(sp, COLUMNAS, { orden: "fecha", dir: "desc" });
  const base = conParametros(`${ruta}?ver=recibidos`, { anio, mes, q, estado: estadoFiltro, orden: e.orden !== "fecha" || e.dir !== "desc" ? e.orden : null, dir: e.orden !== "fecha" || e.dir !== "desc" ? e.dir : null });

  const [{ anios }, archivo] = await Promise.all([
    listarArchivo(empresaId, { clase: "recibido", anio: null, mes: null, q: "", limite: 1 }),
    todasDelArchivo(empresaId, { clase: "recibido", anio, mes, q }),
  ]);
  // La bandeja (SII/proveedor) se cruza por tipo + folio + RUT; lo que aún no está en el archivo se agrega igual.
  const deBandeja = new Map(recibidos.filter((r) => !r.descartado).map((r) => [claveDocumento("recibido", r.tipoDte, r.folio, r.rutEmisor), r]));
  const usadas = new Set<string>();
  const filas: Fila[] = archivo.map((f) => {
    const k = claveDocumento("recibido", f.tipoDte ?? 0, f.folio ?? "", f.rut);
    const r = deBandeja.get(k) ?? null;
    if (r) usadas.add(k);
    return { ...f, documentoId: f.documentoId ?? r?.documentoId ?? null, recibido: r, soloBandeja: false };
  });
  const texto = q.toLowerCase().replace(/\./g, "");
  for (const [k, r] of deBandeja) {
    if (usadas.has(k)) continue;
    const fecha = r.fechaEmision;
    if (anio && !(fecha ?? "").startsWith(String(anio))) continue;
    if (mes && (fecha ?? "").slice(5, 7) !== String(mes).padStart(2, "0")) continue;
    if (texto && !`${r.folio} ${r.razonSocial ?? ""} ${r.rutEmisor}`.toLowerCase().replace(/\./g, "").includes(texto)) continue;
    filas.push({
      id: `r-${r.id}`, clase: "recibido", tipoDte: r.tipoDte, folio: r.folio, fecha, rut: r.rutEmisor, nombre: r.razonSocial, neto: r.neto, iva: r.iva, exento: r.exento,
      total: r.total, pdf: false, xml: false, documentoId: r.documentoId, origen: "bandeja", recibido: r, soloBandeja: true,
    });
  }

  const v = filas.some((f) => f.documentoId) ? await cargarVista() : null;
  const docDe = new Map((v?.documentos ?? []).map((d) => [d.id, d]));
  const conciliacion = (f: Fila): Conciliacion => {
    if (!f.documentoId) return "fuera";
    const d = docDe.get(f.documentoId);
    if (!d || [61, 52].includes(d.tipoDte)) return "registrado";
    if (d.porConciliar) return "por_conciliar";
    return d.saldo > 0 ? "pendiente" : "conciliada";
  };
  const porResponder = (f: Fila) => Boolean(f.recibido && !f.recibido.accion && (f.recibido.diasParaResponder ?? -1) >= 0);
  const visibles = filas.filter((f) => {
    switch (estadoFiltro) {
      case "responder": return porResponder(f);
      case "reclamados": return ["RCD", "RFP", "RFT"].includes(f.recibido?.accion ?? "");
      case "pendientes": return conciliacion(f) === "pendiente";
      case "por_conciliar": return conciliacion(f) === "por_conciliar";
      case "conciliados": return conciliacion(f) === "conciliada";
      default: return true;
    }
  });
  const ORDEN_CONC: Record<Conciliacion, number> = { fuera: 0, registrado: 1, pendiente: 2, por_conciliar: 3, conciliada: 4 };
  const { pagina, total, paginas, pag } = ordenarYPaginar(visibles, (f) => {
    switch (e.orden) {
      case "folio": return Number(f.folio) || null;
      case "nombre": return (f.nombre ?? f.rut ?? "").toLowerCase() || null;
      case "total": return f.total === null ? null : f.tipoDte === 61 ? -f.total : f.total;
      case "plazo": return porResponder(f) ? f.recibido!.diasParaResponder : null;
      case "respuesta": return f.recibido?.accion ?? (porResponder(f) ? "~" : null);
      case "conciliacion": return ORDEN_CONC[conciliacion(f)];
      case "archivos": return (f.pdf ? 2 : 0) + (f.xml ? 1 : 0);
      default: return f.fecha;
    }
  }, e);
  await ligarConLibros(empresaId, pagina.filter((f) => !f.soloBandeja));
  const aqui = conParametros(base, { pag: pag > 1 ? pag : null });
  const excel = `/api/finanzas/dte/archivo/excel?clase=recibido${anio ? `&anio=${anio}` : ""}${mes ? `&mes=${mes}` : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  const cuantos = (clave: string) => (clave === "responder" ? filas.filter(porResponder).length : null);

  const periodo = [mes ? MESES[mes - 1] : null, anio].filter(Boolean).join(" ");
  return (
    <div className="space-y-2 max-lg:space-y-3">
      {/* Celular: un buscador a lo ancho y «Opciones»; chips de estado en una fila; año y mes plegados. */}
      <div className="space-y-2.5 lg:hidden">
        <div className="flex items-center gap-2">
          <form className="min-w-0 flex-1">
            <input type="hidden" name="ver" value="recibidos" />
            {estadoFiltro && <input type="hidden" name="estado" value={estadoFiltro} />}
            {anio && <input type="hidden" name="anio" value={anio} />}
            {mes && <input type="hidden" name="mes" value={mes} />}
            <input name="q" type="search" defaultValue={q} placeholder="Buscar folio, proveedor o RUT" className={`${CAMPO} min-h-12! text-[15px]`} />
          </form>
          <MenuOpciones className="shrink-0">
            <Link href={conParametros(base, { estado: "reclamados", pag: null })} className={ITEM_MENU}>Ver reclamados</Link>
            <Link href={conParametros(base, { estado: "conciliados", pag: null })} className={ITEM_MENU}>Ver pagados y conciliados</Link>
            <a href={excel} className={ITEM_MENU}><IconFileSpreadsheet size={15} className="text-gris" /> Descargar Excel</a>
            <SubirDocumento className={ITEM_MENU} />
          </MenuOpciones>
        </div>
        <ChipsMovil
          opciones={[
            ...CHIPS_MOVIL.map((x) => ({ href: conParametros(base, { estado: x.clave || null, pag: null }), texto: x.texto, activo: estadoFiltro === x.clave, cantidad: cuantos(x.clave) ?? undefined })),
            ...(estadoFiltro === "reclamados" || estadoFiltro === "conciliados" ? [{ href: conParametros(base, { pag: null }), texto: estadoFiltro === "reclamados" ? "Reclamados" : "Conciliados", activo: true }] : []),
          ]}
        />
        <PlegableMovil titulo="Año y mes" resumen={periodo || "Todos"}>
          <form className="space-y-2.5">
            <input type="hidden" name="ver" value="recibidos" />
            {estadoFiltro && <input type="hidden" name="estado" value={estadoFiltro} />}
            {q && <input type="hidden" name="q" value={q} />}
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
          </form>
        </PlegableMovil>
        <p className="text-xs text-gris"><strong className="text-tinta">{total.toLocaleString("es-CL")}</strong> documento(s)</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 max-lg:hidden">
        {/* En el celular: la búsqueda y «Filtrar» arriba, año y mes abajo. */}
        <form className="flex flex-wrap items-center gap-2 max-lg:grid max-lg:min-w-0 max-lg:flex-1 max-lg:grid-cols-4">
          <input type="hidden" name="ver" value="recibidos" />
          {estadoFiltro && <input type="hidden" name="estado" value={estadoFiltro} />}
          <div className="w-32 max-lg:col-span-2 max-lg:w-auto">
            <select name="anio" defaultValue={anio ?? ""} className={CAMPO_MINI}>
              <option value="">Todos los años</option>
              {anios.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
          <div className="w-24 max-lg:col-span-2 max-lg:w-auto">
            <select name="mes" defaultValue={mes ?? ""} className={CAMPO_MINI}>
              <option value="">Mes</option>
              {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
          </div>
          <div className="w-52 max-lg:order-first max-lg:col-span-3 max-lg:w-auto"><input name="q" defaultValue={q} placeholder="Folio, proveedor o RUT…" className={CAMPO_MINI} /></div>
          <button className={`${BOTON_MINI} max-lg:order-first max-lg:justify-center`}>Filtrar</button>
        </form>
        <span className="flex-1 max-lg:hidden" />
        <a href={excel} className={`${BOTON_MINI} max-lg:hidden`}>
          <IconFileSpreadsheet size={15} /> Excel
        </a>
        <span className="contents max-lg:hidden"><SubirDocumento /></span>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 max-lg:hidden">
        {/* En el celular, una sola fila que se desliza. */}
        <div className="flex flex-wrap gap-1.5 text-[12px] font-semibold max-lg:-mx-1 max-lg:w-[calc(100%+0.5rem)] max-lg:flex-nowrap max-lg:overflow-x-auto max-lg:px-1 max-lg:[scrollbar-width:none]">
          {ESTADOS.map((x) => {
            const n = cuantos(x.clave);
            return (
              <Link key={x.clave} href={conParametros(base, { estado: x.clave || null, pag: null })} className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 max-lg:px-3 max-lg:py-1.5 ${estadoFiltro === x.clave ? "bg-tinta text-white" : "bg-tinta/[0.05] text-tinta/70 hover:bg-tinta/[0.1]"}`}>
                {x.texto}{n ? ` (${n})` : ""}
              </Link>
            );
          })}
        </div>
        <p className="min-w-0 flex-1 text-[11.5px] leading-snug text-gris sm:text-right" title="Con SimpleFactura conectado, las facturas nuevas llegan solas cada día.">
          <strong className="text-tinta">{total.toLocaleString("es-CL")}</strong> documento(s)<span className="max-lg:hidden"> · plazo de <strong className="text-tinta">{plazoDias} días corridos</strong> desde la recepción en el SII para aceptar o reclamar; después queda aceptada por ley. Las nuevas llegan solas con SimpleFactura conectado.</span>
        </p>
      </div>

      {pagina.length === 0 ? (
        <Vacio titulo="Sin documentos" texto={estadoFiltro || anio || q ? "Nada calza con el filtro." : "Aquí aparece todo lo que te facturan tus proveedores."} icono={<IconInbox size={24} stroke={1.6} />} />
      ) : (
        <>
          <div className="max-lg:hidden"><Paginador base={aqui} pag={pag} paginas={paginas} total={total} /></div>
          {/* Celular: una tarjeta por documento. Arriba lo que identifica (toca para abrirlo); abajo el plazo, la
              respuesta al SII (con su botón si aún se puede responder) y la conciliación. */}
          <ListaMovil>
            {pagina.map((f) => {
              const r = f.recibido;
              const vence = r?.diasParaResponder ?? null;
              const puedeResponder = !r?.accion && r && vence !== null && vence >= 0;
              const reclamada = Boolean(r?.accion && ["RCD", "RFP", "RFT"].includes(r.accion));
              // Una palabra: si falta responder, cuánto queda; si se reclamó, «Reclamada»; si no, cómo va el pago.
              const palabra: { texto: string; tono: TonoPalabra } = puedeResponder
                ? { texto: vence === 0 ? "Responder hoy" : `Responder en ${vence} d`, tono: vence <= 2 ? "alerta" : "aviso" }
                : reclamada ? { texto: "Reclamada", tono: "alerta" } : PALABRA[conciliacion(f)];
              return (
                <TarjetaMovil
                  key={f.id}
                  href={f.soloBandeja ? undefined : `${ruta}/documento/${f.id}?volver=${encodeURIComponent(aqui)}`}
                  titulo={f.nombre ?? f.rut ?? "—"}
                  derecha={f.total === null ? "—" : <Monto valor={f.tipoDte === 61 ? -f.total : f.total} />}
                  estado={<Palabra texto={palabra.texto} tono={palabra.tono} />}
                  meta={`${(f.tipoDte && DTE_CORTO[f.tipoDte]) ?? f.tipoDte ?? "?"} N° ${f.folio ?? "—"} · ${f.fecha ? fechaCl(f.fecha) : "sin fecha"}`}
                  pie={puedeResponder ? <RespuestaSii id={r.id} folio={f.folio ?? ""} proveedor={f.nombre ?? f.rut ?? ""} /> : undefined}
                />
              );
            })}
          </ListaMovil>
          <div className="hidden overflow-x-auto rounded-xl border border-borde bg-superficie lg:block">
            <table className="w-full min-w-[68rem] text-sm">
              <thead>
                <tr className="border-b border-borde">
                  <ThOrden base={aqui} columna="folio" e={e}>Documento</ThOrden>
                  <ThOrden base={aqui} columna="fecha" e={e}>Emisión</ThOrden>
                  <ThOrden base={aqui} columna="nombre" e={e}>Proveedor</ThOrden>
                  <ThOrden base={aqui} columna="total" e={e} alinear="right">Total</ThOrden>
                  <ThOrden base={aqui} columna="plazo" e={e}>Plazo SII</ThOrden>
                  <ThOrden base={aqui} columna="respuesta" e={e}>Respuesta</ThOrden>
                  <ThOrden base={aqui} columna="conciliacion" e={e}>Conciliación</ThOrden>
                  <ThOrden base={aqui} columna="archivos" e={e}>Documento</ThOrden>
                </tr>
              </thead>
              <tbody className="divide-y divide-borde">
                {pagina.map((f) => {
                  const r = f.recibido;
                  const vence = r?.diasParaResponder ?? null;
                  const ver = !f.soloBandeja ? `${ruta}/documento/${f.id}?volver=${encodeURIComponent(aqui)}` : null;
                  const c = ETIQUETA[conciliacion(f)];
                  return (
                    <tr key={f.id} className="align-top">
                      <td className={TD}>
                        {ver ? (
                          <Link href={ver} className="group">
                            <span className="mr-1 rounded bg-tinta/[0.06] px-1.5 py-0.5 text-[10px] font-bold">{(f.tipoDte && DTE_CORTO[f.tipoDte]) ?? f.tipoDte ?? "?"}</span>
                            <span className="font-semibold text-tinta group-hover:text-naranjo">N° {f.folio ?? "—"}</span>
                          </Link>
                        ) : (
                          <span><span className="mr-1 rounded bg-tinta/[0.06] px-1.5 py-0.5 text-[10px] font-bold">{(f.tipoDte && DTE_CORTO[f.tipoDte]) ?? f.tipoDte}</span><span className="font-semibold text-tinta">N° {f.folio}</span></span>
                        )}
                      </td>
                      <td className={`${TD} whitespace-nowrap text-xs text-gris`}>{f.fecha ? fechaCl(f.fecha) : "—"}</td>
                      <td className={`${TD} max-w-[18rem]`}>
                        <span className="block truncate">{f.nombre ?? "—"}</span>
                        {f.rut && <span className="font-mono text-[10px] text-gris">{f.rut}</span>}
                      </td>
                      <td className={`${TD} text-right font-semibold`}>{f.total === null ? "—" : <Monto valor={f.tipoDte === 61 ? -f.total : f.total} />}</td>
                      <td className={`${TD} whitespace-nowrap text-xs`}>
                        {r?.accion ? <span className="text-gris">—</span> : vence === null ? <span className="text-gris">Vencido</span> : vence < 0 ? <span className="text-gris">Vencido</span> : <span className={vence <= 2 ? "font-bold text-alerta" : "text-tinta"}>{vence} día(s)</span>}
                      </td>
                      <td className={`${TD} text-xs`}>
                        {r?.accion ? (
                          <Chip texto={ACCIONES_RECIBIDO.find((a) => a.codigo === r.accion)?.texto ?? r.accion} tono={["RCD", "RFP", "RFT"].includes(r.accion) ? "bg-rose-500/12 text-alerta" : "bg-emerald-500/12 text-ok"} titulo={r.accionMotivo ?? undefined} />
                        ) : r && vence !== null && vence >= 0 ? (
                          <RespuestaSii id={r.id} folio={f.folio ?? ""} proveedor={f.nombre ?? f.rut ?? ""} />
                        ) : (
                          <span className="text-gris">Aceptada por plazo</span>
                        )}
                      </td>
                      <td className={TD}><Chip texto={c.texto} tono={c.tono} /></td>
                      <td className={TD}>
                        <span className="flex flex-wrap gap-2 text-[12px] font-semibold">
                          {/* Siempre Ver, PDF y XML. Sin original, Ver y PDF muestran un resumen con los montos del SII (en gris). */}
                          <Link href={ver ?? `/api/finanzas/dte/archivo/${f.id}/pdf`} target={ver ? undefined : "_blank"} className="inline-flex items-center gap-1 rounded-md bg-naranjo/10 px-2 py-0.5 text-naranjo hover:bg-naranjo/20"><IconEye size={14} /> Ver</Link>
                          <a href={`/api/finanzas/dte/archivo/${f.id}/pdf`} target="_blank" rel="noreferrer" title={f.pdf ? undefined : "Resumen con los montos del SII: no llegó el PDF original"} className={`inline-flex items-center gap-1 hover:underline ${f.pdf ? "text-tinta/70" : "font-normal text-gris"}`}><IconFileTypePdf size={14} /> PDF</a>
                          {f.xml
                            ? <a href={`/api/finanzas/dte/archivo/${f.id}/xml`} className="inline-flex items-center gap-1 text-tinta/70 hover:underline"><IconDownload size={14} /> XML</a>
                            : <span title="No llegó el XML: el SII informa solo los montos. Pídeselo al proveedor y súbelo con «Subir documento»." className="inline-flex cursor-help items-center gap-1 font-normal text-gris-suave"><IconDownload size={14} /> XML</span>}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Paginador base={aqui} pag={pag} paginas={paginas} total={total} />
        </>
      )}
    </div>
  );
}
