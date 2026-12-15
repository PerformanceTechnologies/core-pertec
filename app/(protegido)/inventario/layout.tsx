import { IconBuildingWarehouse } from "@tabler/icons-react";
import NavInventario, { BotonTablero } from "@/components/inventario/NavInventario";
import { exigirAccesoApp } from "@/lib/autorizacion";

export const dynamic = "force-dynamic";

export default async function LayoutInventario({ children }: { children: React.ReactNode }) {
  await exigirAccesoApp("inventario");

  return (
    <div className="animar-entrada">
      <header className="mb-5 flex items-center gap-3 max-lg:hidden">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-naranjo text-white shadow-sm">
          <IconBuildingWarehouse size={23} stroke={1.75} />
        </span>
        <div>
          <div className="flex items-center gap-3">
            <h1 className="font-condensed text-2xl font-bold uppercase tracking-tight text-tinta">Inventario</h1>
            <BotonTablero />
          </div>
          <p className="text-sm text-gris max-lg:hidden">Stock, bodegas y movimientos de doble entrada</p>
        </div>
      </header>
      <>
        <NavInventario />
        {children}
      </>
    </div>
  );
}
