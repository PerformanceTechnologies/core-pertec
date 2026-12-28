import { bearerCoincide } from "@/lib/cron-bearer";
import { integrarRcvSii } from "@/lib/fin/dte/sii-rcv";
import { NextRequest, NextResponse } from "next/server";
import {
  extraerFacturasSii,
  FallaDeLecturaSii,
  hayColumnaDeEstadoDeVenta,
  type CamposDeApi,
  type PantallaDeVenta,
} from "@/lib/sii-rcv";
import { avisarReclamos } from "@/lib/finanzas-aviso";
import {
  guardarFacturasSii,
  marcarReclamosAvisados,
  olvidarAvisosDeReclamosRevertidos,
  reclamosSinAvisar,
  registrarEjecucion,
  ultimaEjecucionFallo,
} from "@/lib/finanzas";
import { enviarCorreoSoporte } from "@/lib/notificaciones";
import { MESES_QUE_SE_RELEEN, ultimosPeriodos } from "@/lib/finanzas-periodos";

/**
 * Los cuatro meses tardan unos 80 segundos: login mas ~9 segundos por periodo (medido:
 * 14:06:16, :39, :48, :57 del 3/9/2026). El tope estaba en 60 con un comentario que decia
 * "limite del plan Hobby", y quedo viejo — la misma lectura de cuatro meses corrio desde
 * /finanzas/sii, que declara 300—. Con 60 el cron se cortaba en el tercer mes.
 *
 * Aun asi cada periodo se guarda al terminarlo (ver alTerminarPeriodo), asi que un tope
 * alcanzado no pierde lo leido: se pierde lo que faltaba, y lo toma la corrida siguiente.
 */
export const maxDuration = 300;

// ── Por que CUATRO corridas al dia y no siete (28-09-2026) ──────────────────
//
// El horario vive en vercel.json, que no admite comentarios ni propiedades
// extra (un "_nota" de nivel superior hace fallar la validacion del schema y
// tumba el deploy), asi que el porque queda aca.
//
// Eran siete y gastaban el triple de CPU de Vercel sin traer mas datos: el SII
// actualiza durante la jornada y de noche no cambia nada, o sea que la mitad de
// las pasadas releia lo mismo.
//
// La primera en salir fue la de las 19:00 UTC. En los 30 dias previos concentro
// 3 de las 4 fallas del mes —26 corridas, 3 fallas— mientras los otros seis
// slots iban en cero o en una. No era la menos util, era la mas fragil.
//
// Quedan 11, 14, 17 y 21 UTC: 08:00 a 18:00 en Chile en verano, 07:00 a 17:00 en
// invierno. El hueco largo es de noche, a proposito.
//
// NO bajar de cuatro sin volver a mirar la ventana de relectura: con menos
// pasadas, los 15 dias de VENTANA empiezan a quedar cortos para un documento que
// cambia de estado justo entre dos corridas. scripts/probar-facturas-sii.mts lo
// fija como minimo.

// Protegido por CRON_SECRET: Vercel Cron envia automaticamente
// "Authorization: Bearer <CRON_SECRET>" cuando esa variable de entorno
// existe. Tambien se puede invocar a mano (ej. para la carga inicial) con
// ese mismo header.
function autorizado(request: NextRequest): boolean {
  const secreto = process.env.CRON_SECRET;
  if (!secreto) return false;
  return bearerCoincide(request.headers.get("authorization"), secreto);
}

export async function GET(request: NextRequest) {
  if (!autorizado(request)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const cargaInicial = request.nextUrl.searchParams.get("cargaInicial") === "true";

  // Por omision se releen los ultimos MESES_QUE_SE_RELEEN meses COMPLETOS, no una ventana
  // de dias. La ventana de 15 dias que habia antes alcanzaba para detectar un reclamo
  // —el cliente tiene 8 dias corridos— pero no para arreglar el pasado: cuando cambio
  // como se deriva el estado de una venta, todo lo mas viejo que la ventana quedo con el
  // dato anterior y nada lo volvia a mirar. Con los meses completos, un cambio de logica
  // se cura solo en la corrida siguiente.
  //
  // Se puede pedir otra cosa a mano: "?meses=6" son este mes y los cinco anteriores,
  // "?periodos=2026-07,2026-08" los que se pidan.
  const meses = Number(request.nextUrl.searchParams.get("meses") ?? MESES_QUE_SE_RELEEN);
  const pedidos = (request.nextUrl.searchParams.get("periodos") ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter((p) => /^\d{4}-\d{2}$/.test(p));
  // Del mas viejo al mas nuevo (ver ultimosPeriodos): si el tope de tiempo corta el
  // recorrido, lo que queda al dia es lo que ninguna otra corrida vuelve a mirar.
  const cuantos = Number.isInteger(meses) && meses > 0 && meses <= 12 ? meses : MESES_QUE_SE_RELEEN;
  const periodos = pedidos.length ? pedidos : ultimosPeriodos(new Date(), cuantos);

  const creds = {
    rutRepresentante: process.env.SII_RUT_REPRESENTANTE ?? "",
    claveTributaria: process.env.SII_CLAVE_TRIBUTARIA ?? "",
    rutEmpresa: process.env.SII_RUT_EMPRESA ?? "",
  };
  if (!creds.rutRepresentante || !creds.claveTributaria || !creds.rutEmpresa) {
    const mensaje = "Faltan SII_RUT_REPRESENTANTE/SII_CLAVE_TRIBUTARIA/SII_RUT_EMPRESA en el entorno.";
    await registrarEjecucion(false, 0, mensaje);
    return NextResponse.json({ error: mensaje }, { status: 500 });
  }

  let nuevas = 0;
  try {
    // ventanaDias queda declarada por si algun dia se corre sin periodos: son 15 y no 7
    // porque el cliente tiene 8 dias corridos para reclamar, y con 7 un reclamo del octavo
    // dia caia justo afuera. Con `periodos` no se usa: los periodos se leen COMPLETOS, sin
    // filtro de dia (ver planDeLectura).
    //
    // El diagnostico: qué columnas trajo el CSV de ventas y qué muestra esa pestaña. Se
    // guarda SOLO si ninguna venta trajo estado (ver mas abajo). Es lo que faltaba cuando
    // el panel dijo "ninguna reclamada" y en realidad el SII no habia dicho nada.
    let csvVenta: string[] = [];
    let pantallaVenta: PantallaDeVenta | null = null;
    const camposApi: CamposDeApi[] = [];
    const filas = await extraerFacturasSii(creds, {
      cargaInicial,
      ventanaDias: 15,
      periodos,
      alLeerCsv: (info) => {
        if (info.tipoDocumento === "venta") csvVenta = info.columnas;
      },
      alMirarVenta: (info) => {
        pantallaVenta = info;
      },
      alVerJson: (info: CamposDeApi) => {
        camposApi.push(info);
      },
      // Cada mes se guarda al terminarlo: una falla en el último no se lleva los anteriores.
      alTerminarPeriodo: async (_periodo, delPeriodo) => {
        nuevas += await guardarFacturasSii(delPeriodo);
      },
    });

    // Un reclamo que el cliente revirtio deja de contar como avisado: si vuelve a reclamar
    // la misma factura, es un hecho nuevo.
    await olvidarAvisosDeReclamosRevertidos();

    // DESPUES de guardar, y consultando la base: lo que decide a quien avisar es
    // `avisado_en` y no el estado. La primera version comparaba el estado leido contra el
    // guardado, asi que una factura quedaba marcada como reclamada aunque el correo
    // hubiera fallado y no se avisaba nunca mas.
    const reclamos = await reclamosSinAvisar();
    // Cuando el CSV de ventas no trae NINGUNA columna de estado: ese es el caso en que
    // el panel no puede saber. Que un mes no tenga reclamos no es una anomalia.
    const ventas = filas.filter((f) => f.tipoDocumento === "venta");
    const sinEstado = ventas.length > 0 && !hayColumnaDeEstadoDeVenta(csvVenta);

    // DESPUES de guardar: si el correo falla, el dato ya esta y el panel lo muestra. El
    // envio y su resultado los maneja avisarReclamos, el mismo que usa la relectura desde
    // la pantalla — antes cada uno hacia lo suyo y solo el cron avisaba a soporte.
    const envio = await avisarReclamos(reclamos);
    // El sello, SOLO si salio: asi un correo caido se reintenta solo manana.
    if (envio?.enviado) await marcarReclamosAvisados(reclamos);

    // Y la constancia va en la misma fila de la corrida: sin esto no habia forma de
    // contestar "salio el correo?" mas que mirando el buzon.
    await registrarEjecucion(true, nuevas, undefined, {
      aviso: envio ?? undefined,
      diagnostico: sinEstado ? { periodos, csvVenta, pantallaVenta, camposApi } : undefined,
    });

    // Lo leído entra a Facturación (Recibidos, Archivo y, desde el corte, los libros). No tumba la corrida.
    const facturacion = await integrarRcvSii();
    if ("error" in facturacion) console.error("[finanzas-sii] integrar a Facturación:", facturacion.error);

    return NextResponse.json({
      ok: true,
      facturacion,
      documentos: filas.length,
      nuevos: nuevas,
      periodos,
      reclamosAvisados: reclamos.map((f) => f.folio),
      avisoEnviado: envio ? envio.enviado : null,
    });
  } catch (err) {
    const mensaje = err instanceof Error ? err.message : "Error desconocido";
    // Una lectura aislada que falla porque el SII no respondió se arregla sola en la siguiente: se registra sin
    // correo, y se avisa desde la segunda seguida. Lo demás (clave rechazada, error al guardar) se avisa al tiro.
    // Si no se puede saber cómo salió la anterior, se avisa.
    const avisar =
      !(err instanceof FallaDeLecturaSii) || (await ultimaEjecucionFallo().catch(() => true));
    await registrarEjecucion(false, nuevas, mensaje).catch((e) =>
      console.error("[cron finanzas-sii] no se pudo registrar la corrida fallida:", e)
    );
    if (avisar) await enviarCorreoSoporte(
      "Herramientas Finanzas: fallo la actualizacion diaria de facturas SII",
      `La corrida automatica de hoy no pudo actualizar las facturas del SII.\n\nError: ${mensaje}\n\nRevisa el dashboard en core.pertec.cl/finanzas y, si persiste, corre el scraper localmente para diagnosticar.`
    ).catch((e) => console.error("[cron finanzas-sii] no se pudo avisar a soporte de la falla:", e));
    else console.warn("[cron finanzas-sii] falla aislada del SII, sin correo; se reintenta en la próxima lectura:", mensaje);
    return NextResponse.json({ error: mensaje }, { status: 500 });
  }
}
