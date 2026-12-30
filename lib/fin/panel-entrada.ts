// Con qué se proyecta la caja. Resumen, Gerencia y la cartilla del inicio lo arman aquí, para que digan lo mismo.
//
// Puro: sin base ni red (`npm run probar-fin`).

import type { VistaFin } from "./datos";
import { claseDeCategoria, unificarQuienes, type FacturaPanel, type MovimientoPanel } from "./panel-gerencia";
import type { OtroFlujo } from "./panel-proyeccion";
import { porPartes } from "./partes";
import { CONCEPTOS_MANUALES, finDeMes, rutComparable, sumarDias } from "./reglas";

export interface EntradaPanel {
  hoy: string;
  /** Saldo de las cuentas corrientes activas. */
  caja: number;
  facturas: FacturaPanel[];
  movimientos: MovimientoPanel[];
  /** RUT de cada cliente con contrato en el Core: activo si le queda alguno abierto. Los que no están no tienen contrato. */
  contratos: Record<string, "activo" | "terminado">;
  plazos: { cobro: number; pago: number; minimoCaja: number; deudaTarjeta: number };
  /** Excedentes de factoring y partidas escritas en el flujo de Tesorería. */
  otros: OtroFlujo[];
  /** Sueldos e impuestos escritos en el flujo de Tesorería, por mes («2027-01»). */
  fijosCargados: Record<string, number>;
}

export function entradaPanel(v: VistaFin): EntradaPanel {
  const categoria = new Map(v.categorias.map((c) => [c.id, c]));
  // El plazo que se usa en Tesorería: el del contacto o su contraparte, y si no, el general.
  const plazoDe = (id: string | null, emitida: boolean) => {
    const perfil = id ? v.perfiles.get(id) : undefined;
    const propio = (emitida ? perfil?.condicionVentaDias : perfil?.condicionCompraDias) ?? v.contrapartes.find((c) => c.id === id)?.plazoPagoDias;
    return propio ?? (emitida ? v.p.condicionPagoDefault : v.p.plazoPagoProveedorDias);
  };

  const facturas: FacturaPanel[] = unificarQuienes(v.documentos
    .filter((d) => d.estado === "vigente" && [33, 34, 56, 61].includes(d.tipoDte))
    .map((d) => {
      const emitida = d.direccion === "emitido";
      const signo = d.tipoDte === 61 ? -1 : 1;
      return {
        id: d.id, emitida, tipo: d.tipoDte, folio: String(d.folio), fecha: d.fechaEmision,
        vence: d.fechaVencimiento ?? sumarDias(d.fechaEmision, plazoDe(d.contraparteId, emitida)),
        nombre: d.razonSocial ?? (d.contraparteId ? v.nombreDe.get(d.contraparteId) : null) ?? d.rutContraparte ?? "Sin nombre",
        rut: d.rutContraparte ?? "",
        neto: signo * (d.neto + d.exento), total: signo * d.total, saldo: d.saldo, porConciliar: d.porConciliar, cedida: d.cedido,
      };
    }));

  // Un cliente sigue activo si le queda algún proyecto abierto.
  const rutDe = new Map(v.contrapartes.map((c) => [c.id, c.rut]));
  const contratoDe = new Map<string, "activo" | "terminado">();
  for (const p of v.proyectos) {
    const rut = p.mandanteId ? rutDe.get(p.mandanteId) : null;
    if (rut && !p.esGeneral && contratoDe.get(rutComparable(rut)) !== "activo") contratoDe.set(rutComparable(rut), p.estado === "activo" ? "activo" : "terminado");
  }
  // Las facturas identifican al cliente por su RUT tal como viene escrito.
  const contratos: EntradaPanel["contratos"] = {};
  for (const f of facturas) {
    const estado = f.emitida ? contratoDe.get(rutComparable(f.rut)) : undefined;
    if (estado) contratos[f.rut] = estado;
  }

  const mes = v.hoy.slice(0, 7);
  const otros: OtroFlujo[] = v.cesiones.flatMap((c) => (c.fechaFlujo ? [{ fecha: c.fechaFlujo, monto: c.montoFlujo }] : []));
  const fijosCargados: Record<string, number> = {};
  for (const x of v.partidas) {
    const suyo = x.mes.slice(0, 7);
    if (suyo < mes) continue;
    if (x.concepto === "remuneraciones" || x.concepto === "impuestos") {
      fijosCargados[suyo] = (fijosCargados[suyo] ?? 0) + x.monto;
      continue;
    }
    // La tarjeta del mes en curso ya es la deuda de hoy.
    if (x.concepto === "pago_tarjeta" && suyo === mes) continue;
    otros.push({ fecha: finDeMes(x.mes), monto: x.monto * (CONCEPTOS_MANUALES.find((c) => c.clave === x.concepto)?.signo ?? -1) });
  }

  return {
    hoy: v.hoy,
    caja: v.cajaBancos,
    facturas,
    movimientos: porPartes(v.movimientos).map((m, i) => ({
      id: `${m.id}:${i}`, fecha: m.fecha, monto: m.monto, glosa: m.glosa, cuenta: m.cuentaNombre,
      clase: claseDeCategoria(m.categoriaId ? categoria.get(m.categoriaId) : null),
      fijo: /personal|impuesto/i.test((m.categoriaId && categoria.get(m.categoriaId)?.nombre) || ""),
    })),
    contratos,
    plazos: { cobro: v.p.condicionPagoDefault, pago: v.p.plazoPagoProveedorDias, minimoCaja: v.p.minimoCaja, deudaTarjeta: v.deudaTarjeta },
    otros,
    fijosCargados,
  };
}
