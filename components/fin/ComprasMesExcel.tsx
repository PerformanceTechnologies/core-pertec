"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconCheck, IconFileSpreadsheet, IconLoader2, IconMailForward, IconSend } from "@tabler/icons-react";
import { avisar } from "@/components/fin/dialogos";
import { BOTON, BOTON_SEC, CAMPO } from "@/components/fin/estilos";
import { enviarComprasMesAhoraAction, enviarmeComprasMesAction, guardarComprasMesAction } from "@/app/(protegido)/gestion-financiera/acciones-config";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const SELECT = `${CAMPO} !min-h-0 !h-9 !py-0 max-lg:!h-11`;
const ETIQUETA = "mb-1 block text-[11px] font-semibold text-gris";

export interface ConfigVista {
  activo: boolean;
  dia: number;
  correos: string[];
  ultimo: string | null;
}

/**
 * Todo el Excel de compras en una tarjeta: los correos, el envío automático (día del mes) y, con el mes y año elegidos
 * en listas, descargarlo, enviarlo ya a los correos escritos o enviármelo.
 */
export default function ComprasMesExcel({ hoy, config, esAdmin }: { hoy: string; config: ConfigVista; esAdmin: boolean }) {
  const router = useRouter();
  const [a, m] = hoy.split("-").map(Number);
  const [mes, setMes] = useState(m === 1 ? 12 : m - 1);
  const [anio, setAnio] = useState(m === 1 ? a - 1 : a);
  const [correos, setCorreos] = useState(config.correos.join(", "));
  const [activo, setActivo] = useState(config.activo);
  const [dia, setDia] = useState(config.dia);
  const [ocupado, setOcupado] = useState<"guardar" | "enviar" | "yo" | null>(null);
  const [, iniciar] = useTransition();
  const anios = Array.from({ length: a - 2024 + 1 }, (_, i) => a - i);

  const correr = (que: "guardar" | "enviar" | "yo") => {
    const fd = new FormData();
    fd.set("mes", String(mes));
    fd.set("anio", String(anio));
    fd.set("correos", correos);
    fd.set("dia", String(dia));
    if (activo) fd.set("activo", "on");
    setOcupado(que);
    iniciar(async () => {
      const r = que === "guardar" ? await guardarComprasMesAction(fd) : que === "enviar" ? await enviarComprasMesAhoraAction(fd) : await enviarmeComprasMesAction(fd);
      setOcupado(null);
      if (!r.ok) return avisar(r.error, "error");
      avisar(("mensaje" in r && typeof r.mensaje === "string" && r.mensaje) || "Guardado.", "ok");
      if (que === "guardar") router.refresh();
    });
  };
  const girando = (que: typeof ocupado) => ocupado === que;

  return (
    <div className="space-y-5">
      {/* Correos y envío automático */}
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
        <label className="block">
          <span className={ETIQUETA}>Correos</span>
          <input value={correos} onChange={(e) => setCorreos(e.target.value)} disabled={!esAdmin} className={CAMPO} placeholder="contabilidad@pertec.cl, contador@ejemplo.cl" />
          <span className="mt-1 block text-[11px] text-gris max-lg:hidden">Separados por coma. Pueden ser de fuera de PERTEC (p. ej. el contador).</span>
        </label>
        <label className="block">
          <span className={ETIQUETA}>Día del mes</span>
          <select value={dia} onChange={(e) => setDia(Number(e.target.value))} disabled={!esAdmin} className={CAMPO}>{Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}</option>)}</select>
        </label>
      </div>
      {esAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm text-tinta">
            <input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
            Enviar automáticamente cada mes, el día {dia} (el Excel del mes anterior; si el día de este mes ya pasó, parte el próximo)
          </label>
          <button type="button" onClick={() => correr("guardar")} disabled={ocupado !== null} className={`${BOTON} !min-h-0 !h-9 max-lg:!h-11 max-lg:w-full`}>
            {girando("guardar") ? <IconLoader2 size={14} className="animate-spin" /> : <IconCheck size={14} />} Guardar
          </button>
        </div>
      )}
      {config.ultimo && <p className="text-[11px] text-gris">Último envío automático: {config.ultimo.split("-").reverse().join("-")}.</p>}

      {/* Enviar o descargar ahora */}
      <div className="border-t border-borde pt-4">
        <p className="mb-2.5 text-[11px] font-bold uppercase tracking-[0.14em] text-naranjo">Enviar ahora</p>
        {/* Celular: mes y año lado a lado; los botones a lo ancho, con alto táctil. */}
        <div className="flex flex-wrap items-end gap-3 max-lg:grid max-lg:grid-cols-2">
          <label className="block"><span className={ETIQUETA}>Mes</span>
            <select value={mes} onChange={(e) => setMes(Number(e.target.value))} className={SELECT}>{MESES.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select>
          </label>
          <label className="block"><span className={ETIQUETA}>Año</span>
            <select value={anio} onChange={(e) => setAnio(Number(e.target.value))} className={SELECT}>{anios.map((x) => <option key={x} value={x}>{x}</option>)}</select>
          </label>
          {esAdmin && (
            <button type="button" onClick={() => correr("enviar")} disabled={ocupado !== null || !correos.trim()} title={correos.trim() ? undefined : "Escribe los correos arriba"} className={`${BOTON} !min-h-0 !h-9 max-lg:col-span-2 max-lg:!h-11`}>
              {girando("enviar") ? <IconLoader2 size={14} className="animate-spin" /> : <IconSend size={14} />} {girando("enviar") ? "Enviando…" : "Enviar a los correos"}
            </button>
          )}
          <button type="button" onClick={() => correr("yo")} disabled={ocupado !== null} className={`${BOTON_SEC} max-lg:min-h-11`}>
            {girando("yo") ? <IconLoader2 size={14} className="animate-spin" /> : <IconMailForward size={14} />} {girando("yo") ? "Enviando…" : "Enviármelo"}
          </button>
          <a href={`/api/finanzas/automatizaciones/compras-mes?anio=${anio}&mes=${mes}`} className={`${BOTON_SEC} max-lg:min-h-11`}><IconFileSpreadsheet size={14} /> Descargar</a>
        </div>
        <p className="mt-2 text-[11px] text-gris">Tarda hasta un minuto: la IA escribe la descripción de cada factura.</p>
      </div>
    </div>
  );
}
