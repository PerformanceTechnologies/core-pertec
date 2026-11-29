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
ok(tipoDeAviso(3, config, "en_curso") === "antes", "a 3 días avisa");
ok(tipoDeAviso(2, config, "en_curso") === "antes", "a 2 días avisa de nuevo (uno por día)");
ok(tipoDeAviso(1, config, "en_curso") === "antes", "a 1 día avisa de nuevo");
ok(tipoDeAviso(0, config, "en_curso") === "hoy", "el día del vencimiento avisa");
ok(tipoDeAviso(-1, config, "en_curso") === "vencido", "vencido avisa");
ok(tipoDeAviso(-9, config, "en_curso") === "vencido", "vencido sigue avisando todos los días");

console.log("Configuración");
ok(tipoDeAviso(0, { ...config, avisoHoy: false }, "en_curso") === null, "sin aviso del día, no avisa ese día");
ok(tipoDeAviso(-2, { ...config, avisoVencido: false }, "en_curso") === null, "sin aviso de vencido, no avisa");
ok(tipoDeAviso(2, { ...config, diasAntes: 0 }, "en_curso") === null, "con 0 días antes no hay aviso previo");

console.log("Solo arriendos en curso");
ok(tipoDeAviso(2, config, "pendiente") === null, "uno pendiente no recibe avisos");
ok(tipoDeAviso(-2, config, "terminado") === null, "uno terminado no recibe avisos");
ok(tipoDeAviso(2, config, null) === null, "uno sin estado de trabajo no recibe avisos");

console.log(fallos === 0 ? "\nTodas las comprobaciones correctas." : `\n${fallos} comprobaciones fallaron.`);
process.exit(fallos === 0 ? 0 : 1);
