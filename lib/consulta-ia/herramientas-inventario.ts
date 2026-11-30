import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { arriendosPorProducto } from "@/lib/fin/arriendos";
import { textoArriendo, type ArriendoVigente } from "@/lib/fin/arriendos-modelo";
import { bodegasConStockPorProducto, listarAlmacenes, listarCategorias, listarProductosConStock } from "@/lib/inventario";
import { calza, fecha, listar, money, type Herramienta } from "./comun";

// Inventario: productos (stock, bodegas, estado) y arriendos vigentes. Leen con las MISMAS funciones
// que la pantalla de Productos, así que cuentan igual: solo la empresa activa, solo bodegas internas
// (lo que está en la Bodega MERMA no cuenta) y «arrendado» con la regla de lib/fin/arriendos-modelo.ts.

async function datosInventario() {
  const [productos, categorias, almacenes, bodegas, arriendos] = await Promise.all([
    listarProductosConStock(),
    listarCategorias(),
    listarAlmacenes(),
    bodegasConStockPorProducto(),
    // Igual que la pantalla: si fallan los arriendos, los productos se muestran igual (sin la marca).
    arriendosPorProducto().catch(() => new Map<string, ArriendoVigente[]>()),
  ]);
  const categoria = new Map(categorias.map((c) => [c.id, c.nombre]));
  const almacen = new Map(almacenes.map((a) => [a.id, a.nombre]));
  return {
    productos,
    arriendos,
    categoriaDe: (id: string | null) => (id ? categoria.get(id) ?? null : null),
    bodegasDe: (id: string) => (bodegas.get(id) ?? []).map((a) => almacen.get(a) ?? a),
  };
}

const buscarProductos: Herramienta = {
  app: "inventario",
  definicion: {
    name: "buscar_productos",
    description:
      "Busca productos y equipos del inventario: stock a mano y disponible, bodega, categoría, marca, costo, " +
      "estado operativo, certificación y si están arrendados ahora (a qué cliente y en qué cotización). Sirve para " +
      "'qué productos están arrendados', 'cuántos generadores tenemos', 'qué hay sin stock', 'dónde está el SKU X'.",
    input_schema: {
      type: "object",
      properties: {
        texto: { type: "string", description: "Parte del nombre, SKU, marca o categoría. Opcional." },
        filtro: {
          type: "string",
          enum: ["todos", "arrendados", "disponibles_para_arriendo", "sin_stock", "no_operativos", "certificacion_vencida"],
          description: "disponibles_para_arriendo = con stock disponible y sin arriendo vigente.",
        },
      },
      required: ["filtro"],
      additionalProperties: false,
    },
    strict: true,
  } as Anthropic.Tool,
  async ejecutar(args) {
    const d = await datosInventario();
    const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" });
    const filtro = String(args.filtro);
    const filas = d.productos.filter((p) => {
      if (!calza(args.texto, p.nombre, p.sku, p.marca, d.categoriaDe(p.categoriaId), p.descripcion)) return false;
      const arrendado = d.arriendos.has(p.id);
      if (filtro === "arrendados") return arrendado;
      if (filtro === "disponibles_para_arriendo") return !arrendado && p.disponible > 0 && p.estadoOperativo === "operativo";
      if (filtro === "sin_stock") return p.aMano <= 0 && p.tipo !== "servicio";
      if (filtro === "no_operativos") return p.estadoOperativo === "no_operativo";
      if (filtro === "certificacion_vencida") return p.requiereCertificacion && (!p.certificadoVence || p.certificadoVence < hoy);
      return true;
    });
    return listar(
      filas,
      (p) => {
        const partes = [
          `${p.sku ? `[${p.sku}] ` : ""}${p.nombre}`,
          p.marca,
          d.categoriaDe(p.categoriaId),
          `a mano ${p.aMano}, disponible ${p.disponible}`,
          d.bodegasDe(p.id).length ? `bodega: ${d.bodegasDe(p.id).join(", ")}` : null,
          p.costo ? `costo ${money(p.costo)} c/u` : null,
          p.estadoOperativo === "no_operativo" ? "NO OPERATIVO" : null,
          p.requiereCertificacion ? `certificado ${p.certificadoVence ? `vence ${fecha(p.certificadoVence)}` : "sin fecha"}` : null,
        ];
        const arr = d.arriendos.get(p.id);
        if (arr?.length) partes.push(`ARRENDADO: ${arr.map((a) => textoArriendo(a)).join(" | ")}`);
        return partes.filter(Boolean).join(" · ");
      },
      { vacio: "Ningún producto cumple esos criterios.", nombre: "producto(s)", total: (p) => p.valor, extra: "(el total es el valor del stock a costo)" },
    );
  },
};

const arriendosVigentes: Herramienta = {
  app: "inventario",
  definicion: {
    name: "arriendos_vigentes",
    description:
      "Lista los equipos arrendados hoy: producto, cantidad, cliente, cotización, desde cuándo y hasta cuándo es el " +
      "plazo mínimo, y si el plazo ya venció sin devolución. Sirve para 'qué tiene arrendado SALFA', 'arriendos " +
      "vencidos', 'qué se devuelve esta semana'.",
    input_schema: {
      type: "object",
      properties: {
        texto: { type: "string", description: "Parte del cliente, producto o número de cotización. Opcional." },
        situacion: { type: "string", enum: ["todos", "en_curso", "plazo_vencido", "por_iniciar"] },
      },
      required: ["situacion"],
      additionalProperties: false,
    },
    strict: true,
  } as Anthropic.Tool,
  async ejecutar(args) {
    const d = await datosInventario();
    // Solo productos de la empresa activa (la lista de productos ya viene filtrada).
    const nombre = new Map(d.productos.map((p) => [p.id, `${p.sku ? `[${p.sku}] ` : ""}${p.nombre}`]));
    const situacion = String(args.situacion);
    const filas = [...d.arriendos.values()].flat().filter((a) => {
      const prod = nombre.get(a.productoId);
      if (!prod) return false;
      if (!calza(args.texto, prod, a.cliente, a.numero)) return false;
      if (situacion === "plazo_vencido") return a.vencido;
      if (situacion === "por_iniciar") return a.porIniciar;
      if (situacion === "en_curso") return !a.porIniciar;
      return true;
    });
    filas.sort((a, b) => (a.hasta ?? "9999").localeCompare(b.hasta ?? "9999"));
    return listar(filas, (a) => `${nombre.get(a.productoId)} · ${textoArriendo(a)}`, {
      vacio: "No hay arriendos vigentes que cumplan esos criterios.",
      nombre: "arriendo(s) vigente(s)",
    });
  },
};

export const HERRAMIENTAS_INVENTARIO = [buscarProductos, arriendosVigentes];
