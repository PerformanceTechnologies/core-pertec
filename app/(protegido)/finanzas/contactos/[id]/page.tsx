import { notFound } from "next/navigation";
import FichaContacto from "@/components/contactos/FichaContacto";
import { HOJA } from "@/components/contactos/Visual";
import { TarjetaPagoCliente } from "@/components/fin/PagoCliente";
import { puedeVerApp } from "@/lib/autorizacion";
import { exigirAccesoContactos, listarContactos, obtenerContacto } from "@/lib/contactos";
import { SLUG_APP_FIN } from "@/lib/fin/datos";
import { pagoDeCliente, type PagoDeEmpresa } from "@/lib/fin/comportamiento-pago-datos";
import { correosDeContacto } from "@/lib/correos-historial";
import { listarEmpresas } from "@/lib/empresas";
import CorreosDelContacto from "@/components/correo/CorreosDelContacto";

export default async function FichaContactoPage({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirAccesoContactos();
  const { id } = await params;
  const [contacto, todos, verPagos, correos, listaEmpresas] = await Promise.all([obtenerContacto(id), listarContactos(), puedeVerApp(usuario, SLUG_APP_FIN), correosDeContacto(id, { limite: 20 }), listarEmpresas()]);
  if (!contacto) notFound();
  const mandantes = todos.filter((c) => c.activo).filter((c) => c.esMandante).map((c) => ({ id: c.id, razonSocial: c.razonSocial, rut: c.rut, esMandante: true, sigla: c.sigla }));
  const empresas = todos.filter((c) => c.tipoPersona === "empresa" && c.activo).map((c) => ({ id: c.id, razonSocial: c.razonSocial, rut: c.rut, esMandante: c.esMandante, sigla: c.sigla }));
  // La empresa de esta persona, o las personas que dicen ser contacto de esta empresa.
  const empresa = contacto.empresaId ? todos.find((c) => c.id === contacto.empresaId) ?? null : null;
  const vinculados = todos.filter((c) => c.empresaId === contacto.id && c.activo).map((c) => ({ id: c.id, nombre: c.razonSocial, correo: c.correo, telefono: c.telefono }));
  // Cómo paga: solo para quien ve Gestión financiera, y si falla la lectura la ficha se muestra igual.
  let pagos: PagoDeEmpresa[] = [];
  if (verPagos && contacto.esCliente) {
    pagos = await pagoDeCliente(id).catch((e) => {
      console.warn("[contactos] cómo paga:", e instanceof Error ? e.message : e);
      return [];
    });
  }
  return (
    <FichaContacto
      contacto={contacto}
      empresas={empresas}
      mandantes={mandantes}
      empresa={empresa ? { id: empresa.id, razonSocial: empresa.razonSocial } : null}
      vinculados={vinculados}
      pago={
        pagos.length > 0 ? (
          <div className="space-y-5 max-lg:space-y-3">
            {pagos.map((x) => <TarjetaPagoCliente key={x.empresaId} pago={x.pago} empresa={x.empresaNombre} clase={HOJA} />)}
          </div>
        ) : null
      }
      correos={<CorreosDelContacto correos={correos} empresas={new Map(listaEmpresas.map((e) => [e.id, e.nombre]))} />}
    />
  );
}
