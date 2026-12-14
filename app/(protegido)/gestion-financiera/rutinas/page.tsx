import Link from "next/link";
import { RUTA_FIN, cargarVista, rutinasHechas, RUTA_VENTAS, RUTA_COMPRAS } from "@/lib/fin/datos";
import { clpCorto, inicioDeMes, sumarDias } from "@/lib/fin/reglas";
import { TARJETA } from "@/lib/estilos";
import { Seccion } from "@/components/fin/piezas";
import MarcaRutina from "@/components/fin/MarcaRutina";
import { IconChevronRight } from "@tabler/icons-react";
import { ChipsMovil, TodoAlDia } from "@/components/movil/piezas";

export const dynamic = "force-dynamic";

/** Semana ISO: «2026-W45». */
function semana(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  const dia = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dia + 3);
  const primero = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const n = 1 + Math.round(((d.getTime() - primero.getTime()) / 86_400_000 - 3 + ((primero.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-W${String(n).padStart(2, "0")}`;
}

export default async function RutinasPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const { ver } = await searchParams;
  const v = await cargarVista();
  const hechas = await rutinasHechas(v.empresa.id);
  const ayer = sumarDias(v.hoy, -1);
  const mesActual = v.hoy.slice(0, 7);
  const finMesPasado = sumarDias(inicioDeMes(v.hoy), -1);
  const porAclarar = v.movimientos.filter((m) => m.estado === "Por aclarar");
  const recibidasAyer = v.documentos.filter((d) => d.direccion === "recibido" && (d.fechaRecepcion ?? d.fechaEmision) >= ayer);
  const sinOc = v.compras.filter((c) => c.paso === "Factura sin OC: regularizar");
  const minReclamo = Math.min(...v.documentos.filter((d) => sinOc.some((c) => c.documentoIds.includes(d.id)) && d.diasParaReclamo !== null).map((d) => d.diasParaReclamo!), 99);
  const emitidasSinHito = v.documentos.filter((d) => d.direccion === "emitido" && [33, 34].includes(d.tipoDte) && d.estado === "vigente" && d.hitoIds.length === 0);
  const listas = v.hitos.filter((h) => h.etapa === "Lista para facturar");
  const vencidas = v.hitos.filter((h) => h.etapa === "Vencida");
  const porVencer7 = v.hitos.filter((h) => h.etapa === "Por cobrar" && h.vence && h.vence <= sumarDias(v.hoy, 7));
  const sinFecha = v.hitos.filter((h) => h.factura && !h.fechaEstimadaPago && h.saldo && h.saldo > 0);
  const confirmar = v.cesiones.filter((c) => c.estado === "Cliente pagó: confirmar con el factor");
  const visar = v.compras.filter((c) => c.paso === "Falta visado de Finanzas");
  // Sin cuentas no hay caja inicial: la proyección no es real y no debe alarmar.
  const sinCuentas = v.cuentas.length === 0;
  const faltaCaja = sinCuentas ? [] : v.flujo.meses.filter((m) => m.alerta === "FALTA CAJA");
  const porAclararMesPasado = porAclarar.filter((m) => m.fecha <= finMesPasado);

  const grupos = [
    {
      titulo: "Diario", periodo: v.hoy, tareas: [
        { id: "cargar-banco", corto: "Cargar y clasificar el banco", t: "Cargar los movimientos de ayer (bancos y tarjeta), categorizar y ligar", c: `${porAclarar.length} por aclarar`, href: `${RUTA_FIN}/tesoreria` },
        { id: "asignar-consultas", corto: "Asignar lo que no se reconoce", t: "Asignar a quién preguntar lo que no se reconoce", c: `${porAclarar.filter((m) => !m.responsable).length} sin responsable · ${v.dashboard.movimientosEscalar} para escalar`, href: `${RUTA_FIN}/tesoreria?ver=escalar` },
        { id: "facturas-recibidas", corto: "Revisar facturas recibidas", t: "Revisar facturas recibidas: ligar a su OC o reclamar dentro de plazo", c: `${recibidasAyer.length} desde ayer · ${sinOc.length} sin OC${sinOc.length ? ` (mínimo ${minReclamo} días para reclamar)` : ""}`, href: `${RUTA_COMPRAS}?ver=facturas` },
        { id: "facturas-emitidas", corto: "Revisar facturas emitidas", t: "Revisar facturas emitidas: ligadas a su hito", c: `${emitidasSinHito.length} sin hito`, href: `${RUTA_VENTAS}?ver=facturas` },
        { id: "listo-facturar", corto: "Emitir lo listo para facturar", t: "Ver «Lista para facturar» y emitir", c: `${listas.length} · ${clpCorto(listas.reduce((s, h) => s + h.totalConIva, 0))}`, href: `${RUTA_VENTAS}?etapa=Lista para facturar` },
      ],
    },
    {
      titulo: "Semanal", periodo: semana(v.hoy), tareas: [
        { id: "cobranza", corto: "Cobranza de la semana", t: "Cobranza: vencidas y por vencer, registrar fecha prometida", c: `${vencidas.length} vencidas · ${porVencer7.length} vencen en 7 días · ${sinFecha.length} sin fecha estimada`, href: `${RUTA_VENTAS}?etapa=Vencida` },
        { id: "factoring", corto: "Confirmar con los factores", t: "Factoring: confirmar con los factores qué clientes pagaron", c: `${confirmar.length} por confirmar`, href: `${RUTA_FIN}/tesoreria?ver=factoring` },
        { id: "visar-programar", corto: "Visar y programar pagos", t: "Visar compras y programar pagos según el flujo", c: `${visar.length} esperando visado · ${sinCuentas ? "sin cuentas creadas" : `holgura del mes ${clpCorto(v.flujo.meses[0]?.holgura ?? 0)}`}`, href: `${RUTA_COMPRAS}?ver=visar` },
        { id: "flujo", corto: "Revisar el flujo de caja", t: "Revisar el flujo de 3 meses y la holgura", c: faltaCaja.length ? `${faltaCaja.length} mes(es) con FALTA CAJA` : sinCuentas ? "Crea tus cuentas para proyectar la caja" : "Sin meses con falta de caja", href: `${RUTA_FIN}/tesoreria?ver=flujo` },
      ],
    },
    {
      titulo: "Mensual (cierre)", periodo: mesActual, tareas: [
        { id: "cierre-conciliado", corto: "Todo conciliado", t: "Todo conciliado al último día del mes", c: `${porAclararMesPasado.length} movimientos por aclarar del mes pasado`, href: `${RUTA_FIN}/tesoreria` },
        { id: "cuadrar-rcv", corto: "Cuadrar con el SII (RCV)", t: "Cuadrar emitidas y recibidas con el RCV del SII", c: "Libros del mes vs. Facturas compra y venta (SII)", href: `${RUTA_FIN}/contabilidad?ver=libros` },
        { id: "cuadrar-factores", corto: "Cuadrar con cada factor", t: "Cuadrar lo cedido con el informe de cada factor", c: `Exposición ${clpCorto(v.dashboard.cedidasVigentes)}`, href: `${RUTA_FIN}/tesoreria?ver=factoring` },
        { id: "paquete-contador", corto: "Paquete al contador", t: "Paquete al contador (libros, facturas, cartolas, nóminas, rendiciones, tarjeta)", c: "Libros y asientos en Contabilidad; exportar desde cada lista", href: `${RUTA_FIN}/contabilidad?ver=libros` },
        { id: "cerrar-periodo", corto: "Cerrar el período", t: "Cerrar el período", c: "Contabilidad → Cerrar período", href: `${RUTA_FIN}/contabilidad` },
      ],
    },
  ];

  // Celular: un grupo a la vez (chips), la tarea en pocas palabras y su contador en gris; toda la fila lleva a resolverla.
  const claves = ["dia", "semana", "mes"] as const;
  const iMovil = Math.max(0, claves.indexOf((ver ?? "dia") as (typeof claves)[number]));
  const gMovil = grupos[iMovil];
  const hechasMovil = gMovil.tareas.filter((t) => hechas.has(`${t.id}|${gMovil.periodo}`)).length;

  return (
    <>
    <div className="space-y-5 lg:hidden">
      <ChipsMovil
        opciones={grupos.map((g, i) => ({
          href: i === 0 ? `${RUTA_FIN}/rutinas` : `${RUTA_FIN}/rutinas?ver=${claves[i]}`,
          texto: ["Hoy", "Semana", "Mes"][i],
          activo: i === iMovil,
          cantidad: g.tareas.length - g.tareas.filter((t) => hechas.has(`${t.id}|${g.periodo}`)).length,
        }))}
      />
      {hechasMovil === gMovil.tareas.length ? (
        <TodoAlDia texto="Todo hecho. Bien." />
      ) : (
        <p className="text-sm text-gris"><b className="text-tinta">{hechasMovil} de {gMovil.tareas.length}</b> hechas</p>
      )}
      <ul className="space-y-2.5">
        {gMovil.tareas.map((t) => {
          const h = hechas.get(`${t.id}|${gMovil.periodo}`);
          return (
            <li key={t.id} className={`flex items-center gap-1 rounded-xl border border-borde bg-superficie pl-2.5 ${h ? "opacity-60" : ""}`}>
              <MarcaRutina tarea={t.id} periodo={gMovil.periodo} hecha={Boolean(h)} />
              <Link href={t.href} className="flex min-h-16 min-w-0 flex-1 items-center gap-2 py-3 pl-2 pr-3.5 active:bg-tinta/[0.03]">
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-[15px] font-semibold ${h ? "text-gris line-through" : "text-tinta"}`}>{t.corto}</span>
                  <span className="block truncate text-xs text-gris">{h ? `Hecha por ${h.por?.split("@")[0]}` : t.c}</span>
                </span>
                <IconChevronRight size={18} className="shrink-0 text-gris" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>

    <div className="space-y-6 max-lg:hidden">
      <p className="text-sm text-gris max-lg:hidden">La rutina de 10–15 minutos al día para que nada se acumule. Cada tarea muestra su contador en vivo y lleva a la vista que la resuelve; márcala cuando esté hecha.</p>
      {grupos.map((g) => {
        const hechasG = g.tareas.filter((t) => hechas.has(`${t.id}|${g.periodo}`)).length;
        return (
          <Seccion key={g.titulo} titulo={`${g.titulo} · ${hechasG}/${g.tareas.length}`}>
            <ul className={`${TARJETA} divide-y divide-borde`}>
              {g.tareas.map((t) => {
                const h = hechas.get(`${t.id}|${g.periodo}`);
                return (
                  <li key={t.id} className="flex items-center gap-3 px-4 py-3 max-lg:px-3">
                    <MarcaRutina tarea={t.id} periodo={g.periodo} hecha={Boolean(h)} />
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-semibold ${h ? "text-gris line-through" : "text-tinta"}`}>{t.t}</p>
                      <p className="text-[11px] text-gris">{t.c}{h ? ` · hecha por ${h.por?.split("@")[0]}` : ""}</p>
                    </div>
                    <Link href={t.href} className="toque -mx-2 px-2 text-xs font-semibold text-naranjo hover:underline max-lg:mx-0 max-lg:grid max-lg:min-h-11 max-lg:min-w-11 max-lg:place-items-center max-lg:rounded-lg max-lg:bg-naranjo/[0.08]">Ir</Link>
                  </li>
                );
              })}
            </ul>
          </Seccion>
        );
      })}
    </div>
    </>
  );
}
