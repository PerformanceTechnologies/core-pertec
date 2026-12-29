-- Boletas de honorarios recibidas (vienen de SimpleFactura), con su proyecto, su tipo de gasto y el pago del banco.
--
-- · Una fila por boleta (emisor + folio). Traerlas de nuevo actualiza montos y estado sin perder lo asignado.
-- · El pago es un cargo de Tesorería (movimiento_id) y, si va dentro de una nómina, la línea (id_linea).
--   modo dice cómo se ligó: 'linea' (una línea de la nómina), 'cargo' (una transferencia entera) o 'dentro' (una parte
--   de un cargo sin detalle). antes guarda la clasificación que tenía el pago, para poder deshacer.
--
-- Solo agrega una tabla. Se puede correr más de una vez.

create table if not exists public.fin_honorarios (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references public.empresas(id),
  rut_emisor       text not null,
  folio            text not null,
  nombre           text,
  fecha            date not null,
  bruto            numeric(18,2) not null,
  retencion        numeric(18,2) not null default 0,
  liquido          numeric(18,2) not null,
  nula             boolean not null default false,
  proyecto_id      uuid references public.fin_proyectos(id),
  subcategoria_id  uuid references public.fin_subcategorias(id),
  movimiento_id    uuid references public.fin_movimientos(id) on delete set null,
  id_linea         text,
  modo             text check (modo in ('linea', 'cargo', 'dentro')),
  antes            jsonb,
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now(),
  unique (empresa_id, rut_emisor, folio)
);
create index if not exists fin_honorarios_fecha_idx on public.fin_honorarios (empresa_id, fecha);
-- Un pago respalda a lo más una boleta.
create unique index if not exists fin_honorarios_pago_idx on public.fin_honorarios (movimiento_id, coalesce(id_linea, '')) where movimiento_id is not null;

alter table public.fin_honorarios enable row level security;

notify pgrst, 'reload schema';

-- ── Para deshacer (se pierden las asignaciones y enlaces; lo clasificado en Tesorería queda como esté) ──
--
-- drop table if exists public.fin_honorarios;
-- notify pgrst, 'reload schema';
