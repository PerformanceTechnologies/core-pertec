import "server-only";
import { supabaseAdmin } from "../supabase-admin";
import { correosConRol } from "../rendidor/fondos";
import { correoAvisoHtml, escapar, fechaCorreo, montoCorreo } from "./correo";
import { correosDeUsuarios, sinRepetir, type AvisoCorreo } from "./datos";
import { cuandoVence, diasEntre, hitoDeHoy, type ConfigAvisoCorreo } from "./modelo";

// Avisos de fondos por rendir: uno a quien tiene un fondo activo (sin archivar) según los días a su plazo de rendición
// (rg_fondos.vence_en, que fija Rendir gastos con el plazo de la empresa). Ya vencido, también a los revisores y a las
// personas elegidas. enviarCorreoAUsuario solo manda a usuarios del Core: a quien no lo sea no le llega (queda en errores).

export async function avisosFondos(empresaId: string, c: ConfigAvisoCorreo, hoy: string): Promise<AvisoCorreo[]> {
  const { data: fondos, error } = await supabaseAdmin
    .from("rg_fondos")
    .select("id, codigo, rendidor_correo, rendidor_nombre, monto_autorizado, motivo, vence_en")
    .eq("empresa_id", empresaId)
    .eq("estado", "activo")
    .is("archivado_en", null)
    .not("vence_en", "is", null)
    .limit(5000);
  if (error) throw new Error(`No se pudieron leer los fondos: ${error.message}`);

  const tocan = (fondos ?? []).flatMap((f) => {
    const dias = diasEntre(hoy, String(f.vence_en));
    const hito = hitoDeHoy(dias, c);
    return hito ? [{ f, dias, hito }] : [];
  });
  if (!tocan.length) return [];

  // Solo si hay alguno vencido se buscan los que se suman.
  const conVencidos = tocan.some((x) => x.dias < 0);
  const extra = conVencidos ? sinRepetir([...(await correosConRol(empresaId, "revisor")), ...(await correosDeUsuarios(c.destinatarios))]) : [];

  return tocan.map(({ f, dias, hito }) => {
    const nombre = (f.rendidor_nombre as string | null)?.trim() || String(f.rendidor_correo);
    const cuando = cuandoVence(dias, { futuro: "vence", hoy: "vence hoy", pasado: "venció" });
    const ruta = `/rendir-gastos/fondos/${f.id}`;
    const vencido = dias < 0;
    return {
      tipo: "fondos" as const,
      empresaId,
      entidad: String(f.id),
      hito,
      clave: String(f.vence_en),
      titulo: `Fondo ${f.codigo} · ${nombre}`,
      detalle: `Plazo de rendición ${cuando}`,
      ruta,
      asunto: vencido ? `Fondo por rendir ${f.codigo}: el plazo de rendición ${cuando}` : `Recordatorio: el plazo para rendir el fondo ${f.codigo} ${cuando}`,
      html: correoAvisoHtml({
        intro: `El plazo para rendir el fondo <b>${escapar(String(f.codigo))}</b> de <b>${escapar(nombre)}</b> ${cuando}.`,
        datos: [
          ["Fondo", String(f.codigo)],
          ["Monto autorizado", f.monto_autorizado ? montoCorreo(Number(f.monto_autorizado)) : null],
          ["Motivo", (f.motivo as string | null) ?? null],
          ["Plazo de rendición", fechaCorreo(String(f.vence_en))],
        ],
        boton: { texto: "Rendir el fondo en el Core", ruta },
        pedido: vencido
          ? "Favor subir las boletas y facturas pendientes y cerrar la rendición, o devolver el saldo que no se usó."
          : "Favor subir las boletas y facturas del fondo antes del plazo.",
      }),
      destinatarios: sinRepetir([String(f.rendidor_correo), ...(vencido ? extra : [])]),
    };
  });
}
