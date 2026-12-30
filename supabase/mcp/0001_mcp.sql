-- Conector de Claude (MCP): usar el Core desde Claude (web, celular, escritorio y Claude Code).
--
-- Crea la app en el catálogo (se asigna por persona en Usuarios; el admin del Core entra siempre),
-- las conexiones autorizadas y la auditoría de todo lo que se escribe por el conector.
--
-- Mientras esta migración no esté aplicada, nadie puede conectarse.

insert into public.aplicaciones (nombre, slug, url, tipo, icono, color, descripcion, estado, orden)
select 'Claude en el celular', 'claude', '/conectar-claude', 'interna', 'apps', 'naranjo',
       'Consulta y registra datos del Core conversando con Claude, desde el celular o el computador.',
       'activa', 90
where not exists (select 1 from public.aplicaciones where slug = 'claude');

-- Una fila por conexión autorizada. De los códigos y tokens solo se guarda la huella (SHA-256):
-- con la base no se puede usar el conector.
create table if not exists public.mcp_conexiones (
  id                uuid primary key default gen_random_uuid(),
  usuario_id        uuid not null references public.usuarios(id) on delete cascade,
  cliente_nombre    text not null,
  client_id         text not null,
  retorno           text not null,
  escritura         boolean not null default false,
  codigo_hash       text unique,
  codigo_challenge  text,
  codigo_expira_en  timestamptz,
  access_hash       text unique,
  access_expira_en  timestamptz,
  refresh_hash      text unique,
  refresh_expira_en timestamptz,
  creada_en         timestamptz not null default now(),
  usada_en          timestamptz,
  revocada_en       timestamptz
);
create index if not exists mcp_conexiones_usuario on public.mcp_conexiones (usuario_id, creada_en desc);

-- Toda escritura queda acá ANTES de ejecutarse, con las filas como estaban.
create table if not exists public.mcp_auditoria (
  id           uuid primary key default gen_random_uuid(),
  usuario_id   uuid references public.usuarios(id) on delete set null,
  correo       text not null,
  conexion_id  uuid references public.mcp_conexiones(id) on delete set null,
  herramienta  text not null,
  base         text,
  tabla        text,
  operacion    jsonb not null default '{}'::jsonb,
  antes        jsonb,
  despues      jsonb,
  filas        integer,
  estado       text not null check (estado in ('pendiente', 'ejecutando', 'ejecutada', 'fallida')),
  error        text,
  creado_en    timestamptz not null default now(),
  ejecutada_en timestamptz
);
create index if not exists mcp_auditoria_fecha on public.mcp_auditoria (creado_en desc);

alter table public.mcp_conexiones enable row level security;
alter table public.mcp_auditoria enable row level security;
grant select, insert, update, delete on public.mcp_conexiones, public.mcp_auditoria to service_role;

notify pgrst, 'reload schema';
