import PanelGerencia, { type DatosGerencia, type Eleccion } from "@/components/fin/gerencia/PanelGerencia";
import { cargarVista, contextoFin, gastosRendidos } from "@/lib/fin/datos";
import { leerHonorarios, retencionesParaPanel } from "@/lib/fin/honorarios";
import { entradaPanel } from "@/lib/fin/panel-entrada";
import { reunirGastos } from "@/lib/fin/panel-gastos";
import type { PeriodoId } from "@/lib/fin/panel-gerencia";
import { porPartes } from "@/lib/fin/partes";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const PERIODOS: PeriodoId[] = ["mes", "mes-anterior", "trimestre", "anio", "anio-anterior"];

/** El documento del archivo que corresponde a cada factura de los libros, para abrirlo desde el detalle. */
async function archivosDe(empresaId: string): Promise<Map<string, string>> {
  const salida = new Map<string, string>();
  for (let desde = 0; desde < 40_000; desde += 1000) {
    const { data, error } = await supabaseAdmin.from("fin_dte_archivo").select("id, documento_id").eq("empresa_id", empresaId).not("documento_id", "is", null).order("id").range(desde, desde + 999);
    if (error) console.warn("[panel] archivo DTE:", error.message);
    for (const f of data ?? []) salida.set(f.documento_id, f.id);
    if ((data ?? []).length < 1000) break;
  }
  return salida;
}

export default async function PanelPage({ searchParams }: { searchParams: Promise<{ p?: string; desde?: string; hasta?: string }> }) {
  const sp = await searchParams;
  const [v, ctx] = await Promise.all([cargarVista(), contextoFin()]);
  const anio = Number(v.hoy.slice(0, 4));
  const desde = `${anio - 1}-01-01`;
  const hasta = `${anio}-12-31`;

  const [boletas, honorarios, retenciones, archivos] = await Promise.all([
    gastosRendidos(v.empresa.id, desde, hasta),
    ctx.usuario.rol === "admin" ? leerHonorarios(v.empresa.id) : null,
    retencionesParaPanel(v),
    archivosDe(v.empresa.id),
  ]);
  const movimientos = porPartes(v.movimientos);
  const general = v.proyectos.find((p) => p.esGeneral)?.id ?? null;
  const entrada = entradaPanel(v);

  const datos: DatosGerencia = {
    hoy: v.hoy,
    facturas: entrada.facturas.map((f) => {
      const archivo = archivos.get(f.id);
      return { ...f, href: archivo ? `/finanzas/facturacion/documento/${archivo}` : null };
    }),
    movimientos: entrada.movimientos,
    gastos: reunirGastos({
      desde,
      hasta,
      movimientos,
      boletas,
      factoring: v.operaciones.map((o) => ({ id: o.id, fecha: o.fechaAnticipo ?? o.fechaCesion, costo: o.costoTotal, factor: o.factorNombre, numero: o.numero })),
      honorarios: retenciones,
      categorias: v.categorias,
      subcategorias: v.subcategorias,
      proyectoGeneralId: general,
    }).items,
    proyectos: v.proyectos.map((p) => ({ id: p.id, nombre: p.nombre, activo: p.estado === "activo", general: p.esGeneral })),
    categorias: [...v.categorias]
      .sort((a, b) => a.orden - b.orden)
      .map((c) => ({ id: c.id, nombre: c.nombre, subcategorias: v.subcategorias.filter((s) => s.categoriaId === c.id).map((s) => ({ id: s.id, nombre: s.nombre })) })),
    cuentas: v.cuentas.filter((c) => c.tipo === "banco" && c.activa).map((c) => ({ nombre: c.nombre, saldo: c.saldoBanco ?? 0, fecha: c.fechaSaldo })),
    honorariosSinProyecto: honorarios ? honorarios.filter((h) => !h.nula && !h.proyectoId && h.fecha.startsWith(String(anio))).length : null,
    conciliaDesde: typeof v.flags.dte_pendientes_desde === "string" ? v.flags.dte_pendientes_desde : null,
    ultimoBanco: v.movimientos[0]?.fecha ?? null,
    contratos: entrada.contratos,
    plazos: entrada.plazos,
    otros: entrada.otros,
    fijosCargados: entrada.fijosCargados,
  };

  const inicial: Eleccion =
    FECHA.test(sp.desde ?? "") && FECHA.test(sp.hasta ?? "") && sp.desde! <= sp.hasta!
      ? { id: "medida", rango: { desde: sp.desde!, hasta: sp.hasta! } }
      : { id: PERIODOS.find((p) => p === sp.p) ?? "mes" };

  return <PanelGerencia datos={datos} inicial={inicial} />;
}
