# RazoProspek

Aplikasi web lokal untuk mengelola lead bisnis yang belum punya website:
saring prospek, masukkan ke CRM, kirim WhatsApp satu-satu dengan template,
jadwalkan follow-up, dan pantau funnel penjualan sampai closing.

Dibuat dengan HTML + CSS + JavaScript vanilla, **tanpa build step dan tanpa
server**. Semua data tersimpan di `localStorage` browser Anda — tidak ada data
yang dikirim ke mana pun.

## Cara menjalankan

Pilih salah satu:

1. **Buka langsung** — klik dua kali `index.html` di browser.
2. **Static server** (disarankan) — dari folder repo:

   ```bash
   python3 -m http.server 8000
   # lalu buka http://localhost:8000
   ```

   atau `npx serve .` bila Anda memakai Node.js.

## Cara import data lead asli

> **Penting soal privasi:** repo ini sengaja hanya berisi data contoh fiktif
> (`data/contoh-lead.csv`). Data lead asli Anda (nama usaha, nomor telepon)
> **jangan** di-commit ke GitHub — `.gitignore` sudah mengabaikan semua
> `data/*.csv` kecuali file contoh.

1. Siapkan file CSV lead Anda dengan kolom yang sama seperti
   `data/contoh-lead.csv`:
   `Skor, Tier, Wilayah, Kota/Kabupaten, Nama Usaha, Kategori, Alamat, Telepon, Link WA, Status Website, Jam Operasional Tercantum, Muncul di Pencarian, Listing dengan Telepon Sama, Alasan Skor, Cek di Google Maps, Latitude, Longitude, Place ID`
2. Buka aplikasi, klik **Import CSV**, pilih file tersebut.
3. Lead dengan nomor telepon yang sudah ada otomatis dilewati (deduplikasi),
   jadi import ulang file yang sama aman.
4. Untuk mencoba tanpa data asli, klik **Muat Data Contoh** (3 lead fiktif).

Data hasil import hanya hidup di browser yang Anda pakai. Gunakan
**Export CSV Hasil Filter** di menu Prospek untuk cadangan/berbagi hasil saringan.

## Fitur

- **Dashboard** — total lead, per wilayah, per Tier, per status CRM,
  follow-up jatuh tempo hari ini/terlambat.
- **Prospek** — pencarian nama/alamat/telepon; filter wilayah, kota,
  kategori, Tier, status CRM; urut skor tertinggi; pagination 25 per halaman;
  pilih banyak lalu **Masukkan ke CRM**; tombol Buka Maps, WhatsApp, Detail;
  export CSV hasil filter.
- **Detail prospek** — semua data lead, status CRM, catatan, jadwal
  follow-up, preferensi kontak (boleh/jangan dihubungi), nilai deal,
  riwayat kontak.
- **CRM** — pipeline kanban 6 tahap (Belum dihubungi, Dihubungi, Tertarik,
  Negosiasi, Deal, Tidak lanjut) dengan drag-and-drop atau dropdown di kartu,
  plus tampilan daftar dengan filter status dan follow-up jatuh tempo.
- **Template WhatsApp** — 3 template awal (Perkenalan izin-dulu, Penawaran
  singkat, Follow-up) yang bisa diedit; variabel `{{nama_bisnis}}`,
  `{{kota}}`, `{{kategori}}` terisi otomatis. Kirim satu-satu dari detail
  prospek lewat `wa.me`; status dan riwayat tercatat otomatis.
  **Tidak ada broadcast massal** — lebih aman untuk nomor Anda dan lebih
  sopan untuk prospek.
- **Aktivitas** — daftar follow-up terjadwal, yang terlambat/hari ini
  ditandai, bisa ditandai selesai.
- **Laporan** — funnel Masuk CRM → Dihubungi → Tertarik/Negosiasi → Deal,
  total nilai deal, dan tabel per wilayah.

## Struktur repo

```
.
├── index.html              # kerangka aplikasi
├── assets/
│   ├── style.css           # tampilan (aksen teal, responsif)
│   └── app.js              # seluruh logika aplikasi
├── data/
│   └── contoh-lead.csv     # 3 lead fiktif untuk mencoba
├── docs/
│   └── SPESIFIKASI.md      # ringkasan spesifikasi produk
├── .gitignore              # mengabaikan data lead asli
└── README.md
```

## Catatan penggunaan yang bertanggung jawab

- Hormati preferensi kontak: bila prospek menolak, tandai **Jangan
  dihubungi** dan berhenti menghubunginya.
- Beri jeda antar pesan WhatsApp dan personalisasi pesan — jangan spam.
- Verifikasi data lead (tombol Buka Maps) sebelum menghubungi.
