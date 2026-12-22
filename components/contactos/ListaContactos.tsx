import Link from "next/link";
import { IconChevronRight, IconSearch, IconUsers } from "@tabler/icons-react";
import FormularioContacto from "@/components/contactos/FormularioContacto";
import { Avatar, CAMPO_C, ChipsRol, EstadoFactura, HOJA, ICONO, IconoTile, Rut, type TonoIcono } from "@/components/contactos/Visual";
import {
  ETIQUETA_FILTRO,
  coincideBusqueda,
  esFiltro,
  faltantesParaFacturar,
  pasaFiltro,
  type Contacto,
  type FiltroContactos,
} from "@/lib/contactos-modelo";
import { BOTON_MOVIL, ChipsMovil, FilaPendiente, ListaMovil, TarjetaMovil } from "@/components/movil/piezas";
import { formatearRut } from "@/lib/contratos/rut";

const FILTROS: FiltroContactos[] = ["todos", "clientes", "proveedores", "por_completar", "archivados"];

/**
 * La lista de contactos con su resumen, filtros y búsqueda. Recibe los datos ya leídos: la página
 * los trae de Supabase (y una prueba puede dibujarla con datos de relleno).
 */
export default function ListaContactos({
  todos,
  ver,
  q,
  repetidos = 0,
}: {
  todos: (Contacto & { personas: number })[];
  ver?: string;
  q?: string;
  /** Cuántos pares de contactos parecen el mismo (lib/contactos-duplicados.ts). */
  repetidos?: number;
}) {
  const filtro: FiltroContactos = esFiltro(ver) ? ver : "todos";
  const contactos = todos.filter((c) => pasaFiltro(c, filtro) && coincideBusqueda(c, q ?? ""));
  const activos = todos.filter((c) => c.activo);
  const url = (f: FiltroContactos) => {
    const p = new URLSearchParams();
    if (f !== "todos") p.set("ver", f);
    if (q) p.set("q", q);
    const s = p.toString();
    return s ? `/finanzas/contactos?${s}` : "/finanzas/contactos";
  };

  const mandantes = activos.filter((c) => c.esMandante).map((c) => ({ id: c.id, razonSocial: c.razonSocial, rut: c.rut, esMandante: true, sigla: c.sigla }));
  const empresas = activos.filter((c) => c.tipoPersona === "empresa").map((c) => ({ id: c.id, razonSocial: c.razonSocial, rut: c.rut, esMandante: c.esMandante, sigla: c.sigla }));
  // Solo cuántos hay: cada cifra lleva al filtro correspondiente.
  const cifras = [
    { etiqueta: "Contactos", detalle: "en la libreta", Icono: ICONO.contactos, tono: "azul" as TonoIcono, valor: activos.length, f: "todos" as const },
    { etiqueta: "Clientes", detalle: "les facturamos", Icono: ICONO.clientes, tono: "verde" as TonoIcono, valor: activos.filter((c) => c.esCliente).length, f: "clientes" as const },
    { etiqueta: "Proveedores", detalle: "nos facturan", Icono: ICONO.proveedores, tono: "ambar" as TonoIcono, valor: activos.filter((c) => c.esProveedor).length, f: "proveedores" as const },
  ];

  const porCompletar = todos.filter((c) => pasaFiltro(c, "por_completar")).length;
  const rol = (c: Contacto) => (c.esCliente && c.esProveedor ? "Cliente y proveedor" : c.esCliente ? "Cliente" : c.esProveedor ? "Proveedor" : null);

  return (
    <>
    {/* ── Celular: lo que falta, UNA acción, un buscador, los filtros en chips y una tarjeta por contacto ── */}
    <div className="space-y-4 lg:hidden">
      {porCompletar > 0 && filtro !== "por_completar" && (
        <FilaPendiente cantidad={porCompletar} texto={porCompletar === 1 ? "contacto sin datos para facturar" : "contactos sin datos para facturar"} href={url("por_completar")} />
      )}
      {repetidos > 0 && <FilaPendiente cantidad={repetidos} texto={repetidos === 1 ? "contacto parece repetido" : "contactos parecen repetidos"} href="/finanzas/contactos/duplicados" />}
      <FormularioContacto empresas={empresas} mandantes={mandantes} claseBoton={BOTON_MOVIL} />
      <form className="relative" role="search">
        {filtro !== "todos" && <input type="hidden" name="ver" value={filtro} />}
        <IconSearch size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gris" />
        <input name="q" type="search" defaultValue={q ?? ""} placeholder="Buscar por nombre o RUT" className={`${CAMPO_C} min-h-12 rounded-xl pl-10 text-[15px]`} aria-label="Buscar contactos" />
      </form>
      <ChipsMovil
        opciones={FILTROS.map((f) => ({
          href: url(f),
          texto: f === "por_completar" ? "Incompletos" : ETIQUETA_FILTRO[f],
          activo: filtro === f,
          cantidad: f === "por_completar" ? porCompletar : undefined,
        }))}
      />
      <ListaMovil vacio={todos.length === 0 ? "Todavía no hay contactos." : "Ningún contacto con ese filtro."}>
        {contactos.map((c) => {
          const incompleto = faltantesParaFacturar(c).some((f) => f.bloquea);
          return (
            <TarjetaMovil
              key={c.id}
              href={`/finanzas/contactos/${c.id}`}
              titulo={c.razonSocial}
              apagada={!c.activo}
              estado={!c.activo ? <span className="text-gris">Archivado</span> : incompleto ? <span className="text-aviso">Faltan datos</span> : <span className="text-ok">Listo</span>}
              meta={[c.rut ? formatearRut(c.rut) : "Sin RUT", rol(c)].filter(Boolean).join(" · ")}
            />
          );
        })}
      </ListaMovil>
    </div>

    {/* ── Pantalla grande: sin cambios ── */}
    <div className="space-y-3 max-lg:hidden">
      {/* ── Resumen: una tarjeta clara que ocupa todo el ancho y se apila bien en el celular ── */}
      <section className={`${HOJA} grid w-full grid-cols-3 gap-1.5 p-1.5`} aria-label="Resumen de la libreta">
        {cifras.map((m) => (
          <Link
            key={m.etiqueta}
            href={url(m.f)}
            aria-current={filtro === m.f ? "true" : undefined}
            className={`group flex min-w-0 flex-col items-start gap-2 rounded-[18px] px-3 py-3 transition hover:bg-tinta/[0.04] active:scale-[0.99] sm:flex-row sm:items-center sm:gap-3.5 sm:px-5 ${filtro === m.f ? "bg-tinta/[0.05]" : ""}`}
          >
            <IconoTile Icono={m.Icono} tono={m.tono} tamano="grande" />
            <span className="min-w-0">
              <span className="block font-condensed text-[28px] font-bold leading-none tabular-nums text-tinta transition group-hover:text-naranjo sm:text-4xl">
                {m.valor.toLocaleString("es-CL")}
              </span>
              <span className="mt-1 block truncate text-xs font-semibold text-gris">
                {m.etiqueta}
                <span className="hidden font-normal text-gris-suave lg:inline"> · {m.detalle}</span>
              </span>
            </span>
          </Link>
        ))}
      </section>

      {repetidos > 0 && (
        <Link href="/finanzas/contactos/duplicados" className="flex items-center gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-4 py-2.5 text-sm text-tinta transition hover:border-amber-500/50 max-lg:hidden">
          <span className="font-semibold">{repetidos} {repetidos === 1 ? "contacto parece repetido" : "contactos parecen repetidos"}</span>
          <span className="text-gris">· revísalos y fusiónalos</span>
          <IconChevronRight size={16} className="ml-auto text-gris" />
        </Link>
      )}

      {/* ── Buscador a la izquierda, filtros al medio, nuevo contacto a la derecha ── */}
      <div className="flex flex-wrap items-center gap-2.5">
        <form className="relative w-full sm:w-72" role="search">
          {filtro !== "todos" && <input type="hidden" name="ver" value={filtro} />}
          <IconSearch size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gris" />
          <input name="q" defaultValue={q ?? ""} placeholder="RUT, razón social, giro o comuna…" className={`${CAMPO_C} rounded-full pl-9`} aria-label="Buscar contactos" />
        </form>
        {/* En el celular, los filtros en una sola fila que se desliza. */}
        <div className="flex flex-wrap gap-1.5 max-lg:-mx-1 max-lg:w-[calc(100%+0.5rem)] max-lg:flex-nowrap max-lg:overflow-x-auto max-lg:px-1 max-lg:[scrollbar-width:none]">
          {FILTROS.map((f) => (
            <Link
              key={f}
              href={url(f)}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition max-lg:py-2 ${filtro === f ? "bg-tinta text-superficie" : "bg-tinta/[0.05] text-gris hover:bg-tinta/[0.09] hover:text-tinta"}`}
            >
              {ETIQUETA_FILTRO[f]} <span className="opacity-60">{todos.filter((c) => pasaFiltro(c, f)).length}</span>
            </Link>
          ))}
        </div>
        <div className="ml-auto">
          <FormularioContacto empresas={empresas} mandantes={mandantes} />
        </div>
      </div>

      {contactos.length === 0 ? (
        <div className={`${HOJA} p-10 text-center text-sm text-gris`}>
          {todos.length === 0
            ? "Todavía no hay contactos. Crea el primero con «Nuevo contacto»."
            : "Ningún contacto coincide con la búsqueda."}
        </div>
      ) : (
        <>
        <div className={`${HOJA} overflow-hidden max-lg:hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-borde/60 bg-tinta/[0.02] text-left text-[11px] font-semibold uppercase tracking-wide text-gris">
                  <th className="px-4 py-2.5">Contacto</th>
                  <th className="hidden px-4 py-2.5 md:table-cell">Giro y comuna</th>
                  <th className="hidden px-4 py-2.5 sm:table-cell">Relación</th>
                  <th className="hidden px-4 py-2.5 sm:table-cell">Facturación</th>
                  <th className="px-4 py-2.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borde/60">
                {contactos.map((c) => (
                  <tr key={c.id} className={`group transition hover:bg-tinta/[0.025] ${c.activo ? "" : "opacity-60"}`}>
                    <td className="relative px-4 py-2">
                      <span className={`absolute inset-y-2 left-0 w-1 rounded-r-full ${faltantesParaFacturar(c).some((f) => f.bloquea) ? "bg-amber-400" : "bg-emerald-500"}`} />
                      <Link href={`/finanzas/contactos/${c.id}`} className="flex items-center gap-3">
                        <Avatar nombre={c.razonSocial} tipo={c.tipoPersona} />
                        <span className="min-w-0">
                          <span className="block max-w-[calc(100vw-10rem)] truncate font-semibold text-tinta group-hover:text-naranjo sm:max-w-[22rem]">{c.razonSocial}</span>
                          <span className="flex items-center gap-2">
                            <Rut rut={c.rut} />
                            {c.personas > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-[11px] text-gris-suave" title="Personas de contacto">
                                <IconUsers size={12} /> {c.personas}
                              </span>
                            )}
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td className="hidden px-4 py-2 md:table-cell">
                      <span className="block max-w-[18rem] truncate text-tinta">{c.giro ?? <span className="text-gris-suave">Sin giro</span>}</span>
                      <span className="block text-xs text-gris">{c.comuna ?? "Sin comuna"}</span>
                    </td>
                    <td className="hidden px-4 py-2 sm:table-cell"><ChipsRol cliente={c.esCliente} proveedor={c.esProveedor} factor={c.esFactor} /></td>
                    <td className="hidden px-4 py-2 sm:table-cell"><EstadoFactura faltantes={faltantesParaFacturar(c)} compacto /></td>
                    <td className="px-2 py-2 text-right sm:px-4">
                      <Link href={`/finanzas/contactos/${c.id}`} className="inline-grid h-9 w-9 place-items-center text-gris-suave group-hover:text-naranjo" aria-label={`Ver ficha de ${c.razonSocial}`}>
                        <IconChevronRight size={18} />
                      </Link>
                    </td>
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
