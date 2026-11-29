// Prueba qué aviso le toca a un arriendo según los días que faltan (lib/fin/avisos-arriendo.ts), con datos inventados.
import { tipoDeAviso } from "../lib/fin/avisos-arriendo";

let fallos = 0;
function ok(cond: boolean, msg: string) {
  console.log(`  ${cond ? "ok " : "MAL"}  ${msg}`);
  if (!cond) fallos++;
}
const config = { diasAntes: 3, avisoHoy: true, avisoVencido: true };

console.log("Arriendo en curso");
ok(tipoDeAviso(4, config, "en_curso") === null, "a 4 días todavía no avisa");
ok(tipoDeAviso(5, { ...config, diasAntes: 5 }, "en_curso") === "antes", "el aviso previo sigue los días configurados");
ok(tipoDeAviso(3, config, "en_curso") === "antes", "a 3 días avisa");
ok(tipoDeAviso(2, config, "en_curso") === null, "a 2 días no vuelve a avisar");
ok(tipoDeAviso(1, config, "en_curso") === null, "a 1 día tampoco");
ok(tipoDeAviso(0, config, "en_curso") === "hoy", "el día del vencimiento avisa");
ok(tipoDeAviso(-1, config, "en_curso") === "vencido", "vencido avisa");
ok(tipoDeAviso(-9, config, "en_curso") === "vencido", "vencido sigue avisando todos los días");

console.log("Configuración");
ok(tipoDeAviso(0, { ...config, avisoHoy: false }, "en_curso") === null, "sin aviso del día, no avisa ese día");
ok(tipoDeAviso(-2, { ...config, avisoVencido: false }, "en_curso") === null, "sin aviso de vencido, no avisa");
ok(tipoDeAviso(0, { ...config, diasAntes: 0 }, "en_curso") === "hoy", "con 0 días antes no hay aviso previo, pero el del día sí");
ok(tipoDeAviso(3, { ...config, diasAntes: 0 }, "en_curso") === null, "con 0 días antes, a 3 días no avisa");

console.log("Solo arriendos en curso");
ok(tipoDeAviso(3, config, "pendiente") === null, "uno pendiente no recibe avisos");
ok(tipoDeAviso(-2, config, "terminado") === null, "uno terminado no recibe avisos");
ok(tipoDeAviso(2, config, null) === null, "uno sin estado de trabajo no recibe avisos");

console.log(fallos === 0 ? "\nTodas las comprobaciones correctas." : `\n${fallos} comprobaciones fallaron.`);
process.exit(fallos === 0 ? 0 : 1);
