import { armarClientId, retornoValido } from "@/lib/mcp/modelo";

// Registro dinámico de clientes (RFC 7591). No guarda nada: ver armarClientId. Solo se aceptan las
// direcciones de retorno de Claude.
export async function POST(request: Request) {
  const d = (await request.json().catch(() => null)) as { redirect_uris?: unknown; client_name?: unknown } | null;
  const retornos = d?.redirect_uris;
  if (!Array.isArray(retornos) || retornos.length === 0 || retornos.length > 5 || !retornos.every(retornoValido)) {
    return Response.json(
      { error: "invalid_redirect_uri", error_description: "Este conector solo admite a Claude (web, celular, escritorio o Claude Code)." },
      { status: 400 },
    );
  }
  const nombre = typeof d?.client_name === "string" && d.client_name.trim() ? d.client_name.trim().slice(0, 80) : "Claude";
  return Response.json(
    {
      client_id: armarClientId({ nombre, retornos }),
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: nombre,
      redirect_uris: retornos,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
