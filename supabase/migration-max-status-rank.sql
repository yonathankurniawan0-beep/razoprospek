-- Migration RazoProspek: simpan tahap CRM tertinggi yang pernah dicapai
-- lead (untuk laporan funnel) di database, bukan hanya di cache browser.
-- Aman dijalankan ulang (idempotent).
alter table public.leads
  add column if not exists max_status_rank int not null default 0;
