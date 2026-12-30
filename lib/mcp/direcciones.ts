// La dirección pública del Core según cómo llegó la petición (core.pertec.cl en producción,
// localhost en desarrollo). Con ella se arman los documentos de descubrimiento de OAuth.
export function origenDe(cabeceras: Headers): string {
  const host = cabeceras.get("x-forwarded-host") ?? cabeceras.get("host") ?? "localhost:3010";
  const protocolo = cabeceras.get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https");
  return `${protocolo.split(",")[0]}://${host.split(",")[0]}`;
}

export const RUTA_MCP = "/api/mcp";
export const ALCANCES = ["core:leer", "core:escribir"];
