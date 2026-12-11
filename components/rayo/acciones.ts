// Las acciones del rayo (el botón central de la barra de abajo en el celular).
//
// Cada acción es un enlace a una pantalla que YA existe para crear algo. `requiere` es la URL de la
// aplicación que hay que tener asignada para verla (la misma `url` de la tabla `aplicaciones`); sin
// `requiere`, la ve todo el mundo, igual que los tres atajos de siempre (components/Atajos.tsx). La
// página de destino igual revisa los permisos: esto solo evita ofrecer lo que no se puede usar.

import {
  IconArrowsExchange,
  IconCamera,
  IconCar,
  IconCoin,
  IconContract,
  IconId,
  IconTruckDelivery,
  IconFileInvoice,
  IconFilePlus,
  IconMessagePlus,
  IconShoppingCart,
  IconUserPlus,
  IconUsers,
  IconWallet,
  type Icon,
} from "@tabler/icons-react";

export interface AccionRayo {
  id: string;
  nombre: string;
  detalle: string;
  href: string;
  icono: Icon;
  /** Clases del cuadro del ícono. */
  tono: string;
  /** El grupo con que se lista en «Todas las acciones». */
  grupo: string;
  requiere?: string;
  soloAdmin?: boolean;
  /** Los invitados externos no ven el Muro. */
  sinInvitados?: boolean;
}

export const ACCIONES_RAYO: AccionRayo[] = [
  { id: "escanear", nombre: "Escanear gasto", detalle: "Foto a la boleta y se lee sola", href: "/rendir-gastos/gastos?escanear=1", icono: IconCamera, tono: "bg-naranjo/12 text-naranjo", grupo: "Gastos y compras" },
  { id: "fondo", nombre: "Solicitar fondo", detalle: "Dinero para tus gastos", href: "/rendir-gastos?solicitar=1", icono: IconWallet, tono: "bg-teal/12 text-teal", grupo: "Gastos y compras" },
  { id: "compra", nombre: "Solicitar compra", detalle: "Nueva orden de compra", href: "/finanzas/compras/nueva", icono: IconShoppingCart, tono: "bg-info/12 text-info", grupo: "Gastos y compras" },
  { id: "factura", nombre: "Emitir factura", detalle: "Documento al SII", href: "/finanzas/facturacion/nuevo", icono: IconFileInvoice, tono: "bg-aviso/12 text-aviso", grupo: "Finanzas", requiere: "/gestion-financiera" },
  { id: "lead", nombre: "Nuevo lead", detalle: "Una oportunidad nueva", href: "/leads/nuevo", icono: IconUserPlus, tono: "bg-aviso/12 text-aviso", grupo: "CRM", requiere: "/leads" },
  { id: "cotizacion", nombre: "Nueva cotización", detalle: "Cotización en PDF", href: "/leads/cotizaciones/nueva", icono: IconFilePlus, tono: "bg-naranjo/12 text-naranjo", grupo: "CRM", requiere: "/leads" },
  { id: "operacion", nombre: "Mover stock", detalle: "Nueva operación de inventario", href: "/inventario/operaciones/nueva", icono: IconArrowsExchange, tono: "bg-ok/12 text-ok", grupo: "Inventario", requiere: "/inventario" },
  { id: "muro", nombre: "Publicar en el Muro", detalle: "Para todo el equipo", href: "/muro", icono: IconMessagePlus, tono: "bg-naranjo/12 text-naranjo", grupo: "Equipo", sinInvitados: true },
  { id: "contrato", nombre: "Nuevo contrato", detalle: "Con su carpeta de arranque", href: "/contratos/nuevo", icono: IconContract, tono: "bg-info/12 text-info", grupo: "Contratos", requiere: "/contratos", soloAdmin: true },
  { id: "usuario", nombre: "Nuevo usuario", detalle: "Dar acceso al Core", href: "/usuarios/nuevo", icono: IconUsers, tono: "bg-gris/15 text-gris", grupo: "Administración", soloAdmin: true },
];

/** Las que puede usar esta persona, según sus aplicaciones. */
export function accionesDisponibles(appUrls: string[], { esAdmin, invitado }: { esAdmin: boolean; invitado: boolean }): AccionRayo[] {
  const tiene = new Set(appUrls);
  return ACCIONES_RAYO.filter(
    (a) => (!a.requiere || esAdmin || tiene.has(a.requiere)) && (!a.soloAdmin || esAdmin) && (!a.sinInvitados || !invitado),
  );
}

/** Qué ofrecer primero según la pantalla: el nombre del lugar y las acciones de ahí. */
const CONTEXTOS: { prefijos: string[]; donde: string; ids: string[] }[] = [
  { prefijos: ["/rendir-gastos"], donde: "Rendir gastos", ids: ["escanear", "fondo"] },
  { prefijos: ["/finanzas", "/gestion-financiera"], donde: "Finanzas", ids: ["factura", "compra", "escanear"] },
  { prefijos: ["/leads", "/cotizador", "/ofertas"], donde: "CRM", ids: ["cotizacion", "lead"] },
  { prefijos: ["/inventario", "/flota", "/valorizacion-historica"], donde: "Inventario", ids: ["operacion", "compra"] },
  { prefijos: ["/contratos"], donde: "Contratos", ids: ["contrato"] },
  { prefijos: ["/muro"], donde: "el Muro", ids: ["muro"] },
  { prefijos: ["/usuarios", "/aplicaciones"], donde: "Administración", ids: ["usuario"] },
];

/**
 * Las acciones de ADENTRO de un contrato: dependen de cuál está abierto, así que no van en la lista
 * fija (ni se pueden fijar). La página de destino revisa el permiso de la persona en ese contrato.
 */
function accionesDelContrato(slug: string): AccionRayo[] {
  const base = `/contratos/${slug}`;
  return [
    { id: "acreditar", nombre: "Acreditar persona", detalle: "Nueva acreditación en este contrato", href: `${base}/acreditacion/nueva`, icono: IconId, tono: "bg-info/12 text-info", grupo: "Contrato" },
    { id: "acreditar-vehiculo", nombre: "Acreditar vehículo", detalle: "Nuevo vehículo en este contrato", href: `${base}/acreditacion-vehiculos/nueva`, icono: IconCar, tono: "bg-teal/12 text-teal", grupo: "Contrato" },
    { id: "logistica", nombre: "Registrar logística", detalle: "Pasajes, alojamiento, traslados", href: `${base}/logistica/nueva`, icono: IconTruckDelivery, tono: "bg-ok/12 text-ok", grupo: "Contrato" },
    { id: "gasto-arranque", nombre: "Gasto de arranque", detalle: "Anotar un gasto del contrato", href: `${base}/gastos-arranque/nueva`, icono: IconCoin, tono: "bg-aviso/12 text-aviso", grupo: "Contrato" },
  ];
}

/** Lo de la pantalla: `ids` de la lista fija y `propias` (las que dependen de la ruta, como las del contrato). */
export function contextoDeRuta(ruta: string): { donde: string; ids: string[]; propias: AccionRayo[] } | null {
  const partes = decodeURIComponent(ruta).split("/");
  if (partes[1] === "contratos" && partes[2] && partes[2] !== "nuevo") {
    return { donde: "este contrato", ids: [], propias: accionesDelContrato(partes[2]) };
  }
  const c = CONTEXTOS.find((x) => x.prefijos.some((p) => ruta === p || ruta.startsWith(`${p}/`)));
  return c ? { donde: c.donde, ids: c.ids, propias: [] } : null;
}

/** Las fijadas por omisión: los tres atajos de siempre. */
export const FIJADAS_POR_OMISION = ["escanear", "fondo", "compra"];
export const MAX_FIJADAS = 6;
export const CLAVE_FIJADAS = "core-rayo-fijadas";
