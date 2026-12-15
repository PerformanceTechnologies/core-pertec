import { CifraMovil, PlegableMovil, TodoAlDia } from "@/components/movil/piezas";
import { EstadoMovil, TarjetaC } from "./piezas";

export interface AvisoMovil {
  clave: string;
  /** Quién: la persona o la patente. */
  titulo: string;
  /** Qué: «Licencia · venció hace 3 días». */
  detalle: string;
  href: string;
  /** Ya pasó (rojo) o está por pasar (ámbar). */
  vencido: boolean;
}

const VISIBLES = 3;

/**
 * Lo de arriba de Acreditación (personas o vehículos) en el celular: cómo vamos en UNA cifra
 * (% acreditado) y qué hay que hacer (los avisos, lo más urgente primero). Solo lg:hidden.
 */
export default function ResumenAcreditacionMovil({
  etiqueta,
  acreditados,
  activos,
  palabra,
  documentos,
  avisos,
}: {
  /** «Personas acreditadas», «Vehículos acreditados». */
  etiqueta: string;
  acreditados: number;
  activos: number;
  /** «acreditadas» / «acreditados». */
  palabra: string;
  /** % de documentos cargados y vigentes de los activos. */
  documentos: number;
  avisos: AvisoMovil[];
}) {
  const pct = activos === 0 ? 0 : Math.round((acreditados / activos) * 100);
  const vencidos = avisos.filter((a) => a.vencido).length;
  const fila = (a: AvisoMovil) => (
    <TarjetaC
      key={a.clave}
      href={a.href}
      titulo={a.titulo}
      estado={<EstadoMovil texto={a.vencido ? "Vencido" : "Por vencer"} tono={a.vencido ? "alerta" : "aviso"} />}
      meta={a.detalle}
    />
  );

  return (
    <div className="mt-5 space-y-5 lg:hidden">
      <CifraMovil
        etiqueta={etiqueta}
        valor={`${pct}%`}
        tono={activos > 0 && acreditados === activos ? "text-ok" : ""}
        detalle={`${acreditados} de ${activos} ${palabra}`}
        secundarias={[
          { etiqueta: "Documentos", valor: `${documentos}%` },
          { etiqueta: "Vencidos", valor: vencidos, tono: vencidos > 0 ? "text-alerta" : "text-ok" },
        ]}
      />

      {activos > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-[15px] font-semibold text-tinta">¿Qué hay que hacer?</h2>
          {avisos.length === 0 ? (
            <TodoAlDia texto="Nada vencido ni por vencer." />
          ) : (
            <>
              <ul className="space-y-2.5">{avisos.slice(0, VISIBLES).map(fila)}</ul>
              {avisos.length > VISIBLES && (
                <PlegableMovil titulo={`Ver ${avisos.length - VISIBLES} avisos más`}>
                  <ul className="space-y-2.5">{avisos.slice(VISIBLES).map(fila)}</ul>
                </PlegableMovil>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
