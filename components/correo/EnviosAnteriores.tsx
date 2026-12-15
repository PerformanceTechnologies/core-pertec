import { IconHistory } from "@tabler/icons-react";
import type { CorreoEnviado } from "@/lib/correos-historial";

// Los últimos correos enviados a este contacto, plegados bajo «Con copia a» en los diálogos de envío
// (facturas, cotizaciones, OC). Ver lib/correos-historial.ts.

const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { timeZone: "America/Santiago", day: "numeric", month: "short", year: "numeric" });

/** Debajo de «Con copia a»: avisa que las copias vienen de envíos anteriores. */
export function NotaCopiasAnteriores({ cuantas }: { cuantas: number }) {
  if (!cuantas) return null;
  return <span className="mt-1 block text-[11px] text-gris">{cuantas === 1 ? "Puesta" : "Puestas"} porque {cuantas === 1 ? "se copió" : "se copiaron"} en envíos anteriores a este contacto. Puedes quitarlas.</span>;
}

export default function EnviosAnteriores({ anteriores }: { anteriores: CorreoEnviado[] }) {
  if (!anteriores.length) return null;
  return (
    <details className="rounded-xl border border-borde bg-tinta/[0.02] px-3 py-2 text-[12.5px]">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 font-semibold text-tinta/80 [&::-webkit-details-marker]:hidden">
        <IconHistory size={15} className="text-gris" /> Envíos anteriores a este contacto ({anteriores.length}{anteriores.length === 5 ? "+" : ""})
      </summary>
      <ul className="mt-2 divide-y divide-borde">
        {anteriores.map((c) => (
          <li key={c.id} className="py-1.5">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-semibold text-tinta">{c.referencia ?? c.asunto ?? "Correo"}</span>
              <span className="text-[11px] text-gris">{fecha(c.enviadoEn)}{c.enviadoPor ? ` · ${c.enviadoPor}` : ""}</span>
            </p>
            <p className="break-words text-[11.5px] text-gris">Para: {c.para.join(", ") || "—"}</p>
            {c.copias.length > 0 && <p className="break-words text-[11.5px] text-gris">Copia: {c.copias.join(", ")}</p>}
          </li>
        ))}
      </ul>
    </details>
  );
}
