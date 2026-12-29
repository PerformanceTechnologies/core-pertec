import Link from "next/link";
import { IconEye, IconReceipt2, IconRefresh } from "@tabler/icons-react";
import { guardarHonorarioAction, ligarExactasAction, traerHonorariosAction } from "@/app/(protegido)/gestion-financiera/acciones-honorarios";
import { Chip, Monto, TD, TH, Vacio } from "@/components/fin/piezas";
import { BotonAccion, Campo, ConVentana, FormAccion } from "@/components/fin/ui";
import { BOTON, BOTON_SEC } from "@/components/fin/estilos";
import { CAMPO } from "@/lib/estilos";
import type { VistaFin } from "@/lib/fin/datos";
import { cargosDelBanco, leerHonorarios, pagosUsados, type Honorario } from "@/lib/fin/honorarios";
import { candidatosDe, claveEnlace, enlaceVigente, exactosSinDuda, type Candidato } from "@/lib/fin/honorarios-cruce";
import { clp, fechaCl, sumarDias } from "@/lib/fin/reglas";

const FILTROS = [
  { id: "todas", nombre: "Todas" },
  { id: "sin-proyecto", nombre: "Sin proyecto" },
  { id: "sin-pago", nombre: "Sin pago" },
] as const;

const FILA = `${TD} whitespace-nowrap !py-0.5 !align-middle`;
const CHICO = "inline-flex h-6 min-w-16 items-center justify-center rounded-md border border-borde px-2 text-[11.5px] font-semibold text-tinta/80 transition hover:text-tinta max-lg:h-11";
const ICONO = "inline-flex size-6 items-center justify-center rounded-md border border-borde text-tinta/70 transition hover:text-tinta max-lg:size-11";

const textoCandidato = (c: Candidato) =>
  `${fechaCl(c.fecha)} · ${clp(c.monto)} · ${c.glosa.slice(0, 40)}${c.exacto ? " · calza exacto" : c.modo === "dentro" ? " · dentro de este cargo" : c.diferencia ? ` · difiere en ${clp(Math.abs(c.diferencia))}` : ""}`;

/** Boletas de honorarios recibidas: cada una con su proyecto, tipo de gasto y pago. Solo la ve la administración. */
export default async function Honorarios({ v, ruta, anio, filtro }: { v: VistaFin; ruta: string; anio: number; filtro: string }) {
  const todas = await leerHonorarios(v.empresa.id);
  if (!todas) return <p className="rounded-xl bg-amber-500/[0.1] px-3 py-3 text-sm font-medium text-aviso">Falta correr la migración 0033 (supabase/fin/0033_honorarios.sql) en la base de datos.</p>;

  const anioActual = Number(v.hoy.slice(0, 4));
  const boletas = todas.filter((b) => b.fecha.startsWith(String(anio)));
  const cargos = await cargosDelBanco(v, sumarDias(`${anio}-01-01`, -60));
  const porId = new Map(cargos.map((c) => [c.id, c]));
  const usados = pagosUsados(todas, cargos);
  const pagoDe = (b: Honorario) => (b.enlace && enlaceVigente(b.enlace, porId.get(b.enlace.movimientoId)) ? { ...b.enlace, cargo: porId.get(b.enlace.movimientoId)! } : null);

  const vigentes = boletas.filter((b) => !b.nula);
  const sinProyecto = vigentes.filter((b) => !b.proyectoId);
  const sinPago = vigentes.filter((b) => !pagoDe(b));
  const visibles = filtro === "sin-proyecto" ? sinProyecto : filtro === "sin-pago" ? sinPago : boletas;
  // Solo los años con boletas guardadas (y el actual): el selector aparece cuando hay más de uno.
  const anios = [...new Set([anioActual, anio, ...todas.map((b) => Number(b.fecha.slice(0, 4)))])].sort();

  const proyectos = v.proyectos.filter((p) => p.estado === "activo" || boletas.some((b) => b.proyectoId === p.id));
  const nombreProyecto = (id: string | null) => v.proyectos.find((p) => p.id === id)?.nombre ?? "Sin proyecto";
  const nombreSub = (id: string | null) => v.subcategorias.find((s) => s.id === id)?.nombre ?? null;

  const grupos = v.categorias
    .filter((c) => c.activa && c.sentido !== "ingreso" && c.afectaResultado)
    .sort((a, b) => a.orden - b.orden)
    .map((c) => ({ nombre: c.nombre, subs: v.subcategorias.filter((s) => s.categoriaId === c.id && s.activa) }))
    .filter((g) => g.subs.length > 0);
  const subPorDefecto = v.subcategorias.find((s) => s.nombre === "Boletas Honorarios Admin" && s.activa)?.id ?? "";
  const general = v.proyectos.find((p) => p.esGeneral)?.id ?? "";

  const campos = (proyectoId: string, subcategoriaId: string) => (
    <div className="grid gap-3 sm:grid-cols-2">
      <Campo etiqueta="Proyecto">
        <select name="proyectoId" defaultValue={proyectoId} className={CAMPO}>
          <option value="">— Elegir —</option>
          {proyectos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
      </Campo>
      <Campo etiqueta="Tipo de gasto">
        <select name="subcategoriaId" defaultValue={subcategoriaId} className={CAMPO}>
          <option value="">— Elegir —</option>
          {grupos.map((g) => (
            <optgroup key={g.nombre} label={g.nombre}>
              {g.subs.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </optgroup>
          ))}
        </select>
      </Campo>
    </div>
  );

  const exactas = exactosSinDuda(todas.filter((b) => !b.nula && !pagoDe(b)), cargos, usados).filter((x) => boletas.some((b) => b.id === x.boletaId));
  const boletaDe = new Map(boletas.map((b) => [b.id, b]));
  const enlace = (a: number, f: string) => `${ruta}?ver=honorarios&anio=${a}${f === "todas" ? "" : `&estado=${f}`}`;
  const pastilla = (activa: boolean) => `rounded-full px-3 py-1.5 text-xs font-bold transition max-lg:flex max-lg:min-h-11 max-lg:items-center ${activa ? "bg-tinta text-crema" : "bg-tinta/[0.06] text-tinta/75 hover:text-tinta"}`;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {anios.length > 1 && anios.map((a) => <Link key={a} href={enlace(a, filtro)} aria-current={a === anio ? "page" : undefined} className={pastilla(a === anio)}>{a}</Link>)}
        {anios.length > 1 && <span className="h-4 w-px bg-borde" />}
        {FILTROS.map((f) => (
          <Link key={f.id} href={enlace(anio, f.id)} aria-current={filtro === f.id ? "page" : undefined} className={pastilla(filtro === f.id)}>
            {f.nombre}{f.id === "sin-proyecto" ? ` (${sinProyecto.length})` : f.id === "sin-pago" ? ` (${sinPago.length})` : ""}
          </Link>
        ))}
        <span className="flex-1" />
        {exactas.length > 0 && (
          <ConVentana boton={`Ligar ${exactas.length} que calzan exacto`} titulo="Ligar los pagos que calzan exacto" descripcion="Mismo RUT y mismo monto líquido, sin otra boleta que pueda ser. Se puede deshacer una por una." className={BOTON_SEC}>
            <FormAccion accion={ligarExactasAction} textoBoton={`Ligar ${exactas.length}`}>
              <ul className="max-h-64 space-y-1 overflow-y-auto text-[13px]">
                {exactas.map((x) => {
                  const b = boletaDe.get(x.boletaId)!;
                  return (
                    <li key={b.id}>
                      <input type="hidden" name="id" value={b.id} />
                      <strong className="text-tinta">{b.nombre ?? b.rut}</strong> · N° {b.folio} → {textoCandidato(x.candidato)}
                    </li>
                  );
                })}
              </ul>
              <p className="text-xs text-gris">Para las que aún no tienen proyecto ni tipo:</p>
              {campos(general, subPorDefecto)}
            </FormAccion>
          </ConVentana>
        )}
        <BotonAccion accion={traerHonorariosAction.bind(null, anio)} className={BOTON} titulo="Importa desde el SII los últimos meses y guarda las boletas del año">
          <IconRefresh size={15} /> Traer del SII
        </BotonAccion>
      </div>

      {boletas.length === 0 ? (
        <Vacio titulo={`Sin boletas de ${anio}`} texto="Usa «Traer del SII» para cargarlas desde SimpleFactura." icono={<IconReceipt2 size={24} stroke={1.6} />} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-borde bg-superficie">
          <table className="w-full min-w-[52rem]">
            <thead>
              <tr className="border-b border-borde">
                <th className={TH}>Fecha</th><th className={TH}>N°</th><th className={TH}>Emisor</th>
                <th className={`${TH} text-right`}>Bruto</th><th className={`${TH} text-right`}>Retención</th><th className={`${TH} text-right`}>Líquido</th>
                <th className={TH}>Proyecto y tipo</th><th className={TH}>Pago</th><th className={TH}></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borde">
              {visibles.map((b) => {
                const pago = pagoDe(b);
                const candidatos = b.nula ? [] : candidatosDe(b, cargos, pagosUsados(todas, cargos, b.id));
                const actual = pago ? claveEnlace(pago.movimientoId, pago.idLinea) : "";
                // Las «dentro» son solo nóminas donde podría ir: no se cuentan como calce.
                const calzan = candidatos.filter((c) => c.modo !== "dentro").length;
                const tipo = nombreSub(b.subcategoriaId);
                return (
                  <tr key={b.id} className={b.nula ? "opacity-50" : undefined}>
                    <td className={FILA}>{fechaCl(b.fecha)}</td>
                    <td className={`${FILA} text-gris`}>{b.folio}</td>
                    <td className={`${FILA} max-w-56 truncate font-semibold text-tinta`} title={`${b.nombre ?? ""} · ${b.rut}`}>{b.nombre ?? b.rut}</td>
                    <td className={`${FILA} text-right font-semibold`}><Monto valor={b.bruto} /></td>
                    <td className={`${FILA} text-right`}><Monto valor={b.retencion} /></td>
                    <td className={`${FILA} text-right`}><Monto valor={b.liquido} /></td>
                    <td className={`${FILA} max-w-60 truncate`} title={b.proyectoId ? `${nombreProyecto(b.proyectoId)}${tipo ? ` · ${tipo}` : ""}` : undefined}>
                      {b.proyectoId ? <><span className="text-tinta">{nombreProyecto(b.proyectoId)}</span>{tipo && <span className="text-gris"> · {tipo}</span>}</> : <span className="text-gris">—</span>}
                    </td>
                    <td className={FILA} title={pago?.cargo.glosa}>
                      {b.nula ? <Chip texto="Nula" tono="bg-tinta/[0.06] text-gris" /> : pago ? (
                        <span className="text-tinta">{fechaCl(pago.cargo.fecha)}</span>
                      ) : (
                        <span className="text-gris">{calzan > 0 ? `${calzan} que calza(n)` : "—"}</span>
                      )}
                    </td>
                    <td className={`${FILA} text-right`}>
                      <span className="inline-flex items-center justify-end gap-1.5">
                        <a href={`/api/finanzas/honorarios/${b.id}/pdf`} target="_blank" rel="noopener" title="Ver la boleta" aria-label={`Ver la boleta N° ${b.folio}`} className={ICONO}>
                          <IconEye size={15} />
                        </a>
                        {!b.nula && (
                          <ConVentana boton={pago || b.proyectoId ? "Editar" : "Asignar"} titulo={`Boleta N° ${b.folio}`} descripcion={`${b.nombre ?? b.rut} · bruto ${clp(b.bruto)} · líquido ${clp(b.liquido)}`} className={CHICO}>
                            <FormAccion accion={guardarHonorarioAction.bind(null, b.id)}>
                              {campos(b.proyectoId ?? "", b.subcategoriaId ?? subPorDefecto)}
                              <Campo etiqueta="Pago del banco" ayuda="Al ligarlo, ese pago queda con este proyecto y tipo. «Sin pago» lo deja como estaba.">
                                <select name="pago" defaultValue={actual} className={CAMPO}>
                                  <option value="">Sin pago ligado</option>
                                  {pago && !candidatos.some((c) => claveEnlace(c.movimientoId, c.idLinea) === actual) && <option value={actual}>{fechaCl(pago.cargo.fecha)} · {pago.cargo.glosa.slice(0, 40)} · ligado</option>}
                                  {candidatos.map((c) => <option key={claveEnlace(c.movimientoId, c.idLinea)} value={claveEnlace(c.movimientoId, c.idLinea)}>{textoCandidato(c)}</option>)}
                                </select>
                              </Campo>
                            </FormAccion>
                          </ConVentana>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
