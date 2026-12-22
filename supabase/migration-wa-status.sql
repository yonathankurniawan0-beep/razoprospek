-- Status WhatsApp hasil pengecekan gateway WA (opsional, lihat docs/WA-CHECK-SETUP.md).
-- wa_status: '' = belum dicek, 'aktif' = nomor terdaftar di WhatsApp,
-- 'tidak_aktif' = nomor tidak terdaftar di WhatsApp.
alter table public.leads
  add column if not exists wa_status text not null default ''
    check (wa_status in ('', 'aktif', 'tidak_aktif'));
alter table public.leads
  add column if not exists wa_checked_at timestamptz;
