import { redirect } from "next/navigation";

/** «Stock y bodegas» abre siempre en Productos. El Tablero vive en /inventario/tablero (botón junto al título). */
export default function InventarioPage() {
  redirect("/inventario/productos");
}
