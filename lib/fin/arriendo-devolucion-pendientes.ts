import "server-only";
import type { UsuarioConAcceso } from "@/lib/tipos";
import type { PendientesRG } from "@/lib/rendidor/pendientes";
import { devolucionesPorRecibir, esAdminDeInventario, RUTA_ARRIENDOS } from "./arriendo-devolucion-aviso";
import { etiquetaDevolucion } from "./arriendo-registros-modelo";

/**
 * Para Mi Día: las devoluciones de equipos en arriendo anunciadas, para los administradores de inventario (los mismos a
 * quienes les llega el aviso). Sin nada anunciado, o para cualquier otra persona, no devuelve nada.
 */
export async function devolucionesPendientes(usuario: UsuarioConAcceso): Promise<PendientesRG[]> {
  try {
    if (!(await esAdminDeInventario(usuario))) return [];
    const lista = await devolucionesPorRecibir();
    if (lista.length === 0) return [];
    return [{
      empresa: "Inventario",
      empresaSlug: "inventario",
      esActiva: true,
      items: lista.map((d) => ({
        clave: d.hitoId,
        texto: `${d.codigo}${d.cliente ? ` · ${d.cliente}` : ""}: ${d.dias < 0 ? "debía devolverse" : "se devuelve"} el ${d.fecha.split("-").reverse().join("-")}`,
        etiqueta: etiquetaDevolucion(d.dias).replace("atrasada ", "+").replace(" días", " d").replace(" día", " d").replace("en ", ""),
        cantidad: 1,
        href: RUTA_ARRIENDOS,
      })),
    }];
  } catch (e) {
    console.error("[inventario] No se pudieron leer las devoluciones por recibir:", e instanceof Error ? e.message : e);
    return [];
  }
}
