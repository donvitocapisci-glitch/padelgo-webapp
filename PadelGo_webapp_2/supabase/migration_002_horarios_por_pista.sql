-- =========================================================
-- Migración: añade horarios propios por pista.
-- Pégalo entero en Supabase → SQL Editor → New query → Run.
-- Seguro de ejecutar aunque ya lo hayas corrido antes.
-- =========================================================

alter table courts
  add column if not exists slots text[]
  not null default array['09:00','10:30','12:00','13:30','17:00','18:30','20:00','21:30'];
