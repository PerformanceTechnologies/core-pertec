"use client";

import { clp, clpCorto } from "@/lib/fin/reglas";
import { TARJETA } from "@/lib/estilos";
import Globo, { Linea } from "./Globo";

/** Con qué caja se quedaría la empresa si hoy entrara todo lo que le deben y pagara todo lo que debe. */
export default function Posicion({ caja, porCobrar, porPagar }: { caja: number; porCobrar: number; porPagar: number }) {
  const final = caja + porCobrar - porPagar;
  const pasos = [
    { nombre: "Caja en bancos", desde: 0, hasta: caja, valor: caja, color: "bg-tinta/45" },
    { nombre: "Más por cobrar", desde: caja, hasta: caja + porCobrar, valor: porCobrar, color: "bg-teal" },
    { nombre: "Menos por pagar", desde: final, hasta: caja + porCobrar, valor: -porPagar, color: "bg-naranjo" },
    { nombre: "Quedaría", desde: 0, hasta: final, valor: final, color: final < 0 ? "bg-alerta" : "bg-tinta/85" },
  ];
  const minimo = Math.min(0, caja, final);
  const ancho = Math.max(1, Math.max(0, caja, caja + porCobrar, final) - minimo);
  return (
    <section className={`${TARJETA} p-4 lg:p-5`}>
      <h3 className="text-sm font-bold text-tinta">Si hoy se cobra y se paga todo</h3>
      <ul className="mt-2 space-y-2">
        {pasos.map((p, i) => (
          <li key={p.nombre} className={i === 3 ? "border-t border-borde pt-2" : ""}>
            <Globo contenido={<Linea nombre={p.nombre} valor={clp(p.valor)} />}>
              <div className="flex items-baseline justify-between gap-3 text-[12.5px]">
                <span className={i === 3 ? "font-bold text-tinta" : "text-gris"}>{p.nombre}</span>
                <span className={`tabular-nums ${i === 3 ? `text-base font-bold ${final < 0 ? "text-alerta" : "text-tinta"}` : "font-semibold text-tinta"}`}>{clpCorto(p.valor)}</span>
              </div>
              <div className="relative mt-1 h-2 rounded-[4px] bg-tinta/[0.05]">
                <span
                  className={`absolute top-0 h-2 rounded-[4px] ${p.color} transition-all duration-300 ease-out motion-reduce:transition-none`}
                  style={{ left: `${((Math.min(p.desde, p.hasta) - minimo) / ancho) * 100}%`, width: `${(Math.abs(p.hasta - p.desde) / ancho) * 100}%` }}
                />
              </div>
            </Globo>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] text-gris">Solo facturas abiertas: no incluye sueldos, impuestos ni cuotas de créditos.</p>
    </section>
  );
}
