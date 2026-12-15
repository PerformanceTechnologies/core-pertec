import Link from "next/link";
import { IconMapPin, IconTrashX } from "@tabler/icons-react";
import IntroSeccion from "@/components/inventario/IntroSeccion";
import CreadorEntidad from "@/components/inventario/CreadorEntidad";
import { crearAlmacenAction, crearUbicacionAction } from "@/app/(protegido)/inventario/acciones";
import { listarAlmacenes, listarUbicaciones } from "@/lib/inventario";
import { contenidoDeMerma, idsMerma, veoMerma } from "@/lib/inventario-merma";
import { ETIQUETA_TIPO_UBICACION, formatearCantidad, formatearMonto, type TipoUbicacion } from "@/lib/inventario-modelo";
import { TARJETA } from "@/lib/estilos";
import { ListaMovil, PlegableMovil, TarjetaMovil } from "@/components/movil/piezas";
import { TituloMovil } from "@/components/inventario/Movil";

export const dynamic = "force-dynamic";

export default async function UbicacionesPage() {
  const [almacenes, ubicaciones, veo] = await Promise.all([listarAlmacenes(), listarUbicaciones(true), veoMerma()]);
  const [merma, hayMerma] = veo ? await Promise.all([contenidoDeMerma(), idsMerma().then((m) => m.ubicaciones.size > 0)]) : [[], false];
  const nombreAlmacen = new Map(almacenes.map((a) => [a.id, a.nombre]));

  const tipos = (Object.keys(ETIQUETA_TIPO_UBICACION) as TipoUbicacion[]).filter((t) => t !== "merma").map((t) => ({ valor: t, etiqueta: ETIQUETA_TIPO_UBICACION[t] }));
  const opcionesAlmacen = [{ valor: "", etiqueta: "— Sin almacén —" }, ...almacenes.map((a) => ({ valor: a.id, etiqueta: a.nombre }))];

  const internas = ubicaciones.filter((u) => u.tipo === "interna");
  const virtuales = ubicaciones.filter((u) => u.tipo !== "interna");
  const tarjetaUbicacion = (u: (typeof ubicaciones)[number]) => (
    <TarjetaMovil
      key={u.id}
      titulo={`${u.nombre}${u.esStockPrincipal ? " ★" : ""}`}
      meta={`${ETIQUETA_TIPO_UBICACION[u.tipo]}${u.almacenId && nombreAlmacen.get(u.almacenId) ? ` · ${nombreAlmacen.get(u.almacenId)}` : ""}`}
    />
  );

  return (
    <>
    {/* ── Celular: las bodegas y dónde se guarda; crear y lo virtual, plegado ── */}
    <div className="space-y-5 lg:hidden">
      <section className="space-y-2.5">
        <TituloMovil>Bodegas · {almacenes.length}</TituloMovil>
        <ListaMovil vacio="Sin bodegas.">
          {almacenes.map((a) => (
            <TarjetaMovil key={a.id} titulo={a.nombre} derecha={<span className="font-mono text-xs text-gris">{a.codigo}</span>} meta={`${internas.filter((u) => u.almacenId === a.id).length} ubicaciones`} />
          ))}
        </ListaMovil>
      </section>
      <section className="space-y-2.5">
        <TituloMovil>Dónde se guarda · {internas.length}</TituloMovil>
        <ListaMovil vacio="Sin ubicaciones internas.">{internas.map(tarjetaUbicacion)}</ListaMovil>
      </section>
      <div className="space-y-2.5">
        <PlegableMovil titulo="Nueva bodega">
          <CreadorEntidad
            accion={crearAlmacenAction}
            campos={[
              { name: "nombre", etiqueta: "Nombre", requerido: true, placeholder: "Bodega Norte" },
              { name: "codigo", etiqueta: "Código", requerido: true, placeholder: "BN" },
            ]}
            textoBoton="Crear bodega"
          />
        </PlegableMovil>
        <PlegableMovil titulo="Nueva ubicación">
          <CreadorEntidad
            accion={crearUbicacionAction}
            campos={[
              { name: "nombre", etiqueta: "Nombre", requerido: true, placeholder: "Estantería A" },
              { name: "codigo", etiqueta: "Código" },
              { name: "tipo", etiqueta: "Tipo", tipo: "select", opciones: tipos },
              { name: "almacenId", etiqueta: "Almacén", tipo: "select", opciones: opcionesAlmacen },
            ]}
            textoBoton="Crear ubicación"
          />
        </PlegableMovil>
        {virtuales.length > 0 && (
          <PlegableMovil titulo="Ubicaciones virtuales" resumen={String(virtuales.length)}>
            <ListaMovil>{virtuales.map(tarjetaUbicacion)}</ListaMovil>
          </PlegableMovil>
        )}
        {hayMerma && (
          <PlegableMovil titulo="Bodega MERMA" resumen={String(merma.length)}>
            <ListaMovil vacio="No hay productos en merma.">
              {merma.map((m) => (
                <TarjetaMovil key={m.productoId} href={`/inventario/productos/${m.productoId}`} titulo={m.nombre} derecha={formatearCantidad(m.cantidad)} meta={`${formatearMonto(m.valor)} al costo`} />
              ))}
            </ListaMovil>
            <Link href="/inventario/operaciones/nueva" className="mt-3 flex min-h-11 items-center justify-center text-sm font-semibold text-naranjo">Enviar a merma o devolver</Link>
          </PlegableMovil>
        )}
      </div>
    </div>

    <div className="space-y-6 max-lg:hidden">
      <IntroSeccion compacto
        Icono={IconMapPin}
        tono="bg-sky-500/10 text-sky-600"
        titulo="Bodegas y ubicaciones"
        bajada="Una bodega (almacén) agrupa ubicaciones. Las ubicaciones internas guardan stock; las virtuales son el otro lado de cada movimiento (proveedor, cliente, ajuste)."
      />
      {/* Bodega MERMA: solo para administradores de inventario. Lo que está aquí no cuenta en ninguna métrica. */}
      {hayMerma && (
        <section className={`${TARJETA} p-5 max-lg:p-4`}>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-tinta"><IconTrashX size={16} className="text-rose-600" /> Bodega MERMA</h2>
            <span className="text-xs text-gris max-lg:hidden">Solo la ven los administradores de inventario. Lo que está aquí no cuenta en el stock, la valorización ni los reportes.</span>
            <span className="ml-auto flex gap-3 text-xs font-semibold">
              <Link href="/inventario/operaciones/nueva" className="text-naranjo hover:underline max-lg:inline-flex max-lg:min-h-11 max-lg:items-center">Enviar a merma o devolver</Link>
            </span>
          </div>
          {merma.length === 0 ? (
            <p className="rounded-lg border border-borde px-4 py-3 text-sm text-gris">No hay productos en merma.</p>
          ) : (
            <>
            {/* Celular: una fila por producto, sin columnas. */}
            <ul className="divide-y divide-borde rounded-lg border border-borde lg:hidden">
              {merma.map((m) => (
                <li key={m.productoId}>
                  <Link href={`/inventario/productos/${m.productoId}`} className="flex min-h-11 items-start justify-between gap-3 px-3.5 py-2.5 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate text-tinta">{m.nombre}</span>
                      <span className="block text-xs text-gris">{m.sku ? `${m.sku} · ` : ""}{formatearMonto(m.valor)} al costo</span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-tinta">{formatearCantidad(m.cantidad)}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="overflow-hidden rounded-lg border border-borde max-lg:hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-borde bg-borde/30 text-left text-xs font-semibold uppercase tracking-wide text-gris">
                    <th className="px-4 py-2.5">Producto</th>
                    <th className="px-4 py-2.5 text-right">Cantidad</th>
                    <th className="px-4 py-2.5 text-right">Valor al costo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-borde">
                  {merma.map((m) => (
                    <tr key={m.productoId}>
                      <td className="px-4 py-2.5"><Link href={`/inventario/productos/${m.productoId}`} className="text-tinta hover:text-naranjo">{m.nombre}</Link>{m.sku && <span className="ml-1.5 font-mono text-xs text-gris">{m.sku}</span>}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatearCantidad(m.cantidad)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-gris">{formatearMonto(m.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </section>
      )}

      {/* Almacenes */}
      <section className={`${TARJETA} p-5 max-lg:p-4`}>
        <h2 className="mb-3 text-sm font-bold text-tinta">Almacenes (bodegas)</h2>
        <ul className="mb-4 divide-y divide-borde rounded-lg border border-borde">
          {almacenes.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="font-mono text-xs font-bold text-gris">{a.codigo}</span>
              <span className="text-tinta">{a.nombre}</span>
            </li>
          ))}
          {almacenes.length === 0 && <li className="px-4 py-3 text-sm text-gris">Sin almacenes.</li>}
        </ul>
        <CreadorEntidad
          accion={crearAlmacenAction}
          campos={[
            { name: "nombre", etiqueta: "Nombre", requerido: true, placeholder: "Bodega Norte" },
            { name: "codigo", etiqueta: "Código", requerido: true, placeholder: "BN" },
          ]}
          textoBoton="Crear almacén"
        />
      </section>

      {/* Ubicaciones */}
      <section className={`${TARJETA} p-5 max-lg:p-4`}>
        <h2 className="mb-1 text-sm font-bold text-tinta">Ubicaciones</h2>
        <p className="mb-3 text-xs text-gris max-lg:hidden">
          Las internas guardan stock propio. Las virtuales (proveedores, clientes, ajuste, tránsito) son la contraparte de cada movimiento.
        </p>
        {/* Celular: nombre a la izquierda, tipo y almacén debajo. */}
        <ul className="mb-4 divide-y divide-borde rounded-lg border border-borde lg:hidden">
          {ubicaciones.map((u) => (
            <li key={u.id} className="px-3.5 py-2.5 text-sm">
              <span className="block truncate text-tinta">{u.nombre}{u.esStockPrincipal ? " ★" : ""}</span>
              <span className="block text-xs text-gris">{ETIQUETA_TIPO_UBICACION[u.tipo]}{u.almacenId && nombreAlmacen.get(u.almacenId) ? ` · ${nombreAlmacen.get(u.almacenId)}` : ""}</span>
            </li>
          ))}
        </ul>
        <div className="mb-4 overflow-hidden rounded-lg border border-borde max-lg:hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-borde bg-borde/30 text-left text-xs font-semibold uppercase tracking-wide text-gris">
                <th className="px-4 py-2.5">Nombre</th>
                <th className="px-4 py-2.5">Tipo</th>
                <th className="px-4 py-2.5">Almacén</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borde">
              {ubicaciones.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-2.5 text-tinta">{u.nombre}{u.esStockPrincipal ? " ★" : ""}</td>
                  <td className="px-4 py-2.5 text-gris">{ETIQUETA_TIPO_UBICACION[u.tipo]}</td>
                  <td className="px-4 py-2.5 text-gris">{u.almacenId ? nombreAlmacen.get(u.almacenId) ?? "—" : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <CreadorEntidad
          accion={crearUbicacionAction}
          campos={[
            { name: "nombre", etiqueta: "Nombre", requerido: true, placeholder: "Estantería A" },
            { name: "codigo", etiqueta: "Código" },
            { name: "tipo", etiqueta: "Tipo", tipo: "select", opciones: tipos },
            { name: "almacenId", etiqueta: "Almacén", tipo: "select", opciones: opcionesAlmacen },
          ]}
          textoBoton="Crear ubicación"
        />
      </section>
    </div>
    </>
  );
}
