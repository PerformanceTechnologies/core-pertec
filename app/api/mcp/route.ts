import { createMcpHandler } from "@modelcontextprotocol/server";
import { origenDe, RUTA_MCP } from "@/lib/mcp/direcciones";
import { personaDelConector } from "@/lib/mcp/identidad";
import { identidadDeToken, type Identidad } from "@/lib/mcp/oauth";
import { crearServidor } from "@/lib/mcp/servidor";

// El conector de Claude (MCP). Sin sesiones: cada llamada trae su token, y quién es y qué puede
// hacer se vuelve a leer de la base. Cómo se conecta: docs/mcp/GUIA.md.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const handler = createMcpHandler((ctx) => crearServidor(ctx.authInfo!.extra!.identidad as Identidad), {
  responseMode: "json",
  onerror: (e) => console.error("[mcp]", e.message),
});

async function atender(request: Request): Promise<Response> {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const identidad = token ? await identidadDeToken(token) : null;
  if (!token || !identidad) {
    // Con este encabezado Claude descubre dónde pedir permiso.
    return Response.json(
      { error: "invalid_token", error_description: "Falta autorizar la conexión, o venció." },
      {
        status: 401,
        headers: {
          "WWW-Authenticate": `Bearer resource_metadata="${origenDe(request.headers)}/.well-known/oauth-protected-resource${RUTA_MCP}"`,
          "Cache-Control": "no-store",
        },
      },
    );
  }
  return personaDelConector.run(identidad.usuario, () =>
    handler.fetch(request, {
      authInfo: { token, clientId: identidad.clientId, scopes: identidad.permisos.escribir ? ["core:leer", "core:escribir"] : ["core:leer"], extra: { identidad } },
    }),
  );
}

export { atender as DELETE, atender as GET, atender as POST };
