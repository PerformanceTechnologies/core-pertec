-- 0030 · Historial de correos enviados a cada contacto (facturas y otros DTE, cotizaciones y órdenes de compra).
--
-- Para qué: al enviar algo por correo a un cliente o proveedor al que ya se le escribió, el Core propone «Con copia a»
-- con las mismas personas que se copiaron antes, y muestra los envíos anteriores. Ver lib/correos-historial.ts.
--
-- No cambia ninguna tabla existente. Al final carga los envíos que ya estaban anotados en la auditoría (fin_auditoria),
-- así el historial parte con lo que se ha mandado hasta hoy. Se puede correr más de una vez: no duplica.
--
-- Deshacer: drop table if exists public.correos_enviados;

create table if not exists public.correos_enviados (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresas (id),
  -- A quién (cliente o proveedor de la libreta). null si no se pudo saber.
  contacto_id  uuid references public.finanzas_contactos (id) on delete set null,
  tipo         text not null check (tipo in ('factura', 'cotizacion', 'oc')),
  -- El documento enviado (emisión o fila del archivo DTE, cotización o compra).
  registro_id  uuid,
  -- Cómo se muestra: «Factura N° 120», «Cotización COT-000045», «OC 312».
  referencia   text,
  para         text[] not null default '{}',
  copias       text[] not null default '{}',
  asunto       text,
  enviado_por  text,
  enviado_en   timestamptz not null default now()
);

create index if not exists correos_enviados_contacto_idx on public.correos_enviados (empresa_id, contacto_id, enviado_en desc);
create index if not exists correos_enviados_registro_idx on public.correos_enviados (registro_id, enviado_en);

alter table public.correos_enviados enable row level security;

comment on table public.correos_enviados is 'Correos enviados a contactos desde el Core (DTE, cotizaciones, OC): para proponer las mismas copias y ver el historial.';

-- ── Carga de lo ya enviado (desde la auditoría) ──

-- «Enviado a a@x.cl, b@y.cl» / «Copia enviada a …» / «OC 12 enviada a …» → {a@x.cl, b@y.cl}
create or replace function pg_temp.correos_de(detalle text) returns text[] language sql immutable as $$
  select coalesce(array_remove(string_to_array(regexp_replace(coalesce(detalle, ''), '^.*?enviad[ao] a ', '', 'i'), ', '), ''), '{}')
$$;
create or replace function pg_temp.copias_de(despues jsonb) returns text[] language sql immutable as $$
  select coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(despues -> 'copias') = 'array' then despues -> 'copias' else '[]'::jsonb end)), '{}')
$$;
create or replace function pg_temp.nombre_dte(t int) returns text language sql immutable as $$
  select case t when 33 then 'Factura' when 34 then 'Factura exenta' when 52 then 'Guía de despacho' when 61 then 'Nota de crédito' when 56 then 'Nota de débito' else 'Documento' end
$$;

-- DTE emitidos por el Core
insert into public.correos_enviados (empresa_id, contacto_id, tipo, registro_id, referencia, para, copias, asunto, enviado_por, enviado_en)
select a.empresa_id, e.contraparte_id, 'factura', a.registro_id, pg_temp.nombre_dte(e.tipo_dte) || ' N° ' || coalesce(e.folio, '?'),
       pg_temp.correos_de(a.detalle), pg_temp.copias_de(a.despues), a.despues ->> 'asunto', a.usuario, a.creado_en
from public.fin_auditoria a
join public.fin_dte_emisiones e on e.id = a.registro_id
where a.tabla = 'fin_dte_emisiones' and a.accion = 'enviado_correo'
  and not exists (select 1 from public.correos_enviados x where x.registro_id = a.registro_id and x.enviado_en = a.creado_en);

-- DTE de la lista de Emitidos (archivo): el contacto sale del RUT
insert into public.correos_enviados (empresa_id, contacto_id, tipo, registro_id, referencia, para, copias, asunto, enviado_por, enviado_en)
select a.empresa_id,
       (select c.id from public.finanzas_contactos c
         where upper(regexp_replace(coalesce(c.rut, ''), '[^0-9kK]', '', 'g')) = upper(regexp_replace(coalesce(ar.rut_contraparte, ''), '[^0-9kK]', '', 'g'))
           and coalesce(ar.rut_contraparte, '') <> ''
         limit 1),
       'factura', a.registro_id, pg_temp.nombre_dte(ar.tipo_dte) || ' N° ' || coalesce(ar.folio, '?'),
       pg_temp.correos_de(a.detalle), pg_temp.copias_de(a.despues), a.despues ->> 'asunto', a.usuario, a.creado_en
from public.fin_auditoria a
join public.fin_dte_archivo ar on ar.id = a.registro_id
where a.tabla = 'fin_dte_archivo' and a.accion = 'enviado_correo'
  and not exists (select 1 from public.correos_enviados x where x.registro_id = a.registro_id and x.enviado_en = a.creado_en);

-- Cotizaciones
insert into public.correos_enviados (empresa_id, contacto_id, tipo, registro_id, referencia, para, copias, asunto, enviado_por, enviado_en)
select a.empresa_id, c.cliente_id, 'cotizacion', a.registro_id, 'Cotización ' || coalesce(c.numero, '?'),
       pg_temp.correos_de(a.detalle), pg_temp.copias_de(a.despues), a.despues ->> 'asunto', a.usuario, a.creado_en
from public.fin_auditoria a
join public.fin_cotizaciones c on c.id = a.registro_id
where a.tabla = 'fin_cotizaciones' and a.accion = 'enviar'
  and not exists (select 1 from public.correos_enviados x where x.registro_id = a.registro_id and x.enviado_en = a.creado_en);

-- Órdenes de compra
insert into public.correos_enviados (empresa_id, contacto_id, tipo, registro_id, referencia, para, copias, asunto, enviado_por, enviado_en)
select a.empresa_id, k.proveedor_id, 'oc', a.registro_id, 'OC ' || coalesce(k.oc_numero::text, '?'),
       pg_temp.correos_de(a.detalle), pg_temp.copias_de(a.despues), a.despues ->> 'asunto', a.usuario, a.creado_en
from public.fin_auditoria a
join public.fin_compras k on k.id = a.registro_id
where a.tabla = 'fin_compras' and a.accion = 'oc_enviada'
  and not exists (select 1 from public.correos_enviados x where x.registro_id = a.registro_id and x.enviado_en = a.creado_en);

notify pgrst, 'reload schema';
