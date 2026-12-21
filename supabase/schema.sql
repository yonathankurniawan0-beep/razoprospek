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
  riwayat jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, client_id)
);
create unique index leads_owner_phone_unique on public.leads(owner_id, telepon_normalized) where telepon_normalized <> '';
create index leads_owner_status_idx on public.leads(owner_id, status);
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
