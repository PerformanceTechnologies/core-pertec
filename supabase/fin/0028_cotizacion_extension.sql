-- Cotización de una extensión de arriendo.
--
-- · extension_hito_id: el hito de la extensión (fin_hitos.extension_de) que esta cotización cotiza al cliente. Al
--   aceptarla NO se crea proyecto ni hitos nuevos: se confirma ese hito y, si el cliente trae una OC nueva, se
--   guarda en él; si no, se sigue usando la OC del arriendo original.
--
-- Solo agrega. Las cotizaciones que ya existen quedan con null: nada cambia para ellas. Se puede correr más de una vez.

alter table public.fin_cotizaciones add column if not exists extension_hito_id uuid references public.fin_hitos(id);
create index if not exists fin_cotizaciones_extension_hito_idx on public.fin_cotizaciones (extension_hito_id) where extension_hito_id is not null;

notify pgrst, 'reload schema';

-- ── Para deshacer ────────────────────────────────────────────────────────────────────────────────────
-- drop index if exists public.fin_cotizaciones_extension_hito_idx;
-- alter table public.fin_cotizaciones drop column if exists extension_hito_id;
-- notify pgrst, 'reload schema';
