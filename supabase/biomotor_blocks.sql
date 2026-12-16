-- ==========================================================
-- SIPATRA - FASE 1.1: Blok Sub-Fase Biomotor (Annual Plan)
-- Cara pakai: Supabase Dashboard -> SQL Editor -> New query ->
-- tempel seluruh isi file ini -> Run.
-- Blok ini idempotent (aman dijalankan ulang) dan boleh dijalankan
-- setelah supabase/planning_mvp1.sql + supabase/annual_plan.sql.
-- Sumber utama: supabase/schema.sql (blok sport_seasons).
-- ==========================================================

-- Blok biomotor disimpan sebagai array JSON pada baris musim
-- (tanpa tabel baru). null = pakai blok default dari fase,
-- [] = sengaja dikosongkan oleh pelatih.
alter table public.sport_seasons
  add column if not exists biomotor_blocks jsonb;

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

-- RLS, trigger updated_at, dan grant sport_seasons sudah dibuat oleh
-- planning_mvp1.sql / schema.sql, jadi tidak perlu diulang di sini.
-- Pastikan peran authenticated punya izin update:
grant select, insert, update, delete on public.sport_seasons to authenticated;
