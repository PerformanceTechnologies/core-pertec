"use client";

import { useActionState, useState } from "react";
import { IconCheck, IconFileTypePdf, IconLoader2, IconPencil, IconX } from "@tabler/icons-react";
import { responderCotizacionAction, type EstadoRespuestaCotizacion } from "@/app/cotizacion/[token]/acciones";

const CAMPO = "w-full min-h-11 rounded-xl border border-transparent bg-tinta/[0.05] px-3 py-2 text-sm max-lg:text-base text-tinta placeholder:text-gris-suave transition focus:border-cian/60 focus:bg-superficie focus:outline-none focus:ring-4 focus:ring-cian/15";

/**
 * El formulario del cliente en la página del enlace de la cotización: su nombre, el N° de su orden de compra
 * (opcional), el PDF de esa OC (opcional, solo se guarda al aceptar), un comentario y dos botones: aceptar (pregunta antes) o pedir modificación (exige el comentario).
 */
export default function RespuestaCotizacion({ token, pideOc }: { token: string; pideOc: boolean }) {
  const [estado, accion, enviando] = useActionState<EstadoRespuestaCotizacion, FormData>(responderCotizacionAction.bind(null, token), null);
  const [modo, setModo] = useState<"aceptada" | "modificacion">("aceptada");
  const [pdf, setPdf] = useState<{ nombre: string; error: string | null } | null>(null);

  if (estado?.ok) {
    return (
      <p className="mt-4 flex items-start gap-2 rounded-xl bg-emerald-500/[0.08] px-4 py-3 text-sm font-medium text-tinta">
        <IconCheck size={18} className="mt-px shrink-0 text-ok" />
        {estado.respuesta === "aceptada" ? "¡Listo! Aceptaste la cotización. Ya le avisamos a quien te la envió." : "Listo, enviamos tu solicitud de modificación. Te van a enviar una versión corregida."}
      </p>
    );
  }

  return (
    <form
      action={accion}
      className="mt-4 space-y-3 max-lg:space-y-4"
      onSubmit={(e) => {
        // El botón que se apretó (su name/value «respuesta» viaja en el formulario): el estado de React aún no se actualizó.
        const elegido = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value;
        if (elegido === "modificacion" && !String(new FormData(e.currentTarget).get("comentario") ?? "").trim()) {
          e.preventDefault();
          setModo("modificacion");
          return;
        }
        if (pdf?.error) {
          e.preventDefault();
          return;
        }
        if (elegido !== "modificacion" && !window.confirm("¿Aceptas la cotización tal como está?")) e.preventDefault();
      }}
    >
      <div className="grid gap-3 lg:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-tinta/75">Tu nombre *</span>
          <input name="nombre" required maxLength={120} autoComplete="name" placeholder="Nombre y apellido" className={CAMPO} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-tinta/75">N° de tu orden de compra {pideOc ? "(si ya la tienes)" : "(opcional)"}</span>
          <input name="oc" maxLength={60} placeholder="Ej.: 4500123456" className={CAMPO} />
        </label>
      </div>
      <div>
        <span className="mb-1 block text-xs font-semibold text-tinta/75">PDF de tu orden de compra (opcional)</span>
        <label className={`${CAMPO} flex cursor-pointer items-center gap-2`}>
          <IconFileTypePdf size={18} className="shrink-0 text-naranjo" />
          <span className={`min-w-0 flex-1 truncate ${pdf ? "text-tinta" : "text-gris-suave"}`}>{pdf ? pdf.nombre : "Adjuntar PDF (hasta 4 MB)"}</span>
          {pdf && (
            <button
              type="button"
              aria-label="Quitar el PDF"
              onClick={(e) => {
                e.preventDefault();
                const input = e.currentTarget.closest("label")?.querySelector("input");
                if (input) input.value = "";
                setPdf(null);
              }}
              className="shrink-0 rounded-full p-0.5 text-gris hover:text-tinta max-lg:-my-2 max-lg:grid max-lg:size-11 max-lg:place-items-center"
            >
              <IconX size={15} />
            </button>
          )}
          <input
            type="file"
            name="ocPdf"
            accept="application/pdf,.pdf"
            className="sr-only"
            onChange={(e) => {
              const f = e.currentTarget.files?.[0];
              if (!f) return setPdf(null);
              const error = !/\.pdf$/i.test(f.name) && f.type !== "application/pdf" ? "Tiene que ser un PDF." : f.size > 4 * 1024 * 1024 ? "Pesa más de 4 MB: envía uno más liviano." : null;
              setPdf({ nombre: f.name, error });
            }}
          />
        </label>
        {pdf?.error ? <p role="alert" className="mt-1 text-xs font-medium text-alerta">{pdf.error}</p> : <p className="mt-1 text-xs text-gris">Se guarda solo si aceptas la cotización.</p>}
      </div>
      <label className="block">
        <span className="mb-1 block text-xs font-semibold text-tinta/75">{modo === "modificacion" ? "¿Qué hay que modificar? *" : "Comentario (opcional)"}</span>
        <textarea
          name="comentario"
          maxLength={2000}
          rows={modo === "modificacion" ? 4 : 2}
          placeholder={modo === "modificacion" ? "Ej.: necesitamos el arriendo por 3 meses; el valor del flete debe incluir la vuelta." : "Ej.: coordinemos el inicio para el lunes."}
          className={`${CAMPO} resize-y`}
        />
      </label>
      {modo === "modificacion" && <p className="text-xs text-gris">Escribe qué hay que modificar y vuelve a apretar «Pedir modificación».</p>}
      {estado?.error && <p role="alert" className="text-sm font-medium text-alerta">{estado.error}</p>}
      <div className="flex flex-wrap gap-2 max-lg:flex-col max-lg:gap-2.5 max-lg:pt-1">
        <button
          type="submit"
          name="respuesta"
          value="aceptada"
          onClick={() => setModo("aceptada")}
          disabled={enviando}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-naranjo px-6 max-lg:min-h-12 max-lg:w-full max-lg:rounded-xl max-lg:text-[15px] text-sm font-semibold text-white shadow-sm transition hover:bg-naranjo-suave disabled:opacity-60"
        >
          {enviando && modo === "aceptada" ? <IconLoader2 size={16} className="animate-spin" /> : <IconCheck size={16} />} Aceptar cotización
        </button>
        <button
          type="submit"
          name="respuesta"
          value="modificacion"
          onClick={() => setModo("modificacion")}
          disabled={enviando}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-tinta/[0.06] px-5 max-lg:min-h-12 max-lg:w-full max-lg:rounded-xl max-lg:text-[15px] text-sm font-semibold text-tinta transition hover:bg-tinta/[0.1] disabled:opacity-60"
        >
          {enviando && modo === "modificacion" ? <IconLoader2 size={16} className="animate-spin" /> : <IconPencil size={16} />} Pedir modificación
        </button>
      </div>
    </form>
  );
}
