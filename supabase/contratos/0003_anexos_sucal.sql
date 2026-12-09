-- Anexos SUCAL de cada persona de la nómina: archivos con el nombre que uno les pone.
--
-- El archivo vive en la carpeta de la persona en SharePoint (como los documentos); acá se guarda su
-- nombre en el Core, el enlace y quién lo subió. Solo agrega: nada existente cambia. Se puede correr
-- más de una vez.

create table if not exists public.ct_acreditacion_anexos (
  id                 uuid primary key default gen_random_uuid(),
  persona_id         uuid not null references public.ct_acreditacion_personas(id) on delete cascade,
  nombre             text not null,
  item_id            text not null unique,
  archivo_nombre     text,
  url                text not null,
  subido_por         uuid references public.usuarios(id) on delete set null,
  subido_por_nombre  text,
  subido_en          timestamptz not null default now()
);
create index if not exists ct_acreditacion_anexos_persona on public.ct_acreditacion_anexos (persona_id, subido_en);
alter table public.ct_acreditacion_anexos enable row level security;

notify pgrst, 'reload schema';

-- ── Para deshacer ────────────────────────────────────────────────────────────────────────────────────
-- Los archivos quedan en SharePoint; solo se pierde la lista con sus nombres en el Core.
--
-- drop table if exists public.ct_acreditacion_anexos;
-- notify pgrst, 'reload schema';
