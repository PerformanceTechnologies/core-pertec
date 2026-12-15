import CronogramaDelContrato from "./CronogramaDelContrato";
import HeroDelTablero from "./HeroDelTablero";
import IndicadoresClave from "./IndicadoresClave";
import RequiereAtencion from "./RequiereAtencion";
import { CifraMovil, PlegableMovil, TodoAlDia } from "@/components/movil/piezas";
import { EstadoMovil, TarjetaC } from "@/components/contratos/movil/piezas";
import { textoDePlazo } from "@/lib/contratos/plazos-modelo";
import {
  armarCronograma,
  armarIndicadores,
  armarLineaDeTiempo,
  armarModulos,
  avanceGeneral,
  reunirAtencion,
  saludDelContrato,
  textoDeInicio,
  type DatosDelTablero,
  type PlazosDelTablero,
  type ResponsablesDelTablero,
} from "@/lib/contratos/dashboard-modelo";

/**
 * Todo lo de arriba del dashboard: el estado general, los indicadores, el cronograma y lo que
 * requiere atención.
 *
 * Es presentacional: recibe los datos ya leídos y los pasa por las funciones puras de
 * dashboard-modelo.ts. Por eso la misma pieza sirve para la página real y para probarla con datos
 * de ejemplo sin tocar la base ni SharePoint.
 */
export default function BloqueSuperior({
  datos,
  plazos,
  responsables,
  contrato,
  hoy,
}: {
  datos: DatosDelTablero;
  plazos: PlazosDelTablero;
  responsables?: ResponsablesDelTablero;
  contrato: { nombre: string; fechaInicio: string | null; administrador: string | null; logo?: string | null };
  hoy: string;
}) {
  const modulos = armarModulos(datos, plazos, responsables);
  const general = avanceGeneral(modulos);

  const base = {
    modulos,
    acreditacion: datos.acreditacion,
    vehiculos: datos.vehiculos,
    logistica: datos.logistica,
    gastos: datos.gastos,
  };
  // La lista completa para contar y para el semáforo; la corta para mostrar.
  const todas = reunirAtencion({ ...base, limite: Infinity });
  const visibles = todas.slice(0, 8);

  const salud = saludDelContrato(todas, general.medidos);
  const filaDeAtencion = (a: (typeof todas)[number]) => (
    <TarjetaC
      key={a.clave}
      href={a.href}
      titulo={a.titulo}
      estado={<EstadoMovil texto={a.tono === "critico" ? "Urgente" : "Pronto"} tono={a.tono === "critico" ? "alerta" : "aviso"} />}
      meta={a.detalle}
    />
  );

  return (
    <>
    {/* Celular: cómo va (una cifra), qué hay que hacer (lo urgente primero) y cada módulo en una fila. */}
    <div className="space-y-5 lg:hidden">
      <CifraMovil
        etiqueta="Avance del contrato"
        valor={`${general.porcentaje}%`}
        tono={salud.tono === "critico" ? "text-alerta" : salud.tono === "ok" ? "text-ok" : ""}
        detalle={salud.titulo}
        secundarias={[
          { etiqueta: "Por atender", valor: todas.length, tono: todas.length > 0 ? "text-alerta" : "text-ok" },
          { etiqueta: "Módulos medidos", valor: `${general.medidos} de ${modulos.length}` },
        ]}
      />

      <section className="space-y-2.5">
        <h2 className="text-[15px] font-semibold text-tinta">¿Qué hay que hacer?</h2>
        {todas.length === 0 ? (
          <TodoAlDia texto="Todo al día. Nada vencido ni atrasado." />
        ) : (
          <>
            <ul className="space-y-2.5">{todas.slice(0, 4).map(filaDeAtencion)}</ul>
            {todas.length > 4 && (
              <PlegableMovil titulo={`Ver ${todas.length - 4} más`}>
                <ul className="space-y-2.5">{todas.slice(4).map(filaDeAtencion)}</ul>
              </PlegableMovil>
            )}
          </>
        )}
      </section>

      <section className="space-y-2.5">
        <h2 className="text-[15px] font-semibold text-tinta">Módulos</h2>
        <ul className="space-y-2.5">
          {modulos.map((m) => {
            const completo = m.avance.total > 0 && m.avance.subidos === m.avance.total;
            const plazoAprieta = m.plazo && !completo && m.plazo.estado !== "al_dia" ? m.plazo : null;
            return (
              <TarjetaC
                key={m.clave}
                href={m.href}
                titulo={m.nombre}
                derecha={m.avance.total > 0 ? `${m.avance.porcentaje}%` : undefined}
                estado={
                  m.alertas > 0 ? (
                    <EstadoMovil texto={`${m.alertas} ${m.alertas === 1 ? "aviso" : "avisos"}`} tono="alerta" />
                  ) : completo ? (
                    <EstadoMovil texto="Completo" tono="ok" />
                  ) : m.avance.total === 0 ? (
                    <EstadoMovil texto="Sin datos" tono="gris" />
                  ) : (
                    <EstadoMovil texto={`Faltan ${m.avance.pendientes}`} tono="aviso" />
                  )
                }
                meta={plazoAprieta ? `Límite: ${textoDePlazo(plazoAprieta)}` : m.avance.total > 0 ? `${m.avance.subidos} de ${m.avance.total} ${m.unidad}` : undefined}
              />
            );
          })}
        </ul>
      </section>
    </div>

    <div className="space-y-4 max-lg:hidden">
      <HeroDelTablero
        contrato={contrato.nombre}
        logo={contrato.logo ?? null}
        administrador={contrato.administrador}
        inicio={textoDeInicio(contrato.fechaInicio, hoy)}
        general={general}
        salud={salud}
        atenciones={todas}
        modulos={modulos}
      />

      <IndicadoresClave indicadores={armarIndicadores(datos, todas.length)} />

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1.35fr_1fr]">
        <CronogramaDelContrato
          linea={armarLineaDeTiempo(modulos, contrato.fechaInicio, hoy)}
          filas={armarCronograma(modulos)}
        />
        <RequiereAtencion items={visibles} total={todas.length} />
      </div>
    </div>
    </>
  );
}
