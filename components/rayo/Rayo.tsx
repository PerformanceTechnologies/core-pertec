"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { IconBoltFilled, IconPin, IconPinFilled, IconSearch, IconX } from "@tabler/icons-react";
import HojaInferior from "@/components/HojaInferior";
import { EVENTO_ABRIR_BUSCADOR } from "@/lib/estilos";
import { CLAVE_FIJADAS, FIJADAS_POR_OMISION, MAX_FIJADAS, accionesDisponibles, contextoDeRuta, type AccionRayo } from "./acciones";

// El rayo: el botón de acción del Core en el celular, al centro de la barra de abajo.
// Tocar abre la hoja de acciones (las de la pantalla en que estás, tus fijadas y todas);
// mantener presionado va directo a tu primera fijada (por omisión, escanear un gasto).

const EVENTO_FIJADAS = "core:rayo-fijadas";
function suscribirFijadas(avisar: () => void) {
  window.addEventListener("storage", avisar);
  window.addEventListener(EVENTO_FIJADAS, avisar);
  return () => {
    window.removeEventListener("storage", avisar);
    window.removeEventListener(EVENTO_FIJADAS, avisar);
  };
}
const leerFijadas = () => localStorage.getItem(CLAVE_FIJADAS);
const leerFijadasServidor = () => null;

export default function Rayo({ appUrls, esAdmin, invitado }: { appUrls: string[]; esAdmin: boolean; invitado: boolean }) {
  const ruta = usePathname();
  const router = useRouter();
  // «Abierta desde» la ruta: se cierra sola al navegar (mismo patrón que el menú de BarraLateral).
  const [abiertaDesde, setAbiertaDesde] = useState<string | null>(null);
  const abierta = abiertaDesde === ruta;
  const [editando, setEditando] = useState(false);
  const [presionando, setPresionando] = useState(false);
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mantuvo = useRef(false);

  const disponibles = useMemo(() => accionesDisponibles(appUrls, { esAdmin, invitado }), [appUrls, esAdmin, invitado]);
  const porId = useMemo(() => new Map(disponibles.map((a) => [a.id, a])), [disponibles]);
  const crudo = useSyncExternalStore(suscribirFijadas, leerFijadas, leerFijadasServidor);
  const fijadas = useMemo(() => {
    let ids = FIJADAS_POR_OMISION;
    try {
      if (crudo) ids = JSON.parse(crudo) as string[];
    } catch {}
    return ids.map((id) => porId.get(id)).filter((a): a is AccionRayo => Boolean(a));
  }, [crudo, porId]);
  const contexto = contextoDeRuta(ruta);
  const delContexto = [
    ...(contexto?.propias ?? []),
    ...(contexto?.ids ?? []).map((id) => porId.get(id)).filter((a): a is AccionRayo => Boolean(a)),
  ];
  const grupos = useMemo(() => {
    const g = new Map<string, AccionRayo[]>();
    for (const a of disponibles) g.set(a.grupo, [...(g.get(a.grupo) ?? []), a]);
    return [...g];
  }, [disponibles]);

  function guardarFijadas(ids: string[]) {
    localStorage.setItem(CLAVE_FIJADAS, JSON.stringify(ids));
    window.dispatchEvent(new Event(EVENTO_FIJADAS));
  }
  function alternarFijada(id: string) {
    const ids = fijadas.map((a) => a.id);
    if (ids.includes(id)) guardarFijadas(ids.filter((x) => x !== id));
    else if (ids.length < MAX_FIJADAS) guardarFijadas([...ids, id]);
  }
  const cerrar = () => {
    setAbiertaDesde(null);
    setEditando(false);
  };
  const soltar = () => {
    if (reloj.current) clearTimeout(reloj.current);
    setPresionando(false);
  };

  if (disponibles.length === 0) return null;

  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-end pb-1">
        <button
          type="button"
          aria-label="Acciones"
          aria-haspopup="dialog"
          aria-expanded={abierta}
          onPointerDown={() => {
            mantuvo.current = false;
            setPresionando(true);
            reloj.current = setTimeout(() => {
              mantuvo.current = true;
              setPresionando(false);
              const atajo = fijadas[0] ?? disponibles[0];
              navigator.vibrate?.(15);
              router.push(atajo.href);
            }, 550);
          }}
          onPointerUp={soltar}
          onPointerLeave={soltar}
          onPointerCancel={soltar}
          onContextMenu={(e) => e.preventDefault()}
          onClick={() => {
            if (mantuvo.current) return;
            if (abierta) cerrar();
            else setAbiertaDesde(ruta);
          }}
          className={`relative -mt-6 grid size-14 select-none place-items-center rounded-full bg-naranjo text-white shadow-[0_10px_24px_-8px_var(--color-naranjo)] ring-4 ring-crema transition duration-200 [-webkit-touch-callout:none] ${
            presionando ? "scale-90" : ""
          }`}
        >
          {/* Se llena mientras se mantiene presionado: avisa que viene el atajo. */}
          <span aria-hidden className={`absolute -inset-1.5 rounded-full border-2 border-naranjo transition-all duration-500 ${presionando ? "scale-100 opacity-100" : "scale-75 opacity-0"}`} />
          {abierta ? <IconX size={26} stroke={2.4} /> : <IconBoltFilled size={26} />}
        </button>
        <span className={`mt-0.5 text-[10.5px] font-semibold ${abierta ? "text-naranjo" : "text-tinta/55"}`}>Acciones</span>
      </div>

      <HojaInferior abierta={abierta} alCerrar={cerrar} etiqueta="Acciones">
        <div className="space-y-6 pb-4">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-naranjo text-white">
              <IconBoltFilled size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-condensed text-xl font-bold uppercase leading-none tracking-wide">Acciones</p>
              <p className="text-xs text-gris">
                Mantén presionado el rayo para ir directo a «{(fijadas[0] ?? disponibles[0]).nombre}»
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditando((e) => !e)}
              className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${editando ? "bg-tinta text-crema" : "bg-tinta/[0.06] text-tinta"}`}
            >
              {editando ? "Listo" : "Editar"}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              cerrar();
              window.dispatchEvent(new Event(EVENTO_ABRIR_BUSCADOR));
            }}
            className="flex h-12 w-full items-center gap-3 rounded-2xl bg-tinta/[0.05] px-4 text-left text-gris"
          >
            <IconSearch size={19} />
            <span className="flex-1">Buscar en el Core o preguntar a los datos</span>
          </button>

          {!editando && delContexto.length > 0 && (
            <section>
              <p className="etiqueta-seccion mb-2">En {contexto!.donde}</p>
              <div className="space-y-2">
                {delContexto.map((a, i) => (
                  <Link
                    key={a.id}
                    href={a.href}
                    onClick={cerrar}
                    className={`flex min-h-14 items-center gap-3 rounded-2xl border px-3 py-2.5 active:scale-[.99] ${i === 0 ? "border-naranjo/40 bg-naranjo/[0.07]" : "border-borde"}`}
                  >
                    <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${a.tono}`}><a.icono size={20} /></span>
                    <span className="min-w-0">
                      <span className="block font-semibold text-tinta">{a.nombre}</span>
                      <span className="block text-xs text-gris">{a.detalle}</span>
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <section>
            <div className="mb-2 flex items-baseline justify-between">
              <p className="etiqueta-seccion">Tus fijadas</p>
              <span className="text-xs text-gris">{fijadas.length} de {MAX_FIJADAS}</span>
            </div>
            {fijadas.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-borde p-4 text-center text-sm text-gris">Fija tus acciones con el chinche de la lista de abajo.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2.5">
                {fijadas.map((a) =>
                  editando ? (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => alternarFijada(a.id)}
                      className="relative flex flex-col items-center gap-2 rounded-2xl border border-dashed border-alerta/50 p-3 pt-4"
                    >
                      <span className="absolute -right-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-alerta text-sm font-bold text-white">−</span>
                      <span className={`grid size-12 place-items-center rounded-2xl ${a.tono}`}><a.icono size={24} /></span>
                      <span className="text-center text-xs font-semibold leading-tight">{a.nombre}</span>
                    </button>
                  ) : (
                    <Link key={a.id} href={a.href} onClick={cerrar} className="flex flex-col items-center gap-2 rounded-2xl border border-borde p-3 pt-4 active:scale-[.97]">
                      <span className={`grid size-12 place-items-center rounded-2xl ${a.tono}`}><a.icono size={24} /></span>
                      <span className="text-center text-xs font-semibold leading-tight text-tinta">{a.nombre}</span>
                    </Link>
                  ),
                )}
              </div>
            )}
          </section>

          <section>
            <p className="etiqueta-seccion mb-2">Todas las acciones</p>
            <div className="space-y-4">
              {grupos.map(([grupo, acciones]) => (
                <div key={grupo}>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gris">{grupo}</p>
                  <div className="divide-y divide-borde rounded-2xl border border-borde">
                    {acciones.map((a) => {
                      const fija = fijadas.some((f) => f.id === a.id);
                      return (
                        <div key={a.id} className="flex min-h-12 items-center gap-3 pl-3">
                          <a.icono size={20} className="shrink-0 text-gris" />
                          <Link href={a.href} onClick={cerrar} className="flex-1 py-3 text-[15px] font-medium text-tinta">
                            {a.nombre}
                          </Link>
                          <button
                            type="button"
                            onClick={() => alternarFijada(a.id)}
                            disabled={!fija && fijadas.length >= MAX_FIJADAS}
                            className={`grid size-12 place-items-center disabled:opacity-30 ${fija ? "text-naranjo" : "text-gris-suave"}`}
                            aria-label={fija ? `Quitar «${a.nombre}» de fijadas` : `Fijar «${a.nombre}»`}
                          >
                            {fija ? <IconPinFilled size={18} /> : <IconPin size={18} />}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </HojaInferior>
    </>
  );
}
