import FormularioProducto from "@/components/inventario/FormularioProducto";
import { arriendosPorProducto } from "@/lib/fin/arriendos";
import { textoArriendo, type ArriendoVigente } from "@/lib/fin/arriendos-modelo";
import TablaDeProductos from "@/components/inventario/TablaDeProductos";
import { bodegasConStockPorProducto, contarProductosArchivados, listarAlmacenes, listarCategorias, listarProductosConStock, listarUbicaciones, listarUnidades, miniaturasDeProductos } from "@/lib/inventario";
import { TARJETA } from "@/lib/estilos";
import { BOTON_MOVIL } from "@/components/movil/piezas";

export const dynamic = "force-dynamic";

export default async function ProductosPage() {
  const [productos, categorias, unidades, ubicaciones, miniaturas, archivados, almacenes, bodegasPorProducto, arriendos] = await Promise.all([
    listarProductosConStock(),
    listarCategorias(),
    listarUnidades(),
    listarUbicaciones(),
    miniaturasDeProductos(),
    contarProductosArchivados(),
    listarAlmacenes(),
    bodegasConStockPorProducto(),
    // Si la lectura de arriendos falla, la lista igual se muestra (sin la marca).
    arriendosPorProducto().catch(() => new Map<string, ArriendoVigente[]>()),
  ]);
  const arrendados = Object.fromEntries([...arriendos].map(([id, lista]) => [id, lista.map((a) => textoArriendo(a)).join("\n")]));

  return (
    <div className="space-y-3">
      {productos.length === 0 ? (
        <div className={`${TARJETA} p-10 text-center`}>
          <p className="text-sm text-gris">Todavía no hay productos. Crea el primero:</p>
          <div className="mt-3 flex justify-center"><FormularioProducto categorias={categorias} unidades={unidades} ubicaciones={ubicaciones} /></div>
        </div>
      ) : (
        <TablaDeProductos
          productos={productos}
          archivados={archivados}
          nuevo={<FormularioProducto categorias={categorias} unidades={unidades} ubicaciones={ubicaciones} chico />}
          nuevoMovil={<FormularioProducto categorias={categorias} unidades={unidades} ubicaciones={ubicaciones} claseBoton={`${BOTON_MOVIL} flex-1`} />}
          categorias={categorias.map((c) => ({ id: c.id, nombre: c.nombre }))}
          unidades={Object.fromEntries(unidades.map((u) => [u.id, u.abreviacion]))}
          ubicaciones={Object.fromEntries(ubicaciones.map((u) => [u.id, u.nombre]))}
          miniaturas={Object.fromEntries(miniaturas)}
          bodegas={almacenes.map((a) => ({ id: a.id, nombre: a.nombre }))}
          bodegasPorProducto={Object.fromEntries(bodegasPorProducto)}
          arrendados={arrendados}
        />
      )}
    </div>
  );
}
