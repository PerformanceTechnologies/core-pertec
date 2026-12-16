import { exigirAccesoApp } from "@/lib/contratos/autorizacion";
import { archivosParaZip } from "@/lib/contratos/acreditacion";
import { descargadorDeArchivos } from "@/lib/contratos/sharepoint";
import { nombreDeArchivo } from "@/lib/contratos/excel-comun";
import { hoyEnChile } from "@/lib/contratos/acreditacion-modelo";
import { EscritorZip } from "@/lib/zip";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Lo que se pide para un arranque: contratos, RIOSH e IRL, cada uno en su carpeta y nombrado por trabajador. */
const POR_DEFECTO = ["contrato_anexo", "firma_riosh", "odi_irl"];

function limpio(texto: string): string {
  return texto.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim();
}

/**
 * Descarga un ZIP con una carpeta por tipo de documento y, dentro, un archivo por trabajador:
 * «ODI - IRL/12669370-2 - Juan Montes Figueroa.pdf». En SharePoint cada archivo vive en la carpeta
 * de su persona con el nombre del documento, así que juntarlos a mano los pisa entre sí.
 *
 * `?tipos=odi_irl,firma_riosh` elige los documentos; sin eso, contratos, RIOSH e IRL. Incluye a
 * las personas dadas de baja.
 *
 * Sale en stream (lib/zip.ts): un arranque completo pesa decenas de MB, más de lo que cabe en una
 * respuesta armada en memoria. Si un archivo no se puede bajar, el ZIP sale igual y lo anota en
 * «NO DESCARGADOS.txt».
 */
export async function GET(request: Request) {
  await exigirAccesoApp("acreditacion");
  const pedidos = new URL(request.url).searchParams.get("tipos")?.split(",").filter(Boolean) ?? POR_DEFECTO;

  // Todo lo que necesita la petición (contrato, sesión, token) se resuelve ANTES del stream.
  const [archivos, descargar] = await Promise.all([archivosParaZip(pedidos), descargadorDeArchivos()]);

  // Nombre final de cada archivo; si una persona tiene varios del mismo documento, se numeran.
  const usados = new Map<string, number>();
  const lista = archivos.map((a) => {
    const extension = /\.[A-Za-z0-9]{1,5}$/.exec(a.nombre)?.[0].toLowerCase() ?? "";
    const base = `${limpio(a.tipo)}/${limpio(`${a.rut} - ${a.persona}`)}`;
    const n = (usados.get(base) ?? 0) + 1;
    usados.set(base, n);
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
        zip.agregar("SIN ARCHIVOS.txt", new TextEncoder().encode("Ninguna persona tiene archivos cargados en esos documentos."));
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
