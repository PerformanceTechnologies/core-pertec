"use client";

import { useState } from "react";
import { IconAlertTriangle } from "@tabler/icons-react";
import { Campo } from "@/components/fin/ui";
import { CAMPO } from "@/components/fin/estilos";

export interface FactorParaCeder {
  id: string;
  nombre: string;
  rut: string | null;
  direccion: string | null;
  correo: string | null;
}

/**
 * Los campos del factor en el formulario de cesión. Al elegir un factor se llenan solos con sus datos (se pueden corregir
 * antes de ceder); sin factor, se escriben a mano. Los nombres de los campos son los de siempre: la acción no cambia.
 * `children` (el correo del cliente) va en segundo lugar de la grilla, junto al selector.
 */
export default function CamposFactor({ factores, children }: { factores: FactorParaCeder[]; children?: React.ReactNode }) {
  const [factorId, setFactorId] = useState("");
  const [rut, setRut] = useState("");
  const [nombre, setNombre] = useState("");
  const [direccion, setDireccion] = useState("");
  const [correo, setCorreo] = useState("");
  const elegido = factores.find((f) => f.id === factorId) ?? null;
  const faltan = elegido ? [!elegido.rut && "RUT", !elegido.direccion && "dirección", !elegido.correo && "correo"].filter(Boolean) as string[] : [];

  const elegir = (id: string) => {
    setFactorId(id);
    const f = factores.find((x) => x.id === id);
    if (f) {
      setRut(f.rut ?? "");
      setNombre(f.nombre);
      setDireccion(f.direccion ?? "");
      setCorreo(f.correo ?? "");
    } else {
      setRut("");
      setNombre("");
      setDireccion("");
      setCorreo("");
    }
  };

  return (
    <>
      <Campo etiqueta="Factor" ayuda="Al elegirlo se llenan solos su RUT, razón social, dirección y correo. Revísalos antes de ceder.">
        <select name="factorId" value={factorId} onChange={(e) => elegir(e.target.value)} className={CAMPO}>
          <option value="">— Escribir los datos abajo —</option>
          {factores.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}
        </select>
      </Campo>
      {children}
      {faltan.length > 0 && (
        <p className="flex items-start gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-aviso sm:col-span-2">
          <IconAlertTriangle size={14} className="mt-px shrink-0" /> A este factor le falta: {faltan.join(", ")}. Complétalo abajo o en Configuración › Cuentas y factores.
        </p>
      )}
      <Campo etiqueta="RUT del factor"><input name="cesionarioRut" value={rut} onChange={(e) => setRut(e.target.value)} className={CAMPO} placeholder="76123456-7" /></Campo>
      <Campo etiqueta="Razón social del factor"><input name="cesionarioNombre" value={nombre} onChange={(e) => setNombre(e.target.value)} className={CAMPO} /></Campo>
      <Campo etiqueta="Dirección del factor"><input name="cesionarioDireccion" value={direccion} onChange={(e) => setDireccion(e.target.value)} className={CAMPO} /></Campo>
      <Campo etiqueta="Correo del factor"><input name="cesionarioCorreo" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} className={CAMPO} /></Campo>
    </>
  );
}
