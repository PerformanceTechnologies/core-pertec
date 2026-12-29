-- Dividir un cargo del banco (una nómina) entre los pagos que la forman, cada uno con su categoría y proyecto.
--
-- · fin_movimiento_partes: una fila por línea de la nómina ya clasificada. Lo que no tiene fila sigue «por aclarar».
--   El movimiento no se modifica: mientras tenga partes, los totales usan las partes en vez de su categoría, y al borrarlas
--   queda como estaba. pago_id es el pago que se le ligó a esa línea, si se ligó una factura.
--
-- Solo agrega una tabla. Se puede correr más de una vez.

create table if not exists public.fin_movimiento_partes (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references public.empresas(id),
  movimiento_id    uuid not null references public.fin_movimientos(id) on delete cascade,
  id_linea         text not null,
  monto            numeric(18,2) not null check (monto > 0),
  categoria_id     uuid not null references public.fin_categorias(id),
  subcategoria_id  uuid references public.fin_subcategorias(id),
  proyecto_id      uuid references public.fin_proyectos(id),
  pago_id          uuid references public.fin_pagos(id) on delete set null,
  creado_por       text,
  creado_en        timestamptz not null default now(),
  unique (movimiento_id, id_linea)
);
create index if not exists fin_movimiento_partes_empresa_idx on public.fin_movimiento_partes (empresa_id);

alter table public.fin_movimiento_partes enable row level security;

notify pgrst, 'reload schema';

-- ── Para deshacer (se pierden las divisiones guardadas; los movimientos quedan como antes de dividirlos) ──
--
-- drop table if exists public.fin_movimiento_partes;
-- notify pgrst, 'reload schema';
