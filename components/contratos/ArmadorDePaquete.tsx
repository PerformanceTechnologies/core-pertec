"use client";

import { useEffect, useMemo, useState } from "react";
import { IconDownload, IconSearch } from "@tabler/icons-react";
import { CAMPO_COMPACTO, TARJETA } from "@/lib/contratos/estilos";
import type { NombreDePaquete, OrdenDePaquete } from "@/lib/contratos/paquete-modelo";

type Tipo = { id: string; nombre: string; grupo: string };
type Persona = {
  id: string;
  numero: number;
  nombre: string;
  rut: string;
  cargo: string;
  activo: boolean;
  /** Archivos por documento (id del tipo → cuántos). */
  archivos: Record<string, number>;
  anexos: number;
};

const ORDENES: { valor: OrdenDePaquete; titulo: string }[] = [
  { valor: "documento", titulo: "Una carpeta por documento" },
  { valor: "trabajador", titulo: "Una carpeta por trabajador" },
  { valor: "plano", titulo: "Todo suelto, sin carpetas" },
];

const NOMBRES: { valor: NombreDePaquete; titulo: string }[] = [
  { valor: "rut-nombre", titulo: "RUT - Nombre" },
  { valor: "nombre-rut", titulo: "Nombre - RUT" },
  { valor: "nombre", titulo: "Solo el nombre" },
  { valor: "numero-nombre", titulo: "N.º - Nombre" },
];

const CHIP = "inline-flex min-h-9 items-center rounded-full border px-3 text-xs font-semibold transition";
const CHIP_OFF = `${CHIP} border-borde bg-superficie text-gris hover:text-tinta`;
const ETIQUETA = "text-[11px] font-bold uppercase tracking-wide text-gris";

/** Lo que se recuerda entre visitas (por contrato): documentos, anexos y cómo ordenar. Las personas no. */
type Recuerdo = { tipos: string[]; anexos: boolean; orden: OrdenDePaquete; nombre: NombreDePaquete };

/**
 * La pantalla de «Armar ZIP de documentos». No descarga nada por su cuenta: arma un formulario GET
 * hacia exportar/documentos con lo elegido, y el navegador baja el ZIP como cualquier archivo.
 */
export default function ArmadorDePaquete({
  clave,
  accion,
  tipos,
  arranque,
  conAnexos,
  personas,
}: {
  clave: string;
  accion: string;
  tipos: Tipo[];
  /** Contrato, RIOSH e IRL: lo que viene marcado la primera vez. */
  arranque: string[];
  /** Falso si todavía no existe la tabla de anexos SUCAL. */
  conAnexos: boolean;
  personas: Persona[];
}) {
  const llave = `paquete-acreditacion:${clave}`;
  const [elegidos, setElegidos] = useState<Set<string>>(() => new Set(arranque));
  const [anexos, setAnexos] = useState(false);
  const [quienes, setQuienes] = useState<Set<string>>(() => new Set(personas.filter((p) => p.activo).map((p) => p.id)));
  const [orden, setOrden] = useState<OrdenDePaquete>("documento");
  const [nombre, setNombre] = useState<NombreDePaquete>("rut-nombre");
  const [buscar, setBuscar] = useState("");
  const [bajando, setBajando] = useState(false);
  const [listo, setListo] = useState(false);

  // Lo último que se eligió en este contrato (se lee después de montar: localStorage no existe en el servidor).
  useEffect(() => {
    try {
      const r = JSON.parse(localStorage.getItem(llave) ?? "null") as Recuerdo | null;
      if (r) {
        const validos = new Set(tipos.map((t) => t.id));
        /* eslint-disable react-hooks/set-state-in-effect -- se restaura una sola vez al montar */
        setElegidos(new Set(r.tipos.filter((id) => validos.has(id))));
        setAnexos(conAnexos && r.anexos);
        if (ORDENES.some((o) => o.valor === r.orden)) setOrden(r.orden);
        if (NOMBRES.some((n) => n.valor === r.nombre)) setNombre(r.nombre);
        /* eslint-enable react-hooks/set-state-in-effect */
      }
    } catch {}
    setListo(true);
  }, [llave, tipos, conAnexos]);

  useEffect(() => {
    if (!listo) return;
    const r: Recuerdo = { tipos: [...elegidos], anexos, orden, nombre };
    try {
      localStorage.setItem(llave, JSON.stringify(r));
    } catch {}
  }, [listo, llave, elegidos, anexos, orden, nombre]);

  const grupos = useMemo(() => {
    const m = new Map<string, Tipo[]>();
    for (const t of tipos) m.set(t.grupo, [...(m.get(t.grupo) ?? []), t]);
    return [...m.entries()];
  }, [tipos]);

  const cargos = useMemo(() => [...new Set(personas.filter((p) => p.activo && p.cargo).map((p) => p.cargo))].sort(), [personas]);
  const activas = personas.filter((p) => p.activo);
  const elegidas = personas.filter((p) => quienes.has(p.id));

  // Cuántas de las personas elegidas tienen archivo en cada documento.
  const conArchivo = (tipoId: string) => elegidas.filter((p) => p.archivos[tipoId]).length;
  const totalArchivos = elegidas.reduce(
    (s, p) => s + [...elegidos].reduce((x, id) => x + (p.archivos[id] ?? 0), 0) + (anexos ? p.anexos : 0),
    0,
  );
  const sinArchivo = elegidas.filter((p) => [...elegidos].some((id) => !p.archivos[id])).length;

  // Un ejemplo de cómo quedará un archivo, con la primera persona y el primer documento elegidos.
  const ejemplo = (() => {
    const p = elegidas[0];
    const t = tipos.find((x) => elegidos.has(x.id));
    if (!p || !t) return null;
    const persona =
      nombre === "nombre-rut" ? `${p.nombre} - ${p.rut}` : nombre === "nombre" ? p.nombre : nombre === "numero-nombre" ? `${String(p.numero).padStart(2, "0")} - ${p.nombre}` : `${p.rut} - ${p.nombre}`;
    return orden === "trabajador" ? `${persona}/${t.nombre}.pdf` : orden === "plano" ? `${persona} - ${t.nombre}.pdf` : `${t.nombre}/${persona}.pdf`;
  })();

  const alternar = (set: Set<string>, id: string) => {
    const n = new Set(set);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  };

  const q = buscar.trim().toLowerCase();
  const visibles = q ? personas.filter((p) => `${p.nombre} ${p.rut} ${p.cargo}`.toLowerCase().includes(q)) : personas;
  const nada = (elegidos.size === 0 && !anexos) || quienes.size === 0;
  // Si van todas, no se manda la lista: la descarga sin personas = todas, y la dirección queda corta.
  const todas = quienes.size === personas.length;

  return (
    <form
      method="get"
      action={accion}
      onSubmit={() => {
        setBajando(true);
        setTimeout(() => setBajando(false), 8000);
      }}
      className="space-y-4 pb-4"
    >
      {/* 1 · Documentos */}
      <section className={`${TARJETA} p-4 sm:p-5`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-tinta">1 · Documentos</h2>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={CHIP_OFF} onClick={() => (setElegidos(new Set(arranque)), setAnexos(false))}>
              Contrato, RIOSH e IRL
            </button>
            <button type="button" className={CHIP_OFF} onClick={() => (setElegidos(new Set(tipos.map((t) => t.id))), setAnexos(conAnexos))}>
              Todos
            </button>
            <button type="button" className={CHIP_OFF} onClick={() => (setElegidos(new Set()), setAnexos(false))}>
              Ninguno
            </button>
          </div>
        </div>

        <div className="mt-4 space-y-4">
          {grupos.map(([grupo, ts]) => (
            <fieldset key={grupo}>
              <legend className={ETIQUETA}>{grupo}</legend>
              <div className="mt-1.5 grid gap-x-4 sm:grid-cols-2">
                {ts.map((t) => {
                  const n = conArchivo(t.id);
                  return (
                    <label key={t.id} className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-tinta">
                      <input
                        type="checkbox"
                        name="tipo"
                        value={t.id}
                        checked={elegidos.has(t.id)}
                        onChange={() => setElegidos((s) => alternar(s, t.id))}
                        className="h-4 w-4 shrink-0 accent-azul"
                      />
                      <span className="min-w-0 flex-1 truncate">{t.nombre}</span>
                      <span className={`shrink-0 text-[11px] tabular-nums ${n ? "text-gris" : "text-gris-suave"}`}>
                        {n}/{elegidas.length}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}

          {conAnexos && (
            <fieldset>
              <legend className={ETIQUETA}>Otros</legend>
              <label className="mt-1.5 flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-tinta">
                <input type="checkbox" name="anexos" value="1" checked={anexos} onChange={() => setAnexos((a) => !a)} className="h-4 w-4 shrink-0 accent-azul" />
                <span className="flex-1">Anexos SUCAL</span>
                <span className="text-[11px] tabular-nums text-gris">{elegidas.reduce((s, p) => s + p.anexos, 0)} archivos</span>
              </label>
            </fieldset>
          )}
        </div>
      </section>

      {/* 2 · Personas */}
      <section className={`${TARJETA} p-4 sm:p-5`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-tinta">
            2 · Personas <span className="font-normal text-gris">({quienes.size} de {personas.length})</span>
          </h2>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={CHIP_OFF} onClick={() => setQuienes(new Set(activas.map((p) => p.id)))}>
              Activas · {activas.length}
            </button>
            {activas.length < personas.length && (
              <button type="button" className={CHIP_OFF} onClick={() => setQuienes(new Set(personas.map((p) => p.id)))}>
                Con bajas · {personas.length}
              </button>
            )}
            <button type="button" className={CHIP_OFF} onClick={() => setQuienes(new Set())}>
              Ninguna
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <label className="relative flex-1">
            <IconSearch size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gris-suave" />
            <span className="sr-only">Buscar persona</span>
            <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar por nombre, RUT o cargo" className={`${CAMPO_COMPACTO} pl-9`} />
          </label>
          {cargos.length > 1 && (
            <select
              value=""
              onChange={(e) => e.target.value && setQuienes(new Set(activas.filter((p) => p.cargo === e.target.value).map((p) => p.id)))}
              className={`${CAMPO_COMPACTO} sm:w-56`}
              aria-label="Elegir solo un cargo"
            >
              <option value="">Solo un cargo…</option>
              {cargos.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
        </div>

        <ul className="mt-2 max-h-[22rem] divide-y divide-borde overflow-y-auto rounded-lg border border-borde">
          {visibles.map((p) => (
            <li key={p.id}>
              <label className={`flex min-h-11 cursor-pointer items-center gap-2.5 px-3 py-1.5 ${p.activo ? "" : "opacity-60"}`}>
                <input
                  type="checkbox"
                  name={todas ? undefined : "persona"}
                  value={p.id}
                  checked={quienes.has(p.id)}
                  onChange={() => setQuienes((s) => alternar(s, p.id))}
                  className="h-4 w-4 shrink-0 accent-azul"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-tinta">
                    <span className="mr-1.5 text-[11px] tabular-nums text-gris-suave">#{p.numero}</span>
                    {p.nombre}
                    {!p.activo && <span className="ml-2 text-[10px] font-bold uppercase tracking-wide text-gris">Baja</span>}
                  </span>
                  <span className="block truncate text-[11px] text-gris">
                    {p.rut} · {p.cargo || "Sin cargo"}
                  </span>
                </span>
              </label>
            </li>
          ))}
          {visibles.length === 0 && <li className="px-3 py-4 text-center text-sm text-gris">Nadie con esa búsqueda.</li>}
        </ul>
        {/* Las elegidas que la búsqueda esconde igual van en el formulario. */}
        {!todas && [...quienes]
          .filter((id) => !visibles.some((p) => p.id === id))
          .map((id) => (
            <input key={id} type="hidden" name="persona" value={id} />
          ))}
      </section>

      {/* 3 · Orden */}
      <section className={`${TARJETA} grid gap-5 p-4 sm:grid-cols-2 sm:p-5`}>
        <fieldset>
          <legend className="text-sm font-bold text-tinta">3 · Carpetas</legend>
          <div className="mt-2 space-y-0.5">
            {ORDENES.map((o) => (
              <label key={o.valor} className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-tinta">
                <input type="radio" name="orden" value={o.valor} checked={orden === o.valor} onChange={() => setOrden(o.valor)} className="h-4 w-4 accent-azul" />
                {o.titulo}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-sm font-bold text-tinta">Nombre de cada archivo</legend>
          <div className="mt-2 space-y-0.5">
            {NOMBRES.map((n) => (
              <label key={n.valor} className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-tinta">
                <input type="radio" name="nombre" value={n.valor} checked={nombre === n.valor} onChange={() => setNombre(n.valor)} className="h-4 w-4 accent-azul" />
                {n.titulo}
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      {/* Lo que se va a bajar y el botón, pegado abajo. */}
      <div className="oculta-al-escribir sticky bottom-[4.5rem] z-20 flex items-center gap-3 rounded-xl border border-borde bg-superficie/95 px-3.5 py-2.5 shadow-lg backdrop-blur lg:bottom-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold tabular-nums text-tinta">
            {totalArchivos} {totalArchivos === 1 ? "archivo" : "archivos"}
            <span className="font-normal text-gris"> · {quienes.size} {quienes.size === 1 ? "persona" : "personas"}</span>
          </p>
          <p className="truncate text-[11px] text-gris" title={ejemplo ?? undefined}>
            {bajando
              ? "Preparando el ZIP… puede tardar un minuto."
              : ejemplo
                ? `Ej.: ${ejemplo}`
                : sinArchivo
                  ? `${sinArchivo} sin algún documento`
                  : "Elige documentos y personas"}
          </p>
        </div>
        <button
          type="submit"
          disabled={nada || totalArchivos === 0 || bajando}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg bg-azul px-4 text-xs font-bold uppercase tracking-wide text-white transition hover:bg-azul-suave disabled:opacity-50"
        >
          <IconDownload size={16} />
          Descargar ZIP
        </button>
      </div>
    </form>
  );
}
