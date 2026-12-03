// Calce automático banco ↔ documentos: la regla que propone a qué facturas corresponde cada abono o cargo.
// Datos INVENTADOS (el repositorio es público: acá no hay clientes, RUT ni montos reales).
//   npm run probar-calce-auto
import assert from "node:assert/strict";
import {
  MAX_FACTURAS_POR_CALCE,
  calzarMovimientos,
  documentosParaCalce,
  dvRut,
  etiquetaDoc,
  motivoParaNoAplicar,
  movimientosParaCalce,
  pendienteDe,
  resolverPagoProgramado,
  rutDeGlosa,
  sugerenciasDeAbonos,
  sugerenciasDeCargos,
  type DocumentoParaCalce,
  type MovimientoParaCalce,
  type PagoParaCalce,
} from "../lib/fin/conciliacion-auto";
import { listaConciliada } from "../lib/fin/conciliaciones-lista";

let n = 0;
const prueba = (nombre: string, f: () => void) => {
  f();
  n++;
  console.log(`  ok  ${nombre}`);
};

const RUT_A = "11.111.111-1";
const RUT_B = "22.222.222-2";

let seq = 0;
const doc = (p: Partial<DocumentoParaCalce> & { pendiente: number }): DocumentoParaCalce => ({
  id: `d${++seq}`, direccion: "emitido", tipoDte: 33, folio: String(100 + seq), fechaEmision: "2026-10-01", rutContraparte: RUT_A, razonSocial: "Cliente de Prueba SpA", porConciliar: false, ...p,
});
const mov = (p: Partial<MovimientoParaCalce> & { monto: number }): MovimientoParaCalce => ({ id: `m${++seq}`, fecha: "2026-11-10", glosa: "TRANSF. DE CLIENTE DE PRUEBA", contraparteRut: RUT_A, ...p });

console.log("Calce exacto");
prueba("un abono = una factura", () => {
  const docs = [doc({ pendiente: 100_000 }), doc({ pendiente: 119_000 }), doc({ pendiente: 50_000 })];
  const m = mov({ monto: 119_000 });
  const r = calzarMovimientos([m], docs);
  assert.equal(r.calces.length, 1);
  assert.equal(r.calces[0].nivel, "exacto");
  assert.deepEqual(r.calces[0].documentoIds, [docs[1].id]);
  assert.equal(r.calces[0].diferencia, 0);
  assert.equal(r.sinCalce.length, 0);
});
prueba("un abono = varias facturas del mismo cliente", () => {
  const docs = [doc({ pendiente: 100_000 }), doc({ pendiente: 50_000 }), doc({ pendiente: 70_000 })];
  const r = calzarMovimientos([mov({ monto: 150_000 })], docs);
  assert.equal(r.calces[0].nivel, "exacto");
  assert.deepEqual([...r.calces[0].documentoIds].sort(), [docs[0].id, docs[1].id].sort());
});
prueba("el RUT se compara sin puntos ni guion", () => {
  const docs = [doc({ pendiente: 80_000, rutContraparte: "111111111" })];
  const r = calzarMovimientos([mov({ monto: 80_000, contraparteRut: "11111111-1" })], docs);
  assert.equal(r.calces[0].nivel, "exacto");
});
prueba("un cargo se calza con facturas RECIBIDAS, nunca con las emitidas", () => {
  const emitida = doc({ pendiente: 60_000 });
  const recibida = doc({ pendiente: 60_000, direccion: "recibido" });
  const r = calzarMovimientos([mov({ monto: -60_000 })], [emitida, recibida]);
  assert.equal(r.calces[0].nivel, "exacto");
  assert.deepEqual(r.calces[0].documentoIds, [recibida.id]);
  // Y un abono, con las emitidas.
  assert.deepEqual(calzarMovimientos([mov({ monto: 60_000 })], [emitida, recibida]).calces[0].documentoIds, [emitida.id]);
});
prueba("no calza con facturas de otro RUT ni con las posteriores al pago", () => {
  const otra = doc({ pendiente: 90_000, rutContraparte: RUT_B });
  const futura = doc({ pendiente: 90_000, fechaEmision: "2026-11-20" });
  const r = calzarMovimientos([mov({ monto: 90_000 })], [otra, futura]);
  assert.equal(r.calces.length, 0);
  assert.equal(r.sinCalce[0].motivo, "rut_sin_documentos");
});

console.log("\nAmbiguo y con diferencia");
prueba("dos facturas iguales y un abono: ambiguo, con la otra opción a la vista", () => {
  const a = doc({ pendiente: 100_000 });
  const b = doc({ pendiente: 100_000 });
  const r = calzarMovimientos([mov({ monto: 100_000 })], [a, b]);
  assert.equal(r.calces[0].nivel, "ambiguo");
  assert.equal(r.calces[0].alternativas.length, 1);
  assert.notDeepEqual(r.calces[0].documentoIds, r.calces[0].alternativas[0]);
});
prueba("una factura sola y una combinación que suman lo mismo: ambiguo", () => {
  const solo = doc({ pendiente: 150_000 });
  const x = doc({ pendiente: 100_000 });
  const y = doc({ pendiente: 50_000 });
  assert.equal(calzarMovimientos([mov({ monto: 150_000 })], [solo, x, y]).calces[0].nivel, "ambiguo");
});
prueba("dos abonos que reclaman la misma factura: los dos quedan ambiguos y disputados", () => {
  const unica = doc({ pendiente: 100_000 });
  const r = calzarMovimientos([mov({ monto: 100_000, fecha: "2026-11-10" }), mov({ monto: 100_000, fecha: "2026-11-12" })], [unica]);
  assert.equal(r.calces.length, 2);
  assert.ok(r.calces.every((c) => c.nivel === "ambiguo" && c.disputado));
});
prueba("diferencia chica (retención, redondeo): con diferencia, nunca exacto", () => {
  const d = doc({ pendiente: 100_000 });
  const c = calzarMovimientos([mov({ monto: 99_500 })], [d]).calces[0];
  assert.equal(c.nivel, "con_diferencia");
  assert.equal(c.diferencia, -500);
  assert.equal(c.suma, 100_000);
  // El banco movió de más: la diferencia es positiva.
  assert.equal(calzarMovimientos([mov({ monto: 100_400 })], [d]).calces[0].diferencia, 400);
});
prueba("la tolerancia crece con el monto: 0,5 % de un millón son $5.000", () => {
  const d = doc({ pendiente: 1_004_000 });
  assert.equal(calzarMovimientos([mov({ monto: 1_000_000 })], [d]).calces[0].nivel, "con_diferencia");
  assert.equal(calzarMovimientos([mov({ monto: 990_000 })], [d]).calces.length, 0);
});

console.log("\nSin calce");
prueba("sin RUT, RUT sin facturas y monto que no calza", () => {
  const docs = [doc({ pendiente: 100_000 }), doc({ pendiente: 50_000 })];
  const r = calzarMovimientos([mov({ monto: 100_000, contraparteRut: null }), mov({ monto: 100_000, contraparteRut: RUT_B }), mov({ monto: 10_000 })], docs);
  assert.deepEqual(r.sinCalce.map((s) => s.motivo), ["sin_rut", "rut_sin_documentos", "monto_no_calza"]);
  assert.equal(r.sinCalce[2].candidatos, 2);
});
prueba("un pago parcial (menos que cualquier factura) no se adivina", () => {
  assert.equal(calzarMovimientos([mov({ monto: 30_000 })], [doc({ pendiente: 100_000 }), doc({ pendiente: 80_000 })]).sinCalce[0].motivo, "monto_no_calza");
});
prueba("nada se propone con monto cero", () => assert.deepEqual(calzarMovimientos([mov({ monto: 0 })], [doc({ pendiente: 10 })]), { calces: [], sinCalce: [] }));

console.log("\nLímites");
prueba("muchas facturas abiertas: responde rápido y sin inventar", () => {
  // 40 facturas de montos «raros» que no suman el objetivo: la búsqueda tiene que podarse y terminar.
  const docs = Array.from({ length: 40 }, (_, i) => doc({ pendiente: 100_003 + i * 7_919 * (i % 5 === 0 ? 3 : 1), fechaEmision: `2026-${String(1 + (i % 9)).padStart(2, "0")}-15` }));
  const inicio = Date.now();
  const r = calzarMovimientos([mov({ monto: 1_234_567 })], docs);
  assert.ok(Date.now() - inicio < 3_000, "la búsqueda no puede colgarse");
  assert.ok(r.calces.every((c) => c.nivel !== "exacto" || c.suma === 1_234_567));
});
prueba(`un pago junta como mucho ${MAX_FACTURAS_POR_CALCE} facturas`, () => {
  const docs = Array.from({ length: MAX_FACTURAS_POR_CALCE + 1 }, (_, i) => doc({ pendiente: 10_000 * (i + 1) * (i + 1) + i }));
  const total = docs.reduce((s, d) => s + d.pendiente, 0);
  assert.equal(calzarMovimientos([mov({ monto: total })], docs).calces.filter((c) => c.nivel === "exacto").length, 0);
});

console.log("\nEntradas desde Tesorería");
prueba("movimientos: solo los que no se ligan a nada y con monto", () => {
  const base = { fecha: "2026-11-10", glosa: "x", contraparteRut: RUT_A };
  const r = movimientosParaCalce([{ id: "a", monto: 5, conciliaciones: 0, ...base }, { id: "b", monto: 5, conciliaciones: 1, ...base }, { id: "c", monto: 0, conciliaciones: 0, ...base }]);
  assert.deepEqual(r.map((x) => x.id), ["a"]);
});
prueba("documentos: lo que falta; por conciliar usa total menos aplicado; sin NC, guías, anulados ni cedidos", () => {
  const base = { fechaEmision: "2026-10-01", rutContraparte: RUT_A, razonSocial: "X", aplicado: 0, saldo: 0, porConciliar: false, cedido: false, estado: "vigente" as const, direccion: "emitido" as const };
  const r = documentosParaCalce([
    { id: "normal", tipoDte: 33, folio: "1", total: 119_000, ...base, saldo: 119_000 },
    { id: "parcial", tipoDte: 33, folio: "2", total: 200_000, ...base, aplicado: 50_000, saldo: 150_000 },
    { id: "porconciliar", tipoDte: 33, folio: "3", total: 300_000, ...base, aplicado: 100_000, saldo: 0, porConciliar: true },
    { id: "nc", tipoDte: 61, folio: "4", total: 10_000, ...base, saldo: 10_000 },
    { id: "guia", tipoDte: 52, folio: "5", total: 10_000, ...base, saldo: 10_000 },
    { id: "anulado", tipoDte: 33, folio: "6", total: 10_000, ...base, saldo: 10_000, estado: "anulado" as unknown as "vigente" },
    { id: "cedido", tipoDte: 33, folio: "7", total: 10_000, ...base, saldo: 10_000, cedido: true },
    { id: "saldada", tipoDte: 33, folio: "8", total: 10_000, ...base, saldo: 0 },
    { id: "compra", tipoDte: 46, folio: "9", total: 10_000, ...base, saldo: 10_000, direccion: "recibido" as const },
    { id: "venta46", tipoDte: 46, folio: "10", total: 10_000, ...base, saldo: 10_000 },
  ]);
  assert.deepEqual(r.map((d) => [d.id, d.pendiente]), [["normal", 119_000], ["parcial", 150_000], ["porconciliar", 200_000], ["compra", 10_000]]);
});

console.log("\nRUT dentro de la glosa del banco");
// RUT inventados con su dígito verificador bien (el repositorio es público).
const RUT_X = "12.345.678-5";
const cuerpoK = Array.from({ length: 60 }, (_, i) => String(20_000_000 + i)).find((c) => dvRut(c) === "K")!;
prueba("dígito verificador (módulo 11)", () => {
  assert.equal(dvRut("12345678"), "5");
  assert.equal(dvRut("11111111"), "1");
  assert.equal(dvRut("22222222"), "2");
  assert.ok(cuerpoK, "hay un cuerpo con dígito K entre los de prueba");
});
prueba("con guion, con o sin puntos", () => {
  assert.equal(rutDeGlosa("TRANSF. DE 12.345.678-5 EMPRESA DE PRUEBA"), "12345678-5");
  assert.equal(rutDeGlosa("TRANSF. DE 12345678-5 EMPRESA DE PRUEBA"), "12345678-5");
});
prueba("pegado y sin guion: «Pago Proveedores 123456785»", () => {
  assert.equal(rutDeGlosa("Pago Proveedores 123456785"), "12345678-5");
  assert.equal(rutDeGlosa("RECHAZO DE PAGO 123456785"), "12345678-5");
});
prueba("dígito K, en mayúscula o minúscula", () => {
  assert.equal(rutDeGlosa(`Pago Proveedores ${cuerpoK}K`), `${cuerpoK}-K`);
  assert.equal(rutDeGlosa(`Pago Proveedores ${cuerpoK}k`), `${cuerpoK}-K`);
  assert.equal(rutDeGlosa(`TRANSF. DE ${cuerpoK}-k X`), `${cuerpoK}-K`);
});
prueba("con el dígito equivocado no es un RUT (ni con guion ni sin él)", () => {
  assert.equal(rutDeGlosa("Pago Proveedores 123456786"), null);
  assert.equal(rutDeGlosa("TRANSF. A 12345678-9 PERSONA"), null);
});
prueba("números de nómina, impuestos, fechas y montos no se toman por RUT", () => {
  for (const g of ["PAGO BDP TGR 23084407816", "BDP PREVIRED 23084093308", "NOMINA02.12.2026", "NOMINA13.11.2026", "PAYU UBER TRIP", "ABONO OP. FACTORING", "COM MANTENCION PLAN CUENTA E", "", null, undefined]) assert.equal(rutDeGlosa(g), null, String(g));
});
prueba("el movimiento usa el RUT que informó el banco; si no, el de la glosa", () => {
  const base = { fecha: "2026-11-13", conciliaciones: 0 };
  const r = movimientosParaCalce([
    { id: "a", monto: 100, glosa: "Pago Proveedores 123456785", contraparteRut: null, ...base },
    { id: "b", monto: 100, glosa: "Pago Proveedores 123456785", contraparteRut: "99999999-9", ...base },
    { id: "c", monto: 100, glosa: "ABONO OP. FACTORING", contraparteRut: null, ...base },
  ]);
  assert.deepEqual(r.map((x) => x.contraparteRut), ["12345678-5", "99999999-9", null]);
});

console.log("\nLo que se ofrece conciliar de un clic");
prueba("«Pago Proveedores <RUT>» calza con la factura de ese cliente por ese monto, y con las «por conciliar» también", () => {
  const abierta = doc({ pendiente: 1_234_560, rutContraparte: RUT_X });
  const otra = doc({ pendiente: 1_200_000, rutContraparte: RUT_X });
  const vieja = doc({ pendiente: 777_000, rutContraparte: RUT_X, porConciliar: true });
  const movs = movimientosParaCalce([
    { id: "m1", fecha: "2026-11-13", glosa: "Pago Proveedores 123456785", monto: 1_234_560, contraparteRut: null, conciliaciones: 0 },
    { id: "m2", fecha: "2026-11-14", glosa: "Pago Proveedores 123456785", monto: 777_000, contraparteRut: null, conciliaciones: 0 },
  ]);
  const s = sugerenciasDeAbonos(movs, [abierta, otra, vieja]);
  assert.deepEqual(s.map((x) => [x.movimientoId, x.documentoIds]), [["m1", [abierta.id]], ["m2", [vieja.id]]]);
});
prueba("solo abonos con facturas emitidas, y solo los exactos: ni ambiguos, ni con diferencia, ni disputados", () => {
  const unica = doc({ pendiente: 100_000 });
  const gemelaA = doc({ pendiente: 50_000, rutContraparte: RUT_B });
  const gemelaB = doc({ pendiente: 50_000, rutContraparte: RUT_B });
  const compra = doc({ pendiente: 30_000, direccion: "recibido" });
  const movs = [
    mov({ id: "ok", monto: 100_000 }),
    mov({ id: "ambiguo", monto: 50_000, contraparteRut: RUT_B }),
    mov({ id: "diferencia", monto: 99_900, contraparteRut: RUT_A, fecha: "2026-11-11" }),
    mov({ id: "cargo", monto: -30_000 }),
  ];
  assert.deepEqual(sugerenciasDeAbonos(movs, [unica, gemelaA, gemelaB, compra]).map((x) => x.movimientoId), ["ok"]);
  // Si dos abonos se disputan la misma factura, ninguno se ofrece.
  assert.deepEqual(sugerenciasDeAbonos([mov({ id: "x", monto: 100_000 }), mov({ id: "y", monto: 100_000, fecha: "2026-11-12" })], [unica]), []);
});
prueba("lo pendiente de un documento y su nombre corto", () => {
  assert.equal(pendienteDe({ porConciliar: false, total: 119_000, aplicado: 0, saldo: 119_000 }), 119_000);
  assert.equal(pendienteDe({ porConciliar: true, total: 300_000, aplicado: 100_000, saldo: 0 }), 200_000);
  assert.equal(pendienteDe({ porConciliar: true, total: 100_000, aplicado: 120_000, saldo: 0 }), 0);
  assert.equal(etiquetaDoc({ tipoDte: 33, folio: "224" }), "FAC 224");
  assert.equal(etiquetaDoc({ tipoDte: 61, folio: "5" }), "NC 5");
});

console.log("\nAntes de aplicar");
prueba("solo se aplica un abono con facturas emitidas del mismo cliente que suman justo", () => {
  const a = doc({ pendiente: 60_000 });
  const b = doc({ pendiente: 40_000 });
  assert.equal(motivoParaNoAplicar({ monto: 100_000 }, [a, b]), null);
  assert.match(motivoParaNoAplicar({ monto: -100_000 }, [a, b]) ?? "", /cargo se concilia con facturas recibidas/);
  assert.match(motivoParaNoAplicar({ monto: 100_000 }, []) ?? "", /elegir/);
  assert.match(motivoParaNoAplicar({ monto: 100_001 }, [a, b]) ?? "", /suman 100000 y el abono es 100001/);
  assert.match(motivoParaNoAplicar({ monto: 100_000 }, [a, a]) ?? "", /repetida/);
  assert.match(motivoParaNoAplicar({ monto: 100_000 }, [a, doc({ pendiente: 40_000, rutContraparte: RUT_B })]) ?? "", /distintos clientes/);
  assert.match(motivoParaNoAplicar({ monto: 100_000 }, [a, doc({ pendiente: 40_000, direccion: "recibido" })]) ?? "", /emitidas/);
  const muchas = Array.from({ length: MAX_FACTURAS_POR_CALCE + 1 }, () => doc({ pendiente: 1_000 }));
  assert.match(motivoParaNoAplicar({ monto: 1_000 * muchas.length }, muchas) ?? "", /hasta 8/);
});

console.log("\nCargos con facturas recibidas");
const compra = (p: Partial<DocumentoParaCalce> & { pendiente: number }) => doc({ direccion: "recibido", rutContraparte: RUT_B, razonSocial: "Proveedor de Prueba Ltda", ...p });
prueba("un cargo calza con la factura recibida de ese proveedor por ese monto", () => {
  const f1 = compra({ pendiente: 238_000 });
  const f2 = compra({ pendiente: 119_000 });
  const movs = movimientosParaCalce([{ id: "c1", fecha: "2026-11-20", glosa: "TRANSF. A 22.222.222-2 PROVEEDOR", monto: -357_000, contraparteRut: null, conciliaciones: 0 }]);
  const s = sugerenciasDeCargos(movs, [f1, f2]);
  assert.equal(s.length, 1);
  assert.deepEqual([...s[0].documentoIds].sort(), [f1.id, f2.id].sort());
  assert.equal(s[0].suma, 357_000);
});
prueba("un cargo no se calza con facturas EMITIDAS, ni un abono con las recibidas", () => {
  const emitida = doc({ pendiente: 50_000, rutContraparte: RUT_B });
  const recibida = compra({ pendiente: 50_000 });
  const cargo = mov({ id: "cargo", monto: -50_000, contraparteRut: RUT_B });
  const abono = mov({ id: "abono", monto: 50_000, contraparteRut: RUT_B });
  assert.deepEqual(sugerenciasDeCargos([cargo, abono], [emitida, recibida]).map((x) => [x.movimientoId, x.documentoIds]), [["cargo", [recibida.id]]]);
  assert.deepEqual(sugerenciasDeAbonos([cargo, abono], [emitida, recibida]).map((x) => [x.movimientoId, x.documentoIds]), [["abono", [emitida.id]]]);
});
prueba("solo cargos exactos: ni ambiguos, ni con diferencia, ni disputados, ni de otro proveedor", () => {
  const unica = compra({ pendiente: 80_000 });
  const gemelaA = compra({ pendiente: 30_000, rutContraparte: RUT_A });
  const gemelaB = compra({ pendiente: 30_000, rutContraparte: RUT_A });
  const movs = [
    mov({ id: "ok", monto: -80_000, contraparteRut: RUT_B }),
    mov({ id: "ambiguo", monto: -30_000, contraparteRut: RUT_A }),
    mov({ id: "diferencia", monto: -79_900, contraparteRut: RUT_B, fecha: "2026-11-11" }),
    mov({ id: "otro", monto: -80_000, contraparteRut: "33.333.333-3", fecha: "2026-11-12" }),
  ];
  assert.deepEqual(sugerenciasDeCargos(movs, [unica, gemelaA, gemelaB]).map((x) => x.movimientoId), ["ok"]);
  assert.deepEqual(sugerenciasDeCargos([mov({ id: "x", monto: -80_000, contraparteRut: RUT_B }), mov({ id: "y", monto: -80_000, contraparteRut: RUT_B, fecha: "2026-11-12" })], [unica]), []);
});
prueba("una factura recibida ya pagada o «por conciliar» (pagada fuera del Core) también calza por lo que falta", () => {
  const pagadaFuera = compra({ pendiente: 500_000, porConciliar: true });
  const yaPagada = compra({ pendiente: 0 });
  const documentos = documentosParaCalce([
    { id: "a", direccion: "recibido", tipoDte: 33, folio: "1", fechaEmision: "2026-09-01", rutContraparte: RUT_B, razonSocial: "P", total: 700_000, aplicado: 200_000, saldo: 0, porConciliar: true, cedido: false, estado: "vigente" },
    { id: "b", direccion: "recibido", tipoDte: 33, folio: "2", fechaEmision: "2026-09-02", rutContraparte: RUT_B, razonSocial: "P", total: 100_000, aplicado: 100_000, saldo: 0, porConciliar: false, cedido: false, estado: "vigente" },
    { id: "c", direccion: "recibido", tipoDte: 61, folio: "3", fechaEmision: "2026-09-03", rutContraparte: RUT_B, razonSocial: "P", total: 50_000, aplicado: 0, saldo: 0, porConciliar: false, cedido: false, estado: "vigente" },
  ]);
  assert.deepEqual(documentos.map((d) => [d.id, d.pendiente]), [["a", 500_000]], "solo la que aún falta; ni la pagada ni la nota de crédito");
  const s = sugerenciasDeCargos([mov({ id: "m", monto: -500_000, contraparteRut: RUT_B })], [{ ...pagadaFuera, id: "a", fechaEmision: "2026-09-01" }, yaPagada]);
  assert.deepEqual(s.map((x) => x.documentoIds), [["a"]]);
});
prueba("antes de aplicar un cargo: facturas recibidas, de un solo proveedor, que sumen justo", () => {
  const a = compra({ pendiente: 60_000 });
  const b = compra({ pendiente: 40_000 });
  assert.equal(motivoParaNoAplicar({ monto: -100_000 }, [a, b]), null);
  assert.match(motivoParaNoAplicar({ monto: -100_000 }, [a, doc({ pendiente: 40_000, rutContraparte: RUT_B })]) ?? "", /cargo se concilia con facturas recibidas/);
  assert.match(motivoParaNoAplicar({ monto: -100_000 }, [a, compra({ pendiente: 40_000, rutContraparte: RUT_A })]) ?? "", /distintos proveedores/);
  assert.match(motivoParaNoAplicar({ monto: -100_001 }, [a, b]) ?? "", /suman 100000 y el cargo es 100001/);
  assert.match(motivoParaNoAplicar({ monto: -100_000 }, [a, a]) ?? "", /repetida/);
  assert.match(motivoParaNoAplicar({ monto: 0 }, [a]) ?? "", /no tiene monto/);
});

console.log("\nPagos programados que ya existen");
const pago = (p: Partial<PagoParaCalce> & { aplicaciones: PagoParaCalce["aplicaciones"] }): PagoParaCalce => ({
  id: `p${++seq}`, numero: `PAG-00000${seq % 10}`, estado: "programado", movimientoId: null, monto: p.aplicaciones.reduce((s, a) => s + a.monto, 0), ...p,
});
prueba("sin pago programado para esas facturas, nace el pago al conciliar", () => {
  const a = compra({ pendiente: 100_000 });
  assert.deepEqual(resolverPagoProgramado([a], -100_000, []), { tipo: "nuevo" });
  const deOtra = pago({ aplicaciones: [{ documentoId: "otra-factura", monto: 100_000 }] });
  assert.deepEqual(resolverPagoProgramado([a], -100_000, [deOtra]), { tipo: "nuevo" });
});
prueba("un pago ya hecho, anulado o ligado al banco no cuenta como programado", () => {
  const a = compra({ pendiente: 100_000 });
  const apl = [{ documentoId: a.id, monto: 100_000 }];
  assert.deepEqual(resolverPagoProgramado([a], -100_000, [pago({ aplicaciones: apl, estado: "pagado" }), pago({ aplicaciones: apl, estado: "anulado" })]), { tipo: "nuevo" });
});
prueba("un pago programado que cubre justo esas facturas y ese monto se liga (no se crea otro)", () => {
  const a = compra({ pendiente: 60_000 });
  const b = compra({ pendiente: 40_000 });
  const p = pago({ numero: "PAG-000042", aplicaciones: [{ documentoId: a.id, monto: 60_000 }, { documentoId: b.id, monto: 40_000 }] });
  assert.deepEqual(resolverPagoProgramado([a, b], -100_000, [p]), { tipo: "liga", pagoId: p.id, numero: "PAG-000042" });
});
prueba("un pago programado que no calza igual no se toca: lo decide una persona", () => {
  const a = compra({ pendiente: 60_000 });
  const b = compra({ pendiente: 40_000 });
  // cubre además otra factura
  const masGrande = pago({ numero: "PAG-000050", aplicaciones: [{ documentoId: a.id, monto: 60_000 }, { documentoId: b.id, monto: 40_000 }, { documentoId: "extra", monto: 10_000 }] });
  assert.deepEqual(resolverPagoProgramado([a, b], -100_000, [masGrande]), { tipo: "choca", numero: "PAG-000050" });
  // cubre solo una de las dos
  const parcial = pago({ numero: "PAG-000051", aplicaciones: [{ documentoId: a.id, monto: 60_000 }] });
  assert.deepEqual(resolverPagoProgramado([a, b], -100_000, [parcial]), { tipo: "choca", numero: "PAG-000051" });
  // otro monto (por ejemplo, la factura cambió por una nota de crédito)
  const otroMonto = pago({ numero: "PAG-000052", aplicaciones: [{ documentoId: a.id, monto: 70_000 }, { documentoId: b.id, monto: 40_000 }] });
  assert.deepEqual(resolverPagoProgramado([a, b], -100_000, [otroMonto]), { tipo: "choca", numero: "PAG-000052" });
  // dos pagos programados para la misma factura
  const p1 = pago({ numero: "PAG-000053", aplicaciones: [{ documentoId: a.id, monto: 60_000 }] });
  const p2 = pago({ numero: "PAG-000054", aplicaciones: [{ documentoId: a.id, monto: 60_000 }] });
  assert.equal(resolverPagoProgramado([a], -60_000, [p1, p2]).tipo, "choca");
});

console.log("\nLista de lo ya conciliado");
prueba("cada cobro y pago ligado a un movimiento, con sus facturas, del más reciente al más antiguo", () => {
  const documentos = [
    { id: "f1", tipoDte: 33, folio: "224", razonSocial: "Cliente de Prueba SpA", rutContraparte: RUT_A },
    { id: "f2", tipoDte: 33, folio: "148", razonSocial: null, rutContraparte: RUT_B },
    { id: "f3", tipoDte: 33, folio: "9", razonSocial: "Proveedor de Prueba Ltda", rutContraparte: RUT_B },
  ];
  const movimientos = [
    { id: "m1", fecha: "2026-11-13", glosa: "Pago Proveedores 123456785", monto: 100_000 },
    { id: "m2", fecha: "2026-04-09", glosa: "Pago Proveedores 987654321", monto: 60_000 },
    { id: "m3", fecha: "2026-05-02", glosa: "TRANSF. A PROVEEDOR", monto: -40_000 },
  ];
  const r = listaConciliada({
    cobros: [
      { id: "c-viejo", numero: "COB-000001", fecha: "2026-04-10", monto: 60_000, estado: "registrado", movimientoId: "m2", referencia: "Conciliado desde el banco: FAC 148", aplicaciones: [{ documentoId: "f2", monto: 60_000 }] },
      { id: "c-nuevo", numero: "COB-000002", fecha: "2026-11-13", monto: 100_000, estado: "registrado", movimientoId: "m1", referencia: null, aplicaciones: [{ documentoId: "f1", monto: 100_000 }] },
      { id: "c-anulado", numero: "COB-000003", fecha: "2026-11-14", monto: 5_000, estado: "anulado", movimientoId: "m1", referencia: null, aplicaciones: [] },
      { id: "c-sin-banco", numero: "COB-000004", fecha: "2026-11-15", monto: 7_000, estado: "registrado", movimientoId: null, referencia: null, aplicaciones: [] },
    ],
    pagos: [
      { id: "p-ok", numero: "PAG-000001", fechaPago: "2026-05-02", fechaProgramada: null, monto: 40_000, estado: "pagado", movimientoId: "m3", referencia: null, aplicaciones: [{ documentoId: "f3", monto: 40_000 }] },
      { id: "p-programado", numero: "PAG-000002", fechaPago: null, fechaProgramada: "2026-06-01", monto: 1_000, estado: "programado", movimientoId: "m3", referencia: null, aplicaciones: [] },
    ],
    movimientos,
    documentos,
  });
  assert.deepEqual(r.cobros.map((c) => c.numero), ["COB-000002", "COB-000001"], "el más reciente primero; sin anulados ni sin banco");
  assert.deepEqual(r.cobros[0], { id: "c-nuevo", tipo: "cobro", numero: "COB-000002", movimientoId: "m1", compartido: false, fecha: "2026-11-13", glosa: "Pago Proveedores 123456785", monto: 100_000, documentos: [{ id: "f1", etiqueta: "FAC 224", nombre: "Cliente de Prueba SpA", monto: 100_000 }], referencia: null });
  assert.equal(r.cobros[1].documentos[0].nombre, RUT_B, "sin nombre, se muestra el RUT");
  assert.equal(r.cobros[1].referencia, "Conciliado desde el banco: FAC 148");
  assert.deepEqual(r.pagos.map((p) => [p.numero, p.monto, p.glosa]), [["PAG-000001", 40_000, "TRANSF. A PROVEEDOR"]], "el pago programado no cuenta; el cargo se muestra en positivo");
});
prueba("una nómina del banco es un movimiento con varios pagos: cada fila muestra solo lo que pagó, y se avisa que es compartido", () => {
  const r = listaConciliada({
    cobros: [],
    pagos: [
      { id: "p1", numero: "PAG-000010", fechaPago: "2026-11-30", fechaProgramada: null, monto: 30_000, estado: "pagado", movimientoId: "mn", referencia: null, aplicaciones: [{ documentoId: "f1", monto: 30_000 }] },
      { id: "p2", numero: "PAG-000011", fechaPago: "2026-11-30", fechaProgramada: null, monto: 20_000, estado: "pagado", movimientoId: "mn", referencia: null, aplicaciones: [{ documentoId: "f2", monto: 20_000 }] },
      { id: "p3", numero: "PAG-000012", fechaPago: "2026-11-29", fechaProgramada: null, monto: 7_000, estado: "pagado", movimientoId: "m-solo", referencia: null, aplicaciones: [] },
    ],
    movimientos: [{ id: "mn", fecha: "2026-11-30", glosa: "NOMINA30.11.2026", monto: -100_000 }, { id: "m-solo", fecha: "2026-11-29", glosa: "TRANSF. A PROVEEDOR", monto: -7_000 }],
    documentos: [],
  });
  const por = Object.fromEntries(r.pagos.map((p) => [p.numero, p]));
  assert.deepEqual([por["PAG-000010"].monto, por["PAG-000010"].compartido], [30_000, true]);
  assert.deepEqual([por["PAG-000011"].monto, por["PAG-000011"].compartido], [20_000, true]);
  assert.deepEqual([por["PAG-000012"].monto, por["PAG-000012"].compartido], [7_000, false], "un pago que está solo en su movimiento muestra el monto del banco");
  assert.equal(new Set(r.pagos.map((p) => p.movimientoId)).size, 2);
});
prueba("si el movimiento ya no está a la vista, se usa la fecha y el monto del cobro; una factura que no está se avisa", () => {
  const r = listaConciliada({
    cobros: [{ id: "c", numero: "COB-000009", fecha: "2026-03-03", monto: 8_000, estado: "registrado", movimientoId: "m-lejano", referencia: null, aplicaciones: [{ documentoId: "no-existe", monto: 8_000 }] }],
    pagos: [],
    movimientos: [],
    documentos: [],
  });
  assert.equal(r.cobros[0].fecha, "2026-03-03");
  assert.equal(r.cobros[0].glosa, null);
  assert.equal(r.cobros[0].monto, 8_000);
  assert.equal(r.cobros[0].documentos[0].nombre, "(ya no está a la vista)");
});

console.log(`\n${n} pruebas ok`);
