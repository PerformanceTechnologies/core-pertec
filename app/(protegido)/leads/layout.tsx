import { IconBuilding, IconTargetArrow } from "@tabler/icons-react";
import { contextoLeads } from "@/lib/fin/datos";
import { DialogosFin } from "@/components/fin/dialogos";

export const dynamic = "force-dynamic";

export default async function LayoutLeads({ children }: { children: React.ReactNode }) {
  const { empresa } = await contextoLeads();
  return (
    <div className="animar-entrada">
      <header className="mb-3 flex flex-wrap items-center gap-3 max-lg:mb-4">
        {/* En el celular el título ya lo pone el encabezado fijo: aquí queda solo la empresa. */}
        <span className="grid h-10 w-10 max-lg:hidden place-items-center rounded-xl bg-naranjo text-white shadow-sm">
          <IconTargetArrow size={21} stroke={1.75} />
        </span>
        <div className="min-w-0 flex-1 max-lg:hidden lg:min-w-[13rem]">
          <h1 className="font-condensed text-xl font-bold uppercase leading-tight tracking-tight text-tinta">Leads</h1>
          <p className="text-sm text-gris max-lg:hidden">Del primer contacto a la cotización aceptada: cada paso queda en Gestión financiera</p>
        </div>
        {/* Siempre a la vista, para no registrar algo en la empresa equivocada. En escritorio ya la muestra el selector de la barra superior. */}
        <span className="inline-flex lg:hidden max-w-full items-center gap-1.5 truncate rounded-full border border-naranjo/40 bg-naranjo/[0.08] px-3 py-1.5 text-xs font-bold text-naranjo" title="Todo lo que ves y registras aquí es de esta empresa">
          <IconBuilding size={14} /> {empresa.nombre}
        </span>
      </header>
      {/* Los avisos y diálogos de confirmación (motivo de pérdida, errores) los dibuja este componente. */}
      <DialogosFin />
      <div className="escalonar">{children}</div>
    </div>
  );
}
