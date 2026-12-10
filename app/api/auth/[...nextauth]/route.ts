import type { NextRequest } from "next/server";
import { handlers } from "@/auth";

/**
 * El access token de Microsoft Graph viaja en la sesión porque el servidor lo usa
 * (calendario, resumen diario) y `auth()` lo renueva ahí mismo al vencer. Pero
 * /api/auth/session devuelve esa misma sesión al navegador, y con el token
 * cualquier script de la página podría leer y mandar correo a nombre de la
 * persona. Ningún componente del cliente lo necesita, así que se quita de esa
 * respuesta; en el servidor `auth()` lo sigue entregando igual.
 */
async function sinTokenDeGraph(respuesta: Response): Promise<Response> {
  if (!respuesta.ok || !respuesta.headers.get("content-type")?.includes("application/json")) return respuesta;
  // Se lee una copia: si no hay token que quitar (sin sesión, invitado), sale la respuesta original intacta.
  const cuerpo: unknown = await respuesta.clone().json().catch(() => null);
  if (!cuerpo || typeof cuerpo !== "object" || !("accessToken" in cuerpo)) return respuesta;
  delete (cuerpo as { accessToken?: unknown }).accessToken;
  // Las cabeceras se conservan (traen el Set-Cookie de la sesión renovada); el largo cambió.
  const cabeceras = new Headers(respuesta.headers);
  cabeceras.delete("content-length");
  return new Response(JSON.stringify(cuerpo), { status: respuesta.status, headers: cabeceras });
}

const esSesion = (req: NextRequest) => req.nextUrl.pathname.replace(/\/$/, "").endsWith("/session");

export async function GET(req: NextRequest) {
  const respuesta = await handlers.GET(req);
  return esSesion(req) ? sinTokenDeGraph(respuesta) : respuesta;
}

export async function POST(req: NextRequest) {
  const respuesta = await handlers.POST(req);
  return esSesion(req) ? sinTokenDeGraph(respuesta) : respuesta;
}
