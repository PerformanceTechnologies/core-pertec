import { canjearCodigo, renovar } from "@/lib/mcp/oauth";

const responder = (cuerpo: unknown, status = 200) => Response.json(cuerpo, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  if (!form) return responder({ error: "invalid_request" }, 400);
  const campo = (n: string) => String(form.get(n) ?? "");

  const tipo = campo("grant_type");
  if (tipo !== "authorization_code" && tipo !== "refresh_token") return responder({ error: "unsupported_grant_type" }, 400);
  const tokens =
    tipo === "authorization_code"
      ? await canjearCodigo({ codigo: campo("code"), verificador: campo("code_verifier"), retorno: campo("redirect_uri"), clientId: campo("client_id") })
      : await renovar(campo("refresh_token"), campo("client_id"));
  return tokens ? responder(tokens) : responder({ error: "invalid_grant" }, 400);
}
