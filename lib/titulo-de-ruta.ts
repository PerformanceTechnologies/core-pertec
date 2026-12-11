// El título y el «volver» del encabezado del celular, sacados del mismo armado que el menú
// (armarMenu): así el nombre que se ve arriba es el mismo con que la persona llegó desde el menú.
// Sin "server-only": lo usa el encabezado (cliente).

import { SECCIONES_DE_MODULO, rutaDeModulo, type GrupoDelMenu } from "./menu-modelo";

/** Pantallas que no cuelgan de ningún módulo del menú. */
const FIJAS: Record<string, string> = {
  "/mi-dia": "Mi Día",
  "/muro": "Muro",
  "/mi-perfil": "Mi perfil",
  "/firma-correo": "Firma de correo",
  "/correo-empresa": "Correo de la empresa",
  "/proyectos": "Proyectos",
  "/finanzas": "Finanzas",
  "/finanzas/facturas-ih": "Facturas IH",
};

/** Lo de adentro de cada contrato (ver SeccionesDelContrato en BarraLateral). */
const DENTRO_DEL_CONTRATO: Record<string, string> = {
  dashboard: "Status general",
  acreditacion: "Acreditación personas",
  "acreditacion-vehiculos": "Acreditación vehículos",
  logistica: "Logística",
  "gastos-arranque": "Gastos de arranque",
  "repositorio-de-apoyo": "Repositorio de apoyo",
};

/**
 * Direcciones intermedias que NO son páginas (solo tienen hijos): el «volver» se las salta.
 * Ej.: /finanzas/ventas/hito/12 vuelve a /finanzas/ventas, no a /finanzas/ventas/hito.
 */
const NO_SON_PAGINA = [
  "/rendir-gastos/fondos",
  "/leads/cotizaciones",
  "/gestion-financiera/comercial/cotizaciones",
  "/finanzas/ventas/hito",
  "/finanzas/facturacion/documento",
  "/repositorio-legal/sociedades",
  "/modulos",
];

function quitarUltimo(ruta: string): string {
  const i = ruta.lastIndexOf("/");
  return i <= 0 ? "/" : ruta.slice(0, i);
}

/** A dónde lleva la flecha de volver: la pantalla de arriba en la jerarquía (no el historial). */
export function rutaDePadre(ruta: string): string {
  let padre = quitarUltimo(ruta);
  while (NO_SON_PAGINA.includes(padre)) padre = quitarUltimo(padre);
  return padre;
}

export function tituloDeRuta(
  rutaCruda: string,
  grupos: GrupoDelMenu[],
  contratos: { slug: string; nombre: string }[] = [],
): string {
  const ruta = decodeURIComponent(rutaCruda);
  if (ruta === "/") return "Inicio";
  if (FIJAS[ruta]) return FIJAS[ruta];

  // La portada de un módulo.
  for (const g of grupos) if (ruta === rutaDeModulo(g.slug)) return g.titulo;

  // Dentro de un contrato: su sección, o el nombre del contrato.
  const partes = ruta.split("/");
  if (partes[1] === "contratos" && partes[2]) {
    if (partes[2] === "nuevo") return "Nuevo contrato";
    const seccion = DENTRO_DEL_CONTRATO[partes[3] ?? ""];
    if (seccion) return seccion;
    return contratos.find((c) => c.slug === partes[2])?.nombre ?? "Contrato";
  }

  const pantalla = pantallaDelMenu(ruta, grupos);
  if (pantalla) return pantalla.titulo;

  // Último recurso: el último tramo de la dirección, legible.
  const ultimo = partes.filter(Boolean).pop() ?? "";
  return ultimo.charAt(0).toUpperCase() + ultimo.slice(1).replace(/-/g, " ");
}

/**
 * La pantalla del menú de la que cuelga una ruta (el prefijo más largo con nombre): para el título
 * y para «Volver a» del Inicio. Dentro de un contrato, el contrato.
 */
export function pantallaDelMenu(
  rutaCruda: string,
  grupos: GrupoDelMenu[],
  contratos: { slug: string; nombre: string }[] = [],
): { href: string; titulo: string } | null {
  const ruta = decodeURIComponent(rutaCruda);
  const partes = ruta.split("/");
  if (partes[1] === "contratos" && partes[2] && partes[2] !== "nuevo") {
    const c = contratos.find((x) => x.slug === partes[2]);
    return c ? { href: `/contratos/${c.slug}`, titulo: c.nombre } : null;
  }
  for (const g of grupos) if (ruta === rutaDeModulo(g.slug)) return { href: ruta, titulo: g.titulo };
  const conNombre: [string, string][] = Object.entries(FIJAS);
  for (const g of grupos) {
    for (const it of g.items) {
      if (it.tipo === "app" && it.app.tipo === "interna") conNombre.push([it.app.url, it.nombre]);
      else if (it.tipo === "enlace") conNombre.push([it.href, it.nombre]);
    }
  }
  for (const secciones of Object.values(SECCIONES_DE_MODULO)) {
    // La primera es la portada del submódulo: ya está con el nombre del submódulo.
    for (const s of secciones.slice(1)) conNombre.push([s.href, s.nombre]);
  }
  let mejor: [string, string] | null = null;
  for (const par of conNombre) {
    const [href] = par;
    if ((ruta === href || ruta.startsWith(`${href}/`)) && (!mejor || href.length > mejor[0].length)) mejor = par;
  }
  return mejor ? { href: mejor[0], titulo: mejor[1] } : null;
}
