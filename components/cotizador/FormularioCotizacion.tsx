import type { DatosNuevaCotizacion } from "@/lib/cotizador";
import { LARGO_MAXIMO_NOMBRE } from "@/lib/cotizador/nombre-cotizacion";
import { EMPRESAS } from "@/lib/cotizador/empresas";
import ClienteOdooInput from "./ClienteOdooInput";
import BotonEnviar from "@/components/BotonEnviar";

export default function FormularioCotizacion({
  accion,
  valoresPorDefecto,
  textoBoton,
}: {
  accion: (form: FormData) => void;
  valoresPorDefecto?: Partial<DatosNuevaCotizacion>;
  textoBoton: string;
}) {
  return (
    <form action={accion} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label className="block text-xs font-medium text-tinta/70">Nombre del proyecto</label>
        {/* maxLength en el campo Y normalización en el servidor: el atributo
            evita que alguien escriba 200 caracteres y vea 70 después de guardar,
            y el servidor es el que garantiza la regla (ver
            lib/cotizador/nombre-cotizacion.ts) — un atributo HTML no es una
            validación. uppercase por CSS para que se vea desde que se escribe
            cómo va a quedar guardado. */}
        <input
          name="nombre"
          required
          maxLength={LARGO_MAXIMO_NOMBRE}
          defaultValue={valoresPorDefecto?.nombre}
          placeholder="VULCANIZACIÓN CV-01 CHANCADO PRIMARIO"
          className="mt-1 w-full rounded-lg border border-borde px-3 py-2 text-sm max-lg:min-h-11 uppercase outline-none focus:border-naranjo/50"
        />
        <p className="mt-1 text-[10px] text-tinta/40 max-lg:hidden">
          En mayúsculas y hasta {LARGO_MAXIMO_NOMBRE} caracteres, para que el listado se lea de un barrido.
        </p>
      </div>

      <div>
        <label className="block text-xs font-medium text-tinta/70">Empresa</label>
        <select
          name="empresa"
          defaultValue={valoresPorDefecto?.empresa ?? EMPRESAS[0]}
          className="mt-1 w-full rounded-lg border border-borde bg-white px-3 py-2 text-sm max-lg:min-h-11 outline-none focus:border-naranjo/50"
        >
          {EMPRESAS.map((e) => (
            <option key={e} value={e}>
              {e}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-xs font-medium text-tinta/70">Cliente</label>
        <ClienteOdooInput
          name="cliente"
          defaultValue={valoresPorDefecto?.cliente ?? ""}
          placeholder="Antofagasta Minerals — AMSA"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-tinta/70">Faena / locación</label>
        <input
          name="faena"
          defaultValue={valoresPorDefecto?.faena ?? ""}
          placeholder="Minera Antucoya"
          className="mt-1 w-full rounded-lg border border-borde px-3 py-2 text-sm max-lg:min-h-11 outline-none focus:border-naranjo/50"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-tinta/70">Tipo de servicio</label>
        <select
          name="tipoServicio"
          defaultValue={valoresPorDefecto?.tipoServicio ?? "spot"}
          className="mt-1 w-full rounded-lg border border-borde bg-white px-3 py-2 text-sm max-lg:min-h-11 outline-none focus:border-naranjo/50"
        >
          <option value="spot">SPOT (mensual)</option>
          <option value="contrato_permanente">Contrato permanente</option>
          {/* La obra tiene su propio editor: turnos y horas-hombre en vez de
              meses, y equipo mayor cobrado por día. Ver lib/cotizador/obra. */}
          <option value="spot_turnos">Obra por turnos</option>
        </select>
      </div>

      <div className="sm:col-span-2">
        <BotonEnviar
          cargando="Guardando..."
          className="rounded-lg bg-naranjo px-4 py-2 text-sm font-semibold uppercase tracking-wide text-white transition hover:bg-naranjo-suave max-lg:min-h-11 max-lg:w-full"
        >
          {textoBoton}
        </BotonEnviar>
      </div>
    </form>
  );
}
