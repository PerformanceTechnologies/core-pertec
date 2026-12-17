import "server-only";
import { supabaseAdmin } from "../supabase-admin";
import { diasEntre } from "../avisos/modelo";
import { RUTA_LEADS } from "./datos";

// Seguimiento de cotizaciones sin respuesta: a los 5 y a los 12 días de enviada, si el cliente no ha respondido
// (ni aceptó, ni pidió cambios, ni se marcó rechazada), se crea una TAREA para el responsable del lead con un texto
// de recordatorio listo para copiar. No se le escribe al cliente: eso lo decide la persona.
//
// Corre con los avisos por correo (app/api/cron/avisos-correo), una vez al día. No repite: cada seguimiento se anota en
// avisos_correo_enviados (tipo «seguimiento_cotizacion», entidad = la cotización, hito = d5/d12, clave = fecha de envío;
// si se reenvía, la fecha cambia y vuelve a contar). Una cotización de más de 30 días sin respuesta ya no genera tareas.

const HITOS = [12, 5];
const MAX_DIAS = 30;
const TIPO = "seguimiento_cotizacion";

type Fila = Record<string, unknown>;

export interface SeguimientoPendiente {
  empresaId: string;
  cotizacionId: string;
  numero: string;
  hito: string;
  clave: string;
  responsable: string;
  titulo: string;
  descripcion: string;
}

const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const fechaCl = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;

/** Lo que toca hoy (sin mirar si ya se creó). */
export async function seguimientosDeHoy(hoy: string): Promise<SeguimientoPendiente[]> {
  const desde = new Date(Date.parse(`${hoy}T00:00:00Z`) - MAX_DIAS * 86_400_000).toISOString().slice(0, 10);
  const { data: cots, error } = await supabaseAdmin
    .from("fin_cotizaciones")
    .select("id, empresa_id, numero, version, titulo, total, oportunidad_id, cliente_id, fecha_envio, enviada_en, enviada_a, creado_por")
    .eq("estado", "enviada")
    .or(`fecha_envio.gte.${desde},enviada_en.gte.${desde}`);
  if (error) throw new Error(`No se pudieron leer las cotizaciones: ${error.message}`);
  const lista = ((cots ?? []) as Fila[]).filter((c) => c.fecha_envio || c.enviada_en);
  if (!lista.length) return [];

  const ids = lista.map((c) => String(c.id));
  const [{ data: enlaces }, { data: ops }, { data: clientes }, { data: usuarios }] = await Promise.all([
    supabaseAdmin.from("fin_cotizacion_enlaces").select("cotizacion_id, creado_por, respondido_en, creado_en").in("cotizacion_id", ids),
    supabaseAdmin.from("fin_oportunidades").select("id, responsable, nombre").in("id", lista.map((c) => c.oportunidad_id).filter(Boolean) as string[]),
    supabaseAdmin.from("finanzas_contactos").select("id, razon_social").in("id", lista.map((c) => c.cliente_id).filter(Boolean) as string[]),
    supabaseAdmin.from("usuarios").select("nombre, correo").eq("activo", true),
  ]);

  const respondida = new Set(((enlaces ?? []) as Fila[]).filter((e) => e.respondido_en).map((e) => String(e.cotizacion_id)));
  const quienEnvio = new Map<string, string>();
  for (const e of ((enlaces ?? []) as Fila[]).sort((a, b) => String(a.creado_en).localeCompare(String(b.creado_en)))) quienEnvio.set(String(e.cotizacion_id), String(e.creado_por));
  const op = new Map(((ops ?? []) as Fila[]).map((o) => [String(o.id), o]));
  const cliente = new Map(((clientes ?? []) as Fila[]).map((c) => [String(c.id), String(c.razon_social ?? "")]));

  // Correos de usuarios activos, y por nombre solo si el nombre es único.
  const correos = new Set<string>();
  const porNombre = new Map<string, string[]>();
  for (const u of (usuarios ?? []) as Fila[]) {
    const correo = String(u.correo ?? "").toLowerCase();
    if (!correo) continue;
    correos.add(correo);
    const n = normalizar(String(u.nombre ?? ""));
    if (n) porNombre.set(n, [...(porNombre.get(n) ?? []), correo]);
  }
  // El responsable del lead (un correo o un nombre escrito a mano); si no calza con un usuario, quien envió la cotización.
  const resolver = (...candidatos: unknown[]): string | null => {
    for (const c of candidatos) {
      const t = String(c ?? "").trim();
      if (!t) continue;
      if (t.includes("@")) {
        if (correos.has(t.toLowerCase())) return t.toLowerCase();
        continue;
      }
      const m = porNombre.get(normalizar(t));
      if (m?.length === 1) return m[0];
    }
    return null;
  };

  const salida: SeguimientoPendiente[] = [];
  for (const c of lista) {
    const id = String(c.id);
    if (respondida.has(id)) continue;
    const enviada = String(c.fecha_envio ?? c.enviada_en).slice(0, 10);
    const dias = diasEntre(enviada, hoy);
    const umbral = HITOS.find((h) => dias >= h);
    if (umbral === undefined || dias > MAX_DIAS) continue;
    const lead = c.oportunidad_id ? op.get(String(c.oportunidad_id)) : undefined;
    const responsable = resolver(lead?.responsable, quienEnvio.get(id), c.creado_por);
    if (!responsable) continue;

    const numero = `${c.numero}${Number(c.version) > 1 ? ` V${c.version}` : ""}`;
    const nombreCliente = (c.cliente_id && cliente.get(String(c.cliente_id))) || "el cliente";
    const total = Number(c.total ?? 0).toLocaleString("es-CL");
    const ruta = `${RUTA_LEADS}/cotizaciones/${id}`;
    salida.push({
      empresaId: String(c.empresa_id),
      cotizacionId: id,
      numero,
      hito: `d${umbral}`,
      clave: enviada,
      responsable,
      titulo: `Seguimiento a la cotización ${numero} · ${nombreCliente}`,
      descripcion: [
        `La cotización ${numero} («${c.titulo ?? ""}», $${total}) se envió el ${fechaCl(enviada)}${c.enviada_a ? ` a ${c.enviada_a}` : ""} y lleva ${dias} días sin respuesta.`,
        `Ver la cotización: https://core.pertec.cl${ruta}`,
        "",
        "Texto sugerido para el recordatorio (revísalo antes de enviarlo):",
        `Hola, ¿cómo estás? Te escribo para saber si pudiste revisar la cotización ${numero} que te enviamos el ${fechaCl(enviada)}. Quedo atento a tus comentarios o a cualquier ajuste que necesiten. Saludos.`,
      ].join("\n"),
    });
  }
  return salida;
}

/**
 * Crea las tareas de seguimiento de hoy. Anota cada una ANTES de crear la tarea (si otra corrida ya la anotó, el
 * índice único lo impide y no se duplica); si crear la tarea falla, se borra la anotación para reintentar mañana.
 */
export async function correrSeguimientoCotizaciones(hoy: string, { simular = false }: { simular?: boolean } = {}) {
  const pendientes = await seguimientosDeHoy(hoy);
  if (simular) return { creadas: 0, pendientes: pendientes.map((p) => ({ titulo: p.titulo, responsable: p.responsable, hito: p.hito })), errores: [] as string[] };

  let creadas = 0;
  const errores: string[] = [];
  for (const p of pendientes) {
    const { data: anotado, error: e1 } = await supabaseAdmin
      .from("avisos_correo_enviados")
      .insert({ tipo: TIPO, empresa_id: p.empresaId, entidad: `cot:${p.cotizacionId}`, hito: p.hito, clave: p.clave, destinatarios: [p.responsable] })
      .select("id")
      .single();
    if (e1) {
      if (e1.code !== "23505") errores.push(`${p.numero}: ${e1.message}`);
      continue;
    }
    // Un seguimiento de 12 días cubre al de 5: si este se creó, el de 5 ya no hace falta (se anota para no crearlo después).
    if (p.hito === "d12") {
      await supabaseAdmin.from("avisos_correo_enviados").insert({ tipo: TIPO, empresa_id: p.empresaId, entidad: `cot:${p.cotizacionId}`, hito: "d5", clave: p.clave, destinatarios: [p.responsable] });
    }
    const { data: ultima } = await supabaseAdmin.from("crm_tareas").select("orden").eq("estado", "por_hacer").order("orden", { ascending: false }).limit(1).maybeSingle();
    const { error: e2 } = await supabaseAdmin.from("crm_tareas").insert({
      empresa_id: p.empresaId,
      titulo: p.titulo,
      descripcion: p.descripcion,
      prioridad: "media",
      responsables: [p.responsable],
      asignado_por: null,
      visible_general: false,
      fecha_inicio: null,
      fecha_limite: hoy,
      estado: "por_hacer",
      orden: Number(ultima?.orden ?? 0) + 1000,
      creado_por: "Core (seguimiento automático)",
    });
    if (e2) {
      errores.push(`${p.numero}: ${e2.message}`);
      if (anotado?.id) await supabaseAdmin.from("avisos_correo_enviados").delete().eq("id", anotado.id);
      continue;
    }
    creadas++;
  }
  return { creadas, pendientes: [], errores };
}
