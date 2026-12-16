-- ==========================================================
-- SIPATRA - MVP 1: Perencanaan Musim (Bompa) + Target KPI vs Aktual
-- Cara pakai: Supabase Dashboard -> SQL Editor -> New query ->
-- tempel seluruh isi file ini -> Run.
-- Blok ini idempotent (aman dijalankan ulang).
-- Sumber utama: supabase/schema.sql (blok MVP 1 + fungsi set_updated_at).
-- ==========================================================

-- Fungsi trigger updated_at (disalin dari schema.sql agar file ini bisa
-- dijalankan mandiri pada database yang sudah punya tabel 5 menu lama).
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end; $$;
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
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sport_seasons_date_check check (end_date >= start_date)
);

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
  notes text,
  created_at timestamptz not null default now()
);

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

create index if not exists idx_sport_seasons_user_sport on public.sport_seasons(user_id, cabang_olahraga, start_date desc);
create index if not exists idx_season_phases_season_order on public.season_phases(season_id, order_index);
create index if not exists idx_season_athletes_season on public.season_athletes(season_id);
create index if not exists idx_season_athletes_athlete on public.season_athletes(athlete_id);
create index if not exists idx_season_tpl_season on public.season_target_templates(season_id);
create index if not exists idx_season_targets_season_athlete on public.season_athlete_targets(season_id, athlete_id);

drop trigger if exists trg_sport_seasons_updated_at on public.sport_seasons;
create trigger trg_sport_seasons_updated_at
before update on public.sport_seasons
for each row execute function public.set_updated_at();

drop trigger if exists trg_season_athlete_targets_updated_at on public.season_athlete_targets;
create trigger trg_season_athlete_targets_updated_at
before update on public.season_athlete_targets
for each row execute function public.set_updated_at();

alter table public.sport_seasons enable row level security;
alter table public.season_phases enable row level security;
alter table public.season_athletes enable row level security;
alter table public.season_target_templates enable row level security;
alter table public.season_athlete_targets enable row level security;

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

grant select, insert, update, delete on public.sport_seasons to authenticated;
grant select, insert, update, delete on public.season_phases to authenticated;
grant select, insert, update, delete on public.season_athletes to authenticated;
grant select, insert, update, delete on public.season_target_templates to authenticated;
grant select, insert, update, delete on public.season_athlete_targets to authenticated;
