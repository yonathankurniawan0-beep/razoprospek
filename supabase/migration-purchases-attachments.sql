-- RazoProspek: pembelian + lampiran per prospek (tab Pembelian & Lampiran
-- di halaman Detail Prospek). Terapkan sekali di Supabase SQL Editor
-- untuk database yang dibuat sebelum fitur ini; instalasi baru cukup
-- memakai supabase/schema.sql (sudah termasuk tabel + bucket ini).

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id text not null,
  lead_client_id text not null,
  tanggal date not null default current_date,
  produk text not null default '',
  nilai bigint not null default 0 check (nilai >= 0),
  catatan text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, client_id)
);
create index if not exists purchases_owner_lead_idx
  on public.purchases(owner_id, lead_client_id);
alter table public.purchases enable row level security;
drop policy if exists "purchases_select_own" on public.purchases;
drop policy if exists "purchases_insert_own" on public.purchases;
drop policy if exists "purchases_update_own" on public.purchases;
drop policy if exists "purchases_delete_own" on public.purchases;
create policy "purchases_select_own" on public.purchases
  for select using (auth.uid() = owner_id);
create policy "purchases_insert_own" on public.purchases
  for insert with check (auth.uid() = owner_id);
create policy "purchases_update_own" on public.purchases
  for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "purchases_delete_own" on public.purchases
  for delete using (auth.uid() = owner_id);

create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id text not null,
  lead_client_id text not null,
  nama text not null default 'Lampiran',
  ukuran bigint not null default 0 check (ukuran >= 0),
  tipe text not null default '',
  storage_path text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, client_id)
);
create index if not exists attachments_owner_lead_idx
  on public.attachments(owner_id, lead_client_id);
alter table public.attachments enable row level security;
drop policy if exists "attachments_select_own" on public.attachments;
drop policy if exists "attachments_insert_own" on public.attachments;
drop policy if exists "attachments_update_own" on public.attachments;
drop policy if exists "attachments_delete_own" on public.attachments;
create policy "attachments_select_own" on public.attachments
  for select using (auth.uid() = owner_id);
create policy "attachments_insert_own" on public.attachments
  for insert with check (auth.uid() = owner_id);
create policy "attachments_update_own" on public.attachments
  for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "attachments_delete_own" on public.attachments
  for delete using (auth.uid() = owner_id);

-- Bucket privat "lampiran": file hanya bisa diakses pemiliknya lewat
-- path "<owner_id>/<lead_client_id>/<file>" (folder pertama = uid).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'lampiran', 'lampiran', false, 5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "lampiran_select_own" on storage.objects;
drop policy if exists "lampiran_insert_own" on storage.objects;
drop policy if exists "lampiran_update_own" on storage.objects;
drop policy if exists "lampiran_delete_own" on storage.objects;
create policy "lampiran_select_own" on storage.objects
  for select using (
    bucket_id = 'lampiran'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "lampiran_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'lampiran'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "lampiran_update_own" on storage.objects
  for update using (
    bucket_id = 'lampiran'
    and (storage.foldername(name))[1] = auth.uid()::text
  ) with check (
    bucket_id = 'lampiran'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "lampiran_delete_own" on storage.objects
  for delete using (
    bucket_id = 'lampiran'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
