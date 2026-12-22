-- RazoProspek: tahapan funnel CRM yang bisa diedit per akun.
-- Terapkan sekali di Supabase SQL Editor untuk database lama;
-- instalasi baru cukup memakai supabase/schema.sql.
-- Nama tahap = nilai leads.status; satu tahap is_deal (closing),
-- tahap is_lost opsional (mis. "Tidak lanjut").

create table if not exists public.crm_stages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id text not null,
  nama text not null,
  urutan int not null default 0,
  is_deal boolean not null default false,
  is_lost boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, client_id)
);
create index if not exists crm_stages_owner_urutan_idx
  on public.crm_stages(owner_id, urutan);
alter table public.crm_stages enable row level security;
drop policy if exists "crm_stages_select_own" on public.crm_stages;
drop policy if exists "crm_stages_insert_own" on public.crm_stages;
drop policy if exists "crm_stages_update_own" on public.crm_stages;
drop policy if exists "crm_stages_delete_own" on public.crm_stages;
create policy "crm_stages_select_own" on public.crm_stages
  for select using (auth.uid() = owner_id);
create policy "crm_stages_insert_own" on public.crm_stages
  for insert with check (auth.uid() = owner_id);
create policy "crm_stages_update_own" on public.crm_stages
  for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "crm_stages_delete_own" on public.crm_stages
  for delete using (auth.uid() = owner_id);
