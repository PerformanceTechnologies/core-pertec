// El pago de cada factura recibida visto desde la factura: estado, cargo del banco o pago de nómina que la paga.
// Datos INVENTADOS (el repositorio es público: acá no hay proveedores, personas, RUT ni montos reales).
//   npm run probar-pago-facturas
import assert from "node:assert/strict";
import { cumpleFiltroPago, pagoDeFacturas, textoDeRazon, type DocumentoParaPago, type EntradaPagoDeFacturas } from "../lib/fin/pago-de-facturas";
import type { LineaDeNomina, NominaParaCalce } from "../lib/fin/nomina-calce";
import type { Pago } from "../lib/fin/datos";

let n = 0;
const prueba = (nombre: string, f: () => void) => {
  f();
  n++;
  console.log(`  ok  ${nombre}`);
};

const RUT_A = "11.111.111-1";
const RUT_B = "22.222.222-2";
const RUT_PERSONA = "44.444.444-4";
let seq = 0;

/** Una factura recibida abierta (saldo = total, nada aplicado) salvo lo que se cambie. */
const doc = (p: Partial<DocumentoParaPago> = {}): DocumentoParaPago => {
  const total = p.total ?? 119_000;
  return {
    id: `d${++seq}`, direccion: "recibido", tipoDte: 33, folio: String(100 + seq), fechaEmision: "2026-11-01", rutContraparte: RUT_A, razonSocial: "Proveedor A Ltda",
    total, aplicado: 0, saldo: total, porConciliar: false, cedido: false, estado: "vigente", fechaVencimiento: null, ...p,
  };
};
const pago = (p: Partial<Pago> & { aplicaciones: Pago["aplicaciones"] }): Pago => ({
  id: `p${++seq}`, numero: `PAG-${String(seq).padStart(6, "0")}`, proveedorId: null, fechaProgramada: "2026-11-20", fechaPago: "2026-11-25", monto: p.aplicaciones.reduce((s, a) => s + a.monto, 0),
  cuentaId: null, medio: "transferencia", referencia: null, estado: "pagado", movimientoId: null, ...p,
});
const mov = (p: { id?: string; fecha?: string; monto: number; conciliaciones?: number; glosa?: string }) => ({
  id: p.id ?? `m${++seq}`, fecha: p.fecha ?? "2026-11-30", glosa: p.glosa ?? "NOMINA30.11.2026", monto: p.monto, conciliaciones: p.conciliaciones ?? 0,
});
const linea = (p: Partial<LineaDeNomina> & { monto: number }): LineaDeNomina => ({ idLinea: `l${++seq}`, rut: RUT_A, nombre: "Proveedor A Ltda", estado: "Pagado", ...p });
const nomina = (idNomina: string, lineas: LineaDeNomina[]): NominaParaCalce => ({
  idNomina, fechaPago: "2026-11-30", fechaCreacion: "2026-11-29", descripcion: null, estado: "Pagada", monto: lineas.reduce((s, l) => s + l.monto, 0), lineas,
});
const entrada = (p: Partial<EntradaPagoDeFacturas> & { documentos: DocumentoParaPago[] }): EntradaPagoDeFacturas => ({ pagos: [], movimientos: [], cargosQueCalzan: [], nominas: new Map(), ...p });

console.log("Estado de la factura");
prueba("una factura sin pagos está abierta y no tiene nada que sugerir", () => {
  const f = doc();
  const r = pagoDeFacturas(entrada({ documentos: [f] })).get(f.id)!;
  assert.equal(r.estado, "abierta");
  assert.equal(r.pendiente, 119_000);
  assert.equal(r.cargoId, null);
  assert.equal(r.nomina, null);
  assert.equal(r.programado, null);
});
prueba("pagada y ligada a un cargo del banco: «pagada», con el pago y su movimiento", () => {
  const f = doc({ aplicado: 119_000, saldo: 0 });
  const p = pago({ aplicaciones: [{ documentoId: f.id, monto: 119_000 }], movimientoId: "m-banco" });
  const r = pagoDeFacturas(entrada({ documentos: [f], pagos: [p] })).get(f.id)!;
  assert.equal(r.estado, "pagada");
  assert.equal(r.pendiente, 0);
  assert.deepEqual(r.pagos.map((x) => [x.numero, x.fecha, x.monto, x.movimientoId]), [[p.numero, "2026-11-25", 119_000, "m-banco"]]);
});
prueba("pagada pero sin ligar a un movimiento: «pagada_sin_banco»", () => {
  const f = doc({ aplicado: 119_000, saldo: 0 });
  const p = pago({ aplicaciones: [{ documentoId: f.id, monto: 119_000 }], movimientoId: null });
  assert.equal(pagoDeFacturas(entrada({ documentos: [f], pagos: [p] })).get(f.id)!.estado, "pagada_sin_banco");
});
prueba("sin saldo ni pagos (la rebajó una nota de crédito): «saldada»", () => {
  const f = doc({ aplicado: 119_000, saldo: 0 });
  assert.equal(pagoDeFacturas(entrada({ documentos: [f] })).get(f.id)!.estado, "saldada");
});
prueba("«por conciliar» (pagada antes del Core): su pendiente es lo que falta ligar, no el saldo en 0", () => {
  const f = doc({ porConciliar: true, saldo: 0, aplicado: 0 });
  const r = pagoDeFacturas(entrada({ documentos: [f] })).get(f.id)!;
  assert.equal(r.estado, "por_conciliar");
  assert.equal(r.pendiente, 119_000);
});
prueba("pago parcial: queda saldo y sigue abierta para sugerir", () => {
  const f = doc({ aplicado: 50_000, saldo: 69_000 });
  const p = pago({ aplicaciones: [{ documentoId: f.id, monto: 50_000 }], movimientoId: "m-banco" });
  const r = pagoDeFacturas(entrada({ documentos: [f], pagos: [p] })).get(f.id)!;
  assert.equal(r.estado, "parcial");
  assert.equal(r.pendiente, 69_000);
  assert.equal(r.pagos.length, 1);
});
prueba("un pago programado se avisa; uno anulado no cuenta", () => {
  const f = doc();
  const prog = pago({ aplicaciones: [{ documentoId: f.id, monto: 119_000 }], estado: "programado", fechaPago: null });
  const anulado = pago({ aplicaciones: [{ documentoId: f.id, monto: 119_000 }], estado: "anulado" });
  const r = pagoDeFacturas(entrada({ documentos: [f], pagos: [anulado, prog] })).get(f.id)!;
  assert.equal(r.programado, prog.numero);
  assert.equal(r.estado, "abierta");
  assert.deepEqual(r.pagos, []);
});
prueba("las anuladas, las notas de crédito y las facturas emitidas no entran", () => {
  const anulada = doc({ estado: "anulado" });
  const nc = doc({ tipoDte: 61 });
  const emitida = doc({ direccion: "emitido" });
  const viva = doc();
  const r = pagoDeFacturas(entrada({ documentos: [anulada, nc, emitida, viva] }));
  assert.deepEqual([...r.keys()], [viva.id]);
});

console.log("Cargo del banco que calza justo");
prueba("la factura abierta apunta al cargo que calza; la pagada no", () => {
  const abierta = doc();
  const pagada = doc({ aplicado: 119_000, saldo: 0 });
  const r = pagoDeFacturas(entrada({ documentos: [abierta, pagada], cargosQueCalzan: [{ movimientoId: "m1", documentoIds: [abierta.id, pagada.id] }] }));
  assert.equal(r.get(abierta.id)!.cargoId, "m1");
  assert.equal(r.get(pagada.id)!.cargoId, null);
});
prueba("una factura cedida en factoring no se sugiere", () => {
  const f = doc({ cedido: true });
  assert.equal(pagoDeFacturas(entrada({ documentos: [f], cargosQueCalzan: [{ movimientoId: "m1", documentoIds: [f.id] }] })).get(f.id)!.cargoId, null);
});

console.log("Nóminas de pago masivo");
prueba("el pago a un proveedor que calza exacto con su factura: «exacta», con el cargo y lo que se le pagó", () => {
  const f = doc();
  const m = mov({ id: "mn1", monto: -500_000 });
  const l = linea({ monto: 119_000 });
  const r = pagoDeFacturas(entrada({ documentos: [f], movimientos: [m], nominas: new Map([[m.id, nomina("N-1", [l, linea({ rut: RUT_PERSONA, nombre: "Persona", monto: 381_000 })])]]) })).get(f.id)!;
  assert.ok(r.nomina);
  assert.equal(r.nomina.exacta, true);
  assert.equal(r.nomina.monto, 119_000);
  assert.equal(r.nomina.idNomina, "N-1");
  assert.equal(r.nomina.movimiento.id, "mn1");
  assert.equal(r.cargoId, null);
});
prueba("un pago que es justo la mitad de la factura: candidata «fraccion», no exacta", () => {
  const f = doc({ total: 200_000, saldo: 200_000 });
  const m = mov({ id: "mn2", monto: -100_000 });
  const r = pagoDeFacturas(entrada({ documentos: [f], movimientos: [m], nominas: new Map([[m.id, nomina("N-2", [linea({ monto: 100_000 })])]]) })).get(f.id)!;
  assert.ok(r.nomina);
  assert.equal(r.nomina.exacta, false);
  assert.equal(r.nomina.razon, "fraccion");
  assert.equal(r.nomina.divisor, 2);
  assert.equal(textoDeRazon(r.nomina.razon, r.nomina.divisor), "paga la mitad de la factura");
});
prueba("una factura del proveedor SIN relación con el monto no se señala (solo las que tienen una razón)", () => {
  const f = doc({ total: 1_000_000, saldo: 1_000_000 });
  const m = mov({ id: "mn3", monto: -30_000 });
  const r = pagoDeFacturas(entrada({ documentos: [f], movimientos: [m], nominas: new Map([[m.id, nomina("N-3", [linea({ monto: 30_000 })])]]) })).get(f.id)!;
  assert.equal(r.nomina, null);
});
prueba("una nómina que ya se ligó a su cargo (conciliada) no se sugiere", () => {
  const f = doc();
  const m = mov({ id: "mn4", monto: -119_000, conciliaciones: 1 });
  const r = pagoDeFacturas(entrada({ documentos: [f], movimientos: [m], nominas: new Map([[m.id, nomina("N-4", [linea({ monto: 119_000 })])]]) })).get(f.id)!;
  assert.equal(r.nomina, null);
});
prueba("los pagos a personas (RUT que no es proveedor) nunca aparecen en una factura", () => {
  const f = doc();
  const m = mov({ id: "mn5", monto: -119_000 });
  const r = pagoDeFacturas(entrada({ documentos: [f], movimientos: [m], nominas: new Map([[m.id, nomina("N-5", [linea({ rut: RUT_PERSONA, nombre: "Persona", monto: 119_000 })])]]) })).get(f.id)!;
  assert.equal(r.nomina, null);
});
prueba("un pago que el banco no ejecutó (rechazado) no se sugiere", () => {
  const f = doc();
  const m = mov({ id: "mn6", monto: -119_000 });
  const r = pagoDeFacturas(entrada({ documentos: [f], movimientos: [m], nominas: new Map([[m.id, nomina("N-6", [linea({ monto: 119_000, estado: "Rechazado" })])]]) })).get(f.id)!;
  assert.equal(r.nomina, null);
});
prueba("dos nóminas: la que calza exacto gana a la que solo es candidata, aunque sea más antigua", () => {
  const f = doc({ total: 200_000, saldo: 200_000 });
  const antigua = mov({ id: "m-antigua", fecha: "2026-11-10", monto: -200_000 });
  const reciente = mov({ id: "m-reciente", fecha: "2026-11-28", monto: -100_000 });
  const r = pagoDeFacturas(
    entrada({
      documentos: [f],
      movimientos: [antigua, reciente],
      nominas: new Map([[antigua.id, nomina("N-ANT", [linea({ monto: 200_000 })])], [reciente.id, nomina("N-REC", [linea({ monto: 100_000 })])]]),
    }),
  ).get(f.id)!;
  assert.equal(r.nomina?.idNomina, "N-ANT");
  assert.equal(r.nomina?.exacta, true);
});
prueba("dos nóminas que solo son candidatas: gana la más reciente", () => {
  const f = doc({ total: 200_000, saldo: 200_000 });
  const antigua = mov({ id: "m-a", fecha: "2026-11-10", monto: -100_000 });
  const reciente = mov({ id: "m-r", fecha: "2026-11-28", monto: -100_000 });
  const r = pagoDeFacturas(
    entrada({
      documentos: [f],
      movimientos: [antigua, reciente],
      nominas: new Map([[antigua.id, nomina("N-A", [linea({ monto: 100_000 })])], [reciente.id, nomina("N-R", [linea({ monto: 100_000 })])]]),
    }),
  ).get(f.id)!;
  assert.equal(r.nomina?.idNomina, "N-R");
});
prueba("si el cargo calza justo con la factura, no se agrega además una nómina", () => {
  const f = doc();
  const m = mov({ id: "mn7", monto: -119_000 });
  const r = pagoDeFacturas(
    entrada({ documentos: [f], movimientos: [m], cargosQueCalzan: [{ movimientoId: "m-calza", documentoIds: [f.id] }], nominas: new Map([[m.id, nomina("N-7", [linea({ monto: 119_000 })])]]) }),
  ).get(f.id)!;
  assert.equal(r.cargoId, "m-calza");
  assert.equal(r.nomina, null);
});
prueba("varios proveedores en la misma nómina: cada factura ve solo su pago", () => {
  const fa = doc();
  const fb = doc({ rutContraparte: RUT_B, razonSocial: "Proveedor B SpA", total: 80_000, saldo: 80_000 });
  const m = mov({ id: "mn8", monto: -199_000 });
  const r = pagoDeFacturas(
    entrada({ documentos: [fa, fb], movimientos: [m], nominas: new Map([[m.id, nomina("N-8", [linea({ monto: 119_000 }), linea({ rut: RUT_B, nombre: "Proveedor B SpA", monto: 80_000 })])]]) }),
  );
  assert.equal(r.get(fa.id)!.nomina?.monto, 119_000);
  assert.equal(r.get(fb.id)!.nomina?.monto, 80_000);
});

console.log("Filtros de la lista");
prueba("cada filtro deja pasar lo que dice", () => {
  const abierta = doc();
  const parcial = doc({ aplicado: 10_000, saldo: 109_000 });
  const porLigar = doc({ porConciliar: true, saldo: 0 });
  const pagada = doc({ aplicado: 119_000, saldo: 0 });
  const conCargo = doc();
  const r = pagoDeFacturas(
    entrada({
      documentos: [abierta, parcial, porLigar, pagada, conCargo],
      pagos: [pago({ aplicaciones: [{ documentoId: pagada.id, monto: 119_000 }], movimientoId: "mb" }), pago({ aplicaciones: [{ documentoId: parcial.id, monto: 10_000 }], movimientoId: "mb2" })],
      cargosQueCalzan: [{ movimientoId: "m1", documentoIds: [conCargo.id] }],
    }),
  );
  const ids = (f: Parameters<typeof cumpleFiltroPago>[1]) => [abierta, parcial, porLigar, pagada, conCargo].filter((d) => cumpleFiltroPago(r.get(d.id), f)).map((d) => d.id);
  assert.equal(ids("todas").length, 5);
  assert.deepEqual(ids("sugerencia"), [conCargo.id]);
  assert.deepEqual(ids("abiertas"), [abierta.id, parcial.id, conCargo.id]);
  assert.deepEqual(ids("por_ligar"), [porLigar.id]);
  assert.deepEqual(ids("pagadas"), [pagada.id]);
  assert.equal(cumpleFiltroPago(undefined, "todas"), true);
  assert.equal(cumpleFiltroPago(undefined, "pagadas"), false);
});

console.log(`\n${n} pruebas ok`);
