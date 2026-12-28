/**
 * Cómo se recupera la lectura del SII cuando el sitio falla, contra un SII simulado en un Chromium de verdad.
 * No sale a internet ni usa credenciales reales.   npm run probar-sii-reintentos
 */
import assert from "node:assert/strict";
import { chromium, type Page, type Route } from "playwright";
import { extraerFacturasSii, FallaDeLecturaSii, LoginSiiRechazado } from "../lib/sii-rcv";

interface Caso {
  /** Qué hace la página de ingreso en el ingreso número n. */
  ingreso?: (n: number) => "ok" | "corta" | "rechaza";
  /** Si la lista de empresas llega, según el ingreso y la carga del RCV. */
  lista?: (ingreso: number, carga: number) => boolean;
}

const html = (cuerpo: string) => ({ contentType: "text/html", body: `<!doctype html><body>${cuerpo}</body>` });
const MESES = ["09", "10", "11", "12"];

async function simular(caso: Caso) {
  const navegador = await chromium.launch();
  const cuenta = { ingresos: 0, cargas: 0 };
  const nueva = navegador.newPage.bind(navegador);
  navegador.newPage = async (...args): Promise<Page> => {
    const page = await nueva(...args);
    await page.route("**/*", async (ruta: Route) => {
      const url = ruta.request().url();
      if (url.includes("IngresoRutClave")) {
        cuenta.ingresos++;
        const que = caso.ingreso?.(cuenta.ingresos) ?? "ok";
        if (que === "corta") return ruta.abort("connectionreset");
        const alPulsar = que === "rechaza" ? "document.body.innerHTML='Clave incorrecta'" : "";
        return ruta.fulfill(html(`<input id=rutcntr><input id=clave><button id=bt_ingresar onclick="${alPulsar}">Ingresar</button>`));
      }
      if (url.includes("consdcvinternetui")) {
        cuenta.cargas++;
        const llega = caso.lista?.(cuenta.ingresos, cuenta.cargas) ?? true;
        return ruta.fulfill(html(
          `<select name=rut>${llega ? "<option value='11111111-1'>11111111-1</option>" : ""}</select>` +
          `<select id=periodoMes>${MESES.map((m) => `<option value=${m}>${m}</option>`).join("")}</select>` +
          `<select><option value=2026>2026</option></select>` +
          `<button onclick="document.getElementById('t').hidden=false">Consultar</button>` +
          `<div id=t hidden>${["COMPRA", "Registro", "Pendientes", "No Incluir", "Reclamados", "VENTA"].map((x) => `<a href="javascript:void 0">${x}</a>`).join(" ")}</div>`,
        ));
      }
      return ruta.abort();
    });
    // Las esperas reales son de 30 s; acá la respuesta es inmediata o no llega.
    const esperar = page.waitForFunction.bind(page);
    page.waitForFunction = ((f: never, a: never) => esperar(f, a, { timeout: 1500 })) as typeof page.waitForFunction;
    return page;
  };
  return { navegador, cuenta };
}

const creds = { rutRepresentante: "1-9", claveTributaria: "de-prueba", rutEmpresa: "11111111-1" };
const PERIODOS = MESES.map((m) => `2026-${m}`);

// extraerFacturasSii lanza su propio navegador: se le entrega el simulado que corresponda.
const lanzar = chromium.launch.bind(chromium);
async function correr(caso: Caso, extra: { plazoMs?: number; alGuardar?: (p: string) => void } = {}) {
  chromium.launch = lanzar;
  const { navegador, cuenta } = await simular(caso);
  chromium.launch = async () => navegador;
  const guardados: string[] = [];
  const error = await extraerFacturasSii(creds, {
    cargaInicial: false,
    periodos: PERIODOS,
    plazoMs: extra.plazoMs,
    alTerminarPeriodo: async (p) => {
      extra.alGuardar?.(p);
      guardados.push(p);
    },
  }).then(() => null, (e: unknown) => e);
  return { error, guardados, ...cuenta, cerrado: !navegador.isConnected() };
}

const sano = await correr({});
assert.equal(sano.error, null, String(sano.error));
assert.deepEqual(sano.guardados, PERIODOS, "guarda los cuatro meses, en orden");
assert.equal(sano.ingresos, 1, "si todo va bien ingresa una sola vez");

const aMedias = await correr({ lista: (ingreso) => ingreso >= 2 });
assert.equal(aMedias.error, null, String(aMedias.error));
assert.equal(aMedias.ingresos, 2, "si la lista de empresas no llega, ingresa de nuevo");
assert.deepEqual(aMedias.guardados, PERIODOS);

const corte = await correr({ ingreso: (n) => (n === 1 ? "corta" : "ok") });
assert.equal(corte.error, null, "un corte en la página de ingreso no bota la lectura");
assert.deepEqual(corte.guardados, PERIODOS);

const clave = await correr({ ingreso: () => "rechaza" });
assert.ok(clave.error instanceof LoginSiiRechazado, String(clave.error));
assert.equal(clave.ingresos, 1, "con la clave rechazada NO se insiste");

const caido = await correr({ ingreso: () => "corta" });
assert.ok(caido.error instanceof FallaDeLecturaSii, String(caido.error));
assert.equal(caido.ingresos, 3, "con el SII caído se rinde al tercer ingreso");
assert.ok(caido.cerrado, "y no deja el navegador abierto");

let falla = false;
const alGuardar = await correr({}, { alGuardar: (p) => { if (p === "2026-10") { falla = true; throw new Error("base"); } } });
assert.ok(falla && !(alGuardar.error instanceof FallaDeLecturaSii), "un error al guardar no se confunde con el SII");
assert.deepEqual(alGuardar.guardados, ["2026-09"], "y lo guardado antes queda");

const lento = await correr({ lista: () => false }, { plazoMs: 1000 });
assert.ok(lento.error instanceof FallaDeLecturaSii && /^Timeout:/.test(lento.error.message), String(lento.error));

console.log("ok: reintentos de la lectura del SII");
