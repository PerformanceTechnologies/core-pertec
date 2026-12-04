import { rutComparable } from "./reglas";
import { calzarMovimientos, type DocumentoParaCalce, type MovimientoParaCalce, type SugerenciaCalce } from "./conciliacion-auto";
import { palabrasDeGlosa } from "./candidatos-conciliacion";

// -----------------------------------------------------------------------------
//  Calce de un CARGO del banco con facturas recibidas POR NOMBRE: cuando el cargo no trae el RUT del proveedor (ni en el campo
//  de contraparte ni en la glosa), el motor por RUT (conciliacion-auto.ts) no puede hacer nada. Acá se prueba otra pista, más
//  débil: el nombre del proveedor aparece en la glosa del banco Y lo que se le debe suma EXACTO el monto del cargo.
//
//  Es más débil que el RUT, así que se pide más: el cargo no trae RUT, UN solo proveedor encaja por nombre con una combinación exacta
//  de facturas (si otro proveedor también encaja, o hay dos combinaciones exactas, no se ofrece), ninguna de esas facturas la reclama
//  otro cargo (por RUT o por nombre) y el monto es idéntico (sin tolerancia). Lo que se ofrece se revisa antes de conciliar, con
//  la casilla desmarcada de entrada, y el servidor vuelve a calzar con los datos de ese momento (conciliar-cargos.ts).
//  Es puro: no lee ni escribe nada.
// -----------------------------------------------------------------------------

/** Lo que se ofrece conciliar por nombre: lo mismo que por RUT, más con qué palabra se reconoció al proveedor. */
export type SugerenciaPorNombre = SugerenciaCalce & { porNombre: { nombre: string; palabra: string } };

const normal = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Palabras que están en el nombre de muchos proveedores sin identificar a ninguno: solas, no sirven para reconocerlo. */
const GENERICAS = new Set([
  "chile", "servicios", "servicio", "asesorias", "asesoria", "comercial", "comercializadora", "ingenieria", "consultores", "consultora", "inversiones", "industrial",
  "distribuidora", "equipos", "mineria", "grupo", "soluciones", "tecnologia", "tecnologias", "construcciones", "construccion", "transportes", "transporte",
  "importadora", "exportadora", "maquinarias", "maquinaria", "seguros", "compania", "hermanos", "produccion", "producciones", "electrica", "electricidad",
  "santiago", "metropolitana", "nacional", "internacional", "integral", "integrales", "profesionales", "comunicaciones", "sistemas", "proyectos", "logistica",
  "arriendo", "arriendos", "provision", "factura", "facturas", "pago", "pagos",
]);

/** Las palabras de la glosa que sirven para reconocer a un proveedor por su nombre. */
export function palabrasDeNombre(glosa: string): string[] {
  return palabrasDeGlosa(glosa).filter((w) => !GENERICAS.has(w));
}

/** Una palabra de la glosa que está (al comienzo de una palabra) en el nombre del proveedor, o null. */
function palabraEnNombre(palabras: string[], nombre: string | null): string | null {
  const n = normal(nombre ?? "");
  if (!n) return null;
  return palabras.find((w) => new RegExp(`(^|[^a-z])${w}`).test(n)) ?? null;
}

const esNomina = (glosa: string) => /^\s*n[oó]mina/i.test(glosa);

/**
 * Los cargos sin RUT que calzan EXACTO, por nombre, con facturas recibidas abiertas de UN proveedor.
 * `yaReclamadas` son las facturas que ya reclama un calce por RUT: no se vuelven a ofrecer por nombre.
 */
export function sugerenciasDeCargosPorNombre(movimientos: MovimientoParaCalce[], documentos: DocumentoParaCalce[], yaReclamadas: ReadonlySet<string> = new Set()): SugerenciaPorNombre[] {
  const porRut = new Map<string, DocumentoParaCalce[]>();
  for (const d of documentos) {
    if (d.direccion !== "recibido" || !(d.pendiente > 0) || yaReclamadas.has(d.id)) continue;
    const rut = rutComparable(d.rutContraparte);
    if (rut) porRut.set(rut, [...(porRut.get(rut) ?? []), d]);
  }
  if (porRut.size === 0) return [];

  const propuestas: SugerenciaPorNombre[] = [];
  for (const m of movimientos) {
    // Solo cargos que ningún dato identifica: con RUT manda el motor por RUT; una nómina no es un proveedor.
    if (!(m.monto < 0) || rutComparable(m.contraparteRut) || esNomina(m.glosa)) continue;
    const palabras = palabrasDeNombre(m.glosa);
    if (palabras.length === 0) continue;

    const encajan: { rut: string; nombre: string; palabra: string; calce: ReturnType<typeof calzarMovimientos>["calces"][number] }[] = [];
    for (const [rut, docs] of porRut) {
      const palabra = docs.map((d) => palabraEnNombre(palabras, d.razonSocial)).find((p): p is string => Boolean(p));
      if (!palabra) continue;
      // El mismo motor por RUT, pero dentro de las facturas de ESTE proveedor.
      const calce = calzarMovimientos([{ ...m, contraparteRut: docs[0].rutContraparte }], docs).calces[0];
      if (calce && (calce.nivel === "exacto" || calce.nivel === "ambiguo")) encajan.push({ rut, nombre: docs[0].razonSocial ?? docs[0].rutContraparte, palabra, calce });
    }
    // Exactamente un proveedor, y con una sola combinación: si no, es una adivinanza.
    if (encajan.length !== 1 || encajan[0].calce.nivel !== "exacto") continue;
    const { calce, nombre, palabra } = encajan[0];
    propuestas.push({ movimientoId: m.id, documentoIds: calce.documentoIds, suma: calce.suma, porNombre: { nombre, palabra } });
  }

  // Dos cargos que reclaman la misma factura no se pueden aplicar los dos: ninguno se ofrece.
  const reclamos = new Map<string, number>();
  for (const p of propuestas) for (const id of p.documentoIds) reclamos.set(id, (reclamos.get(id) ?? 0) + 1);
  return propuestas.filter((p) => p.documentoIds.every((id) => reclamos.get(id) === 1));
}
