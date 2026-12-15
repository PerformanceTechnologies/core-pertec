// La plantilla de los avisos por correo: la misma de los avisos de arriendo (lib/fin/avisos-arriendo.ts), para que
// todos los correos automáticos del Core se lean igual.

export const URL_CORE = "https://core.pertec.cl";

export const escapar = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const fechaCorreo = (iso: string) => iso.slice(0, 10).split("-").reverse().join("-");
export const montoCorreo = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;

export function correoAvisoHtml(d: {
  /** Ya escapado: puede llevar <b>. */
  intro: string;
  datos: [string, string | null | undefined][];
  boton: { texto: string; ruta: string };
  /** Qué hacer, en una frase. */
  pedido: string;
}): string {
  const p = (t: string) => `<p style="margin:0 0 14px 0">${t}</p>`;
  const filas = d.datos.filter((x): x is [string, string] => Boolean(x[1]));
  const resumen = filas.length
    ? `<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 14px 0;font-size:13px">${filas
        .map(([k, v]) => `<tr><td style="padding:2px 16px 2px 0;color:#8a8178">${escapar(k)}</td><td style="padding:2px 0;font-weight:600">${escapar(v)}</td></tr>`)
        .join("")}</table>`
    : "";
  const url = `${URL_CORE}${d.boton.ruta}`;
  const boton = `<table cellpadding="0" cellspacing="0" style="margin:4px 0 18px 0"><tr><td style="border-radius:8px;background:#c2410c"><a href="${url}" style="display:inline-block;padding:10px 20px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px">${escapar(d.boton.texto)}</a></td></tr></table>`;
  return `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.5;color:#171411">${[
    p("Hola,"),
    p(d.intro),
    resumen,
    boton,
    p(escapar(d.pedido)),
    p("Saludos cordiales,<br>Sistema Core"),
    `<p style="margin:0;font-size:12px;color:#8a8178">Este es un mensaje automático.</p>`,
  ].join("")}</div>`;
}
