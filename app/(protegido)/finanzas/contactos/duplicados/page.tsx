import Link from "next/link";
import { IconArrowLeft, IconArrowRight } from "@tabler/icons-react";
import { exigirAccesoContactos, listarContactos } from "@/lib/contactos";
import { paresDuplicados, revisarFusion } from "@/lib/contactos-duplicados";
import { faltantesParaFacturar, type Contacto } from "@/lib/contactos-modelo";
import { HOJA } from "@/components/contactos/Visual";
import BotonFusionar from "@/components/contactos/BotonFusionar";
import { DialogosFin } from "@/components/fin/dialogos";
import { formatearRut } from "@/lib/contratos/rut";

// Contactos que parecen el mismo (lib/contactos-duplicados.ts): cada par con el que se queda a la derecha, lo que se
// movería y, si el repetido ya tiene registros contables, por qué no se puede fusionar.

const MAX = 40;

function Lado({ c, etiqueta }: { c: Contacto; etiqueta: string }) {
  const falta = faltantesParaFacturar(c).filter((f) => f.bloquea).length;
  return (
    <div className="min-w-0 flex-1">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gris">{etiqueta}</p>
      <Link href={`/finanzas/contactos/${c.id}`} className="mt-0.5 block truncate font-semibold text-tinta hover:text-naranjo">{c.razonSocial}</Link>
      <p className="truncate text-xs text-gris">
        {c.rut ? formatearRut(c.rut) : "Sin RUT"}
        {c.giro ? ` · ${c.giro}` : ""}
        {falta ? ` · faltan ${falta} datos` : " · listo para facturar"}
      </p>
    </div>
  );
}

export default async function DuplicadosPage() {
  const [usuario, todos] = await Promise.all([exigirAccesoContactos(), listarContactos()]);
  const pares = paresDuplicados(todos).slice(0, MAX);
  const revisiones = await Promise.all(pares.map((p) => revisarFusion(p.repetido.id)));
  const admin = usuario.rol === "admin";

  return (
    <div className="space-y-4">
      <DialogosFin />
      <Link href="/finanzas/contactos" className="inline-flex items-center gap-1.5 text-sm font-semibold text-gris hover:text-tinta">
        <IconArrowLeft size={16} /> Volver a contactos
      </Link>
      <div>
        <h2 className="text-lg font-bold text-tinta">Contactos que parecen repetidos</h2>
        <p className="mt-1 max-w-2xl text-sm text-gris">
          Mismo nombre, o uno contenido en el otro, y al menos uno sin RUT. Al fusionar, todo pasa al de la derecha, se completan sus datos y el de la
          izquierda se archiva. {admin ? "" : "Solo un administrador puede fusionar."}
        </p>
      </div>

      {pares.length === 0 ? (
        <div className={`${HOJA} p-10 text-center text-sm text-gris`}>No se encontraron contactos repetidos.</div>
      ) : (
        <ul className="space-y-3">
          {pares.map((p, i) => {
            const r = revisiones[i];
            return (
              <li key={p.repetido.id} className={`${HOJA} p-4`}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <Lado c={p.repetido} etiqueta="Repetido (se archiva)" />
                  <IconArrowRight size={18} className="shrink-0 text-gris max-sm:rotate-90" />
                  <Lado c={p.queda} etiqueta="Se queda" />
                  <div className="shrink-0 sm:ml-2">
                    {r.bloqueos.length ? (
                      <p className="max-w-56 text-xs text-aviso">No se puede fusionar: el repetido tiene {r.bloqueos.join(", ")}.</p>
                    ) : admin ? (
                      <BotonFusionar quedaId={p.queda.id} queda={p.queda.razonSocial} repetidoId={p.repetido.id} repetido={p.repetido.razonSocial} mueve={r.seMueven} />
                    ) : null}
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-gris">
                  {p.motivo}
                  {r.seMueven ? ` · ${r.seMueven} ${r.seMueven === 1 ? "registro pasaría" : "registros pasarían"} al que se queda` : " · no tiene nada asociado"}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
