-- Vigilancia del Core: registro de errores del servidor.
--
-- Cada error que el Core no alcanza a manejar (una página que se cae, una acción que revienta) y cada archivo
-- que SharePoint no recibe queda acá. La revisión de GitHub (.github/workflows/vigilancia-core.yml) lo mira cada
-- 30 minutos y avisa a soporte@ si se juntan muchos. Solo administradores lo ven (RLS sin políticas: lo lee el
-- servidor). Los de más de 90 días se borran SOLO con confirmación en Contratos › Por eliminar › Limpieza.
--
-- Solo agrega. Se puede correr más de una vez.

create table if not exists public.core_errores (
  id        bigint generated always as identity primary key,
  creado_en timestamptz not null default now(),
  tipo      text not null default 'servidor',
  ruta      text,
  metodo    text,
  mensaje   text,
  digest    text
);
create index if not exists core_errores_creado_idx on public.core_errores (creado_en desc);
alter table public.core_errores enable row level security;

notify pgrst, 'reload schema';

-- ── Para deshacer ──────────────────────────────────────────────────────────────────────────────────
-- drop table if exists public.core_errores;
-- notify pgrst, 'reload schema';
