-- SIPATRA: admin + head coach (satu peran) & monitoring read-only
-- Jalankan file ini di Supabase SQL Editor SETELAH schema/planning/annual/training.
-- Aman dijalankan berulang (idempotent).
--
-- PENTING:
-- - Role disimpan di tabel terpisah `user_roles` (BUKAN di profiles),
--   karena policy profiles_update_own akan mengizinkan user menaikkan role sendiri.
-- - Hanya service_role / SQL Editor yang boleh mengubah user_roles.
-- - Akun admin otomatis dianggap head_coach (akses baca semua data pelatih).

-- ========== 1. TABEL ROLE ==========
create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('coach', 'head_coach', 'admin')),
  created_at timestamptz not null default now()
);

alter table public.user_roles enable row level security;

drop policy if exists "user_roles_select_own" on public.user_roles;
create policy "user_roles_select_own" on public.user_roles
  for select using (auth.uid() = user_id);

-- Tidak ada policy insert/update/delete: hanya service_role / SQL Editor.

-- ========== 2. HELPER FUNCTION ==========
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = 'admin'
  );
$$;

-- Admin otomatis dianggap head coach (monitoring).
create or replace function public.is_head_coach()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role in ('admin', 'head_coach')
  );
$$;

create or replace function public.my_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select role from public.user_roles where user_id = auth.uid()),
    'coach'
  );
$$;

revoke all on function public.is_admin() from public;
revoke all on function public.is_head_coach() from public;
revoke all on function public.my_role() from public;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_head_coach() to authenticated;
grant execute on function public.my_role() to authenticated;

-- ========== 3. STATUS AKUN (untuk nonaktifkan) ==========
alter table public.profiles add column if not exists status text not null default 'aktif';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_status_check') then
    alter table public.profiles
      add constraint profiles_status_check check (status in ('aktif', 'nonaktif'));
  end if;
end $$;

-- Izinkan admin/head coach melihat semua profil (daftar pelatih & label pemilik data).
drop policy if exists "profiles_select_admin" on public.profiles;
create policy "profiles_select_admin" on public.profiles
  for select using (public.is_head_coach());

-- ========== 4. POLICY READ-ONLY HEAD COACH ==========
-- Head coach/admin bisa SELECT data semua pelatih, tapi TIDAK bisa insert/update/delete.

drop policy if exists "athletes_select_head_coach" on public.athletes;
create policy "athletes_select_head_coach" on public.athletes for select using (public.is_head_coach());

drop policy if exists "sessions_select_head_coach" on public.test_sessions;
create policy "sessions_select_head_coach" on public.test_sessions for select using (public.is_head_coach());

drop policy if exists "items_select_head_coach" on public.test_items;
create policy "items_select_head_coach" on public.test_items for select using (public.is_head_coach());

drop policy if exists "sport_seasons_select_head_coach" on public.sport_seasons;
create policy "sport_seasons_select_head_coach" on public.sport_seasons for select using (public.is_head_coach());

drop policy if exists "season_phases_select_head_coach" on public.season_phases;
create policy "season_phases_select_head_coach" on public.season_phases for select using (public.is_head_coach());

drop policy if exists "season_athletes_select_head_coach" on public.season_athletes;
create policy "season_athletes_select_head_coach" on public.season_athletes for select using (public.is_head_coach());

drop policy if exists "season_target_templates_select_head_coach" on public.season_target_templates;
create policy "season_target_templates_select_head_coach" on public.season_target_templates for select using (public.is_head_coach());

drop policy if exists "season_athlete_targets_select_head_coach" on public.season_athlete_targets;
create policy "season_athlete_targets_select_head_coach" on public.season_athlete_targets for select using (public.is_head_coach());

drop policy if exists "season_weeks_select_head_coach" on public.season_weeks;
create policy "season_weeks_select_head_coach" on public.season_weeks for select using (public.is_head_coach());

drop policy if exists "season_athlete_profiles_select_head_coach" on public.season_athlete_profiles;
create policy "season_athlete_profiles_select_head_coach" on public.season_athlete_profiles for select using (public.is_head_coach());

drop policy if exists "training_sessions_select_head_coach" on public.training_sessions;
create policy "training_sessions_select_head_coach" on public.training_sessions for select using (public.is_head_coach());

-- ========== 5. AUDIT LOG ==========
create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  target_user_id uuid references auth.users(id) on delete set null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.admin_audit_log enable row level security;

drop policy if exists "admin_audit_log_select_admin" on public.admin_audit_log;
create policy "admin_audit_log_select_admin" on public.admin_audit_log
  for select using (public.is_admin());
-- Insert hanya lewat service_role (Edge Function).

-- ========== 6. SET AKUN ANDA SEBAGAI ADMIN ==========
-- Ganti UUID di bawah dengan user id Anda (Supabase Dashboard -> Authentication -> Users -> copy "User UID").
-- Jalankan baris ini secara terpisah setelah Anda tahu UUID-nya:
--
-- insert into public.user_roles (user_id, role)
-- values ('PASTE-UUID-ANDA-DI-SINI', 'admin')
-- on conflict (user_id) do update set role = excluded.role;
