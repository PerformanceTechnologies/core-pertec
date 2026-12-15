import { IconBell, IconSend, IconUsers } from "@tabler/icons-react";
import { AVISOS_DE_HOY } from "@/lib/avisos/correr";
import { candidatosAvisoCorreo, configAvisoCorreo, type AvisoCorreo } from "@/lib/avisos/datos";
import { DEFINICION_AVISO, FALTA_SQL_AVISOS_CORREO, TIPOS_AVISO_CORREO, textoDias, type ConfigAvisoCorreo, type TipoAvisoCorreo } from "@/lib/avisos/modelo";
import { TARJETA } from "@/lib/estilos";
import { BotonAccion, Campo, FormAccion } from "@/components/fin/ui";
import { BOTON_SEC, CAMPO } from "@/components/fin/estilos";
import { enviarEjemploAvisoCorreoAction, guardarAvisoCorreoAction } from "../acciones-config";

// Configuración › Automatizaciones: los avisos por correo de cobranza, acreditación, flota y fondos (lib/avisos).

export interface DatosAvisoCorreo {
  tipo: TipoAvisoCorreo;
  config: ConfigAvisoCorreo | null;
  candidatos: { id: string; nombre: string; correo: string }[];
  hoyTocan: AvisoCorreo[];
  error: string | null;
}

export async function datosAvisosCorreo(empresaId: string, hoy: string): Promise<DatosAvisoCorreo[]> {
  return Promise.all(
    TIPOS_AVISO_CORREO.map(async (tipo): Promise<DatosAvisoCorreo> => {
      const [config, candidatos] = await Promise.all([configAvisoCorreo(empresaId, tipo), candidatosAvisoCorreo(tipo)]);
      let hoyTocan: AvisoCorreo[] = [];
      let error: string | null = null;
      if (config) {
        try {
          hoyTocan = await AVISOS_DE_HOY[tipo](empresaId, config, hoy);
        } catch (e) {
          error = e instanceof Error ? e.message : String(e);
        }
      }
      return { tipo, config, candidatos, hoyTocan, error };
    }),
  );
}

export function estadoAvisoCorreo(d: DatosAvisoCorreo): { activo: boolean; texto: string } {
  if (!d.config) return { activo: false, texto: "Sin configurar" };
  if (!d.config.activo) return { activo: false, texto: "Apagado" };
  return { activo: true, texto: `Activo · días ${textoDias(d.config.dias)}${d.config.repetir ? ` · cada ${d.config.repetir} vencido` : ""}` };
}

export function AvisoCorreoConfig({ d, esAdmin }: { d: DatosAvisoCorreo; esAdmin: boolean }) {
  if (!d.config) return <div className={`${TARJETA} max-w-3xl p-5 text-sm text-gris`}>{FALTA_SQL_AVISOS_CORREO}</div>;
  const def = DEFINICION_AVISO[d.tipo];
  const c = d.config;
  const elegidos = new Set(c.destinatarios);
  const sinDestino = d.hoyTocan.filter((a) => !a.destinatarios.length).length;
  return (
    <div className="grid max-w-5xl gap-5 lg:grid-cols-[1fr_20rem]">
      <div className={`${TARJETA} p-5 max-lg:p-4`}>
        {!esAdmin && <p className="mb-4 rounded-lg bg-tinta/[0.04] px-3 py-2 text-xs text-gris">Solo el administrador del sistema puede cambiar esta configuración.</p>}
        <FormAccion accion={guardarAvisoCorreoAction} className="space-y-6">
          <input type="hidden" name="tipo" value={d.tipo} />
          <fieldset>
            <legend className="mb-2.5 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-naranjo"><IconBell size={15} /> Cuándo avisar</legend>
            <div className="grid gap-3 lg:grid-cols-2">
              <label className="flex items-center gap-2.5 rounded-xl border border-borde p-3 text-sm lg:col-span-2">
                <input type="checkbox" name="activo" defaultChecked={c.activo} />
                <span className="font-semibold text-tinta">Avisos activos</span>
              </label>
              <Campo etiqueta="Días de aviso" ayuda={`Separados por coma. 7 = faltan 7 días, 0 = el día que vence, -15 = 15 días después. Hasta ${def.maxAntes} días antes.`}>
                <input name="dias" defaultValue={textoDias(c.dias)} className={CAMPO} />
              </Campo>
              <Campo etiqueta="Ya vencido, repetir cada (días)" ayuda="0 = no repetir.">
                <input name="repetir" defaultValue={c.repetir} inputMode="numeric" className={CAMPO} />
              </Campo>
              <p className="text-[11px] text-gris lg:col-span-2">Un correo por cada caso, una vez al día a las 8 de la mañana. Cada aviso sale una sola vez.</p>
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2.5 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-naranjo"><IconUsers size={15} /> A quién le llegan</legend>
            <p className="mb-2 text-xs text-tinta/80">{def.destinatarios}</p>
            <div className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-borde p-2">
              {d.candidatos.length === 0 && <p className="p-2 text-xs text-gris">No hay usuarios para elegir.</p>}
              {d.candidatos.map((p) => (
                <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-tinta/[0.04] max-lg:min-h-11">
                  <input type="checkbox" name="destinatarios" value={p.id} defaultChecked={elegidos.has(p.id)} />
                  <span className="text-tinta">{p.nombre}</span>
                  <span className="truncate text-[11px] text-gris">{p.correo}</span>
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-gris">{elegidos.size > 0 ? `${elegidos.size} persona(s) elegida(s).` : "Nadie elegido."} Solo les llega a usuarios activos del Core: el enlace del correo pide sesión.</p>
          </fieldset>
        </FormAccion>
      </div>

      <div className="space-y-3">
        <div className={`${TARJETA} p-4`}>
          <h3 className="text-sm font-bold text-tinta">{c.activo ? "Hoy" : "Si estuviera activo, hoy"} tocan {d.hoyTocan.length} aviso(s)</h3>
          {d.error && <p className="mt-2 text-xs text-alerta">{d.error}</p>}
          <ul className="mt-2 space-y-1.5">
            {d.hoyTocan.slice(0, 8).map((a) => (
              <li key={`${a.entidad}-${a.hito}`} className="text-xs">
                <a href={a.ruta} className="font-semibold text-tinta hover:text-naranjo">{a.titulo}</a>
                <span className="text-gris"> · {a.detalle}{a.destinatarios.length ? "" : " · sin destinatario"}</span>
              </li>
            ))}
            {d.hoyTocan.length > 8 && <li className="text-xs text-gris">y {d.hoyTocan.length - 8} más.</li>}
            {d.hoyTocan.length === 0 && !d.error && <li className="text-xs text-gris">Nada que avisar hoy.</li>}
          </ul>
          {sinDestino > 0 && <p className="mt-2 text-[11px] text-aviso">{sinDestino} sin destinatario: no se enviarán.</p>}
        </div>
        <div className={`${TARJETA} p-4`}>
          <p className="mb-2 text-xs text-gris">Para ver cómo llega, te mandamos un ejemplo solo a ti.</p>
          <BotonAccion accion={enviarEjemploAvisoCorreoAction.bind(null, d.tipo)} className={BOTON_SEC}><IconSend size={14} /> Enviarme un ejemplo</BotonAccion>
        </div>
      </div>
    </div>
  );
}
