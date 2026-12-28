import "server-only";
import { lanzarNavegador } from "./playwright-navegador";

// Scraper del Registro de Compras y Ventas (RCV) del SII para PERTEC SpA.
// No existe API publica para el RCV, asi que esto automatiza la misma
// navegacion que haria una persona: login con Clave Tributaria, elegir
// RUT/periodo, y descargar el CSV de "Detalles" por cada combinacion de
// pestana. Flujo validado a mano contra el sitio real antes de escribir esto
// (ver core/scripts/explorar-rcv.mjs para el script de descubrimiento).
//
// Hallazgo clave: VENTA no tiene sub-pestanas de estado (Registro/
// Pendientes/No Incluir/Reclamados) — esas solo existen en COMPRA, porque el
// acuse de recibo/reclamo es un concepto de quien recibe el documento, no de
// quien lo emite.
//
// Pero eso NO significa que una venta no tenga estado real: el cliente puede
// reclamar la factura dentro de los 8 dias corridos siguientes, y cuando lo
// hace el RCV lo registra como el EVENTO DEL RECEPTOR del documento.
//
// Ese evento es lo que se lee, y se aprendio a los golpes: la primera version
// derivo el estado de dos columnas de fecha ("Fecha Acuse Recibo" y "Fecha
// Reclamado") que se dieron por existentes sin haber visto un CSV real. Se
// releyeron tres periodos completos y las 174 filas guardadas quedaron con las
// dos fechas en NULL: esas columnas no vienen con esos nombres, o no vienen.
// Las fechas se siguen leyendo (si algun dia estan, es un dato mas), pero lo
// que decide es el evento del receptor, que es como el SII lo nombra en el
// modelo del DTE (ACD/ERM/RCD/RFP/RFT, ver EVENTOS_RECEPTOR).
//
// Y si no viene NINGUNA de las dos cosas, el estado de la venta queda en
// "registro" y quien pidio la relectura se entera: la accion devuelve las
// columnas que el CSV si trajo, en vez de informar "ninguna reclamada" —que es
// lo que hizo la primera version y parecia una respuesta—.

export type TipoDocumento = "compra" | "venta";
/**
 * Los estados que puede tener una fila, y los unicos que la tabla acepta.
 *
 * En UNA lista y no en el tipo suelto porque hay un CHECK en facturas_sii.estado con
 * estos mismos valores, y los dos lados se pueden desincronizar: "aceptado" se agrego
 * aca y no alla, y la sincronizacion murio con "violates check constraint
 * facturas_sii_estado_check" en cuanto una venta trajo acuse de recibo —que es la
 * mayoria—. AGREGAR UNO ACA OBLIGA A UNA MIGRACION del check; ver el comentario de la
 * columna en la base, que dice de donde sale cada valor.
 */
export const ESTADOS_FACTURA = [
  "registro",
  "pendiente",
  "no_incluir",
  "reclamado",
  "aceptado",
] as const;

export type EstadoFactura = (typeof ESTADOS_FACTURA)[number];

const SUBESTADOS_COMPRA: { etiquetaTab: string; estado: EstadoFactura }[] = [
  { etiquetaTab: "Registro", estado: "registro" },
  { etiquetaTab: "Pendientes", estado: "pendiente" },
  { etiquetaTab: "No Incluir", estado: "no_incluir" },
  { etiquetaTab: "Reclamados", estado: "reclamado" },
];

const CODIGOS_DTE_INCLUIDOS = [33, 34];

/**
 * Como nombra el RCV el estado de una venta, con los nombres reales del CSV.
 *
 * Confirmados contra el CSV que el SII entrego el 3 de septiembre de 2026 (ver el
 * fixture de scripts/probar-facturas-sii.mts): "Fecha Acuse Recibo" y "Fecha Reclamo"
 * —RECLAMO, no "Reclamado"— vienen las dos, siempre, aunque casi todas las filas las
 * traigan vacias. "Evento Receptor" NO viene en el CSV de ventas; queda como alias por
 * si aparece, pero no es de donde sale el dato hoy.
 *
 * Estan agrupadas y exportadas para que haya UN solo lugar donde se dice esto: el
 * parser las usa para leer, y el diagnostico para saber si el CSV trae de donde derivar
 * el estado. Cuando eso se decidia en dos lados, se pudo dar la alarma equivocada.
 */
export const COLUMNAS_DE_ESTADO_VENTA = {
  acuse: ["Fecha Acuse Recibo", "Fecha Acuse", "Fecha de Acuse Recibo"],
  reclamo: ["Fecha Reclamo", "Fecha Reclamado", "Fecha de Reclamo"],
  evento: [
    "Evento Receptor",
    "Estado Evento Receptor",
    "Codigo Evento Receptor",
    "Evento del Receptor",
    "Estado Acuse",
    "Acuse Recibo",
  ],
} as const;

/**
 * Si este CSV trae alguna columna de la que se pueda derivar el estado de una venta.
 *
 * La diferencia entre "ninguna venta esta reclamada" y "este CSV no lo dice". Se
 * confundieron una vez: el panel informo lo primero cuando no sabia, y despues el
 * diagnostico dio la alarma al revés —dijo que el SII no habia dicho nada cuando en
 * realidad las columnas estaban y el mes leido simplemente no tenia reclamos—.
 */
export function hayColumnaDeEstadoDeVenta(columnas: string[]): boolean {
  const presentes = new Set(columnas.map((c) => c.trim().toLowerCase()));
  return Object.values(COLUMNAS_DE_ESTADO_VENTA)
    .flat()
    .some((nombre) => presentes.has(nombre.toLowerCase()));
}

/**
 * El evento con que el receptor respondio al documento.
 *
 * Son los codigos del modelo de DTE del SII, y es la unica cosa del RCV de ventas que
 * dice si el cliente acepto o reclamo. "Reclamo" no es uno: son tres —al contenido, por
 * falta parcial y por falta total— y para Finanzas los tres significan lo mismo, que esa
 * factura no se cobra como esta.
 */
const EVENTOS_RECEPTOR: Record<string, "aceptado" | "reclamado"> = {
  ACD: "aceptado", // Acepta el contenido del documento
  ERM: "aceptado", // Otorga recibo de mercaderias o servicios
  RCD: "reclamado", // Reclamo al contenido del documento
  RFP: "reclamado", // Reclamo por falta parcial de mercaderias
  RFT: "reclamado", // Reclamo por falta total de mercaderias
};

/**
 * Lee la celda del evento, venga como codigo o como leyenda.
 *
 * El RCV la muestra a veces como "RFT", a veces como "RFT - Reclamo por Falta Total de
 * Mercaderias" y a veces solo con el texto. Se prueba el codigo primero y se cae al
 * texto: adivinar el formato exacto de una celda del SII es justo el error que trajo
 * hasta aca.
 */
function eventoReceptor(valor: string): "aceptado" | "reclamado" | null {
  const limpio = valor.trim();
  if (limpio === "") return null;
  const porCodigo = EVENTOS_RECEPTOR[limpio.slice(0, 3).toUpperCase()];
  if (porCodigo) return porCodigo;
  if (/reclam|rechaz/i.test(limpio)) return "reclamado";
  if (/acept|recibo|acuse/i.test(limpio)) return "aceptado";
  return null;
}

export interface FacturaSii {
  tipoDocumento: TipoDocumento;
  codigoDte: number;
  estado: EstadoFactura;
  rutContraparte: string;
  razonSocial: string | null;
  folio: number;
  fechaDocto: string | null; // YYYY-MM-DD
  fechaRecepcion: string | null; // ISO sin tz
  montoExento: number | null;
  montoNeto: number | null;
  montoIvaRecuperable: number | null;
  montoIvaNoRecuperable: number | null;
  montoTotal: number | null;
  periodo: string; // AAAAMM
  /** Cuando el receptor dio acuse de recibo. Solo en venta. YYYY-MM-DD. */
  fechaAcuse: string | null;
  /** Cuando el receptor RECLAMO el documento. Solo en venta. YYYY-MM-DD. */
  fechaReclamo: string | null;
}

export interface CredencialesSii {
  rutRepresentante: string;
  claveTributaria: string;
  rutEmpresa: string;
}

function limpiarRut(rut: string): string {
  const raw = rut.replace(/\./g, "").replace(/-/g, "").trim().toUpperCase();
  return `${raw.slice(0, -1)}-${raw.slice(-1)}`;
}

function fechaDoctoAIso(fecha: string): string | null {
  const m = fecha.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const [, d, mo, y] = m;
  return `${y}-${mo}-${d}`;
}

function fechaRecepcionAIso(fecha: string): string | null {
  const m = fecha.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2}):(\d{2})$/);
  if (!m) return null;
  const [, d, mo, y, h, mi, s] = m;
  // Sin offset de timezone explicito: aproximacion aceptable para un
  // dashboard interno donde importa el orden relativo, no el UTC exacto.
  return `${y}-${mo}-${d}T${h}:${mi}:${s}`;
}

function numeroONull(valor: string | undefined): number | null {
  if (valor === undefined || valor.trim() === "") return null;
  const n = Number(valor.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

// El CSV que exporta el SII cambia levemente sus columnas segun la
// sub-pestana (por ejemplo "Pendientes" no trae "Fecha Acuse") y usa
// mayusculas/minusculas inconsistentes ("Monto Total" en compra, "Monto
// total" en venta) — por eso el parseo es por nombre de columna
// (case-insensitive), nunca por indice fijo.
//
// codigosIncluidos es un parametro (no siempre CODIGOS_DTE_INCLUIDOS) porque
// Facturas IH (lib/finanzas-ih/sii-rcv-ih.ts) reutiliza este parser pero
// necesita tambien notas de credito/debito (56/61), no solo factura
// afecta/exenta (33/34).
/**
 * Una fecha del RCV que puede venir sola o con hora, o vacia.
 *
 * Las columnas de acuse y reclamo aparecen a veces como "12/08/2026" y a veces
 * con hora. Y muchas filas las traen vacias, que es el caso normal: nadie
 * reclamo nada.
 */
function fechaSuelta(valor: string): string | null {
  const limpio = valor.trim();
  if (limpio === "") return null;
  return fechaDoctoAIso(limpio) ?? fechaRecepcionAIso(limpio)?.slice(0, 10) ?? null;
}

/**
 * El CSV del RCV a filas.
 *
 * Exportada porque es la parte PURA del scraper y la que se equivoco dos veces: sin
 * poder pasarle un CSV a mano, lo unico que se podia verificar era que el archivo
 * dijera ciertas palabras, y eso dio por buena una derivacion que en el SII real no
 * leia nada. Las pruebas ahora le pasan CSVs de ejemplo (scripts/probar-facturas-sii).
 */
export function parsearCsvRcv(
  contenido: string,
  tipoDocumento: TipoDocumento,
  estado: EstadoFactura,
  periodo: string,
  codigosIncluidos: number[] = CODIGOS_DTE_INCLUIDOS
): FacturaSii[] {
  const lineas = contenido.trim().split(/\r?\n/);
  if (lineas.length < 2) return [];

  const headers = lineas[0].split(";").map((h) => h.trim().toLowerCase());
  const idx = (...nombres: string[]): number => {
    for (const nombre of nombres) {
      const i = headers.indexOf(nombre.toLowerCase());
      if (i !== -1) return i;
    }
    return -1;
  };

  const iTipoDoc = idx("Tipo Doc");
  const iRut = idx("RUT Proveedor", "Rut cliente", "RUT Cliente");
  const iRazonSocial = idx("Razon Social");
  const iFolio = idx("Folio");
  const iFechaDocto = idx("Fecha Docto");
  const iFechaRecepcion = idx("Fecha Recepcion");
  const iMontoExento = idx("Monto Exento");
  const iMontoNeto = idx("Monto Neto");
  const iMontoIvaRecuperable = idx("Monto IVA Recuperable", "Monto IVA");
  const iMontoIvaNoRecuperable = idx("Monto Iva No Recuperable");
  const iMontoTotal = idx("Monto Total", "Monto total");
  // Lo que dice el estado real de una venta. El evento del receptor es el que manda;
  // las fechas son un dato extra que puede no venir (y hoy no viene). Si ninguna de
  // las tres columnas esta, idx() devuelve -1 y el estado queda en "registro".
  const iEvento = idx(...COLUMNAS_DE_ESTADO_VENTA.evento);
  const iFechaAcuse = idx(...COLUMNAS_DE_ESTADO_VENTA.acuse);
  const iFechaReclamo = idx(...COLUMNAS_DE_ESTADO_VENTA.reclamo);

  const filas: FacturaSii[] = [];
  for (const linea of lineas.slice(1)) {
    if (!linea.trim()) continue;
    const cols = linea.split(";");
    const codigoDte = Number(cols[iTipoDoc]);
    if (!codigosIncluidos.includes(codigoDte)) continue;

    const folio = Number(cols[iFolio]);
    if (!Number.isFinite(folio)) continue;

    const fechaAcuse = iFechaAcuse !== -1 ? fechaSuelta(cols[iFechaAcuse] || "") : null;
    const fechaReclamo = iFechaReclamo !== -1 ? fechaSuelta(cols[iFechaReclamo] || "") : null;
    const evento = iEvento !== -1 ? eventoReceptor(cols[iEvento] || "") : null;

    filas.push({
      tipoDocumento,
      codigoDte,
      // En compra el estado es la sub-pestana de la que se bajo el CSV. En venta
      // no hay sub-pestanas: lo dice el evento del receptor (y la fecha de reclamo,
      // si viniera), y el RECLAMO MANDA —un documento reclamado y despues acusado
      // sigue reclamado hasta que el cliente lo revierta, y es el que hay que ir a
      // mirar—.
      estado:
        tipoDocumento === "venta"
          ? fechaReclamo || evento === "reclamado"
            ? "reclamado"
            : fechaAcuse || evento === "aceptado"
              ? "aceptado"
              : estado
          : estado,
      rutContraparte: (cols[iRut] || "").trim(),
      razonSocial: (cols[iRazonSocial] || "").trim() || null,
      folio,
      fechaDocto: iFechaDocto !== -1 ? fechaDoctoAIso(cols[iFechaDocto] || "") : null,
      fechaRecepcion: iFechaRecepcion !== -1 ? fechaRecepcionAIso(cols[iFechaRecepcion] || "") : null,
      montoExento: numeroONull(cols[iMontoExento]),
      montoNeto: numeroONull(cols[iMontoNeto]),
      montoIvaRecuperable: numeroONull(cols[iMontoIvaRecuperable]),
      montoIvaNoRecuperable: numeroONull(cols[iMontoIvaNoRecuperable]),
      montoTotal: numeroONull(cols[iMontoTotal]),
      periodo,
      fechaAcuse,
      fechaReclamo,
    });
  }
  return filas;
}

// --- Playwright: navegador segun entorno -----------------------------------
// (extraído a lib/playwright-navegador.ts para reutilizarlo fuera de este scraper)

// Exportada para que lib/finanzas-ih/sii-rcv-ih.ts pueda loguearse una sola
// vez y despues consultar el RCV de varias empresas (IH, IL) en la misma
// sesion, en vez de logearse una vez por empresa.
/** El SII dijo que el RUT o la clave están mal. No se reintenta: insistir con una clave mala puede bloquearla. */
export class LoginSiiRechazado extends Error {}

/** No se pudo leer el SII ni reintentando. Suele ser pasajero (sitio lento o caído): ver el aviso del cron. */
export class FallaDeLecturaSii extends Error {}

export async function login(page: import("playwright-core").Page, creds: CredencialesSii): Promise<void> {
  await page.goto(
    "https://zeusr.sii.cl/AUT2000/InicioAutenticacion/IngresoRutClave.html" +
      "?https://www1.sii.cl/cgi-bin/Portal001/mipeSelEmpresa.cgi?DESDE_DONDE_URL=OPCION%3D2%26TIPO%3D4",
    { timeout: 40000 }
  );
  await page.waitForSelector("#rutcntr", { timeout: 20000 });
  await page.locator("#rutcntr").fill(limpiarRut(creds.rutRepresentante));
  await page.locator("#rutcntr").blur();
  await page.locator("#clave").fill(creds.claveTributaria);
  await page.locator("#bt_ingresar").click();
  // No esperamos "networkidle": el destino inmediato despues del login (la
  // pagina del RCV) se navega explicitamente con goto() en consultarPeriodo,
  // asi que solo necesitamos tiempo suficiente para que, si el login fallo,
  // el mensaje de error ya este en el HTML.
  await page.waitForLoadState("domcontentloaded", { timeout: 20000 }).catch(() => {});

  const body = (await page.innerText("body")).toLowerCase();
  if (["clave incorrecta", "rut incorrecto", "acceso no autorizado"].some((s) => body.includes(s))) {
    throw new LoginSiiRechazado("Login SII fallido: RUT o clave tributaria incorrectos.");
  }
}

// El SPA del RCV a veces muestra un modal de aviso (Bootstrap, id
// "alert-modal") que queda tapando la pantalla e intercepta cualquier click
// -- confirmado en vivo en produccion (GitHub Actions, 2026-08-14): el click
// en la pestana VENTA fallaba con "<div id="alert-modal" ...> intercepts
// pointer events". Se cierra ANTES de cada click de pestana, no solo una vez,
// porque puede reaparecer en cualquier momento del flujo.
async function cerrarModalSiExiste(page: import("playwright-core").Page): Promise<void> {
  const modal = page.locator("#alert-modal.in, .modal.in").first();
  if ((await modal.count()) === 0) return;

  const cerrar = modal.locator("button.close, [data-dismiss='modal']").first();
  if ((await cerrar.count()) > 0) {
    await cerrar.click({ timeout: 3000 }).catch(() => {});
  } else {
    await page.keyboard.press("Escape").catch(() => {});
  }
  await page.waitForTimeout(300);
}

async function irATab(page: import("playwright-core").Page, texto: string): Promise<void> {
  await cerrarModalSiExiste(page);
  const tab = page.locator("a, li").filter({ hasText: new RegExp(`^${texto}$`, "i") }).first();
  await tab.scrollIntoViewIfNeeded();
  await tab.click({ timeout: 10000 });
  // Es una SPA: el clic solo cambia estado local (no hay navegacion ni
  // llamadas de red que "idle-ar"), así que un delay corto y fijo alcanza
  // para que Angular vuelva a renderizar.
  await page.waitForTimeout(500);
}

/**
 * Que columnas trajo un CSV del SII.
 *
 * No es telemetria: es la unica forma de que un cambio de columnas del RCV se pueda
 * ver desde la pantalla en vez de deducirlo. Van los NOMBRES, nunca los valores.
 */
export interface ColumnasDelCsv {
  tipoDocumento: TipoDocumento;
  estado: EstadoFactura;
  columnas: string[];
}

/**
 * Que ofrece la pestana VENTA del RCV, mirada en la pantalla.
 *
 * Si el CSV no trae el estado, la pregunta siguiente es si la PANTALLA lo trae —el RCV
 * no siempre exporta todas las columnas que muestra— o si hay una sub-pestana que aca se
 * dio por inexistente. Eso no se puede deducir desde afuera y no se le puede pedir a
 * nadie que lo transcriba: se guarda con la corrida (finanzas_sii_ejecuciones.diagnostico)
 * y se lee de la base.
 *
 * Van NOMBRES de columna y rotulos de pestana. Ningun valor de ninguna fila.
 */
export interface PantallaDeVenta {
  pestanas: string[];
  columnas: string[];
}

/**
 * Los NOMBRES de campo que devuelve la API interna del RCV.
 *
 * El RCV es una SPA: la tabla la llena una llamada JSON, y el CSV de "Descargar
 * Detalles" es una exportacion de esa tabla —puede traer menos columnas de las que la
 * API devuelve—. Si el evento del receptor esta en el JSON y no en el CSV, hay que
 * leerlo de ahi, y eso no se puede saber sin mirar el JSON.
 *
 * SOLO las claves del primer objeto. Ningun valor: no salen montos, ni RUTs, ni folios.
 */
export interface CamposDeApi {
  url: string;
  campos: string[];
}

/** Las claves del primer objeto que parezca una fila, sin bajar mas de cinco niveles. */
function camposDe(cuerpo: unknown, nivel = 0): string[] {
  if (nivel > 5) return [];
  if (Array.isArray(cuerpo)) {
    const primero = cuerpo[0];
    return primero && typeof primero === "object" ? Object.keys(primero) : [];
  }
  if (cuerpo && typeof cuerpo === "object") {
    for (const valor of Object.values(cuerpo)) {
      const campos = camposDe(valor, nivel + 1);
      if (campos.length > 0) return campos;
    }
  }
  return [];
}

function escucharJson(
  page: import("playwright-core").Page,
  alVerJson: (info: CamposDeApi) => void
): void {
  const vistos = new Set<string>();
  // Solo escucha: no intercepta ni reescribe nada de la navegacion que ya funciona.
  page.on("response", (respuesta) => {
    const url = respuesta.url();
    if (!/facadeService|detalle|resumen/i.test(url)) return;
    void respuesta
      .json()
      .then((cuerpo: unknown) => {
        const campos = camposDe(cuerpo);
        if (campos.length === 0) return;
        const clave = `${url}|${campos.join(",")}`;
        if (vistos.has(clave)) return;
        vistos.add(clave);
        alVerJson({ url: url.split("?")[0], campos });
      })
      .catch(() => {
        // No era JSON, o el cuerpo ya no esta. Es un diagnostico: se ignora.
      });
  });
}

const limpiarRotulos = (textos: string[], tope: number): string[] =>
  [...new Set(textos.map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean))].slice(0, tope);

async function mirarPantallaDeVenta(
  page: import("playwright-core").Page
): Promise<PantallaDeVenta> {
  // Envuelto en try: es un diagnostico, no puede hacer fallar una sincronizacion.
  try {
    const [pestanas, columnas] = await Promise.all([
      page.locator("[role='tab'], ul.nav a, .nav-tabs a").allInnerTexts(),
      page.locator("table th").allInnerTexts(),
    ]);
    return { pestanas: limpiarRotulos(pestanas, 30), columnas: limpiarRotulos(columnas, 40) };
  } catch {
    return { pestanas: [], columnas: [] };
  }
}

async function descargarDetalle(
  page: import("playwright-core").Page,
  tipoDocumento: TipoDocumento,
  estado: EstadoFactura,
  periodo: string,
  codigosIncluidos: number[],
  alLeerCsv?: (info: ColumnasDelCsv) => void
): Promise<FacturaSii[]> {
  const btn = page.locator("button, a").filter({ hasText: /descargar detalles/i });
  if ((await btn.count()) === 0) return []; // sin boton = 0 documentos en esa pestana

  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 15000 }),
    btn.first().click(),
  ]);
  const streamPath = await download.path();
  if (!streamPath) return [];
  const fs = await import("node:fs/promises");
  const contenido = await fs.readFile(streamPath, "utf-8");
  const cabecera = contenido.trim().split(/\r?\n/)[0] ?? "";
  alLeerCsv?.({ tipoDocumento, estado, columnas: cabecera.split(";").map((c) => c.trim()) });
  return parsearCsvRcv(contenido, tipoDocumento, estado, periodo, codigosIncluidos);
}

// Consulta un periodo (AAAAMM) completo: todas las sub-pestanas de compra +
// venta. periodoMes/periodoAnio van en formato SII ("07", "2026").
//
// Exportada (con codigosIncluidos parametrizable) para que Facturas IH pueda
// pedir tambien notas de credito/debito (56/61), no solo factura afecta/
// exenta (33/34) como el RCV clasico de PERTEC SpA.
export async function consultarPeriodo(
  page: import("playwright-core").Page,
  rutEmpresa: string,
  periodoMes: string,
  periodoAnio: string,
  codigosIncluidos: number[] = CODIGOS_DTE_INCLUIDOS,
  alLeerCsv?: (info: ColumnasDelCsv) => void,
  alMirarVenta?: (info: PantallaDeVenta) => void,
  // extraerFacturasSii pide 1 porque reintenta por fuera, con un ingreso nuevo.
  intentosDeCarga = 3
): Promise<FacturaSii[]> {
  // A veces el SII carga el selector de empresa pero la lista de RUT nunca llega (sesión lenta,
  // fines de semana). En vez de fallar toda la sincronización, se recarga la página y se reintenta.
  const rut = limpiarRut(rutEmpresa);
  for (let intento = 1; ; intento++) {
    try {
      await page.goto("https://www4.sii.cl/consdcvinternetui/#/index", { timeout: 40000 });
      // Esta SPA nunca llega a "networkidle": se espera directo a la opción de la empresa.
      // Igual que selectOption: la opción puede calzar por su valor o por su texto.
      await page.waitForFunction(
        (buscado) =>
          Array.from(document.querySelectorAll<HTMLOptionElement>("select[name='rut'] option")).some(
            (o) => o.value === buscado || o.label === buscado || o.text.trim() === buscado,
          ),
        rut,
        { timeout: 30000 },
      );
      break;
    } catch (error) {
      if (intento >= intentosDeCarga) throw error;
      console.warn(`SII: el RUT ${rut} no apareció en el selector (intento ${intento} de ${intentosDeCarga}), se recarga.`);
      await page.waitForTimeout(3000 * intento);
      // Sin esto no hay recarga: goto() a la misma dirección con "#" solo cambia el ancla y deja la página
      // tal como estaba (comprobado: tres goto seguidos cargaban la página una sola vez).
      await page.goto("about:blank");
    }
  }

  await page.locator("select[name='rut']").selectOption(rut);
  await page.locator("select#periodoMes").selectOption(periodoMes);
  await page.locator("select").nth(2).selectOption(periodoAnio);

  const btnConsultar = page.locator("button, input[type='submit']").filter({ hasText: /consultar/i });
  await btnConsultar.first().click();
  await page
    .locator("a, li")
    .filter({ hasText: /^COMPRA$/i })
    .first()
    .waitFor({ timeout: 25000 });
  await page.waitForTimeout(500);

  const periodo = `${periodoAnio}${periodoMes}`;
  const filas: FacturaSii[] = [];

  await irATab(page, "COMPRA");
  for (const { etiquetaTab, estado } of SUBESTADOS_COMPRA) {
    try {
      await irATab(page, etiquetaTab);
      filas.push(
        ...(await descargarDetalle(page, "compra", estado, periodo, codigosIncluidos, alLeerCsv))
      );
    } catch {
      // Sub-pestana sin datos o no disponible ese periodo: se ignora.
    }
  }

  await irATab(page, "VENTA");
  if (alMirarVenta) alMirarVenta(await mirarPantallaDeVenta(page));
  filas.push(
    ...(await descargarDetalle(page, "venta", "registro", periodo, codigosIncluidos, alLeerCsv))
  );

  return filas;
}

export interface OpcionesExtraccion {
  /**
   * Cuánto puede durar toda la lectura, con sus reintentos. Al cumplirse se corta y falla con un error
   * propio: si el tope lo pusiera Vercel (300 s), no quedaría registro de la falla ni saldría el aviso.
   */
  plazoMs?: number;
  // Si es true, trae todo el periodo actual sin filtrar por fecha (carga
  // inicial). Si es false, filtra a los ultimos `ventanaDias` dias por
  // fecha_docto, consultando tambien el periodo anterior si la ventana cruza
  // el limite de mes.
  cargaInicial: boolean;
  ventanaDias?: number;
  /**
   * Periodos completos a releer ("2026-08"), sin filtrar por dia.
   *
   * Existe por un agujero que se vio al agregar el estado real de las ventas: la
   * sincronizacion incremental solo mira los ultimos dias, asi que una factura
   * mas vieja que la ventana NUNCA vuelve a consultarse y se queda con el estado
   * que tenia el dia que se leyo. Al cambiar como se deriva el estado, o al
   * agregar una columna, eso deja el historial congelado en un dato viejo.
   *
   * Con esto se pide "releeme agosto entero" y el estado de todo ese periodo se
   * actualiza contra el SII. Es la unica forma de que un cambio de este archivo
   * alcance a lo ya guardado.
   */
  periodos?: string[];
  /**
   * Se llama con las columnas de cada CSV que se baja.
   *
   * Para que quien pidio la relectura pueda VER que trajo el SII cuando el estado no
   * sale de ahi. Sin esto, un cambio de columnas del RCV se ve como "ninguna venta
   * reclamada", que suena a respuesta y no lo es.
   */
  alLeerCsv?: (info: ColumnasDelCsv) => void;
  /** Se llama con lo que muestra la pestana VENTA. Ver PantallaDeVenta. */
  alMirarVenta?: (info: PantallaDeVenta) => void;
  /** Se llama con los nombres de campo de cada respuesta JSON del RCV. Ver CamposDeApi. */
  alVerJson?: (info: CamposDeApi) => void;
  /**
   * Se llama al terminar CADA periodo, con sus filas ya filtradas.
   *
   * Para poder guardar de a un mes dentro de una sola sesion del navegador. Varios meses
   * necesitan un solo login y un solo Chromium —lanzar uno por mes agota la instancia de
   * Vercel: se vio como "ERR_INSUFFICIENT_RESOURCES" y "Target page, context or browser
   * has been closed" a partir del tercero— pero si todo se guardara al final, un tope de
   * tiempo en el ultimo mes se llevaria tambien los anteriores.
   *
   * Si lanza, se propaga: guardar es la razon de leer.
   */
  alTerminarPeriodo?: (periodo: string, filas: FacturaSii[]) => Promise<void>;
}

/** Qué periodos hay que leer y desde qué dia se guardan. Ver planDeLectura. */
export interface PlanDeLectura {
  periodos: string[];
  /** Fecha de documento minima (YYYY-MM-DD), o null para guardar el periodo entero. */
  desde: string | null;
}

const comoPeriodo = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/**
 * Qué se va a leer, y qué de eso se guarda.
 *
 * Pura y exportada porque acá estuvo el error que hizo que releer un mes viejo no
 * sirviera para nada: los periodos pedidos a mano se leian completos, pero al final se
 * filtraba TODO por la ventana de 15 dias, asi que releer julio guardaba cero filas de
 * julio. No se noto durante dias porque el boton arrancaba en el mes en curso, cuyas
 * facturas caen dentro de la ventana y pasan el filtro.
 *
 * Las tres formas de pedir, y son distintas a proposito:
 *
 * - `periodos: ["2026-07"]` — releer eso, COMPLETO. Se pide justamente para actualizar
 *   el estado de lo que ya es mas viejo que la ventana; filtrarlo lo vaciaria.
 * - `cargaInicial: true` — el mes en curso, completo.
 * - ninguno de los dos — la corrida diaria: el mes en curso y, si la ventana cruza el
 *   limite de mes, tambien el anterior, guardando solo los ultimos `ventanaDias` dias.
 *   Alcanza para siempre: el cliente tiene 8 dias corridos para reclamar.
 */
export function planDeLectura(opciones: OpcionesExtraccion, hoy: Date): PlanDeLectura {
  const relectura = (opciones.periodos ?? []).filter((p) => /^\d{4}-\d{2}$/.test(p));
  if (relectura.length > 0) return { periodos: [...new Set(relectura)].sort(), desde: null };

  const desde = new Date(hoy);
  desde.setDate(desde.getDate() - (opciones.ventanaDias ?? 15));

  const periodos = new Set<string>([comoPeriodo(hoy)]);
  if (!opciones.cargaInicial) periodos.add(comoPeriodo(desde));
  return {
    periodos: [...periodos].sort(),
    desde: opciones.cargaInicial ? null : desde.toISOString().slice(0, 10),
  };
}

/** Deja un minuto de los 300 s de Vercel para guardar, avisar y registrar. */
const PLAZO_LECTURA_MS = 240_000;
const INGRESOS_MAXIMOS = 3;
/** Con menos que esto no alcanza a ingresar y leer un mes: mejor fallar con el motivo real. */
const MINIMO_PARA_REINTENTAR_MS = 45_000;

export async function extraerFacturasSii(
  creds: CredencialesSii,
  opciones: OpcionesExtraccion
): Promise<FacturaSii[]> {
  // 15 dias, no 7: el cliente tiene 8 dias corridos para reclamar una factura,
  // asi que con una ventana de 7 un reclamo del octavo dia caia justo afuera y
  // el panel se quedaba con el estado viejo para siempre. Quince deja margen
  // para el fin de semana largo y para un dia que el cron no corrio.
  const { periodos, desde: desdeIso } = planDeLectura(opciones, new Date());

  const plazoMs = opciones.plazoMs ?? PLAZO_LECTURA_MS;
  const browser = await lanzarNavegador();
  const termino = Date.now() + plazoMs;
  let agotado = false;
  // Cerrar el navegador hace fallar de inmediato lo que esté esperando.
  const reloj = setTimeout(() => {
    agotado = true;
    void browser.close().catch(() => {});
  }, plazoMs);
  try {
    const page = await browser.newPage();
    if (opciones.alVerJson) escucharJson(page, opciones.alVerJson);

    // El filtro se aplica POR PERIODO y no al final, porque cada periodo se entrega
    // apenas se termina de leer (ver alTerminarPeriodo).
    let filas: FacturaSii[] = [];
    let ingresos = 0;
    let conSesion = false;
    for (const periodo of periodos) {
      const [anio, mes] = periodo.split("-");
      let leidas: FacturaSii[];
      // Si algo falla se parte de cero, con un ingreso nuevo: cuando la sesión quedó a medias, la lista de
      // empresas no llega nunca por más que se recargue. Los meses ya leídos no se repiten.
      for (;;) {
        try {
          if (!conSesion) {
            ingresos++;
            await login(page, creds);
            conSesion = true;
          }
          leidas = await consultarPeriodo(
            page,
            creds.rutEmpresa,
            mes,
            anio,
            CODIGOS_DTE_INCLUIDOS,
            opciones.alLeerCsv,
            opciones.alMirarVenta,
            1
          );
          break;
        } catch (error) {
          if (error instanceof LoginSiiRechazado) throw error;
          const motivo = error instanceof Error ? error.message : String(error);
          if (agotado) {
            throw new FallaDeLecturaSii(
              `Timeout: el SII no terminó de responder en ${Math.round(plazoMs / 1000)} segundos (iba en ${periodo}).`,
              { cause: error },
            );
          }
          if (ingresos >= INGRESOS_MAXIMOS || termino - Date.now() < MINIMO_PARA_REINTENTAR_MS || page.isClosed()) {
            throw new FallaDeLecturaSii(motivo, { cause: error });
          }
          console.warn(
            `SII: falló la lectura de ${periodo} (ingreso ${ingresos} de ${INGRESOS_MAXIMOS}), se ingresa de nuevo. ` +
              motivo.split("\n")[0],
          );
          conSesion = false;
          // La misma pestaña y no otro navegador: dos Chromium agotan la instancia de Vercel.
          await page.goto("about:blank").catch(() => {});
          await page.context().clearCookies().catch(() => {});
          await new Promise((listo) => setTimeout(listo, 3000 * ingresos));
        }
      }
      const delPeriodo = desdeIso
        ? leidas.filter((f) => !f.fechaDocto || f.fechaDocto >= desdeIso)
        : leidas;
      if (opciones.alTerminarPeriodo) await opciones.alTerminarPeriodo(periodo, delPeriodo);
      filas = filas.concat(delPeriodo);
    }

    return filas;
  } finally {
    clearTimeout(reloj);
    await browser.close().catch(() => {});
  }
}
