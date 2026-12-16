-- ==========================================================
-- SIPATRA - FASE 1: Annual Plan & Kalender Periodisasi
-- Cara pakai: Supabase Dashboard -> SQL Editor -> New query ->
-- tempel seluruh isi file ini -> Run.
-- Blok ini idempotent (aman dijalankan ulang) dan boleh dijalankan
-- setelah supabase/planning_mvp1.sql.
-- Sumber utama: supabase/schema.sql (blok Annual Plan).
-- ==========================================================

-- Fungsi trigger updated_at (disalin dari schema.sql agar file ini bisa
-- dijalankan mandiri pada database yang sudah punya modul planning MVP 1).
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end; $$;

-- ==========================================================
-- ANNUAL PLAN: label mesocycle manual per fase + minggu musim
-- ==========================================================

-- Mesocycle manual per fase (diwarisi oleh minggu di bawahnya).
alter table public.season_phases add column if not exists mesocycle_label text;

-- Isi label default untuk fase lama yang belum punya mesocycle.
update public.season_phases
set mesocycle_label = case phase_type
  when 'general_prep' then 'Mesocycle Persiapan Umum'
  when 'specific_prep' then 'Mesocycle Persiapan Khusus'
  when 'pre_competition' then 'Mesocycle Pra-Kompetisi'
  when 'taper_peaking' then 'Mesocycle Tapering & Peaking'
  when 'competition_main' then 'Mesocycle Kompetisi Utama'
  when 'transition' then 'Mesocycle Transisi'
  else 'Mesocycle'
end
where mesocycle_label is null or btrim(mesocycle_label) = '';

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

create index if not exists idx_season_weeks_season on public.season_weeks(season_id, week_index);
create index if not exists idx_season_weeks_phase on public.season_weeks(phase_id);

drop trigger if exists trg_season_weeks_updated_at on public.season_weeks;
create trigger trg_season_weeks_updated_at
before update on public.season_weeks
for each row execute function public.set_updated_at();

alter table public.season_weeks enable row level security;

drop policy if exists "season_weeks_select_own" on public.season_weeks;
drop policy if exists "season_weeks_insert_own" on public.season_weeks;
drop policy if exists "season_weeks_update_own" on public.season_weeks;
drop policy if exists "season_weeks_delete_own" on public.season_weeks;
create policy "season_weeks_select_own" on public.season_weeks for select using (auth.uid() = user_id);
create policy "season_weeks_insert_own" on public.season_weeks for insert with check (auth.uid() = user_id);
create policy "season_weeks_update_own" on public.season_weeks for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "season_weeks_delete_own" on public.season_weeks for delete using (auth.uid() = user_id);

grant select, insert, update, delete on public.season_weeks to authenticated;
