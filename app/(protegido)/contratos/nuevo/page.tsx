import Link from "next/link";
import { IconArrowLeft } from "@tabler/icons-react";
import ConectarSharePoint from "@/components/contratos/ConectarSharePoint";
import FormularioContratoNuevo from "@/components/contratos/FormularioContratoNuevo";
import { tieneAccesoASharePoint } from "@/lib/contratos/graph-credenciales";
import { conectarParaCrearAction } from "../acciones-contratos";
import { exigirCapacidadFueraDeContrato } from "@/lib/contratos/autorizacion";
import { TARJETA } from "@/lib/contratos/estilos";
import { PLANTILLA_DE_CONTRATO } from "@/lib/contratos/plantilla";

export default async function NuevoContratoPage() {
  const usuario = await exigirCapacidadFueraDeContrato("usuarios", "/contratos");
  // Crear un contrato es crear su carpeta en SharePoint: sin la conexión no se puede, así que se
  // pide ANTES de mostrar el formulario y no se descubre al final.
  const conectado = await tieneAccesoASharePoint(usuario.correo);

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        href="/contratos"
        className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-gris transition hover:text-naranjo max-lg:min-h-11"
      >
        <IconArrowLeft size={14} />
        Contratos
      </Link>
      <h1 className="mt-3 font-condensed text-3xl font-bold uppercase leading-[0.95] tracking-tight text-tinta sm:text-4xl">
        Nuevo contrato
      </h1>
      <p className="mt-3 max-w-[60ch] text-sm leading-relaxed text-tinta/60 max-lg:hidden">
        Se crea con todo lo de la plantilla: los catálogos de acreditación de personas y vehículos, las
        categorías de logística y gastos, y su carpeta en SharePoint (Core Pertec › CONTRATOS) con esta
        estructura:
      </p>
      <ul className="mt-2 text-xs text-tinta/60 max-lg:hidden">
        {PLANTILLA_DE_CONTRATO.map((c) => (
          <li key={c.nombre}>
            <span className="font-semibold text-tinta/80">{c.nombre}</span>
            {c.carpetas?.length ? ` — ${c.carpetas.map((h) => h.nombre).join(", ")}` : ""}
          </li>
        ))}
      </ul>

      {conectado ? (
        <div className={`${TARJETA} mt-6 p-5 sm:p-6 max-lg:mt-4 max-lg:p-4`}>
          <FormularioContratoNuevo />
        </div>
      ) : (
        <ConectarSharePoint accion={conectarParaCrearAction} />
      )}
    </div>
  );
}
