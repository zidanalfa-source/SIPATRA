-- SIPATRA schema (Supabase/Postgres)
-- Jalankan file ini di Supabase SQL Editor (sekali saja).

create extension if not exists pgcrypto;

-- ========== TABLES ==========
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nama_pelatih text,
  created_at timestamptz not null default now()
);

create table if not exists public.athletes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nama text not null,
  tgl_lahir date,
  jenis_kelamin text check (jenis_kelamin in ('L','P')),
  cabang_olahraga text not null default 'Pencak Silat',
  tinggi_cm numeric(6,2) check (tinggi_cm is null or tinggi_cm > 0),
  berat_kg numeric(6,2) check (berat_kg is null or berat_kg > 0),
  rentang_lengan_cm numeric(6,2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.test_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  tanggal_tes date not null default current_date,
  tinggi_cm numeric(6,2),
  berat_kg numeric(6,2),
  rentang_lengan_cm numeric(6,2),
  imt numeric(6,2),
  catatan text,
  created_at timestamptz not null default now()
);

create table if not exists public.test_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  session_id uuid not null references public.test_sessions(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  kategori text not null,
  test_key text not null,          -- contoh: kecepatan_sprint_20m (unik per varian tes)
  nama_tes text not null,
  input_json jsonb not null default '{}'::jsonb, -- nilai mentah (level/balikan, menit/detik, dll)
  nilai numeric(10,4),             -- nilai utama untuk grafik/perbandingan (hasil/konversi)
  satuan text not null,
  arah text not null check (arah in ('lower_better','higher_better')),
  created_at timestamptz not null default now()
);

-- ========== INDEXES ==========
create index if not exists idx_athletes_user on public.athletes(user_id);
create index if not exists idx_sessions_user_athlete_date on public.test_sessions(user_id, athlete_id, tanggal_tes desc);
create index if not exists idx_items_user_athlete_test_date on public.test_items(user_id, athlete_id, test_key, created_at desc);
create index if not exists idx_items_session on public.test_items(session_id);

-- ========== updated_at trigger ==========
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end; $$;

drop trigger if exists trg_athletes_updated_at on public.athletes;
create trigger trg_athletes_updated_at
before update on public.athletes
for each row execute function public.set_updated_at();

-- ========== auto profile on signup ==========
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nama_pelatih)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nama_pelatih', ''))
  on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ========== RLS (Row Level Security) ==========
alter table public.profiles enable row level security;
alter table public.athletes enable row level security;
alter table public.test_sessions enable row level security;
alter table public.test_items enable row level security;

-- profiles: owner only
drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_insert_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_select_own" on public.profiles for select using (auth.uid() = id);
create policy "profiles_insert_own" on public.profiles for insert with check (auth.uid() = id);
create policy "profiles_update_own" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- athletes: owner only
drop policy if exists "athletes_select_own" on public.athletes;
drop policy if exists "athletes_insert_own" on public.athletes;
drop policy if exists "athletes_update_own" on public.athletes;
drop policy if exists "athletes_delete_own" on public.athletes;
create policy "athletes_select_own" on public.athletes for select using (auth.uid() = user_id);
create policy "athletes_insert_own" on public.athletes for insert with check (auth.uid() = user_id);
create policy "athletes_update_own" on public.athletes for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "athletes_delete_own" on public.athletes for delete using (auth.uid() = user_id);

-- test_sessions: owner only
drop policy if exists "sessions_select_own" on public.test_sessions;
drop policy if exists "sessions_insert_own" on public.test_sessions;
drop policy if exists "sessions_update_own" on public.test_sessions;
drop policy if exists "sessions_delete_own" on public.test_sessions;
create policy "sessions_select_own" on public.test_sessions for select using (auth.uid() = user_id);
create policy "sessions_insert_own" on public.test_sessions for insert with check (auth.uid() = user_id);
create policy "sessions_update_own" on public.test_sessions for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "sessions_delete_own" on public.test_sessions for delete using (auth.uid() = user_id);

-- test_items: owner only
drop policy if exists "items_select_own" on public.test_items;
drop policy if exists "items_insert_own" on public.test_items;
drop policy if exists "items_update_own" on public.test_items;
drop policy if exists "items_delete_own" on public.test_items;
create policy "items_select_own" on public.test_items for select using (auth.uid() = user_id);
create policy "items_insert_own" on public.test_items for insert with check (auth.uid() = user_id);
create policy "items_update_own" on public.test_items for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "items_delete_own" on public.test_items for delete using (auth.uid() = user_id);

-- ========== GRANTS (penting agar tidak permission denied) ==========
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.athletes to authenticated;
grant select, insert, update, delete on public.test_sessions to authenticated;
grant select, insert, update, delete on public.test_items to authenticated;

-- ==========================================================
-- MVP 1: PERENCANAAN MUSIM (BOMPA) + TARGET KPI vs AKTUAL
-- Blok ini aman dijalankan ulang (idempotent) di SQL Editor.
-- Versi standalone: supabase/planning_mvp1.sql (jaga agar tetap sinkron).
-- ==========================================================

create table if not exists public.sport_seasons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  cabang_olahraga text not null,
  nama_musim text not null,
  start_date date not null,
  end_date date not null,
  competition_name text,
  competition_date date,
  model_periodisasi text not null default 'bompa_monocycle',
  notes text,
  biomotor_blocks jsonb,
  season_events jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sport_seasons_date_check check (end_date >= start_date)
);

-- Annual Plan: biomotor sub-phase blocks (JSONB array, no extra table).
alter table public.sport_seasons add column if not exists biomotor_blocks jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'sport_seasons_biomotor_blocks_array'
  ) then
    alter table public.sport_seasons
      add constraint sport_seasons_biomotor_blocks_array
      check (biomotor_blocks is null or jsonb_typeof(biomotor_blocks) = 'array');
  end if;
end $$;

-- Annual Plan: planned test / try-out / try-in events (JSONB array).
alter table public.sport_seasons add column if not exists season_events jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'sport_seasons_season_events_array'
  ) then
    alter table public.sport_seasons
      add constraint sport_seasons_season_events_array
      check (season_events is null or jsonb_typeof(season_events) = 'array');
  end if;
end $$;

create table if not exists public.season_phases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  season_id uuid not null references public.sport_seasons(id) on delete cascade,
  phase_type text not null check (phase_type in ('general_prep','specific_prep','pre_competition','taper_peaking','competition_main','transition')),
  name text not null,
  order_index integer not null default 1,
  start_date date,
  end_date date,
  focus_text text,
  volume_level text,
  intensity_level text,
  mesocycle_label text,
  notes text,
  created_at timestamptz not null default now()
);

alter table public.season_phases add column if not exists mesocycle_label text;

create table if not exists public.season_athletes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  season_id uuid not null references public.sport_seasons(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (season_id, athlete_id)
);

create table if not exists public.season_target_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  season_id uuid not null references public.sport_seasons(id) on delete cascade,
  test_key text not null,
  nama_tes text not null,
  satuan text,
  arah text not null check (arah in ('lower_better','higher_better')),
  target_value numeric(10,4) not null,
  target_phase_id uuid references public.season_phases(id) on delete set null,
  target_date date,
  priority text,
  notes text,
  created_at timestamptz not null default now(),
  unique (season_id, test_key)
);

create table if not exists public.season_athlete_targets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  season_id uuid not null references public.sport_seasons(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  template_id uuid references public.season_target_templates(id) on delete set null,
  test_key text not null,
  nama_tes text not null,
  satuan text,
  arah text not null check (arah in ('lower_better','higher_better')),
  baseline_value numeric(10,4),
  baseline_source text,
  baseline_date date,
  target_value numeric(10,4) not null,
  target_phase_id uuid references public.season_phases(id) on delete set null,
  target_date date,
  actual_mode text default 'latest',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (season_id, athlete_id, test_key)
);

-- ANNUAL PLAN: minggu musim (Senin-Minggu) + kurva volume/intensitas.
create table if not exists public.season_weeks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  season_id uuid not null references public.sport_seasons(id) on delete cascade,
  week_index integer not null check (week_index >= 1),
  start_date date not null,
  end_date date not null,
  phase_id uuid references public.season_phases(id) on delete set null,
  mesocycle_label text,
  focus_text text,
  volume_pct integer not null default 60 check (volume_pct between 0 and 100),
  intensity_pct integer not null default 60 check (intensity_pct between 0 and 100),
  notes text,
  is_customized boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint season_weeks_date_check check (end_date >= start_date),
  unique (season_id, week_index)
);

-- FASE 2: profil individu atlet per musim (fokus/catatan + override beban mingguan).
create table if not exists public.season_athlete_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  season_id uuid not null references public.sport_seasons(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  focus_text text,
  notes text,
  weekly_overrides jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (season_id, athlete_id)
);

-- FASE 2: sesi latihan harian (athlete_id NULL = sesi tim).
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
do 
begin
  if not exists (select 1 from pg_constraint where conname = 'training_sessions_rpe_check') then
    alter table public.training_sessions add constraint training_sessions_rpe_check check (rpe is null or rpe between 1 and 10);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'training_sessions_training_load_check') then
    alter table public.training_sessions add constraint training_sessions_training_load_check check (training_load is null or training_load >= 0);
  end if;
end ;
create index if not exists idx_sport_seasons_user_sport on public.sport_seasons(user_id, cabang_olahraga, start_date desc);
create index if not exists idx_season_weeks_season on public.season_weeks(season_id, week_index);
create index if not exists idx_season_weeks_phase on public.season_weeks(phase_id);
create index if not exists idx_season_phases_season_order on public.season_phases(season_id, order_index);
create index if not exists idx_season_athletes_season on public.season_athletes(season_id);
create index if not exists idx_season_athletes_athlete on public.season_athletes(athlete_id);
create index if not exists idx_season_tpl_season on public.season_target_templates(season_id);
create index if not exists idx_season_targets_season_athlete on public.season_athlete_targets(season_id, athlete_id);
create index if not exists idx_season_athlete_profiles_season on public.season_athlete_profiles(season_id, athlete_id);
create index if not exists idx_training_sessions_season_date on public.training_sessions(season_id, session_date);
create index if not exists idx_training_sessions_athlete_date on public.training_sessions(athlete_id, session_date);
create index if not exists idx_training_sessions_week on public.training_sessions(season_id, week_index);

drop trigger if exists trg_sport_seasons_updated_at on public.sport_seasons;
create trigger trg_sport_seasons_updated_at
before update on public.sport_seasons
for each row execute function public.set_updated_at();

drop trigger if exists trg_season_athlete_targets_updated_at on public.season_athlete_targets;
create trigger trg_season_athlete_targets_updated_at
before update on public.season_athlete_targets
for each row execute function public.set_updated_at();

drop trigger if exists trg_season_weeks_updated_at on public.season_weeks;
create trigger trg_season_weeks_updated_at
before update on public.season_weeks
for each row execute function public.set_updated_at();

drop trigger if exists trg_season_athlete_profiles_updated_at on public.season_athlete_profiles;
create trigger trg_season_athlete_profiles_updated_at
before update on public.season_athlete_profiles
for each row execute function public.set_updated_at();

drop trigger if exists trg_training_sessions_updated_at on public.training_sessions;
create trigger trg_training_sessions_updated_at
before update on public.training_sessions
for each row execute function public.set_updated_at();

alter table public.sport_seasons enable row level security;
alter table public.season_phases enable row level security;
alter table public.season_athletes enable row level security;
alter table public.season_target_templates enable row level security;
alter table public.season_athlete_targets enable row level security;
alter table public.season_weeks enable row level security;
alter table public.season_athlete_profiles enable row level security;
alter table public.training_sessions enable row level security;

drop policy if exists "sport_seasons_select_own" on public.sport_seasons;
drop policy if exists "sport_seasons_insert_own" on public.sport_seasons;
drop policy if exists "sport_seasons_update_own" on public.sport_seasons;
drop policy if exists "sport_seasons_delete_own" on public.sport_seasons;
create policy "sport_seasons_select_own" on public.sport_seasons for select using (auth.uid() = user_id);
create policy "sport_seasons_insert_own" on public.sport_seasons for insert with check (auth.uid() = user_id);
create policy "sport_seasons_update_own" on public.sport_seasons for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "sport_seasons_delete_own" on public.sport_seasons for delete using (auth.uid() = user_id);

drop policy if exists "season_phases_select_own" on public.season_phases;
drop policy if exists "season_phases_insert_own" on public.season_phases;
drop policy if exists "season_phases_update_own" on public.season_phases;
drop policy if exists "season_phases_delete_own" on public.season_phases;
create policy "season_phases_select_own" on public.season_phases for select using (auth.uid() = user_id);
create policy "season_phases_insert_own" on public.season_phases for insert with check (auth.uid() = user_id);
create policy "season_phases_update_own" on public.season_phases for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "season_phases_delete_own" on public.season_phases for delete using (auth.uid() = user_id);

drop policy if exists "season_athletes_select_own" on public.season_athletes;
drop policy if exists "season_athletes_insert_own" on public.season_athletes;
drop policy if exists "season_athletes_update_own" on public.season_athletes;
drop policy if exists "season_athletes_delete_own" on public.season_athletes;
create policy "season_athletes_select_own" on public.season_athletes for select using (auth.uid() = user_id);
create policy "season_athletes_insert_own" on public.season_athletes for insert with check (auth.uid() = user_id);
create policy "season_athletes_update_own" on public.season_athletes for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "season_athletes_delete_own" on public.season_athletes for delete using (auth.uid() = user_id);

drop policy if exists "season_target_templates_select_own" on public.season_target_templates;
drop policy if exists "season_target_templates_insert_own" on public.season_target_templates;
drop policy if exists "season_target_templates_update_own" on public.season_target_templates;
drop policy if exists "season_target_templates_delete_own" on public.season_target_templates;
create policy "season_target_templates_select_own" on public.season_target_templates for select using (auth.uid() = user_id);
create policy "season_target_templates_insert_own" on public.season_target_templates for insert with check (auth.uid() = user_id);
create policy "season_target_templates_update_own" on public.season_target_templates for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "season_target_templates_delete_own" on public.season_target_templates for delete using (auth.uid() = user_id);

drop policy if exists "season_athlete_targets_select_own" on public.season_athlete_targets;
drop policy if exists "season_athlete_targets_insert_own" on public.season_athlete_targets;
drop policy if exists "season_athlete_targets_update_own" on public.season_athlete_targets;
drop policy if exists "season_athlete_targets_delete_own" on public.season_athlete_targets;
create policy "season_athlete_targets_select_own" on public.season_athlete_targets for select using (auth.uid() = user_id);
create policy "season_athlete_targets_insert_own" on public.season_athlete_targets for insert with check (auth.uid() = user_id);
create policy "season_athlete_targets_update_own" on public.season_athlete_targets for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "season_athlete_targets_delete_own" on public.season_athlete_targets for delete using (auth.uid() = user_id);

drop policy if exists "season_weeks_select_own" on public.season_weeks;
drop policy if exists "season_weeks_insert_own" on public.season_weeks;
drop policy if exists "season_weeks_update_own" on public.season_weeks;
drop policy if exists "season_weeks_delete_own" on public.season_weeks;
create policy "season_weeks_select_own" on public.season_weeks for select using (auth.uid() = user_id);
create policy "season_weeks_insert_own" on public.season_weeks for insert with check (auth.uid() = user_id);
create policy "season_weeks_update_own" on public.season_weeks for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "season_weeks_delete_own" on public.season_weeks for delete using (auth.uid() = user_id);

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

grant select, insert, update, delete on public.sport_seasons to authenticated;
grant select, insert, update, delete on public.season_phases to authenticated;
grant select, insert, update, delete on public.season_athletes to authenticated;
grant select, insert, update, delete on public.season_target_templates to authenticated;
grant select, insert, update, delete on public.season_athlete_targets to authenticated;
grant select, insert, update, delete on public.season_weeks to authenticated;
grant select, insert, update, delete on public.season_athlete_profiles to authenticated;
grant select, insert, update, delete on public.training_sessions to authenticated;

