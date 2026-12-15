import "server-only";
import { avisosAcreditacion } from "./acreditacion";
import { avisosCobranza } from "./cobranza";
import { configsActivas, enviarAvisos, type AvisoCorreo, type ResultadoAvisos } from "./datos";
import { avisosFlota } from "./flota";
import { avisosFondos } from "./fondos";
import { TIPOS_AVISO_CORREO, type ConfigAvisoCorreo, type TipoAvisoCorreo } from "./modelo";

/** Qué avisos tocan hoy, por tipo (sin mirar si ya se enviaron). */
export const AVISOS_DE_HOY: Record<TipoAvisoCorreo, (empresaId: string, c: ConfigAvisoCorreo, hoy: string) => Promise<AvisoCorreo[]>> = {
  cobranza: avisosCobranza,
  acreditacion: avisosAcreditacion,
  flota: avisosFlota,
  fondos: avisosFondos,
};

export interface ResultadoEmpresa extends ResultadoAvisos {
  empresa: string;
  /** Con `simular`: lo que se habría enviado. */
  avisos?: { titulo: string; detalle: string; destinatarios: string[] }[];
}

/**
 * La corrida diaria: cada tipo en cada empresa que lo tiene activo. Si un tipo o una empresa falla, el resto sigue.
 * `simular`: devuelve los avisos de hoy sin enviar ni anotar nada.
 */
export async function correrAvisosCorreo(hoy: string, { simular = false }: { simular?: boolean } = {}): Promise<ResultadoEmpresa[]> {
  const resultados: ResultadoEmpresa[] = [];
  for (const tipo of TIPOS_AVISO_CORREO) {
    let configs: Awaited<ReturnType<typeof configsActivas>>;
    try {
      configs = await configsActivas(tipo);
    } catch (e) {
      resultados.push({ tipo, empresa: "-", enviados: 0, yaEnviados: 0, sinDestinatario: 0, fallidos: 0, errores: [e instanceof Error ? e.message : String(e)] });
      continue;
    }
    for (const { empresaId, config } of configs) {
      try {
        const avisos = await AVISOS_DE_HOY[tipo](empresaId, config, hoy);
        if (simular) {
          resultados.push({
            tipo, empresa: empresaId, enviados: 0, yaEnviados: 0, sinDestinatario: avisos.filter((a) => !a.destinatarios.length).length, fallidos: 0, errores: [],
            avisos: avisos.map((a) => ({ titulo: a.titulo, detalle: a.detalle, destinatarios: a.destinatarios })),
          });
        } else {
          resultados.push({ ...(await enviarAvisos(tipo, avisos)), empresa: empresaId });
        }
      } catch (e) {
        resultados.push({ tipo, empresa: empresaId, enviados: 0, yaEnviados: 0, sinDestinatario: 0, fallidos: 0, errores: [e instanceof Error ? e.message : String(e)] });
      }
    }
  }
  return resultados;
}
