import "server-only";
import { listarEmpresas } from "../empresas";
import { EMPRESAS_CON_FINANZAS_SLUGS, RUTA_VENTAS, cargarVistaDe, type HitoVista } from "../fin/datos";
import { asignacionesDeEmpresa } from "../fin/flujos";
import type { UsuarioConAcceso } from "../tipos";
import { correoAvisoHtml, escapar, fechaCorreo, montoCorreo } from "./correo";
import { correosDeAdmins, correosDeUsuarios, type AvisoCorreo } from "./datos";
import { cuandoVence, diasEntre, hitoDeHoy, type ConfigAvisoCorreo } from "./modelo";

// Avisos de cobranza: uno por factura de venta con saldo (no cedida), según los días a su vencimiento, y uno el día
// después de la fecha de pago que prometió el cliente si la factura sigue sin pagarse. El saldo y el vencimiento son
// los mismos que muestra Ventas: salen de cargarVistaDe (lib/fin/datos.ts).

/** Quien «lee» la vista en el proceso diario: no hay sesión. cargarVistaDe solo mira la empresa y el día. */
const SISTEMA = { id: "sistema", correo: "notificaciones@pertec.cl", rol: "admin", activo: true, aplicacionIds: [], rolesExtra: {} } as unknown as UsuarioConAcceso;

interface Factura {
  documentoId: string;
  folio: string;
  cliente: string;
  hitos: HitoVista[];
  saldo: number;
  vence: string;
  promesa: string | null;
}

export async function avisosCobranza(empresaId: string, c: ConfigAvisoCorreo, hoy: string): Promise<AvisoCorreo[]> {
  const empresa = (await listarEmpresas()).find((e) => e.id === empresaId);
  if (!empresa || !EMPRESAS_CON_FINANZAS_SLUGS.includes(empresa.slug)) return [];
  const v = await cargarVistaDe({ usuario: SISTEMA, empresa, hoy });

  // Una factura puede cubrir varios hitos: un solo aviso por factura, con el saldo de todos.
  const facturas = new Map<string, Factura>();
  for (const h of v.hitos) {
    if (h.anulado || !h.factura || h.factura.cedida || !h.vence || !(h.saldo && h.saldo > 0)) continue;
    const f = facturas.get(h.factura.documentoId) ?? {
      documentoId: h.factura.documentoId, folio: h.factura.folio, cliente: h.clienteNombre ?? "el cliente", hitos: [], saldo: 0, vence: h.vence, promesa: null,
    };
    f.hitos.push(h);
    f.saldo += h.saldo;
    if (h.vence < f.vence) f.vence = h.vence;
    if (h.fechaEstimadaPago && (!f.promesa || h.fechaEstimadaPago > f.promesa)) f.promesa = h.fechaEstimadaPago;
    facturas.set(f.documentoId, f);
  }
  if (!facturas.size) return [];

  const destinatarios = await destinatariosCobranza(empresaId, c);
  const avisos: AvisoCorreo[] = [];
  for (const f of facturas.values()) {
    const dias = diasEntre(hoy, f.vence);
    const hito = hitoDeHoy(dias, c);
    if (hito) avisos.push(armar(empresaId, f, hito, f.vence, dias, false, destinatarios));
    // La fecha prometida pasó ayer y la factura sigue con saldo.
    if (f.promesa && diasEntre(f.promesa, hoy) === 1) avisos.push(armar(empresaId, f, "promesa", f.promesa, dias, true, destinatarios));
  }
  return avisos.sort((a, b) => a.clave.localeCompare(b.clave));
}

async function destinatariosCobranza(empresaId: string, c: ConfigAvisoCorreo): Promise<string[]> {
  if (c.destinatarios.length) return correosDeUsuarios(c.destinatarios);
  const cobradores = (await asignacionesDeEmpresa(empresaId)).get("ventas_cobrador") ?? [];
  const correos = await correosDeUsuarios(cobradores);
  return correos.length ? correos : correosDeAdmins();
}

function armar(empresaId: string, f: Factura, hito: string, clave: string, dias: number, promesa: boolean, destinatarios: string[]): AvisoCorreo {
  const cuando = cuandoVence(dias);
  const codigos = f.hitos.map((h) => h.codigo).join(", ");
  const ruta = f.hitos.length === 1 ? `${RUTA_VENTAS}/hito/${f.hitos[0].id}` : `${RUTA_VENTAS}?etapa=${encodeURIComponent(dias < 0 ? "Vencida" : "Por cobrar")}`;
  const asunto = promesa
    ? `Cobranza: ${f.cliente} no pagó la factura ${f.folio} en la fecha prometida`
    : dias < 0
      ? `Cobranza: factura ${f.folio} de ${f.cliente} vencida hace ${-dias} ${dias === -1 ? "día" : "días"}`
      : `Cobranza: factura ${f.folio} de ${f.cliente} ${cuando}`;
  const intro = promesa
    ? `<b>${escapar(f.cliente)}</b> prometió pagar la factura <b>${escapar(f.folio)}</b> el ${fechaCorreo(f.promesa!)} y todavía tiene saldo.`
    : `La factura <b>${escapar(f.folio)}</b> de <b>${escapar(f.cliente)}</b> ${cuando}.`;
  return {
    tipo: "cobranza",
    empresaId,
    entidad: f.documentoId,
    hito,
    clave,
    titulo: `Factura ${f.folio} · ${f.cliente}`,
    detalle: promesa ? "Pago prometido no llegó" : `${cuando[0].toUpperCase()}${cuando.slice(1)} · saldo ${montoCorreo(f.saldo)}`,
    ruta,
    asunto,
    html: correoAvisoHtml({
      intro,
      datos: [
        ["Saldo por cobrar", montoCorreo(f.saldo)],
        ["Vence", fechaCorreo(f.vence)],
        ["Pago prometido", f.promesa ? fechaCorreo(f.promesa) : null],
        [f.hitos.length === 1 ? "Hito" : "Hitos", codigos],
      ],
      boton: { texto: "Ver la cobranza en el Core", ruta },
      pedido: promesa || dias < 0
        ? "Favor contactar al cliente y registrar en el Core la nueva fecha de pago prometida."
        : "Favor confirmar con el cliente la fecha de pago y registrarla en el Core.",
    }),
    destinatarios,
  };
}
