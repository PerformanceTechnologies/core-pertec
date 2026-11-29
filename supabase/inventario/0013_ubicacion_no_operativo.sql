-- Inventario: ubicación «No operativo» en cada bodega.
--
-- Cuando un equipo de arriendo vuelve dañado, esa unidad entra a la ubicación «No operativo» de la bodega y
-- no a su stock: así las unidades buenas del mismo producto siguen disponibles. El tipo es nuevo («no_operativo»,
-- no «interna»), igual que la merma: lo que está ahí queda fuera de todas las métricas de stock y disponibilidad,
-- pero sigue registrado en los movimientos, y se ve en la ficha del producto con su botón «Reparado».
--
-- Solo agrega un tipo de ubicación y una ubicación por bodega: no toca datos existentes. Se puede correr más de una vez.
-- Sin bloques «do $$» (el editor SQL de Supabase los cortaba).
--
-- Para deshacer (solo si todavía no se movió nada a esas ubicaciones):
--   delete from public.inv_ubicaciones where tipo = 'no_operativo';

alter table public.inv_ubicaciones drop constraint if exists inv_ubicaciones_tipo_check;
alter table public.inv_ubicaciones add constraint inv_ubicaciones_tipo_check
  check (tipo in ('interna', 'proveedor', 'cliente', 'ajuste', 'transito', 'vista', 'merma', 'no_operativo'));

-- Una por bodega (menos la de merma), de la misma empresa que la bodega.
insert into public.inv_ubicaciones (nombre, codigo, tipo, almacen_id, es_stock_principal, empresa_id)
select a.nombre || ' / No operativo', a.codigo || '-NOOP', 'no_operativo', a.id, false, a.empresa_id
from public.inv_almacenes a
where a.codigo <> 'MER'
  and not exists (select 1 from public.inv_ubicaciones u where u.codigo = a.codigo || '-NOOP');

notify pgrst, 'reload schema';
