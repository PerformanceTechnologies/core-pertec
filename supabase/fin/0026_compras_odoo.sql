-- Compras traídas desde Odoo (purchase.order) con /api/finanzas/migrar-odoo-compras.
--
-- · odoo_id: el id de la orden en Odoo. Con él la importación se puede repetir sin duplicar.
-- · historica: la compra es solo registro. Se ve con su PDF, líneas y proveedor, pero NO cuenta en los
--   pendientes, en lo comprometido ni en el flujo de caja (paso «Histórica (Odoo)»). Las compras que ya
--   existen quedan con false: nada cambia para ellas.
--
-- Solo agrega. Se puede correr más de una vez.

alter table public.fin_compras add column if not exists odoo_id integer;
alter table public.fin_compras add column if not exists historica boolean not null default false;
create unique index if not exists fin_compras_odoo_uq on public.fin_compras (empresa_id, odoo_id) where odoo_id is not null;

notify pgrst, 'reload schema';

-- ── Para deshacer (borra lo importado de Odoo y luego las columnas) ──────────────────────────────────
-- Primero los adjuntos y enlaces de las compras importadas; después las compras; al final las columnas.
--
-- delete from public.fin_adjuntos where entidad_tipo = 'compra' and entidad_id in (select id from public.fin_compras where odoo_id is not null);
-- delete from public.fin_documento_compras where compra_id in (select id from public.fin_compras where odoo_id is not null);
-- delete from public.fin_compras where odoo_id is not null;   -- las líneas se borran en cascada
-- drop index if exists public.fin_compras_odoo_uq;
-- alter table public.fin_compras drop column if exists historica;
-- alter table public.fin_compras drop column if exists odoo_id;
-- notify pgrst, 'reload schema';
