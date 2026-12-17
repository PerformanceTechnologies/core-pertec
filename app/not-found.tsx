import Link from "next/link";

/** Una dirección que no existe: en vez de la pantalla negra de Next, una salida clara al inicio. */
export default function NoEncontrada() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-fondo px-6 text-center">
      <div className="max-w-sm">
        <p className="font-condensed text-6xl font-bold text-naranjo">404</p>
        <h1 className="mt-2 text-lg font-bold text-tinta">No encontramos esta página</h1>
        <p className="mt-1 text-sm text-gris">Puede que el enlace esté mal escrito o que la página se haya movido.</p>
        <Link href="/" className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-naranjo px-5 text-sm font-bold text-white">
          Ir al inicio
        </Link>
      </div>
    </main>
  );
}
