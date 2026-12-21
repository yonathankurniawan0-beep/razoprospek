-- Migration RazoProspek: fitur Proyek pencarian + filter website.
-- Terapkan sekali di Supabase SQL Editor (atau lewat MCP apply_migration)
-- pada project yang sudah punya tabel leads & templates.
-- Aman dijalankan ulang (idempotent): memakai IF NOT EXISTS / DROP POLICY IF EXISTS.

-- 1. Tabel proyek pencarian, milik per pengguna (RLS pemilik saja).
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id text not null,
  nama text not null default '',
  kata_kunci text not null default '',
  area text not null default '',
  maks_hasil int not null default 20 check (maks_hasil in (10, 20, 50, 100)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, client_id)
);
create index if not exists projects_owner_idx on public.projects(owner_id);
alter table public.projects enable row level security;
drop policy if exists "projects_select_own" on public.projects;
create policy "projects_select_own" on public.projects for select using (auth.uid() = owner_id);
drop policy if exists "projects_insert_own" on public.projects;
create policy "projects_insert_own" on public.projects for insert with check (auth.uid() = owner_id);
drop policy if exists "projects_update_own" on public.projects;
create policy "projects_update_own" on public.projects for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "projects_delete_own" on public.projects;
create policy "projects_delete_own" on public.projects for delete using (auth.uid() = owner_id);

-- 2. Lead tergabung ke satu proyek lewat client_id proyek ('' = tanpa proyek).
--    Sengaja text (bukan FK uuid) agar sinkronisasi frontend memakai pola
--    client_id yang sama seperti leads/templates; menghapus proyek tidak
--    menghapus lead (frontend mengosongkan project_client_id lead terkait).
alter table public.leads add column if not exists project_client_id text not null default '';
create index if not exists leads_owner_project_idx on public.leads(owner_id, project_client_id);

-- 3. Kolom opsional rating/ulasan (untuk opsi urutan seperti video Gmap
--    Prospek bila CSV sumber menyertakannya; dataset saat ini belum punya).
alter table public.leads add column if not exists rating text not null default '';
alter table public.leads add column if not exists ulasan text not null default '';
