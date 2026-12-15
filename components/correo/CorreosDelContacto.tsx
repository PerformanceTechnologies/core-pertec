import { IconMailForward } from "@tabler/icons-react";
import { HOJA } from "@/components/contactos/Visual";
import { PlegableMovil } from "@/components/movil/piezas";
import type { CorreoEnviado } from "@/lib/correos-historial";

// La ficha del contacto: los correos que se le han enviado desde el Core (facturas, cotizaciones, OC), con quién iba
// en copia. Ver lib/correos-historial.ts.

const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { timeZone: "America/Santiago", day: "numeric", month: "short", year: "numeric" });

function Lista({ correos, empresas }: { correos: CorreoEnviado[]; empresas: Map<string, string> }) {
  const variasEmpresas = new Set(correos.map((c) => c.empresaId)).size > 1;
  return (
    <ul className="divide-y divide-borde">
      {correos.map((c) => (
        <li key={c.id} className="py-2.5">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-sm font-semibold text-tinta">{c.referencia ?? c.asunto ?? "Correo"}</span>
            <span className="text-[11px] text-gris">
              {fecha(c.enviadoEn)}
              {c.enviadoPor ? ` · ${c.enviadoPor}` : ""}
              {variasEmpresas ? ` · ${empresas.get(c.empresaId) ?? ""}` : ""}
            </span>
          </p>
          <p className="break-words text-xs text-gris">Para: {c.para.join(", ") || "—"}</p>
          {c.copias.length > 0 && <p className="break-words text-xs text-gris">Copia: {c.copias.join(", ")}</p>}
        </li>
      ))}
    </ul>
  );
}

export default function CorreosDelContacto({ correos, empresas }: { correos: CorreoEnviado[]; empresas: Map<string, string> }) {
  if (!correos.length) return null;
  return (
    <>
      <PlegableMovil titulo="Correos enviados" resumen={correos.length}>
        <Lista correos={correos} empresas={empresas} />
      </PlegableMovil>
      <section className={`${HOJA} p-5 max-lg:hidden`}>
        <h3 className="flex items-center gap-2 text-sm font-bold text-tinta">
          <IconMailForward size={18} className="text-naranjo" /> Correos enviados
          <span className="ml-auto text-[11px] font-normal text-gris-suave">Los últimos {correos.length}. Las copias se proponen solas en el próximo envío.</span>
        </h3>
        <div className="mt-2">
          <Lista correos={correos} empresas={empresas} />
        </div>
      </section>
    </>
  );
}
