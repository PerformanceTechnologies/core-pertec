import "server-only";
import { supabaseAdmin } from "../supabase-admin";
import { ETIQUETA_TIPO_CONTRATO, ETIQUETA_TIPO_SERVICIO, type TipoContrato, type TipoServicio } from "../flota-modelo";
import { correoAvisoHtml, escapar, fechaCorreo } from "./correo";
import { correosDeUsuarios, enTrozos, sinRepetir, type AvisoCorreo } from "./datos";
import { cuandoVence, diasEntre, hitoDeHoy, sumarDiasIso, type ConfigAvisoCorreo } from "./modelo";

// Avisos de flota: uno por documento de un vehículo (permiso de circulación, SOAP, revisión técnica…) o contrato
// abierto (leasing, seguro…) según los días a su vencimiento, y uno el día antes de cada servicio programado. Igual que
// alertasDeFlota (lib/flota-modelo.ts): sin vehículos de baja ni documentos «no aplica». Se lee por empresa
// directamente: las funciones de lib/flota.ts filtran por la empresa de la sesión, y el proceso diario no tiene.

type Fila = Record<string, unknown>;

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- el filtro encadena métodos del constructor de consultas */
async function leer(tabla: string, columnas: string, vehiculos: string[], filtrar: (q: any) => any): Promise<Fila[]> {
  const salida: Fila[] = [];
  for (const trozo of enTrozos(vehiculos)) {
    const { data, error } = await filtrar(supabaseAdmin.from(tabla).select(columnas).in("vehiculo_id", trozo));
    if (error) throw new Error(`No se pudo leer ${tabla}: ${error.message}`);
    salida.push(...((data ?? []) as unknown as Fila[]));
  }
  return salida;
}

export async function avisosFlota(empresaId: string, c: ConfigAvisoCorreo, hoy: string): Promise<AvisoCorreo[]> {
  const { data: vs, error } = await supabaseAdmin.from("flo_vehiculos").select("id, patente, conductor").eq("empresa_id", empresaId).eq("activo", true).neq("estado", "baja");
  if (error) throw new Error(`No se pudieron leer los vehículos: ${error.message}`);
  if (!vs?.length) return [];
  const patente = new Map(vs.map((v) => [v.id as string, v.patente as string]));
  const ids = [...patente.keys()];
  const manana = sumarDiasIso(hoy, 1);

  const [documentos, contratos, servicios] = await Promise.all([
    leer("flo_documentos", "id, vehiculo_id, nombre, vence", ids, (q) => q.eq("no_aplica", false).not("vence", "is", null)),
    leer("flo_contratos", "id, vehiculo_id, tipo, proveedor, fin", ids, (q) => q.eq("cerrado", false).not("fin", "is", null)),
    leer("flo_servicios", "id, vehiculo_id, tipo, fecha, descripcion, proveedor", ids, (q) => q.eq("estado", "programado").eq("fecha", manana)),
  ]);

  const base = await correosDeUsuarios(c.destinatarios);
  // El conductor asignado también recibe los avisos de SU vehículo. En flota el conductor es un nombre escrito a mano,
  // no un usuario: se busca un usuario activo con ese mismo nombre (sin tildes ni mayúsculas) y solo si hay UNO. Si no
  // calza o hay dos con el mismo nombre, el aviso va igual a los destinatarios de siempre.
  const correoDeConductor = await correosPorNombre(vs.map((v) => (v.conductor as string | null) ?? ""));
  const destinatariosDe = (vehiculoId: string) => {
    const conductor = normalizar(String(vs.find((v) => v.id === vehiculoId)?.conductor ?? ""));
    return sinRepetir([...base, conductor ? correoDeConductor.get(conductor) : null]);
  };
  const avisos: AvisoCorreo[] = [];
  const vencimiento = (entidad: string, vehiculoId: string, que: string, fecha: string) => {
    const dias = diasEntre(hoy, fecha);
    const hito = hitoDeHoy(dias, c);
    if (!hito) return;
    const pat = patente.get(vehiculoId) ?? "";
    const cuando = cuandoVence(dias);
    const ruta = `/flota/vehiculos/${vehiculoId}`;
    avisos.push({
      tipo: "flota", empresaId, entidad, hito, clave: fecha.slice(0, 10),
      titulo: `${pat} · ${que}`, detalle: cuando[0].toUpperCase() + cuando.slice(1), ruta,
      asunto: `Flota: ${que} del vehículo ${pat} ${cuando}`,
      html: correoAvisoHtml({
        intro: `<b>${escapar(que)}</b> del vehículo <b>${escapar(pat)}</b> ${cuando}.`,
        datos: [["Vehículo", pat], ["Vence", fechaCorreo(fecha)]],
        boton: { texto: "Ver el vehículo en el Core", ruta },
        pedido: "Favor gestionar la renovación y actualizar la fecha y el documento en el Core.",
      }),
      destinatarios: destinatariosDe(vehiculoId),
    });
  };
  for (const d of documentos) vencimiento(`doc:${d.id}`, String(d.vehiculo_id), String(d.nombre), String(d.vence));
  for (const k of contratos) {
    const tipo = ETIQUETA_TIPO_CONTRATO[k.tipo as TipoContrato] ?? "Contrato";
    vencimiento(`contrato:${k.id}`, String(k.vehiculo_id), `Contrato de ${tipo.toLowerCase()}${k.proveedor ? ` (${k.proveedor})` : ""}`, String(k.fin));
  }
  for (const s of servicios) {
    const pat = patente.get(String(s.vehiculo_id)) ?? "";
    const que = ETIQUETA_TIPO_SERVICIO[s.tipo as TipoServicio] ?? "Servicio";
    const ruta = `/flota/vehiculos/${s.vehiculo_id}`;
    avisos.push({
      tipo: "flota", empresaId, entidad: `servicio:${s.id}`, hito: "manana", clave: String(s.fecha),
      titulo: `${pat} · ${que}`, detalle: "Servicio programado para mañana", ruta,
      asunto: `Flota: ${que} del vehículo ${pat} programado para mañana`,
      html: correoAvisoHtml({
        intro: `Mañana está programado el servicio <b>${escapar(que)}</b> del vehículo <b>${escapar(pat)}</b>.`,
        datos: [["Vehículo", pat], ["Fecha", fechaCorreo(String(s.fecha))], ["Proveedor", (s.proveedor as string | null) ?? null], ["Detalle", (s.descripcion as string | null) ?? null]],
        boton: { texto: "Ver el vehículo en el Core", ruta },
        pedido: "Favor coordinar la entrega del vehículo y marcar el servicio como hecho en el Core cuando termine.",
      }),
      destinatarios: destinatariosDe(String(s.vehiculo_id)),
    });
  }
  return avisos.sort((a, b) => a.clave.localeCompare(b.clave));
}

const normalizar = (texto: string) =>
  texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** De estos nombres, el correo del usuario activo que se llama igual (solo si hay uno con ese nombre). */
async function correosPorNombre(nombres: string[]): Promise<Map<string, string>> {
  const buscados = new Set(nombres.map(normalizar).filter(Boolean));
  if (!buscados.size) return new Map();
  const { data, error } = await supabaseAdmin.from("usuarios").select("nombre, correo").eq("activo", true);
  if (error) throw new Error(`No se pudieron leer los usuarios: ${error.message}`);
  const porNombre = new Map<string, string[]>();
  for (const u of data ?? []) {
    const n = normalizar(String(u.nombre ?? ""));
    if (n && buscados.has(n) && u.correo) porNombre.set(n, [...(porNombre.get(n) ?? []), String(u.correo).toLowerCase()]);
  }
  return new Map([...porNombre].filter(([, correos]) => correos.length === 1).map(([n, correos]) => [n, correos[0]]));
}
