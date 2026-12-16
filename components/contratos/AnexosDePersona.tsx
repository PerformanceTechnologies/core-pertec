"use client";

import { useRef, useState, useTransition } from "react";
import { IconExternalLink, IconPencil, IconTrash, IconUpload } from "@tabler/icons-react";
import RuedaCarga from "./RuedaCarga";
import { usePuede } from "./PermisosDelUsuario";
import { BOTON_PRIMARIO, CAMPO, TARJETA } from "@/lib/contratos/estilos";
import { subirPorTrozos } from "@/lib/contratos/subida-por-trozos";
import { mensajeDeError } from "@/lib/contratos/errores-cliente";
import { fechaCorta, type EstadoForm } from "@/lib/contratos/acreditacion-modelo";

export interface AnexoVista {
  id: string;
  nombre: string;
  url: string;
  subidoPorNombre: string | null;
  subidoEn: string;
}

interface Acciones {
  prepararSubida: (personaId: string, nombre: string, nombreOriginal: string) => Promise<{ url: string; error?: undefined } | { url?: undefined; error: string }>;
  registrarSubida: (personaId: string, nombre: string, itemId: string) => Promise<EstadoForm>;
  renombrar: (personaId: string, anexoId: string, nombre: string) => Promise<EstadoForm>;
  eliminar: (personaId: string, anexoId: string) => Promise<EstadoForm>;
}

/**
 * Anexos SUCAL de una persona: se escribe el nombre, se elige el archivo y queda en la subcarpeta
 * «Anexos SUCAL» de su carpeta en SharePoint, separado del contrato, con ese nombre. La lista muestra el nombre que se le puso, quién lo subió y cuándo.
 */
export default function AnexosDePersona({ personaId, anexos, acciones }: { personaId: string; anexos: AnexoVista[]; acciones: Acciones }) {
  const puedeCrear = usePuede("crear");
  const puedeEditar = usePuede("editar");
  const entrada = useRef<HTMLInputElement>(null);
  const [nombre, setNombre] = useState("");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [avance, setAvance] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState<{ id: string; nombre: string } | null>(null);
  const [pendiente, iniciar] = useTransition();
  const ocupado = pendiente || avance !== null;

  async function subir() {
    if (!archivo || !nombre.trim()) return;
    setError(null);
    setAvance(0);
    try {
      const preparada = await acciones.prepararSubida(personaId, nombre, archivo.name);
      if (!preparada.url) return setError(preparada.error ?? "No se pudo preparar la subida.");
      const creado = await subirPorTrozos(preparada.url, archivo, setAvance);
      const registro = await acciones.registrarSubida(personaId, nombre, creado.id);
      if (registro.error) return setError(registro.error);
      setNombre("");
      setArchivo(null);
      if (entrada.current) entrada.current.value = "";
    } catch (e) {
      setError(mensajeDeError(e, "No se pudo subir el archivo."));
    } finally {
      setAvance(null);
    }
  }

  function correr(tarea: () => Promise<EstadoForm>) {
    setError(null);
    iniciar(async () => {
      try {
        const r = await tarea();
        if (r.error) setError(r.error);
        else setEditando(null);
      } catch (e) {
        setError(mensajeDeError(e, "No se pudo guardar."));
      }
    });
  }

  return (
    <div className="space-y-4">
      {puedeCrear && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void subir();
          }}
          className={`${TARJETA} flex flex-wrap items-end gap-3 p-4`}
        >
          <label className="block min-w-[14rem] flex-1">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gris">Nombre del anexo</span>
            <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={120} required placeholder="Ej.: Anexo de turno diciembre" className={CAMPO} disabled={ocupado} />
          </label>
          <label className="block min-w-[14rem] flex-1">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gris">Archivo</span>
            <input ref={entrada} type="file" required onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} className="block w-full text-sm text-tinta file:mr-3 file:rounded-lg file:border file:border-borde file:bg-fondo file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-azul" disabled={ocupado} />
          </label>
          <button type="submit" disabled={ocupado || !archivo || !nombre.trim()} className={`${BOTON_PRIMARIO} inline-flex items-center gap-1.5`}>
            {avance !== null ? <RuedaCarga /> : <IconUpload size={15} />}
            {avance !== null ? `Subiendo ${avance} %` : "Subir"}
          </button>
        </form>
      )}

      {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

      {anexos.length === 0 ? (
        <p className="rounded-xl border border-borde bg-superficie p-6 text-center text-sm text-gris">Todavía no hay anexos.</p>
      ) : (
        <ul className={`${TARJETA} divide-y divide-borde`}>
          {anexos.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              {editando?.id === a.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    correr(() => acciones.renombrar(personaId, a.id, editando.nombre));
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2"
                >
                  <input autoFocus value={editando.nombre} onChange={(e) => setEditando({ id: a.id, nombre: e.target.value })} maxLength={120} className={CAMPO} />
                  <button type="submit" disabled={pendiente} className="text-xs font-bold uppercase tracking-wide text-azul">Guardar</button>
                  <button type="button" onClick={() => setEditando(null)} className="text-xs font-bold uppercase tracking-wide text-gris">Cancelar</button>
                </form>
              ) : (
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-tinta">{a.nombre}</p>
                  <p className="text-xs text-gris">
                    {a.subidoPorNombre ? `${a.subidoPorNombre} · ` : ""}
                    {fechaCorta(a.subidoEn.slice(0, 10))}
                  </p>
                </div>
              )}
              {editando?.id !== a.id && (
                <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-wide">
                  <a href={a.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-azul hover:underline">
                    Ver <IconExternalLink size={12} />
                  </a>
                  {puedeEditar && (
                    <>
                      <button type="button" onClick={() => setEditando({ id: a.id, nombre: a.nombre })} disabled={ocupado} className="inline-flex items-center gap-1 text-gris hover:text-azul">
                        <IconPencil size={13} /> Renombrar
                      </button>
                      <button
                        type="button"
                        disabled={ocupado}
                        onClick={() => {
                          if (window.confirm(`¿Eliminar «${a.nombre}»?\n\nTambién se elimina en SharePoint: va a la papelera del sitio, de donde se puede restaurar.`)) {
                            correr(() => acciones.eliminar(personaId, a.id));
                          }
                        }}
                        className="inline-flex items-center gap-1 text-gris hover:text-red-700"
                      >
                        <IconTrash size={13} /> Eliminar
                      </button>
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
