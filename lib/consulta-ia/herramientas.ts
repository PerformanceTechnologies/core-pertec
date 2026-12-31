import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { puedeVerApp } from "@/lib/autorizacion";
import { usuarioPuedeVerSubpanelFinanzas } from "@/lib/finanzas-subpaneles-usuario";
import type { UsuarioConAcceso } from "@/lib/tipos";
import { limpiarTexto, money, rangoDePeriodo, TOPE_FILAS, type Herramienta, type ResultadoHerramienta } from "./comun";
import { HERRAMIENTAS_INVENTARIO } from "./herramientas-inventario";
import { HERRAMIENTAS_FINANZAS } from "./herramientas-finanzas";
import { HERRAMIENTAS_OTROS } from "./herramientas-otros";

// Las herramientas con las que el modelo contesta preguntas sobre los datos del
// core ("¿cuánto le facturamos a SALFA este año?").
//
// ── La decisión de diseño que importa ───────────────────────────────────────
//
// El modelo NO escribe SQL. Elige una herramienta de esta lista y sus
// parámetros; la consulta la escribe este archivo. Con SQL generado bastaría un
// prompt torcido —o una razón social que venga con comillas— para leer una tabla
// que esa persona no puede ver. Acá lo peor que puede pasar es que elija la
// herramienta equivocada y devuelva una respuesta inútil.
//
// `strict: true` completa la reja del lado del esquema: la API garantiza que los
// argumentos validen contra el JSON Schema, así que no llegan campos de más ni
// tipos raros.
//
// ── Permisos ────────────────────────────────────────────────────────────────
//
// CADA herramienta vuelve a preguntar si esta persona puede ver esa app, con el
// mismo criterio que lib/autorizacion.ts. No alcanza con filtrar la lista de
// herramientas que se le ofrece al modelo: si mañana alguien agrega una y se
// olvida de filtrarla, el chequeo de acá la ataja igual. Es la misma razón por
// la que el core revalida el usuario en cada carga de página en vez de confiar
// en la sesión.

// ── Facturas del SII ────────────────────────────────────────────────────────

const buscarFacturas: Herramienta = {
  app: "finanzas",
  definicion: {
    name: "buscar_facturas",
    description:
      "Busca facturas de compra o de venta según el registro del SII (RCV), solo de PERTEC. Sirve para preguntas como " +
      "'qué le facturamos a SALFA', 'facturas reclamadas de septiembre' o 'compras del mes pasado'. " +
      "Devuelve el detalle de cada factura y el total. El período va como 'AAAA' o 'AAAA-MM'.",
    input_schema: {
      type: "object",
      properties: {
        texto: {
          type: "string",
          description: "Parte del RUT o de la razón social del cliente o proveedor. Opcional.",
        },
        tipo: { type: "string", enum: ["compra", "venta", "ambos"] },
        estado: {
          type: "string",
          enum: ["todos", "registro", "aceptado", "pendiente", "no_incluir", "reclamado"],
        },
        periodo: { type: "string", description: "'AAAA' o 'AAAA-MM'. Opcional." },
      },
      required: ["tipo", "estado"],
      additionalProperties: false,
    },
    strict: true,
  } as Anthropic.Tool,
  async ejecutar(args, usuario) {
    if (!(await usuarioPuedeVerSubpanelFinanzas(usuario.id, "sii")) && usuario.rol !== "admin") {
      return { texto: "Esta persona no tiene acceso al subpanel del SII.", filas: 0 };
    }
    let q = supabaseAdmin
      .from("facturas_sii")
      .select("tipo_documento, rut_contraparte, razon_social, folio, fecha_docto, monto_total, estado")
      .order("fecha_docto", { ascending: false })
      .limit(TOPE_FILAS);

    const tipo = String(args.tipo);
    if (tipo !== "ambos") q = q.eq("tipo_documento", tipo);
    const estado = String(args.estado);
    if (estado !== "todos") q = q.eq("estado", estado);
    if (typeof args.texto === "string" && args.texto.trim()) {
      const t = limpiarTexto(args.texto);
      // or() con ilike: el modelo pasa "SALFA" y tiene que encontrar por nombre
      // o por RUT sin que él tenga que saber cuál de los dos le dieron.
      if (t) q = q.or(`razon_social.ilike.%${t}%,rut_contraparte.ilike.%${t}%`);
    }
    const rango = rangoDePeriodo(args.periodo);
    if (rango) q = q.gte("fecha_docto", rango.desde).lte("fecha_docto", rango.hasta);

    const { data, error } = await q;
    if (error) return { texto: `No se pudo consultar: ${error.message}`, filas: 0 };
    const filas = data ?? [];
    if (filas.length === 0) return { texto: "Sin facturas que cumplan esos criterios.", filas: 0 };

    const total = filas.reduce((a, f) => a + Number(f.monto_total ?? 0), 0);
    const detalle = filas
      .map(
        (f) =>
          `${f.tipo_documento} · folio ${f.folio} · ${f.fecha_docto} · ${f.razon_social ?? f.rut_contraparte} · ` +
          `${money(Number(f.monto_total ?? 0))} · ${f.estado}`,
      )
      .join("\n");
    return {
      texto: `${filas.length} factura(s), total ${money(total)}${filas.length === TOPE_FILAS ? " (tope de 50 alcanzado, puede haber más)" : ""}:\n${detalle}`,
      filas: filas.length,
    };
  },
};

const TODAS: Herramienta[] = [buscarFacturas, ...HERRAMIENTAS_INVENTARIO, ...HERRAMIENTAS_FINANZAS, ...HERRAMIENTAS_OTROS];

/**
 * Las herramientas que ESTA persona puede usar.
 *
 * Se filtran antes de ofrecérselas al modelo —no tiene sentido que sepa que
 * existe una herramienta que no va a poder usar— pero el chequeo real está
 * adentro de cada `ejecutar`. Esto es comodidad; aquello es la reja.
 */
export async function herramientasPara(usuario: UsuarioConAcceso): Promise<Anthropic.Tool[]> {
  const permitidas = await Promise.all(
    TODAS.map(async (h) => ((await puedeVerApp(usuario, h.app)) ? h.definicion : null)),
  );
  return permitidas.filter((d): d is Anthropic.Tool => d !== null);
}

/**
 * Corre una herramienta por nombre, revalidando el permiso.
 *
 * Un nombre que no existe no es un error del sistema: es el modelo pidiendo algo
 * que no hay. Se le contesta eso mismo para que corrija en la vuelta siguiente,
 * en vez de tirar una excepción que corta la conversación.
 */
export async function ejecutarHerramienta(
  nombre: string,
  args: Record<string, unknown>,
  usuario: UsuarioConAcceso,
): Promise<ResultadoHerramienta> {
  const h = TODAS.find((x) => x.definicion.name === nombre);
  if (!h) return { texto: `No existe una herramienta llamada "${nombre}".`, filas: 0 };
  if (!(await puedeVerApp(usuario, h.app))) {
    return { texto: "Esta persona no tiene acceso a ese módulo.", filas: 0 };
  }
  return h.ejecutar(args, usuario);
}
