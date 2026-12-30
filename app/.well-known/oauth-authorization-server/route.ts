import { ALCANCES, origenDe } from "@/lib/mcp/direcciones";

// RFC 8414: el Core como servidor de autorización del conector. La persona entra con su cuenta de
// siempre (Microsoft) y aprueba la conexión en /mcp-autorizar.
export async function GET(request: Request) {
  const origen = origenDe(request.headers);
  return Response.json({
    issuer: origen,
    authorization_endpoint: `${origen}/mcp-autorizar`,
    token_endpoint: `${origen}/api/mcp/oauth/token`,
    registration_endpoint: `${origen}/api/mcp/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ALCANCES,
  });
}
