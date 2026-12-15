import Image from "next/image";
import { signIn } from "@/auth";
import BotonEnviar from "@/components/BotonEnviar";
import AccesoInvitado from "@/components/AccesoInvitado";

export default function IngresarPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return (
    // Celular: una columna limpia — logo, «Ingresar», el botón a lo ancho y nada más.
    <div className="flex min-h-screen flex-1 flex-col items-center justify-center px-6 max-lg:min-h-dvh max-lg:px-5 max-lg:pb-[max(1.5rem,env(safe-area-inset-bottom))] max-lg:pt-[max(1.5rem,env(safe-area-inset-top))]">
      <Image
        src="/logo-core.png"
        alt="Core de Aplicaciones — PERTEC"
        width={1453}
        height={469}
        className="h-24 w-auto object-contain max-lg:h-16"
        priority
      />

      <div className="mt-10 w-full max-w-sm rounded-2xl border border-borde bg-white p-8 text-center shadow-sm max-lg:mt-8 max-lg:border-0 max-lg:bg-transparent max-lg:p-0 max-lg:shadow-none">
        <span className="etiqueta-seccion justify-center max-lg:hidden">Core PERTEC</span>
        <h1 className="mt-3 font-condensed text-xl font-bold uppercase text-tinta max-lg:mt-0 max-lg:text-2xl">
          <span className="lg:hidden">Ingresar</span>
          <span className="max-lg:hidden">Panel interno de aplicaciones</span>
        </h1>
        <p className="mt-2 text-sm text-tinta/60 max-lg:hidden">
          Acceso exclusivo para cuentas autorizadas de Performance Technologies.
        </p>

        <form
          action={async () => {
            "use server";
            await signIn("microsoft-entra-id", { redirectTo: "/" });
          }}
        >
          <BotonEnviar
            cargando="Redirigiendo a Microsoft..."
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-naranjo px-5 py-3 font-condensed text-sm font-bold uppercase tracking-wide text-white transition hover:bg-naranjo-suave max-lg:min-h-12 max-lg:rounded-xl max-lg:text-[15px]"
          >
            Iniciar sesión con Microsoft
          </BotonEnviar>
        </form>

        <ErrorAcceso searchParams={searchParams} />
        <AccesoInvitado />
      </div>

      <Image
        src="/logo-pertec.png"
        alt="Performance Technologies — PERTEC"
        width={280}
        height={217}
        className="mt-8 h-16 w-auto object-contain opacity-90 max-lg:mt-12 max-lg:h-10"
      />
    </div>
  );
}

async function ErrorAcceso({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  if (!error) return null;
  return (
    <p className="mt-4 text-xs font-medium text-red-600 max-lg:text-sm">
      <span className="lg:hidden">Tu cuenta no tiene acceso. Pídeselo a un administrador.</span>
      <span className="max-lg:hidden">
        Tu cuenta no está autorizada para acceder al core. Contacta al administrador si crees que deberías tener
        acceso.
      </span>
    </p>
  );
}
