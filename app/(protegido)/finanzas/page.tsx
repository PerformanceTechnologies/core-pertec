import Link from "next/link";
import { IconChecks, IconChevronRight } from "@tabler/icons-react";
import { exigirAccesoApp, puedeVerApp } from "@/lib/autorizacion";
import { obtenerIcono } from "@/lib/iconos";
import { SUBPANELES_FINANZAS } from "@/lib/finanzas-subpaneles";
import { obtenerSubpanelesFinanzasGuardados, subpanelFinanzasPermitido } from "@/lib/finanzas-subpaneles-usuario";
import { pendientesDeCompras } from "@/lib/fin/oc-pendientes";
import { pendientesDeFinanzas } from "@/lib/fin/pendientes-flujos";
import { RUTA_COMPRAS } from "@/lib/fin/datos";
import { TARJETA } from "@/lib/estilos";

/** Ya no se muestran: sus consultas viven en Finanzas › Facturación (Recibidos y Archivo). facturas-ih tiene su propio acceso. */
const OCULTOS = new Set(["facturas-ih", "sii", "facturas-historicas"]);

const SLUG_APP = "finanzas";

/**
 * La entrada a Finanzas: primero LO QUE HAY QUE HACER, cada cosa con su número y un toque para resolverla; abajo, las
 * áreas. Lo pendiente sale de lo mismo que usa Mi Día (aprobaciones de compras y los flujos donde la persona está
 * asignada), así que cada quien ve solo lo que le toca.
 */
export default async function FinanzasPage() {
  const usuario = await exigirAccesoApp(SLUG_APP);

  // Cada sub-panel de Finanzas tiene su propio permiso fino (ver lib/finanzas-subpaneles-usuario.ts),
  // asignable por el admin desde /usuarios -- el admin siempre ve todos.
  const [guardados, conGestion, compras, flujos] = await Promise.all([
    usuario.rol === "admin" ? Promise.resolve([]) : obtenerSubpanelesFinanzasGuardados(usuario.id),
    // Ventas, Facturación y Compras: de Gestión financiera por dentro (su propio permiso).
    usuario.rol === "admin" ? Promise.resolve(true) : puedeVerApp(usuario, "gestion-financiera"),
    // Ambas devuelven vacío (no fallan) si la persona no usa Finanzas o algo sale mal.
    pendientesDeCompras(usuario),
    pendientesDeFinanzas(usuario),
  ]);
  const subpaneles = SUBPANELES_FINANZAS.filter(
    (sp) => !OCULTOS.has(sp.slug) && (usuario.rol === "admin" || subpanelFinanzasPermitido(sp.slug, guardados)),
  );

  const areas = [
    ...(conGestion
      ? [
          { slug: "ventas", nombre: "Ventas y cobranza", descripcion: "Hitos por facturar, facturas emitidas y cobros.", href: "/finanzas/ventas", icono: "receipt" },
          { slug: "facturacion", nombre: "Facturación", descripcion: "Emitir facturas, notas y guías; recibidos del SII.", href: "/finanzas/facturacion", icono: "file-invoice" },
          { slug: "compras", nombre: "Compras y pagos", descripcion: "De la solicitud de compra al pago al proveedor.", href: "/finanzas/compras", icono: "shopping-cart" },
        ]
      : []),
    ...subpaneles,
  ];

  // Lo pendiente de la empresa activa, de lo más urgente (decidir) a lo operativo.
  const pendientes: { clave: string; texto: string; cantidad: number; href: string }[] = [];
  if (compras) {
    if (compras.porAprobar.length) pendientes.push({ clave: "aprobar", texto: "Compras por aprobar", cantidad: compras.porAprobar.length, href: `${RUTA_COMPRAS}?ver=aprobar` });
    if (compras.porVisar.length) pendientes.push({ clave: "visar", texto: "Compras por visar", cantidad: compras.porVisar.length, href: `${RUTA_COMPRAS}?ver=visar` });
    if (compras.devueltas.length) pendientes.push({ clave: "devueltas", texto: "Tus solicitudes devueltas", cantidad: compras.devueltas.length, href: `${RUTA_COMPRAS}?ver=mias` });
  }
  const activa = flujos.find((f) => f.esActiva);
  pendientes.push(...(activa?.items ?? []));
  const otras = flujos.filter((f) => !f.esActiva);

  return (
    <div className="mx-auto max-w-3xl space-y-8 lg:max-w-none">
      <header>
        <span className="etiqueta-seccion">Finanzas</span>
        <h1 className="mt-1 font-condensed text-3xl font-bold uppercase leading-none text-tinta">¿Qué hay que hacer?</h1>
      </header>

      <section aria-label="Pendientes">
        {pendientes.length === 0 ? (
          <div className={`${TARJETA} flex items-center gap-3 p-5`}>
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-ok/12 text-ok"><IconChecks size={22} /></span>
            <p className="font-semibold text-tinta">Todo al día. No tienes nada pendiente aquí.</p>
          </div>
        ) : (
          <ul className="grid gap-2.5 lg:grid-cols-2">
            {pendientes.map((p) => (
              <li key={p.clave}>
                <Link href={p.href} className={`${TARJETA} flex min-h-16 items-center gap-4 px-4 py-3 transition hover:border-naranjo/40 active:scale-[.99]`}>
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-naranjo/10 font-condensed text-2xl font-bold tabular-nums text-naranjo">{p.cantidad}</span>
                  <span className="min-w-0 flex-1 text-[15px] font-semibold leading-snug text-tinta">{p.texto}</span>
                  <IconChevronRight size={20} className="shrink-0 text-gris" />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {otras.length > 0 && (
          <p className="mt-3 text-sm text-gris">
            También tienes pendientes en {otras.map((o) => `${o.empresa} (${o.items.reduce((s, i) => s + i.cantidad, 0)})`).join(" y ")}: cámbiate de empresa arriba para verlos.
          </p>
        )}
      </section>

      <section aria-label="Áreas">
        <p className="etiqueta-seccion mb-3">Áreas</p>
        {/* Columnas según cuántas áreas hay: con 4 en una grilla de 3 quedaba una sola abajo. */}
        <div className={`grid grid-cols-2 gap-2.5 ${areas.length % 4 === 0 ? "lg:grid-cols-4" : "sm:grid-cols-3"}`}>
          {areas.map((a) => {
            const Icono = obtenerIcono(a.icono);
            return (
              <Link key={a.slug} href={a.href} className={`${TARJETA} flex flex-col gap-2.5 p-4 transition hover:border-naranjo/40 active:scale-[.99]`}>
                <span className="grid size-10 place-items-center rounded-xl bg-naranjo/10 text-naranjo"><Icono size={21} stroke={1.75} aria-hidden /></span>
                <span className="font-condensed text-base font-bold uppercase leading-tight text-tinta">{a.nombre}</span>
                <span className="text-xs leading-snug text-gris max-lg:hidden">{a.descripcion}</span>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
