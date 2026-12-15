import Link from "next/link";
import { notFound } from "next/navigation";
import { IconArrowLeft, IconChecklist, IconFiles } from "@tabler/icons-react";
import { Kpi, Seccion } from "@/components/fin/piezas";
import ErrorSharePoint from "@/components/repositorio-legal/ErrorSharePoint";
import { HOJA, IconoEnTile } from "@/components/repositorio-legal/Resumen";
import TablaDocumentos from "@/components/repositorio-legal/TablaDocumentos";
import { claseClave, ETIQUETA_CLAVE } from "@/components/repositorio-legal/Visual";
import { IconBuildingBank } from "@tabler/icons-react";
import { CifraMovil, ListaMovil, PlegableMovil, TarjetaMovil } from "@/components/movil/piezas";
import { datosDePagina } from "@/lib/repositorio-legal/pagina";
import { antiguedad, documentosClave, formatearFecha, resumirSociedad, RUTA_REPOSITORIO_LEGAL } from "@/lib/repositorio-legal/modelo";

export default async function FichaDeSociedad({ params }: { params: Promise<{ sociedad: string }> }) {
  const { sociedad: slug } = await params;
  const { permisos, repo, error } = await datosDePagina();
  if (!repo) return <ErrorSharePoint mensaje={error ?? ""} volver={`${RUTA_REPOSITORIO_LEGAL}/sociedades/${slug}`} />;
  const s = repo.sociedades.find((x) => x.slug === slug);
  if (!s) notFound();

  const r = resumirSociedad(repo.documentos, s.slug);
  const clave = documentosClave(repo.documentos, s.slug);
  const ok = clave.filter((c) => c.estado === "ok").length;
  const filtro = (estado: string) => `${RUTA_REPOSITORIO_LEGAL}/documentos?estado=${estado}&sociedad=${s.slug}`;

  const colorClave = { ok: "text-ok", por_vencer: "text-aviso", vencido: "text-alerta", falta: "text-gris" } as const;
  const filaClave = (c: (typeof clave)[number]) => (
    <TarjetaMovil
      key={c.tipo.id}
      titulo={c.tipo.nombre}
      estado={<span className={colorClave[c.estado]}>{ETIQUETA_CLAVE[c.estado]}</span>}
      meta={c.documento ? `emitido ${formatearFecha(c.documento.emision)}${c.documento.vence ? ` · vence ${formatearFecha(c.documento.vence)}` : ""}` : "No hay uno de este tipo"}
    />
  );
  const pendientesClave = clave.filter((c) => c.estado !== "ok");

  return (
    <div className="space-y-7 max-lg:space-y-6">
      {/* Celular: nombre, cómo está (una cifra) y lo que falta de los documentos clave. */}
      <div className="space-y-5 lg:hidden">
        <h2 className="text-xl font-semibold leading-tight text-tinta [overflow-wrap:anywhere]">{s.nombre}</h2>
        <CifraMovil
          etiqueta="Documentos clave al día"
          valor={`${ok}/${clave.length}`}
          tono={ok === clave.length ? "text-ok" : ""}
          secundarias={[
            { etiqueta: "Vencidos", valor: r.vencidos, tono: r.vencidos ? "text-alerta" : "" },
            { etiqueta: "Por vencer", valor: r.porVencer, tono: r.porVencer ? "text-aviso" : "" },
          ]}
        />
        {pendientesClave.length > 0 && (
          <section className="space-y-2.5">
            <h3 className="text-[15px] font-semibold text-tinta">Lo que falta</h3>
            <ListaMovil>{pendientesClave.map(filaClave)}</ListaMovil>
          </section>
        )}
        <PlegableMovil titulo="Todos los documentos clave" resumen={`${clave.length}`}>
          <ListaMovil tambienEscritorio>{clave.map(filaClave)}</ListaMovil>
        </PlegableMovil>
      </div>

      <section className={`${HOJA} p-5 max-lg:hidden`}>
        <Link href={RUTA_REPOSITORIO_LEGAL} className="inline-flex items-center gap-1 text-xs font-semibold text-gris hover:text-naranjo max-lg:min-h-11">
          <IconArrowLeft size={13} /> Resumen
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <IconoEnTile Icono={IconBuildingBank} tono={r.vencidos ? "alerta" : r.porVencer ? "aviso" : r.faltantes ? "naranjo" : "cian"} />
          <div className="min-w-0 flex-1">
            <h2 className="font-condensed text-3xl font-bold uppercase leading-tight tracking-tight text-tinta max-lg:text-2xl [overflow-wrap:anywhere]">{s.nombre}</h2>
            <p className="text-xs text-gris max-lg:hidden">SharePoint: SOCIEDADES / {s.carpeta}</p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5 max-lg:hidden">
        <Kpi etiqueta="Documentos clave" valor={`${ok}/${clave.length}`} detalle="al día" tono={ok === clave.length ? "text-ok" : "text-tinta"} />
        <Kpi etiqueta="Vencidos" valor={String(r.vencidos)} tono={r.vencidos ? "text-alerta" : "text-tinta"} href={filtro("vencido")} detalle="ver cuáles" />
        <Kpi etiqueta="Por vencer" valor={String(r.porVencer)} tono={r.porVencer ? "text-aviso" : "text-tinta"} href={filtro("por_vencer")} detalle="en 30 días" />
        <Kpi etiqueta="Sin fecha de emisión" valor={String(r.sinFecha)} tono={r.sinFecha ? "text-naranjo" : "text-tinta"} href={filtro("sin_fecha")} detalle="por completar" />
        <Kpi etiqueta="Última emisión" valor={r.ultimaEmision ? formatearFecha(r.ultimaEmision) : "—"} detalle={r.ultimaEmision ? antiguedad(r.ultimaEmision) : undefined} />
      </div>

      <div className="max-lg:hidden">
      <Seccion titulo="Documentos clave" icono={<IconChecklist size={15} />}>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {clave.map((c) => (
            <div key={c.tipo.id} className={`rounded-2xl border px-4 py-3 ${claseClave(c.estado)}`}>
              <div className="flex items-center gap-2">
                <p className="flex-1 text-sm font-semibold">{c.tipo.nombre}</p>
                <span className="text-[11px] font-bold uppercase tracking-wide">{ETIQUETA_CLAVE[c.estado]}</span>
              </div>
              <p className="mt-0.5 text-xs opacity-80">
                {c.documento ? `Emitido ${formatearFecha(c.documento.emision)}${c.documento.vence ? ` · vence ${formatearFecha(c.documento.vence)}` : ""}` : "No hay un documento de este tipo"}
              </p>
            </div>
          ))}
        </div>
      </Seccion>
      </div>

      <Seccion titulo={`Documentos · ${r.documentos}`} icono={<IconFiles size={15} />}>
        <TablaDocumentos documentos={repo.documentos.filter((d) => d.sociedad === s.slug && d.area !== "revisar")} sociedades={repo.sociedades} carpetas={repo.carpetas} permisos={{ subir: permisos.subir, editar: permisos.editar }} sociedadFija={s.slug} />
      </Seccion>
    </div>
  );
}
