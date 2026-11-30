-- Aviso de devolución de un arriendo: desde el hito, Ventas o Finanzas le avisa a Inventario que los equipos se
-- van a devolver (fecha estimada y una nota), para que bodega esté lista y valide la recepción. Cada aviso queda
-- registrado aquí; además cae en la campana y en Mi Día de los administradores de inventario, y les llega un correo.
-- Ver lib/fin/arriendo-devolucion-aviso.ts. El aviso vigente de un hito es el último, mientras el arriendo siga abierto.
--
-- Solo agrega una tabla nueva: no toca datos existentes. Se puede correr más de una vez.
-- Sin bloques «do $$» (el editor SQL de Supabase los cortaba).
--
-- Para deshacer (borra solo esta tabla, nada más):
--   drop table if exists public.fin_arriendo_avisos_devolucion;

create table if not exists public.fin_arriendo_avisos_devolucion (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas (id),
  hito_id        uuid not null references public.fin_hitos (id) on delete cascade,
  fecha_estimada date not null,
  nota           text,
  enviado_por    text not null,
  enviado_en     timestamptz not null default now(),
  -- A quiénes se les avisó (correos).
  destinatarios  text[] not null default '{}'
);

create index if not exists fin_arriendo_avisos_devolucion_hito_idx on public.fin_arriendo_avisos_devolucion (hito_id, enviado_en desc);

alter table public.fin_arriendo_avisos_devolucion enable row level security;

notify pgrst, 'reload schema';
