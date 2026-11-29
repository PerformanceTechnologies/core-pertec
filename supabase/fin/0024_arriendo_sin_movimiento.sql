-- Arriendos antiguos: una entrega puede registrarse como «ya salió antes», sin mover inventario (el stock del Core
-- puede no reflejar esa salida, y lo decide quien la registra). Esta columna recuerda esa decisión hasta que el
-- registro se valida.
--
-- Solo agrega una columna: no toca datos existentes. Se puede correr más de una vez.
--
-- Para deshacer:
--   alter table public.fin_arriendo_registros drop column if exists sin_movimiento;

alter table public.fin_arriendo_registros add column if not exists sin_movimiento boolean not null default false;

notify pgrst, 'reload schema';
