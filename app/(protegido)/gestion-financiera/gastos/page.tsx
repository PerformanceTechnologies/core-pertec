import PanelGerencia, { type DatosGerencia, type Eleccion } from "@/components/fin/gerencia/PanelGerencia";
import { cargarVista, contextoFin, gastosRendidos } from "@/lib/fin/datos";
import { leerHonorarios, retencionesParaPanel } from "@/lib/fin/honorarios";
import { reunirGastos } from "@/lib/fin/panel-gastos";
import { claseDeCategoria, unificarQuienes, type PeriodoId } from "@/lib/fin/panel-gerencia";
import { porPartes } from "@/lib/fin/partes";
import { rutComparable, sumarDias } from "@/lib/fin/reglas";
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
  const categoria = new Map(v.categorias.map((c) => [c.id, c]));
  const movimientos = porPartes(v.movimientos);
  const general = v.proyectos.find((p) => p.esGeneral)?.id ?? null;
  // El plazo que se usa en Tesorería: el del contacto o su contraparte, y si no, el general.
  const plazoDe = (id: string | null, emitida: boolean) => {
    const perfil = id ? v.perfiles.get(id) : undefined;
    const propio = (emitida ? perfil?.condicionVentaDias : perfil?.condicionCompraDias) ?? v.contrapartes.find((c) => c.id === id)?.plazoPagoDias;
    return propio ?? (emitida ? v.p.condicionPagoDefault : v.p.plazoPagoProveedorDias);
  };
  // Un cliente sigue activo si le queda algún proyecto abierto.
  const rutDe = new Map(v.contrapartes.map((c) => [c.id, c.rut]));
  const contratoDe = new Map<string, "activo" | "terminado">();
  for (const p of v.proyectos) {
    const rut = p.mandanteId ? rutDe.get(p.mandanteId) : null;
    if (rut && !p.esGeneral && contratoDe.get(rutComparable(rut)) !== "activo") contratoDe.set(rutComparable(rut), p.estado === "activo" ? "activo" : "terminado");
  }

  const datos: DatosGerencia = {
    hoy: v.hoy,
    facturas: unificarQuienes(v.documentos
      .filter((d) => d.estado === "vigente" && [33, 34, 56, 61].includes(d.tipoDte))
      .map((d) => {
        const emitida = d.direccion === "emitido";
        const signo = d.tipoDte === 61 ? -1 : 1;
        const archivo = archivos.get(d.id);
        return {
          id: d.id, emitida, tipo: d.tipoDte, folio: String(d.folio), fecha: d.fechaEmision,
          vence: d.fechaVencimiento ?? sumarDias(d.fechaEmision, plazoDe(d.contraparteId, emitida)),
          nombre: d.razonSocial ?? (d.contraparteId ? v.nombreDe.get(d.contraparteId) : null) ?? d.rutContraparte ?? "Sin nombre",
          rut: d.rutContraparte ?? "",
          neto: signo * (d.neto + d.exento), total: signo * d.total, saldo: d.saldo, porConciliar: d.porConciliar,
          href: archivo ? `/finanzas/facturacion/documento/${archivo}` : null,
        };
      })),
    movimientos: movimientos.map((m, i) => ({
      id: `${m.id}:${i}`, fecha: m.fecha, monto: m.monto, glosa: m.glosa, cuenta: m.cuentaNombre,
      clase: claseDeCategoria(m.categoriaId ? categoria.get(m.categoriaId) : null),
      fijo: /personal|impuesto/i.test((m.categoriaId && categoria.get(m.categoriaId)?.nombre) || ""),
    })),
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
    contratos: {},
    plazos: { cobro: v.p.condicionPagoDefault, pago: v.p.plazoPagoProveedorDias, minimoCaja: v.p.minimoCaja, deudaTarjeta: v.deudaTarjeta },
  };

  // Las facturas identifican al cliente por su RUT tal como viene escrito.
  for (const f of datos.facturas) {
    const estado = f.emitida ? contratoDe.get(rutComparable(f.rut)) : undefined;
    if (estado) datos.contratos[f.rut] = estado;
  }

  const inicial: Eleccion =
    FECHA.test(sp.desde ?? "") && FECHA.test(sp.hasta ?? "") && sp.desde! <= sp.hasta!
      ? { id: "medida", rango: { desde: sp.desde!, hasta: sp.hasta! } }
      : { id: PERIODOS.find((p) => p === sp.p) ?? "anio" };

  return <PanelGerencia datos={datos} inicial={inicial} />;
}
