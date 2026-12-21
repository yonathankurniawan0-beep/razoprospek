# Spesifikasi RazoProspek (MVP)

Ringkasan spesifikasi produk. Dokumen ini tidak memuat data pribadi apa pun.

## Tujuan

Membantu penjual jasa pembuatan website mengelola lead bisnis lokal yang
belum punya website: dari daftar hasil pencarian Google Maps sampai closing,
dalam satu lembar kerja — menggantikan spreadsheet yang tidak rapi.

## Alur utama

1. **Import lead** dari CSV (format kolom tetap, lihat `data/contoh-lead.csv`),
   deduplikasi berdasarkan nomor telepon.
2. **Saring prospek** berdasarkan wilayah, kota, kategori, Tier/skor, dan
   status website; verifikasi lewat tautan Google Maps.
3. **Masukkan ke CRM** — satu-satu atau massal dari hasil saringan.
4. **Hubungi via WhatsApp satu-satu** memakai template dengan variabel
   nama bisnis/kota/kategori; template perkenalan meminta izin dulu sebelum
   menawarkan. Status berubah menjadi Dihubungi dan riwayat tercatat.
5. **Follow-up terjadwal** dengan pengingat di Dashboard dan menu Aktivitas.
6. **Gerakkan pipeline**: Belum dihubungi → Dihubungi → Tertarik →
   Negosiasi → Deal → Tidak lanjut; catat nilai deal saat closing.
7. **Laporan funnel** dan hasil per wilayah untuk evaluasi.

## Keputusan desain MVP

- **Tanpa server, tanpa build step**: HTML/CSS/JS vanilla, data di
  `localStorage` browser pengguna. Mudah dijalankan dan di-hosting statis
  (mis. GitHub Pages), data lead tidak pernah meninggalkan perangkat.
- **Tanpa broadcast massal**: pengiriman WhatsApp satu-satu lewat `wa.me`
  untuk mengurangi risiko nomor diblokir dan menjaga kesopanan outreach.
- **Preferensi kontak** per prospek (boleh/jangan dihubungi) dihormati UI:
  tombol kirim disembunyikan bila prospek menolak dihubungi.
- **Privasi repo**: hanya data contoh fiktif yang masuk repo; CSV lead asli
  diabaikan `.gitignore` dan diimport lewat UI.

## Di luar cakupan MVP (kandidat berikutnya)

- Pencarian/scraping lead baru langsung dari aplikasi.
- Cek nomor WhatsApp aktif secara massal.
- Multi-pengguna, login, dan sinkronisasi antar perangkat.
- Lampiran, kontak PIC terstruktur, dan label prospek.
- Gateway WhatsApp resmi dan pencatatan balasan otomatis.
