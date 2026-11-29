// Subida de archivos a SharePoint desde el navegador (la usan «Documentación» y las fotos de arriendos).
// Sin "use client": son funciones que corren en el navegador, no un componente.

export const ACEPTA = ".pdf,.png,.jpg,.jpeg,.webp,.xml,.csv,.xlsx,.xls,.doc,.docx";
const TOPE = 100 * 1024 * 1024;
const MIME: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", xml: "application/xml", csv: "text/csv",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xls: "application/vnd.ms-excel",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", doc: "application/msword",
};
export type ResultadoSubida = { error?: string; sharepoint?: boolean };

/**
 * Sube un archivo directo a SharePoint en trozos (así no hay tope de 4 MB del servidor).
 * Si SharePoint no abre la sesión y el archivo es chico, se sube por el camino de siempre.
 */
export async function subirUno(f: File, d: { entidadTipo: string; entidadId: string; tipo: string }, alAvanzar: (pct: number) => void): Promise<ResultadoSubida> {
  const mime = MIME[f.name.split(".").pop()?.toLowerCase() ?? ""] ?? f.type;
  if (f.size > TOPE) return { error: "pasa el tope de 100 MB." };
  const base = { ...d, nombre: f.name, mime, tamano: f.size };
  const pedir = (cuerpo: object) => fetch("/api/gestion-financiera/adjunto/directo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) }).then((x) => x.json()).catch(() => ({ error: "No se pudo conectar." }));
  const sesion = await pedir({ ...base, paso: "abrir" });
  if (sesion.error || !sesion.url) {
    if (f.size > 4 * 1024 * 1024) return { error: sesion.error ?? "SharePoint no respondió." };
    const fd = new FormData();
    fd.set("archivo", new File([f], f.name, { type: mime }));
    Object.entries(d).forEach(([k, v]) => fd.set(k, v));
    return fetch("/api/gestion-financiera/adjunto", { method: "POST", body: fd }).then((x) => x.json()).catch(() => ({ error: "No se pudo subir." }));
  }
  const TROZO = 16 * 320 * 1024;
  let item: { id?: string } | null = null;
  for (let desde = 0; desde < f.size; desde += TROZO) {
    const hasta = Math.min(desde + TROZO, f.size);
    const r = await fetch(sesion.url, { method: "PUT", headers: { "Content-Range": `bytes ${desde}-${hasta - 1}/${f.size}` }, body: f.slice(desde, hasta) }).catch(() => null);
    if (!r || (!r.ok && r.status !== 202)) return { error: `SharePoint cortó la subida${r ? ` (HTTP ${r.status})` : ""}.` };
    if (r.status === 200 || r.status === 201) item = await r.json();
    alAvanzar(Math.round((hasta / f.size) * 100));
  }
  if (!item?.id) return { error: "SharePoint no confirmó el archivo." };
  return pedir({ ...base, paso: "confirmar", itemId: item.id });
}

