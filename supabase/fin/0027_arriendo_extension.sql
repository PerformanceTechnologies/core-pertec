-- Extender un arriendo: el período extra se cobra con un hito nuevo, enlazado al hito del arriendo.
--
-- · extension_de: el hito del arriendo que se extiende. El hito de la extensión no lleva entrega ni devolución
--   (eso sigue en el hito original) y no aparece como otro arriendo en Inventario › Arriendos. Cuando se valida la
--   devolución que cierra el arriendo, sus extensiones quedan terminadas y pasan a facturarse.
--
-- Corregir las fechas de inicio y término usa las columnas que ya existen (periodo_desde, periodo_hasta).
-- Solo agrega. Los hitos que ya existen quedan con null: nada cambia para ellos. Se puede correr más de una vez.

alter table public.fin_hitos add column if not exists extension_de uuid references public.fin_hitos(id);
create index if not exists fin_hitos_extension_de_idx on public.fin_hitos (extension_de) where extension_de is not null;

notify pgrst, 'reload schema';

-- ── Para deshacer ────────────────────────────────────────────────────────────────────────────────────
-- Los hitos de extensión que ya se crearon NO se borran (pueden estar facturados): solo se suelta el enlace.
--
-- drop index if exists public.fin_hitos_extension_de_idx;
-- alter table public.fin_hitos drop column if exists extension_de;
-- notify pgrst, 'reload schema';
