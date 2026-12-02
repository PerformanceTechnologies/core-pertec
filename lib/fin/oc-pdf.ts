import "server-only";
import { lanzarNavegador } from "@/lib/playwright-navegador";
import { htmlDeOc, pieDeOc, type DatosOc } from "./oc-documento";
import { imprimirAjustado } from "./cotizacion-impresion";

/**
 * La OC, impresa. Mismo mecanismo que la cotización: Chromium imprime el HTML.
 * `printBackground: true` es obligatorio: sin eso la barra de color de la empresa, el encabezado de la tabla y la barra del total salen en blanco.
 */
export async function ocAPdf(d: DatosOc): Promise<Buffer> {
  const browser = await lanzarNavegador();
  try {
    return await ocAPdfCon(browser, d);
  } finally {
    await browser.close();
  }
}

type Navegador = Awaited<ReturnType<typeof lanzarNavegador>>;

/**
 * Igual que ocAPdf, con un navegador ya abierto: para imprimir muchas OC seguidas (la importación desde Odoo).
 * Abrir y cerrar Chromium por cada una hace fallar la impresión después de unas pocas en el servidor.
 */
export async function ocAPdfCon(browser: Navegador, d: DatosOc): Promise<Buffer> {
  const page = await browser.newPage();
  try {
    return await ocAPdfEnPagina(page, d);
  } finally {
    await page.close().catch(() => {});
  }
}

type Pagina = Awaited<ReturnType<Navegador["newPage"]>>;

/**
 * Imprime en una página ya abierta, sin cerrarla. En el servidor Chromium corre en un solo proceso y cerrar la
 * página cierra el navegador entero, así que para imprimir muchas seguidas se reutiliza la misma página.
 */
export async function ocAPdfEnPagina(page: Pagina, d: DatosOc): Promise<Buffer> {
  // Cabe en una hoja si se puede; si no, sigue ordenada en la siguiente (ver cotizacion-impresion.ts).
  return (await imprimirAjustado(page, htmlDeOc(d), pieDeOc(d))).pdf;
}
