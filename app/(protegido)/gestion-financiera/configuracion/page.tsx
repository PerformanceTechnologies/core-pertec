import { IconBell, IconBuilding, IconBuildingBank, IconCalculator, IconChevronRight, IconCreditCard, IconFileText, IconSparkles, IconTruckDelivery, IconPlus, IconReceipt2, IconSend, IconShoppingCart, IconUsers } from "@tabler/icons-react";
import { plantillasDeCondiciones, type PlantillaCondiciones } from "@/lib/fin/plantillas-condiciones";
import { FALTA_SQL_AVISOS, avisosDeHoy, configAvisosArriendo, type AvisoPendiente, type ConfigAvisosArriendo } from "@/lib/fin/avisos-arriendo";
import { DEFINICION_AVISO } from "@/lib/avisos/modelo";
import { configComprasMes, type ConfigComprasMes } from "@/lib/fin/automatizaciones/compras-mes";
import ComprasMesExcel from "@/components/fin/ComprasMesExcel";
import { candidatosDeFlujo, type PersonaFlujo } from "@/lib/fin/flujos";
import { MAX_CARACTERES_GENERALES } from "@/lib/fin/modelo";
import { RUTA_FIN, cargarVista, contextoFin, type Categoria, type Perfil, type Subcategoria } from "@/lib/fin/datos";
import { perfilDeEmpresa } from "@/lib/fin/empresa-perfil";
import { clp, fechaCl, sumarDias } from "@/lib/fin/reglas";
import { aciertoIa, proponerReglas, type Clasificado } from "@/lib/fin/clasificacion";
import { TABLA_ESCRITORIO, TARJETA } from "@/lib/estilos";
import { borrarPlantillaAction, enviarEjemploAvisoAction, guardarAvisosArriendoAction, guardarPlantillaAction, crearReglaPropuestaAction, traerHistoriaBancoAction, eliminarReglaAction, guardarIaAction, guardarCategoriaAction, guardarCuentaAction, guardarFactorAction, guardarParametrosAction, guardarPerfilAction, guardarPerfilEmpresaAction, guardarReglaAction, guardarSubcategoriaAction } from "../acciones-config";
import { Pestanas, Seccion, TD, TH } from "@/components/fin/piezas";
import { BotonAccion, Campo, ConVentana, FormAccion } from "@/components/fin/ui";
import { BOTON_SEC, CAMPO, ITEM_MENU } from "@/components/fin/estilos";
import MenuOpciones from "@/components/MenuOpciones";
import MasAcciones from "@/components/fin/MasAcciones";
import { BOTON_MOVIL, ChipsMovil, ListaMovil, PlegableMovil } from "@/components/movil/piezas";
import { TarjetaVentana, TituloMovil } from "./movil";
import { AvisoCorreoConfig, datosAvisosCorreo, estadoAvisoCorreo } from "./avisos-correo";

export const dynamic = "force-dynamic";

export default async function ConfiguracionFinPage({ searchParams }: { searchParams: Promise<{ ver?: string; q?: string }> }) {
  const sp = await searchParams;
  const v = await cargarVista();
  const ver = sp.ver === "avisos" ? "automatizaciones" : sp.ver ?? "parametros";
  const ctx = await contextoFin();
  const perfilEmpresa = ver === "empresa" ? await perfilDeEmpresa(ctx.empresa.id) : null;
  const plantillas = ver === "plantillas" ? await plantillasDeCondiciones(ctx.empresa.id) : [];
  const avisos = ver === "automatizaciones" ? await datosAvisos(ctx.empresa.id, ctx.hoy) : null;
  const comprasMes = ver === "automatizaciones" ? await configComprasMes(ctx.empresa.id) : null;
  const avisosCorreo = ver === "automatizaciones" ? await datosAvisosCorreo(ctx.empresa.id, ctx.hoy) : [];
  const esAdmin = ctx.usuario.rol === "admin";
  const p = v.p;
  // Los contactos de «Clientes y proveedores» (búsqueda, primero los con perfil, hasta 80): misma lista en tabla y tarjetas.
  const perfilesVisibles = ver === "perfiles"
    ? v.contrapartes
        .filter((c) => !sp.q || `${c.nombre} ${c.rut ?? ""}`.toLowerCase().includes(sp.q.toLowerCase()))
        .sort((a, b) => Number(v.perfiles.has(b.id)) - Number(v.perfiles.has(a.id)))
        .slice(0, 80)
    : [];
  const C = `${RUTA_FIN}/configuracion`;
  return (
    <div className="space-y-5">
      {/* Celular: las secciones como chips cortos en una fila. */}
      <ChipsMovil
        opciones={[
          ["parametros", "Parámetros"], ["cuentas", "Cuentas"], ["categorias", "Categorías"], ["perfiles", "Contactos"],
          ["empresa", "Empresa"], ["plantillas", "Plantillas"], ["automatizaciones", "Automático"],
        ].map(([k, t]) => ({ href: k === "parametros" ? C : `${C}?ver=${k}`, texto: t, activo: ver === k }))}
      />
      <div className="max-lg:hidden">
      <Pestanas
        base={`${RUTA_FIN}/configuracion`}
        actual={ver}
        opciones={[{ clave: "parametros", etiqueta: "Parámetros" }, { clave: "empresa", etiqueta: "Datos de la empresa" }, { clave: "cuentas", etiqueta: "Cuentas y factores" }, { clave: "categorias", etiqueta: "Categorías y reglas" }, { clave: "perfiles", etiqueta: "Clientes y proveedores" }, { clave: "plantillas", etiqueta: "Plantillas de condiciones" }, { clave: "automatizaciones", etiqueta: "Automatizaciones" }]}
      />
      </div>

      {ver === "parametros" && <Parametros v={v} />}

      {ver === "empresa" && perfilEmpresa && (
        <div className="max-w-3xl space-y-3">
          <p className="text-sm text-gris max-lg:hidden">Lo que sale en el encabezado y el pie del PDF de las cotizaciones y de las órdenes de compra de {v.empresa.nombre}. Cada empresa del grupo tiene los suyos: cambia de empresa en el menú para completarlos.</p>
          <DatosEmpresa pe={perfilEmpresa} />
        </div>
      )}

      {ver === "cuentas" && (
        <>
        {/* Celular: «Nueva cuenta» a lo ancho; factor e historia del banco en Opciones; cada cuenta se toca para editarla. */}
        <div className="space-y-5 lg:hidden">
          <div className="flex items-center gap-2">
            <ConVentana boton={<><IconPlus size={18} /> Nueva cuenta</>} titulo="Nueva cuenta" className={`${BOTON_MOVIL} min-w-0 flex-1`}>{<FormCuenta hoy={v.hoy} />}</ConVentana>
            <MenuOpciones className="shrink-0 [&>button]:min-h-12">
              <ConVentana boton={<><IconPlus size={15} className="text-gris" /> Nuevo factor</>} titulo="Nuevo factor" className={ITEM_MENU}>{<FormFactor />}</ConVentana>
              <BotonAccion accion={traerHistoriaBancoAction} confirmar="¿Traer toda la historia del banco que tiene Emisso? Los movimientos nuevos quedan «Por aclarar»." className={ITEM_MENU}>
                <IconBuildingBank size={15} className="text-gris" /> Traer historia del banco
              </BotonAccion>
            </MenuOpciones>
          </div>
          <section>
            <TituloMovil>Cuentas</TituloMovil>
            <ListaMovil vacio="Sin cuentas. Crea tus cuentas de banco y tarjeta.">
              {v.cuentas.map((c) => (
                <TarjetaVentana key={c.id} titulo={c.nombre} derecha={clp(c.saldoBanco)} estado={c.activa ? undefined : "Inactiva"} meta={`${c.tipo}${c.banco ? ` · ${c.banco}` : ""} · al ${fechaCl(c.fechaSaldo)}`} ventana={c.nombre} apagada={!c.activa}>
                  {<FormCuenta c={c} hoy={v.hoy} />}
                </TarjetaVentana>
              ))}
            </ListaMovil>
          </section>
          <section>
            <TituloMovil>Factores</TituloMovil>
            <ListaMovil vacio="Sin factores.">
              {v.factores.map((f) => (
                <TarjetaVentana key={f.id} titulo={f.nombre} derecha={`${Math.round(f.pctAnticipoDefault * 100)}%`} meta={`${f.recursoDefault === "con" ? "Con" : "Sin"} recurso · mora ${(f.tasaMoraMensual * 100).toLocaleString("es-CL")}%`} ventana={f.nombre}>
                  {<FormFactor f={f} />}
                </TarjetaVentana>
              ))}
            </ListaMovil>
          </section>
        </div>
        <div className="grid gap-6 max-lg:hidden xl:grid-cols-2">
          <Seccion titulo="Cuentas de banco, tarjeta y caja" accion={<ConVentana boton={<><IconPlus size={14} /> Cuenta</>} titulo="Nueva cuenta" className={BOTON_SEC}>{<FormCuenta hoy={v.hoy} />}</ConVentana>}>
            <ul className={`${TARJETA} divide-y divide-borde`}>
              {v.cuentas.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-4 py-2.5 text-sm max-lg:flex-wrap max-lg:gap-x-3 max-lg:gap-y-0.5 max-lg:px-3">
                  <span className="min-w-0 flex-1"><span className="font-semibold text-tinta">{c.nombre}</span> <span className="text-xs text-gris">{c.tipo} {c.banco ? `· ${c.banco}` : ""} {c.numeroEnmascarado ?? ""}{c.activa ? "" : " · inactiva"}</span></span>
                  <span className="text-xs tabular-nums text-gris max-lg:order-last max-lg:basis-full">{clp(c.saldoBanco)} al {fechaCl(c.fechaSaldo)}</span>
                  <ConVentana boton="Editar" titulo={c.nombre} className="text-xs font-semibold text-naranjo max-lg:min-h-11 max-lg:px-2">{<FormCuenta c={c} hoy={v.hoy} />}</ConVentana>
                </li>
              ))}
              {v.cuentas.length === 0 && <li className="px-4 py-4 text-xs text-gris">Sin cuentas. Crea Banco Chile CC, Itaú CC y la tarjeta de crédito (con el saldo de hoy).</li>}
            </ul>
            <div className={`${TARJETA} mt-3 flex flex-wrap items-center gap-3 px-4 py-3 text-sm`}>
              <span className="min-w-0 flex-1 text-xs text-gris">
                <b className="text-tinta">Banco automático (Itaú vía Emisso).</b><span className="max-lg:hidden"> Cada mañana llegan este mes y el anterior. Para completar la historia (la cartola de
                meses anteriores que Emisso tenga guardada), tráela aquí. No duplica nada. Solo el administrador.</span>
              </span>
              <BotonAccion accion={traerHistoriaBancoAction} confirmar="¿Traer toda la historia del banco que tiene Emisso? Los movimientos nuevos quedan «Por aclarar»." className={`${BOTON_SEC} max-lg:min-h-11 max-lg:w-full`}>
                Traer historia del banco
              </BotonAccion>
            </div>
          </Seccion>
          <Seccion titulo="Factores" accion={<ConVentana boton={<><IconPlus size={14} /> Factor</>} titulo="Nuevo factor" className={BOTON_SEC}>{<FormFactor />}</ConVentana>}>
            <ul className={`${TARJETA} divide-y divide-borde`}>
              {v.factores.map((f) => (
                <li key={f.id} className="flex items-center gap-3 px-4 py-2.5 text-sm max-lg:flex-wrap max-lg:gap-y-0.5 max-lg:px-3">
                  <span className="flex-1 font-semibold text-tinta">{f.nombre}{f.rut && <span className="ml-2 font-mono text-[11px] font-normal text-gris">{f.rut}</span>}{!(f.rut && f.direccion && f.correo) && <span className="ml-2 rounded-full bg-amber-500/12 px-2 py-0.5 text-[10.5px] font-semibold text-aviso" title="Para ceder una factura hacen falta el RUT, la dirección y el correo del factor">Faltan datos para ceder</span>}</span>
                  <span className="text-xs text-gris max-lg:order-last max-lg:basis-full">{f.recursoDefault === "con" ? "con" : "sin"} recurso · anticipo {Math.round(f.pctAnticipoDefault * 100)}% · mora {(f.tasaMoraMensual * 100).toLocaleString("es-CL")}%</span>
                  <ConVentana boton="Editar" titulo={f.nombre} className="text-xs font-semibold text-naranjo max-lg:min-h-11 max-lg:px-2">{<FormFactor f={f} />}</ConVentana>
                </li>
              ))}
              {v.factores.length === 0 && <li className="px-4 py-4 text-xs text-gris">Sin factores (ej. Itaú Factoring, Banchile Factoring).</li>}
            </ul>
          </Seccion>
        </div>
        </>
      )}

      {ver === "categorias" && <CategoriasYReglas v={v} />}

      {ver === "plantillas" && <Plantillas plantillas={plantillas} correo={ctx.usuario.correo} esAdmin={esAdmin} />}

      {ver === "automatizaciones" && avisos && (
        <div className="max-w-3xl space-y-6">
          <CategoriaAuto titulo="Arriendos" icono={<IconBell size={14} />}>
            <FilaVentana titulo="Avisos de vencimiento" texto="Correo diario a las personas elegidas cuando un arriendo está por vencer o ya venció." estado={estadoAvisos(avisos.config)} ancho="max-w-5xl">
              <AvisosArriendo {...avisos} esAdmin={esAdmin} />
            </FilaVentana>
          </CategoriaAuto>
          <CategoriaAuto titulo="Avisos por correo" icono={<IconSend size={14} />}>
            {avisosCorreo.map((d) => (
              <FilaVentana key={d.tipo} titulo={DEFINICION_AVISO[d.tipo].titulo} texto={DEFINICION_AVISO[d.tipo].texto} estado={estadoAvisoCorreo(d)} ancho="max-w-5xl">
                <AvisoCorreoConfig d={d} esAdmin={esAdmin} />
              </FilaVentana>
            ))}
          </CategoriaAuto>
          <CategoriaAuto titulo="Compras y contabilidad" icono={<IconShoppingCart size={14} />}>
            <FilaVentana titulo="Excel de compras del mes" texto="Las compras del Registro de Compras del SII, con la descripción de cada gasto desde Odoo y las que falta ingresar. Se puede descargar o enviar por correo un día de cada mes." estado={estadoComprasMes(comprasMes!)} ancho="max-w-3xl">
              <ExcelComprasMes hoy={ctx.hoy} config={comprasMes!} esAdmin={esAdmin} />
            </FilaVentana>
          </CategoriaAuto>
        </div>
      )}

      {ver === "perfiles" && (
        <div className="space-y-3">
          <p className="text-sm text-gris max-lg:hidden">El contacto (razón social, RUT) vive en Contactos. Aquí va su perfil financiero en {v.empresa.nombre}: condición de pago y lo que exige para facturar (OC, EDP, HES). Una cotización nueva lo hereda.</p>
          <form className="max-w-md"><input type="hidden" name="ver" value="perfiles" /><input name="q" defaultValue={sp.q} placeholder="Buscar cliente o proveedor…" className={`${CAMPO} max-lg:min-h-12 max-lg:text-[15px]`} /></form>
          {/* Celular: una tarjeta por contacto: plazos y lo que exige abajo, el botón del perfil a la derecha. */}
          <ListaMovil vacio="Nadie con ese nombre.">
            {perfilesVisibles.map((c) => {
              const pf = v.perfiles.get(c.id);
              return (
                <TarjetaVentana
                  key={c.id}
                  titulo={c.nombre}
                  derecha={<span className="text-sm">{pf?.condicionVentaDias ?? c.plazoPagoDias ?? p.condicionPagoDefault} días</span>}
                  estado={pf ? undefined : <span className="text-aviso">Sin perfil</span>}
                  meta={pf ? `Exige ${[pf.requiereOc && "OC", pf.requiereEdp && "EDP", pf.requiereHes && "HES"].filter(Boolean).join(" · ") || "nada"}` : c.rut ?? "sin RUT"}
                  ventana={`Perfil financiero · ${c.nombre}`}
                >
                  {<FormPerfil contactoId={c.id} pf={pf} />}
                </TarjetaVentana>
              );
            })}
          </ListaMovil>
          <div className={`${TABLA_ESCRITORIO} overflow-x-auto rounded-xl border border-borde bg-superficie`}>
            <table className="w-full min-w-[52rem] text-sm">
              <thead><tr className="border-b border-borde"><th className={TH}>Contacto</th><th className={TH}>Venta (días)</th><th className={TH}>Compra (días)</th><th className={TH}>Exige</th><th className={TH}>Cobranza</th><th className={TH} /></tr></thead>
              <tbody className="divide-y divide-borde">
                {perfilesVisibles.map((c) => {
                    const pf = v.perfiles.get(c.id);
                    return (
                      <tr key={c.id}>
                        <td className={TD}><span className="font-semibold text-tinta">{c.nombre}</span><span className="block text-[11px] text-gris">{c.rut ?? "sin RUT"} · {[c.esCliente && "cliente", c.esProveedor && "proveedor"].filter(Boolean).join(", ") || "—"}</span></td>
                        <td className={`${TD} text-xs`}>{pf?.condicionVentaDias ?? c.plazoPagoDias ?? <span className="text-gris-suave">{p.condicionPagoDefault}</span>}</td>
                        <td className={`${TD} text-xs`}>{pf?.condicionCompraDias ?? <span className="text-gris-suave">{p.plazoPagoProveedorDias}</span>}</td>
                        <td className={`${TD} text-xs`}>{pf ? [pf.requiereOc && "OC", pf.requiereEdp && "EDP", pf.requiereHes && "HES"].filter(Boolean).join(" · ") || "Nada" : <span className="text-gris-suave">sin perfil</span>}</td>
                        <td className={`${TD} max-w-[12rem] truncate text-xs`}>{pf?.contactoCobranza ?? "—"}</td>
                        <td className={`${TD} text-right`}><ConVentana boton={pf ? "Editar" : "Crear perfil"} titulo={`Perfil financiero · ${c.nombre}`} className="text-xs font-semibold text-naranjo">{<FormPerfil contactoId={c.id} pf={pf} />}</ConVentana></td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function FormCuenta({ c, hoy }: { c?: { id: string; nombre: string; tipo: string; banco: string | null; saldoBanco: number; fechaSaldo: string | null; activa: boolean }; hoy: string }) {
  return (
    <FormAccion accion={guardarCuentaAction.bind(null, c?.id ?? null)}>
      <div className="grid gap-3 lg:grid-cols-2">
        <Campo etiqueta="Nombre *"><input name="nombre" required defaultValue={c?.nombre} className={CAMPO} placeholder="Banco Chile CC" /></Campo>
        <Campo etiqueta="Tipo"><select name="tipo" defaultValue={c?.tipo ?? "banco"} className={CAMPO}><option value="banco">Banco</option><option value="tarjeta">Tarjeta de crédito</option><option value="caja">Caja</option></select></Campo>
        <Campo etiqueta="Banco"><input name="banco" defaultValue={c?.banco ?? ""} className={CAMPO} /></Campo>
        <Campo etiqueta="N° de cuenta" ayuda={c ? "Vacío = se mantiene el actual" : "Solo se guardan los últimos 4 dígitos"}><input name="numero" className={CAMPO} /></Campo>
        <Campo etiqueta="Saldo según banco" ayuda="Tarjeta: negativo = deuda"><input name="saldoBanco" defaultValue={c?.saldoBanco ?? 0} className={CAMPO} /></Campo>
        <Campo etiqueta="Al día"><input name="fechaSaldo" type="date" defaultValue={c?.fechaSaldo ?? hoy} className={CAMPO} /></Campo>
      </div>
      {c && <Campo etiqueta="Estado"><select name="activa" defaultValue={c.activa ? "on" : "off"} className={CAMPO}><option value="on">Activa</option><option value="off">Inactiva (no aparece en flujo ni conciliación)</option></select></Campo>}
      <p className="text-[11px] text-gris max-lg:hidden">Nunca se guardan claves del banco: los movimientos entran importando la cartola.</p>
    </FormAccion>
  );
}

function FormFactor({ f }: { f?: { id: string; nombre: string; recursoDefault: string; pctAnticipoDefault: number; tasaMoraMensual: number; rut?: string | null; direccion?: string | null; correo?: string | null } }) {
  return (
    <FormAccion accion={guardarFactorAction.bind(null, f?.id ?? null)}>
      <div className="grid gap-3 lg:grid-cols-2">
        <Campo etiqueta="Nombre *"><input name="nombre" required defaultValue={f?.nombre} className={CAMPO} placeholder="Itaú Factoring" /></Campo>
        <Campo etiqueta="Recurso"><select name="recurso" defaultValue={f?.recursoDefault ?? "con"} className={CAMPO}><option value="con">Con recurso</option><option value="sin">Sin recurso</option></select></Campo>
        <Campo etiqueta="% anticipo"><input name="pctAnticipo" defaultValue={f ? f.pctAnticipoDefault * 100 : 90} className={CAMPO} /></Campo>
        <Campo etiqueta="Mora % mensual"><input name="tasaMora" defaultValue={f ? (f.tasaMoraMensual * 100).toLocaleString("es-CL") : "1,2"} className={CAMPO} /></Campo>
      </div>
      <p className="mt-3 text-xs font-semibold text-gris">Datos para la cesión electrónica (AEC) · salen tal cual en el documento que va al SII</p>
      <div className="mt-1.5 grid gap-3 lg:grid-cols-2">
        <Campo etiqueta="RUT del factor" ayuda="De la entidad que compra la factura"><input name="rut" defaultValue={f?.rut ?? ""} className={CAMPO} placeholder="76.123.456-7" /></Campo>
        <Campo etiqueta="Correo del factor"><input name="correo" type="email" defaultValue={f?.correo ?? ""} className={CAMPO} placeholder="cobranza@factor.cl" /></Campo>
        <Campo etiqueta="Dirección" className="lg:col-span-2" ayuda="Máx. 70 caracteres"><input name="direccion" maxLength={70} defaultValue={f?.direccion ?? ""} className={CAMPO} placeholder="Calle y número, comuna" /></Campo>
      </div>
    </FormAccion>
  );
}

function FormCategoria({ c }: { c?: Categoria }) {
  return (
    <FormAccion accion={guardarCategoriaAction.bind(null, c?.id ?? null)}>
      <p className="text-xs text-gris max-lg:hidden">Escribe el nombre exactamente como lo usa Finanzas (con tildes y símbolos): la clasificación histórica usa esos textos.</p>
      <div className="grid gap-3 lg:grid-cols-3">
        <Campo etiqueta="Nombre *"><input name="nombre" required defaultValue={c?.nombre} className={CAMPO} /></Campo>
        <Campo etiqueta="Es"><select name="sentido" defaultValue={c?.sentido ?? "egreso"} className={CAMPO}><option value="egreso">Gasto (salida)</option><option value="ingreso">Ingreso (entrada)</option><option value="ambos">Entrada o salida</option></select></Campo>
        <Campo etiqueta="Cuenta contable" ayuda="Provisoria: la valida el contador"><input name="cuentaContable" defaultValue={c?.cuentaContable ?? ""} className={CAMPO} placeholder="5.3.01" /></Campo>
      </div>
      <Campo etiqueta="¿Suma en ingresos y gastos?">
        <select name="afectaResultado" defaultValue={c && !c.afectaResultado ? "off" : "on"} className={CAMPO}>
          <option value="on">Sí: es ingreso o gasto</option>
          <option value="off">No: mueve caja pero no es ingreso ni gasto (financiamiento, traspasos)</option>
        </select>
      </Campo>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="requiereProyecto" defaultChecked={c?.requiereProyecto} /> Pide proyecto al clasificar</label>
      {c && <Campo etiqueta="Estado"><select name="activa" defaultValue={c.activa ? "on" : "off"} className={CAMPO}><option value="on">Activa</option><option value="off">Inactiva (ya no se ofrece)</option></select></Campo>}
    </FormAccion>
  );
}

function FormSubcategoria({ categoria, s }: { categoria: Categoria; s?: Subcategoria }) {
  return (
    <FormAccion accion={guardarSubcategoriaAction.bind(null, s?.id ?? null, categoria.id)}>
      <p className="text-xs text-gris max-lg:hidden">Subcategoría de «{categoria.nombre}». Escribe el nombre exactamente como lo usa Finanzas.</p>
      <div className="grid gap-3 lg:grid-cols-2">
        <Campo etiqueta="Nombre *"><input name="nombre" required defaultValue={s?.nombre} className={CAMPO} maxLength={80} /></Campo>
        <Campo etiqueta="Cuenta contable" ayuda={`Vacío = la de la categoría${categoria.cuentaContable ? ` (${categoria.cuentaContable})` : ""}`}><input name="cuentaContable" defaultValue={s?.cuentaContable ?? ""} className={CAMPO} /></Campo>
      </div>
      {s && <Campo etiqueta="Estado"><select name="activa" defaultValue={s.activa ? "on" : "off"} className={CAMPO}><option value="on">Activa</option><option value="off">Inactiva (ya no se ofrece)</option></select></Campo>}
    </FormAccion>
  );
}

type VistaConfig = Awaited<ReturnType<typeof cargarVista>>;

/**
 * La lista maestra de Finanzas (Categoría → Subcategoría) y las reglas que clasifican solas los movimientos del banco.
 * Cambiarla es del rol «Mantiene las categorías» (Permisos de flujos).
 */
function CategoriasYReglas({ v }: { v: VistaConfig }) {
  const activas = v.categorias.filter((c) => c.activa).sort((a, b) => a.orden - b.orden);
  const inactivas = v.categorias.filter((c) => !c.activa);
  const grupos = [
    { titulo: "Gastos", ayuda: "Salidas de caja que son gasto", lista: activas.filter((c) => c.afectaResultado && c.sentido !== "ingreso") },
    { titulo: "Ingresos", ayuda: "Entradas de caja que son ingreso", lista: activas.filter((c) => c.afectaResultado && c.sentido === "ingreso") },
    { titulo: "Ni ingreso ni gasto", ayuda: "Mueven caja, pero no suman en el resultado", lista: activas.filter((c) => !c.afectaResultado) },
  ];
  const subsDe = (id: string) => v.subcategorias.filter((s) => s.categoriaId === id).sort((a, b) => a.orden - b.orden);
  const nombreClasif = (categoriaId: string, subcategoriaId?: string | null) => {
    const c = v.categorias.find((x) => x.id === categoriaId);
    const s = subcategoriaId ? v.subcategorias.find((x) => x.id === subcategoriaId) : null;
    return `${c?.nombre ?? "—"}${s ? ` › ${s.nombre}` : ""}${c && !c.activa ? " (categoría antigua)" : ""}`;
  };
  const reglasActivas = v.reglas.filter((r) => r.activa);
  const reglasApagadas = v.reglas.filter((r) => !r.activa).length;
  const totalSubs = v.subcategorias.filter((s) => s.activa).length;
  const activaId = new Set(activas.map((c) => c.id));
  const clasificados: Clasificado[] = v.movimientos
    .filter((m) => m.categoriaId && activaId.has(m.categoriaId) && !m.faltaSubcategoria)
    .map((m) => ({ id: m.id, fecha: m.fecha, glosa: m.glosa, monto: m.monto, contraparteRut: m.contraparteRut, categoriaId: m.categoriaId!, subcategoriaId: m.subcategoriaId ?? null, proyectoId: m.proyectoId }));
  const propuestas = proponerReglas(clasificados, v.reglas).slice(0, 12);
  const acierto = aciertoIa(v.movimientos);
  const acierto30 = aciertoIa(v.movimientos, sumarDias(v.hoy, -30));
  const iaAuto = v.flags.ia_auto === true;
  const iaUmbral = typeof v.flags.ia_umbral === "number" ? v.flags.ia_umbral : 0.95;
  const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 100)} %`);

  const filaIa = (
          <FilaVentana
            titulo="Sugerencias de categoría"
            icono={<IconSparkles size={16} />}
            texto={`Acierto en 30 días: ${pct(acierto30.pct)} · ${acierto.aceptadas} aceptadas, ${acierto.corregidas} corregidas`}
            estado={iaAuto ? { activo: true, texto: `Se aplica sola desde ${Math.round(iaUmbral * 100)} %` } : { activo: false, texto: "Solo sugiere" }}
          >
          <div className="space-y-3 text-sm">
            <p className="text-xs text-gris">
              Cada mañana, la IA sugiere categoría y subcategoría para los movimientos que ni las reglas ni los movimientos anteriores reconocen. Aprende de cómo
              clasifica Finanzas: cada sugerencia que se acepta o se corrige la mejora.
            </p>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-tinta/[0.03] p-2"><p className="text-[11px] text-gris">Acierto (30 días)</p><p className="text-lg font-bold tabular-nums text-tinta">{pct(acierto30.pct)}</p></div>
              <div className="rounded-lg bg-tinta/[0.03] p-2"><p className="text-[11px] text-gris">Aceptadas</p><p className="text-lg font-bold tabular-nums text-ok">{acierto.aceptadas}</p></div>
              <div className="rounded-lg bg-tinta/[0.03] p-2"><p className="text-[11px] text-gris">Corregidas</p><p className="text-lg font-bold tabular-nums text-aviso">{acierto.corregidas}</p></div>
            </div>
            <FormAccion accion={guardarIaAction} textoBoton="Guardar">
              <label className="flex items-start gap-2.5 text-sm">
                <input type="checkbox" name="iaAuto" defaultChecked={iaAuto} className="mt-0.5" />
                <span>
                  <span className="font-semibold text-tinta">Que se aplique sola cuando esté muy segura</span>
                  <span className="block text-xs text-gris">
                    Apagado = solo sugiere y Tesorería acepta. Actívalo cuando el acierto lleve varias semanas sobre el umbral
                    {acierto30.revisados < 30 ? ` (hoy hay ${acierto30.revisados} revisadas en 30 días: conviene esperar al menos 30)` : ""}.
                  </span>
                </span>
              </label>
              <Campo etiqueta="Desde qué seguridad (%)" ayuda="Mínimo 80. Las categorías que piden proyecto nunca se aplican solas.">
                <input name="iaUmbral" defaultValue={Math.round(iaUmbral * 100)} inputMode="numeric" className={CAMPO} />
              </Campo>
            </FormAccion>
          </div>
          </FilaVentana>
  );

  return (
    <div className="space-y-4">
      {/* Celular: «Nueva categoría» a lo ancho y «Nueva regla» en Opciones. */}
      <div className="flex items-center gap-2 lg:hidden">
        <ConVentana boton={<><IconPlus size={18} /> Nueva categoría</>} titulo="Nueva categoría" className={`${BOTON_MOVIL} min-w-0 flex-1`}>{<FormCategoria />}</ConVentana>
        <MenuOpciones className="shrink-0 [&>button]:min-h-12">
          <ConVentana boton={<><IconPlus size={15} className="text-gris" /> Nueva regla</>} titulo="Nueva regla" className={ITEM_MENU}>{<FormRegla v={v} />}</ConVentana>
        </MenuOpciones>
      </div>
      <p className="max-w-3xl text-sm text-gris max-lg:hidden">
        La lista maestra de Finanzas para clasificar el banco, las compras y los gastos: {activas.length} categorías y {totalSubs} subcategorías. Los textos son los mismos
        del Excel de Finanzas. Solo quien tiene el permiso «Mantiene las categorías» puede cambiarla; si nadie lo tiene asignado, cualquiera con Finanzas puede.
      </p>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Seccion titulo="Lista maestra" accion={<span className="max-lg:hidden"><ConVentana boton={<><IconPlus size={14} /> Categoría</>} titulo="Nueva categoría" className={BOTON_SEC}>{<FormCategoria />}</ConVentana></span>}>
          <div className="space-y-4">
            {grupos.map((g) => g.lista.length > 0 && (
              <div key={g.titulo}>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-naranjo">{g.titulo} <span className="font-normal normal-case tracking-normal text-gris max-lg:hidden">· {g.ayuda}</span></p>
                <ul className={`${TARJETA} divide-y divide-borde`}>
                  {g.lista.map((c) => {
                    const subs = subsDe(c.id);
                    return (
                      <li key={c.id}>
                        <details className="group">
                          <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-2.5 text-sm hover:bg-tinta/[0.02] [&::-webkit-details-marker]:hidden max-lg:min-h-11 max-lg:px-3">
                            <span className="text-gris transition group-open:rotate-90">›</span>
                            <span className="flex-1 font-semibold text-tinta">{c.nombre}</span>
                            <span className="text-xs text-gris lg:hidden">{subs.filter((s) => s.activa).length || ""}</span>
                            <span className="text-xs text-gris max-lg:hidden">
                              {subs.length > 0 ? `${subs.filter((s) => s.activa).length} subcategorías` : "sin subcategorías"}
                              {c.requiereProyecto ? " · pide proyecto" : ""}
                              {c.cuentaContable ? ` · cta ${c.cuentaContable}` : ""}
                            </span>
                          </summary>
                          <div className="space-y-2 border-t border-borde bg-tinta/[0.015] px-4 py-3">
                            {subs.length > 0 && (
                              <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                                {subs.map((s) => (
                                  <li key={s.id} className={`flex items-center gap-2 text-xs ${s.activa ? "" : "opacity-50"}`}>
                                    <span className="min-w-0 flex-1 truncate text-tinta">{s.nombre}{s.activa ? "" : " (inactiva)"}</span>
                                    {s.cuentaContable && <span className="tabular-nums text-gris">{s.cuentaContable}</span>}
                                    <ConVentana boton="Editar" titulo={s.nombre} className="font-semibold text-naranjo max-lg:min-h-10 max-lg:px-1">{<FormSubcategoria categoria={c} s={s} />}</ConVentana>
                                  </li>
                                ))}
                              </ul>
                            )}
                            <div className="flex flex-wrap gap-3 pt-1 text-xs">
                              {c.sentido !== "ingreso" && <ConVentana boton={<><IconPlus size={13} /> Subcategoría</>} titulo={`Nueva subcategoría de ${c.nombre}`} className="inline-flex items-center gap-1 font-semibold text-naranjo">{<FormSubcategoria categoria={c} />}</ConVentana>}
                              <ConVentana boton="Editar categoría" titulo={c.nombre} className="font-semibold text-gris hover:text-tinta">{<FormCategoria c={c} />}</ConVentana>
                            </div>
                          </div>
                        </details>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            {inactivas.length > 0 && (
              <details className="text-xs text-gris">
                <summary className="cursor-pointer">Categorías que ya no se usan ({inactivas.length})</summary>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {inactivas.map((c) => (
                    <li key={c.id} className="rounded-full border border-borde px-2.5 py-0.5">
                      <ConVentana boton={c.nombre} titulo={c.nombre} className="text-gris hover:text-tinta">{<FormCategoria c={c} />}</ConVentana>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </Seccion>

        {/* Celular: la IA como una fila; las reglas, plegadas. */}
        <div className="space-y-2.5 lg:hidden">
          {filaIa}
          {propuestas.length > 0 && (
            <PlegableMovil titulo="Reglas propuestas" resumen={<span className="font-semibold text-naranjo">{propuestas.length}</span>}>
              <ul className="space-y-3">
                {propuestas.map((r) => (
                  <li key={`${r.tipo}-${r.valor}`} className="space-y-1.5">
                    <p className="text-sm font-semibold text-tinta">{r.tipo === "rut" ? `RUT ${r.valor}` : `«${r.valor}»`}</p>
                    <p className="text-xs text-gris">→ {nombreClasif(r.categoriaId, r.subcategoriaId)} · {r.veces} veces</p>
                    <BotonAccion accion={crearReglaPropuestaAction.bind(null, r.tipo, r.valor, r.categoriaId, r.subcategoriaId)} className={`${BOTON_SEC} min-h-11 w-full`}>Crear regla</BotonAccion>
                  </li>
                ))}
              </ul>
            </PlegableMovil>
          )}
          <PlegableMovil titulo="Reglas automáticas" resumen={`${reglasActivas.length}`}>
            <ul className="divide-y divide-borde">
              {reglasActivas.map((r) => (
                <li key={r.id} className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-tinta">{r.contraparteRut ? `RUT ${r.contraparteRut}` : `«${r.patron}»`}</span>
                    <span className="block truncate text-xs text-gris">→ {nombreClasif(r.categoriaId, r.subcategoriaId)}</span>
                  </span>
                  <BotonAccion accion={eliminarReglaAction.bind(null, r.id)} confirmar="¿Desactivar esta regla?" className="min-h-11 shrink-0 px-2 text-sm font-semibold text-gris">Quitar</BotonAccion>
                </li>
              ))}
              {reglasActivas.length === 0 && <li className="py-2 text-sm text-gris">Sin reglas todavía.</li>}
            </ul>
          </PlegableMovil>
        </div>
        <div className="space-y-6 max-lg:hidden">
        <Seccion titulo="Clasificación con IA">
          {filaIa}
        </Seccion>

        {propuestas.length > 0 && (
          <Seccion titulo="Reglas propuestas">
            <p className="mb-2 text-xs text-gris max-lg:hidden">Movimientos que ya se clasificaron igual 3 o más veces y ninguna regla reconoce. Con un clic llegan clasificados solos.</p>
            <ul className={`${TARJETA} divide-y divide-borde`}>
              {propuestas.map((r) => (
                <li key={`${r.tipo}-${r.valor}`} className="flex items-start gap-3 px-4 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="font-mono text-xs">{r.tipo === "rut" ? `RUT ${r.valor}` : `«${r.valor}»`}</span>
                    <span className="block text-xs font-semibold text-tinta">→ {nombreClasif(r.categoriaId, r.subcategoriaId)}</span>
                    <span className="block truncate text-[11px] text-gris">{r.veces} veces · ej. {r.ejemplo}</span>
                  </span>
                  <BotonAccion accion={crearReglaPropuestaAction.bind(null, r.tipo, r.valor, r.categoriaId, r.subcategoriaId)} className="text-xs font-semibold text-naranjo max-lg:min-h-11">Crear regla</BotonAccion>
                </li>
              ))}
            </ul>
          </Seccion>
        )}

        <Seccion titulo="Reglas automáticas" accion={<ConVentana boton={<><IconPlus size={14} /> Regla</>} titulo="Nueva regla" className={BOTON_SEC}>{<FormRegla v={v} />}</ConVentana>}>
          <p className="mb-2 text-xs text-gris max-lg:hidden">
            Cada mañana, lo que calza con una regla llega clasificado. También se crean desde un movimiento del banco con «Regla por texto» o «Regla por RUT».
          </p>
          <ul className={`${TARJETA} divide-y divide-borde`}>
            {reglasActivas.map((r) => (
              <li key={r.id} className="flex items-start gap-3 px-4 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-mono text-xs">{r.contraparteRut ? `RUT ${r.contraparteRut}` : `«${r.patron}»`}</span>
                  <span className="block text-xs font-semibold text-tinta">→ {nombreClasif(r.categoriaId, r.subcategoriaId)}</span>
                </span>
                <BotonAccion accion={eliminarReglaAction.bind(null, r.id)} confirmar="¿Desactivar esta regla?" className="text-xs font-semibold text-gris hover:text-alerta max-lg:min-h-11">Quitar</BotonAccion>
              </li>
            ))}
            {reglasActivas.length === 0 && <li className="px-4 py-4 text-xs text-gris">Sin reglas todavía. Créalas aquí o desde un movimiento del banco.</li>}
          </ul>
          {reglasApagadas > 0 && <p className="mt-2 text-[11px] text-gris">{reglasApagadas} regla(s) desactivada(s): apuntaban a categorías antiguas sin equivalencia clara en la lista nueva.</p>}
        </Seccion>
        </div>
      </div>
    </div>
  );
}

function FormRegla({ v }: { v: VistaConfig }) {
  const activas = v.categorias.filter((c) => c.activa).sort((a, b) => a.orden - b.orden);
  return (
    <FormAccion accion={guardarReglaAction.bind(null, null)} textoBoton="Crear regla">
      <div className="grid gap-3 lg:grid-cols-2">
        <Campo etiqueta="Reconoce el movimiento por">
          <select name="tipo" defaultValue="texto" className={CAMPO}><option value="texto">Texto de la glosa</option><option value="rut">RUT de la contraparte</option></select>
        </Campo>
        <Campo etiqueta="Texto (si es por glosa)"><input name="patron" className={CAMPO} placeholder="COPEC, PREVIRED, UBER…" /></Campo>
        <Campo etiqueta="RUT (si es por RUT)" ayuda="Solo transferencias que traen el RUT"><input name="rut" className={CAMPO} placeholder="76.123.456-7" /></Campo>
        <Campo etiqueta="Asigna *">
          <select name="clasificacion" required defaultValue="" className={CAMPO}>
            <option value="" disabled>Elige…</option>
            {activas.map((c) => {
              const subs = v.subcategorias.filter((s) => s.activa && s.categoriaId === c.id).sort((a, b) => a.orden - b.orden);
              return subs.length > 0 ? (
                <optgroup key={c.id} label={c.nombre}>{subs.map((s) => <option key={s.id} value={`${c.id}|${s.id}`}>{s.nombre}</option>)}</optgroup>
              ) : (
                <option key={c.id} value={`${c.id}|`}>{c.nombre}</option>
              );
            })}
          </select>
        </Campo>
        <Campo etiqueta="Y proyecto"><select name="proyectoId" className={CAMPO}><option value="">—</option>{v.proyectos.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></Campo>
        <Campo etiqueta="Solo en la cuenta"><select name="cuentaId" className={CAMPO}><option value="">Todas</option>{v.cuentas.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></Campo>
        <Campo etiqueta="Monto desde" ayuda="Cargos en negativo"><input name="montoMin" className={CAMPO} /></Campo>
        <Campo etiqueta="Monto hasta"><input name="montoMax" className={CAMPO} /></Campo>
        <Campo etiqueta="Prioridad" ayuda="Menor = se revisa primero"><input name="prioridad" defaultValue={100} className={CAMPO} /></Campo>
      </div>
    </FormAccion>
  );
}

function FormPerfil({ contactoId, pf }: { contactoId: string; pf?: Perfil }) {
  return (
    <FormAccion accion={guardarPerfilAction.bind(null, contactoId)}>
      <div className="grid gap-3 lg:grid-cols-2">
        <Campo etiqueta="Condición de pago de venta (días)" ayuda="Lo que nos paga el cliente"><input name="condicionVentaDias" defaultValue={pf?.condicionVentaDias ?? ""} className={CAMPO} /></Campo>
        <Campo etiqueta="Condición de pago de compra (días)" ayuda="Lo que le pagamos al proveedor"><input name="condicionCompraDias" defaultValue={pf?.condicionCompraDias ?? ""} className={CAMPO} /></Campo>
        <Campo etiqueta="Contacto de cobranza"><input name="contactoCobranza" defaultValue={pf?.contactoCobranza ?? ""} className={CAMPO} /></Campo>
        <Campo etiqueta="Correo de cobranza"><input name="correoCobranza" type="email" defaultValue={pf?.correoCobranza ?? ""} className={CAMPO} /></Campo>
        <Campo etiqueta="Teléfono de cobranza"><input name="telefonoCobranza" defaultValue={pf?.telefonoCobranza ?? ""} className={CAMPO} /></Campo>
        <Campo etiqueta="Referencia que exige en la factura" ayuda="Ej. DEM"><input name="referenciaExigida" defaultValue={pf?.referenciaExigida ?? ""} className={CAMPO} /></Campo>
      </div>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="inline-flex items-center gap-2"><input type="checkbox" name="requiereOc" defaultChecked={pf?.requiereOc ?? true} /> Exige OC</label>
        <label className="inline-flex items-center gap-2"><input type="checkbox" name="requiereEdp" defaultChecked={pf?.requiereEdp} /> Exige EDP aprobado</label>
        <label className="inline-flex items-center gap-2"><input type="checkbox" name="requiereHes" defaultChecked={pf?.requiereHes} /> Exige HES</label>
      </div>
      <Campo etiqueta="Notas"><input name="notas" defaultValue={pf?.notas ?? ""} className={CAMPO} /></Campo>
    </FormAccion>
  );
}

// ---------- Parámetros y datos de la empresa, por partes ----------------------------------

/**
 * Un formulario con solo una parte de los campos. Las acciones de parámetros y de datos de la empresa
 * guardan la fila completa (lo que no llega vuelve a su valor por omisión), así que el resto viaja oculto
 * con su valor actual: guardar una parte no toca las demás.
 */
function FormParte({ accion, valores, campos, columnas = "lg:grid-cols-3", children }: { accion: Parameters<typeof FormAccion>[0]["accion"]; valores: Record<string, string>; campos: string[]; columnas?: string; children: React.ReactNode }) {
  return (
    <FormAccion accion={accion}>
      {Object.entries(valores)
        .filter(([k, val]) => !campos.includes(k) && val !== "")
        .map(([k, val]) => <textarea key={k} name={k} defaultValue={val} hidden readOnly />)}
      <div className={`grid gap-3 ${columnas}`}>{children}</div>
    </FormAccion>
  );
}

const pctCl = (x: number) => `${(x * 100).toLocaleString("es-CL")} %`;

/** Las reglas con que se calcula todo, en filas plegadas por tema. */
function Parametros({ v }: { v: VistaConfig }) {
  const p = v.p;
  const contabilidad = Boolean(v.flags.contabilidad_activa);
  // Mismos textos que los valores por omisión de los campos: lo que se reenvía oculto es idéntico a lo guardado.
  const valores: Record<string, string> = {
    tasaIva: String(p.tasaIva * 100),
    condicionPagoDefault: String(p.condicionPagoDefault),
    toleranciaFacturaOc: String(p.toleranciaFacturaOc),
    plazoPagoProveedorDias: String(p.plazoPagoProveedorDias),
    plazoReclamoFacturaDias: String(p.plazoReclamoFacturaDias),
    minimoCaja: String(p.minimoCaja),
    horizonteMeses: String(p.horizonteMeses),
    plazoAclararDias: String(p.plazoAclararDias),
    tasaMoraFactoring: (p.tasaMoraFactoring * 100).toLocaleString("es-CL"),
    contabilidadActiva: contabilidad ? "on" : "",
  };
  return (
    <div className="max-w-3xl space-y-3">
      <p className="text-sm text-gris max-lg:hidden">Las reglas con que se calcula todo en {v.empresa.nombre}. Vienen con valores razonables: cambia solo lo que tu empresa haga distinto.</p>
      <FilaVentana titulo="Ventas y cobros" icono={<IconReceipt2 size={16} />} texto={`IVA ${pctCl(p.tasaIva)} · el cliente paga a ${p.condicionPagoDefault} días si su ficha no dice otra cosa`}>
        <FormParte accion={guardarParametrosAction} valores={valores} campos={["tasaIva", "condicionPagoDefault"]} columnas="lg:grid-cols-2">
          <Campo etiqueta="IVA (%)"><input name="tasaIva" defaultValue={valores.tasaIva} inputMode="decimal" className={CAMPO} /></Campo>
          <Campo etiqueta="Días para pagar (por omisión)" ayuda="Lo que se le da al cliente si su ficha no dice otra cosa"><input name="condicionPagoDefault" defaultValue={valores.condicionPagoDefault} inputMode="numeric" className={CAMPO} /></Campo>
        </FormParte>
      </FilaVentana>
      <FilaVentana titulo="Compras y pagos" icono={<IconShoppingCart size={16} />} texto={`Diferencia aceptada factura vs OC ${clp(p.toleranciaFacturaOc)} · pago a proveedores a ${p.plazoPagoProveedorDias} días · reclamo en ${p.plazoReclamoFacturaDias} días`}>
        <FormParte accion={guardarParametrosAction} valores={valores} campos={["toleranciaFacturaOc", "plazoPagoProveedorDias", "plazoReclamoFacturaDias"]}>
          <Campo etiqueta="Diferencia aceptada factura vs OC ($)" ayuda="Si la factura difiere menos que esto, sigue sin revisión"><input name="toleranciaFacturaOc" defaultValue={valores.toleranciaFacturaOc} inputMode="numeric" className={CAMPO} /></Campo>
          <Campo etiqueta="Días para pagar a proveedores" ayuda="Para proyectar el pago de una OC que aún no trae factura"><input name="plazoPagoProveedorDias" defaultValue={valores.plazoPagoProveedorDias} inputMode="numeric" className={CAMPO} /></Campo>
          <Campo etiqueta="Días para reclamar una factura" ayuda="Ley 19.983; confírmalo con el contador"><input name="plazoReclamoFacturaDias" defaultValue={valores.plazoReclamoFacturaDias} inputMode="numeric" className={CAMPO} /></Campo>
        </FormParte>
      </FilaVentana>
      <FilaVentana titulo="Caja y banco" icono={<IconBuildingBank size={16} />} texto={`Mínimo de caja ${clp(p.minimoCaja)} · proyecta ${p.horizonteMeses} meses · ${p.plazoAclararDias} días para aclarar un movimiento`}>
        <FormParte accion={guardarParametrosAction} valores={valores} campos={["minimoCaja", "horizonteMeses", "plazoAclararDias"]}>
          <Campo etiqueta="Mínimo de caja ($)" ayuda="El piso que no quieres perforar: el flujo avisa si se proyecta bajo él"><input name="minimoCaja" defaultValue={valores.minimoCaja} inputMode="numeric" className={CAMPO} /></Campo>
          <Campo etiqueta="Meses a proyectar" ayuda="Cuántos meses muestra el flujo de caja"><input name="horizonteMeses" defaultValue={valores.horizonteMeses} inputMode="numeric" className={CAMPO} /></Campo>
          <Campo etiqueta="Días para aclarar un movimiento" ayuda="Pasado este plazo, el movimiento se marca para escalar"><input name="plazoAclararDias" defaultValue={valores.plazoAclararDias} inputMode="numeric" className={CAMPO} /></Campo>
        </FormParte>
      </FilaVentana>
      <FilaVentana titulo="Factoring" icono={<IconCreditCard size={16} />} texto={`Mora del factor ${pctCl(p.tasaMoraFactoring)} mensual, para estimar el costo si el cliente paga tarde`}>
        <FormParte accion={guardarParametrosAction} valores={valores} campos={["tasaMoraFactoring"]} columnas="lg:grid-cols-2">
          <Campo etiqueta="Mora del factor (% mensual)" ayuda="Se usa para estimar el costo si el cliente paga tarde"><input name="tasaMoraFactoring" defaultValue={valores.tasaMoraFactoring} inputMode="decimal" className={CAMPO} /></Campo>
        </FormParte>
      </FilaVentana>
      <FilaVentana titulo="Contabilidad" icono={<IconCalculator size={16} />} texto="Si la contabilidad se lleva aquí o la lleva el contador externo con los libros y asientos propuestos." estado={contabilidad ? { activo: true, texto: "Se lleva aquí" } : { activo: false, texto: "La lleva el contador" }}>
        <FormParte accion={guardarParametrosAction} valores={valores} campos={["contabilidadActiva"]} columnas="">
          <label className="flex items-start gap-2.5 rounded-xl border border-borde p-3 text-sm">
            <input type="checkbox" name="contabilidadActiva" defaultChecked={contabilidad} className="mt-0.5" />
            <span>
              <span className="font-semibold text-tinta">Llevar la contabilidad aquí</span>
              <span className="block text-xs text-gris">Si lo dejas apagado (lo normal), el contador externo recibe los libros y los asientos propuestos. Actívalo solo cuando el contador haya validado el plan de cuentas.</span>
            </span>
          </label>
        </FormParte>
      </FilaVentana>
    </div>
  );
}

/** Los datos de la empresa para el PDF de cotizaciones y OC, en filas plegadas. */
function DatosEmpresa({ pe }: { pe: NonNullable<Awaited<ReturnType<typeof perfilDeEmpresa>>> }) {
  const valores: Record<string, string> = {
    nombre: pe.nombre, rut: pe.rut ?? "", giro: pe.giro ?? "", direccion: pe.direccion ?? "", telefono: pe.telefono ?? "", correo: pe.correo ?? "", web: pe.web ?? "",
    prefijo: pe.prefijo, pie: pe.pie ?? "", datosBancarios: pe.datosBancarios ?? "", condicionesOc: pe.condicionesOc ?? "",
  };
  const nCondiciones = (pe.condicionesOc ?? "").split("\n").filter((l) => l.trim()).length;
  return (
    <>
      <FilaVentana titulo="Identificación" icono={<IconBuilding size={16} />} texto={[pe.nombre, pe.rut ? `RUT ${pe.rut}` : "sin RUT", pe.giro].filter(Boolean).join(" · ")}>
        <FormParte accion={guardarPerfilEmpresaAction} valores={valores} campos={["nombre", "rut", "giro", "direccion", "telefono", "correo", "web"]} columnas="lg:grid-cols-2">
          <Campo etiqueta="Razón social *" ayuda="Es el nombre que se ve en el menú y en el PDF"><input name="nombre" required defaultValue={pe.nombre} className={CAMPO} maxLength={120} /></Campo>
          <Campo etiqueta="RUT" ayuda="Sale en el PDF de la cotización"><input name="rut" defaultValue={pe.rut ?? ""} className={CAMPO} placeholder="76.123.456-7" autoComplete="off" /></Campo>
          <Campo etiqueta="Giro"><input name="giro" defaultValue={pe.giro ?? ""} className={CAMPO} placeholder="Servicios de ingeniería y mantención industrial" /></Campo>
          <Campo etiqueta="Dirección"><input name="direccion" defaultValue={pe.direccion ?? ""} className={CAMPO} placeholder="Calle 123, comuna, ciudad" /></Campo>
          <Campo etiqueta="Teléfono"><input name="telefono" defaultValue={pe.telefono ?? ""} className={CAMPO} placeholder="+56 2 2345 6789" /></Campo>
          <Campo etiqueta="Correo comercial"><input name="correo" type="email" defaultValue={pe.correo ?? ""} className={CAMPO} placeholder="comercial@empresa.cl" /></Campo>
          <Campo etiqueta="Sitio web"><input name="web" defaultValue={pe.web ?? ""} className={CAMPO} placeholder="www.empresa.cl" /></Campo>
        </FormParte>
      </FilaVentana>
      <FilaVentana titulo="Cotizaciones" icono={<IconFileText size={16} />} texto={`N° ${pe.prefijo}-000123 · ${pe.pie ? "con texto al pie" : "sin texto al pie"}`}>
        <FormParte accion={guardarPerfilEmpresaAction} valores={valores} campos={["prefijo", "pie"]} columnas="">
          <Campo etiqueta="Prefijo del N° de cotización" ayuda="Ej.: COT → COT-000123. Cada empresa lleva su propio correlativo"><input name="prefijo" defaultValue={pe.prefijo} className={CAMPO} maxLength={6} /></Campo>
          <Campo etiqueta="Texto del pie" ayuda="Opcional: una línea de cierre, por ejemplo condiciones generales"><textarea name="pie" defaultValue={pe.pie ?? ""} rows={2} className={CAMPO} /></Campo>
        </FormParte>
      </FilaVentana>
      <FilaVentana titulo="Datos bancarios" icono={<IconBuildingBank size={16} />} texto="Salen al pie de la cotización, para que el cliente sepa dónde pagar." estado={pe.datosBancarios ? { activo: true, texto: "Completos" } : { activo: false, texto: "Sin datos" }}>
        <FormParte accion={guardarPerfilEmpresaAction} valores={valores} campos={["datosBancarios"]} columnas="">
          <Campo etiqueta="Datos bancarios"><textarea name="datosBancarios" defaultValue={pe.datosBancarios ?? ""} rows={5} className={CAMPO} placeholder={"Banco: …\nCuenta corriente N°: …\nTitular y RUT: …\nCorreo de pagos: …"} /></Campo>
        </FormParte>
      </FilaVentana>
      <FilaVentana titulo="Condiciones de las órdenes de compra" icono={<IconTruckDelivery size={16} />} texto="Salen al pie de cada OC; se pueden ajustar en cada solicitud." estado={nCondiciones > 0 ? { activo: true, texto: `${nCondiciones} condicion${nCondiciones === 1 ? "" : "es"}` } : { activo: false, texto: "Las estándar" }} ancho="max-w-3xl">
        <FormParte accion={guardarPerfilEmpresaAction} valores={valores} campos={["condicionesOc"]} columnas="">
          <Campo etiqueta="Condiciones generales" ayuda="Una condición por línea. Vacío = las condiciones estándar."><textarea name="condicionesOc" defaultValue={pe.condicionesOc ?? ""} rows={8} className={CAMPO} placeholder={"La factura debe emitirse a nombre de la empresa y citar el N° de la OC.\nEl proveedor debe confirmar la recepción y aceptación de esta orden."} /></Campo>
        </FormParte>
      </FilaVentana>
    </>
  );
}

/** Un bloque de parámetros con su título: ordena el formulario por tema. */
function GrupoParametros({ titulo, icono, children }: { titulo: string; icono: React.ReactNode; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2.5 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-naranjo">
        {icono} {titulo}
      </legend>
      <div className="grid gap-3 lg:grid-cols-3">{children}</div>
    </fieldset>
  );
}

// ---------- Plantillas de condiciones generales ------------------------------------------

function Plantillas({ plantillas, correo, esAdmin }: { plantillas: PlantillaCondiciones[]; correo: string; esAdmin: boolean }) {
  const puedeEditar = (pl: PlantillaCondiciones) => esAdmin || pl.creadoPor.toLowerCase() === correo.toLowerCase();
  return (
    <>
    {/* Celular: «Nueva plantilla» a lo ancho; cada plantilla se toca para editarla y «Borrar» va en el «⋯». */}
    <div className="space-y-5 lg:hidden">
      <ConVentana boton={<><IconPlus size={18} /> Nueva plantilla</>} titulo="Nueva plantilla" ancho="max-w-3xl" className={BOTON_MOVIL}>{<FormPlantilla />}</ConVentana>
      <ListaMovil vacio="Sin plantillas todavía.">
        {plantillas.map((pl) => (
          <TarjetaVentana
            key={pl.id}
            titulo={pl.nombre}
            meta={pl.texto.split("\n")[0]}
            ventana={pl.nombre}
            ancho="max-w-3xl"
            pie={puedeEditar(pl) ? <MasAcciones><BotonAccion accion={borrarPlantillaAction.bind(null, pl.id)} confirmar={`¿Borrar la plantilla «${pl.nombre}»?`} className={`${ITEM_MENU} text-alerta`}>Borrar</BotonAccion></MasAcciones> : undefined}
          >
            {puedeEditar(pl) ? <FormPlantilla pl={pl} /> : undefined}
          </TarjetaVentana>
        ))}
      </ListaMovil>
    </div>
    <div className="max-lg:hidden">
    <Seccion
      titulo="Plantillas de condiciones generales"
      accion={<ConVentana boton={<><IconPlus size={14} /> Plantilla</>} titulo="Nueva plantilla" ancho="max-w-3xl" className={BOTON_SEC}>{<FormPlantilla />}</ConVentana>}
    >
      <p className="mb-3 max-w-3xl text-sm text-gris max-lg:hidden">Textos de condiciones que se cargan con un clic al hacer una cotización (en «Condiciones generales», «Usar plantilla…»). Cambiar o borrar una plantilla no toca las cotizaciones que ya la usaron.</p>
      <ul className={`${TARJETA} max-w-3xl divide-y divide-borde`}>
        {plantillas.map((pl) => {
          const puede = esAdmin || pl.creadoPor.toLowerCase() === correo.toLowerCase();
          return (
            <li key={pl.id} className="flex items-start gap-3 px-4 py-3 text-sm">
              <span className="min-w-0 flex-1">
                <span className="font-semibold text-tinta">{pl.nombre}</span>
                <span className="mt-0.5 line-clamp-2 block whitespace-pre-line text-xs text-gris">{pl.texto}</span>
              </span>
              {puede && (
                <span className="flex shrink-0 items-center gap-3">
                  <ConVentana boton="Editar" titulo={pl.nombre} ancho="max-w-3xl" className="text-xs font-semibold text-naranjo max-lg:min-h-11">{<FormPlantilla pl={pl} />}</ConVentana>
                  <BotonAccion accion={borrarPlantillaAction.bind(null, pl.id)} confirmar={`¿Borrar la plantilla «${pl.nombre}»?`} className="text-xs font-semibold text-gris hover:text-alerta max-lg:min-h-11">Borrar</BotonAccion>
                </span>
              )}
            </li>
          );
        })}
        {plantillas.length === 0 && <li className="px-4 py-4 text-xs text-gris">Sin plantillas. Crea una con «+ Plantilla» (por ejemplo: arriendo de equipos, servicio en faena, venta).</li>}
      </ul>
    </Seccion>
    </div>
    </>
  );
}

function FormPlantilla({ pl }: { pl?: PlantillaCondiciones }) {
  return (
    <FormAccion accion={guardarPlantillaAction.bind(null, pl?.id ?? null)}>
      <Campo etiqueta="Nombre *"><input name="nombre" required maxLength={80} defaultValue={pl?.nombre} className={CAMPO} placeholder="Arriendo de equipos" /></Campo>
      <Campo etiqueta="Condiciones *" ayuda={`Hasta ${MAX_CARACTERES_GENERALES.toLocaleString("es-CL")} caracteres. Una condición por línea se lee mejor.`}>
        <textarea name="texto" required rows={10} maxLength={MAX_CARACTERES_GENERALES} defaultValue={pl?.texto} className={CAMPO} />
      </Campo>
    </FormAccion>
  );
}

// ---------- Automatizaciones ------------------------------------------------------------

function CategoriaAuto({ titulo, icono, children }: { titulo: string; icono: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-naranjo">{icono} {titulo}</h2>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

type EstadoAuto = { activo: boolean; texto: string };

/**
 * Una sección plegada: una fila con el nombre, un resumen y, si aplica, si está andando. Al hacer clic se abre
 * en una ventana, para que la configuración no sea un solo pergamino de formularios.
 */
function FilaVentana({ titulo, texto, icono, estado, ancho, children }: { titulo: string; texto: string; icono?: React.ReactNode; estado?: EstadoAuto; ancho?: string; children: React.ReactNode }) {
  return (
    <ConVentana
      titulo={titulo}
      descripcion={texto}
      ancho={ancho}
      className={`${TARJETA} group flex w-full items-center gap-4 px-4 py-3.5 text-left max-lg:gap-3 max-lg:px-3 transition hover:border-naranjo/50`}
      boton={
        <>
          {icono && <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-naranjo/10 text-naranjo">{icono}</span>}
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-tinta group-hover:text-naranjo">{titulo}</span>
            <span className="mt-0.5 block text-xs text-gris max-lg:line-clamp-1">{texto}</span>
          </span>
          {estado && <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${estado.activo ? "bg-emerald-500/10 text-ok" : "bg-tinta/[0.06] text-gris"}`}>{estado.texto}</span>}
          <IconChevronRight size={16} className="shrink-0 text-gris group-hover:text-naranjo" />
        </>
      }
    >
      {children}
    </ConVentana>
  );
}

function estadoAvisos(config: ConfigAvisosArriendo | null): EstadoAuto {
  if (!config) return { activo: false, texto: "Sin configurar" };
  if (!config.activo) return { activo: false, texto: "Apagado" };
  const n = config.destinatarios.length;
  return n > 0 ? { activo: true, texto: `Activo · ${n} persona${n === 1 ? "" : "s"}` } : { activo: false, texto: "Activo · sin destinatarios" };
}

function estadoComprasMes(config: ConfigComprasMes): EstadoAuto {
  return config.activo ? { activo: true, texto: `Envío el día ${config.dia}` } : { activo: false, texto: "Solo descarga" };
}

function ExcelComprasMes({ hoy, config, esAdmin }: { hoy: string; config: ConfigComprasMes; esAdmin: boolean }) {
  return (
    <div className={`${TARJETA} p-5`}>
      {!esAdmin && <p className="mb-4 rounded-lg bg-tinta/[0.04] px-3 py-2 text-xs text-gris">Solo el administrador del sistema puede cambiar los correos y el envío automático.</p>}
      <ComprasMesExcel hoy={hoy} config={{ activo: config.activo, dia: config.dia, correos: config.correos, ultimo: config.ultimo }} esAdmin={esAdmin} />
    </div>
  );
}

// ---------- Avisos de vencimiento de arriendos ------------------------------------------

async function datosAvisos(empresaId: string, hoy: string): Promise<{ config: ConfigAvisosArriendo | null; candidatos: PersonaFlujo[]; hoyTocan: AvisoPendiente[] }> {
  const [config, candidatos] = await Promise.all([configAvisosArriendo(empresaId), candidatosDeFlujo()]);
  const hoyTocan = config ? await avisosDeHoy(empresaId, config, hoy).catch(() => []) : [];
  return { config, candidatos, hoyTocan };
}

const ETIQUETA_AVISO = { antes: "Por vencer", hoy: "Vence hoy", vencido: "Vencido" } as const;

function AvisosArriendo({ config, candidatos, hoyTocan, esAdmin }: { config: ConfigAvisosArriendo | null; candidatos: PersonaFlujo[]; hoyTocan: AvisoPendiente[]; esAdmin: boolean }) {
  if (!config) return <div className={`${TARJETA} max-w-3xl p-5 text-sm text-gris`}>{FALTA_SQL_AVISOS}</div>;
  const elegidos = new Set(config.destinatarios);
  return (
    <div className="grid max-w-5xl gap-5 lg:grid-cols-[1fr_20rem]">
      <div className={`${TARJETA} p-5 max-lg:p-4`}>
        {!esAdmin && <p className="mb-4 rounded-lg bg-tinta/[0.04] px-3 py-2 text-xs text-gris">Solo el administrador del sistema puede cambiar esta configuración.</p>}
        <FormAccion accion={guardarAvisosArriendoAction} className="space-y-6">
          <GrupoParametros titulo="Cuándo avisar" icono={<IconBell size={15} />}>
            <label className="flex items-center gap-2.5 rounded-xl border border-borde p-3 text-sm lg:col-span-3">
              <input type="checkbox" name="activo" defaultChecked={config.activo} />
              <span className="font-semibold text-tinta">Avisos activos</span>
            </label>
            <Campo etiqueta="Días antes del vencimiento" ayuda="Un solo aviso, cuando faltan N días. 0 = sin aviso previo"><input name="diasAntes" defaultValue={config.diasAntes} inputMode="numeric" className={CAMPO} /></Campo>
            <label className="flex items-center gap-2.5 self-start rounded-xl border border-borde p-3 text-sm lg:mt-6">
              <input type="checkbox" name="avisoHoy" defaultChecked={config.avisoHoy} />
              <span className="text-tinta">El día que vence</span>
            </label>
            <label className="flex items-start gap-2.5 self-start rounded-xl border border-borde p-3 text-sm lg:mt-6">
              <input type="checkbox" name="avisoVencido" defaultChecked={config.avisoVencido} className="mt-0.5" />
              <span className="text-tinta">Cada día, ya vencido<span className="block text-[11px] text-gris">Hasta que se facture o se marque terminado</span></span>
            </label>
            <p className="text-[11px] text-gris lg:col-span-3 max-lg:hidden">Un solo envío al día, a las 8 de la mañana, solo de arriendos en curso. El aviso previo y el del día de vencimiento salen una vez; el de vencido, un correo por día.</p>
          </GrupoParametros>
          <GrupoParametros titulo="A quién le llegan" icono={<IconUsers size={15} />}>
            <div className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-borde p-2 lg:col-span-3">
              {candidatos.length === 0 && <p className="p-2 text-xs text-gris">No hay usuarios con Gestión financiera.</p>}
              {candidatos.map((c) => (
                <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-tinta/[0.04] max-lg:min-h-11">
                  <input type="checkbox" name="destinatarios" value={c.id} defaultChecked={elegidos.has(c.id)} />
                  <span className="text-tinta">{c.nombre}</span>
                  <span className="truncate text-[11px] text-gris">{c.correo}</span>
                </label>
              ))}
            </div>
            <p className="text-[11px] text-gris lg:col-span-3">{elegidos.size > 0 ? `${elegidos.size} persona(s) reciben los avisos.` : "Sin nadie elegido no se envía ningún aviso."} Solo aparecen usuarios del Core con Gestión financiera: el enlace del correo pide sesión.</p>
          </GrupoParametros>
        </FormAccion>
      </div>

      <div className="space-y-3">
        <div className={`${TARJETA} p-4`}>
          <h3 className="text-sm font-bold text-tinta">Hoy tocan {hoyTocan.length} aviso(s)</h3>
          <ul className="mt-2 space-y-1.5">
            {hoyTocan.slice(0, 8).map((a) => (
              <li key={`${a.hitoId}-${a.tipo}`} className="text-xs">
                <a href={`/finanzas/ventas/hito/${a.hitoId}`} className="font-semibold text-tinta hover:text-naranjo">{a.codigo}</a>
                <span className="text-gris"> · {a.empresa} · {ETIQUETA_AVISO[a.tipo]} ({fechaCl(a.vence)})</span>
              </li>
            ))}
            {hoyTocan.length > 8 && <li className="text-xs text-gris">y {hoyTocan.length - 8} más.</li>}
            {hoyTocan.length === 0 && <li className="text-xs text-gris">Ningún arriendo por vencer o vencido sin facturar.</li>}
          </ul>
        </div>
        <div className={`${TARJETA} p-4`}>
          <p className="mb-2 text-xs text-gris">Para ver cómo llega, te mandamos un ejemplo solo a ti.</p>
          <BotonAccion accion={enviarEjemploAvisoAction} className={BOTON_SEC}><IconSend size={14} /> Enviarme un ejemplo</BotonAccion>
        </div>
      </div>
    </div>
  );
}
