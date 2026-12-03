// Qué documentos se le ofrecen a un movimiento del banco al conciliar a mano: por RUT, monto exacto, nombre en la glosa…
// Datos INVENTADOS (el repositorio es público: acá no hay clientes, RUT ni montos reales).
//   npm run probar-candidatos-conciliacion
import assert from "node:assert/strict";
import { PUNTAJE_SUGERIDO, candidatosParaMovimiento, palabrasDeGlosa } from "../lib/fin/candidatos-conciliacion";
import type { DocumentoParaCalce, MovimientoParaCalce } from "../lib/fin/conciliacion-auto";

let n = 0;
const prueba = (nombre: string, f: () => void) => {
  f();
  n++;
  console.log(`  ok  ${nombre}`);
};

const RUT_A = "11.111.111-1";
const RUT_B = "22.222.222-2";
const HOY = "2026-12-03";
let seq = 0;
const doc = (p: Partial<DocumentoParaCalce> & { pendiente: number }): DocumentoParaCalce => ({
  id: `d${++seq}`, direccion: "recibido", tipoDte: 33, folio: String(100 + seq), fechaEmision: "2026-10-01", rutContraparte: RUT_A, razonSocial: "Proveedor de Prueba Ltda", porConciliar: false, fechaVencimiento: null, ...p,
});
const mov = (p: Partial<MovimientoParaCalce> = {}): MovimientoParaCalce => ({ id: "m1", fecha: "2026-11-10", glosa: "TRANSF. A 11111111-1 PROVEEDOR", monto: -100_000, contraparteRut: RUT_A, ...p });

console.log("Palabras de la glosa");
prueba("solo las que dicen quién es: sin palabras genéricas, números ni cosas cortas", () => {
  assert.deepEqual(palabrasDeGlosa("TRANSF. A 13728489-8 DAGOBER"), ["dagober"]);
  assert.deepEqual(palabrasDeGlosa("Pago Proveedores 123456785"), []);
  assert.deepEqual(palabrasDeGlosa("TRANSF. DE CONSTRUCTORA ÁNDES SPA"), ["constructora", "andes"]);
});

console.log("\nQué se ofrece");
prueba("un cargo ofrece facturas recibidas; un abono, las emitidas; nunca las que ya no deben nada", () => {
  const recibida = doc({ pendiente: 100_000 });
  const emitida = doc({ pendiente: 100_000, direccion: "emitido" });
  const pagada = doc({ pendiente: 0 });
  const r = candidatosParaMovimiento(mov(), [recibida, emitida, pagada], HOY);
  assert.deepEqual([...r.sugeridos, ...r.otros].map((c) => c.id), [recibida.id]);
  const a = candidatosParaMovimiento(mov({ monto: 100_000 }), [recibida, emitida, pagada], HOY);
  assert.deepEqual([...a.sugeridos, ...a.otros].map((c) => c.id), [emitida.id]);
  assert.equal(r.totalAbiertos, 1);
});
prueba("la única combinación exacta de un mismo RUT viene marcada de entrada", () => {
  const a = doc({ pendiente: 60_000 });
  const b = doc({ pendiente: 40_000 });
  const c = doc({ pendiente: 75_000 });
  const r = candidatosParaMovimiento(mov(), [a, b, c], HOY);
  assert.deepEqual([...r.preseleccion].sort(), [a.id, b.id].sort());
  assert.ok(r.sugeridos[0].razones.includes("calza_justo"));
  assert.deepEqual(r.sugeridos.slice(0, 2).map((x) => x.id).sort(), [a.id, b.id].sort());
});
prueba("si hay varias combinaciones exactas no se marca nada, pero se avisa que suman justo", () => {
  const a = doc({ pendiente: 100_000 });
  const b = doc({ pendiente: 100_000 });
  const r = candidatosParaMovimiento(mov(), [a, b], HOY);
  assert.deepEqual(r.preseleccion, []);
  assert.ok([...r.sugeridos, ...r.otros].every((c) => c.razones.includes("suma_justo")));
});
prueba("sin RUT en el movimiento, el mismo monto y el nombre de la glosa ordenan", () => {
  const exacta = doc({ pendiente: 100_000, rutContraparte: RUT_B, razonSocial: "Otra Empresa SpA" });
  const porNombre = doc({ pendiente: 80_000, rutContraparte: RUT_B, razonSocial: "Dagoberto Raidaroff" });
  const nada = doc({ pendiente: 70_000, rutContraparte: RUT_B, razonSocial: "Cualquier Cosa Ltda" });
  const r = candidatosParaMovimiento(mov({ contraparteRut: null, glosa: "TRANSF. A DAGOBER" }), [nada, porNombre, exacta], HOY);
  assert.deepEqual(r.sugeridos.map((x) => x.id), [exacta.id, porNombre.id]);
  assert.ok(r.sugeridos[0].razones.includes("mismo_monto"));
  assert.ok(r.sugeridos[1].razones.includes("nombre_en_glosa"));
  assert.deepEqual(r.otros.map((x) => x.id), [nada.id]);
  assert.deepEqual(r.preseleccion, []);
});
prueba("si el movimiento trae RUT, el nombre en la glosa no sugiere facturas de otro RUT; y se cuenta cuántas hay de ese RUT", () => {
  const otraPersona = doc({ pendiente: 80_000, rutContraparte: RUT_B, razonSocial: "Enrique Alfonso Cabrera" });
  const delRut = doc({ pendiente: 55_000 });
  const r = candidatosParaMovimiento(mov({ glosa: "TRANSF. A 11111111-1 ALFONSO" }), [otraPersona, delRut], HOY);
  assert.deepEqual(r.sugeridos.map((x) => x.id), [delRut.id], "la otra persona no se sugiere por compartir una palabra");
  assert.ok(!r.otros[0].razones.includes("nombre_en_glosa"));
  assert.equal(r.abiertosDelRut, 1);
  const sinFacturas = candidatosParaMovimiento(mov({ contraparteRut: "33.333.333-3", glosa: "TRANSF. A 33333333-3 ALFONSO" }), [otraPersona], HOY);
  assert.equal(sinFacturas.sugeridos.length, 0);
  assert.equal(sinFacturas.abiertosDelRut, 0);
  assert.equal(candidatosParaMovimiento(mov({ contraparteRut: null, glosa: "TRANSF. A ALFONSO" }), [otraPersona], HOY).abiertosDelRut, 0, "sin RUT no se cuenta");
});
prueba("el mismo RUT sin monto exacto sigue siendo sugerido; una factura posterior al pago baja", () => {
  const delRut = doc({ pendiente: 55_000 });
  const posterior = doc({ pendiente: 100_000, rutContraparte: RUT_B, fechaEmision: "2026-12-01" });
  const r = candidatosParaMovimiento(mov(), [delRut, posterior], HOY);
  assert.deepEqual(r.sugeridos.map((x) => x.id), [delRut.id]);
  assert.ok(r.sugeridos[0].score >= PUNTAJE_SUGERIDO);
  const p = r.otros[0];
  assert.equal(p.id, posterior.id);
  assert.ok(p.razones.includes("posterior") && p.razones.includes("mismo_monto"));
});
prueba("monto parecido, por conciliar y vencida se marcan", () => {
  const cercano = doc({ pendiente: 100_400, porConciliar: true, fechaVencimiento: "2026-11-01" });
  const r = candidatosParaMovimiento(mov(), [cercano], HOY);
  assert.deepEqual(r.sugeridos[0].razones.sort(), ["mismo_rut", "monto_cercano", "por_conciliar", "vencida"].sort());
  assert.equal(r.sugeridos[0].etiqueta, `FAC ${cercano.folio}`);
});
prueba("lo más reciente primero cuando el puntaje es igual", () => {
  const vieja = doc({ pendiente: 10_000, fechaEmision: "2026-01-05" });
  const nueva = doc({ pendiente: 20_000, fechaEmision: "2026-01-05" });
  const nueva2 = doc({ pendiente: 30_000, fechaEmision: "2026-01-20" });
  const r = candidatosParaMovimiento(mov(), [vieja, nueva, nueva2], HOY);
  assert.equal(r.sugeridos[0].id, nueva2.id);
});

console.log("\nBuscar");
prueba("la búsqueda encuentra por folio, nombre, RUT o monto y no repite sugeridos", () => {
  const a = doc({ pendiente: 123_456, folio: "9001", razonSocial: "Ferretería El Clavo" });
  const b = doc({ pendiente: 5_000, folio: "9002", razonSocial: "Transportes Rápidos", rutContraparte: RUT_B });
  const todos = [a, b, doc({ pendiente: 7_000 })];
  assert.deepEqual(candidatosParaMovimiento(mov(), todos, HOY, { busqueda: "9001" }).otros.map((x) => x.id), [a.id]);
  assert.deepEqual(candidatosParaMovimiento(mov(), todos, HOY, { busqueda: "ferreteria" }).otros.map((x) => x.id), [a.id]);
  assert.deepEqual(candidatosParaMovimiento(mov(), todos, HOY, { busqueda: "22222222" }).otros.map((x) => x.id), [b.id]);
  assert.deepEqual(candidatosParaMovimiento(mov(), todos, HOY, { busqueda: "123.456" }).otros.map((x) => x.id), [a.id]);
  const r = candidatosParaMovimiento(mov(), todos, HOY, { busqueda: "9001" });
  assert.deepEqual(r.sugeridos, []);
  assert.equal(r.totalAbiertos, 3);
});
prueba("se respetan los topes de la lista", () => {
  const muchos = Array.from({ length: 200 }, (_, i) => doc({ pendiente: 1_000 + i, folio: String(5000 + i) }));
  const r = candidatosParaMovimiento(mov({ contraparteRut: RUT_B }), muchos, HOY, { maxSugeridos: 5, maxOtros: 12 });
  assert.equal(r.sugeridos.length + r.otros.length <= 17, true);
  assert.equal(r.otros.length, 12);
  assert.equal(r.totalAbiertos, 200);
});

console.log(`\n${n} pruebas ok`);
