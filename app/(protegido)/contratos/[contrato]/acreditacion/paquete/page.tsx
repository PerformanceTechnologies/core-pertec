import Link from "@/components/contratos/Enlace";
import { IconArrowLeft } from "@tabler/icons-react";
import ArmadorDePaquete from "@/components/contratos/ArmadorDePaquete";
import { exigirAccesoApp } from "@/lib/contratos/autorizacion";
import { cargarNomina, contarAnexosPorPersona } from "@/lib/contratos/acreditacion";
import { contratoActual } from "@/lib/contratos/contrato-actual";
import { CODIGOS_DE_ARRANQUE } from "@/lib/contratos/paquete-modelo";

export const dynamic = "force-dynamic";

/**
 * «Armar ZIP de documentos»: eliges qué documentos, de quiénes y cómo ordenarlos, y se baja un ZIP
 * con los archivos nombrados por trabajador (la descarga la hace exportar/documentos).
 */
export default async function PaquetePage() {
  await exigirAccesoApp("acreditacion");
  const [{ tipos, personas }, contrato] = await Promise.all([cargarNomina(), contratoActual()]);
  const anexos = await contarAnexosPorPersona(personas.map((p) => p.persona.id));

  return (
    <div className="animar-entrada max-w-3xl">
      <Link
        href="/contratos/acreditacion"
        className="max-lg:hidden inline-flex min-h-11 items-center gap-1 text-xs font-bold uppercase tracking-wide text-gris transition hover:text-azul"
      >
        <IconArrowLeft size={14} />
        Nómina
      </Link>

      <h1 className="titular mt-3 text-3xl text-azul max-lg:mt-0 max-lg:text-xl">Armar ZIP de documentos</h1>
      <p className="mt-1 text-sm text-gris">
        Elige qué documentos, de quiénes y cómo ordenarlos. Cada archivo sale con el nombre del trabajador.
      </p>

      <div className="mt-6">
        <ArmadorDePaquete
          clave={contrato.slug}
          accion={`/contratos/${contrato.slug}/acreditacion/exportar/documentos`}
          tipos={tipos.map((t) => ({ id: t.id, nombre: t.nombre, grupo: t.grupo }))}
          arranque={tipos.filter((t) => CODIGOS_DE_ARRANQUE.includes(t.codigo)).map((t) => t.id)}
          conAnexos={anexos !== null}
          personas={personas
            .slice()
            .sort((a, b) => Number(b.persona.activo) - Number(a.persona.activo) || a.persona.numero - b.persona.numero)
            .map((p) => ({
              id: p.persona.id,
              numero: p.persona.numero,
              nombre: p.persona.nombre,
              rut: p.persona.rut,
              cargo: p.cargo?.nombre ?? "",
              activo: p.persona.activo,
              archivos: Object.fromEntries([...p.documentos.values()]
                  // La nómina no trae la lista de archivos, solo cuántos hay (y el último).
                  .map((d) => [d.tipoId, Math.max(d.cantidadArchivos, d.itemId ? 1 : 0)] as const)
                  .filter(([, n]) => n > 0)),
              anexos: anexos?.get(p.persona.id) ?? 0,
            }))}
        />
      </div>
    </div>
  );
}
