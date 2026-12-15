"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { IconAlertTriangle, IconFileTypePdf, IconFileTypeXml, IconLoader2, IconMail, IconPaperclip, IconSend, IconTrash, IconUserPlus } from "@tabler/icons-react";
import VentanaModal from "@/components/inventario/VentanaModal";
import RemitenteCorreo from "@/components/correo/RemitenteCorreo";
import EnviosAnteriores, { NotaCopiasAnteriores } from "@/components/correo/EnviosAnteriores";
import { IconoTile } from "@/components/contactos/Visual";
import { BOTON_SEC, CAMPO, Campo } from "@/components/fin/ui";
import { BOTON as BOTON_PRIMARIO } from "@/components/fin/estilos";
import { avisar, BOTON_VENTANA, BOTON_VENTANA_SUAVE } from "@/components/fin/dialogos";
import type { PreparacionEnvioDte } from "@/lib/fin/dte/envio-correo";

/** Qué documento se envía: el recién emitido (su emisión) o una fila de la lista de Emitidos (su archivo). */
export type FuenteEnvio = { emision: string; archivo?: undefined } | { archivo: string; emision?: undefined };

const MAX_EXTRAS = 5;
const MAX_TOTAL_MB = 20;
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(n < 1024 * 1024 ? 2 : 1).replace(".", ",")} MB`;
const parametros = (f: FuenteEnvio) => (f.emision ? `emision=${f.emision}` : `archivo=${f.archivo}`);

/**
 * «Enviar al cliente»: el correo del cliente (el DTE de su contacto) ya viene puesto; eliges PDF y/o XML, agregas otros
 * archivos y copias, ajustas el mensaje y sale desde tu Outlook con tu firma. Queda anotado en el historial del documento.
 */
function Ventana({ fuente, abierta, alCerrar }: { fuente: FuenteEnvio; abierta: boolean; alCerrar: () => void }) {
  return (
    <VentanaModal abierta={abierta} alCerrar={alCerrar} titulo="Enviar documento al cliente" descripcion="Sale desde tu correo, con tu firma." ancho="max-w-2xl" variante="hoja" completaEnMovil icono={<IconoTile Icono={IconMail} tono="marca" />}>
      <Contenido fuente={fuente} alCerrar={alCerrar} />
    </VentanaModal>
  );
}

function Contenido({ fuente, alCerrar }: { fuente: FuenteEnvio; alCerrar: () => void }) {
  const router = useRouter();
  const [prep, setPrep] = useState<PreparacionEnvioDte | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [para, setPara] = useState("");
  const [copias, setCopias] = useState("");
  const [asunto, setAsunto] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [pdf, setPdf] = useState(true);
  const [xml, setXml] = useState(true);
  const [extras, setExtras] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remitenteListo, setRemitenteListo] = useState(true);
  const selector = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let vigente = true;
    fetch(`/api/finanzas/dte/enviar?${parametros(fuente)}`)
      .then((r) => r.json())
      .then((r) => {
        if (!vigente) return;
        if (r.error) return setErrorCarga(r.error);
        const p = r.envio as PreparacionEnvioDte;
        setPrep(p);
        setPara(p.para);
        // Si a este cliente ya se le envió algo, van las mismas copias que la última vez.
        setCopias(p.historial.copias.join(", "));
        setAsunto(p.asunto);
        setMensaje(p.mensaje);
        setPdf(p.tienePdf);
        setXml(p.tieneXml);
      })
      .catch(() => vigente && setErrorCarga("No se pudo preparar el mensaje. Revisa tu conexión."));
    return () => {
      vigente = false;
    };
  }, [fuente]);

  const pesoExtras = extras.reduce((s, f) => s + f.size, 0);
  const yoEnCopia = copias.toLowerCase().includes((prep?.correoPropio ?? "\u0000").toLowerCase());
  const agregarArchivos = (lista: FileList | null) => {
    if (!lista) return;
    const nuevos = [...extras, ...Array.from(lista)];
    if (nuevos.length > MAX_EXTRAS) setError(`Se pueden adjuntar hasta ${MAX_EXTRAS} archivos más.`);
    else if (nuevos.reduce((s, f) => s + f.size, 0) > MAX_TOTAL_MB * 1024 * 1024) setError(`Los archivos adicionales no pueden pasar de ${MAX_TOTAL_MB} MB.`);
    else {
      setError(null);
      setExtras(nuevos);
    }
    if (selector.current) selector.current.value = "";
  };

  const enviar = async () => {
    setEnviando(true);
    setError(null);
    const fd = new FormData();
    if (fuente.emision) fd.set("emision", fuente.emision);
    else fd.set("archivo", fuente.archivo!);
    fd.set("destinatarios", para);
    fd.set("copias", copias);
    fd.set("asunto", asunto);
    fd.set("mensaje", mensaje);
    fd.set("incluirPdf", pdf ? "1" : "0");
    fd.set("incluirXml", xml ? "1" : "0");
    extras.forEach((f) => fd.append("extras", f));
    const r = await fetch("/api/finanzas/dte/enviar", { method: "POST", body: fd }).then((x) => x.json()).catch(() => ({ error: "No se pudo enviar. Revisa tu conexión." }));
    setEnviando(false);
    if (r.error) return setError(r.error);
    avisar(r.problemas?.length ? `Enviado. ${r.problemas.join(" ")}` : `Enviado a ${(r.enviadoA as string[]).join(", ")}.`, r.problemas?.length ? "info" : "ok");
    alCerrar();
    router.refresh();
  };

  if (errorCarga) return <p role="alert" className="flex items-start gap-2 rounded-xl bg-rose-500/[0.08] px-3 py-2.5 text-[13px] font-medium text-alerta"><IconAlertTriangle size={16} className="mt-px shrink-0" /> {errorCarga}</p>;
  if (!prep) return <p className="flex items-center gap-2 py-8 text-sm text-gris"><IconLoader2 size={16} className="animate-spin" /> Preparando el mensaje…</p>;

  const sinAdjuntos = !pdf && !xml && extras.length === 0;
  return (
    <div className="space-y-4">
      <p className="rounded-xl bg-tinta/[0.04] px-3 py-2 text-[12.5px] text-tinta/80"><strong>{prep.documento} N° {prep.folio}</strong> · {prep.receptor}</p>
      {prep.prueba && <p className="rounded-xl bg-violet-500/10 px-3 py-2 text-xs text-violet-800 dark:text-violet-200">Documento de prueba (certificación): no tiene valor tributario. Envíalo solo si es para probar.</p>}
      {prep.yaEnviadoA && <p className="rounded-xl bg-sky-500/10 px-3 py-2 text-xs text-info">Ya se envió a {prep.yaEnviadoA}. Si lo mandas otra vez, queda un segundo envío en el historial.</p>}
      {!prep.para && <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-aviso">El cliente no tiene un correo de facturación cargado en Contactos: escríbelo en «Para».</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Para *" ayuda="Correo DTE del cliente. Varios, separados por coma"><input value={para} onChange={(e) => setPara(e.target.value)} className={CAMPO} type="text" inputMode="email" autoComplete="off" placeholder="facturas@cliente.cl" /></Campo>
        <Campo etiqueta="Con copia a">
          <input value={copias} onChange={(e) => setCopias(e.target.value)} className={CAMPO} type="text" inputMode="email" autoComplete="off" placeholder="opcional" />
          {!yoEnCopia && prep.correoPropio && (
            <button type="button" onClick={() => setCopias((x) => [x.trim().replace(/[,;]+$/, ""), prep.correoPropio].filter(Boolean).join(", "))} className="mt-1.5 inline-flex max-w-full items-center gap-1 truncate rounded-md px-1.5 py-1 text-[11px] font-semibold text-naranjo hover:bg-naranjo/10">
              <IconUserPlus size={13} className="shrink-0" /> Enviarme una copia ({prep.correoPropio})
            </button>
          )}
          <NotaCopiasAnteriores cuantas={prep.historial.copias.filter((c) => copias.toLowerCase().includes(c)).length} />
        </Campo>
      </div>
      <EnviosAnteriores anteriores={prep.historial.anteriores} />
      <Campo etiqueta="Asunto *"><input value={asunto} onChange={(e) => setAsunto(e.target.value)} className={CAMPO} maxLength={200} /></Campo>
      <Campo etiqueta="Mensaje *"><textarea value={mensaje} onChange={(e) => setMensaje(e.target.value)} rows={8} className={`${CAMPO} leading-relaxed`} /></Campo>

      <fieldset className="space-y-2 rounded-xl border border-borde bg-tinta/[0.02] p-3">
        <legend className="px-1 text-[12px] font-semibold text-tinta/80">Adjuntos</legend>
        <div className="flex flex-wrap gap-2">
          {([
            { clave: "pdf", ok: pdf, set: setPdf, hay: prep.tienePdf, nombre: prep.nombrePdf, Icono: IconFileTypePdf },
            { clave: "xml", ok: xml, set: setXml, hay: prep.tieneXml, nombre: prep.nombreXml, Icono: IconFileTypeXml },
          ] as const).map((a) => (
            <label key={a.clave} className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[12.5px] font-semibold ${a.hay ? (a.ok ? "border-naranjo/50 bg-naranjo/[0.07] text-tinta" : "border-borde bg-superficie text-tinta/70") : "cursor-not-allowed border-borde bg-tinta/[0.03] text-gris-suave"}`} title={a.hay ? undefined : "Este documento no tiene ese archivo"}>
              <input type="checkbox" checked={a.ok && a.hay} disabled={!a.hay} onChange={(e) => a.set(e.target.checked)} className="accent-[var(--color-naranjo,#e8590c)]" />
              <a.Icono size={16} stroke={1.7} /> {a.nombre}
            </label>
          ))}
        </div>
        {extras.length > 0 && (
          <ul className="space-y-1">
            {extras.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-lg bg-superficie px-2.5 py-1.5 text-[12.5px]">
                <IconPaperclip size={14} className="shrink-0 text-gris" />
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                <span className="shrink-0 text-gris">{mb(f.size)}</span>
                <button type="button" onClick={() => setExtras(extras.filter((_, j) => j !== i))} className="shrink-0 rounded p-1 text-gris hover:bg-tinta/[0.06] hover:text-alerta" aria-label={`Quitar ${f.name}`}><IconTrash size={14} /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <input ref={selector} type="file" multiple className="hidden" onChange={(e) => agregarArchivos(e.target.files)} />
          <button type="button" onClick={() => selector.current?.click()} disabled={extras.length >= MAX_EXTRAS} className="inline-flex items-center gap-1.5 rounded-lg bg-tinta/[0.06] px-2.5 py-1.5 text-[12.5px] font-semibold hover:bg-tinta/[0.1] disabled:opacity-50">
            <IconPaperclip size={14} /> Adjuntar otros archivos
          </button>
          <span className="text-[11px] text-gris">Hasta {MAX_EXTRAS} archivos{pesoExtras ? ` · ${mb(pesoExtras)}` : ""}. Orden de compra, respaldo, cotización…</span>
        </div>
      </fieldset>

      <RemitenteCorreo quien="el cliente" alCambiar={setRemitenteListo} />
      {error && <p role="alert" className="flex items-start gap-2 rounded-xl bg-rose-500/[0.08] px-3 py-2.5 text-[13px] font-medium text-alerta"><IconAlertTriangle size={16} className="mt-px shrink-0" /> {error}</p>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={alCerrar} className={BOTON_VENTANA_SUAVE}>Ahora no</button>
        <button type="button" onClick={enviar} disabled={enviando || !remitenteListo || sinAdjuntos || !para.trim() || !asunto.trim() || !mensaje.trim()} className={BOTON_VENTANA}>
          {enviando ? <IconLoader2 size={16} className="animate-spin" /> : <IconSend size={16} />} {enviando ? "Enviando…" : "Enviar al cliente"}
        </button>
      </div>
    </div>
  );
}

/**
 * El botón «Enviar» que abre la ventana. `variante`: «primario» (ficha del documento), «secundario» o «icono» (fila de la
 * tabla). Con `abrirAlInicio` la ventana se abre sola (al terminar de emitir) y, al cerrarla, se limpia el `?enviar=1`.
 */
export default function BotonEnviarDte({ fuente, variante = "secundario", abrirAlInicio = false }: { fuente: FuenteEnvio; variante?: "primario" | "secundario" | "icono"; abrirAlInicio?: boolean }) {
  const [abierta, setAbierta] = useState(abrirAlInicio);
  const router = useRouter();
  const ruta = usePathname();
  const cerrar = () => {
    setAbierta(false);
    if (abrirAlInicio) router.replace(ruta, { scroll: false });
  };
  return (
    <>
      {variante === "icono" ? (
        <button type="button" onClick={() => setAbierta(true)} className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[12px] font-semibold text-tinta/80 hover:bg-tinta/[0.07]" title="Enviar el documento al cliente por correo">
          <IconSend size={14} /> Enviar
        </button>
      ) : (
        <button type="button" onClick={() => setAbierta(true)} className={variante === "primario" ? `${BOTON_PRIMARIO} max-lg:min-h-11 max-lg:flex-1` : BOTON_SEC}>
          <IconSend size={15} /> Enviar al cliente
        </button>
      )}
      {abierta && <Ventana fuente={fuente} abierta={abierta} alCerrar={cerrar} />}
    </>
  );
}
