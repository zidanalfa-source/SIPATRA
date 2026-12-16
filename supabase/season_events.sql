-- ==========================================================
-- SIPATRA - FASE 1.2: Agenda Tes / Try Out / Try In
-- Cara pakai: Supabase Dashboard -> SQL Editor -> New query ->
-- tempel seluruh isi file ini -> Run.
-- Idempotent (aman dijalankan ulang) dan boleh dijalankan setelah
-- supabase/planning_mvp1.sql + annual_plan.sql + biomotor_blocks.sql.
-- Sumber utama: supabase/schema.sql (blok sport_seasons).
-- ==========================================================

-- Agenda perencanaan disimpan sebagai array JSON pada baris musim
-- (tanpa tabel baru). null = belum ada agenda, [] = semua dihapus.
-- Hanya agenda bertipe "tes" yang ditautkan ke hasil tes aktual
-- berdasarkan rentang tanggal; try_out / try_in hanya agenda.
alter table public.sport_seasons
  add column if not exists season_events jsonb;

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

-- RLS, trigger updated_at, dan grant sport_seasons sudah dibuat oleh
-- planning_mvp1.sql / schema.sql, jadi tidak perlu diulang di sini.
grant select, insert, update, delete on public.sport_seasons to authenticated;
