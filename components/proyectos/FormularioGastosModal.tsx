"use client";

import { useRef, useState } from "react";
import type { ArchivoGasto, Objetivo, Proyecto } from "@/lib/proyectos";
import { GASTO_CATEGORIAS, catTags, fmtCLP } from "@/lib/proyectos-utilidades";

interface FilaGasto {
  categoria: string;
  tag: string;
  label: string;
  monto: string;
  archivos: ArchivoGasto[];
  objetivoId: string | null;
}

function FilaGastoRow({
  fila,
  objetivos,
  onChange,
  onRemove,
}: {
  fila: FilaGasto;
  objetivos: Objetivo[];
  onChange: (patch: Partial<FilaGasto>) => void;
  onRemove: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState("");
  const [lightbox, setLightbox] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const tags = catTags(fila.categoria);
  const tagEsPreset = tags.length > 0;
  const archivos = fila.archivos;

  const subirArchivos = async (lista: FileList | null) => {
    if (!lista || lista.length === 0) return;
    setSubiendo(true);
    setError("");
    try {
      const nuevos: ArchivoGasto[] = [];
      for (const archivo of Array.from(lista)) {
        const formData = new FormData();
        formData.append("archivo", archivo);
        const respuesta = await fetch("/api/proyectos/gastos/archivo", { method: "POST", body: formData });
        const cuerpo = await respuesta.json();
        if (!respuesta.ok) throw new Error(cuerpo.error ?? "Error al subir");
        nuevos.push(cuerpo.archivo);
      }
      onChange({ archivos: [...archivos, ...nuevos] });
      setAbierto(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error subiendo archivo");
    } finally {
      setSubiendo(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const quitarArchivo = (i: number) => {
    if (!window.confirm("¿Quitar este archivo de la partida?")) return;
    onChange({ archivos: archivos.filter((_, idx) => idx !== i) });
  };

  return (
    <li className="rounded-lg border border-borde p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <select
          value={fila.categoria}
          onChange={(e) => onChange({ categoria: e.target.value, tag: "" })}
          className="rounded-md border border-borde px-2 py-1.5 text-xs outline-none focus:border-naranjo/50 max-lg:min-h-10 max-lg:w-full"
        >
          <option value="">Categoría…</option>
          {GASTO_CATEGORIAS.map((g) => (
            <option key={g.v} value={g.v}>
              {g.l}
            </option>
          ))}
        </select>
        {objetivos.length > 0 && (
          <select
            value={fila.objetivoId ?? ""}
            onChange={(e) => onChange({ objetivoId: e.target.value || null })}
            title="Objetivo al que pertenece este gasto (opcional)"
            className="max-w-[140px] rounded-md border max-lg:min-h-10 max-lg:w-full max-lg:max-w-none border-borde px-2 py-1.5 text-xs outline-none focus:border-naranjo/50"
          >
            <option value="">Objetivo (opcional)…</option>
            {objetivos.map((o) => (
              <option key={o.id} value={o.id}>
                {o.titulo}
              </option>
            ))}
          </select>
        )}
        {tagEsPreset ? (
          <select
            value={fila.tag}
            onChange={(e) => onChange({ tag: e.target.value })}
            className="rounded-md border border-borde px-2 py-1.5 text-xs outline-none focus:border-naranjo/50 max-lg:min-h-10 max-lg:w-full"
          >
            <option value="">Tag…</option>
            {tags.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        ) : (
          <input
            type="text"
            value={fila.tag}
            onChange={(e) => onChange({ tag: e.target.value })}
            placeholder="Tag (opcional)"
            className="w-28 rounded-md border max-lg:min-h-10 max-lg:w-full border-borde px-2 py-1.5 text-xs outline-none focus:border-naranjo/50"
          />
        )}
        <input
          type="text"
          value={fila.label}
          onChange={(e) => onChange({ label: e.target.value })}
          placeholder="Detalle opcional"
          className="min-w-[120px] flex-1 rounded-md border max-lg:min-h-10 max-lg:w-full max-lg:flex-none border-borde px-2 py-1.5 text-xs outline-none focus:border-naranjo/50"
        />
        <input
          type="number"
          min="0"
          step="1"
          value={fila.monto}
          onChange={(e) => onChange({ monto: e.target.value })}
          placeholder="0"
          className="w-24 rounded-md border max-lg:min-h-10 max-lg:flex-1 border-borde px-2 py-1.5 text-xs outline-none focus:border-naranjo/50"
        />
        <button
          type="button"
          onClick={() => setAbierto((s) => !s)}
          className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs max-lg:min-h-10 max-lg:px-3 ${
            archivos.length > 0 ? "bg-naranjo/10 text-naranjo" : "text-tinta/35"
          } hover:text-naranjo`}
          title="Documentos y fotos de respaldo"
        >
          📎 {archivos.length > 0 && archivos.length}
        </button>
        <button type="button" onClick={onRemove} className="text-tinta/40 hover:text-red-600 max-lg:size-10 max-lg:text-lg">
          ×
        </button>
      </div>

      {abierto && (
        <div className="mt-2 flex flex-wrap gap-2 border-t border-borde pt-2">
          {archivos.map((a, i) => (
            <div
              key={i}
              className="group relative h-16 w-16 flex-none overflow-hidden rounded-md border border-borde"
            >
              {a.tipo.startsWith("image/") ? (
                <img
                  src={a.url}
                  alt={a.nombre}
                  className="h-full w-full cursor-pointer object-cover"
                  onClick={() => setLightbox(a.url)}
                />
              ) : (
                <a
                  href={a.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex h-full w-full flex-col items-center justify-center gap-0.5 bg-crema/60 p-1 text-center text-tinta/60 hover:text-naranjo"
                >
                  <span className="text-lg">📄</span>
                  <span className="line-clamp-2 break-all text-[8px] leading-tight">{a.nombre}</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => quitarArchivo(i)}
                className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/60 text-[10px] text-white opacity-0 group-hover:opacity-100"
              >
                ×
              </button>
            </div>
          ))}
          <label className="flex h-16 w-16 flex-none cursor-pointer flex-col items-center justify-center rounded-md border border-dashed border-borde text-tinta/40 hover:border-naranjo/50 hover:text-naranjo">
            <input
              ref={inputRef}
              type="file"
              multiple
              accept="image/*,.pdf,.doc,.docx,.xls,.xlsx"
              hidden
              disabled={subiendo}
              onChange={(e) => subirArchivos(e.target.files)}
            />
            <span className="text-lg">{subiendo ? "…" : "+"}</span>
            <span className="text-[9px]">archivo</span>
          </label>
        </div>
      )}
      {error && <p className="mt-1 text-[11px] text-red-600">{error}</p>}

      {lightbox && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
          {/* Se cierra solo con la X: un toque fuera de la foto no la bota. */}
          <button
            type="button"
            onClick={() => setLightbox(null)}
            aria-label="Cerrar"
            className="absolute right-3 top-[max(env(safe-area-inset-top),12px)] grid h-11 w-11 place-items-center rounded-full bg-white/15 text-2xl leading-none text-white transition hover:bg-white/25"
          >
            ×
          </button>
          <img src={lightbox} alt="Adjunto" className="max-h-[85vh] max-w-full rounded-lg" />
        </div>
      )}
    </li>
  );
}

export default function FormularioGastosModal({
  proyecto,
  objetivos,
  onClose,
  onGuardado,
}: {
  proyecto: Proyecto;
  objetivos: Objetivo[];
  onClose: () => void;
  onGuardado: () => void;
}) {
  const [presupuesto, setPresupuesto] = useState(
    proyecto.presupuesto_inicial != null ? String(proyecto.presupuesto_inicial) : "",
  );
  const [saldoGlobalAsignado, setSaldoGlobalAsignado] = useState(
    proyecto.saldo_global_asignado != null ? String(proyecto.saldo_global_asignado) : "",
  );
  const [items, setItems] = useState<FilaGasto[]>(
    (proyecto.gastos ?? []).map((g) => ({
      categoria: g.categoria ?? "",
      tag: g.tag ?? "",
      label: g.label ?? "",
      monto: g.monto != null ? String(g.monto) : "",
      archivos: g.archivos ?? [],
      objetivoId: g.objetivo_id ?? null,
    })),
  );
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const actualizarItem = (i: number, patch: Partial<FilaGasto>) =>
    setItems((s) => s.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));
  const quitarItem = (i: number) => setItems((s) => s.filter((_, idx) => idx !== i));
  const agregarItem = () =>
    setItems((s) => [...s, { categoria: "", tag: "", label: "", monto: "", archivos: [], objetivoId: null }]);

  const totalGastado = items.reduce((s, it) => s + (Number(it.monto) || 0), 0);
  const presupNum = Number(presupuesto) || 0;
  const disponible = presupNum - totalGastado;

  const guardar = async () => {
    setError(null);
    setGuardando(true);
    try {
      const respuesta = await fetch(`/api/proyectos/${proyecto.id}/gastos`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          presupuesto_inicial: presupNum,
          saldo_global_asignado: Number(saldoGlobalAsignado) || 0,
          gastos: items.map((it) => ({ ...it, objetivo_id: it.objetivoId })),
        }),
      });
      const cuerpo = await respuesta.json();
      if (!respuesta.ok) throw new Error(cuerpo.error ?? "Error desconocido");
      onGuardado();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No pudimos guardar los gastos.");
      setGuardando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-tinta/40 p-4 max-lg:items-end max-lg:p-0">
      <div
        className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-borde bg-superficie shadow-lg max-lg:max-h-[92dvh] max-lg:rounded-b-none max-lg:pb-[env(safe-area-inset-bottom)]"
      >
        <div className="flex items-start justify-between border-b border-borde px-6 py-4">
          <div>
            <span className="etiqueta-seccion">Configurar gastos</span>
            <h2 className="mt-1 font-condensed text-xl font-bold text-tinta">{proyecto.nombre}</h2>
          </div>
          <button onClick={onClose} className="text-tinta/40 hover:text-tinta max-lg:-my-2 max-lg:-mr-3 max-lg:grid max-lg:size-11 max-lg:place-items-center" aria-label="Cerrar">
            ×
          </button>
        </div>

        <div className="flex flex-col gap-4 px-6 py-5 max-lg:px-4">
          <label>
            <span className="block text-[10px] font-semibold uppercase tracking-[.1em] text-tinta/60">
              Presupuesto inicial (CLP)
            </span>
            <input
              type="number"
              min="0"
              step="1"
              value={presupuesto}
              onChange={(e) => setPresupuesto(e.target.value)}
              placeholder="Ej: 2500000"
              className="mt-1 w-full rounded-lg border border-borde px-3 py-2 text-sm outline-none focus:border-naranjo/50"
            />
          </label>

          <label>
            <span className="block text-[10px] font-semibold uppercase tracking-[.1em] text-tinta/60">
              Saldo global asignado (CLP)
            </span>
            <input
              type="number"
              min="0"
              step="1"
              value={saldoGlobalAsignado}
              onChange={(e) => setSaldoGlobalAsignado(e.target.value)}
              placeholder="Ej: 2000000"
              className="mt-1 w-full rounded-lg border border-borde px-3 py-2 text-sm outline-none focus:border-naranjo/50"
            />
            <span className="mt-1 block text-[11px] text-tinta/45">
              Total que se ha aprobado repartir entre los objetivos — independiente del presupuesto inicial.
            </span>
          </label>

          <div className="flex flex-wrap gap-x-6 gap-y-1 rounded-lg border border-borde bg-crema/60 px-3.5 py-2.5 text-xs">
            <span>
              Gastado <strong className="text-tinta">{fmtCLP(totalGastado)}</strong>
            </span>
            <span>
              Disponible{" "}
              <strong className={disponible < 0 ? "text-red-600" : "text-tinta"}>{fmtCLP(disponible)}</strong>
            </span>
          </div>

          <div>
            <span className="etiqueta-seccion">Partidas de gasto</span>
            <p className="mt-1 text-[11px] text-tinta/50">
              📎 para adjuntar boletas, facturas o fotos de respaldo a una partida.
            </p>
            <ul className="mt-3 flex flex-col gap-2">
              {items.map((it, i) => (
                <FilaGastoRow
                  key={i}
                  fila={it}
                  objetivos={objetivos}
                  onChange={(patch) => actualizarItem(i, patch)}
                  onRemove={() => quitarItem(i)}
                />
              ))}
            </ul>
            <button
              type="button"
              onClick={agregarItem}
              className="mt-3 rounded-lg border border-borde px-3 py-1.5 text-xs font-medium text-tinta/70 hover:border-naranjo/40 hover:text-naranjo max-lg:min-h-11 max-lg:w-full max-lg:text-sm"
            >
              + Agregar gasto
            </button>
          </div>

          {error && <p className="text-sm font-medium text-red-600">{error}</p>}

          <div className="mt-2 flex justify-end gap-2 border-t border-borde pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-borde px-4 py-2 text-sm font-medium text-tinta/70 hover:border-naranjo/40 max-lg:min-h-11 max-lg:flex-1"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={guardar}
              disabled={guardando}
              className="rounded-lg bg-naranjo px-4 py-2 text-sm font-semibold text-white hover:bg-naranjo-suave disabled:opacity-50 max-lg:min-h-11 max-lg:flex-1"
            >
              {guardando ? "Guardando…" : "Guardar"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
