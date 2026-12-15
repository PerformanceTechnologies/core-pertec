import "server-only";
// El cliente SIN la capa por contrato (lib/contratos/supabase-admin exige estar dentro de un contrato): el proceso
// diario recorre todos los contratos activos de la empresa, filtrando por contrato_id a mano.
import { supabaseAdmin } from "../supabase-admin";
import { correoAvisoHtml, escapar, fechaCorreo } from "./correo";
import { correosDeUsuarios, enTrozos, sinRepetir, type AvisoCorreo } from "./datos";
import { cuandoVence, diasEntre, hitoDeHoy, type ConfigAvisoCorreo } from "./modelo";

// Avisos de acreditación: uno por documento de una persona o un vehículo de un contrato activo, según los días a su
// vencimiento, y uno por contrato de trabajo que termina. Lo que vence sale de las vistas ct_acreditacion_alertas_v y
// ct_vehiculos_alertas_v (supabase/contratos/0001_contratos.sql): solo personas, vehículos y tipos activos, y solo
// documentos exigidos al cargo o la categoría. Las vistas miran hasta 30 días hacia adelante.
// Reciben los responsables del módulo en el contrato (ct_modulos_responsables); sin responsable, los elegidos.

type Fila = Record<string, unknown>;

async function leer(tabla: string, columnas: string, campo: string, ids: string[]): Promise<Fila[]> {
  const salida: Fila[] = [];
  for (const trozo of enTrozos([...new Set(ids)])) {
    if (!trozo.length) continue;
    const { data, error } = await supabaseAdmin.from(tabla).select(columnas).in(campo, trozo);
    if (error) throw new Error(`No se pudo leer ${tabla}: ${error.message}`);
    salida.push(...((data ?? []) as unknown as Fila[]));
  }
  return salida;
}

export async function avisosAcreditacion(empresaId: string, c: ConfigAvisoCorreo, hoy: string): Promise<AvisoCorreo[]> {
  const { data: contratos, error } = await supabaseAdmin.from("ct_contratos").select("id, slug, nombre").eq("empresa_id", empresaId).eq("activo", true);
  if (error) throw new Error(`No se pudieron leer los contratos: ${error.message}`);
  if (!contratos?.length) return [];
  const ids = contratos.map((x) => x.id as string);
  const contrato = new Map(contratos.map((x) => [x.id as string, { slug: x.slug as string, nombre: x.nombre as string }]));

  const [alertasP, alertasV, responsables] = await Promise.all([
    leer("ct_acreditacion_alertas_v", "contrato_id, persona_id, tipo, referencia, fecha", "contrato_id", ids),
    leer("ct_vehiculos_alertas_v", "contrato_id, vehiculo_id, referencia, fecha", "contrato_id", ids),
    leer("ct_modulos_responsables", "contrato_id, modulo, usuario_id", "contrato_id", ids),
  ]);

  // Solo las que tocan hoy: así los nombres se buscan para pocas filas.
  const tocan = <T extends Fila>(filas: T[]) =>
    filas.flatMap((f) => {
      if (!f.fecha) return [];
      const dias = diasEntre(hoy, String(f.fecha));
      const hito = hitoDeHoy(dias, c);
      return hito ? [{ f, dias, hito }] : [];
    });
  const hoyP = tocan(alertasP);
  const hoyV = tocan(alertasV);
  if (!hoyP.length && !hoyV.length) return [];

  const [personas, tiposP, vehiculos, tiposV] = await Promise.all([
    leer("ct_acreditacion_personas", "id, nombre, rut", "id", hoyP.map((x) => String(x.f.persona_id))),
    leer("ct_acreditacion_tipos", "id, nombre", "id", hoyP.map((x) => x.f.referencia).filter(Boolean).map(String)),
    leer("ct_vehiculos", "id, patente", "id", hoyV.map((x) => String(x.f.vehiculo_id))),
    leer("ct_vehiculos_tipos", "id, nombre", "id", hoyV.map((x) => x.f.referencia).filter(Boolean).map(String)),
  ]);
  const nombre = (filas: Fila[], campo: string) => new Map(filas.map((f) => [String(f.id), String(f[campo] ?? "")]));
  const persona = nombre(personas, "nombre");
  const tipoP = nombre(tiposP, "nombre");
  const patente = nombre(vehiculos, "patente");
  const tipoV = nombre(tiposV, "nombre");

  // Los correos de los responsables, por contrato y módulo.
  const usuarios = await correosPorId(responsables.map((r) => String(r.usuario_id)));
  const porModulo = new Map<string, string[]>();
  for (const r of responsables) {
    const correo = usuarios.get(String(r.usuario_id));
    if (!correo) continue;
    const k = `${r.contrato_id}|${r.modulo}`;
    porModulo.set(k, [...(porModulo.get(k) ?? []), correo]);
  }
  const elegidos = await correosDeUsuarios(c.destinatarios);
  const destinatarios = (contratoId: string, modulo: string) => {
    const resp = sinRepetir(porModulo.get(`${contratoId}|${modulo}`) ?? []);
    return resp.length ? resp : elegidos;
  };

  const avisos: AvisoCorreo[] = [];
  for (const { f, dias, hito } of hoyP) {
    const ct = contrato.get(String(f.contrato_id));
    if (!ct) continue;
    const quien = persona.get(String(f.persona_id)) || "Una persona";
    const esContrato = f.tipo === "contrato";
    const que = esContrato ? "Contrato de trabajo" : tipoP.get(String(f.referencia)) || "Documento";
    avisos.push(armar({
      empresaId, hito, dias, fecha: String(f.fecha), ct,
      entidad: `p:${f.persona_id}:${esContrato ? "contrato" : f.referencia}`,
      sujeto: quien, que, ruta: `/contratos/${ct.slug}/acreditacion`, contratoTrabajo: esContrato,
      destinatarios: destinatarios(String(f.contrato_id), "acreditacion"),
    }));
  }
  for (const { f, dias, hito } of hoyV) {
    const ct = contrato.get(String(f.contrato_id));
    if (!ct) continue;
    avisos.push(armar({
      empresaId, hito, dias, fecha: String(f.fecha), ct,
      entidad: `v:${f.vehiculo_id}:${f.referencia}`,
      sujeto: `Vehículo ${patente.get(String(f.vehiculo_id)) || ""}`.trim(), que: tipoV.get(String(f.referencia)) || "Documento",
      ruta: `/contratos/${ct.slug}/acreditacion-vehiculos`, contratoTrabajo: false,
      destinatarios: destinatarios(String(f.contrato_id), "acreditacion-vehiculos"),
    }));
  }
  return avisos.sort((a, b) => a.clave.localeCompare(b.clave));
}

async function correosPorId(ids: string[]): Promise<Map<string, string>> {
  const salida = new Map<string, string>();
  for (const trozo of enTrozos([...new Set(ids)])) {
    if (!trozo.length) continue;
    const { data } = await supabaseAdmin.from("usuarios").select("id, correo").in("id", trozo).eq("activo", true);
    for (const u of data ?? []) salida.set(String(u.id), String(u.correo).toLowerCase());
  }
  return salida;
}

function armar(d: {
  empresaId: string; hito: string; dias: number; fecha: string; ct: { slug: string; nombre: string };
  entidad: string; sujeto: string; que: string; ruta: string; contratoTrabajo: boolean; destinatarios: string[];
}): AvisoCorreo {
  const cuando = d.contratoTrabajo ? cuandoVence(d.dias, { futuro: "termina", hoy: "termina hoy", pasado: "terminó" }) : cuandoVence(d.dias);
  const asunto = `Acreditación ${d.ct.nombre}: ${d.que} de ${d.sujeto} ${cuando}`;
  return {
    tipo: "acreditacion",
    empresaId: d.empresaId,
    entidad: d.entidad,
    hito: d.hito,
    clave: d.fecha.slice(0, 10),
    titulo: `${d.sujeto} · ${d.que}`,
    detalle: `${d.ct.nombre} · ${cuando}`,
    ruta: d.ruta,
    asunto,
    html: correoAvisoHtml({
      intro: `En el contrato <b>${escapar(d.ct.nombre)}</b>, ${d.contratoTrabajo ? "el contrato de trabajo" : `el documento <b>${escapar(d.que)}</b>`} de <b>${escapar(d.sujeto)}</b> ${cuando}.`,
      datos: [["Contrato", d.ct.nombre], [d.contratoTrabajo ? "Persona" : "De", d.sujeto], [d.contratoTrabajo ? "Termina" : "Vence", fechaCorreo(d.fecha)]],
      boton: { texto: "Ver la acreditación en el Core", ruta: d.ruta },
      pedido: d.contratoTrabajo
        ? "Favor revisar si corresponde renovar el contrato de trabajo o dar de baja a la persona en el contrato."
        : "Favor gestionar la renovación y cargar el documento vigente en el Core antes de que venza.",
    }),
    destinatarios: d.destinatarios,
  };
}
