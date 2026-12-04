"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconCheck, IconLoader2, IconSearch } from "@tabler/icons-react";
import { candidatosConciliacionAction, conciliarElegidosAction, conciliarMovimientoAction, type DatosParaConciliar } from "@/app/(protegido)/gestion-financiera/acciones-tesoreria";
import { ETIQUETA_RAZON, type Candidato, type Razon } from "@/lib/fin/candidatos-conciliacion";
import { clp, fechaCl } from "@/lib/fin/reglas";
import { BOTON, BOTON_SEC, CAMPO } from "./ui";
import { avisar, confirmar } from "./dialogos";

/** «12345678-5» → «12.345.678-5». */
function rutBonito(rut: string | null | undefined): string {
  const limpio = (rut ?? "").replace(/[^0-9kK]/g, "").toUpperCase();
  if (limpio.length < 2) return rut ?? "";
  return `${limpio.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}-${limpio.slice(-1)}`;
}

const numero = (t: string | undefined): number => Math.round(Number(String(t ?? "").replace(/\D/g, "")) || 0);

/** Qué razones se muestran en cada fila y con qué color (las menos útiles no se muestran, para no llenar de etiquetas). */
const TONO_RAZON: Partial<Record<Razon, string>> = {
  calza_justo: "bg-emerald-500/15 text-ok",
  suma_justo: "bg-emerald-500/10 text-ok",
  mismo_monto: "bg-emerald-500/10 text-ok",
  mismo_rut: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  nombre_en_glosa: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  monto_cercano: "bg-amber-500/12 text-aviso",
  por_conciliar: "bg-violet-500/10 text-violet-700",
  vencida: "bg-rose-500/12 text-alerta",
  posterior: "bg-amber-500/12 text-aviso",
};

/**
 * La ventana «Conciliar con documentos»: para un movimiento del banco muestra los documentos abiertos que podrían ser (por RUT,
 * monto exacto o nombre en la glosa), del más probable al menos, y deja elegir uno o varios y cuánto se aplica a cada uno. Abajo,
 * el cuadre contra el monto del banco. Un abono se concilia con facturas emitidas (cobro) y un cargo con recibidas (pago).
 * Si hay una única combinación exacta, viene marcada de entrada. Nada se registra hasta «Conciliar».
 */
export default function ElegirDocumentos({ movimiento, alCerrar }: { movimiento: { id: string; fecha: string; glosa: string; monto: number }; alCerrar?: () => void }) {
  const router = useRouter();
  const abono = movimiento.monto > 0;
  const objetivo = Math.abs(movimiento.monto);
  const [datos, setDatos] = useState<DatosParaConciliar | null>(null);
  const [q, setQ] = useState("");
  const [busqueda, setBusqueda] = useState("");
  // Lo elegido: cuánto se aplica a cada documento (texto, para poder escribirlo) y en qué orden se fue eligiendo.
  const [aplicado, setAplicado] = useState<Record<string, string>>({});
  const [orden, setOrden] = useState<string[]>([]);
  // Lo ya visto: así lo elegido sigue contando aunque una búsqueda lo saque de la lista.
  const [conocidos, setConocidos] = useState<Record<string, Candidato>>({});
  const primeraVez = useRef(true);
  const [pendiente, iniciar] = useTransition();

  // La búsqueda va al servidor con un respiro, para no consultar en cada letra.
  useEffect(() => {
    const t = setTimeout(() => setBusqueda(q), 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    let vigente = true;
    candidatosConciliacionAction(movimiento.id, busqueda).then((r) => {
      if (!vigente) return;
      if (r.ok) {
        const vistos = Object.fromEntries([...r.sugeridos, ...r.otros].map((c) => [c.id, c]));
        setConocidos((x) => ({ ...x, ...vistos }));
        // Solo la primera vez: viene marcada la única combinación exacta.
        if (primeraVez.current && r.preseleccion.length) {
          setAplicado(Object.fromEntries(r.preseleccion.map((id) => [id, String(vistos[id]?.pendiente ?? 0)])));
          setOrden(r.preseleccion);
        }
        primeraVez.current = false;
      }
      setDatos(r);
    });
    return () => {
      vigente = false;
    };
  }, [movimiento.id, busqueda]);

  const elegidos = orden.map((id) => conocidos[id]).filter((c): c is Candidato => Boolean(c));
  const montos = elegidos.map((c) => ({ c, monto: numero(aplicado[c.id]) }));
  const total = montos.reduce((s, x) => s + x.monto, 0);
  /** Lo que impide conciliar con lo elegido hoy, en palabras (o null si se puede). */
  const problema = ((): string | null => {
    for (const { c, monto } of montos) {
      if (monto <= 0) return `Indica cuánto se aplica a ${c.etiqueta}.`;
      if (monto > c.pendiente) return `A ${c.etiqueta} le quedan ${clp(c.pendiente)}.`;
      if (c.porConciliar && monto !== c.pendiente) return `${c.etiqueta} está «por conciliar»: va completa.`;
    }
    if (new Set(montos.map((x) => x.c.rut.replace(/[^0-9kK]/g, "").toUpperCase())).size > 1) return abono ? "Son facturas de distintos clientes." : "Son facturas de distintos proveedores.";
    if (total > objetivo) return `Te pasas por ${clp(total - objetivo)}: el banco movió ${clp(objetivo)}.`;
    return null;
  })();

  const alternar = (c: Candidato) => {
    if (aplicado[c.id] !== undefined) {
      setAplicado((a) => {
        const n = { ...a };
        delete n[c.id];
        return n;
      });
      setOrden((o) => o.filter((x) => x !== c.id));
    } else {
      // Se propone aplicar todo lo que le queda; si ya alcanza el banco, solo lo que falta (un pago parcial, que se puede editar).
      const falta = objetivo - total;
      const propuesto = !c.porConciliar && falta > 0 && falta < c.pendiente ? falta : c.pendiente;
      setAplicado((a) => ({ ...a, [c.id]: String(propuesto) }));
      setOrden((o) => [...o, c.id]);
    }
  };

  const ok = datos?.ok ? datos : null;
  const lista = (xs: Candidato[]) => (
    <ul className="divide-y divide-borde">
      {xs.map((c) => {
        const marcado = aplicado[c.id] !== undefined;
        const razones = c.razones.filter((r) => TONO_RAZON[r]);
        return (
          <li key={c.id} className={marcado ? "bg-naranjo/[0.06]" : "hover:bg-tinta/[0.03]"}>
            <label className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-1.5">
              <input type="checkbox" checked={marcado} onChange={() => alternar(c)} aria-label={`Elegir ${c.etiqueta}`} />
              <span className="min-w-0">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-[13px] font-bold text-tinta">{c.etiqueta}</span>
                  <span className="min-w-0 truncate text-[12.5px] text-tinta/80" title={c.nombre}>{c.nombre}</span>
                </span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-gris">
                  <span>{abono ? "emitida" : "recibida"} {fechaCl(c.fechaEmision)}</span>
                  {c.fechaVencimiento && <span>· vence {fechaCl(c.fechaVencimiento)}</span>}
                  <span>· RUT {rutBonito(c.rut)}</span>
                  {razones.map((r) => (
                    <span key={r} className={`rounded-full px-1.5 py-px text-[10px] font-semibold ${TONO_RAZON[r]}`}>{ETIQUETA_RAZON[r]}</span>
                  ))}
                </span>
              </span>
              {marcado ? (
                <input
                  value={aplicado[c.id]}
                  onChange={(e) => setAplicado((a) => ({ ...a, [c.id]: e.target.value }))}
                  onClick={(e) => e.preventDefault()}
                  disabled={c.porConciliar}
                  inputMode="numeric"
                  aria-label={`Cuánto se aplica a ${c.etiqueta}`}
                  title={c.porConciliar ? "Está «por conciliar»: va completa" : `Le quedan ${clp(c.pendiente)}`}
                  className="w-28 rounded-lg border border-borde bg-superficie px-2 py-1 text-right text-[13px] font-semibold tabular-nums outline-none focus:border-naranjo/60 disabled:opacity-70"
                />
              ) : (
                <span className="text-right text-[13px] font-semibold tabular-nums text-tinta">{clp(c.pendiente)}</span>
              )}
            </label>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 rounded-xl bg-tinta/[0.04] px-3 py-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-gris">{abono ? "Abono" : "Cargo"} · {fechaCl(movimiento.fecha)}</span>
        <span className="min-w-0 flex-1 break-words text-[13px] font-semibold text-tinta">{movimiento.glosa}</span>
        <span className={`text-[15px] font-bold tabular-nums ${abono ? "text-ok" : "text-alerta"}`}>{clp(movimiento.monto)}</span>
      </div>

      {ok?.movimiento.rut && (
        <p className={`text-[12px] ${ok.abiertosDelRut > 0 ? "text-gris" : "text-aviso"}`}>
          RUT del movimiento <strong className="text-tinta">{rutBonito(ok.movimiento.rut)}</strong>:{" "}
          {ok.abiertosDelRut > 0
            ? `${ok.abiertosDelRut} ${abono ? "factura emitida abierta" : "factura recibida abierta"}${ok.abiertosDelRut === 1 ? "" : "s"} de este RUT.`
            : `no tiene facturas ${abono ? "emitidas" : "recibidas"} abiertas. Puede ser un pago sin factura (sueldo, impuesto, rendición): clasifícalo en el paso 2.`}
        </p>
      )}

      <label className="relative block">
        <IconSearch size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gris" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por folio, nombre, RUT o monto…" className={`${CAMPO} pl-8`} aria-label="Buscar documento" autoFocus />
      </label>

      {!datos && <p className="flex items-center justify-center gap-2 py-8 text-[13px] text-gris"><IconLoader2 size={16} className="animate-spin" /> Buscando documentos…</p>}
      {datos && !datos.ok && <p className="rounded-xl bg-rose-500/[0.08] px-3 py-3 text-[13px] font-medium text-alerta">{datos.error}</p>}

      {ok && (
        <div className="max-h-[46vh] overflow-y-auto rounded-xl border border-borde">
          {ok.preseleccion.length > 0 && !busqueda && (
            <p className="border-b border-borde bg-emerald-500/[0.07] px-3 py-1.5 text-[12px] text-tinta">
              <IconCheck size={13} className="mr-1 inline text-ok" />
              {ok.preseleccion.length === 1 ? "Una factura suma justo con el banco" : `${ok.preseleccion.length} facturas suman justo con el banco`}: ya vienen marcadas. Revisa y concilia.
            </p>
          )}
          {ok.sugeridos.length > 0 && (
            <>
              <p className="sticky top-0 z-10 border-b border-borde bg-superficie px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-gris">Sugeridos · {ok.sugeridos.length}</p>
              {lista(ok.sugeridos)}
            </>
          )}
          {ok.otros.length > 0 && (
            <>
              <p className="sticky top-0 z-10 border-y border-borde bg-superficie px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-gris">
                {busqueda ? `Encontrados · ${ok.otros.length}` : `Otros ${abono ? "por cobrar" : "por pagar"} · ${ok.otros.length}${ok.totalAbiertos > ok.sugeridos.length + ok.otros.length ? ` de ${ok.totalAbiertos}` : ""}`}
              </p>
              {lista(ok.otros)}
            </>
          )}
          {ok.sugeridos.length + ok.otros.length === 0 && (
            <p className="px-3 py-6 text-center text-[13px] text-gris">
              {busqueda ? "Ningún documento abierto coincide con la búsqueda." : abono ? "No hay facturas emitidas con saldo por cobrar." : "No hay facturas recibidas con saldo por pagar."}
            </p>
          )}
        </div>
      )}

      {ok && ok.registrados.length > 0 && (
        <details className="rounded-xl border border-borde text-[12.5px]">
          <summary className="cursor-pointer select-none px-3 py-2 font-semibold text-tinta">
            {abono ? "O es un cobro que ya registraste" : "O es un pago que ya registraste"} · {ok.registrados.length}
          </summary>
          <ul className="divide-y divide-borde border-t border-borde">
            {ok.registrados.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5">
                <span className="font-bold text-tinta">{r.numero}</span>
                <span className="min-w-0 flex-1 truncate text-gris">{r.contraparte ?? "—"}{r.fecha ? ` · ${fechaCl(r.fecha)}` : ""}{r.tipo === "pago" ? (r.hecho ? " · ya pagado" : " · programado") : ""}</span>
                {r.igualMonto && <span className="rounded-full bg-emerald-500/10 px-1.5 py-px text-[10px] font-semibold text-ok">Mismo monto</span>}
                <span className="font-semibold tabular-nums">{clp(r.monto)}</span>
                <button
                  type="button"
                  className="rounded-lg border border-borde px-2 py-1 text-[11px] font-semibold text-naranjo hover:border-naranjo/50 disabled:opacity-50"
                  disabled={pendiente}
                  onClick={() =>
                    iniciar(async () => {
                      if (!(await confirmar({ titulo: `¿Ligar este movimiento al ${r.tipo} ${r.numero} por ${clp(r.monto)}?` }))) return;
                      const res = await conciliarMovimientoAction(movimiento.id, r.tipo, r.id);
                      if (!res.ok) return avisar(res.error);
                      avisar(`Ligado al ${r.tipo} ${r.numero}.`, "ok");
                      router.refresh();
                      alCerrar?.();
                    })
                  }
                >
                  Ligar
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-borde pt-3">
        <span className="min-w-0 flex-1 text-[13px]">
          {elegidos.length === 0 ? (
            <span className="text-gris">Elige uno o más documentos. Se registra el {abono ? "cobro" : "pago"} y queda ligado a este movimiento.</span>
          ) : (
            <>
              <strong>{elegidos.length}</strong> {elegidos.length === 1 ? "documento" : "documentos"} · <strong>{clp(total)}</strong> de {clp(objetivo)}
              {problema ? (
                <span className="font-semibold text-alerta"> · {problema}</span>
              ) : total === objetivo ? (
                <span className="font-semibold text-ok"> · ✓ calza justo</span>
              ) : (
                <span className="text-aviso"> · faltan {clp(objetivo - total)} por explicar</span>
              )}
            </>
          )}
        </span>
        <button type="button" className={BOTON_SEC} onClick={() => alCerrar?.()} disabled={pendiente}>Cancelar</button>
        <button
          type="button"
          disabled={pendiente || elegidos.length === 0 || Boolean(problema)}
          className={BOTON}
          onClick={() =>
            iniciar(async () => {
              const r = await conciliarElegidosAction(movimiento.id, montos.map((x) => ({ documentoId: x.c.id, monto: x.monto })));
              if (!r.ok) return avisar(r.error);
              avisar(r.mensaje ? `${r.mensaje} Si te equivocaste, lo deshaces en «Conciliados» (7 días).` : "Conciliado. Si te equivocaste, lo deshaces en «Conciliados» (7 días).", "ok");
              router.refresh();
              alCerrar?.();
            })
          }
        >
          {pendiente && <IconLoader2 size={14} className="animate-spin" />} Conciliar {elegidos.length > 0 ? `(${elegidos.length})` : ""}
        </button>
      </div>
    </div>
  );
}
