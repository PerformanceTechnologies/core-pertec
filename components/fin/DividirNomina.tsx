"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconLoader2 } from "@tabler/icons-react";
import { datosDivisionAction, guardarDivisionAction } from "@/app/(protegido)/gestion-financiera/acciones-tesoreria";
import type { DatosDivision, LineaDividible } from "@/lib/fin/dividir";
import { clp, fechaCl } from "@/lib/fin/reglas";
import type { OpcionCategoria, OpcionSubcategoria } from "./SelectorClasificacion";
import { BOTON, BOTON_SEC } from "./ui";

interface Ref {
  id: string;
  nombre: string;
}

interface Fila {
  /** «categoría|subcategoría»; vacío = queda sin clasificar. */
  clase: string;
  proyectoId: string;
  /** Vacío = no ligar; «exacta» = la que calza; el id de la factura elegida; o «f:id» si la cobra un factoring. */
  factura: string;
}

const CAMPO_C =
  "min-h-9 w-full min-w-0 rounded-lg border border-transparent bg-tinta/[0.05] px-2.5 py-1.5 text-[13px] text-tinta transition hover:bg-tinta/[0.07] focus:border-cian/60 focus:bg-superficie focus:outline-none focus:ring-2 focus:ring-cian/15";

/**
 * Dividir un cargo de nómina: a cada pago se le pone su categoría y proyecto, y al de un proveedor se le puede ligar su
 * factura. Lo que se deje en blanco sigue «por aclarar». Viene elegido solo lo que calza exacto con una factura.
 * Si quien cobra es un factoring, se elige la factura del proveedor que se la cedió: el pago queda en esa factura y anota el factoring.
 */
export default function DividirNomina({
  movimientoId, categorias, subcategorias, proyectos, proyectoGeneralId, alCerrar,
}: {
  movimientoId: string;
  categorias: OpcionCategoria[];
  subcategorias: OpcionSubcategoria[];
  proyectos: Ref[];
  proyectoGeneralId: string | null;
  alCerrar: () => void;
}) {
  const router = useRouter();
  const [datos, setDatos] = useState<DatosDivision | null>(null);
  const [filas, setFilas] = useState<Record<string, Fila>>({});
  const [todas, setTodas] = useState<Fila>({ clase: "", proyectoId: proyectoGeneralId ?? "", factura: "" });
  const [respaldo, setRespaldo] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [pendiente, iniciar] = useTransition();

  useEffect(() => {
    let vigente = true;
    datosDivisionAction(movimientoId).then((r) => {
      if (!vigente) return;
      if (!r.ok) return setError(r.error);
      const proveedores = subcategorias.find((s) => s.nombre === "Proveedores / Subcontratos");
      setDatos(r.datos);
      setRespaldo(r.datos.tieneRespaldo);
      setFilas(Object.fromEntries(r.datos.lineas.map((l): [string, Fila] => {
        const sugerida = l.exacta && proveedores ? `${proveedores.categoriaId}|${proveedores.id}` : "";
        const clase = l.parte ? `${l.parte.categoriaId}|${l.parte.subcategoriaId ?? ""}` : sugerida;
        return [l.idLinea, { clase, proyectoId: l.parte ? l.parte.proyectoId ?? "" : clase ? proyectoGeneralId ?? "" : "", factura: l.exacta ? "exacta" : "" }];
      })));
    });
    return () => {
      vigente = false;
    };
  }, [movimientoId, version, subcategorias, proyectoGeneralId]);

  if (error && !datos) return <p className="rounded-xl bg-rose-500/[0.08] px-3 py-3 text-[13px] font-medium text-alerta">{error}</p>;
  if (!datos) return <p className="flex items-center justify-center gap-2 py-10 text-[13px] text-gris"><IconLoader2 size={16} className="animate-spin" /> Leyendo la nómina…</p>;

  const clases = categorias.filter((c) => c.sentido !== "ingreso");
  const opciones = (
    <>
      <option value="">— Sin clasificar</option>
      {clases.map((c) => {
        const subs = subcategorias.filter((s) => s.categoriaId === c.id);
        return subs.length === 0 ? (
          <option key={c.id} value={`${c.id}|`}>{c.nombre}</option>
        ) : (
          <optgroup key={c.id} label={c.nombre}>
            {subs.map((s) => <option key={s.id} value={`${c.id}|${s.id}`}>{s.nombre}</option>)}
          </optgroup>
        );
      })}
    </>
  );
  const opcionesProyecto = (
    <>
      <option value="">— Sin proyecto</option>
      {proyectos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
    </>
  );
  const cambiar = (id: string, cambio: Partial<Fila>) =>
    setFilas((f) => {
      const nueva = { ...f[id], ...cambio };
      // Al elegir la categoría, el proyecto parte en el General (se puede cambiar).
      if (cambio.clase && !nueva.proyectoId) nueva.proyectoId = proyectoGeneralId ?? "";
      return { ...f, [id]: nueva };
    });

  const clasificadas = datos.lineas.filter((l) => filas[l.idLinea]?.clase);
  const sinClasificar = datos.lineas.filter((l) => !filas[l.idLinea]?.clase);
  const suma = clasificadas.reduce((s, l) => s + l.monto, 0);
  const yaDividido = datos.lineas.some((l) => l.parte);
  // Si es un factoring, la misma factura suele venir pagada en varias transferencias: se pone en todas las que alcance.
  const elegirFactura = (l: LineaDividible, factura: string) => {
    const proveedores = subcategorias.find((s) => s.nombre === "Proveedores / Subcontratos");
    const doc = factura.startsWith("f:") ? datos.cedibles.find((d) => `f:${d.id}` === factura) : undefined;
    setFilas((actual) => {
      const nuevas = { ...actual };
      const poner = (id: string) => {
        const clase = nuevas[id].clase || (doc && proveedores ? `${proveedores.categoriaId}|${proveedores.id}` : "");
        nuevas[id] = { ...nuevas[id], factura, clase, proyectoId: nuevas[id].proyectoId || (clase ? proyectoGeneralId ?? "" : "") };
      };
      poner(l.idLinea);
      if (doc) {
        let usado = datos.lineas.reduce((s, x) => s + (x.idLinea === l.idLinea || nuevas[x.idLinea]?.factura === factura ? x.monto : 0), 0);
        for (const x of datos.lineas) {
          const libre = x.idLinea !== l.idLinea && x.rutEmpresa === l.rutEmpresa && !x.pago && !x.exacta && !nuevas[x.idLinea]?.factura;
          if (libre && usado + x.monto <= doc.pendiente) {
            poner(x.idLinea);
            usado += x.monto;
          }
        }
      }
      return nuevas;
    });
  };
  /** Las facturas de otro proveedor que este pago puede estar cubriendo; primero la que suma justo lo de todos sus pagos. */
  const cedidasPara = (l: LineaDividible) => {
    if (!l.rutEmpresa || l.exacta || l.pago) return [];
    const suyas = datos.lineas.filter((x) => x.rutEmpresa === l.rutEmpresa && !x.pago);
    const suma = suyas.reduce((s, x) => s + x.monto, 0);
    const puntos = (p: number) => (p === suma ? 2 : p === l.monto ? 1 : 0);
    return datos.cedibles
      .filter((d) => d.rut !== l.rutEmpresa && d.pendiente >= l.monto)
      .sort((a, b) => puntos(b.pendiente) - puntos(a.pendiente))
      .map((d) => ({ ...d, nota: d.pendiente !== suma ? "" : suyas.length > 1 ? ` · suma justo sus ${suyas.length} pagos` : " · mismo monto" }));
  };

  // Cuántas veces aparece cada persona sin nombre, para poder referirse a ellas.
  const personas = datos.lineas.filter((l) => !l.nombre).map((l) => l.idLinea);
  const nombreDe = (l: LineaDividible) => l.nombre ?? `Persona ${personas.indexOf(l.idLinea) + 1}`;

  const guardar = () => {
    setError(null);
    setAviso(null);
    iniciar(async () => {
      const r = await guardarDivisionAction(
        movimientoId,
        clasificadas.map((l) => {
          const f = filas[l.idLinea];
          const [categoriaId, subcategoriaId] = f.clase.split("|");
          const factoring = f.factura.startsWith("f:");
          return {
            idLinea: l.idLinea, categoriaId, subcategoriaId: subcategoriaId || null, proyectoId: f.proyectoId || null,
            ligar: !l.pago && f.factura !== "", factoring, ...(f.factura && f.factura !== "exacta" ? { documentoIds: [f.factura.replace(/^f:/, "")] } : {}),
          };
        }),
        respaldo,
      );
      if (!r.ok) return setError(r.error);
      router.refresh();
      // Si algo no se pudo ligar, se muestra acá con los datos de nuevo; si no, se cierra.
      if (r.mensaje?.includes("no se ligaron")) {
        setAviso(r.mensaje);
        setVersion((v) => v + 1);
      } else alCerrar();
    });
  };

  return (
    <div className="space-y-3 text-sm">
      <p className="text-[12.5px] text-gris">
        Nómina {datos.idNomina}. Lo que dejes sin clasificar sigue «por aclarar». De las personas que no son proveedores solo se muestra el monto.
      </p>

      {sinClasificar.length > 1 && (
        <div className="grid gap-2 rounded-xl bg-tinta/[0.04] p-2.5 sm:grid-cols-[1fr_12rem_auto]">
          <select aria-label="Categoría para las que faltan" value={todas.clase} onChange={(e) => setTodas({ ...todas, clase: e.target.value })} className={CAMPO_C}>{opciones}</select>
          <select aria-label="Proyecto para las que faltan" value={todas.proyectoId} onChange={(e) => setTodas({ ...todas, proyectoId: e.target.value })} className={CAMPO_C}>{opcionesProyecto}</select>
          <button type="button" disabled={!todas.clase} onClick={() => sinClasificar.forEach((l) => cambiar(l.idLinea, { clase: todas.clase, proyectoId: todas.proyectoId }))} className={BOTON_SEC}>
            Poner a las {sinClasificar.length} que faltan
          </button>
        </div>
      )}

      <ul className="max-h-[50dvh] divide-y divide-borde overflow-y-auto overscroll-contain rounded-xl border border-borde">
        {datos.lineas.map((l) => {
          const f = filas[l.idLinea];
          if (!f) return null;
          const cedidas = cedidasPara(l);
          const cedida = f.factura.startsWith("f:") ? cedidas.find((d) => `f:${d.id}` === f.factura) : undefined;
          return (
            <li key={l.idLinea} className="space-y-1.5 px-3 py-2">
              <div className="flex items-baseline gap-x-2">
                <span className="min-w-0 flex-1 break-words text-[13px] font-semibold text-tinta">{nombreDe(l)}</span>
                <span className="text-[13px] font-bold tabular-nums text-tinta">{clp(l.monto)}</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-[1fr_12rem]">
                <select aria-label={`Categoría de ${nombreDe(l)}, ${clp(l.monto)}`} value={f.clase} onChange={(e) => cambiar(l.idLinea, { clase: e.target.value })} className={CAMPO_C}>{opciones}</select>
                <select aria-label={`Proyecto de ${nombreDe(l)}, ${clp(l.monto)}`} value={f.proyectoId} onChange={(e) => cambiar(l.idLinea, { proyectoId: e.target.value })} disabled={!f.clase} className={`${CAMPO_C} disabled:opacity-50`}>{opcionesProyecto}</select>
              </div>
              {l.pago ? (
                <p className="text-[11.5px] text-ok">{l.porFactoring ? "Factoring: factura" : "Factura"} ligada con {l.pago}.</p>
              ) : l.exacta ? (
                <label className="flex items-center gap-1.5 text-[12px] text-tinta">
                  <input type="checkbox" checked={f.factura === "exacta"} disabled={!f.clase} onChange={(e) => cambiar(l.idLinea, { factura: e.target.checked ? "exacta" : "" })} />
                  Ligar {l.exacta} (calza exacto)
                </label>
              ) : l.candidatas.length > 0 || cedidas.length > 0 ? (
                <select aria-label={`Factura que paga ${nombreDe(l)}, ${clp(l.monto)}`} value={f.factura} onChange={(e) => elegirFactura(l, e.target.value)} className={CAMPO_C}>
                  <option value="">Sin ligar factura</option>
                  {l.candidatas.map((c) => <option key={c.id} value={c.id}>Abona {c.etiqueta} · {fechaCl(c.fechaEmision)} · debe {clp(c.pendiente)}</option>)}
                  {cedidas.length > 0 && (
                    <optgroup label="Es factoring: factura que le cedió otro proveedor">
                      {cedidas.map((d) => <option key={d.id} value={`f:${d.id}`}>Factoring · {d.proveedor} · {d.etiqueta} · debe {clp(d.pendiente)}{d.nota}</option>)}
                    </optgroup>
                  )}
                </select>
              ) : null}
              {cedida && <p className="text-[11.5px] text-gris">Queda como pago de la factura de {cedida.proveedor}, anotando que fue factoring con {l.nombre}.</p>}
            </li>
          );
        })}
      </ul>

      {aviso && <p role="status" className="rounded-lg bg-amber-500/[0.1] px-2.5 py-1.5 text-[12.5px] font-medium text-aviso">{aviso}</p>}
      {error && <p role="alert" className="rounded-lg bg-rose-500/[0.08] px-2.5 py-1.5 text-[12.5px] font-medium text-alerta">{error}</p>}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 text-[12.5px] text-tinta">
          Clasificado <strong className="tabular-nums">{clp(suma)}</strong> de <span className="tabular-nums">{clp(datos.total)}</span>
          {datos.total - suma > 0 && <span className="text-aviso"> · falta {clp(datos.total - suma)}</span>}
        </p>
        <label className="flex items-center gap-1.5 text-[13px] text-tinta">
          <input type="checkbox" checked={respaldo} onChange={(e) => setRespaldo(e.target.checked)} /> Tiene respaldo
        </label>
        <button type="button" onClick={guardar} disabled={pendiente || (clasificadas.length === 0 && !yaDividido)} className={BOTON}>
          {pendiente && <IconLoader2 size={14} className="animate-spin" />} Guardar división
        </button>
      </div>
    </div>
  );
}
