import { exigirAccesoApp } from "@/lib/contratos/autorizacion";
import { archivosParaZip, type ArchivoParaZip } from "@/lib/contratos/acreditacion";
import { descargadorDeArchivos } from "@/lib/contratos/sharepoint";
import { nombreDeArchivo } from "@/lib/contratos/excel-comun";
import { hoyEnChile } from "@/lib/contratos/acreditacion-modelo";
import { EscritorZip } from "@/lib/zip";
import { CODIGOS_DE_ARRANQUE, ORDENES_DE_PAQUETE, NOMBRES_DE_PAQUETE, type OrdenDePaquete, type NombreDePaquete } from "@/lib/contratos/paquete-modelo";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function limpio(texto: string): string {
  return texto.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim();
}

function quien(a: ArchivoParaZip, nombre: NombreDePaquete): string {
  switch (nombre) {
    case "nombre-rut": return `${a.persona} - ${a.rut}`;
    case "nombre": return a.persona;
    case "numero-nombre": return `${String(a.numero).padStart(2, "0")} - ${a.persona}`;
    default: return `${a.rut} - ${a.persona}`;
  }
}

/** La ruta del archivo dentro del ZIP, sin extensión. */
function rutaEnZip(a: ArchivoParaZip, orden: OrdenDePaquete, nombre: NombreDePaquete): string {
  const persona = limpio(quien(a, nombre));
  const documento = limpio(a.detalle ? `${a.tipo} - ${a.detalle}` : a.tipo);
  switch (orden) {
    case "trabajador": return `${persona}/${documento}`;
    case "plano": return `${persona} - ${documento}`;
    default: return a.detalle ? `${limpio(a.tipo)}/${persona} - ${limpio(a.detalle)}` : `${documento}/${persona}`;
  }
}

/**
 * Descarga un ZIP con los documentos de la nómina, nombrados por trabajador. En SharePoint cada
 * archivo vive en la carpeta de su persona con el nombre del documento, así que juntarlos a mano los
 * pisa entre sí.
 *
 * Lo arma «Armar ZIP de documentos» (acreditacion/paquete), con estos parámetros:
 *  · `tipo` (repetible): ids de documento; `tipos=a,b`: por código (el enlace antiguo);
 *  · `anexos=1`: suma los anexos SUCAL;
 *  · `persona` (repetible): solo esas personas; sin eso, todas, también las dadas de baja;
 *  · `orden`: documento | trabajador | plano;  `nombre`: rut-nombre | nombre-rut | nombre | numero-nombre.
 * Sin documentos ni anexos: contratos, RIOSH e IRL, una carpeta por documento.
 *
 * Sale en stream (lib/zip.ts): un arranque completo pesa decenas de MB, más de lo que cabe en una
 * respuesta armada en memoria. Si un archivo no se puede bajar, el ZIP sale igual y lo anota en
 * «NO DESCARGADOS.txt».
 */
export async function GET(request: Request) {
  await exigirAccesoApp("acreditacion");
  const p = new URL(request.url).searchParams;
  const tipoIds = p.getAll("tipo").filter(Boolean);
  const anexos = p.get("anexos") === "1";
  const codigos = p.get("tipos")?.split(",").filter(Boolean) ?? (tipoIds.length || anexos ? [] : CODIGOS_DE_ARRANQUE);
  const personaIds = p.getAll("persona").filter(Boolean);
  const orden = (ORDENES_DE_PAQUETE as readonly string[]).includes(p.get("orden") ?? "") ? (p.get("orden") as OrdenDePaquete) : "documento";
  const nombre = (NOMBRES_DE_PAQUETE as readonly string[]).includes(p.get("nombre") ?? "") ? (p.get("nombre") as NombreDePaquete) : "rut-nombre";

  // Todo lo que necesita la petición (contrato, sesión, token) se resuelve ANTES del stream.
  const [archivos, descargar] = await Promise.all([
    archivosParaZip({ codigos, tipoIds, anexos, personaIds: personaIds.length ? personaIds : null }),
    descargadorDeArchivos(),
  ]);

  // Nombre final de cada archivo; si una persona tiene varios del mismo documento, se numeran.
  const usados = new Map<string, number>();
  const lista = archivos.map((a) => {
    const extension = /\.[A-Za-z0-9]{1,5}$/.exec(a.nombre)?.[0].toLowerCase() ?? "";
    const base = rutaEnZip(a, orden, nombre);
    const n = (usados.get(base.toLowerCase()) ?? 0) + 1;
    usados.set(base.toLowerCase(), n);
    return { itemId: a.itemId, ruta: `${base}${n > 1 ? ` (${n})` : ""}${extension}`, fecha: new Date(a.subidoEn) };
  });

  const stream = new ReadableStream<Uint8Array>({
    async start(controlador) {
      const zip = new EscritorZip((trozo) => controlador.enqueue(trozo));
      const fallidos: string[] = [];
      for (const archivo of lista) {
        try {
          zip.agregar(archivo.ruta, await descargar(archivo.itemId), archivo.fecha);
        } catch (e) {
          fallidos.push(`${archivo.ruta}: ${e instanceof Error ? e.message : "error"}`);
        }
      }
      if (lista.length === 0) {
        zip.agregar("SIN ARCHIVOS.txt", new TextEncoder().encode("Ninguna de las personas elegidas tiene archivos cargados en esos documentos."));
      }
      if (fallidos.length) zip.agregar("NO DESCARGADOS.txt", new TextEncoder().encode(fallidos.join("\r\n")));
      zip.cerrar();
      controlador.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/zip",
      // El nombre en ASCII: viaja en una cabecera HTTP, donde un acento o una eñe se rompen.
      "Content-Disposition": `attachment; filename="${nombreDeArchivo("Documentos por trabajador", hoyEnChile(), "zip")}"`,
      "Cache-Control": "no-store",
    },
  });
}
