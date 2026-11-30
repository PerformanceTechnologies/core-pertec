// Prueba las reglas de entrega y devolución de arriendos (lib/fin/arriendo-registros-modelo.ts) con datos inventados.
import { diasHastaFecha, etiquetaDevolucion, ordenarArriendosPorDevolucion, arriendoCerrado, cuentaPorProducto, efectosDeDevolucion, lineasDeDevolucion, lineasDeEntrega, productoSinUnidadesBuenas, sinEntregaRegistrada, type RegistroParaCuenta } from "../lib/fin/arriendo-registros-modelo";

let fallos = 0;
function ok(cond: boolean, msg: string) {
  console.log(`  ${cond ? "ok " : "MAL"}  ${msg}`);
  if (!cond) fallos++;
}
const entrega = (cantidad: number, estado: "borrador" | "validado" = "validado", productoId = "p1"): RegistroParaCuenta => ({ tipo: "entrega", estado, lineas: [{ productoId, cantidad, resultado: null }] });
const devolucion = (resultado: "ok" | "danado" | "no_devuelto", cantidad: number, estado: "borrador" | "validado" = "validado"): RegistroParaCuenta => ({ tipo: "devolucion", estado, lineas: [{ productoId: "p1", cantidad, resultado }] });

console.log("Cuenta por producto");
{
  const c = cuentaPorProducto([entrega(3)]).get("p1")!;
  ok(c.entregado === 3 && c.pendiente === 3, "una entrega deja todo pendiente");
}
{
  const c = cuentaPorProducto([entrega(3, "borrador")]).get("p1");
  ok(!c, "un borrador no cuenta");
}
{
  const c = cuentaPorProducto([entrega(3), devolucion("ok", 1), devolucion("danado", 1)]).get("p1")!;
  ok(c.devueltoBueno === 1 && c.devueltoDanado === 1 && c.pendiente === 1, "lo devuelto bueno y dañado descuenta lo pendiente");
}
{
  const c = cuentaPorProducto([entrega(3), devolucion("ok", 2), devolucion("no_devuelto", 1)]);
  ok(c.get("p1")!.pendiente === 0 && c.get("p1")!.noDevuelto === 1, "lo no devuelto también se da por resuelto, pero queda anotado");
  ok(arriendoCerrado(c), "sin pendientes el arriendo se cierra");
}
{
  const c = cuentaPorProducto([entrega(3), devolucion("ok", 1)]);
  ok(!arriendoCerrado(c), "con pendientes no se cierra");
  ok(!arriendoCerrado(new Map()), "sin entregas no hay nada que cerrar");
}
{
  const c = cuentaPorProducto([entrega(1.1), devolucion("ok", 0.7), devolucion("ok", 0.4)]).get("p1")!;
  ok(c.pendiente === 0, "los decimales no dejan restos");
}

console.log("Devolución");
{
  const cuenta = cuentaPorProducto([entrega(3)]);
  const r = lineasDeDevolucion([{ productoId: "p1", ok: 1, danado: 1, noDevuelto: 1 }], cuenta);
  ok(r.ok && r.lineas.length === 3, "una línea por resultado");
  const mucho = lineasDeDevolucion([{ productoId: "p1", ok: 3, danado: 1, noDevuelto: 0 }], cuenta);
  ok(!mucho.ok, "no se puede devolver más de lo pendiente");
  const vacio = lineasDeDevolucion([{ productoId: "p1", ok: 0, danado: 0, noDevuelto: 0 }], cuenta);
  ok(!vacio.ok, "una devolución vacía se rechaza");
  const neg = lineasDeDevolucion([{ productoId: "p1", ok: -1, danado: 0, noDevuelto: 0 }], cuenta);
  ok(!neg.ok, "no acepta cantidades negativas");
  const otro = lineasDeDevolucion([{ productoId: "p2", ok: 1, danado: 0, noDevuelto: 0 }], cuenta);
  ok(!otro.ok, "no se devuelve un producto que no salió");
}
{
  const e = efectosDeDevolucion([
    { productoId: "p1", cantidad: 1, resultado: "ok" },
    { productoId: "p1", cantidad: 1, resultado: "danado" },
    { productoId: "p2", cantidad: 2, resultado: "no_devuelto" },
  ]);
  ok(e.aStock.length === 1 && e.aStock[0].productoId === "p1" && e.aStock[0].cantidad === 1, "lo que vuelve bueno entra al stock");
  ok(e.aNoOperativo.length === 1 && e.aNoOperativo[0].cantidad === 1, "lo dañado va a la ubicación «No operativo», aparte del stock");
  ok(e.noDevueltos.length === 1 && e.noDevueltos[0].productoId === "p2", "lo no devuelto no entra a ningún lado");
  const junto = efectosDeDevolucion([{ productoId: "p1", cantidad: 1, resultado: "danado" }, { productoId: "p1", cantidad: 1, resultado: "danado" }]);
  ok(junto.aNoOperativo[0].cantidad === 2, "suma lo dañado del mismo producto");
}
console.log("Estado del producto");
ok(!productoSinUnidadesBuenas(2, 0), "con dos buenas en stock y una dañada, el producto sigue operativo");
ok(!productoSinUnidadesBuenas(0, 2), "si aún quedan unidades con el cliente, todavía puede haber buenas");
ok(productoSinUnidadesBuenas(0, 0), "sin stock bueno ni nada pendiente, queda no operativo");

console.log("Varios arriendos del mismo producto");
{
  // Dos arriendos (dos hitos) con el mismo producto: se cuenta lo pendiente de los dos juntos.
  const otro: RegistroParaCuenta[] = [entrega(3), devolucion("danado", 1), entrega(2)];
  const pendiente = cuentaPorProducto(otro).get("p1")!.pendiente;
  ok(pendiente === 4, "lo pendiente suma los dos arriendos (3 − 1 dañado + 2 = 4)");
  ok(!productoSinUnidadesBuenas(0, pendiente), "con unidades afuera en otro arriendo, el producto no se marca no operativo");
  const sinOtro = cuentaPorProducto([entrega(3), devolucion("danado", 1), devolucion("danado", 2)]).get("p1")!.pendiente;
  ok(productoSinUnidadesBuenas(0, sinOtro), "sin nada afuera y sin stock bueno, sí queda no operativo");
}

console.log("Arriendos antiguos");
ok(sinEntregaRegistrada([]), "un arriendo sin registros no tiene entrega registrada");
ok(sinEntregaRegistrada([devolucion("ok", 1)]), "solo con devoluciones tampoco");
ok(!sinEntregaRegistrada([entrega(3, "borrador")]), "una entrega en borrador ya cuenta como registrada");
ok(!sinEntregaRegistrada([entrega(3)]), "con una entrega validada sí está registrada");

console.log("Entrega");
{
  const tope = new Map([["p1", 3]]);
  ok(lineasDeEntrega([{ productoId: "p1", cantidad: 3 }], tope).ok, "se entrega lo cotizado");
  ok(!lineasDeEntrega([{ productoId: "p1", cantidad: 4 }], tope).ok, "no se entrega más de lo cotizado");
  ok(!lineasDeEntrega([{ productoId: "p9", cantidad: 1 }], tope).ok, "no se entrega algo que no está en la cotización");
  ok(!lineasDeEntrega([{ productoId: "p1", cantidad: 0 }], tope).ok, "una entrega vacía se rechaza");
}

console.log("Aviso de devolución");
ok(diasHastaFecha("2026-01-10", "2026-01-13") === 3, "días que faltan");
ok(diasHastaFecha("2026-01-10", "2026-01-08") === -2, "días de atraso");
ok(etiquetaDevolucion(0) === "hoy" && etiquetaDevolucion(1) === "mañana" && etiquetaDevolucion(3) === "en 3 días", "etiquetas de lo que viene");
ok(etiquetaDevolucion(-1) === "atrasada 1 día" && etiquetaDevolucion(-4) === "atrasada 4 días", "etiquetas de atraso");
{
  const orden = ordenarArriendosPorDevolucion([
    { codigo: "V-4", fechaAviso: null, vence: null },
    { codigo: "V-3", fechaAviso: null, vence: "2026-01-12" },
    { codigo: "V-2", fechaAviso: "2026-01-15", vence: "2026-01-12" },
    { codigo: "V-1", fechaAviso: "2026-01-09", vence: "2026-01-20" },
  ]).map((x) => x.codigo);
  ok(orden.join(",") === "V-1,V-2,V-3,V-4", "primero los con aviso (por fecha), luego los que vencen, al final los sin fecha");
}

console.log(fallos === 0 ? "\nTodas las comprobaciones correctas." : `\n${fallos} comprobaciones fallaron.`);
process.exit(fallos === 0 ? 0 : 1);
