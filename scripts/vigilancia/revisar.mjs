// Vigilancia del Core: revisa que el Core, la base y SharePoint respondan y que no se estén juntando errores.
// Sin dependencias: solo Node 18+ (fetch). La corre .github/workflows/vigilancia-core.yml cada 30 minutos.
//
//   node scripts/vigilancia/revisar.mjs            (--simular: revisa todo pero no envía correos)
//
// Avisa a soporte@ SOLO cuando cambia el estado: la primera vez que algo falla y cuando vuelve a la normalidad.
// Mientras siga fallando no repite el correo (cada ejecución en rojo queda igual en GitHub Actions).
// El estado anterior es el resultado de la ejecución anterior de este mismo workflow (rojo = había un problema).
//
// Variables (todas ya existen como secrets de GitHub):
//   NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY             la base del Core
//   AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET, SHAREPOINT_FACTURAS_SITE_ID   SharePoint (app)
//   MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET                    enviar el correo (mismo app que el respaldo)
//   GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_SERVER_URL   los pone GitHub Actions

const simular = process.argv.includes("--simular");
const CORE = "https://core.pertec.cl";
const REMITENTE = "hugo.antivil@pertec.cl"; // soporte@ es una lista de distribución: no sirve de remitente
const DESTINO = "soporte@pertec.cl";
const VENTANA_MIN = 35; // errores de la última media hora (con margen)
const UMBRAL_ERRORES = 10;
const WORKFLOW = "vigilancia-core.yml";

const problemas = [];
const notas = [];
const env = (n) => process.env[n] ?? "";

async function conTiempo(url, opciones = {}, ms = 20_000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    return await fetch(url, { ...opciones, signal: c.signal, redirect: "manual" });
  } finally {
    clearTimeout(t);
  }
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// ── 1. El Core responde (se reintenta una vez: un parpadeo no es una caída) ──
async function revisarCore() {
  for (let intento = 1; intento <= 2; intento++) {
    try {
      const r = await conTiempo(`${CORE}/ingresar`);
      if (r.status === 200) return;
      if (intento === 2) problemas.push(`El Core no carga: ${CORE}/ingresar respondió HTTP ${r.status}.`);
    } catch (e) {
      if (intento === 2) problemas.push(`El Core no responde: ${CORE}/ingresar (${e.name === "AbortError" ? "más de 20 s sin respuesta" : e.message}).`);
    }
    if (intento === 1) await espera(30_000);
  }
}

// ── 2. La base responde, y cuántos errores anotó el Core ──
async function revisarBase() {
  const url = env("NEXT_PUBLIC_SUPABASE_URL");
  const llave = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !llave) return notas.push("Sin credenciales de Supabase: no se revisó la base.");
  const desde = new Date(Date.now() - VENTANA_MIN * 60_000).toISOString();
  const q = `select=creado_en,tipo,ruta,mensaje&creado_en=gte.${encodeURIComponent(desde)}&order=creado_en.desc&limit=500`;
  try {
    const r = await conTiempo(`${url}/rest/v1/core_errores?${q}`, { headers: { apikey: llave, Authorization: `Bearer ${llave}` } });
    if (r.status === 404 || r.status === 400) {
      // La tabla aún no existe (falta supabase/vigilancia/0001_errores.sql): la base responde igual.
      notas.push("Falta la tabla core_errores: no se contaron errores.");
      return;
    }
    if (!r.ok) return problemas.push(`La base de datos (Supabase) respondió HTTP ${r.status}.`);
    const errores = await r.json();
    if (errores.length >= UMBRAL_ERRORES) {
      // Los más repetidos primero, para que el correo diga qué está pasando.
      const cuenta = new Map();
      for (const e of errores) {
        const clave = `${e.tipo} · ${e.ruta ?? "—"} · ${String(e.mensaje ?? "").slice(0, 160)}`;
        cuenta.set(clave, (cuenta.get(clave) ?? 0) + 1);
      }
      const top = [...cuenta.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `   ${n}× ${k}`);
      problemas.push(`Se juntaron ${errores.length} errores en la última media hora. Los más repetidos:\n${top.join("\n")}`);
    } else if (errores.length) {
      notas.push(`${errores.length} error(es) en la última media hora (bajo el umbral de ${UMBRAL_ERRORES}).`);
    }
  } catch (e) {
    problemas.push(`La base de datos (Supabase) no responde (${e.name === "AbortError" ? "más de 20 s" : e.message}).`);
  }
}

// ── 3. SharePoint responde con el app del Core ──
async function revisarSharePoint() {
  const tenant = env("AZURE_TENANT_ID");
  const id = env("AZURE_CLIENT_ID");
  const secreto = env("AZURE_CLIENT_SECRET");
  const sitio = env("SHAREPOINT_FACTURAS_SITE_ID");
  if (!tenant || !id || !secreto || !sitio) return notas.push("Sin credenciales de SharePoint: no se revisó.");
  try {
    const t = await conTiempo(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: id, client_secret: secreto.trim(), scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }),
    });
    if (!t.ok) return problemas.push(`SharePoint: Microsoft no entregó el permiso del app (HTTP ${t.status}). ¿Venció el secreto del app?`);
    const { access_token } = await t.json();
    const r = await conTiempo(`https://graph.microsoft.com/v1.0/sites/${sitio}?$select=id`, { headers: { Authorization: `Bearer ${access_token}` } });
    if (!r.ok) problemas.push(`SharePoint: el sitio no responde (HTTP ${r.status}).`);
  } catch (e) {
    problemas.push(`SharePoint no responde (${e.name === "AbortError" ? "más de 20 s" : e.message}).`);
  }
}

// ── Estado anterior: ¿la ejecución anterior de este workflow terminó en rojo? ──
async function habiaProblema() {
  const token = env("GITHUB_TOKEN");
  const repo = env("GITHUB_REPOSITORY");
  if (!token || !repo) return null;
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${WORKFLOW}/runs?status=completed&per_page=5`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    });
    if (!r.ok) return null;
    const { workflow_runs = [] } = await r.json();
    const anterior = workflow_runs.find((w) => String(w.id) !== env("GITHUB_RUN_ID") && ["success", "failure"].includes(w.conclusion));
    return anterior ? anterior.conclusion === "failure" : null;
  } catch {
    return null;
  }
}

async function enviarCorreo(asunto, cuerpo) {
  console.log(`${simular ? "[simulación] " : ""}correo a ${DESTINO}: ${asunto}`);
  if (simular) return;
  const tenant = env("MS_TENANT_ID") || env("AZURE_TENANT_ID");
  const t = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env("MS_CLIENT_ID"), client_secret: env("MS_CLIENT_SECRET").trim(), scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }),
  });
  if (!t.ok) throw new Error(`token de Graph para el correo: HTTP ${t.status}`);
  const { access_token } = await t.json();
  const r = await fetch(`https://graph.microsoft.com/v1.0/users/${REMITENTE}/sendMail`, {
    method: "POST",
    headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message: { subject: asunto, body: { contentType: "Text", content: cuerpo }, toRecipients: [{ emailAddress: { address: DESTINO } }] }, saveToSentItems: false }),
  });
  if (!r.ok) throw new Error(`sendMail: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
}

await Promise.all([revisarCore(), revisarBase(), revisarSharePoint()]);
const ejecucion = env("GITHUB_REPOSITORY") ? `${env("GITHUB_SERVER_URL") || "https://github.com"}/${env("GITHUB_REPOSITORY")}/actions/runs/${env("GITHUB_RUN_ID")}` : "(local)";
const hora = new Date().toLocaleString("es-CL", { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short" });
for (const n of notas) console.log(`nota: ${n}`);

const antes = await habiaProblema();
let fallaCorreo = null;
try {
  if (problemas.length) {
    console.log(`PROBLEMA:\n- ${problemas.join("\n- ")}`);
    if (antes === true) console.log("Ya se avisó en una ejecución anterior: no se repite el correo.");
    else
      await enviarCorreo(
        `Core PERTEC: hay un problema (${hora})`,
        `La vigilancia automática del Core encontró esto:\n\n- ${problemas.join("\n- ")}\n\nQué hacer:\n1. Abre ${CORE} y prueba si carga.\n2. Revisa el detalle de la ejecución: ${ejecucion}\n3. Si es la base o SharePoint, mira el estado de Supabase o de Microsoft 365.\n\nSe revisa cada 30 minutos. No se repite este correo mientras siga el problema; llega otro cuando todo vuelva a la normalidad.`,
      );
  } else {
    console.log("Todo bien.");
    if (antes === true) await enviarCorreo(`Core PERTEC: volvió a la normalidad (${hora})`, `El Core, la base y SharePoint responden bien de nuevo y no se están juntando errores.\n\nEjecución: ${ejecucion}`);
  }
} catch (e) {
  fallaCorreo = e;
  console.error(`No se pudo enviar el correo: ${e.message}`);
}
// Rojo = hay un problema (o no se pudo avisar): así la ejecución siguiente sabe que ya se avisó.
process.exit(problemas.length || fallaCorreo ? 1 : 0);
