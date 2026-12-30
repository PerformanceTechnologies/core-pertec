import { ALCANCES, origenDe, RUTA_MCP } from "@/lib/mcp/direcciones";

// RFC 9728: dónde se pide permiso para usar el conector (ver app/api/mcp/route.ts).
export async function GET(request: Request) {
  const origen = origenDe(request.headers);
  return Response.json({
    resource: `${origen}${RUTA_MCP}`,
    resource_name: "Core PERTEC",
    authorization_servers: [origen],
    scopes_supported: ALCANCES,
    bearer_methods_supported: ["header"],
  });
}
