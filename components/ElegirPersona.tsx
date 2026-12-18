"use client";

import { useEffect, useState } from "react";
import { listarPersonasAction, type PersonaDelCore } from "@/app/(protegido)/acciones-personas";

// Un selector de personas del Core en lugar de un campo de texto libre. Guarda el correo (responsables: así lo
// entienden los filtros «míos», el seguimiento de cotizaciones y las tareas) o el nombre tal cual (conductores: así se
// muestra y así calzan los avisos de flota). «Otra persona…» deja escribir a mano a quien no es usuario, y un valor
// antiguo que no calza con nadie se conserva como opción para no perderlo al guardar.

let cache: Promise<PersonaDelCore[]> | null = null;
const cargar = () => (cache ??= listarPersonasAction().catch(() => []));

const OTRA = "__otra__";

export default function ElegirPersona({
  name,
  defaultValue,
  guardar,
  className,
  vacio = "— Nadie —",
  placeholder = "Nombre",
  autoFocus,
}: {
  name: string;
  defaultValue?: string | null;
  guardar: "correo" | "nombre";
  className: string;
  vacio?: string;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const [personas, setPersonas] = useState<PersonaDelCore[] | null>(null);
  const inicial = (defaultValue ?? "").trim();
  const [valor, setValor] = useState(inicial);
  const [aMano, setAMano] = useState(false);

  useEffect(() => {
    let vivo = true;
    cargar().then((p) => vivo && setPersonas(p));
    return () => {
      vivo = false;
    };
  }, []);

  const valorDe = (p: PersonaDelCore) => (guardar === "correo" ? p.correo : p.nombre);
  const calza = (p: PersonaDelCore) => valorDe(p).toLowerCase() === inicial.toLowerCase();
  // Un responsable antiguo escrito como nombre: se muestra la persona que se llama así, y se guarda su correo.
  const porNombre = guardar === "correo" && inicial && !inicial.includes("@") ? personas?.find((p) => p.nombre.toLowerCase() === inicial.toLowerCase()) : undefined;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- se ajusta una vez, cuando llega la lista
    if (porNombre) setValor(porNombre.correo);
  }, [porNombre]);

  if (!personas) return <input name={name} defaultValue={inicial} className={className} placeholder={placeholder} autoFocus={autoFocus} />;
  if (aMano) return <input name={name} value={valor} onChange={(e) => setValor(e.target.value)} className={className} placeholder={placeholder} autoFocus />;

  const antiguo = inicial && !porNombre && !personas.some(calza) ? inicial : null;
  // El select elige por correo (único); lo que se envía va en el campo oculto: el correo o el nombre.
  const elegida = personas.find((p) => valorDe(p).toLowerCase() === valor.toLowerCase());
  return (
    <>
      <input type="hidden" name={name} value={valor} />
      <select
        aria-label={placeholder}
        value={elegida ? elegida.correo : valor}
        onChange={(e) => {
          if (e.target.value === OTRA) {
            setValor("");
            setAMano(true);
            return;
          }
          const p = personas.find((x) => x.correo === e.target.value);
          setValor(p ? valorDe(p) : e.target.value);
        }}
        className={className}
        autoFocus={autoFocus}
      >
        <option value="">{vacio}</option>
        {antiguo && <option value={antiguo}>{antiguo} (no es usuario del Core)</option>}
        {personas.map((p) => (
          <option key={p.correo} value={p.correo}>
            {p.nombre}
          </option>
        ))}
        <option value={OTRA}>Otra persona…</option>
      </select>
    </>
  );
}
