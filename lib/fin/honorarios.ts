import "server-only";
import { supabaseAdmin } from "../supabase-admin";
import { auditar, cargarVista, periodoCerrado, revienta, type ContextoFin, type VistaFin } from "./datos";
import { leerNominasDeMovimientos } from "./conciliar-nomina";
import { boletaRecibidaPdf, boletasRecibidas } from "./dte/simplefactura";
import { proveedorDe } from "./dte/servicio";
import { candidatosDe, claveEnlace, enlaceVigente, exactosSinDuda, type CargoBanco, type ModoEnlace } from "./honorarios-cruce";
import { boletasEntendidas, camposDe, esNula, mapearBoleta } from "./honorarios-mapeo";
import { pagoEjecutado } from "./nomina-calce";
import type { RetencionHonorario } from "./panel-gastos";
import { inicioDeMes, sumarDias, type Iso } from "./reglas";

// -----------------------------------------------------------------------------
//  Boletas de honorarios recibidas: se traen de SimpleFactura, se guardan (fin_honorarios, migración 0033), se les pone
//  proyecto y tipo de gasto y se ligan a su pago. Ligar clasifica ese pago igual que la boleta; desligar lo deja como estaba.
// -----------------------------------------------------------------------------

export interface Honorario {
  id: string;
  rut: string;
  folio: string;
  nombre: string | null;
  fecha: Iso;
  bruto: number;
  retencion: number;
  liquido: number;
  nula: boolean;
  proyectoId: string | null;
  subcategoriaId: string | null;
  enlace: { movimientoId: string; idLinea: string | null; modo: ModoEnlace; antes: Record<string, unknown> | null } | null;
}

const faltaLaTabla = (e: { code?: string } | null) => e?.code === "42P01" || e?.code === "PGRST205";
const FALTA = "Falta correr la migración 0033 en la base de datos.";

interface Fila {
  id: string; rut_emisor: string; folio: string; nombre: string | null; fecha: string; bruto: number | string; retencion: number | string; liquido: number | string; nula: boolean;
  proyecto_id: string | null; subcategoria_id: string | null; movimiento_id: string | null; id_linea: string | null; modo: ModoEnlace | null; antes: Record<string, unknown> | null;
}

function leer(f: Fila): Honorario {
  return {
    id: f.id, rut: f.rut_emisor, folio: f.folio, nombre: f.nombre, fecha: f.fecha, bruto: Number(f.bruto), retencion: Number(f.retencion), liquido: Number(f.liquido), nula: f.nula,
    proyectoId: f.proyecto_id, subcategoriaId: f.subcategoria_id,
    enlace: f.movimiento_id && f.modo ? { movimientoId: f.movimiento_id, idLinea: f.id_linea, modo: f.modo, antes: f.antes } : null,
  };
}

/** Todas las guardadas de la empresa; null si la migración 0033 aún no corre. */
export async function leerHonorarios(empresaId: string): Promise<Honorario[] | null> {
  const salida: Honorario[] = [];
  for (let desde = 0; desde < 50_000; desde += 1000) {
    const { data, error } = await supabaseAdmin.from("fin_honorarios").select("*").eq("empresa_id", empresaId).order("fecha", { ascending: false }).order("id").range(desde, desde + 999);
    if (faltaLaTabla(error)) return null;
    revienta("leer las boletas de honorarios", error);
    salida.push(...((data ?? []) as Fila[]).map(leer));
    if ((data ?? []).length < 1000) break;
  }
  return salida;
}

/** El PDF de una boleta guardada; null si no es de la empresa. */
export async function pdfHonorario(empresaId: string, id: string): Promise<{ nombre: string; contenido: Buffer } | null> {
  const b = (await leerHonorarios(empresaId))?.find((x) => x.id === id);
  if (!b) return null;
  const { cfg, cuenta } = await proveedorDe(empresaId, "consulta");
  const contenido = await boletaRecibidaPdf(cuenta, cfg.emisor, b.rut, b.folio);
  return { nombre: `Boleta honorarios ${b.folio} - ${b.nombre ?? b.rut}`.replace(/[^\p{L}\p{N} .-]/gu, "").trim(), contenido };
}

/** Los cargos del banco desde una fecha, con las líneas de su nómina: contra eso se cruzan las boletas. */
export async function cargosDelBanco(v: VistaFin, desde: Iso): Promise<CargoBanco[]> {
  const egresos = v.movimientos.filter((m) => m.monto < 0 && m.fecha >= desde);
  const nominas = await leerNominasDeMovimientos(v.empresa.id, egresos.map((m) => m.id));
  return egresos.map((m) => ({
    id: m.id, fecha: m.fecha, glosa: m.glosa, monto: Math.round(-m.monto), categoriaId: m.categoriaId, conciliado: m.conciliaciones > 0,
    partes: m.partes?.map((p) => ({ idLinea: p.idLinea, monto: p.monto, conPago: Boolean(p.pago) })) ?? null,
    lineas: nominas.get(m.id)?.lineas.map((l) => ({ idLinea: l.idLinea, rut: l.rut, monto: l.monto, pagada: pagoEjecutado(l.estado) })) ?? null,
  }));
}

/** Los pagos ya tomados por otras boletas (solo los enlaces que siguen en pie). */
export function pagosUsados(boletas: Honorario[], cargos: CargoBanco[], menos?: string): Set<string> {
  const porId = new Map(cargos.map((c) => [c.id, c]));
  return new Set(boletas.filter((b) => b.id !== menos && b.enlace && enlaceVigente(b.enlace, porId.get(b.enlace.movimientoId))).map((b) => claveEnlace(b.enlace!.movimientoId, b.enlace!.idLinea)));
}

/** Lo que el panel de gastos suma por retención: las boletas ligadas cuyo pago sigue en pie. */
export async function retencionesParaPanel(v: VistaFin): Promise<RetencionHonorario[]> {
  const boletas = (await leerHonorarios(v.empresa.id))?.filter((b) => !b.nula && b.enlace && b.retencion > 0) ?? [];
  if (boletas.length === 0) return [];
  const porId = new Map(v.movimientos.map((m) => [m.id, m]));
  return boletas.flatMap((b) => {
    const m = porId.get(b.enlace!.movimientoId);
    const vigente = m && (b.enlace!.modo === "cargo" ? Boolean(m.categoriaId) && !m.partes : Boolean(m.partes?.some((p) => p.idLinea === b.enlace!.idLinea)));
    return vigente ? [{ id: b.id, folio: b.folio, fechaBoleta: b.fecha, fechaPago: m.fecha, retencion: b.retencion, proyectoId: b.proyectoId, subcategoriaId: b.subcategoriaId }] : [];
  });
}

export type Resultado = { ok: true; mensaje: string } | { ok: false; error: string };

/** Trae de SimpleFactura las boletas de un año y las guarda. Importa antes desde el SII el mes en curso y el anterior. */
export async function traerHonorarios(ctx: ContextoFin, anio: number, hoy: Iso): Promise<Resultado> {
  const { cfg, cuenta } = await proveedorDe(ctx.empresa.id, "consulta");
  const recientes = [hoy, sumarDias(inicioDeMes(hoy), -1)].map((f) => f.slice(0, 7)).filter((m) => m.startsWith(String(anio)));
  const r = await boletasRecibidas(cuenta, cfg.emisor, `${anio}-01-01`, `${anio}-12-31`, recientes);
  const boletas = r.filas.map(mapearBoleta);
  if (!boletasEntendidas(boletas)) return { ok: false, error: `SimpleFactura cambió la forma de las boletas: ${camposDe(r.filas).join(" · ")}`.slice(0, 500) };
  const validas = boletas.filter((b) => b.fecha && b.rut);
  if (validas.length > 0) {
    const ahora = new Date().toISOString();
    // Solo los datos de la boleta: el proyecto, el tipo y el pago ya asignados no se tocan.
    const { error } = await supabaseAdmin.from("fin_honorarios").upsert(
      validas.map((b) => ({
        empresa_id: ctx.empresa.id, rut_emisor: b.rut!, folio: b.folio, nombre: b.nombre, fecha: b.fecha!, bruto: b.bruto, retencion: b.retencion,
        liquido: b.liquido, nula: esNula(b), actualizado_en: ahora,
      })),
      { onConflict: "empresa_id,rut_emisor,folio" },
    );
    if (faltaLaTabla(error)) return { ok: false, error: FALTA };
    revienta("guardar las boletas", error);
  }
  await auditar(ctx, "fin_honorarios", null, "sincronizar", `${validas.length} boletas de honorarios de ${anio} traídas de SimpleFactura`);
  return { ok: true, mensaje: `${validas.length} boleta(s) de ${anio}.${r.sinImportar ? " No se pudo actualizar desde el SII los últimos meses: se trajo lo que SimpleFactura tenía guardado." : ""}` };
}

/** Deja el pago como estaba antes de ligarlo. */
async function soltarPago(empresaId: string, e: NonNullable<Honorario["enlace"]>): Promise<void> {
  if (e.modo === "cargo") {
    const { error } = await supabaseAdmin.from("fin_movimientos").update({ ...(e.antes ?? {}), actualizado_en: new Date().toISOString() }).eq("id", e.movimientoId).eq("empresa_id", empresaId);
    revienta("devolver la clasificación del cargo", error);
    return;
  }
  const q = () => supabaseAdmin.from("fin_movimiento_partes");
  const { error } = e.antes
    ? await q().update(e.antes).eq("empresa_id", empresaId).eq("movimiento_id", e.movimientoId).eq("id_linea", e.idLinea!)
    : await q().delete().eq("empresa_id", empresaId).eq("movimiento_id", e.movimientoId).eq("id_linea", e.idLinea!);
  revienta("devolver la línea", error);
}

export interface PedidoHonorario {
  proyectoId: string | null;
  subcategoriaId: string | null;
  /** claveEnlace del pago elegido; null = sin pago. */
  pago: string | null;
}

/** Guarda proyecto, tipo y pago de una boleta. El pago elegido tiene que ser uno de los que el cruce ofrece. */
export async function guardarHonorario(ctx: ContextoFin, id: string, pedido: PedidoHonorario): Promise<Resultado> {
  const vista = await cargarVista();
  const boletas = await leerHonorarios(ctx.empresa.id);
  if (!boletas) return { ok: false, error: FALTA };
  const b = boletas.find((x) => x.id === id);
  if (!b) return { ok: false, error: "Esa boleta ya no está." };
  if (b.nula) return { ok: false, error: "La boleta está nula: no es gasto." };
  const sub = pedido.subcategoriaId ? vista.subcategorias.find((s) => s.id === pedido.subcategoriaId) : undefined;
  if (pedido.subcategoriaId && !sub) return { ok: false, error: "Ese tipo de gasto no existe." };
  if (pedido.proyectoId && !vista.proyectos.some((p) => p.id === pedido.proyectoId)) return { ok: false, error: "Ese proyecto no existe." };
  if (pedido.pago && (!sub || !pedido.proyectoId)) return { ok: false, error: "Para ligar el pago, elige el proyecto y el tipo de gasto." };

  const cargos = await cargosDelBanco(vista, sumarDias(b.fecha, -60));
  const porId = new Map(cargos.map((c) => [c.id, c]));
  const vigente = b.enlace && enlaceVigente(b.enlace, porId.get(b.enlace.movimientoId)) ? b.enlace : null;
  const mismo = vigente && pedido.pago === claveEnlace(vigente.movimientoId, vigente.idLinea);
  const nuevo = !mismo && pedido.pago ? candidatosDe(b, cargos, pagosUsados(boletas, cargos, b.id)).find((c) => claveEnlace(c.movimientoId, c.idLinea) === pedido.pago) : null;
  if (!mismo && pedido.pago && !nuevo) return { ok: false, error: "Ese pago ya no está disponible: vuelve a abrir la ventana." };

  for (const movimientoId of [nuevo?.movimientoId, vigente?.movimientoId]) {
    const m = movimientoId ? vista.movimientos.find((x) => x.id === movimientoId) : undefined;
    const cerrado = m ? await periodoCerrado(ctx.empresa.id, m.fecha) : null;
    if (cerrado) return { ok: false, error: cerrado };
  }

  if (vigente && !mismo) await soltarPago(ctx.empresa.id, vigente);
  let enlace: Honorario["enlace"] = mismo ? vigente : null;
  const clasificacion = sub ? { categoria_id: sub.categoriaId, subcategoria_id: sub.id, proyecto_id: pedido.proyectoId } : null;
  if (nuevo && clasificacion) {
    const m = vista.movimientos.find((x) => x.id === nuevo.movimientoId)!;
    let antes: Record<string, unknown> | null = null;
    if (nuevo.modo === "cargo") {
      antes = { categoria_id: m.categoriaId, subcategoria_id: m.subcategoriaId ?? null, proyecto_id: m.proyectoId, clasificado_por: m.clasificadoPor };
      const { error } = await supabaseAdmin.from("fin_movimientos").update({ ...clasificacion, clasificado_por: "manual", actualizado_en: new Date().toISOString() }).eq("id", m.id).eq("empresa_id", ctx.empresa.id);
      revienta("clasificar el cargo", error);
    } else {
      const parte = m.partes?.find((p) => p.idLinea === nuevo.idLinea);
      antes = parte ? { categoria_id: parte.categoriaId, subcategoria_id: parte.subcategoriaId, proyecto_id: parte.proyectoId } : null;
      const { error } = await supabaseAdmin.from("fin_movimiento_partes").upsert(
        { empresa_id: ctx.empresa.id, movimiento_id: m.id, id_linea: nuevo.idLinea, monto: nuevo.monto, ...clasificacion, creado_por: ctx.usuario.correo },
        { onConflict: "movimiento_id,id_linea" },
      );
      revienta("clasificar la línea", error);
    }
    enlace = { movimientoId: nuevo.movimientoId, idLinea: nuevo.idLinea, modo: nuevo.modo, antes };
    // Un enlace antiguo que ya no está en pie (se quitó la división en Tesorería) no puede seguir ocupando este pago.
    const viejos = supabaseAdmin.from("fin_honorarios").update({ movimiento_id: null, id_linea: null, modo: null, antes: null }).eq("empresa_id", ctx.empresa.id).eq("movimiento_id", nuevo.movimientoId).neq("id", b.id);
    revienta("soltar un enlace antiguo", (await (nuevo.idLinea ? viejos.eq("id_linea", nuevo.idLinea) : viejos.is("id_linea", null))).error);
  } else if (mismo && clasificacion) {
    // El pago sigue siendo el mismo: solo cambia cómo queda clasificado.
    const { error } =
      vigente.modo === "cargo"
        ? await supabaseAdmin.from("fin_movimientos").update({ ...clasificacion, actualizado_en: new Date().toISOString() }).eq("id", vigente.movimientoId).eq("empresa_id", ctx.empresa.id)
        : await supabaseAdmin.from("fin_movimiento_partes").update(clasificacion).eq("empresa_id", ctx.empresa.id).eq("movimiento_id", vigente.movimientoId).eq("id_linea", vigente.idLinea!);
    revienta("reclasificar el pago", error);
  }

  const { error } = await supabaseAdmin
    .from("fin_honorarios")
    .update({
      proyecto_id: pedido.proyectoId, subcategoria_id: pedido.subcategoriaId, movimiento_id: enlace?.movimientoId ?? null, id_linea: enlace?.idLinea ?? null,
      modo: enlace?.modo ?? null, antes: enlace?.antes ?? null, actualizado_en: new Date().toISOString(),
    })
    .eq("id", b.id)
    .eq("empresa_id", ctx.empresa.id);
  revienta("guardar la boleta", error);
  await auditar(ctx, "fin_honorarios", b.id, "asignar", `Boleta ${b.folio}: ${sub?.nombre ?? "sin tipo"}; ${enlace ? "con pago ligado" : "sin pago"}`);
  return { ok: true, mensaje: enlace ? "Guardada y ligada a su pago." : "Guardada." };
}

/** Liga de una vez las boletas con un único pago exacto. Las que no tienen proyecto o tipo toman los elegidos. */
export async function ligarExactas(ctx: ContextoFin, ids: string[], porDefecto: { proyectoId: string; subcategoriaId: string }): Promise<Resultado> {
  const vista = await cargarVista();
  const boletas = await leerHonorarios(ctx.empresa.id);
  if (!boletas) return { ok: false, error: FALTA };
  const libres = boletas.filter((b) => !b.nula && !b.enlace && ids.includes(b.id));
  if (libres.length === 0) return { ok: false, error: "No hay boletas por ligar." };
  const cargos = await cargosDelBanco(vista, sumarDias(libres.reduce((f, b) => (b.fecha < f ? b.fecha : f), libres[0].fecha), -60));
  const todas = boletas.filter((b) => !b.nula && !b.enlace);
  const seguras = exactosSinDuda(todas, cargos, pagosUsados(boletas, cargos)).filter((x) => libres.some((b) => b.id === x.boletaId));
  let hechas = 0;
  const fallas: string[] = [];
  for (const { boletaId, candidato } of seguras) {
    const b = libres.find((x) => x.id === boletaId)!;
    // Si el pago ya estaba clasificado, la boleta adopta ese proyecto y tipo.
    const m = vista.movimientos.find((x) => x.id === candidato.movimientoId);
    const ya = candidato.modo === "cargo" ? m : m?.partes?.find((p) => p.idLinea === candidato.idLinea);
    const r = await guardarHonorario(ctx, b.id, {
      proyectoId: b.proyectoId ?? ya?.proyectoId ?? porDefecto.proyectoId,
      subcategoriaId: b.subcategoriaId ?? ya?.subcategoriaId ?? porDefecto.subcategoriaId,
      pago: claveEnlace(candidato.movimientoId, candidato.idLinea),
    });
    if (r.ok) hechas++;
    else fallas.push(r.error);
  }
  if (hechas === 0) return { ok: false, error: fallas[0] ?? "Ninguna tiene un pago exacto y único." };
  return { ok: true, mensaje: `${hechas} boleta(s) ligada(s) a su pago.${fallas.length ? ` ${fallas.length} no: ${fallas[0]}` : ""}` };
}
