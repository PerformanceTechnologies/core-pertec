import { IconArrowsExchange, IconCircleCheck, IconCopy, IconFilePlus, IconMail, IconPencil, IconPoint, IconSend, IconTrash, type Icon } from "@tabler/icons-react";
import { TARJETA } from "@/lib/estilos";
import { clp } from "@/lib/fin/reglas";
import type { EventoAuditoria } from "@/lib/fin/datos";

const ACCIONES: Record<string, { titulo: string; Icono: Icon; tono: string }> = {
  crear: { titulo: "Creada", Icono: IconFilePlus, tono: "bg-slate-500/10 text-gris" },
  editar: { titulo: "Editada", Icono: IconPencil, tono: "bg-slate-500/10 text-gris" },
  version: { titulo: "Nueva versión", Icono: IconCopy, tono: "bg-slate-500/10 text-gris" },
  enviar: { titulo: "Enviada al cliente", Icono: IconSend, tono: "bg-sky-500/12 text-info" },
  aceptar: { titulo: "Aceptada", Icono: IconCircleCheck, tono: "bg-emerald-500/12 text-ok" },
  estado: { titulo: "Cambio de estado", Icono: IconArrowsExchange, tono: "bg-amber-500/12 text-aviso" },
  eliminar: { titulo: "Eliminada", Icono: IconTrash, tono: "bg-rose-500/10 text-alerta" },
};

const ESTADOS: Record<string, string> = { borrador: "Borrador", enviada: "Enviada", aceptada: "Aceptada", rechazada: "Rechazada", anulada: "Anulada", reemplazada: "Reemplazada", vencida: "Vencida" };

/** «hugo.antivil@pertec.cl» → «Hugo Antivil». */
function persona(correo: string | null): string {
  if (!correo) return "Sistema";
  return correo
    .split("@")[0]
    .split(/[._-]+/)
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join(" ");
}

function cuando(iso: string): string {
  const d = new Date(iso);
  const fecha = d.toLocaleDateString("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", year: "numeric" });
  const hora = d.toLocaleTimeString("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit" });
  return `${fecha} · ${hora}`;
}

/** El detalle guardado, más legible: montos con formato, fechas dd-mm-aaaa y estados con mayúscula. */
function legible(x: EventoAuditoria): string {
  let t = x.detalle ?? "";
  if (x.accion === "enviar") return "";
  if (x.accion === "estado") {
    const [a, b] = t.split("→").map((s) => s.trim());
    if (a && b) return `${ESTADOS[a] ?? a} → ${ESTADOS[b] ?? b}`;
  }
  t = t.replace(/total (\d{4,})/g, (_, n) => `total ${clp(Number(n))}`);
  t = t.replace(/(\d{4})-(\d{2})-(\d{2})/g, "$3-$2-$1");
  return t;
}

/** «Enviada a a@x.cl, b@y.cl» → los correos. */
function destinatarios(detalle: string | null): string[] {
  const m = /enviada a (.+)$/i.exec(detalle ?? "");
  return m ? m[1].split(",").map((s) => s.trim()).filter(Boolean) : [];
}

/**
 * Historial de una cotización: arriba, a quién se envió y cuándo (lo que más se pregunta); abajo, todo lo que le
 * pasó, con un ícono por tipo, el detalle en palabras y quién lo hizo.
 */
export default function HistorialCotizacion({ historial }: { historial: EventoAuditoria[] }) {
  const envios = historial.filter((x) => x.accion === "enviar");

  return (
    <div className="space-y-3">
      <div className={`${TARJETA} px-4 py-3`}>
        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-gris"><IconMail size={14} /> Envíos al cliente</p>
        {envios.length === 0 ? (
          <p className="text-xs text-gris">No se ha enviado desde el Core. Si se mandó por Outlook, está en los Enviados de quien la mandó.</p>
        ) : (
          <ul className="space-y-2.5">
            {envios.map((x) => (
              <li key={x.id}>
                <div className="flex flex-wrap gap-1.5">
                  {destinatarios(x.detalle).map((c) => <span key={c} className="rounded-full bg-sky-500/10 px-2 py-0.5 text-xs font-medium text-tinta">{c}</span>)}
                </div>
                <p className="mt-1 text-[11px] text-gris">{x.detalle?.startsWith("Copia") ? "Copia · " : ""}{cuando(x.creadoEn)} · {persona(x.usuario)}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ol className={`${TARJETA} max-h-96 overflow-auto px-4 py-3`}>
        {historial.map((x, i) => {
          const a = ACCIONES[x.accion] ?? { titulo: x.accion, Icono: IconPoint, tono: "bg-slate-500/10 text-gris" };
          const texto = legible(x);
          return (
            <li key={x.id} className="relative flex gap-3 pb-4 last:pb-0">
              {i < historial.length - 1 && <span className="absolute left-[13px] top-7 bottom-0 w-px bg-borde" aria-hidden />}
              <span className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${a.tono}`}><a.Icono size={14} /></span>
              <div className="min-w-0 pt-0.5">
                <p className="text-sm font-semibold text-tinta">
                  {a.titulo}
                  {x.accion === "enviar" && <span className="font-normal text-gris"> a {destinatarios(x.detalle).join(", ")}</span>}
                </p>
                {texto && <p className="text-xs text-gris">{texto}</p>}
                {x.motivo && <p className="text-xs text-gris">Motivo: {x.motivo}</p>}
                <p className="mt-0.5 text-[11px] text-gris-suave">{cuando(x.creadoEn)} · {persona(x.usuario)}</p>
              </div>
            </li>
          );
        })}
        {historial.length === 0 && <li className="text-xs text-gris">Sin movimientos.</li>}
      </ol>
    </div>
  );
}
