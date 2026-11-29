// Prueba la regla de «producto arrendado» (lib/fin/arriendos-modelo.ts) con datos inventados.
import { arriendosVigentes, textoArriendo, type HitoArriendo, type LineaArrendada } from "../lib/fin/arriendos-modelo";

let fallos = 0;
function ok(cond: boolean, msg: string) {
  console.log(`  ${cond ? "ok " : "MAL"}  ${msg}`);
  if (!cond) fallos++;
}
const HOY = "2026-01-10";
const nombre = (id: string) => (id === "c1" ? "Cliente Uno" : null);
const linea = (cot: string, producto = "p1", cantidad = 3): LineaArrendada => ({ productoId: producto, cantidad, cotizacionId: cot, numero: `COT-${cot}`, clienteId: "c1" });
const hito = (cot: string, estado: HitoArriendo["estadoTrabajo"], desde: string | null = null, hasta: string | null = null): HitoArriendo => ({ cotizacionId: cot, estadoTrabajo: estado, periodoDesde: desde, periodoHasta: hasta });

console.log("Arriendos vigentes");
{
  const m = arriendosVigentes([linea("a")], [hito("a", "en_curso", "2026-01-08", "2026-01-14")], nombre, HOY);
  const a = m.get("p1")?.[0];
  ok(m.size === 1 && !!a, "un arriendo en curso deja el producto arrendado");
  ok(a?.cantidad === 3 && a?.cliente === "Cliente Uno", "trae la cantidad y el cliente");
  ok(a?.vencido === false && a?.porIniciar === false, "dentro del plazo: ni vencido ni por iniciar");
}
{
  const m = arriendosVigentes([linea("a")], [hito("a", "en_curso", "2026-01-01", "2026-01-07")], nombre, HOY);
  ok(m.get("p1")?.[0]?.vencido === true, "pasado el plazo mínimo sigue arrendado, marcado como vencido");
}
{
  const m = arriendosVigentes([linea("a")], [hito("a", "terminado", "2026-01-01", "2026-01-07")], nombre, HOY);
  ok(m.size === 0, "con todos los hitos terminados el producto queda libre");
}
{
  const m = arriendosVigentes([linea("a")], [hito("a", "terminado"), hito("a", "pendiente")], nombre, HOY);
  ok(m.size === 1, "si queda un hito sin terminar, sigue arrendado");
}
{
  const m = arriendosVigentes([linea("a")], [hito("a", "pendiente")], nombre, HOY);
  ok(m.get("p1")?.[0]?.porIniciar === true, "aceptada y sin iniciar se marca «por iniciar»");
}
{
  const m = arriendosVigentes([linea("a")], [], nombre, HOY);
  ok(m.size === 1, "sin hitos registrados se considera vigente");
}
{
  const m = arriendosVigentes([linea("a"), linea("b", "p1", 1), linea("c", "p2", 2)], [hito("a", "en_curso"), hito("b", "en_curso"), hito("c", "en_curso")], nombre, HOY);
  ok(m.get("p1")?.length === 2 && m.get("p2")?.length === 1, "agrupa por producto, con varios arriendos del mismo producto");
}

console.log("Texto del aviso");
{
  const a = arriendosVigentes([linea("a")], [hito("a", "en_curso", "2026-01-08", "2026-01-14")], nombre, HOY).get("p1")![0];
  const t = textoArriendo(a, "juego");
  ok(t === "3 juego en COT-a · Cliente Uno · desde 08-01-2026 · plazo mínimo hasta 14-01-2026", `fechas en formato día-mes-año (${t})`);
  ok(textoArriendo(a, "juego", false).startsWith("3 juego · Cliente Uno"), "sin número de cotización para la ficha del producto");
  const v = arriendosVigentes([linea("a")], [hito("a", "en_curso", "2026-01-01", "2026-01-07")], nombre, HOY).get("p1")![0];
  ok(textoArriendo(v).includes("sin devolución registrada"), "un plazo vencido lo dice");
}

console.log(fallos === 0 ? "\nTodas las comprobaciones correctas." : `\n${fallos} comprobaciones fallaron.`);
process.exit(fallos === 0 ? 0 : 1);
