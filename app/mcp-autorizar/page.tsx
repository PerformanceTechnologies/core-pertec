import Image from "next/image";
import { redirect } from "next/navigation";
import { signIn, signOut } from "@/auth";
import BotonEnviar from "@/components/BotonEnviar";
import { sesionDeLaPeticion } from "@/lib/sesion-de-la-peticion";
import { obtenerUsuarioActivo } from "@/lib/usuarios";
import { leerClientId, mismoRetorno, retornoValido, puedeEscribir } from "@/lib/mcp/modelo";
import { crearCodigo, nivelDe } from "@/lib/mcp/oauth";

// El «¿Dejas que Claude entre al Core con tu cuenta?». Claude manda acá a la persona; si aprueba,
// vuelve a Claude con un código de un solo uso.

export const metadata = { title: "Autorizar a Claude | Core PERTEC", robots: { index: false } };

const CAMPOS = ["response_type", "client_id", "redirect_uri", "state", "code_challenge", "code_challenge_method", "scope", "resource"] as const;
type Pedido = Partial<Record<(typeof CAMPOS)[number], string>>;

/** El pedido revisado. Si el retorno no es de Claude no se redirige a ningún lado. */
function revisar(p: Pedido) {
  const cliente = leerClientId(p.client_id);
  const retorno = p.redirect_uri;
  if (!cliente || !retornoValido(retorno) || !cliente.retornos.some((r) => mismoRetorno(r, retorno))) return null;
  if (p.response_type !== "code" || p.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(p.code_challenge ?? "")) return null;
  return { cliente, retorno, clientId: p.client_id!, desafio: p.code_challenge!, state: p.state ?? null };
}

function volver(retorno: string, datos: Record<string, string>, state: string | null): string {
  const u = new URL(retorno);
  for (const [k, v] of Object.entries(datos)) u.searchParams.set(k, v);
  if (state !== null) u.searchParams.set("state", state);
  return u.toString();
}

const aqui = (p: Pedido) => `/mcp-autorizar?${new URLSearchParams(p as Record<string, string>)}`;

async function ingresar(p: Pedido) {
  "use server";
  await signIn("microsoft-entra-id", { redirectTo: aqui(p) });
}

async function cambiarDeCuenta(p: Pedido) {
  "use server";
  await signOut({ redirectTo: aqui(p) });
}

async function responder(p: Pedido, form: FormData) {
  "use server";
  // Todo se vuelve a validar acá: una Server Action se puede llamar sin pasar por la pantalla.
  const pedido = revisar(p);
  const usuario = await obtenerUsuarioActivo((await sesionDeLaPeticion())?.user?.email);
  if (!pedido || !usuario) redirect(aqui(p));
  if (form.get("decision") !== "autorizar") redirect(volver(pedido.retorno, { error: "access_denied" }, pedido.state));
  const nivel = await nivelDe(usuario);
  if (!nivel) redirect(aqui(p));

  const codigo = await crearCodigo({
    usuarioId: usuario.id,
    clienteNombre: pedido.cliente.nombre,
    clientId: pedido.clientId,
    retorno: pedido.retorno,
    desafio: pedido.desafio,
    escritura: puedeEscribir(nivel) && form.get("acceso") === "escritura",
  });
  redirect(volver(pedido.retorno, { code: codigo }, pedido.state));
}

const BOTON = "w-full rounded-xl px-5 py-3 font-condensed text-sm font-bold uppercase tracking-wide transition";

export default async function AutorizarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const crudos = await searchParams;
  const p: Pedido = {};
  for (const c of CAMPOS) if (typeof crudos[c] === "string") p[c] = crudos[c] as string;

  const pedido = revisar(p);
  const usuario = pedido ? await obtenerUsuarioActivo((await sesionDeLaPeticion())?.user?.email) : null;
  const nivel = usuario ? await nivelDe(usuario) : null;
  const destino = pedido ? new URL(pedido.retorno).host : "";

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-5 py-8">
      <Image src="/logo-core.png" alt="Core de Aplicaciones — PERTEC" width={1453} height={469} className="h-16 w-auto object-contain" priority />
      <div className="mt-8 w-full max-w-sm rounded-2xl border border-borde bg-white p-6 shadow-sm">
        {!pedido ? (
          <p className="text-sm text-tinta">Este enlace de autorización no es válido. Vuelve a Claude y conecta de nuevo.</p>
        ) : !usuario ? (
          <>
            <h1 className="text-lg font-bold text-tinta">Conectar Claude con el Core</h1>
            <p className="mt-2 text-sm text-gris">Primero entra con tu cuenta de la empresa.</p>
            <form action={ingresar.bind(null, p)}>
              <BotonEnviar cargando="Redirigiendo a Microsoft..." className={`${BOTON} mt-5 bg-naranjo text-white hover:bg-naranjo-suave`}>
                Iniciar sesión con Microsoft
              </BotonEnviar>
            </form>
          </>
        ) : !nivel ? (
          <>
            <h1 className="text-lg font-bold text-tinta">Tu cuenta no puede usar Claude en el Core</h1>
            <p className="mt-2 text-sm text-gris">
              Entraste como <span className="break-all font-semibold">{usuario.correo}</span>. Pide a un administrador que te asigne «Claude en el celular» en Usuarios.
            </p>
            <form action={cambiarDeCuenta.bind(null, p)}>
              <button className={`${BOTON} mt-5 border border-borde text-tinta`}>Usar otra cuenta</button>
            </form>
          </>
        ) : (
          <form action={responder.bind(null, p)}>
            <h1 className="text-lg font-bold text-tinta">¿Dejas que Claude entre al Core?</h1>
            <p className="mt-2 text-sm text-gris">
              «{pedido.cliente.nombre}» va a actuar como <span className="break-all font-semibold text-tinta">{usuario.correo}</span>, con tus mismos
              permisos. Volverás a <span className="font-semibold text-tinta">{destino}</span>.
            </p>
            <fieldset className="mt-4 space-y-2">
              <legend className="sr-only">Qué puede hacer</legend>
              {puedeEscribir(nivel) && (
                <label className="flex items-start gap-3 rounded-xl border border-borde p-3 text-sm text-tinta">
                  <input type="radio" name="acceso" value="escritura" defaultChecked className="mt-1" />
                  <span>
                    <span className="font-semibold">Leer y escribir</span>
                    <span className="block text-xs text-gris">
                      {nivel === "directo" ? "Incluye cambiar y borrar datos directo en la base." : "Puede crear y cambiar lo que tú puedes."}
                    </span>
                  </span>
                </label>
              )}
              <label className="flex items-start gap-3 rounded-xl border border-borde p-3 text-sm text-tinta">
                <input type="radio" name="acceso" value="lectura" defaultChecked={!puedeEscribir(nivel)} className="mt-1" />
                <span>
                  <span className="font-semibold">Solo leer</span>
                  <span className="block text-xs text-gris">No puede modificar nada.</span>
                </span>
              </label>
            </fieldset>
            <p className="mt-3 text-xs text-gris">Autoriza solo si recién apretaste «Conectar» en tu propio Claude.</p>
            <button name="decision" value="autorizar" className={`${BOTON} mt-5 bg-naranjo text-white hover:bg-naranjo-suave`}>
              Autorizar
            </button>
            <button name="decision" value="cancelar" className={`${BOTON} mt-2 text-gris`}>
              Cancelar
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
