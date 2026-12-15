import { IconAlertTriangle } from "@tabler/icons-react";
import { CifraMovil, DatosMovil } from "@/components/movil/piezas";
import type { Avance } from "@/lib/contratos/contratos-estado";
import { ChipsC } from "./piezas";

/**
 * La parte de arriba de la ficha de una persona o un vehículo en el celular: nombre y estado,
 * cuánto le falta (una cifra), los avisos, 4–6 datos y las pestañas como chips. Solo lg:hidden.
 */
export default function CabeceraFichaMovil({
  titulo,
  estado,
  meta,
  avance,
  avisos,
  datos,
  pestanas,
}: {
  titulo: string;
  estado: React.ReactNode;
  meta?: string;
  avance: Avance;
  avisos: string[];
  datos: [string, React.ReactNode][];
  pestanas: { href: string; texto: string; activo: boolean }[];
}) {
  const faltan = avance.total - avance.subidos;
  return (
    <div className="space-y-4 lg:hidden">
      <div>
        <h1 className="text-xl font-semibold leading-tight text-tinta [overflow-wrap:anywhere]">{titulo}</h1>
        <p className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-gris">
          <span className="shrink-0">{estado}</span>
          {meta && <span aria-hidden>·</span>}
          {meta && <span className="min-w-0 truncate">{meta}</span>}
        </p>
      </div>

      {avance.total > 0 && (
        <CifraMovil
          etiqueta="Documentos"
          valor={`${avance.porcentaje}%`}
          tono={faltan === 0 ? "text-ok" : ""}
          detalle={faltan === 0 ? "Todo cargado y vigente." : `Faltan ${faltan} de ${avance.total}`}
        />
      )}

      {avisos.length > 0 && (
        <ul className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm font-semibold text-amber-800">
          {avisos.map((a) => (
            <li key={a} className="flex items-start gap-2">
              <IconAlertTriangle size={16} className="mt-0.5 shrink-0" />
              {a}
            </li>
          ))}
        </ul>
      )}

      <DatosMovil filas={datos} />

      <ChipsC opciones={pestanas} />
    </div>
  );
}
