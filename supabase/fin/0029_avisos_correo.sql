-- Avisos por correo de cobranza, acreditación de contratos, flota y fondos por rendir: un correo por aviso, una vez al
-- día. Se configuran en Gestión financiera › Configuración › Automatizaciones. Ver lib/avisos/.
--
-- Solo agrega dos tablas nuevas: no toca datos existentes. Se puede correr más de una vez.
--
-- Para deshacer (borra solo estas dos tablas, nada más):
--   drop table if exists public.avisos_correo_enviados;
--   drop table if exists public.avisos_correo_config;

-- La configuración, una fila por empresa y tipo de aviso. Sin fila = apagado.
create table if not exists public.avisos_correo_config (
  empresa_id      uuid not null references public.empresas(id),
  tipo            text not null check (tipo in ('cobranza', 'acreditacion', 'flota', 'fondos')),
  activo          boolean not null default false,
  -- Días respecto del vencimiento en que sale un aviso: 7 = faltan 7 días, 0 = vence hoy, -15 = venció hace 15.
  dias            int[] not null default '{}',
  -- Ya vencido, repetir cada N días (0 = no repetir).
  repetir         int not null default 0 check (repetir between 0 and 90),
  -- usuarios.id de quienes reciben (o se suman, según el tipo).
  destinatarios   uuid[] not null default '{}',
  actualizado_por text,
  actualizado_en  timestamptz not null default now(),
  primary key (empresa_id, tipo)
);

-- Registro de lo enviado: un aviso (tipo + qué + hito + clave) sale una sola vez aunque el proceso corra dos veces.
-- entidad = qué se avisa (la factura, el documento, el fondo…); hito = cuál de los avisos (d7, d0, d-15, promesa…);
-- clave = normalmente la fecha de vencimiento (si cambia, los avisos vuelven a salir para la nueva).
create table if not exists public.avisos_correo_enviados (
  id             uuid primary key default gen_random_uuid(),
  tipo           text not null,
  empresa_id     uuid not null references public.empresas(id),
  entidad        text not null,
  hito           text not null,
  clave          text not null,
  destinatarios  text[] not null default '{}',
  enviado_en     timestamptz not null default now(),
  unique (tipo, entidad, hito, clave)
);
create index if not exists avisos_correo_enviados_empresa on public.avisos_correo_enviados (empresa_id, tipo, enviado_en desc);

-- Solo el servidor (service role) las lee y escribe: sin políticas, nadie más.
alter table public.avisos_correo_config enable row level security;
alter table public.avisos_correo_enviados enable row level security;

comment on table public.avisos_correo_config is 'Configuración de los avisos por correo (cobranza, acreditación, flota, fondos), por empresa. Ver lib/avisos/.';
comment on table public.avisos_correo_enviados is 'Registro de avisos por correo enviados (para no repetirlos).';
