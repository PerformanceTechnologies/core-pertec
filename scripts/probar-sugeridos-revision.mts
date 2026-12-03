// La ventana «Revisar y aceptar» de las clasificaciones sugeridas: qué se lista, cómo se agrupa y qué viene marcado.
// Datos INVENTADOS (el repositorio es público: acá no hay glosas, RUT ni montos reales).
//   npm run probar-sugeridos-revision
import assert from "node:assert/strict";
import { agruparSugeridos, filtrarSugeridos, resumenMarcados, sugeridosParaRevisar } from "../lib/fin/sugeridos-revision";

let n = 0;
const prueba = (nombre: string, f: () => void) => {
  f();
  n++;
  console.log(`  ok  ${nombre}`);
};

const categorias = [
  { id: "c-ops", nombre: "Operaciones y Proyectos" },
  { id: "c-bko", nombre: "Backoffice y Admin" },
  { id: "c-srv", nombre: "Servicios" },
];
const subcategorias = [
  { id: "s-prov", categoriaId: "c-ops", nombre: "Proveedores / Subcontratos", cuentaContable: null, orden: 1, activa: true },
  { id: "s-soft", categoriaId: "c-bko", nombre: "Software", cuentaContable: null, orden: 1, activa: true },
];
const proyectos = [{ id: "p1", nombre: "Proyecto de Prueba" }];

type Mov = Parameters<typeof sugeridosParaRevisar>[0][number];
let seq = 0;
const mov = (p: Partial<Mov> & { sugerencia: Mov["sugerencia"] }): Mov => ({ id: `m${++seq}`, fecha: "2026-11-10", glosa: "TRANSF. DE PRUEBA", monto: -100_000, cuentaNombre: "Cuenta de Prueba", categoriaId: null, ...p });
const sug = (p: Partial<NonNullable<Mov["sugerencia"]>> & { categoriaId: string }): NonNullable<Mov["sugerencia"]> => ({ origen: "regla", subcategoriaId: null, proyectoId: null, reglaId: null, motivo: "Regla «PRUEBA»", ...p });

console.log("Qué se lista");
prueba("solo lo sin clasificar y con sugerencia completa; del más reciente al más antiguo", () => {
  const ok1 = mov({ id: "ok1", fecha: "2026-11-01", sugerencia: sug({ categoriaId: "c-ops", subcategoriaId: "s-prov" }) });
  const ok2 = mov({ id: "ok2", fecha: "2026-11-20", sugerencia: sug({ categoriaId: "c-srv", origen: "historial", motivo: "Como TRANSF. A PRUEBA del 12-11-2026" }), monto: 500_000 });
  const incompleta = mov({ id: "incompleta", sugerencia: sug({ categoriaId: "c-bko" }) }); // Backoffice pide subcategoría y no la trae
  const yaClasificado = mov({ id: "ya", categoriaId: "c-ops", sugerencia: sug({ categoriaId: "c-ops", subcategoriaId: "s-prov" }) });
  const sinSugerencia = mov({ id: "sin", sugerencia: null });
  const categoriaDesconocida = mov({ id: "rara", sugerencia: sug({ categoriaId: "no-existe" }) });
  const r = sugeridosParaRevisar([ok1, ok2, incompleta, yaClasificado, sinSugerencia, categoriaDesconocida], categorias, subcategorias, proyectos);
  assert.deepEqual(r.map((x) => x.id), ["ok2", "ok1"]);
  assert.equal(r[0].categoria, "Servicios");
  assert.equal(r[0].subcategoria, null);
  assert.equal(r[0].etiquetaOrigen, "Como un movimiento anterior");
  assert.equal(r[0].motivo, "Como TRANSF. A PRUEBA del 12-11-2026");
  assert.equal(r[1].subcategoria, "Proveedores / Subcontratos");
});
prueba("el proyecto sugerido se muestra por su nombre", () => {
  const r = sugeridosParaRevisar([mov({ sugerencia: sug({ categoriaId: "c-ops", subcategoriaId: "s-prov", proyectoId: "p1" }) })], categorias, subcategorias, proyectos);
  assert.equal(r[0].proyecto, "Proyecto de Prueba");
});

console.log("\nQué viene marcado");
prueba("reglas y movimientos anteriores son seguras; la IA, solo con 90 % o más", () => {
  const r = sugeridosParaRevisar(
    [
      mov({ id: "regla", sugerencia: sug({ categoriaId: "c-srv", origen: "regla" }) }),
      mov({ id: "rut", sugerencia: sug({ categoriaId: "c-srv", origen: "rut" }) }),
      mov({ id: "ia95", sugerencia: sug({ categoriaId: "c-srv", origen: "ia", confianza: 0.954 }) }),
      mov({ id: "ia90", sugerencia: sug({ categoriaId: "c-srv", origen: "ia", confianza: 0.9 }) }),
      mov({ id: "ia80", sugerencia: sug({ categoriaId: "c-srv", origen: "ia", confianza: 0.8 }) }),
    ],
    categorias, subcategorias, proyectos,
  );
  const por = Object.fromEntries(r.map((x) => [x.id, x]));
  assert.deepEqual(["regla", "rut", "ia95", "ia90", "ia80"].map((id) => por[id].segura), [true, true, true, true, false]);
  assert.equal(por.ia95.confianza, 95);
  assert.equal(por.ia80.confianza, 80);
  assert.equal(por.regla.confianza, null);
});

console.log("\nAgrupar y filtrar");
const lote = sugeridosParaRevisar(
  [
    mov({ id: "a", monto: -100_000, sugerencia: sug({ categoriaId: "c-ops", subcategoriaId: "s-prov" }) }),
    mov({ id: "b", monto: -50_000, sugerencia: sug({ categoriaId: "c-ops", subcategoriaId: "s-prov" }) }),
    mov({ id: "c", monto: -30_000, sugerencia: sug({ categoriaId: "c-bko", subcategoriaId: "s-soft", origen: "ia", confianza: 0.7 }) }),
    mov({ id: "d", monto: 400_000, sugerencia: sug({ categoriaId: "c-srv" }) }),
    mov({ id: "e", monto: 100_000, sugerencia: sug({ categoriaId: "c-srv" }) }),
    mov({ id: "f", monto: 5_000, sugerencia: sug({ categoriaId: "c-bko", subcategoriaId: "s-soft" }) }),
    mov({ id: "g", monto: -20_000, sugerencia: sug({ categoriaId: "c-ops", subcategoriaId: "s-prov" }) }),
  ],
  categorias, subcategorias, proyectos,
);
prueba("agrupa por categoría › subcategoría, con sus totales; el grupo más grande primero y, a igual tamaño, por nombre", () => {
  const g = agruparSugeridos(lote);
  assert.deepEqual(g.map((x) => [x.titulo, x.items.length]), [
    ["Operaciones y Proyectos › Proveedores / Subcontratos", 3],
    ["Backoffice y Admin › Software", 2],
    ["Servicios", 2],
  ]);
  assert.equal(g[0].cargos, 170_000);
  assert.equal(g[0].abonos, 0);
  assert.equal(g[1].cargos, 30_000);
  assert.equal(g[1].abonos, 5_000, "un grupo puede traer cargos y abonos");
  assert.equal(g[2].abonos, 500_000);
  assert.equal(g[2].cargos, 0);
});
prueba("los filtros: todas, solo seguras, o solo las de la IA con menos seguridad", () => {
  assert.equal(filtrarSugeridos(lote, "todas").length, 7);
  assert.deepEqual(filtrarSugeridos(lote, "seguras").map((x) => x.id).sort(), ["a", "b", "d", "e", "f", "g"]);
  assert.deepEqual(filtrarSugeridos(lote, "revisar").map((x) => x.id), ["c"]);
});
prueba("el resumen de lo marcado: cuántos, cuánto en cargos y abonos, y cuántos dudosos", () => {
  assert.deepEqual(resumenMarcados(lote, new Set(["a", "b", "d"])), { n: 3, cargos: 150_000, abonos: 400_000, iaDudosas: 0 });
  assert.deepEqual(resumenMarcados(lote, new Set(["c", "e", "no-esta-en-la-lista"])), { n: 2, cargos: 30_000, abonos: 100_000, iaDudosas: 1 });
  assert.deepEqual(resumenMarcados(lote, new Set()), { n: 0, cargos: 0, abonos: 0, iaDudosas: 0 });
});

console.log(`\n${n} pruebas ok`);
