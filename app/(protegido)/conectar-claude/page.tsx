import { headers } from "next/headers";
import { exigirAccesoApp } from "@/lib/autorizacion";
import { HOJA } from "@/components/contactos/Visual";
import { ultimosCambios } from "@/lib/mcp/auditoria";
import { origenDe, RUTA_MCP } from "@/lib/mcp/direcciones";
import { SLUG_APP_MCP } from "@/lib/mcp/modelo";
import { listarConexiones, nivelDe } from "@/lib/mcp/oauth";
import { desconectarAction } from "./acciones";

// Cómo conectar Claude al Core, qué conexiones hay (y cortarlas) y, para el administrador, lo último
// que se escribió por ahí.

const cuando = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("es-CL", { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short" }) : "—";

const QUE_PUEDE = {
  lectura: "Puedes consultar los módulos que ya ves en el Core.",
  escritura: "Puedes consultar tus módulos y crear o cambiar tareas.",
  directo_lectura: "Puedes consultar todo, también las tablas de la base. No puedes cambiar nada.",
  directo: "Puedes consultar todo y, además, leer y escribir directo en las tablas de la base.",
};

export default async function ConectarClaudePage() {
  const usuario = await exigirAccesoApp(SLUG_APP_MCP);
  const direccion = `${origenDe(await headers())}${RUTA_MCP}`;
  const [nivel, conexiones, cambios] = await Promise.all([
    nivelDe(usuario),
    listarConexiones(usuario),
    usuario.rol === "admin" ? ultimosCambios() : Promise.resolve([]),
  ]);

  return (
    <div className="animar-entrada mx-auto max-w-3xl space-y-5">
      <header className={`${HOJA} p-5 sm:p-6`}>
        <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-tinta max-lg:text-[17px]">Claude en el celular</h1>
        <p className="mt-1 text-sm text-gris">{nivel ? QUE_PUEDE[nivel] : "Tu cuenta todavía no puede usarlo."}</p>
      </header>

      <section className={`${HOJA} p-5 sm:p-6`}>
        <h2 className="text-sm font-bold text-tinta">Cómo conectarlo</h2>
        <p className="mt-3 text-sm text-gris">La dirección del conector:</p>
        <p className="mt-1 select-all break-all rounded-lg border border-borde bg-crema px-3 py-2 font-mono text-sm text-tinta">{direccion}</p>
        <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-tinta">
          <li>En claude.ai (en el computador o en el navegador del celular) abre Ajustes → Conectores → Agregar conector personalizado.</li>
          <li>Ponle de nombre «Core PERTEC» y pega la dirección.</li>
          <li>Aprieta Conectar, entra con tu cuenta Microsoft y elige «Leer y escribir» o «Solo leer».</li>
          <li>Listo: la app de Claude del celular lo tiene con la misma cuenta. Prueba con «¿quién soy en el Core?».</li>
        </ol>
        <p className="mt-3 text-xs text-gris">
          Cuando Claude te pida permiso para cambiar algo, revisa qué es y no marques «permitir siempre».
        </p>
        <p className="mt-2 text-xs text-gris">
          Con un plan Team o Enterprise de Claude, el dueño de la organización agrega el conector una vez y cada persona solo aprieta Conectar.
        </p>
      </section>

      <section className={`${HOJA} p-5 sm:p-6`}>
        <h2 className="text-sm font-bold text-tinta">{usuario.rol === "admin" ? "Conexiones activas" : "Tus conexiones"}</h2>
        {conexiones.length === 0 ? (
          <p className="mt-2 text-sm text-gris">Todavía no hay ninguna.</p>
        ) : (
          <ul className="mt-2 divide-y divide-borde/60">
            {conexiones.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-tinta">
                    {c.clienteNombre} · {c.escritura ? "lee y escribe" : "solo lee"}
                  </p>
                  <p className="break-all text-xs text-gris">
                    {usuario.rol === "admin" ? `${c.correo} · ` : ""}creada {cuando(c.creadaEn)} · último uso {cuando(c.usadaEn)}
                  </p>
                </div>
                <form action={desconectarAction}>
                  <input type="hidden" name="id" value={c.id} />
                  <button className="inline-flex min-h-9 items-center rounded-lg border border-borde px-3 text-xs font-semibold text-tinta transition hover:border-current">
                    Desconectar
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      {usuario.rol === "admin" && (
        <section className={`${HOJA} p-5 sm:p-6`}>
          <h2 className="text-sm font-bold text-tinta">Últimos cambios hechos desde Claude</h2>
          {cambios.length === 0 ? (
            <p className="mt-2 text-sm text-gris">Ninguno todavía.</p>
          ) : (
            <ul className="mt-2 divide-y divide-borde/60 text-xs">
              {cambios.map((c) => (
                <li key={c.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="break-all text-tinta">
                    {c.herramienta} · {c.tabla ?? "—"} · {c.filas ?? 0} fila(s){c.estado === "fallida" ? " · falló" : ""}
                  </span>
                  <span className="text-gris">
                    {c.correo} · {cuando(c.creadoEn)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
