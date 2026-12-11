import "server-only";
import type { UsuarioConAcceso } from "./tipos";
import { pendientesDeCompras } from "./fin/oc-pendientes";
import { pendientesDeFinanzas } from "./fin/pendientes-flujos";
import { RUTA_COMPRAS } from "./fin/datos";

export interface PendienteInicio {
  clave: string;
  texto: string;
  cantidad: number;
  href: string;
}

/**
 * Lo que la persona tiene que resolver en la empresa activa, para «Requiere tu atención» del Inicio
 * en el celular. Es lo mismo que muestra la entrada de Finanzas y Mi Día (aprobaciones de compras y
 * los flujos donde está asignada), de lo más urgente (decidir) a lo operativo. Nunca falla: si algo
 * sale mal, devuelve vacío y el Inicio sigue.
 */
export async function pendientesDelInicio(usuario: UsuarioConAcceso): Promise<PendienteInicio[]> {
  const [compras, flujos] = await Promise.all([
    pendientesDeCompras(usuario).catch(() => null),
    pendientesDeFinanzas(usuario).catch(() => []),
  ]);
  const lista: PendienteInicio[] = [];
  if (compras) {
    if (compras.porAprobar.length) lista.push({ clave: "aprobar", texto: "Compras por aprobar", cantidad: compras.porAprobar.length, href: `${RUTA_COMPRAS}?ver=aprobar` });
    if (compras.porVisar.length) lista.push({ clave: "visar", texto: "Compras por visar", cantidad: compras.porVisar.length, href: `${RUTA_COMPRAS}?ver=visar` });
    if (compras.devueltas.length) lista.push({ clave: "devueltas", texto: "Tus solicitudes devueltas", cantidad: compras.devueltas.length, href: `${RUTA_COMPRAS}?ver=mias` });
  }
  lista.push(...(flujos.find((f) => f.esActiva)?.items ?? []));
  return lista;
}
