-- RazoProspek: sumber kontak + username media sosial per prospek
-- (kontak manual dari Threads/Instagram/Facebook sering tidak lengkap:
-- tanpa nomor HP, hanya username). Terapkan sekali di Supabase SQL
-- Editor untuk database lama; instalasi baru cukup memakai
-- supabase/schema.sql. RLS owner-only leads yang sudah ada berlaku
-- untuk kolom baru ini.

alter table public.leads
  add column if not exists sumber_kontak text not null default '',
  add column if not exists username_sosmed text not null default '';
