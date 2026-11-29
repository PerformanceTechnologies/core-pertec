-- Entrega y devolución de arriendos: cada salida y cada regreso de equipos de un hito de arriendo queda
-- registrado con su detalle, sus fotos (en SharePoint, ver lib/fin/adjuntos.ts) y las cantidades por
-- producto. Al VALIDAR un registro se mueve el inventario:
--   · entrega    → bodega a «Clientes» (el stock baja).
--   · devolución → lo que vuelve bueno o dañado entra a la bodega; lo dañado o no devuelto deja el
--                  producto «no operativo». Lo no devuelto no entra a la bodega y queda anotado en el
--                  hito para volver a cobrarlo.
--
-- Solo agrega dos tablas nuevas: no toca datos existentes. Se puede correr más de una vez.
-- Sin bloques «do $$» (el editor SQL de Supabase los cortaba).
--
-- Para deshacer (borra solo estas dos tablas, nada más):
--   drop table if exists public.fin_arriendo_registro_lineas;
--   drop table if exists public.fin_arriendo_registros;

create table if not exists public.fin_arriendo_registros (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references public.empresas (id),
  hito_id          uuid not null references public.fin_hitos (id) on delete cascade,
  tipo             text not null check (tipo in ('entrega', 'devolucion')),
  fecha            date not null default current_date,
  detalle          text,
  guia_despacho    text,
  -- La bodega de la que salen (entrega) o a la que vuelven (devolución) los equipos.
  almacen_id       uuid references public.inv_almacenes (id),
  estado           text not null default 'borrador' check (estado in ('borrador', 'validado')),
  registrado_por   text,
  validado_por     text,
  validado_en      timestamptz,
  -- El movimiento de inventario que generó la validación.
  transferencia_id uuid references public.inv_transferencias (id) on delete set null,
  creado_en        timestamptz not null default now()
);

create index if not exists fin_arriendo_registros_hito_idx on public.fin_arriendo_registros (hito_id, creado_en);

create table if not exists public.fin_arriendo_registro_lineas (
  id          uuid primary key default gen_random_uuid(),
  registro_id uuid not null references public.fin_arriendo_registros (id) on delete cascade,
  producto_id uuid not null references public.inv_productos (id),
  cantidad    numeric(14, 4) not null check (cantidad > 0),
  -- Solo en devoluciones: cómo volvió esa cantidad.
  resultado   text check (resultado in ('ok', 'danado', 'no_devuelto')),
  nota        text,
  -- Un equipo no devuelto se vuelve a cobrar: aquí queda marcado cuando ya se cobró.
  cobrado     boolean not null default false
);

create index if not exists fin_arriendo_registro_lineas_reg_idx on public.fin_arriendo_registro_lineas (registro_id);

alter table public.fin_arriendo_registros enable row level security;
alter table public.fin_arriendo_registro_lineas enable row level security;

notify pgrst, 'reload schema';
