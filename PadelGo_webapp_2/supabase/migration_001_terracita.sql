-- =========================================================
-- Migración: aplica los cambios de "La Terracita Pádel" a una
-- base de datos que YA existe (la que tienes en producción).
-- Pégalo entero en Supabase → SQL Editor → New query → Run.
-- Es seguro ejecutarlo aunque ya lo hayas corrido antes.
-- =========================================================

-- 1) Nueva columna: precio "con luz" (si no existía todavía)
alter table courts add column if not exists price_cents_light integer;

-- 2) Renombra el club de ejemplo
update clubs
set name = 'La Terracita Pádel'
where id = '00000000-0000-0000-0000-000000000001';

-- 3) Actualiza Pista 1 y Pista 2 con el nombre, tipo y precios reales
update courts
set name = 'Pista 1 (azul)', court_type = 'Cristal · Exterior', price_cents = 500, price_cents_light = 600
where club_id = '00000000-0000-0000-0000-000000000001' and name = 'Pista 1';

update courts
set name = 'Pista 2 (tierra)', court_type = 'Cristal · Exterior', price_cents = 500, price_cents_light = 600
where club_id = '00000000-0000-0000-0000-000000000001' and name = 'Pista 2';

-- 4) Elimina la Pista 3 (ya no existe en este club)
--    Ojo: si ya habías hecho alguna reserva de prueba en la Pista 3,
--    se borrará también esa reserva (es solo dato de prueba).
delete from courts
where club_id = '00000000-0000-0000-0000-000000000001' and name = 'Pista 3';
