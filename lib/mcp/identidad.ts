import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import type { UsuarioConAcceso } from "@/lib/tipos";

// Por el conector (MCP) no hay cookie de sesión. Mientras se atiende una llamada suya, la persona
// queda anotada acá para que las consultas separadas por empresa sepan de quién son. Solo lo pone
// app/api/mcp/route.ts, después de validar el token.

export const personaDelConector = new AsyncLocalStorage<UsuarioConAcceso>();
