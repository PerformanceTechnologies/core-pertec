"use client";

import { createContext, useContext, useState } from "react";
import { IconUserDown } from "@tabler/icons-react";
import { Campo } from "@/components/fin/ui";
import { CAMPO } from "@/components/fin/estilos";

export interface FacturaParaCeder {
  /** Nombre del campo del formulario: «documentoId» (producción) o «emisionId» (pruebas). */
  campo: "documentoId" | "emisionId";
  valor: string;
  titulo: string;
  detalle: string;
  total: string;
  /** El correo que el Core usaría para el cliente (cobranza, DTE o general); null si no tiene ninguno. */
  correoCliente: string | null;
  /** Si no se puede ceder desde aquí, el motivo (la factura sale apagada). */
  bloqueo?: string | null;
}

const Contexto = createContext<{ elegida: FacturaParaCeder | null; elegir: (v: string) => void } | null>(null);

/** Guarda cuál factura está marcada, para que el campo del correo del cliente pueda traer el suyo. */
export function ProveedorCesion({ facturas, inicial, children }: { facturas: FacturaParaCeder[]; /** La factura que llega marcada (desde «Ceder» en Emitidos). */ inicial?: string; children: React.ReactNode }) {
  const [valor, setValor] = useState((facturas.find((f) => !f.bloqueo && f.valor === inicial) ?? facturas.find((f) => !f.bloqueo))?.valor ?? "");
  const elegida = facturas.find((f) => f.valor === valor) ?? null;
  return <Contexto.Provider value={{ elegida, elegir: setValor }}>{children}</Contexto.Provider>;
}

/** La lista de facturas que se pueden ceder (una se marca). */
export function ListaFacturasCesion({ facturas }: { facturas: FacturaParaCeder[] }) {
  const c = useContext(Contexto);
  return (
    <ul className="max-h-56 divide-y divide-borde overflow-auto rounded-xl border border-borde">
      {facturas.map((f) => (
        <li key={f.valor}>
          <label className={`flex items-center gap-3 px-3 py-2 text-sm ${f.bloqueo ? "cursor-not-allowed opacity-60" : ""}`} title={f.bloqueo ?? undefined}>
            <input type="radio" name={f.campo} value={f.valor} checked={c?.elegida?.valor === f.valor} onChange={() => c?.elegir(f.valor)} disabled={Boolean(f.bloqueo)} required />
            <span className="flex-1">{f.titulo} <span className="text-[11px] text-gris">{f.detalle}</span>{f.bloqueo && <span className="mt-0.5 block text-[11px] font-semibold text-aviso">{f.bloqueo}</span>}</span>
            <span className="tabular-nums text-gris">{f.total}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

/** «Correo del cliente (deudor)» con el botón para traer el que tiene el Core para el cliente de la factura marcada. */
export function CampoCorreoDeudor() {
  const c = useContext(Contexto);
  const [correo, setCorreo] = useState("");
  const delCliente = c?.elegida?.correoCliente ?? null;
  return (
    <Campo
      etiqueta="Correo del cliente (deudor)"
      ayuda={delCliente ? `Vacío = se usará ${delCliente}. Recibe copia de la cesión.` : "Este cliente no tiene correo cargado: escríbelo aquí. Recibe copia de la cesión."}
    >
      <input name="correoDeudor" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} className={CAMPO} placeholder={delCliente ?? "pagos@cliente.cl"} />
      <button
        type="button"
        disabled={!delCliente}
        onClick={() => delCliente && setCorreo(delCliente)}
        className="mt-1.5 inline-flex max-w-full items-center gap-1 truncate rounded-md px-1.5 py-1 text-[11px] font-semibold text-naranjo hover:bg-naranjo/10 disabled:cursor-not-allowed disabled:text-gris-suave disabled:hover:bg-transparent"
        title={delCliente ? "Escribe en el campo el correo que el Core tiene para el cliente de la factura marcada" : "El cliente de esta factura no tiene correo cargado en Contactos"}
      >
        <IconUserDown size={13} className="shrink-0" /> {delCliente ? `Traer correo del cliente (${delCliente})` : "Este cliente no tiene correo cargado"}
      </button>
    </Campo>
  );
}
