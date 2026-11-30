import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { puedeGestionarContactos } from "@/lib/contactos";
import { SLUG_APP_FLOTA } from "@/lib/flota-modelo";
import { calza, fecha, limpiarTexto, listar, type Herramienta } from "./comun";

// Contactos (clientes y proveedores) y Flota (vehículos).

const buscarContactos: Herramienta = {
  app: "finanzas",
  definicion: {
    name: "buscar_contactos",
    description:
      "Busca clientes y proveedores en la libreta de contactos: RUT, razón social, giro, si es cliente o proveedor, " +
      "correo, teléfono, comuna y plazo de pago. Sirve para 'el RUT de SALFA', 'el correo de facturación de X', " +
      "'proveedores de Antofagasta'.",
    input_schema: {
      type: "object",
      properties: {
        texto: { type: "string", description: "Parte de la razón social, RUT, giro, comuna o ciudad." },
        tipo: { type: "string", enum: ["todos", "clientes", "proveedores"] },
      },
      required: ["texto", "tipo"],
      additionalProperties: false,
    },
    strict: true,
  } as Anthropic.Tool,
  async ejecutar(args, usuario) {
    // La misma regla que la pantalla de Contactos: app Finanzas y su subpanel (o administrador).
    if (!(await puedeGestionarContactos(usuario))) return { texto: "Esta persona no tiene acceso a Contactos.", filas: 0 };
    const t = typeof args.texto === "string" ? limpiarTexto(args.texto) : "";
    let q = supabaseAdmin
      .from("finanzas_contactos")
      .select("rut, razon_social, giro, comuna, ciudad, correo, correo_dte, telefono, es_cliente, es_proveedor, plazo_pago_dias")
      .eq("activo", true)
      .order("razon_social")
      .limit(200);
    if (args.tipo === "clientes") q = q.eq("es_cliente", true);
    if (args.tipo === "proveedores") q = q.eq("es_proveedor", true);
    // Primera palabra en la base (acota) y el resto en memoria, sin tildes.
    const primera = t.split(" ")[0];
    if (primera) q = q.or(`razon_social.ilike.%${primera}%,rut.ilike.%${primera}%,giro.ilike.%${primera}%,comuna.ilike.%${primera}%,ciudad.ilike.%${primera}%`);
    const { data, error } = await q;
    if (error) return { texto: `No se pudo consultar: ${error.message}`, filas: 0 };
    const filas = (data ?? []).filter((c) => calza(t, c.razon_social, c.rut, c.giro, c.comuna, c.ciudad));
    return listar(
      filas,
      (c) =>
        [
          c.razon_social,
          c.rut ?? "sin RUT",
          [c.es_cliente && "cliente", c.es_proveedor && "proveedor"].filter(Boolean).join(" y ") || null,
          c.giro,
          [c.comuna, c.ciudad].filter(Boolean).join(", ") || null,
          c.correo,
          c.correo_dte ? `correo DTE ${c.correo_dte}` : null,
          c.telefono,
          c.plazo_pago_dias !== null ? `plazo ${c.plazo_pago_dias} días` : null,
        ]
          .filter(Boolean)
          .join(" · "),
      { vacio: "Ningún contacto calza con eso.", nombre: "contacto(s)" },
    );
  },
};

const buscarVehiculos: Herramienta = {
  app: SLUG_APP_FLOTA,
  definicion: {
    name: "buscar_vehiculos",
    description:
      "Busca vehículos de la flota: patente, marca y modelo, año, estado (disponible, asignado, en taller, fuera de " +
      "servicio), conductor, faena, propiedad y vencimientos de revisión técnica, permiso de circulación y SOAP. " +
      "Sirve para 'quién maneja la BBCL-23', 'camionetas en taller', 'revisiones técnicas por vencer'.",
    input_schema: {
      type: "object",
      properties: {
        texto: { type: "string", description: "Parte de la patente, marca, modelo, conductor o faena. Opcional." },
        estado: { type: "string", enum: ["todos", "disponible", "asignado", "en_taller", "fuera_servicio"] },
        documentos_por_vencer_dias: {
          type: "integer",
          description: "Si viene, solo los que tienen revisión técnica, permiso o SOAP vencido o por vencer en esos días. 0 = sin filtro.",
        },
      },
      required: ["estado", "documentos_por_vencer_dias"],
      additionalProperties: false,
    },
    strict: true,
  } as Anthropic.Tool,
  async ejecutar(args) {
    let q = supabaseAdmin
      .from("flo_vehiculos")
      .select("patente, anio, estado, conductor, faena, propiedad, revision_tecnica_vence, permiso_circulacion_vence, soap_vence, flo_modelos(nombre, categoria, flo_marcas(nombre))")
      .eq("activo", true)
      .order("patente")
      .limit(1000);
    if (args.estado !== "todos") q = q.eq("estado", String(args.estado));
    const { data, error } = await q;
    if (error) return { texto: `No se pudo consultar: ${error.message}`, filas: 0 };

    const dias = Math.max(0, Math.min(365, Number(args.documentos_por_vencer_dias) || 0));
    const limite = new Date(Date.now() + dias * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Santiago" });
    /* eslint-disable @typescript-eslint/no-explicit-any */
    const modeloDe = (v: any) => {
      const m = Array.isArray(v.flo_modelos) ? v.flo_modelos[0] : v.flo_modelos;
      const marca = m ? (Array.isArray(m.flo_marcas) ? m.flo_marcas[0] : m.flo_marcas)?.nombre : null;
      return [marca, m?.nombre, m?.categoria ? `(${m.categoria})` : null].filter(Boolean).join(" ");
    };
    const filas = (data ?? []).filter((v: any) => {
      if (!calza(args.texto, v.patente, modeloDe(v), v.conductor, v.faena)) return false;
      if (dias === 0) return true;
      return [v.revision_tecnica_vence, v.permiso_circulacion_vence, v.soap_vence].some((f) => f && f <= limite);
    });
    return listar(
      filas,
      (v: any) =>
        [
          v.patente,
          modeloDe(v) || null,
          v.anio,
          v.estado,
          v.conductor ? `conductor ${v.conductor}` : null,
          v.faena ? `faena ${v.faena}` : null,
          v.propiedad,
          `rev. técnica ${fecha(v.revision_tecnica_vence)}, permiso ${fecha(v.permiso_circulacion_vence)}, SOAP ${fecha(v.soap_vence)}`,
        ]
          .filter(Boolean)
          .join(" · "),
      { vacio: "Ningún vehículo cumple esos criterios.", nombre: "vehículo(s)" },
    );
    /* eslint-enable @typescript-eslint/no-explicit-any */
  },
};

export const HERRAMIENTAS_OTROS = [buscarContactos, buscarVehiculos];
