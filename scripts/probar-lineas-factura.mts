// Prueba las líneas de una factura que nace de un hito (lib/fin/dte/lineas-hito.ts) con datos inventados.
import { lineasDeHito, type CotizacionParaLineas, type HitoParaLineas } from "../lib/fin/dte/lineas-hito";

let fallos = 0;
function ok(cond: boolean, msg: string) {
  console.log(`  ${cond ? "ok " : "MAL"}  ${msg}`);
  if (!cond) fallos++;
}
const suma = (ls: { cantidad: number; precio: number }[]) => Math.round(ls.reduce((s, l) => s + l.cantidad * l.precio, 0));
const hito = (o: Partial<HitoParaLineas> = {}): HitoParaLineas => ({ codigo: "V-1", tipo: "arriendo", periodo: "Única", proyectoNombre: "Proyecto A", neto: 3_990_000, exento: 0, extensionDe: null, periodoDesde: "2026-01-01", periodoHasta: "2026-01-07", ...o });
const cot = (o: Partial<CotizacionParaLineas> = {}): CotizacionParaLineas => ({
  unidad: "dia", general: null, tasaIva: 0.19,
  lineas: [{ productoId: null, descripcion: "Set de equipos", cantidad: 3, unidad: "juego", precioUnitario: 190_000, descuentoPct: 0, exento: false, meses: 7, nota: null }], ...o,
});

console.log("Hito que cubre toda la cotización");
{
  const l = lineasDeHito(hito(), cot())!;
  ok(l.length === 1 && l[0].nombre === "Set de equipos", "la línea es el producto, no el título");
  ok(l[0].cantidad === 3 && l[0].precio === 1_330_000, "3 juegos a $1.330.000 (7 días × $190.000)");
  ok(suma(l) === 3_990_000, "la suma es el neto del hito");
  ok(l[0].unidad === "UN" && /3 juego/.test(l[0].descripcion ?? ""), "«juego» no cabe en el SII: va UN y el texto en la descripción");
  ok(/7 días de arriendo/.test(l[0].descripcion ?? ""), "dice los días de arriendo");
}
console.log("Extensión por día con otros días");
{
  const l = lineasDeHito(hito({ extensionDe: "x", periodo: "Extensión 08-01-2026 al 11-01-2026", periodoDesde: "2026-01-08", periodoHasta: "2026-01-11", neto: 2_280_000 }), cot())!;
  ok(suma(l) === 2_280_000, "4 días × 3 × $190.000 = $2.280.000");
  ok(l[0].precio === 760_000 && /4 días/.test(l[0].descripcion ?? ""), "4 días a $760.000 por juego");
}
console.log("Hito parcial (un tercio) y exento");
{
  const l = lineasDeHito(hito({ neto: 1_330_000, periodo: "Hito 1" }), cot())!;
  ok(suma(l) === 1_330_000, "un tercio: la suma da exacto el neto del hito");
  const m = lineasDeHito(hito({ tipo: "venta", neto: 100_001, extensionDe: null }), cot({ unidad: "mes", lineas: [
    { productoId: null, descripcion: "A", cantidad: 3, unidad: "UN", precioUnitario: 10_000, descuentoPct: 0, exento: false, meses: null, nota: null },
    { productoId: null, descripcion: "B", cantidad: 1, unidad: "UN", precioUnitario: 70_001, descuentoPct: 0, exento: true, meses: null, nota: null },
  ] }), { todoExento: false })!;
  ok(suma(m) === 100_001 && m[1].exento && !m[0].exento, "con redondeo la suma sigue exacta y respeta el exento de cada línea");
}
console.log("Guía de arriendo y descuento general");
{
  const g = lineasDeHito(hito(), cot(), { guiaDeArriendo: true })!;
  ok(g.every((x) => x.precio === 0), "la guía de un arriendo lista los equipos sin precio");
  const d = lineasDeHito(hito({ neto: 3_591_000 }), cot({ general: { tipo: "pct", valor: 10 } }))!;
  ok(suma(d) === 3_591_000, "con descuento general del 10 % calza con el neto del hito");
}
console.log("Sin cotización útil");
ok(lineasDeHito(hito(), cot({ lineas: [] })) === null, "sin líneas devuelve null (se usa la línea única)");
ok(lineasDeHito(hito({ extensionDe: "x" }), cot({ lineas: [{ productoId: null, descripcion: "Flete", cantidad: 1, unidad: "UN", precioUnitario: 50_000, descuentoPct: 0, exento: false, meses: null, nota: null }] })) === null, "una extensión no repite lo que no se cobra por tiempo");

if (fallos) {
  console.log(`\n${fallos} prueba(s) fallaron`);
  process.exit(1);
}
console.log("\nTodo bien");
