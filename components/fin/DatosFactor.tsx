"use client";

import { useState } from "react";
import { IconLink } from "@tabler/icons-react";
import { Campo, ComboContacto } from "@/components/fin/ui";
import { CAMPO } from "@/components/fin/estilos";

export interface ContactoParaFactor {
  id: string;
  nombre: string;
  rut: string | null;
  direccion: string | null;
  correo: string | null;
}

const limpio = (r: string | null | undefined) => (r ?? "").replace(/[.\s]/g, "").toUpperCase();

/**
 * Los datos del factor en su formulario. Se elige el contacto (empresa de factoring) y se traen su razón social, RUT,
 * dirección y correo; con un contacto elegido esos campos quedan de solo lectura: se cambian en Contactos y la cesión
 * siempre usa lo que dice el contacto. Sin contacto, se escriben a mano.
 */
export default function DatosFactor({ contactos, f }: { contactos: ContactoParaFactor[]; f?: { nombre: string; rut?: string | null; direccion?: string | null; correo?: string | null } }) {
  const inicial = f?.rut ? contactos.find((c) => limpio(c.rut) === limpio(f.rut)) ?? null : null;
  const [contactoId, setContactoId] = useState<string | null>(inicial?.id ?? null);
  const [nombre, setNombre] = useState(inicial?.nombre ?? f?.nombre ?? "");
  const [rut, setRut] = useState(inicial?.rut ?? f?.rut ?? "");
  const [direccion, setDireccion] = useState(inicial?.direccion ?? f?.direccion ?? "");
  const [correo, setCorreo] = useState(inicial?.correo ?? f?.correo ?? "");
  const enlazado = contactoId !== null;

  const elegir = (id: string | null) => {
    setContactoId(id);
    const c = contactos.find((x) => x.id === id);
    if (c) {
      setNombre(c.nombre);
      setRut(c.rut ?? "");
      setDireccion(c.direccion ?? "");
      setCorreo(c.correo ?? "");
    }
  };
  const solo = enlazado ? "cursor-not-allowed bg-tinta/[0.04] text-tinta/80" : "";

  return (
    <div className="space-y-3">
      <Campo etiqueta="Buscar en Contactos" ayuda="Elige la empresa de factoring: se traen su razón social, RUT, dirección y correo, y en Contactos queda marcada «Empresa de factoring».">
        <ComboContacto name="contactoId" opciones={contactos.map((c) => ({ id: c.id, nombre: c.nombre, rut: c.rut }))} inicial={inicial?.id ?? null} alCambiar={elegir} placeholder="Buscar el banco o la factoring por nombre o RUT…" />
      </Campo>
      {enlazado && (
        <p className="flex items-start gap-2 rounded-xl bg-sky-500/10 px-3 py-2 text-xs text-info">
          <IconLink size={14} className="mt-px shrink-0" /> Datos tomados del contacto. Para cambiarlos, edítalos en Contactos: la cesión siempre usa los datos actuales del contacto.
        </p>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        <Campo etiqueta="Nombre (razón social) *"><input name="nombre" required value={nombre} onChange={(e) => setNombre(e.target.value)} readOnly={enlazado} className={`${CAMPO} ${solo}`} placeholder="Banco de Chile" /></Campo>
        <Campo etiqueta="RUT del factor" ayuda="De la entidad que compra la factura"><input name="rut" value={rut} onChange={(e) => setRut(e.target.value)} readOnly={enlazado} className={`${CAMPO} ${solo}`} placeholder="97.004.000-5" /></Campo>
        <Campo etiqueta="Correo del factor"><input name="correo" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} readOnly={enlazado} className={`${CAMPO} ${solo}`} placeholder="cobranza@factor.cl" /></Campo>
        <Campo etiqueta="Dirección" ayuda="Máx. 70 caracteres"><input name="direccion" maxLength={70} value={direccion} onChange={(e) => setDireccion(e.target.value)} readOnly={enlazado} className={`${CAMPO} ${solo}`} placeholder="Calle y número, comuna" /></Campo>
      </div>
    </div>
  );
}
