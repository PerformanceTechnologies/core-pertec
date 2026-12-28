"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { IconArchive, IconArrowDown, IconArrowUp, IconArrowsSort, IconChevronLeft, IconChevronRight, IconSearch, IconX } from "@tabler/icons-react";
import ChipArrendado from "@/components/inventario/ChipArrendado";
import { ChipEstadoOperativo, FichaProducto, tonoDeTexto } from "@/components/inventario/Visual";
import {
  ETIQUETA_CERTIFICADO,
  ETIQUETA_SEGUIMIENTO,
  ETIQUETA_TIPO_PRODUCTO,
  diasHasta,
  estadoCertificado,
  formatearCantidad,
  formatearMonto,
} from "@/lib/inventario-modelo";
import { TABLA_ESCRITORIO, TARJETA } from "@/lib/estilos";
import MenuOpciones from "@/components/MenuOpciones";
import { ListaMovil, TarjetaMovil } from "@/components/movil/piezas";
import { OPCION_MOVIL } from "@/components/inventario/Movil";
import type { ProductoConStock } from "@/lib/inventario";

/** Productos por página. */
const POR_PAGINA = 100;

type Columna = "nombre" | "categoria" | "tipo" | "estado" | "aMano" | "disponible" | "pronosticado" | "valor";
const COLUMNAS_NUMERICAS: Columna[] = ["aMano", "disponible", "pronosticado", "valor"];
type Orden = { col: Columna; asc: boolean };

/** Un encabezado que ordena la tabla: clic ordena por esa columna; otro clic invierte el sentido. */
function Encabezado({ col, children, derecha = false, title, orden, ordenarPor, className = "" }: { col: Columna; children: React.ReactNode; derecha?: boolean; title?: string; orden: Orden; ordenarPor: (c: Columna) => void; className?: string }) {
  return (
    <th className={`px-3 py-2 ${derecha ? "text-right" : ""} ${className}`} title={title} aria-sort={orden.col === col ? (orden.asc ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={() => ordenarPor(col)} className={`inline-flex items-center gap-1 uppercase tracking-wide transition hover:text-tinta ${orden.col === col ? "text-tinta" : ""}`}>
        {children}
        {orden.col === col ? (orden.asc ? <IconArrowUp size={12} /> : <IconArrowDown size={12} />) : <IconArrowsSort size={12} className="opacity-40" />}
      </button>
    </th>
  );
}

const SELECT = "min-h-8 max-lg:min-h-11 max-lg:flex-1 rounded-lg border border-borde bg-superficie px-2.5 text-xs text-tinta focus:border-naranjo/50 focus:outline-none";

/**
 * La lista de Productos con una línea de filtros arriba: buscar (nombre, SKU o marca), categoría,
 * bodega donde tiene stock, tipo, estado y stock. Filtra en el navegador, mientras se escribe.
 */
export default function TablaDeProductos({
  productos,
  categorias,
  unidades,
  ubicaciones,
  miniaturas,
  bodegas,
  bodegasPorProducto,
  arrendados = {},
  archivados,
  nuevo,
  nuevoMovil,
}: {
  productos: ProductoConStock[];
  categorias: { id: string; nombre: string }[];
  unidades: Record<string, string>;
  ubicaciones: Record<string, string>;
  miniaturas: Record<string, string>;
  bodegas: { id: string; nombre: string }[];
  bodegasPorProducto: Record<string, string[]>;
  /** Productos arrendados ahora: id → detalle (cotización y cliente) para el tooltip. */
  arrendados?: Record<string, string>;
  /** Cuántos productos archivados hay (para el enlace). */
  archivados: number;
  /** El botón «Nuevo producto» (lo arma la página, que tiene los catálogos). */
  nuevo: React.ReactNode;
  /** El mismo botón, a lo ancho, para el celular. */
  nuevoMovil?: React.ReactNode;
}) {
  const [q, setQ] = useState("");
  const [categoria, setCategoria] = useState("");
  const [bodega, setBodega] = useState("");
  const [tipo, setTipo] = useState("");
  const [estado, setEstado] = useState("");
  const [arriendo, setArriendo] = useState("");
  const [stock, setStock] = useState("");
  const [masFiltros, setMasFiltros] = useState(false);
  const [orden, setOrden] = useState<Orden>({ col: "nombre", asc: true });
  const nombreCat = useMemo(() => new Map(categorias.map((c) => [c.id, c.nombre])), [categorias]);

  const visibles = useMemo(() => {
    const texto = q.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return productos.filter((p) => {
      if (texto && !`${p.nombre} ${p.sku ?? ""} ${p.marca ?? ""}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(texto)) return false;
      if (categoria && p.categoriaId !== categoria) return false;
      if (bodega && !(bodegasPorProducto[p.id] ?? []).includes(bodega)) return false;
      if (tipo && p.tipo !== tipo) return false;
      if (estado && p.estadoOperativo !== estado) return false;
      if (arriendo === "arrendado" && arrendados[p.id] === undefined) return false;
      if (stock === "con" && !(p.aMano > 0)) return false;
      if (stock === "sin" && p.aMano > 0) return false;
      if (stock === "sin-costo" && !(p.aMano > 0 && !(Number(p.costo) > 0))) return false;
      return true;
    });
  }, [productos, q, categoria, bodega, tipo, estado, arriendo, arrendados, stock, bodegasPorProducto]);

  // Ordenar: clic en el encabezado; otro clic invierte el sentido.
  const ordenados = useMemo(() => {
    const texto = (p: ProductoConStock): string =>
      orden.col === "categoria" ? (p.categoriaId ? nombreCat.get(p.categoriaId) ?? "" : "") : orden.col === "tipo" ? ETIQUETA_TIPO_PRODUCTO[p.tipo] : orden.col === "estado" ? p.estadoOperativo ?? "" : p.nombre;
    const numero = (p: ProductoConStock): number => Number(p[orden.col as "aMano" | "disponible" | "pronosticado" | "valor"]) || 0;
    const esNumero = COLUMNAS_NUMERICAS.includes(orden.col);
    const lista = [...visibles].sort((a, b) => {
      const r = esNumero ? numero(a) - numero(b) : texto(a).localeCompare(texto(b), "es", { sensitivity: "base" }) || a.nombre.localeCompare(b.nombre, "es");
      return orden.asc ? r : -r;
    });
    return lista;
  }, [visibles, orden, nombreCat]);
  // La página vale para estos filtros y este orden: si cambian, se vuelve a la primera.
  const firma = JSON.stringify([q, categoria, bodega, tipo, estado, arriendo, stock, orden]);
  const [pagina, setPaginaCon] = useState({ firma, n: 0 });
  const setPagina = (n: number) => setPaginaCon({ firma, n });
  const paginas = Math.max(1, Math.ceil(ordenados.length / POR_PAGINA));
  const pag = Math.min(pagina.firma === firma ? pagina.n : 0, paginas - 1);
  const enPagina = ordenados.slice(pag * POR_PAGINA, (pag + 1) * POR_PAGINA);
  const ordenarPor = (col: Columna) => setOrden((o) => (o.col === col ? { col, asc: !o.asc } : { col, asc: !COLUMNAS_NUMERICAS.includes(col) }));
  const enc = { orden, ordenarPor };

  const hayFiltros = Boolean(q || categoria || bodega || tipo || estado || arriendo || stock);
  const limpiar = () => {
    setQ(""); setCategoria(""); setBodega(""); setTipo(""); setEstado(""); setArriendo(""); setStock("");
  };

  // Celular: chips de stock y arriendo en una fila; categoría, bodega, tipo y estado en «Opciones».
  const chip = (activo: boolean, texto: string, alTocar: () => void, cantidad?: number) => (
    <button
      type="button"
      onClick={alTocar}
      aria-pressed={activo}
      className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition ${activo ? "bg-tinta text-crema" : "bg-tinta/[0.06] text-tinta/75"}`}
    >
      {texto}
      {cantidad ? <span className={`rounded-full px-1.5 text-[11px] ${activo ? "bg-crema/20" : "bg-naranjo text-white"}`}>{cantidad}</span> : null}
    </button>
  );
  const filtrosAvanzados = [categoria, bodega, tipo, estado].filter(Boolean).length;

  return (
    <div className="space-y-3">
      {/* ── Celular: una acción, un buscador, chips y la lista ── */}
      <div className="space-y-3 lg:hidden">
        <div className="flex items-center gap-2">
          {nuevoMovil}
          <MenuOpciones className="shrink-0" texto={filtrosAvanzados ? `Opciones (${filtrosAvanzados})` : "Opciones"}>
            <div data-quedar className="space-y-2 px-1 pb-2">
              <select value={categoria} onChange={(e) => setCategoria(e.target.value)} className={`${SELECT} w-full`} aria-label="Categoría">
                <option value="">Todas las categorías</option>
                {[...categorias].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
              {bodegas.length > 1 && (
                <select value={bodega} onChange={(e) => setBodega(e.target.value)} className={`${SELECT} w-full`} aria-label="Bodega">
                  <option value="">Todas las bodegas</option>
                  {bodegas.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
                </select>
              )}
              <select value={tipo} onChange={(e) => setTipo(e.target.value)} className={`${SELECT} w-full`} aria-label="Tipo">
                <option value="">Todos los tipos</option>
                {Object.entries(ETIQUETA_TIPO_PRODUCTO).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
              <select value={estado} onChange={(e) => setEstado(e.target.value)} className={`${SELECT} w-full`} aria-label="Estado">
                <option value="">Operativos y no operativos</option>
                <option value="operativo">Operativo</option>
                <option value="no_operativo">No operativo</option>
              </select>
              <select value={stock === "sin-costo" ? stock : ""} onChange={(e) => setStock(e.target.value)} className={`${SELECT} w-full`} aria-label="Costo">
                <option value="">Cualquier costo</option>
                <option value="sin-costo">Con stock y costo $0</option>
              </select>
            </div>
            {hayFiltros && (
              <button type="button" onClick={limpiar} className={`${OPCION_MOVIL} text-naranjo`}>
                <IconX size={18} /> Limpiar filtros
              </button>
            )}
            <Link href="/inventario/productos/archivados" className={OPCION_MOVIL}>
              <IconArchive size={18} className="text-gris" /> Archivados{archivados > 0 ? ` (${archivados})` : ""}
            </Link>
          </MenuOpciones>
        </div>
        <label className="relative block">
          <span className="sr-only">Buscar productos</span>
          <IconSearch size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gris" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar nombre, SKU o marca"
            className="min-h-12 w-full rounded-xl border border-borde bg-superficie pl-11 pr-3 text-base text-tinta outline-none placeholder:text-gris-suave focus:border-naranjo/60 focus:ring-4 focus:ring-naranjo/10"
          />
        </label>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {chip(!stock && !arriendo, "Todos", () => { setStock(""); setArriendo(""); })}
          {chip(stock === "con", "Con stock", () => setStock(stock === "con" ? "" : "con"))}
          {chip(stock === "sin", "Sin stock", () => setStock(stock === "sin" ? "" : "sin"))}
          {chip(arriendo === "arrendado", "Arrendados", () => setArriendo(arriendo === "arrendado" ? "" : "arrendado"), Object.keys(arrendados).length)}
        </div>
        <p className="text-xs text-gris">
          {hayFiltros ? `${visibles.length} de ${productos.length}` : productos.length} {productos.length === 1 ? "producto" : "productos"}
        </p>
      </div>

      {/* Una sola cartilla: arriba el título, cuántos hay y las acciones; abajo buscar y filtrar.
          Lo que se usa menos (tipo y estado) queda en «Más filtros». */}
      <div className={`${TARJETA} divide-y divide-borde/70 max-lg:hidden`}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-2">
          <h1 className="text-sm font-bold text-tinta">Productos</h1>
          <span className="text-xs text-gris">
            {hayFiltros ? `${visibles.length} de ${productos.length}` : productos.length} {productos.length === 1 ? "producto" : "productos"}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <Link href="/inventario/productos/archivados" className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 max-lg:min-h-11 text-xs font-semibold text-gris transition hover:bg-tinta/[0.04] hover:text-tinta">
              <IconArchive size={14} /> Archivados{archivados > 0 ? ` (${archivados})` : ""}
            </Link>
            {nuevo}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 px-3.5 py-2">
          <label className="relative min-w-[12rem] flex-1 max-lg:basis-full sm:max-w-xs">
            <span className="sr-only">Buscar productos</span>
            <IconSearch size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gris" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, SKU o marca…" className={`${SELECT} w-full pl-8`} />
          </label>
          <select value={categoria} onChange={(e) => setCategoria(e.target.value)} className={SELECT} aria-label="Categoría">
            <option value="">Categoría</option>
            {[...categorias].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
          {bodegas.length > 1 && (
            <select value={bodega} onChange={(e) => setBodega(e.target.value)} className={SELECT} aria-label="Bodega">
              <option value="">Bodega</option>
              {bodegas.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
            </select>
          )}
          <select value={stock} onChange={(e) => setStock(e.target.value)} className={SELECT} aria-label="Stock">
            <option value="">Stock</option>
            <option value="con">Con stock</option>
            <option value="sin">Sin stock</option>
            <option value="sin-costo">Con stock y costo $0</option>
          </select>
          <button
            type="button"
            aria-pressed={arriendo === "arrendado"}
            onClick={() => setArriendo(arriendo === "arrendado" ? "" : "arrendado")}
            className={`inline-flex h-8 max-lg:h-11 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition ${arriendo === "arrendado" ? "border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300" : "border-borde text-gris hover:border-amber-500/50 hover:text-tinta"}`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            Arrendados ({Object.keys(arrendados).length})
          </button>
          {masFiltros || tipo || estado ? (
            <>
              <select value={tipo} onChange={(e) => setTipo(e.target.value)} className={SELECT} aria-label="Tipo">
                <option value="">Tipo</option>
                {Object.entries(ETIQUETA_TIPO_PRODUCTO).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
              <select value={estado} onChange={(e) => setEstado(e.target.value)} className={SELECT} aria-label="Estado">
                <option value="">Estado</option>
                <option value="operativo">Operativo</option>
                <option value="no_operativo">No operativo</option>
              </select>
            </>
          ) : (
            <button type="button" onClick={() => setMasFiltros(true)} className="rounded-lg px-2 py-1.5 max-lg:min-h-11 text-xs font-semibold text-gris transition hover:bg-tinta/[0.04] hover:text-tinta">
              Más filtros
            </button>
          )}
          {hayFiltros && (
            <button type="button" onClick={limpiar} className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-naranjo hover:bg-naranjo/10">
              <IconX size={13} /> Limpiar
            </button>
          )}
        </div>
      </div>

      {visibles.length === 0 ? (
        <div className={`${TARJETA} p-8 text-center text-sm text-gris`}>Ningún producto coincide con los filtros.</div>
      ) : (
        <div className={`${TARJETA} overflow-hidden max-lg:border-0 max-lg:bg-transparent max-lg:shadow-none`}>
          {/* Celular: una tarjeta por producto: nombre y stock; abajo SKU o categoría; el aviso, en una palabra. */}
          <ListaMovil>
            {enPagina.map((p) => {
              const cat = p.categoriaId ? nombreCat.get(p.categoriaId) ?? null : null;
              const aviso = avisoMovil(p, arrendados[p.id] !== undefined);
              return (
                <TarjetaMovil
                  key={p.id}
                  href={`/inventario/productos/${p.id}`}
                  titulo={p.nombre}
                  derecha={
                    <span className={p.tipo !== "servicio" && p.aMano <= 0 ? "text-gris" : ""}>
                      {p.tipo === "servicio" ? "—" : `${formatearCantidad(p.aMano)} ${unidades[p.unidadId ?? ""] ?? ""}`}
                    </span>
                  }
                  estado={aviso}
                  meta={[p.sku, cat].filter(Boolean).join(" · ") || "sin SKU"}
                />
              );
            })}
          </ListaMovil>
          <div className={`${TABLA_ESCRITORIO} overflow-x-auto`}>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-borde text-left text-[11px] font-semibold uppercase tracking-wide text-gris">
                  <th className="w-12 px-3 py-2 text-right max-sm:hidden" scope="col" title="Número en el listado">N°</th>
                  <Encabezado {...enc} col="nombre">Producto</Encabezado>
                  <Encabezado {...enc} col="categoria">Categoría</Encabezado>
                  <Encabezado {...enc} col="tipo" className="max-[1500px]:hidden">Tipo</Encabezado>
                  <Encabezado {...enc} col="estado">Estado</Encabezado>
                  <Encabezado {...enc} col="aMano" derecha>A mano</Encabezado>
                  <Encabezado {...enc} col="disponible" derecha>Disponible</Encabezado>
                  <Encabezado {...enc} col="pronosticado" derecha className="max-[1500px]:hidden" title="A mano + lo que llega - lo que sale en operaciones pendientes">Pronosticado</Encabezado>
                  <Encabezado {...enc} col="valor" derecha>Valor</Encabezado>
                  <th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borde">
                {enPagina.map((p, i) => (
                  <tr key={p.id} className="group transition hover:bg-tinta/[0.02]">
                    <td className="px-3 py-1.5 text-right text-xs tabular-nums text-gris-suave max-sm:hidden">{pag * POR_PAGINA + i + 1}</td>
                    <td className="min-w-[13rem] px-3 py-1.5">
                      <Link href={`/inventario/productos/${p.id}`} className="flex items-center gap-2.5">
                        <FichaProducto chica nombre={p.nombre} categoria={p.categoriaId ? nombreCat.get(p.categoriaId) ?? null : null} foto={miniaturas[p.id]} />
                        <span className="min-w-0">
                        <span className="line-clamp-2 font-semibold text-tinta group-hover:text-naranjo" title={p.nombre}>{p.nombre}</span>
                        <span className="block truncate text-xs text-gris">
                          {p.sku ? <span className="font-mono">{p.sku}</span> : "sin SKU"}
                          {p.marca ? ` · ${p.marca}` : ""}
                          {p.seguimiento !== "ninguno" ? ` · ${ETIQUETA_SEGUIMIENTO[p.seguimiento]}` : ""}
                          {p.ubicacionId && ubicaciones[p.ubicacionId] ? ` · ${ubicaciones[p.ubicacionId]}` : ""}
                        </span>
                        <Avisos producto={p} />
                        </span>
                      </Link>
                    </td>
                    <td className="px-3 py-1.5">
                      {p.categoriaId && nombreCat.get(p.categoriaId) ? (
                        <span title={nombreCat.get(p.categoriaId)} className={`inline-block max-w-[11rem] truncate whitespace-nowrap rounded-full px-2 py-0.5 align-middle text-[11px] font-semibold ${tonoDeTexto(nombreCat.get(p.categoriaId)!)}`}>{nombreCat.get(p.categoriaId)}</span>
                      ) : (
                        <span className="text-gris-suave">—</span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-gris max-[1500px]:hidden">{ETIQUETA_TIPO_PRODUCTO[p.tipo]}</td>
                    <td className="px-3 py-1.5"><span className="flex flex-wrap items-center gap-1"><ChipEstadoOperativo estado={p.estadoOperativo} />{arrendados[p.id] !== undefined && <ChipArrendado lineas={arrendados[p.id].split("\n")} />}</span></td>
                    <td className="px-3 py-1.5 text-right font-semibold tabular-nums text-tinta">
                      {p.tipo === "servicio" ? "—" : `${formatearCantidad(p.aMano)} ${unidades[p.unidadId ?? ""] ?? ""}`}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-gris">
                      {p.tipo === "servicio" ? "—" : formatearCantidad(p.disponible)}
                    </td>
                    <td
                      className={`max-[1500px]:hidden px-3 py-1.5 text-right tabular-nums ${p.pronosticado < 0 ? "font-semibold text-rose-600" : "text-gris"}`}
                      title={p.tipo === "servicio" ? undefined : `+${formatearCantidad(p.entrante)} entrante · −${formatearCantidad(p.saliente)} saliente`}
                    >
                      {p.tipo === "servicio" ? "—" : formatearCantidad(p.pronosticado)}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-gris">{formatearMonto(p.valor)}</td>
                    <td className="px-3 py-1.5 text-right">
                      <Link href={`/inventario/productos/${p.id}`} className="inline-grid h-7 w-7 place-items-center rounded-lg text-gris-suave transition group-hover:text-cian">
                        <IconChevronRight size={18} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-borde px-3.5 py-2 text-xs text-gris max-lg:mt-2 max-lg:border-0 max-lg:px-0">
            <span>
              Mostrando <b className="text-tinta">{pag * POR_PAGINA + 1}–{Math.min((pag + 1) * POR_PAGINA, ordenados.length)}</b> de <b className="text-tinta">{ordenados.length}</b> {ordenados.length === 1 ? "producto" : "productos"}
              {hayFiltros ? <> · {productos.length} en total</> : null}
            </span>
            {paginas > 1 && (
              <span className="flex items-center gap-1">
                <button type="button" onClick={() => setPagina(pag - 1)} disabled={pag === 0} className="inline-grid h-8 w-8 max-lg:h-11 max-lg:w-11 place-items-center rounded-lg transition hover:bg-tinta/[0.05] disabled:opacity-30" aria-label="Página anterior">
                  <IconChevronLeft size={16} />
                </button>
                <span className="px-1 font-semibold text-tinta">Página {pag + 1} de {paginas}</span>
                <button type="button" onClick={() => setPagina(pag + 1)} disabled={pag >= paginas - 1} className="inline-grid h-8 w-8 max-lg:h-11 max-lg:w-11 place-items-center rounded-lg transition hover:bg-tinta/[0.05] disabled:opacity-30" aria-label="Página siguiente">
                  <IconChevronRight size={16} />
                </button>
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Celular: el aviso más importante del producto, como una palabra con color (o nada). */
function avisoMovil(p: ProductoConStock, arrendado: boolean): React.ReactNode {
  const dias = diasHasta(p.fechaVencimiento);
  const cert = estadoCertificado(p);
  if (p.estadoOperativo === "no_operativo") return <span className="text-rose-700 dark:text-rose-300">No operativo</span>;
  if (dias !== null && dias < 0) return <span className="text-rose-700 dark:text-rose-300">Vencido</span>;
  if (cert === "falta" || cert === "vencido") return <span className="text-rose-700 dark:text-rose-300">{cert === "falta" ? "Sin certificado" : "Cert. vencido"}</span>;
  if (arrendado) return <span className="text-amber-700 dark:text-amber-300">Arrendado</span>;
  if (dias !== null && dias <= 30) return <span className="text-amber-700 dark:text-amber-300">Vence en {dias} d</span>;
  if (cert === "por_vencer" || cert === "sin_fecha") return <span className="text-amber-700 dark:text-amber-300">Revisar cert.</span>;
  return null;
}

/** Certificado faltante o vencido y vencimiento del producto, como etiquetas bajo el nombre. */
function Avisos({ producto: p }: { producto: Parameters<typeof estadoCertificado>[0] & { fechaVencimiento: string | null } }) {
  const cert = ETIQUETA_CERTIFICADO[estadoCertificado(p)];
  const dias = diasHasta(p.fechaVencimiento);
  const venc =
    dias === null ? null : dias < 0 ? { texto: "Producto vencido", tono: "bg-rose-500/10 text-rose-600" } : dias <= 30 ? { texto: `Vence en ${dias} d`, tono: "bg-amber-500/10 text-amber-700" } : null;
  if (!cert && !venc) return null;
  return (
    <span className="mt-0.5 flex flex-wrap gap-1">
      {cert && <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${cert.tono}`}>{cert.texto}</span>}
      {venc && <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${venc.tono}`}>{venc.texto}</span>}
    </span>
  );
}
