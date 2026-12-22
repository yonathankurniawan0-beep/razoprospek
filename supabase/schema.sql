create table public.leads (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id text not null,
  skor int not null default 0,
  tier text default '',
  wilayah text default '',
  kota text default '',
  nama text not null,
  kategori text default '',
  alamat text default '',
  telepon text default '',
  telepon_normalized text default '',
  link_wa text default '',
  status_website text default '',
  jam_operasional text default '',
  muncul_di_pencarian text default '',
  listing_telepon_sama text default '',
  alasan_skor text default '',
  maps text default '',
  latitude text default '',
  longitude text default '',
  place_id text default '',
  in_crm boolean not null default false,
  status text not null default 'Belum dihubungi',
  catatan text default '',
  followup_tanggal date,
  followup_tindakan text default '',
  followup_selesai boolean not null default false,
  preferensi text not null default 'Boleh dihubungi',
  nilai_deal bigint not null default 0,
  max_status_rank int not null default 0,
  wa_status text not null default '' check (wa_status in ('', 'aktif', 'tidak_aktif')),
  wa_checked_at timestamptz,
  riwayat jsonb not null default '[]'::jsonb,
  project_client_id text not null default '',
  pic_name text not null default '',
  pic_role text not null default '',
  pic_phone text not null default '',
  pic_email text not null default '',
  labels text not null default '',
  preferensi_alasan text not null default '',
  sumber_kontak text not null default '',
  username_sosmed text not null default '',
  rating text not null default '',
  ulasan text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, client_id)
);
create unique index leads_owner_phone_unique on public.leads(owner_id, telepon_normalized) where telepon_normalized <> '';
create index leads_owner_status_idx on public.leads(owner_id, status);
create index leads_owner_project_idx on public.leads(owner_id, project_client_id);
alter table public.leads enable row level security;
create policy "leads_select_own" on public.leads for select using (auth.uid() = owner_id);
create policy "leads_insert_own" on public.leads for insert with check (auth.uid() = owner_id);
create policy "leads_update_own" on public.leads for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "leads_delete_own" on public.leads for delete using (auth.uid() = owner_id);

create table public.templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  slug text not null,
  nama text not null,
  isi text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, slug)
);
alter table public.templates enable row level security;
create policy "templates_select_own" on public.templates for select using (auth.uid() = owner_id);
create policy "templates_insert_own" on public.templates for insert with check (auth.uid() = owner_id);
create policy "templates_update_own" on public.templates for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "templates_delete_own" on public.templates for delete using (auth.uid() = owner_id);

create table public.projects (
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
create index projects_owner_idx on public.projects(owner_id);
alter table public.projects enable row level security;
create policy "projects_select_own" on public.projects for select using (auth.uid() = owner_id);
create policy "projects_insert_own" on public.projects for insert with check (auth.uid() = owner_id);
create policy "projects_update_own" on public.projects for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "projects_delete_own" on public.projects for delete using (auth.uid() = owner_id);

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

-- RazoProspek: jadwal follow-up banyak per prospek (kartu Jadwal
-- follow-up di halaman Detail Prospek). Kontak PIC & label ada di
-- kolom leads di atas. Database lama: terapkan
-- supabase/migration-pic-label-followups.sql sekali.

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
