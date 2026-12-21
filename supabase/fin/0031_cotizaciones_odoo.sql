-- Cotizaciones traídas desde Odoo (sale.order) con /api/finanzas/migrar-odoo-cotizaciones.
--
-- · odoo_id: el id de la cotización en Odoo. Con él la importación se puede repetir sin duplicar.
-- · historica: la cotización es solo registro. Se ve en Leads › Cotizaciones › Históricas con su cliente,
--   líneas y totales, pero NO cuenta en los indicadores, el seguimiento automático ni los avisos, y no se
--   puede editar, enviar ni aceptar. Las cotizaciones que ya existen quedan con false: nada cambia para ellas.
--
-- Solo agrega. Se puede correr más de una vez.

alter table public.fin_cotizaciones add column if not exists odoo_id integer;
alter table public.fin_cotizaciones add column if not exists historica boolean not null default false;
create unique index if not exists fin_cotizaciones_odoo_uq on public.fin_cotizaciones (empresa_id, odoo_id) where odoo_id is not null;

notify pgrst, 'reload schema';

-- ── Para deshacer (borra lo importado de Odoo y luego las columnas) ──────────────────────────────────
--
-- delete from public.fin_cotizaciones where odoo_id is not null;   -- las líneas se borran en cascada
-- drop index if exists public.fin_cotizaciones_odoo_uq;
-- alter table public.fin_cotizaciones drop column if exists historica;
-- alter table public.fin_cotizaciones drop column if exists odoo_id;
-- notify pgrst, 'reload schema';
