-- ==========================================================
-- SIPATRA - FASE 2/3: Program Latihan & Individualisasi Atlet
-- Cara pakai: Supabase Dashboard -> SQL Editor -> New query ->
-- tempel seluruh isi file ini -> Run.
--
-- Blok ini idempotent (aman dijalankan ulang).
-- - DB baru: jalankan setelah supabase/planning_mvp1.sql + annual_plan.sql.
-- - DB yang SUDAH menjalankan Fase 2: jalankan file ini lagi (aman)
--   untuk menambah kolom rpe & training_load (beban otomatis durasi x RPE).
--
-- Yang dibuat/diperbarui:
--   1. season_athlete_profiles  -> fokus/catatan individu + override beban mingguan
--   2. training_sessions        -> sesi latihan harian (tim/per atlet) + RPE/beban
-- ==========================================================

-- Fungsi trigger updated_at (disalin dari schema.sql agar file ini bisa
-- dijalankan mandiri pada database yang sudah punya modul planning).
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end; $$;

-- ==========================================================
-- 1. PROFIL INDIVIDU ATLET PER MUSIM
-- Kalender tetap master bersama; tabel ini hanya menyimpan
-- pengecualian/fokus per atlet. Tidak menduplikasi kalender.
-- ==========================================================
create table if not exists public.season_athlete_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  season_id uuid not null references public.sport_seasons(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  focus_text text,
  notes text,
  -- Contoh: { "3": { "volume_pct": 40, "intensity_pct": 90 } }
  weekly_overrides jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (season_id, athlete_id)
);

create index if not exists idx_season_athlete_profiles_season
  on public.season_athlete_profiles(season_id, athlete_id);

-- ==========================================================
-- 2. SESI LATIHAN HARIAN
-- athlete_id NULL = sesi tim / semua atlet musim.
-- week_index & phase_id diisi otomatis dari tanggal oleh aplikasi,
-- tetapi tetap nullable agar data lama/import tidak gagal.
-- ==========================================================
create table if not exists public.training_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  season_id uuid not null references public.sport_seasons(id) on delete cascade,
  athlete_id uuid references public.athletes(id) on delete cascade,
  phase_id uuid references public.season_phases(id) on delete set null,
  week_index integer check (week_index is null or week_index >= 1),
  session_date date not null,
  start_time time,
  duration_min integer check (duration_min is null or duration_min > 0),
  rpe integer check (rpe is null or rpe between 1 and 10),
  training_load integer check (training_load is null or training_load >= 0),
  session_type text not null default 'latihan',
  title text not null,
  focus text,
  volume_pct integer check (volume_pct is null or volume_pct between 0 and 100),
  intensity_pct integer check (intensity_pct is null or intensity_pct between 0 and 100),
  location text,
  notes text,
  status text not null default 'planned' check (status in ('planned', 'done', 'skipped')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Fase 3 additive (aman untuk DB yang sudah menjalankan Fase 2 lama):
alter table public.training_sessions add column if not exists rpe integer;
alter table public.training_sessions add column if not exists training_load integer;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'training_sessions_rpe_check') then
    alter table public.training_sessions add constraint training_sessions_rpe_check check (rpe is null or rpe between 1 and 10);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'training_sessions_training_load_check') then
    alter table public.training_sessions add constraint training_sessions_training_load_check check (training_load is null or training_load >= 0);
  end if;
end $$;

create index if not exists idx_training_sessions_season_date
  on public.training_sessions(season_id, session_date);
create index if not exists idx_training_sessions_athlete_date
  on public.training_sessions(athlete_id, session_date);
create index if not exists idx_training_sessions_week
  on public.training_sessions(season_id, week_index);

-- Trigger updated_at (aman dijalankan ulang).
drop trigger if exists trg_season_athlete_profiles_updated_at on public.season_athlete_profiles;
create trigger trg_season_athlete_profiles_updated_at
before update on public.season_athlete_profiles
for each row execute function public.set_updated_at();

drop trigger if exists trg_training_sessions_updated_at on public.training_sessions;
create trigger trg_training_sessions_updated_at
before update on public.training_sessions
for each row execute function public.set_updated_at();

-- ==========================================================
-- ROW LEVEL SECURITY
-- ==========================================================
alter table public.season_athlete_profiles enable row level security;
alter table public.training_sessions enable row level security;

drop policy if exists "season_athlete_profiles_select_own" on public.season_athlete_profiles;
drop policy if exists "season_athlete_profiles_insert_own" on public.season_athlete_profiles;
drop policy if exists "season_athlete_profiles_update_own" on public.season_athlete_profiles;
drop policy if exists "season_athlete_profiles_delete_own" on public.season_athlete_profiles;
create policy "season_athlete_profiles_select_own" on public.season_athlete_profiles for select using (auth.uid() = user_id);
create policy "season_athlete_profiles_insert_own" on public.season_athlete_profiles for insert with check (auth.uid() = user_id);
create policy "season_athlete_profiles_update_own" on public.season_athlete_profiles for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "season_athlete_profiles_delete_own" on public.season_athlete_profiles for delete using (auth.uid() = user_id);

drop policy if exists "training_sessions_select_own" on public.training_sessions;
drop policy if exists "training_sessions_insert_own" on public.training_sessions;
drop policy if exists "training_sessions_update_own" on public.training_sessions;
drop policy if exists "training_sessions_delete_own" on public.training_sessions;
create policy "training_sessions_select_own" on public.training_sessions for select using (auth.uid() = user_id);
create policy "training_sessions_insert_own" on public.training_sessions for insert with check (auth.uid() = user_id);
create policy "training_sessions_update_own" on public.training_sessions for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "training_sessions_delete_own" on public.training_sessions for delete using (auth.uid() = user_id);

-- ==========================================================
-- GRANT (Supabase API role)
-- ==========================================================
grant select, insert, update, delete on public.season_athlete_profiles to authenticated;
grant select, insert, update, delete on public.training_sessions to authenticated;
