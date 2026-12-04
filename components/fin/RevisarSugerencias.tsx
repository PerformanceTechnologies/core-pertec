"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconLoader2 } from "@tabler/icons-react";
import { aceptarSugerenciasAction } from "@/app/(protegido)/gestion-financiera/acciones-tesoreria";
import { clp, fechaCl } from "@/lib/fin/reglas";
import { agruparSugeridos, filtrarSugeridos, resumenMarcados, type FiltroSugeridos, type SugeridoRevision } from "@/lib/fin/sugeridos-revision";
import { BOTON, BOTON_SEC } from "./ui";
import { avisar } from "./dialogos";

/**
 * La ventana para REVISAR antes de aceptar las clasificaciones sugeridas: los movimientos agrupados por la categoría que se
 * les pondría, con de dónde sale cada sugerencia (regla, movimiento anterior o IA con su seguridad) y una casilla por
 * movimiento o por grupo. Vienen marcadas las seguras; las de la IA con menos de 90 % quedan sin marcar para mirarlas.
 * Recién al confirmar se clasifican (el servidor vuelve a comprobar que siga sin clasificar) y queda un «Deshacer» de 7 días.
 */
export default function RevisarSugerencias({ sugeridos, alCerrar }: { sugeridos: SugeridoRevision[]; alCerrar?: () => void }) {
  const router = useRouter();
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set(sugeridos.filter((s) => s.segura).map((s) => s.id)));
  const [filtro, setFiltro] = useState<FiltroSugeridos>("todas");
  const [pendiente, iniciar] = useTransition();

  const nSeguras = useMemo(() => sugeridos.filter((s) => s.segura).length, [sugeridos]);
  const visibles = useMemo(() => filtrarSugeridos(sugeridos, filtro), [sugeridos, filtro]);
  const grupos = useMemo(() => agruparSugeridos(visibles), [visibles]);
  const resumen = useMemo(() => resumenMarcados(sugeridos, marcados), [sugeridos, marcados]);

  const poner = (ids: string[], marcar: boolean) =>
    setMarcados((x) => {
      const n = new Set(x);
      for (const id of ids) {
        if (marcar) n.add(id);
        else n.delete(id);
      }
      return n;
    });

  const filtros: { clave: FiltroSugeridos; texto: string }[] = [
    { clave: "todas", texto: `Todas (${sugeridos.length})` },
    { clave: "seguras", texto: `Seguras (${nSeguras})` },
    { clave: "revisar", texto: `Para mirar con cuidado (${sugeridos.length - nSeguras})` },
  ];

  return (
    <div className="space-y-3 text-sm">
      <p className="text-[12px] text-gris">
        Cada movimiento queda con la categoría de su grupo. Vienen marcadas las <strong className="text-tinta">seguras</strong> (reglas, movimientos anteriores iguales o IA con 90 % o más); las de la IA con menos
        seguridad quedan sin marcar. Desmarca lo que no te convenza: no se clasifica y sigue en «Por aclarar».
      </p>

      <div className="flex flex-wrap items-center gap-1.5">
        {filtros.map((f) => (
          <button
            key={f.clave}
            type="button"
            onClick={() => setFiltro(f.clave)}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${filtro === f.clave ? "border-tinta bg-tinta text-superficie" : "border-borde bg-superficie text-gris hover:text-tinta"}`}
          >
            {f.texto}
          </button>
        ))}
        <span className="flex-1" />
        <button type="button" className="text-xs font-semibold text-naranjo hover:underline" onClick={() => poner(visibles.map((v) => v.id), true)}>Marcar las que se ven</button>
        <button type="button" className="text-xs font-semibold text-naranjo hover:underline" onClick={() => poner(visibles.map((v) => v.id), false)}>Quitar las que se ven</button>
      </div>

      <div className="max-h-[52vh] space-y-3 overflow-y-auto pr-1">
        {grupos.length === 0 && <p className="rounded-xl border border-borde px-3 py-6 text-center text-xs text-gris">No hay movimientos en este filtro.</p>}
        {grupos.map((g) => {
          const ids = g.items.map((i) => i.id);
          const n = ids.filter((id) => marcados.has(id)).length;
          return (
            <section key={g.titulo} className="rounded-xl border border-borde">
              <label className="flex cursor-pointer flex-wrap items-center gap-3 border-b border-borde bg-tinta/[0.03] px-3 py-2">
                <input
                  type="checkbox"
                  checked={n === ids.length}
                  ref={(el) => {
                    if (el) el.indeterminate = n > 0 && n < ids.length;
                  }}
                  onChange={() => poner(ids, n !== ids.length)}
                  aria-label={`Marcar todo el grupo ${g.titulo}`}
                />
                <span className="min-w-0 flex-1 text-[13px] font-bold text-tinta">{g.titulo}</span>
                <span className="text-[11px] text-gris">
                  {n} de {ids.length} · {g.cargos > 0 && <>cargos {clp(g.cargos)}</>}
                  {g.cargos > 0 && g.abonos > 0 && " · "}
                  {g.abonos > 0 && <>abonos {clp(g.abonos)}</>}
                </span>
              </label>
              <ul className="divide-y divide-borde">
                {g.items.map((i) => {
                  const marcado = marcados.has(i.id);
                  return (
                    <li key={i.id}>
                      <label className={`grid cursor-pointer gap-x-3 gap-y-0.5 px-3 py-2 sm:grid-cols-[auto_5rem_minmax(0,1fr)_auto] sm:items-center ${marcado ? "" : "opacity-60"}`}>
                        <input type="checkbox" checked={marcado} onChange={() => poner([i.id], !marcado)} aria-label={`Incluir ${i.glosa}`} />
                        <span className="text-xs tabular-nums text-gris">{fechaCl(i.fecha)}</span>
                        <span className="min-w-0">
                          <span className="block break-words text-[13px] font-semibold text-tinta">{i.glosa}</span>
                          <span className="flex flex-wrap items-center gap-x-2 text-[11.5px] text-gris">
                            <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${i.origen === "ia" ? "bg-naranjo/10 text-naranjo" : "bg-violet-500/10 text-violet-700"}`}>
                              {i.origen === "ia" ? `IA · ${i.confianza ?? 0} %` : i.etiquetaOrigen}
                            </span>
                            <span className="min-w-0 break-words">{i.motivo}</span>
                            {i.proyecto && <span>· Proyecto {i.proyecto}</span>}
                          </span>
                        </span>
                        <span className={`text-right text-[13px] font-semibold tabular-nums ${i.monto < 0 ? "text-alerta" : "text-ok"}`}>{clp(i.monto)}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <div className="rounded-xl border border-borde bg-tinta/[0.03] p-3 text-[12px] text-gris">
        <p>
          <strong className="text-tinta">Qué pasa al confirmar:</strong> cada movimiento marcado queda con la categoría y subcategoría de su grupo (y el proyecto, si la sugerencia lo trae). No se liga a ningún documento. Si algo no te
          cuadra después, en la vista <strong className="text-tinta">«Conciliados»</strong> aparece un botón <strong className="text-tinta">Deshacer</strong> que sirve durante 7 días.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="flex-1 text-[13px]">
          {resumen.n === 0 ? (
            <span className="text-gris">No hay ningún movimiento marcado.</span>
          ) : (
            <>
              Se clasificarán <strong>{resumen.n}</strong> {resumen.n === 1 ? "movimiento" : "movimientos"}
              {resumen.cargos > 0 && <> · cargos <strong>{clp(resumen.cargos)}</strong></>}
              {resumen.abonos > 0 && <> · abonos <strong>{clp(resumen.abonos)}</strong></>}.
              {resumen.iaDudosas > 0 && <span className="text-aviso"> {resumen.iaDudosas} de la IA con menos de 90 % de seguridad: conviene haberlas mirado.</span>}
            </>
          )}
        </span>
        <button type="button" className={BOTON_SEC} onClick={() => alCerrar?.()} disabled={pendiente}>Cancelar</button>
        <button
          type="button"
          disabled={pendiente || resumen.n === 0}
          className={BOTON}
          onClick={() =>
            iniciar(async () => {
              const r = await aceptarSugerenciasAction(sugeridos.filter((s) => marcados.has(s.id)).map((s) => s.id));
              if (!r.ok) return avisar(r.error);
              if (r.mensaje) avisar(r.mensaje, "ok");
              router.refresh();
              alCerrar?.();
            })
          }
        >
          {pendiente && <IconLoader2 size={14} className="animate-spin" />} Aceptar {resumen.n > 0 ? `(${resumen.n})` : ""}
        </button>
      </div>
    </div>
  );
}
