import Link from "next/link";
import { IconArrowLeft } from "@tabler/icons-react";
import { exigirAdmin } from "@/lib/contratos/autorizacion";
import { ANOS_FICHA, ANOS_SENSIBLES, MESES_POSTULANTES, porEliminar } from "@/lib/contratos/retencion";
import { TARJETA } from "@/lib/contratos/estilos";
import { formatearRut } from "@/lib/contratos/rut";
import BotonEliminarVencido from "@/components/contratos/BotonEliminarVencido";
import { DialogosFin } from "@/components/fin/dialogos";
import { limpiar } from "@/lib/limpieza/retencion";

export const dynamic = "force-dynamic";

const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", year: "numeric" });

function Seccion({ titulo, ayuda, vacio, children, n }: { titulo: string; ayuda: string; vacio: string; children: React.ReactNode; n: number }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-bold text-tinta">
        {titulo} <span className="font-normal text-gris">{n}</span>
      </h2>
      <p className="text-xs text-gris">{ayuda}</p>
      {n === 0 ? <p className={`${TARJETA} p-4 text-center text-sm text-gris`}>{vacio}</p> : <ul className={`${TARJETA} divide-y divide-borde`}>{children}</ul>}
    </section>
  );
}

/**
 * Lo que cumplió su plazo de conservación (lib/contratos/retencion.ts). Solo administradores, y
 * cada borrado se confirma: nada se elimina solo.
 */
export default async function PorEliminarPage() {
  await exigirAdmin();
  const [r, limpieza] = await Promise.all([porEliminar(), limpiar(true).catch(() => null)]);
  const sueltos = limpieza?.respaldos.rutas.length ?? 0;
  const resumenes = limpieza?.resumenes ?? 0;
  const errores = limpieza?.errores ?? 0;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <DialogosFin />
      <Link href="/contratos" className="inline-flex items-center gap-1.5 text-sm font-semibold text-gris hover:text-tinta">
        <IconArrowLeft size={16} /> Contratos
      </Link>
      <div>
        <h1 className="font-condensed text-3xl font-bold uppercase tracking-tight text-tinta">Por eliminar</h1>
        <p className="mt-1 max-w-2xl text-sm text-gris">
          Datos de ex-trabajadores y postulantes que cumplieron su plazo de conservación (Ley 21.719). Revisa y confirma cada uno: los archivos van a la
          papelera de SharePoint y la ficha no se puede recuperar.
        </p>
      </div>

      <Seccion
        titulo="Datos sensibles de ex-trabajadores"
        ayuda={`Más de ${ANOS_SENSIBLES} años de baja: exámenes de salud, antecedentes y psicosensotécnico, y banco, cuenta, previsión y AFP. La ficha y el contrato se quedan.`}
        vacio="Nadie cumplió este plazo."
        n={r.sensibles.length}
      >
        {r.sensibles.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <Link href={`/contratos/${f.contratoId}/acreditacion/${f.id}`} className="font-semibold text-tinta hover:text-naranjo">{f.nombre}</Link>
              <p className="text-xs text-gris">
                {formatearRut(f.rut)} · {f.contrato} · baja {fecha(f.baja)}{f.bajaAproximada ? " (aprox.)" : ""} · {f.archivosSensibles} archivo(s){f.datosReservados ? " + datos bancarios" : ""}
              </p>
            </div>
            <BotonEliminarVencido tipo="sensibles" id={f.id} texto="Eliminar datos sensibles" titulo={`¿Eliminar los datos sensibles de ${f.nombre}?`} ayuda={`Se borran ${f.archivosSensibles} archivo(s) de salud o antecedentes y los datos bancarios y previsionales. La ficha queda.`} />
          </li>
        ))}
      </Seccion>

      <Seccion
        titulo="Fichas de ex-trabajadores"
        ayuda={`Más de ${ANOS_FICHA} años de baja: la ficha completa con sus documentos y su carpeta de SharePoint.`}
        vacio="Nadie cumplió este plazo."
        n={r.fichas.length}
      >
        {r.fichas.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <Link href={`/contratos/${f.contratoId}/acreditacion/${f.id}`} className="font-semibold text-tinta hover:text-naranjo">{f.nombre}</Link>
              <p className="text-xs text-gris">{formatearRut(f.rut)} · {f.contrato} · baja {fecha(f.baja)}{f.bajaAproximada ? " (aprox.)" : ""}</p>
            </div>
            <BotonEliminarVencido tipo="ficha" id={f.id} texto="Eliminar ficha" titulo={`¿Eliminar la ficha de ${f.nombre}?`} ayuda="Se borra la ficha con su historial y su carpeta de SharePoint. No se puede deshacer desde el Core." />
          </li>
        ))}
      </Seccion>

      <Seccion
        titulo="Postulantes no contratados"
        ayuda={`Postularon hace más de ${MESES_POSTULANTES} meses y nunca tuvieron ficha en Nómina.`}
        vacio={r.errorPostulantes ?? "Nadie cumplió este plazo."}
        n={r.postulantes.length}
      >
        {r.postulantes.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-tinta">{p.nombre || "Sin nombre"}</p>
              <p className="text-xs text-gris">{p.cargo || "Sin cargo"} · postuló el {fecha(p.postulo)}</p>
            </div>
            <BotonEliminarVencido tipo="postulante" id={p.id} texto="Eliminar" titulo={`¿Eliminar la postulación de ${p.nombre || "este postulante"}?`} ayuda="Se borra de la lista de Reclutamiento." />
          </li>
        ))}
      </Seccion>

      <Seccion
        titulo="Limpieza del Core"
        ayuda="Lo que antes se borraba solo cada semana. Ahora espera que un administrador lo confirme."
        vacio={limpieza ? "No hay nada que limpiar." : "No se pudo revisar la limpieza."}
        n={(resumenes > 0 ? 1 : 0) + (sueltos > 0 ? 1 : 0) + (errores > 0 ? 1 : 0)}
      >
        {resumenes > 0 && (
          <li className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-tinta">{resumenes} resúmenes diarios de más de 90 días</p>
              <p className="text-xs text-gris">El resumen de correos y reuniones de «Mi Día». Solo se muestra el de hoy.</p>
            </div>
            <BotonEliminarVencido tipo="limpieza" id="resumenes" texto="Eliminar" titulo={`¿Eliminar ${resumenes} resúmenes diarios?`} ayuda="Se borran los resúmenes de más de 90 días. No se pueden recuperar." />
          </li>
        )}
        {sueltos > 0 && (
          <li className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-tinta">{sueltos} archivos sueltos de Rendir gastos</p>
              <p className="text-xs text-gris">Boletas que quedaron sin rendición hace más de 7 días (se quitó el gasto o se borró la rendición).</p>
            </div>
            <BotonEliminarVencido tipo="limpieza" id="respaldos" texto="Eliminar" titulo={`¿Eliminar ${sueltos} archivos sueltos?`} ayuda="Se borran del almacenamiento de Rendir gastos. No se pueden recuperar." />
          </li>
        )}
        {errores > 0 && (
          <li className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-tinta">{errores} errores anotados de más de 90 días</p>
              <p className="text-xs text-gris">El registro de errores que revisa la vigilancia del Core para avisar a soporte.</p>
            </div>
            <BotonEliminarVencido tipo="limpieza" id="errores" texto="Eliminar" titulo={`¿Eliminar ${errores} errores anotados?`} ayuda="Se borran los errores anotados de más de 90 días. No se pueden recuperar." />
          </li>
        )}
      </Seccion>
    </div>
  );
}
