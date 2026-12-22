-- RazoProspek: kontak PIC & label per prospek + jadwal follow-up
-- banyak (tab Tindak lanjut di halaman Detail Prospek, ala referensi
-- 2026-12-22). Terapkan sekali di Supabase SQL Editor untuk database
-- yang dibuat sebelum fitur ini; instalasi baru cukup memakai
-- supabase/schema.sql (sudah termasuk kolom + tabel ini).

alter table public.leads
  add column if not exists pic_name text not null default '',
  add column if not exists pic_role text not null default '',
  add column if not exists pic_phone text not null default '',
  add column if not exists pic_email text not null default '',
  add column if not exists labels text not null default '',
  add column if not exists preferensi_alasan text not null default '';

create table if not exists public.followups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id text not null,
  lead_client_id text not null,
  tindakan text not null default '',
  jadwal timestamptz not null,
  selesai boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, client_id)
);
create index if not exists followups_owner_lead_idx
  on public.followups(owner_id, lead_client_id);
create index if not exists followups_owner_jadwal_idx
  on public.followups(owner_id, selesai, jadwal);
alter table public.followups enable row level security;
drop policy if exists "followups_select_own" on public.followups;
drop policy if exists "followups_insert_own" on public.followups;
drop policy if exists "followups_update_own" on public.followups;
drop policy if exists "followups_delete_own" on public.followups;
create policy "followups_select_own" on public.followups
  for select using (auth.uid() = owner_id);
create policy "followups_insert_own" on public.followups
  for insert with check (auth.uid() = owner_id);
create policy "followups_update_own" on public.followups
  for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "followups_delete_own" on public.followups
  for delete using (auth.uid() = owner_id);

-- Pindahkan jadwal follow-up lama (satu per lead di kolom leads)
-- menjadi baris followups agar tidak ada jadwal yang hilang.
-- Jam lama tidak tercatat, jadi dipakai pukul 09.00 WIB.
insert into public.followups
  (owner_id, client_id, lead_client_id, tindakan, jadwal, selesai)
select
  owner_id,
  'legacy-' || client_id,
  client_id,
  coalesce(nullif(followup_tindakan, ''), 'Follow-up'),
  (followup_tanggal + time '09:00') at time zone 'Asia/Jakarta',
  followup_selesai
from public.leads
where followup_tanggal is not null
on conflict (owner_id, client_id) do nothing;
