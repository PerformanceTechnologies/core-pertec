import type { Instrumentation } from "next";

/**
 * Cada error del servidor que el Core no alcanzó a manejar queda anotado en core_errores
 * (ver lib/vigilancia/errores.ts). La revisión de GitHub avisa a soporte@ si se juntan muchos.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { registrarError } = await import("./lib/vigilancia/errores");
    await registrarError({
      tipo: context.routeType ?? "servidor",
      mensaje: err instanceof Error ? err.message : String(err),
      ruta: request.path,
      metodo: request.method,
      digest: typeof err === "object" && err !== null && "digest" in err ? String((err as { digest: unknown }).digest) : null,
    });
  } catch {
    // Nunca romper la respuesta por anotar un error.
  }
};
