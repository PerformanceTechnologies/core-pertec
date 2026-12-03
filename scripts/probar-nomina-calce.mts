// Conciliar un cargo de nómina de pago masivo con las facturas recibidas de cada proveedor.
// Datos INVENTADOS (el repositorio es público: acá no hay proveedores, personas, RUT ni montos reales).
//   npm run probar-nomina-calce
import assert from "node:assert/strict";
import { calzarNomina, pagoEjecutado, resumenDeNomina, type LineaDeNomina } from "../lib/fin/nomina-calce";
import { rutComparable } from "../lib/fin/reglas";
import type { DocumentoParaCalce, PagoParaCalce } from "../lib/fin/conciliacion-auto";

let n = 0;
const prueba = (nombre: string, f: () => void) => {
  f();
  n++;
  console.log(`  ok  ${nombre}`);
};

const RUT_A = "11.111.111-1";
const RUT_B = "22.222.222-2";
const RUT_PERSONA = "44.444.444-4";
const FECHA = "2026-11-30";
let seq = 0;
const doc = (p: Partial<DocumentoParaCalce> & { pendiente: number }): DocumentoParaCalce => ({
  id: `d${++seq}`, direccion: "recibido", tipoDte: 33, folio: String(100 + seq), fechaEmision: "2026-11-01", rutContraparte: RUT_A, razonSocial: "Proveedor A Ltda", porConciliar: false, fechaVencimiento: null, ...p,
});
const linea = (p: Partial<LineaDeNomina> & { monto: number }): LineaDeNomina => ({ idLinea: `l${++seq}`, rut: RUT_A, nombre: "Proveedor A Ltda", estado: "Pagado", ...p });
const proveedores = (...ruts: string[]) => new Set(ruts.map((r) => rutComparable(r) ?? ""));

console.log("Qué se ofrece conciliar");
prueba("un pago a un proveedor calza con su factura abierta del mismo monto", () => {
  const f = doc({ pendiente: 119_000 });
  const l = linea({ monto: 119_000 });
  const r = calzarNomina({ lineas: [l] }, [f], proveedores(RUT_A), [], FECHA);
  assert.equal(r.pagos.length, 1);
  assert.deepEqual(r.pagos[0].documentoIds, [f.id]);
  assert.deepEqual(r.pagos[0].resolucion, { tipo: "nuevo" });
  assert.equal(r.sumaCalzada, 119_000);
  assert.equal(r.sinCalce.length, 0);
});
prueba("un pago que cubre varias facturas del mismo proveedor", () => {
  const a = doc({ pendiente: 100_000 });
  const b = doc({ pendiente: 50_000 });
  const c = doc({ pendiente: 70_000 });
  const r = calzarNomina({ lineas: [linea({ monto: 150_000 })] }, [a, b, c], proveedores(RUT_A), [], FECHA);
  assert.deepEqual([...r.pagos[0].documentoIds].sort(), [a.id, b.id].sort());
});
prueba("varios proveedores en una misma nómina: cada uno con lo suyo", () => {
  const fa = doc({ pendiente: 80_000 });
  const fb = doc({ pendiente: 30_000, rutContraparte: RUT_B, razonSocial: "Proveedor B SpA" });
  const r = calzarNomina(
    { lineas: [linea({ idLinea: "la", monto: 80_000 }), linea({ idLinea: "lb", rut: RUT_B, nombre: "Proveedor B SpA", monto: 30_000 })] },
    [fa, fb], proveedores(RUT_A, RUT_B), [], FECHA,
  );
  assert.deepEqual(r.pagos.map((p) => [p.idLinea, p.documentoIds]), [["la", [fa.id]], ["lb", [fb.id]]]);
  assert.equal(r.sumaCalzada, 110_000);
});
prueba("una factura posterior al cargo no se paga antes de existir", () => {
  const futura = doc({ pendiente: 90_000, fechaEmision: "2026-12-05" });
  const r = calzarNomina({ lineas: [linea({ monto: 90_000 })] }, [futura], proveedores(RUT_A), [], FECHA);
  assert.equal(r.pagos.length, 0);
  assert.equal(r.sinCalce[0].motivo, "monto_no_calza");
});

console.log("\nLo que no se ofrece");
prueba("un pago a un RUT que no es proveedor no se muestra: solo se cuenta, sin nombre ni RUT", () => {
  const r = calzarNomina(
    { lineas: [linea({ rut: RUT_PERSONA, nombre: "Persona de Prueba", monto: 1_200_000 }), linea({ rut: RUT_PERSONA, nombre: "Persona de Prueba", monto: 300_000 })] },
    [doc({ pendiente: 1_200_000 })], proveedores(RUT_A), [], FECHA,
  );
  assert.equal(r.pagos.length, 0);
  assert.equal(r.sinCalce.length, 0);
  assert.deepEqual(r.otras, { n: 2, monto: 1_500_000 });
  assert.ok(!JSON.stringify(r).includes("Persona de Prueba"), "el nombre no sale en ninguna parte del resultado");
});
prueba("un pago rechazado o en proceso no se concilia", () => {
  const f = doc({ pendiente: 40_000 });
  const r = calzarNomina({ lineas: [linea({ monto: 40_000, estado: "Rechazado" }), linea({ monto: 5_000, estado: "En proceso" })] }, [f], proveedores(RUT_A), [], FECHA);
  assert.equal(r.pagos.length, 0);
  assert.deepEqual(r.noPagadas, { n: 2, monto: 45_000 });
  assert.equal(pagoEjecutado("Pagado"), true);
  assert.equal(pagoEjecutado("Rechazado"), false);
});
prueba("un proveedor conocido cuyo pago no calza exacto se muestra aparte, con el porqué", () => {
  const f = doc({ pendiente: 100_000 });
  const r = calzarNomina(
    { lineas: [linea({ idLinea: "dif", monto: 99_000 }), linea({ idLinea: "sinfac", rut: RUT_B, nombre: "Proveedor B SpA", monto: 20_000 })] },
    [f], proveedores(RUT_A, RUT_B), [], FECHA,
  );
  assert.equal(r.pagos.length, 0);
  assert.deepEqual(r.sinCalce.map((s) => [s.idLinea, s.motivo]), [["dif", "monto_no_calza"], ["sinfac", "sin_facturas_abiertas"]]);
  assert.equal(r.sinCalce[0].nombre, "Proveedor A Ltda");
});
prueba("sin nombre en el banco se usa el RUT", () => {
  const r = calzarNomina({ lineas: [linea({ nombre: null, monto: 10_000 })] }, [], proveedores(RUT_A), [], FECHA);
  assert.equal(r.sinCalce[0].nombre, RUT_A);
});
prueba("dos pagos que reclaman la misma factura: ninguno se ofrece", () => {
  const f = doc({ pendiente: 60_000 });
  const r = calzarNomina({ lineas: [linea({ idLinea: "x", monto: 60_000 }), linea({ idLinea: "y", monto: 60_000 })] }, [f], proveedores(RUT_A), [], FECHA);
  assert.equal(r.pagos.length, 0);
  assert.equal(r.sinCalce.length, 2);
});
prueba("dos pagos iguales y dos facturas iguales: es ambiguo, lo decide una persona", () => {
  const a = doc({ pendiente: 50_000 });
  const b = doc({ pendiente: 50_000 });
  const r = calzarNomina({ lineas: [linea({ idLinea: "x", monto: 50_000 }), linea({ idLinea: "y", monto: 50_000 })] }, [a, b], proveedores(RUT_A), [], FECHA);
  assert.equal(r.pagos.length, 0);
});

console.log("\nPagos programados");
const programado = (p: Partial<PagoParaCalce> & { aplicaciones: PagoParaCalce["aplicaciones"] }): PagoParaCalce => ({
  id: `p${++seq}`, numero: "PAG-000007", estado: "programado", movimientoId: null, monto: p.aplicaciones.reduce((s, a) => s + a.monto, 0), ...p,
});
prueba("si la factura ya tenía ese pago programado, se liga (no se crea otro)", () => {
  const f = doc({ pendiente: 70_000 });
  const p = programado({ numero: "PAG-000042", aplicaciones: [{ documentoId: f.id, monto: 70_000 }] });
  const r = calzarNomina({ lineas: [linea({ monto: 70_000 })] }, [f], proveedores(RUT_A), [p], FECHA);
  assert.deepEqual(r.pagos[0].resolucion, { tipo: "liga", pagoId: p.id, numero: "PAG-000042" });
});
prueba("si el pago programado no calza igual, no se ofrece", () => {
  const f = doc({ pendiente: 70_000 });
  const g = doc({ pendiente: 5_000 });
  const p = programado({ numero: "PAG-000043", aplicaciones: [{ documentoId: f.id, monto: 70_000 }, { documentoId: g.id, monto: 5_000 }] });
  const r = calzarNomina({ lineas: [linea({ monto: 70_000 })] }, [f, g], proveedores(RUT_A), [p], FECHA);
  assert.equal(r.pagos.length, 0);
  assert.deepEqual([r.sinCalce[0].motivo, r.sinCalce[0].pagoProgramado], ["pago_programado_distinto", "PAG-000043"]);
});

console.log("\nResumen para la bandeja");
prueba("el resumen cuenta pagos, proveedores que calzan y lo que suman", () => {
  const f = doc({ pendiente: 80_000 });
  const nomina = { idNomina: "460000001", monto: 1_000_000, lineas: [linea({ monto: 80_000 }), linea({ rut: RUT_PERSONA, monto: 920_000 })] };
  const r = calzarNomina(nomina, [f], proveedores(RUT_A), [], FECHA);
  assert.deepEqual(resumenDeNomina(nomina, r), { idNomina: "460000001", pagos: 2, proveedores: 1, suma: 80_000, total: 1_000_000 });
});

console.log(`\n${n} pruebas ok`);
