import { TD, TH, Monto } from "@/components/fin/piezas";
import { contextoFin } from "@/lib/fin/datos";
import { boletasDelMes } from "@/lib/fin/honorarios";
import { esNula } from "@/lib/fin/honorarios-mapeo";
import { fechaCl, inicioDeMes, sumarDias } from "@/lib/fin/reglas";
import { CAMPO } from "@/lib/estilos";

export const dynamic = "force-dynamic";

const RUTA = "/gestion-financiera/honorarios";
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

export default async function HonorariosPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const sp = await searchParams;
  const { empresa, usuario, hoy } = await contextoFin();
  // Trae nombre y RUT de personas: por ahora solo la administración.
  if (usuario.rol !== "admin") return <p className="rounded-xl border border-borde bg-superficie p-6 text-sm text-gris">Las boletas de honorarios solo las ve el administrador del Core.</p>;

  const mesAnterior = sumarDias(inicioDeMes(hoy), -1).slice(0, 7);
  const mes = MES.test(sp.mes ?? "") ? sp.mes! : null;
  const r = mes ? await boletasDelMes(empresa.id, mes) : null;
  const vigentes = r?.ok ? r.boletas.filter((b) => !esNula(b)) : [];
  const nulas = r?.ok ? r.boletas.length - vigentes.length : 0;
  const suma = (k: "bruto" | "retencion" | "liquido") => vigentes.reduce((s, b) => s + b[k], 0);

  return (
    <div className="space-y-4">
      <form action={RUTA} className="flex flex-wrap items-center gap-2">
        <label className="text-sm font-semibold text-tinta" htmlFor="mes">Boletas recibidas en</label>
        <input id="mes" type="month" name="mes" defaultValue={mes ?? mesAnterior} max={hoy.slice(0, 7)} required className={`${CAMPO} !w-auto`} />
        <button className="rounded-lg bg-naranjo px-4 py-2 text-xs font-bold uppercase text-white max-lg:min-h-11">Traer del SII</button>
      </form>
      <p className="text-xs text-gris">Se consultan en el momento con la cuenta de SimpleFactura de la empresa. Todavía no se guardan ni se asignan a un proyecto.</p>

      {r && !r.ok && <p role="alert" className="rounded-xl bg-rose-500/[0.08] px-3 py-3 text-sm font-medium text-alerta">{r.error}</p>}

      {r?.ok && r.sinImportar && (
        <p className="rounded-lg bg-amber-500/[0.1] px-3 py-2 text-xs font-medium text-aviso">
          No se pudo actualizar desde el SII (también pasa cuando el mes no tiene boletas): se muestra lo que ya estaba guardado. Si esperas más, vuelve a intentarlo.
        </p>
      )}

      {r?.ok && r.boletas.length === 0 && (
        <p className="rounded-xl border border-borde bg-superficie p-6 text-center text-sm text-gris">
          SimpleFactura no devolvió boletas de ese mes.{r.aviso ? ` Respondió: «${r.aviso}»` : ""}
        </p>
      )}

      {r?.ok && r.boletas.length > 0 && (
        <>
          <p className="text-sm text-tinta">
            <strong>{vigentes.length}</strong> boleta(s){nulas ? ` (más ${nulas} nula(s), que no suman)` : ""} · bruto <strong><Monto valor={suma("bruto")} /></strong> · retención <Monto valor={suma("retencion")} /> · líquido <Monto valor={suma("liquido")} />
          </p>
          {r.campos && <p className="rounded-lg bg-amber-500/[0.1] px-3 py-2 text-xs font-medium text-aviso">Algunos datos no se pudieron leer. La primera boleta llegó así: {r.campos.join(" · ")}</p>}
          <div className="overflow-x-auto rounded-xl border border-borde bg-superficie">
            <table className="w-full min-w-[42rem] text-sm">
              <thead>
                <tr className="border-b border-borde">
                  <th className={TH}>Fecha</th><th className={TH}>N°</th><th className={TH}>Emisor</th><th className={TH}>Estado</th>
                  <th className={`${TH} text-right`}>Bruto</th><th className={`${TH} text-right`}>Retención</th><th className={`${TH} text-right`}>Líquido</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borde">
                {r.boletas.map((b, i) => (
                  <tr key={`${b.rut}-${b.folio}-${i}`} className={esNula(b) ? "opacity-50 [&_.celda-fin]:line-through" : undefined}>
                    <td className={`${TD} whitespace-nowrap`}>{fechaCl(b.fecha)}</td>
                    <td className={TD}>{b.folio || "—"}</td>
                    <td className={TD}><span className="font-semibold text-tinta">{b.nombre ?? "—"}</span>{b.rut && <span className="block text-[11px] text-gris">{b.rut}</span>}</td>
                    <td className={`${TD} text-gris`}>{b.estado ?? "—"}</td>
                    <td className={`${TD} text-right font-semibold`}><Monto valor={b.bruto} /></td>
                    <td className={`${TD} text-right`}><Monto valor={b.retencion} /></td>
                    <td className={`${TD} text-right`}><Monto valor={b.liquido} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
