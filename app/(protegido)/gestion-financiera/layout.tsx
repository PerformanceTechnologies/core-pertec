import { IconBuilding, IconCash } from "@tabler/icons-react";
import NavFin from "@/components/fin/NavFin";
import TarjetaGerencia from "@/components/fin/TarjetaGerencia";
import { contextoFin } from "@/lib/fin/datos";
import { puedeVerRemuneraciones } from "@/lib/fin/remuneraciones-acceso";

export const dynamic = "force-dynamic";

export default async function LayoutFinanzas({ children }: { children: React.ReactNode }) {
  const ctx = await contextoFin();
  const { empresa, usuario } = ctx;
  return (
    <div className="animar-entrada">
      {/* Celular: el título ya lo muestra la barra de arriba; aquí queda solo la empresa activa, en una línea. */}
      <header className="mb-5 flex flex-wrap items-center gap-3 max-lg:mb-3 max-lg:justify-end">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-naranjo max-lg:hidden text-white shadow-sm">
          <IconCash size={23} stroke={1.75} />
        </span>
        <div className="min-w-[13rem] max-lg:hidden">
          <h1 className="font-condensed text-2xl font-bold uppercase tracking-tight text-tinta max-lg:text-xl">Gestión financiera</h1>
          <p className="text-sm text-gris max-lg:hidden">De la oportunidad al cobro y de la compra al pago, con la caja a la vista</p>
        </div>
        <div className="max-lg:order-last max-lg:w-full lg:ml-auto">
          <TarjetaGerencia />
        </div>
        {/* Siempre a la vista, para no registrar algo en la empresa equivocada. En escritorio ya la muestra el selector de la barra superior. */}
        <span className="inline-flex lg:hidden items-center gap-1.5 rounded-full border border-naranjo/40 bg-naranjo/[0.08] px-3 py-1.5 text-xs font-bold text-naranjo max-lg:max-w-full" title="Todo lo que ves y registras aquí es de esta empresa">
          <IconBuilding size={14} className="shrink-0" /> <span className="truncate">{empresa.nombre}</span>
        </span>
      </header>
      <NavFin esAdmin={usuario.rol === "admin"} verRemuneraciones={await puedeVerRemuneraciones(ctx)} />
      <div className="escalonar">{children}</div>
    </div>
  );
}
