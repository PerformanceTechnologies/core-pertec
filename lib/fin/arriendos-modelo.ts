// Arriendos vigentes de un producto del inventario: lógica pura (sin base de datos), para que la
// misma regla sirva al aviso del editor de cotizaciones, a la ficha del inventario y a las pruebas.
//
// Un producto está «arrendado» mientras exista una cotización de ARRIENDO ACEPTADA que lo incluya y
// cuyo trabajo no esté terminado. «Terminado» es el estado de trabajo del hito (Ventas y CxC): al
// marcarlo, el equipo vuelve a quedar libre. Las fechas del hito (periodo desde/hasta) son solo
// informativas: pasado el plazo mínimo el arriendo se renueva hasta que el equipo se devuelva, así
// que una fecha vencida NO libera el producto.

export interface LineaArrendada {
  productoId: string;
  cantidad: number;
  cotizacionId: string;
  numero: string;
  clienteId: string | null;
}

export interface HitoArriendo {
  cotizacionId: string;
  estadoTrabajo: "pendiente" | "en_curso" | "terminado" | null;
  periodoDesde: string | null;
  periodoHasta: string | null;
}

export interface ArriendoVigente {
  productoId: string;
  cotizacionId: string;
  numero: string;
  cliente: string | null;
  cantidad: number;
  /** Primer día del arriendo, si se registró. */
  desde: string | null;
  /** Fin del plazo mínimo, si se registró. */
  hasta: string | null;
  /** El plazo mínimo ya pasó y el equipo sigue sin devolverse. */
  vencido: boolean;
  /** Aceptada pero el arriendo todavía no empieza. */
  porIniciar: boolean;
}

/**
 * Junta las líneas de cotizaciones de arriendo aceptadas con el estado de sus hitos y deja, por
 * producto, los arriendos que siguen vigentes. `hoy` es una fecha ISO (AAAA-MM-DD).
 */
export function arriendosVigentes(
  lineas: LineaArrendada[],
  hitos: HitoArriendo[],
  nombreDeCliente: (id: string) => string | null,
  hoy: string,
): Map<string, ArriendoVigente[]> {
  const hitosPorCot = new Map<string, HitoArriendo[]>();
  for (const h of hitos) hitosPorCot.set(h.cotizacionId, [...(hitosPorCot.get(h.cotizacionId) ?? []), h]);

  const salida = new Map<string, ArriendoVigente[]>();
  for (const l of lineas) {
    const hs = hitosPorCot.get(l.cotizacionId) ?? [];
    // Con hitos, el arriendo termina cuando TODOS están terminados. Sin hitos sigue vigente.
    if (hs.length > 0 && hs.every((h) => h.estadoTrabajo === "terminado")) continue;
    const abiertos = hs.filter((h) => h.estadoTrabajo !== "terminado");
    const desde = abiertos.map((h) => h.periodoDesde).filter((x): x is string => !!x).sort()[0] ?? null;
    const hasta = abiertos.map((h) => h.periodoHasta).filter((x): x is string => !!x).sort().at(-1) ?? null;
    const iniciado = abiertos.some((h) => h.estadoTrabajo === "en_curso") || (desde !== null && desde <= hoy);
    const fila: ArriendoVigente = {
      productoId: l.productoId, cotizacionId: l.cotizacionId, numero: l.numero,
      cliente: l.clienteId ? nombreDeCliente(l.clienteId) : null,
      cantidad: l.cantidad, desde, hasta,
      vencido: hasta !== null && hasta < hoy,
      porIniciar: !iniciado,
    };
    salida.set(l.productoId, [...(salida.get(l.productoId) ?? []), fila]);
  }
  return salida;
}

const fechaCorta = (iso: string) => iso.split("-").reverse().join("-");

/** Una línea de texto para el aviso: «3 un en COT-000006 · Cliente · desde 26-11-2026 hasta 02-12-2026». */
export function textoArriendo(a: ArriendoVigente, unidad = "un", conNumero = true): string {
  const partes = [conNumero ? `${a.cantidad} ${unidad} en ${a.numero}` : `${a.cantidad} ${unidad}`];
  if (a.cliente) partes.push(a.cliente);
  if (a.porIniciar) partes.push(a.desde ? `parte el ${fechaCorta(a.desde)}` : "aceptada, aún sin iniciar");
  else if (a.desde) partes.push(`desde ${fechaCorta(a.desde)}`);
  if (a.hasta) partes.push(a.vencido ? `plazo mínimo vencido el ${fechaCorta(a.hasta)}, sin devolución registrada` : `plazo mínimo hasta ${fechaCorta(a.hasta)}`);
  return partes.join(" · ");
}
