import Link from "next/link";
import { porPartes } from "@/lib/fin/partes";
import PanelGastos from "@/components/fin/PanelGastos";
import { cargarVista, gastosRendidos } from "@/lib/fin/datos";
import { reunirGastos } from "@/lib/fin/panel-gastos";
import { retencionesParaPanel } from "@/lib/fin/honorarios";
import { finDeMes, inicioDeMes, sumarDias } from "@/lib/fin/reglas";
import { CAMPO } from "@/lib/estilos";

export const dynamic = "force-dynamic";

const RUTA = "/gestion-financiera/gastos";
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const corta = (f: string) => `${f.slice(8, 10)}-${f.slice(5, 7)}-${f.slice(0, 4)}`;

export default async function GastosPage({ searchParams }: { searchParams: Promise<{ p?: string; desde?: string; hasta?: string }> }) {
  const sp = await searchParams;
  const v = await cargarVista();
  const anio = Number(v.hoy.slice(0, 4));
  const mesAnterior = inicioDeMes(sumarDias(inicioDeMes(v.hoy), -1));
  const periodos = [
    { id: "mes", nombre: "Este mes", desde: inicioDeMes(v.hoy), hasta: finDeMes(v.hoy) },
    { id: "mes-anterior", nombre: "Mes anterior", desde: mesAnterior, hasta: finDeMes(mesAnterior) },
    { id: "anio", nombre: "Este año", desde: `${anio}-01-01`, hasta: `${anio}-12-31` },
    { id: "anio-anterior", nombre: "Año anterior", desde: `${anio - 1}-01-01`, hasta: `${anio - 1}-12-31` },
  ];
  const aMedida = FECHA.test(sp.desde ?? "") && FECHA.test(sp.hasta ?? "") && sp.desde! <= sp.hasta!;
  const elegido = aMedida ? null : periodos.find((x) => x.id === sp.p) ?? periodos.find((x) => x.id === "anio")!;
  const desde = elegido?.desde ?? sp.desde!;
  const hasta = elegido?.hasta ?? sp.hasta!;

  const gastos = reunirGastos({
    desde,
    hasta,
    movimientos: porPartes(v.movimientos),
    boletas: await gastosRendidos(v.empresa.id, desde, hasta),
    factoring: v.operaciones.map((o) => ({ id: o.id, fecha: o.fechaAnticipo ?? o.fechaCesion, costo: o.costoTotal, factor: o.factorNombre, numero: o.numero })),
    honorarios: await retencionesParaPanel(v),
    categorias: v.categorias,
    subcategorias: v.subcategorias,
    proyectoGeneralId: v.proyectos.find((p) => p.esGeneral)?.id ?? null,
  });
  const ultimoBanco = v.movimientos[0]?.fecha;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {periodos.map((x) => (
          <Link
            key={x.id}
            href={`${RUTA}?p=${x.id}`}
            aria-current={elegido?.id === x.id ? "page" : undefined}
            className={`rounded-full px-3 py-1.5 text-xs font-bold transition max-lg:flex max-lg:min-h-11 max-lg:items-center ${elegido?.id === x.id ? "bg-tinta text-crema" : "bg-tinta/[0.06] text-tinta/75 hover:text-tinta"}`}
          >
            {x.nombre}
          </Link>
        ))}
        <form action={RUTA} className="flex flex-wrap items-center gap-2 lg:ml-auto">
          <input type="date" name="desde" defaultValue={desde} required aria-label="Desde" className={`${CAMPO} !w-auto`} />
          <input type="date" name="hasta" defaultValue={hasta} required aria-label="Hasta" className={`${CAMPO} !w-auto`} />
          <button className="rounded-lg border border-borde bg-superficie px-3 py-2 text-xs font-bold text-tinta hover:border-naranjo/50 max-lg:min-h-11">Ver</button>
        </form>
      </div>
      <p className="text-xs text-gris">
        Del {corta(desde)} al {corta(hasta)}
        {ultimoBanco ? ` · banco cargado hasta el ${corta(ultimoBanco)}` : ""}
      </p>
      <PanelGastos
        key={`${desde}-${hasta}`}
        gastos={gastos}
        proyectos={v.proyectos.map((p) => ({ id: p.id, nombre: p.nombre, activo: p.estado === "activo", general: p.esGeneral }))}
        categorias={[...v.categorias]
          .sort((a, b) => a.orden - b.orden)
          .map((c) => ({ id: c.id, nombre: c.nombre, subcategorias: v.subcategorias.filter((s) => s.categoriaId === c.id).map((s) => ({ id: s.id, nombre: s.nombre })) }))}
      />
    </div>
  );
}
