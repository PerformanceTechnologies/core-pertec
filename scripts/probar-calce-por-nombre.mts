// Calce de cargos SIN RUT con facturas recibidas por el nombre del proveedor en la glosa (más monto exacto).
// Datos INVENTADOS (el repositorio es público: acá no hay proveedores, personas, RUT ni montos reales).
//   npm run probar-calce-nombre
import assert from "node:assert/strict";
import { palabrasDeNombre, sugerenciasDeCargosPorNombre } from "../lib/fin/calce-por-nombre";
import { sugerenciasDeCargos, type DocumentoParaCalce, type MovimientoParaCalce } from "../lib/fin/conciliacion-auto";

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
  id: `d${++seq}`, direccion: "recibido", tipoDte: 33, folio: String(100 + seq), fechaEmision: "2026-11-01", rutContraparte: RUT_A, razonSocial: "Ferreteria Quillota Ltda", porConciliar: false, fechaVencimiento: null, ...p,
});
const mov = (p: Partial<MovimientoParaCalce> & { monto: number }): MovimientoParaCalce => ({ id: `m${++seq}`, fecha: "2026-11-30", glosa: "PAGO FERRETERIA QUILLOTA", contraparteRut: null, ...p });

console.log("Reconocer al proveedor por la glosa");
prueba("las palabras que sirven: sin genéricas, sin números, sin tildes", () => {
  assert.deepEqual(palabrasDeNombre("PAGO ASESORIAS PÉREZ 12345 SERVICIOS"), ["perez"]);
  assert.deepEqual(palabrasDeNombre("TRANSF. A FERRETERIA QUILLOTA"), ["ferreteria", "quillota"]);
  assert.deepEqual(palabrasDeNombre("PAGO CHILE"), []);
});

console.log("Cuándo se ofrece");
prueba("sin RUT, el nombre está en la glosa y la factura suma justo: se ofrece, diciendo por qué", () => {
  const f = doc({ pendiente: 238_000 });
  const m = mov({ monto: -238_000 });
  const r = sugerenciasDeCargosPorNombre([m], [f]);
  assert.equal(r.length, 1);
  assert.equal(r[0].movimientoId, m.id);
  assert.deepEqual(r[0].documentoIds, [f.id]);
  assert.equal(r[0].suma, 238_000);
  assert.equal(r[0].porNombre.nombre, "Ferreteria Quillota Ltda");
  assert.equal(r[0].porNombre.palabra, "ferreteria");
});
prueba("sin tildes ni mayúsculas: «PÉREZ» en la glosa con «Perez» en la factura", () => {
  const f = doc({ pendiente: 50_000, razonSocial: "Perez y Cia" });
  const r = sugerenciasDeCargosPorNombre([mov({ monto: -50_000, glosa: "PAGO FACTURA PÉREZ" })], [f]);
  assert.equal(r.length, 1);
  assert.equal(r[0].porNombre.palabra, "perez");
});
prueba("dos facturas del proveedor que suman justo", () => {
  const a = doc({ pendiente: 100_000 });
  const b = doc({ pendiente: 40_000 });
  const c = doc({ pendiente: 77_000 });
  const r = sugerenciasDeCargosPorNombre([mov({ monto: -140_000 })], [a, b, c]);
  assert.deepEqual([...r[0].documentoIds].sort(), [a.id, b.id].sort());
});

console.log("Cuándo NO se ofrece");
prueba("si el cargo trae RUT, manda el motor por RUT: acá no se toca", () => {
  const f = doc({ pendiente: 90_000 });
  assert.deepEqual(sugerenciasDeCargosPorNombre([mov({ monto: -90_000, contraparteRut: RUT_A })], [f]), []);
});
prueba("un abono, una nómina o una glosa con solo palabras genéricas no se ofrecen", () => {
  const f = doc({ pendiente: 90_000 });
  assert.deepEqual(sugerenciasDeCargosPorNombre([mov({ monto: 90_000 })], [f]), []);
  assert.deepEqual(sugerenciasDeCargosPorNombre([mov({ monto: -90_000, glosa: "NOMINA FERRETERIA 30.11.2026" })], [f]), []);
  assert.deepEqual(sugerenciasDeCargosPorNombre([mov({ monto: -90_000, glosa: "PAGO SERVICIOS CHILE" })], [doc({ pendiente: 90_000, razonSocial: "Servicios Chile SpA" })]), []);
});
prueba("el nombre coincide pero el monto no: no hay adivinanza", () => {
  const f = doc({ pendiente: 238_000 });
  assert.deepEqual(sugerenciasDeCargosPorNombre([mov({ monto: -237_999 })], [f]), []);
});
prueba("el monto coincide pero el nombre no", () => {
  const f = doc({ pendiente: 238_000, razonSocial: "Libreria Vina del Mar" });
  assert.deepEqual(sugerenciasDeCargosPorNombre([mov({ monto: -238_000 })], [f]), []);
});
prueba("dos combinaciones exactas del mismo proveedor (dos facturas iguales): es ambiguo", () => {
  const a = doc({ pendiente: 80_000 });
  const b = doc({ pendiente: 80_000 });
  assert.deepEqual(sugerenciasDeCargosPorNombre([mov({ monto: -80_000 })], [a, b]), []);
});
prueba("dos proveedores encajan por nombre y ambos tienen el monto exacto: es ambiguo", () => {
  const a = doc({ pendiente: 60_000, rutContraparte: RUT_A, razonSocial: "Ferreteria Quillota Ltda" });
  const b = doc({ pendiente: 60_000, rutContraparte: RUT_B, razonSocial: "Ferreteria Quillota Norte SpA" });
  assert.deepEqual(sugerenciasDeCargosPorNombre([mov({ monto: -60_000 })], [a, b]), []);
});
prueba("dos proveedores encajan por nombre, pero solo uno tiene el monto: se ofrece ese", () => {
  const a = doc({ pendiente: 60_000, rutContraparte: RUT_A, razonSocial: "Ferreteria Quillota Ltda" });
  const b = doc({ pendiente: 61_000, rutContraparte: RUT_B, razonSocial: "Ferreteria Quillota Norte SpA" });
  const r = sugerenciasDeCargosPorNombre([mov({ monto: -60_000 })], [a, b]);
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].documentoIds, [a.id]);
});
prueba("una factura posterior al cargo no se paga antes de existir", () => {
  const f = doc({ pendiente: 238_000, fechaEmision: "2026-12-05" });
  assert.deepEqual(sugerenciasDeCargosPorNombre([mov({ monto: -238_000, fecha: "2026-11-30" })], [f]), []);
});
prueba("una factura ya pagada (sin pendiente) no cuenta", () => {
  assert.deepEqual(sugerenciasDeCargosPorNombre([mov({ monto: -238_000 })], [doc({ pendiente: 0 })]), []);
});
prueba("una factura que ya reclama un calce por RUT no se ofrece de nuevo por nombre", () => {
  const f = doc({ pendiente: 238_000 });
  const conRut = mov({ id: "con-rut", monto: -238_000, contraparteRut: RUT_A });
  const sinRut = mov({ id: "sin-rut", monto: -238_000 });
  const porRut = sugerenciasDeCargos([conRut], [f]);
  assert.deepEqual(porRut.map((x) => x.movimientoId), ["con-rut"]);
  const r = sugerenciasDeCargosPorNombre([conRut, sinRut], [f], new Set(porRut.flatMap((x) => x.documentoIds)));
  assert.deepEqual(r, []);
});
prueba("dos cargos sin RUT que reclaman la misma factura: ninguno se ofrece", () => {
  const f = doc({ pendiente: 238_000 });
  assert.deepEqual(sugerenciasDeCargosPorNombre([mov({ monto: -238_000 }), mov({ monto: -238_000, fecha: "2026-12-02" })], [f]), []);
});
prueba("las facturas emitidas (a clientes) no entran", () => {
  const f = doc({ pendiente: 238_000, direccion: "emitido" });
  assert.deepEqual(sugerenciasDeCargosPorNombre([mov({ monto: -238_000 })], [f]), []);
});
prueba("varios cargos distintos, cada uno con su proveedor", () => {
  const a = doc({ pendiente: 11_000, rutContraparte: RUT_A, razonSocial: "Ferreteria Quillota Ltda" });
  const b = doc({ pendiente: 22_000, rutContraparte: RUT_B, razonSocial: "Libreria Andes SpA" });
  const r = sugerenciasDeCargosPorNombre([mov({ id: "x", monto: -11_000 }), mov({ id: "y", monto: -22_000, glosa: "TRANSF. A LIBRERIA ANDES" })], [a, b]);
  assert.deepEqual(r.map((x) => [x.movimientoId, x.documentoIds, x.porNombre.palabra]).sort(), [["x", [a.id], "ferreteria"], ["y", [b.id], "libreria"]]);
});

console.log(`\n${n} pruebas ok`);
