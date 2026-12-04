// Conciliar un cargo de nómina de pago masivo con las facturas recibidas de cada proveedor.
// Datos INVENTADOS (el repositorio es público: acá no hay proveedores, personas, RUT ni montos reales).
//   npm run probar-nomina-calce
import assert from "node:assert/strict";
import { asignarPago, calzarNomina, candidatasParaPago, divisorExacto, nombreDeFraccion, pagoEjecutado, resumenDeNomina, type LineaDeNomina } from "../lib/fin/nomina-calce";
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
  assert.deepEqual(r.sinCalce[1].candidatas, [], "sin facturas abiertas no hay entre qué elegir");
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
  assert.deepEqual(r.sinCalce.map((s) => s.motivo), ["disputada", "disputada"]);
  assert.equal(r.sinCalce[0].candidatas[0].id, f.id, "igual se le ofrece la factura para que la persona elija a quién corresponde");
});
prueba("dos pagos iguales y dos facturas iguales: es ambiguo, lo decide una persona", () => {
  const a = doc({ pendiente: 50_000 });
  const b = doc({ pendiente: 50_000 });
  const r = calzarNomina({ lineas: [linea({ idLinea: "x", monto: 50_000 }), linea({ idLinea: "y", monto: 50_000 })] }, [a, b], proveedores(RUT_A), [], FECHA);
  assert.equal(r.pagos.length, 0);
  assert.deepEqual(r.sinCalce.map((s) => s.motivo), ["ambigua", "ambigua"]);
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

console.log("\nPagos que hay que elegir (parciales, facturas iguales)");
prueba("un pago que es justo la mitad de una factura: se ofrece esa factura, con la razón", () => {
  const f = doc({ pendiente: 5_000_000 });
  const otra = doc({ pendiente: 9_000_000, fechaEmision: "2026-10-12" });
  const r = calzarNomina({ lineas: [linea({ idLinea: "mitad", monto: 2_500_000 })] }, [f, otra], proveedores(RUT_A), [], FECHA);
  assert.equal(r.pagos.length, 0);
  const s = r.sinCalce[0];
  assert.equal(s.motivo, "monto_no_calza");
  assert.equal(s.candidatas[0].id, f.id, "la factura de la que el pago es la mitad va primero");
  assert.deepEqual([s.candidatas[0].razones, s.candidatas[0].divisor], [["fraccion"], 2]);
  assert.deepEqual(s.candidatas[1].razones, [], "la otra se ofrece, sin razón especial");
});
prueba("dos facturas iguales: se ofrecen las dos con «mismo monto» y la persona elige cuál", () => {
  const a = doc({ pendiente: 1_700_000, fechaEmision: "2026-10-05" });
  const b = doc({ pendiente: 1_700_000, fechaEmision: "2026-10-20" });
  const r = calzarNomina({ lineas: [linea({ monto: 1_700_000 })] }, [a, b], proveedores(RUT_A), [], FECHA);
  assert.equal(r.sinCalce[0].motivo, "ambigua");
  assert.deepEqual(r.sinCalce[0].candidatas.map((c) => [c.id, c.razones]), [[a.id, ["mismo_monto"]], [b.id, ["mismo_monto"]]], "a igual razón, la más antigua primero");
});
prueba("monto parecido: se ofrece la factura con una diferencia chica", () => {
  const f = doc({ pendiente: 100_000 });
  const lejana = doc({ pendiente: 400_000 });
  const c = candidatasParaPago(98_000, [lejana, f], RUT_A, FECHA);
  assert.deepEqual(c.map((x) => [x.id, x.razones]), [[f.id, ["monto_cercano"]], [lejana.id, []]]);
});
prueba("las facturas de otro RUT, las pagadas, las de otro sentido y las posteriores al cargo no se ofrecen", () => {
  const buena = doc({ pendiente: 50_000 });
  const c = candidatasParaPago(20_000, [buena, doc({ pendiente: 50_000, rutContraparte: RUT_B }), doc({ pendiente: 0 }), doc({ pendiente: 50_000, direccion: "emitido" }), doc({ pendiente: 50_000, fechaEmision: "2026-12-10" })], RUT_A, FECHA);
  assert.deepEqual(c.map((x) => x.id), [buena.id]);
});
prueba("se ofrecen como máximo 12 facturas", () => {
  const muchas = Array.from({ length: 30 }, (_, i) => doc({ pendiente: 10_000 + i * 1_000 }));
  assert.equal(candidatasParaPago(500_000, muchas, RUT_A, FECHA).length, 12);
});
prueba("fracciones exactas: la mitad, un tercio; con 1 peso de redondeo; no si no es entero", () => {
  assert.equal(divisorExacto(5_000_000, 2_500_000), 2);
  assert.equal(divisorExacto(300_001, 100_000), 3);
  assert.equal(divisorExacto(150_000, 100_000), null);
  assert.equal(divisorExacto(100_000, 100_000), null);
  assert.equal(divisorExacto(50_000, 100_000), null, "una factura menor que el pago no es una fracción");
  assert.deepEqual([2, 3, 7].map(nombreDeFraccion), ["la mitad", "un tercio", "1/7"]);
});
prueba("el pago se reparte de la factura más antigua a la más nueva, cada una hasta lo que le falta", () => {
  const vieja = { id: "vieja", fechaEmision: "2026-09-01", pendiente: 100_000 };
  const nueva = { id: "nueva", fechaEmision: "2026-10-01", pendiente: 80_000 };
  assert.deepEqual(asignarPago(130_000, [nueva, vieja]), { aplicaciones: [{ documentoId: "vieja", monto: 100_000, saldoQueda: 0 }, { documentoId: "nueva", monto: 30_000, saldoQueda: 50_000 }], sobra: 0, sinUsar: [] });
  assert.deepEqual(asignarPago(40_000, [vieja]), { aplicaciones: [{ documentoId: "vieja", monto: 40_000, saldoQueda: 60_000 }], sobra: 0, sinUsar: [] }, "pago parcial: queda saldo");
  assert.equal(asignarPago(300_000, [vieja, nueva]).sobra, 120_000, "las elegidas no alcanzan a cubrir el pago");
  assert.deepEqual(asignarPago(100_000, [vieja, nueva]).sinUsar, ["nueva"], "una factura elegida de más queda sin usar");
});
prueba("el resumen cuenta los pagos que hay que elegir (solo los que tienen facturas)", () => {
  const f = doc({ pendiente: 5_000_000 });
  const nomina = { idNomina: "460000002", monto: 3_000_000, lineas: [linea({ monto: 2_500_000 }), linea({ rut: RUT_B, nombre: "Proveedor B SpA", monto: 100_000 })] };
  const r = calzarNomina(nomina, [f], proveedores(RUT_A, RUT_B), [], FECHA);
  assert.deepEqual(resumenDeNomina(nomina, r), { idNomina: "460000002", pagos: 2, proveedores: 0, suma: 0, porElegir: 1, total: 3_000_000 });
});

console.log("\nResumen para la bandeja");
prueba("el resumen cuenta pagos, proveedores que calzan y lo que suman", () => {
  const f = doc({ pendiente: 80_000 });
  const nomina = { idNomina: "460000001", monto: 1_000_000, lineas: [linea({ monto: 80_000 }), linea({ rut: RUT_PERSONA, monto: 920_000 })] };
  const r = calzarNomina(nomina, [f], proveedores(RUT_A), [], FECHA);
  assert.deepEqual(resumenDeNomina(nomina, r), { idNomina: "460000001", pagos: 2, proveedores: 1, suma: 80_000, porElegir: 0, total: 1_000_000 });
});

console.log(`\n${n} pruebas ok`);
