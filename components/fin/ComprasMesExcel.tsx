"use client";

import { useState, useTransition } from "react";
import { IconFileSpreadsheet, IconLoader2, IconMailForward, IconSend } from "@tabler/icons-react";
import { avisar } from "@/components/fin/dialogos";
import { BOTON_SEC, CAMPO } from "@/components/fin/estilos";
import { enviarComprasMesAhoraAction, enviarmeComprasMesAction } from "@/app/(protegido)/gestion-financiera/acciones-config";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const SELECT = `${CAMPO} !min-h-0 !h-9 !py-0`;

/** Elegir mes y año (solo de las listas) y descargar el Excel, o mandarlo ahora a los correos configurados. */
export default function ComprasMesExcel({ hoy, puedeEnviar }: { hoy: string; puedeEnviar: boolean }) {
  const [a, m] = hoy.split("-").map(Number);
  const [mes, setMes] = useState(m === 1 ? 12 : m - 1);
  const [anio, setAnio] = useState(m === 1 ? a - 1 : a);
  const [enviando, iniciar] = useTransition();
  const [aMi, iniciarAMi] = useTransition();
  const anios = Array.from({ length: a - 2024 + 1 }, (_, i) => a - i);
  const enviar = () => {
    const fd = new FormData();
    fd.set("mes", String(mes));
    fd.set("anio", String(anio));
    iniciar(async () => {
      const r = await enviarComprasMesAhoraAction(fd);
      avisar(r.ok ? r.mensaje ?? "Enviado." : r.error, r.ok ? "ok" : "error");
    });
  };
  const enviarme = () => {
    const fd = new FormData();
    fd.set("mes", String(mes));
    fd.set("anio", String(anio));
    iniciarAMi(async () => {
      const r = await enviarmeComprasMesAction(fd);
      avisar(r.ok ? r.mensaje ?? "Enviado." : r.error, r.ok ? "ok" : "error");
    });
  };
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="block"><span className="mb-1 block text-[11px] font-semibold text-gris">Mes</span>
        <select value={mes} onChange={(e) => setMes(Number(e.target.value))} className={SELECT}>{MESES.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select>
      </label>
      <label className="block"><span className="mb-1 block text-[11px] font-semibold text-gris">Año</span>
        <select value={anio} onChange={(e) => setAnio(Number(e.target.value))} className={SELECT}>{anios.map((x) => <option key={x} value={x}>{x}</option>)}</select>
      </label>
      <a href={`/api/finanzas/automatizaciones/compras-mes?anio=${anio}&mes=${mes}`} className={BOTON_SEC}><IconFileSpreadsheet size={14} /> Descargar</a>
      <button type="button" onClick={enviarme} disabled={aMi} className={BOTON_SEC}>
        {aMi ? <IconLoader2 size={14} className="animate-spin" /> : <IconMailForward size={14} />} {aMi ? "Enviando…" : "Enviármelo"}
      </button>
      {puedeEnviar && (
        <button type="button" onClick={enviar} disabled={enviando} className={BOTON_SEC}>
          {enviando ? <IconLoader2 size={14} className="animate-spin" /> : <IconSend size={14} />} {enviando ? "Enviando…" : "Enviar a los correos"}
        </button>
      )}
      <p className="w-full text-[11px] text-gris">Tarda hasta un minuto: la IA escribe la descripción de cada factura.</p>
    </div>
  );
}
