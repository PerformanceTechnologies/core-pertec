import "server-only";
import { puedeVerApp } from "@/lib/autorizacion";
import { contextoDeEmpresa } from "@/lib/empresas";
import { ejecutarHerramienta, herramientasPara } from "@/lib/consulta-ia/herramientas";
import { COLUMNAS, PRIORIDADES, SLUG_APP_TAREAS } from "@/lib/tareas-modelo";
import { anotar, cerrar } from "./auditoria";
import { BASES, confirmar, consultar, esquemaDe, insertar, preparar, type Base } from "./datos";
import { OPERADORES, recortar, tablaSoloLectura, type Filtro } from "./modelo";
import type { Identidad } from "./oauth";
import { cambiarTarea, nuevaTarea, verTareas, type CambiosDeTarea } from "./tareas";

// El catálogo de herramientas que ve Claude, según quién se conectó:
//   - consultas de los módulos (las mismas del buscador con IA, con sus permisos),
//   - tareas (leer, crear y cambiar, con las reglas de la pantalla),
//   - acceso directo a las tablas, solo para el administrador del Core.

export interface HerramientaMcp {
  nombre: string;
  titulo: string;
  descripcion: string;
  esquema: Record<string, unknown>;
  /** Para que Claude sepa cuándo pedir permiso antes de usarla. */
  soloLectura: boolean;
  destructiva: boolean;
  ejecutar(args: Record<string, unknown>): Promise<string>;
}

const objeto = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const json = (v: unknown) => recortar(JSON.stringify(v));

const BASE = { type: "string", enum: [...BASES], description: "«core» (casi todo) o «web» (sitio público, proyectos y mantención). Por omisión, core." };
const TABLA = { type: "string", description: "Nombre de la tabla (ver core_tablas)." };
const FILTROS = {
  type: "array",
  description: "Condiciones que tienen que cumplirse todas.",
  items: objeto(
    {
      columna: { type: "string" },
      operador: { type: "string", enum: [...OPERADORES], description: "ilike usa % como comodín; in recibe una lista." },
      valor: { description: "Texto, número, verdadero/falso o lista (con in). No va con es_nulo ni no_es_nulo." },
    },
    ["columna", "operador"],
  ),
};

const baseDe = (a: Record<string, unknown>): Base => (a.base === "web" ? "web" : "core");

const CAMPOS_TAREA = {
  titulo: { type: "string" },
  descripcion: { type: "string" },
  prioridad: { type: "string", enum: PRIORIDADES.map((p) => p.valor) },
  responsables: { type: "array", items: { type: "string" }, description: "Correos o nombres de usuarios del Core." },
  fecha_inicio: { type: "string", description: "AAAA-MM-DD. Vacío la borra." },
  fecha_limite: { type: "string", description: "AAAA-MM-DD. Vacío la borra." },
  estado: { type: "string", enum: COLUMNAS.map((c) => c.estado) },
  solo_responsables: { type: "boolean", description: "true: la ven solo los responsables y quien la asignó." },
};

export async function herramientasDe(quien: Identidad): Promise<HerramientaMcp[]> {
  const { usuario, permisos } = quien;
  const salida: HerramientaMcp[] = [
    {
      nombre: "core_quien_soy",
      titulo: "Quién soy en el Core",
      descripcion: "Con qué persona del Core está conectada esta sesión, en qué empresa y qué puede hacer. También da la fecha de hoy en Chile.",
      esquema: objeto({}),
      soloLectura: true,
      destructiva: false,
      async ejecutar() {
        const empresa = (await contextoDeEmpresa(usuario.id, usuario.rol)).activa;
        return json({
          nombre: usuario.nombre,
          correo: usuario.correo,
          empresa: empresa?.nombre ?? null,
          puede_escribir: permisos.escribir,
          acceso_directo_a_la_base: permisos.directo,
          hoy: new Date().toLocaleDateString("sv-SE", { timeZone: "America/Santiago" }),
        });
      },
    },
  ];

  // Las consultas de siempre. Cada una vuelve a revisar el permiso al ejecutarse.
  for (const d of await herramientasPara(usuario)) {
    salida.push({
      nombre: d.name,
      titulo: d.name.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()),
      descripcion: d.description ?? d.name,
      esquema: d.input_schema as unknown as Record<string, unknown>,
      soloLectura: true,
      destructiva: false,
      ejecutar: async (args) => (await ejecutarHerramienta(d.name, args, usuario)).texto,
    });
  }

  if (await puedeVerApp(usuario, SLUG_APP_TAREAS)) {
    salida.push({
      nombre: "ver_tareas",
      titulo: "Ver tareas",
      descripcion: "Las tareas del tablero que esta persona puede ver, con su id. Sin estado, muestra las que no están hechas.",
      esquema: objeto({
        texto: { type: "string", description: "Parte del título, la descripción o el correo de un responsable." },
        estado: { type: "string", enum: ["todas", ...COLUMNAS.map((c) => c.estado)] },
        solo_mias: { type: "boolean" },
      }),
      soloLectura: true,
      destructiva: false,
      ejecutar: (a) => verTareas(usuario, a),
    });
    if (permisos.escribir) {
      salida.push(
        {
          nombre: "crear_tarea",
          titulo: "Crear tarea",
          descripcion: "Crea una tarea en el tablero y avisa a sus responsables. Sin responsables, queda para quien pregunta.",
          esquema: objeto(CAMPOS_TAREA, ["titulo"]),
          soloLectura: false,
          destructiva: false,
          async ejecutar(a) {
            const aud = await anotar(quien, { herramienta: "crear_tarea", tabla: "crm_tareas", operacion: a }, "ejecutando");
            try {
              const r = await nuevaTarea(usuario, a as CambiosDeTarea);
              await cerrar(aud, { despues: r, filas: 1 });
              return json({ hecho: true, ...r });
            } catch (e) {
              await cerrar(aud, { error: e instanceof Error ? e.message : String(e), filas: 0 });
              throw e;
            }
          },
        },
        {
          nombre: "actualizar_tarea",
          titulo: "Actualizar tarea",
          descripcion: "Cambia una tarea (datos, responsables, fechas o columna). Solo se toca lo que se indique. El id sale de ver_tareas.",
          esquema: objeto({ id: { type: "string" }, ...CAMPOS_TAREA }, ["id"]),
          soloLectura: false,
          destructiva: true,
          async ejecutar(a) {
            const aud = await anotar(quien, { herramienta: "actualizar_tarea", tabla: "crm_tareas", operacion: a }, "ejecutando");
            try {
              const r = await cambiarTarea(usuario, String(a.id), a as CambiosDeTarea);
              await cerrar(aud, { despues: r, filas: 1 });
              return json({ hecho: true, tarea: r.despues });
            } catch (e) {
              await cerrar(aud, { error: e instanceof Error ? e.message : String(e), filas: 0 });
              throw e;
            }
          },
        },
      );
    }
  }

  if (!permisos.directo) return salida;

  salida.push(
    {
      nombre: "core_tablas",
      titulo: "Tablas de la base",
      descripcion:
        "Lista las tablas a las que se puede entrar directo. Prefijos: fin_ finanzas, ct_ contratos, inv_ inventario, flo_ flota, " +
        "rg_ rendir gastos, crm_ tareas, vh_ valorización histórica. Úsala solo si ninguna herramienta específica sirve.",
      esquema: objeto({ base: BASE, texto: { type: "string", description: "Parte del nombre." } }),
      soloLectura: true,
      destructiva: false,
      async ejecutar(a) {
        const t = typeof a.texto === "string" ? a.texto.toLowerCase() : "";
        const tablas = [...(await esquemaDe(baseDe(a))).keys()].filter((n) => n.includes(t)).sort();
        return `${tablas.length} tabla(s):\n${tablas.map((n) => (tablaSoloLectura(n) ? `${n} (solo lectura)` : n)).join("\n")}`;
      },
    },
    {
      nombre: "core_describir_tabla",
      titulo: "Columnas de una tabla",
      descripcion: "Columnas, tipos, obligatorias, clave y referencias de una tabla. Mírala antes de consultar o escribir.",
      esquema: objeto({ base: BASE, tabla: TABLA }, ["tabla"]),
      soloLectura: true,
      destructiva: false,
      async ejecutar(a) {
        const columnas = (await esquemaDe(baseDe(a))).get(String(a.tabla));
        if (!columnas) throw new Error("No hay ninguna tabla con ese nombre disponible. Usa core_tablas.");
        return json({ tabla: a.tabla, solo_lectura: tablaSoloLectura(String(a.tabla)), columnas });
      },
    },
    {
      nombre: "core_consultar",
      titulo: "Consultar una tabla",
      descripcion: "Lee filas de una tabla con filtros y orden (máximo 200 por llamada; «desde» pagina). Devuelve también el total.",
      esquema: objeto(
        {
          base: BASE,
          tabla: TABLA,
          columnas: { type: "array", items: { type: "string" }, description: "Sin esto, todas." },
          filtros: FILTROS,
          orden: objeto({ columna: { type: "string" }, descendente: { type: "boolean" } }, ["columna"]),
          limite: { type: "integer", minimum: 1, maximum: 200 },
          desde: { type: "integer", minimum: 0 },
        },
        ["tabla"],
      ),
      soloLectura: true,
      destructiva: false,
      ejecutar: async (a) => json(await consultar({ ...(a as object), base: baseDe(a) } as Parameters<typeof consultar>[0])),
    },
  );

  if (!permisos.escribir) return salida;

  salida.push(
    {
      nombre: "core_insertar",
      titulo: "Agregar filas",
      descripcion:
        "Inserta filas directo en una tabla (máximo 50). NO pasa por las reglas del módulo (avisos, cálculos, correlativos): " +
        "antes de usarla, muestra a la persona lo que vas a guardar y espera su confirmación.",
      esquema: objeto({ base: BASE, tabla: TABLA, filas: { type: "array", items: { type: "object" }, minItems: 1, maxItems: 50 } }, ["tabla", "filas"]),
      soloLectura: false,
      destructiva: true,
      ejecutar: async (a) => json(await insertar(quien, baseDe(a), String(a.tabla), a.filas as Record<string, unknown>[])),
    },
    {
      nombre: "core_actualizar",
      titulo: "Preparar un cambio",
      descripcion: "Paso 1 para modificar filas: muestra cuáles se tocarían, sin cambiar nada todavía. Exige filtros. Después se confirma con core_confirmar.",
      esquema: objeto({ base: BASE, tabla: TABLA, filtros: FILTROS, valores: { type: "object", description: "{columna: valor nuevo}" } }, ["tabla", "filtros", "valores"]),
      soloLectura: false,
      destructiva: false,
      ejecutar: async (a) => json(await preparar(quien, "actualizar", baseDe(a), String(a.tabla), a.filtros as Filtro[], a.valores as Record<string, unknown>)),
    },
    {
      nombre: "core_eliminar",
      titulo: "Preparar un borrado",
      descripcion: "Paso 1 para borrar filas: muestra cuáles se borrarían, sin borrar nada todavía. Exige filtros. Después se confirma con core_confirmar.",
      esquema: objeto({ base: BASE, tabla: TABLA, filtros: FILTROS }, ["tabla", "filtros"]),
      soloLectura: false,
      destructiva: false,
      ejecutar: async (a) => json(await preparar(quien, "eliminar", baseDe(a), String(a.tabla), a.filtros as Filtro[])),
    },
    {
      nombre: "core_confirmar",
      titulo: "Confirmar el cambio",
      descripcion: "Paso 2: ejecuta el cambio o borrado preparado. Llámala SOLO cuando la persona, después de ver lo que se va a tocar, diga que sí.",
      esquema: objeto({ operacion_id: { type: "string" } }, ["operacion_id"]),
      soloLectura: false,
      destructiva: true,
      ejecutar: async (a) => json(await confirmar(quien, String(a.operacion_id))),
    },
  );
  return salida;
}
