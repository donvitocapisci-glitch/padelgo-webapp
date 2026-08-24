-- =========================================================
-- PadelGo — esquema de base de datos (Supabase / PostgreSQL)
-- =========================================================
-- Cómo usar este archivo:
-- 1. Entra en tu proyecto de Supabase → "SQL Editor" → "New query".
-- 2. Pega TODO este archivo y pulsa "Run".
-- 3. Ya tienes las tablas, la seguridad (RLS) y unos datos de ejemplo listos.
-- =========================================================

-- Extensión necesaria para generar IDs únicos
create extension if not exists "pgcrypto";

-- ---------------------------------------------------------
-- Tabla: profiles
-- Extiende la tabla de usuarios de Supabase (auth.users) con
-- el rol de cada persona: jugador o administrador de club.
-- ---------------------------------------------------------
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  role text not null default 'player' check (role in ('player', 'club_admin')),
  created_at timestamptz not null default now()
);

-- Crea automáticamente una fila en "profiles" cada vez que alguien se registra
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), 'player');
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ---------------------------------------------------------
-- Tabla: clubs
-- ---------------------------------------------------------
create table if not exists clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text,
  owner_id uuid references auth.users(id) on delete set null,
  plan text not null default 'starter' check (plan in ('starter','club','club_plus','a_medida')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------
-- Tabla: courts (pistas)
-- ---------------------------------------------------------
create table if not exists courts (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references clubs(id) on delete cascade,
  name text not null,
  court_type text not null default 'Cristal · Exterior',
  price_cents integer not null,        -- precio SIN luz, en céntimos (ej. 500 = 5,00 €)
  price_cents_light integer,           -- precio CON luz, en céntimos (opcional; null = precio único, sin variación por luz)
  slot_minutes integer not null default 90,
  slots text[] not null default array['09:00','10:30','12:00','13:30','17:00','18:30','20:00','21:30'],  -- horas de inicio disponibles para reservar, propias de cada pista
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------
-- Tabla: bookings (reservas)
-- ---------------------------------------------------------
create table if not exists bookings (
  id uuid primary key default gen_random_uuid(),
  court_id uuid not null references courts(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  player_name text not null,
  player_email text,
  booking_date date not null,
  start_time time not null,
  price_cents integer not null,
  status text not null default 'pending' check (status in ('pending','confirmed','cancelled')),
  payment_method text not null default 'unpaid' check (payment_method in ('unpaid','card','pay_at_club')),
  stripe_session_id text,
  created_at timestamptz not null default now(),
  -- no se puede reservar dos veces la misma pista, mismo día y misma hora
  unique (court_id, booking_date, start_time)
);

create index if not exists idx_bookings_court_date on bookings (court_id, booking_date);

-- =========================================================
-- Seguridad: Row Level Security (RLS)
-- Cada tabla solo permite ver/editar lo que corresponde a
-- cada persona: un jugador ve sus reservas y la disponibilidad
-- general; un admin de club solo gestiona su propio club.
-- =========================================================

alter table profiles enable row level security;
alter table clubs enable row level security;
alter table courts enable row level security;
alter table bookings enable row level security;

-- profiles: cada usuario ve y edita solo su propio perfil
create policy "profiles_select_own" on profiles for select using (auth.uid() = id);
create policy "profiles_update_own" on profiles for update using (auth.uid() = id);

-- clubs: cualquiera puede ver la lista de clubs (para elegir dónde reservar);
-- solo el dueño del club puede modificarlo
create policy "clubs_select_public" on clubs for select using (true);
create policy "clubs_insert_owner" on clubs for insert with check (auth.uid() = owner_id);
create policy "clubs_update_owner" on clubs for update using (auth.uid() = owner_id);
create policy "clubs_delete_owner" on clubs for delete using (auth.uid() = owner_id);

-- courts: cualquiera puede ver las pistas (para reservar);
-- solo el dueño del club puede crear/editar/borrar sus pistas
create policy "courts_select_public" on courts for select using (true);
create policy "courts_insert_owner" on courts for insert with check (
  exists (select 1 from clubs where clubs.id = club_id and clubs.owner_id = auth.uid())
);
create policy "courts_update_owner" on courts for update using (
  exists (select 1 from clubs where clubs.id = club_id and clubs.owner_id = auth.uid())
);
create policy "courts_delete_owner" on courts for delete using (
  exists (select 1 from clubs where clubs.id = club_id and clubs.owner_id = auth.uid())
);

-- bookings: cualquiera puede ver qué horas están ocupadas (para calcular disponibilidad);
-- un jugador solo puede crear/cancelar SUS PROPIAS reservas;
-- el admin del club puede gestionar todas las reservas de SU club (recepción, etc.)
create policy "bookings_select_public" on bookings for select using (true);

create policy "bookings_insert_own" on bookings for insert with check (
  auth.uid() = user_id
  or exists (
    select 1 from courts join clubs on clubs.id = courts.club_id
    where courts.id = court_id and clubs.owner_id = auth.uid()
  )
);

create policy "bookings_update_own_or_admin" on bookings for update using (
  auth.uid() = user_id
  or exists (
    select 1 from courts join clubs on clubs.id = courts.club_id
    where courts.id = court_id and clubs.owner_id = auth.uid()
  )
);

-- =========================================================
-- Datos de ejemplo, para que la app no arranque vacía.
-- IMPORTANTE: cambia el club de ejemplo por el tuyo cuando
-- tengas tu primer club piloto real (o bórralo desde el panel).
-- =========================================================
insert into clubs (id, name, address, plan)
values ('00000000-0000-0000-0000-000000000001', 'La Terracita Pádel', 'C/ Ejemplo 1, Madrid', 'club')
on conflict (id) do nothing;

insert into courts (club_id, name, court_type, price_cents, price_cents_light, slot_minutes)
values
  ('00000000-0000-0000-0000-000000000001', 'Pista 1 (azul)', 'Cristal · Exterior', 500, 600, 90),
  ('00000000-0000-0000-0000-000000000001', 'Pista 2 (tierra)', 'Cristal · Exterior', 500, 600, 90)
on conflict do nothing;
