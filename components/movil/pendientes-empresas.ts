"use client";

import { crearSondeo } from "@/lib/sondeo-cliente";
import { pendientesOtrasEmpresasAction } from "@/app/(protegido)/buzon/acciones";

// Notificaciones sin ver de OTRAS empresas, por id de empresa. Las leen el selector de empresa del
// escritorio y la hoja de cuenta del celular: una sola consulta cada 30 s para los dos.
const sondeo = crearSondeo<Record<string, number>>(() => pendientesOtrasEmpresasAction(), {}, 30_000);

export function usePendientesOtrasEmpresas(empresaActivaId?: string) {
  const porEmpresa = sondeo.useDato(empresaActivaId).valor;
  const total = Object.values(porEmpresa).reduce((a, b) => a + b, 0);
  return { porEmpresa, total };
}
