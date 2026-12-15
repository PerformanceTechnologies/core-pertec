import Link from "next/link";
import { exigirAccesoOfertas, listarOfertas } from "@/lib/ofertas/datos";
import { listarUsuarios } from "@/lib/usuarios";
import SubirBorrador from "@/components/ofertas/SubirBorrador";
import TablaOfertas from "@/components/ofertas/TablaOfertas";
import MenuOpciones from "@/components/MenuOpciones";
import { ITEM_MENU } from "@/components/fin/estilos";
import { BOTON_MOVIL } from "@/components/movil/piezas";

export const dynamic = "force-dynamic";

/**
 * El listado: las ofertas de quien mira, y todas si es admin.
 *
 * `listarOfertas` recibe el usuario justamente para que el filtro no se pueda omitir
 * acá por descuido — ver su comentario en lib/ofertas/datos.ts.
 */
export default async function OfertasPage() {
  const usuario = await exigirAccesoOfertas();
  const ofertas = await listarOfertas(usuario);

  // Los nombres se piden solo para el admin: es el único listado con ofertas de
  // varias personas, y por lo tanto el único donde saber de quién es cada una agrega
  // algo (y donde se puede buscar por autor).
  const autores: Record<string, string> = {};
  if (usuario.rol === "admin") {
    for (const u of await listarUsuarios()) autores[u.id] = u.nombre ?? u.correo;
  }

  return (
    <div className="animar-entrada max-w-[1200px]">
      <Link
        href="/"
        // En el celular ya está «Volver al Core» arriba: este solo en pantallas grandes.
        className="hidden text-xs font-medium text-tinta/50 transition-colors hover:text-naranjo focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-naranjo lg:inline"
      >
        ← Volver al inicio
      </Link>

      {/* Celular: una acción a lo ancho («Subir borrador» abre el formulario); el título ya está arriba. */}
      <details className="group lg:hidden">
        <summary className={`${BOTON_MOVIL} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
          <span className="group-open:hidden">+ Subir borrador</span>
          <span className="hidden group-open:inline">Cerrar</span>
        </summary>
        <SubirBorrador />
      </details>

      <div className="mt-3 flex flex-col gap-4 max-lg:hidden lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <span className="etiqueta-seccion">Ofertas técnicas</span>
          <h1 className="mt-2 max-w-[26ch] font-condensed text-3xl font-bold uppercase leading-[0.95] tracking-tight text-tinta sm:text-4xl">
            Ofertas técnicas
            <span className="block text-tinta/40">Del borrador al formato de la casa</span>
          </h1>
        </div>
        {/* Celular: chips en una fila con scroll lateral. */}
        <div className="flex items-center gap-4 max-lg:-mx-4 max-lg:gap-2 max-lg:overflow-x-auto max-lg:px-4 max-lg:[scrollbar-width:none] lg:shrink-0">
          <Link
            href="/ofertas/logos"
            className="text-xs font-medium text-tinta/55 transition-colors hover:text-naranjo focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-naranjo max-lg:inline-flex max-lg:min-h-11 max-lg:shrink-0 max-lg:items-center max-lg:rounded-full max-lg:border max-lg:border-borde max-lg:bg-superficie max-lg:px-4"
          >
            Logos →
          </Link>
          <Link
            href="/ofertas/maestros"
            className="text-xs font-medium text-tinta/55 transition-colors hover:text-naranjo focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-naranjo max-lg:inline-flex max-lg:min-h-11 max-lg:shrink-0 max-lg:items-center max-lg:rounded-full max-lg:border max-lg:border-borde max-lg:bg-superficie max-lg:px-4"
          >
            Maestros de formato →
          </Link>
        </div>
      </div>

      <div className="max-lg:hidden"><SubirBorrador /></div>

      {ofertas.length === 0 ? (
        <p className="mt-8 text-sm text-tinta/50 max-lg:mt-5">Todavía no hay ofertas. Sube un borrador para empezar.</p>
      ) : (
        <TablaOfertas
          ofertas={ofertas}
          autores={autores}
          opcionesMovil={
            <MenuOpciones className="shrink-0">
              <Link href="/ofertas/logos" className={ITEM_MENU}>Logos</Link>
              <Link href="/ofertas/maestros" className={ITEM_MENU}>Maestros de formato</Link>
            </MenuOpciones>
          }
        />
      )}
    </div>
  );
}
