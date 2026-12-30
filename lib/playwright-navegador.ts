import "server-only";

// Lanza un navegador Chromium vía Playwright, adaptado al entorno — extraído
// de lib/sii-rcv.ts (primer consumidor) para reutilizarlo en cualquier otra
// tarea que necesite renderizar HTML o automatizar un sitio (ej. generación
// de PDF del Cotizador, ver lib/cotizador/eco-pdf.ts).
/**
 * Cada Chromium deja su perfil en /tmp (playwright_chromiumdev_profile-*, con hasta 32 MB de caché) y al cerrarlo
 * no siempre se borra. En una instancia que sigue viva entre pedidos, /tmp (512 MB) se llena y la impresión empieza
 * a fallar («Printing failed», «Target page … has been closed»). Se borran solo los de más de 5 minutos: un
 * navegador que esté imprimiendo ahora mismo (otro pedido en la misma instancia) no se toca.
 */
async function limpiarPerfilesViejos(edadMinimaMs = 5 * 60_000): Promise<void> {
  try {
    const { readdir, stat, rm } = await import("node:fs/promises");
    const limite = Date.now() - edadMinimaMs;
    for (const nombre of await readdir("/tmp")) {
      // Perfiles y archivos de memoria compartida que Chromium deja en /tmp (--disable-dev-shm-usage).
      if (!nombre.startsWith("playwright_chromiumdev_profile-") && !nombre.startsWith(".org.chromium.Chromium.")) continue;
      const ruta = `/tmp/${nombre}`;
      const info = await stat(ruta).catch(() => null);
      if (info && info.mtimeMs < limite) await rm(ruta, { recursive: true, force: true }).catch(() => {});
    }
  } catch {
    // Limpiar es un extra: si no se puede, se lanza igual.
  }
}

export async function lanzarNavegador() {
  if (process.env.VERCEL) {
    // @sparticuz/chromium-min solo extrae las librerias de sistema que le
    // faltan al runtime de Vercel (libnss3.so y otras, empaquetadas en
    // al2023.tar.br) si detecta que corre "en AWS Lambda" via esta variable
    // — Vercel no la setea sola, aunque su runtime este basado en Lambda.
    process.env.AWS_LAMBDA_JS_RUNTIME ??= "nodejs20.x";

    const chromium = (await import("@sparticuz/chromium-min")).default;
    const { chromium: playwrightChromium } = await import("playwright-core");
    await limpiarPerfilesViejos();
    const executablePath = await chromium.executablePath(
      process.env.CHROMIUM_PACK_URL ||
        "https://github.com/Sparticuz/chromium/releases/download/v131.0.1/chromium-v131.0.1-pack.tar"
    );
    return playwrightChromium.launch({
      args: chromium.args,
      executablePath,
      headless: true,
    });
  }
  // Desarrollo local: usa el paquete "playwright" completo (chromium ya
  // instalado via `npx playwright install chromium`).
  const { chromium: localChromium } = await import("playwright");
  return localChromium.launch({ headless: true });
}

async function espacioLibreTmpMb(): Promise<number | null> {
  try {
    const { statfs } = await import("node:fs/promises");
    const d = await statfs("/tmp");
    return Math.round((d.bavail * d.bsize) / 1024 / 1024);
  } catch {
    return null;
  }
}

/**
 * Abre un Chromium, ejecuta la tarea (imprimir un PDF) y lo cierra. Si el navegador se cae a medias
 * («Target page, context or browser has been closed»), limpia /tmp y reintenta UNA vez con otro navegador.
 * Deja en el log el espacio libre de /tmp para saber si esa es la causa.
 * Solo para tareas que se pueden repetir sin efectos (generar un PDF), no para automatizar sitios.
 */
export async function conNavegador<T>(tarea: (browser: Awaited<ReturnType<typeof lanzarNavegador>>) => Promise<T>): Promise<T> {
  for (let intento = 1; ; intento++) {
    let browser: Awaited<ReturnType<typeof lanzarNavegador>> | null = null;
    try {
      browser = await lanzarNavegador();
      return await tarea(browser);
    } catch (error) {
      const mensaje = error instanceof Error ? error.message : String(error);
      const caido = /has been closed|Target closed|crashed|Printing failed/i.test(mensaje);
      if (!caido || intento > 1) throw error;
      console.warn(`[pdf] Chromium se cayó (libre en /tmp: ${await espacioLibreTmpMb()} MB); se reintenta.`, mensaje);
      if (process.env.VERCEL) await limpiarPerfilesViejos(60_000);
    } finally {
      await browser?.close().catch(() => {});
    }
  }
}

// Varias paginas del sitio del SII (ej. mipeGesDocEmi.cgi, mipeAdminDocsEmi.cgi)
// disparan una redireccion de fondo poco despues de cargar (confirmado en
// vivo: terminan en "factura_sii.htm" o en si mismas otra vez, algo tipo
// tracking/ads). Si el siguiente goto() se dispara antes de que esa
// redireccion en curso termine, Playwright tira "Navigation to X is
// interrupted by another navigation to Y". gotoRobusto reintenta UNA vez
// tras una pausa corta en vez de fallar todo el flujo por esta carrera.
export async function gotoRobusto(
  page: import("playwright-core").Page,
  url: string,
  opciones: { timeout?: number } = {}
): Promise<void> {
  try {
    await page.goto(url, { timeout: opciones.timeout ?? 30000 });
  } catch (err) {
    const mensaje = err instanceof Error ? err.message : String(err);
    if (!mensaje.includes("interrupted by another navigation")) throw err;
    await page.waitForTimeout(1500);
    await page.goto(url, { timeout: opciones.timeout ?? 30000 });
  }
}
