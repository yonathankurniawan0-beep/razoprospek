# RazoProspek

Aplikasi web untuk mengelola lead bisnis yang belum punya website:
saring prospek, masukkan ke CRM, kirim WhatsApp satu-satu dengan template,
jadwalkan follow-up, dan pantau funnel penjualan sampai closing.

Dibuat dengan HTML + CSS + JavaScript vanilla, **tanpa build step**.
Tanpa login, data tersimpan lokal di `localStorage` browser Anda. Setelah
masuk akun, data tersinkron ke database **Supabase** (lihat bagian
"Database Supabase" di bawah).

## Struktur halaman

- `index.html` — **landing page**: penjelasan produk, fitur, cara kerja,
  dan tombol Masuk / Daftar / Coba tanpa akun.
- `login.html` — **halaman login**: masuk atau daftar akun Supabase
  (`login.html#daftar` langsung membuka mode daftar). Setelah berhasil,
  Anda diarahkan ke aplikasi. Bila sesi masih aktif, halaman ini
  menampilkan status akun dan tombol lanjut ke aplikasi.
- `app.html` — **aplikasi** RazoProspek (dashboard, prospek, CRM,
  aktivitas, template, laporan) dengan panel akun di sidebar. Sesi login
  dari `login.html` terbaca di sini, dan sebaliknya.

## Cara menjalankan

Pilih salah satu:

1. **Buka langsung** — klik dua kali `index.html` di browser (landing page),
   lalu ikuti tombolnya ke `login.html` atau `app.html`.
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
2. Buka aplikasi (`app.html`, atau tombol **Coba tanpa akun** di landing page), klik **Import CSV**, pilih file tersebut.
3. Lead dengan nomor telepon yang sudah ada otomatis dilewati (deduplikasi),
   jadi import ulang file yang sama aman.
4. Untuk mencoba tanpa data asli, klik **Muat Data Contoh** (3 lead fiktif).

Tanpa login, data hasil import hanya hidup di browser yang Anda pakai.
Gunakan **Export CSV Hasil Filter** di menu Prospek untuk cadangan/berbagi
hasil saringan.

## Database Supabase (opsional, disarankan)

RazoProspek terhubung ke project Supabase lewat
`assets/supabase-config.js` (URL project + publishable key; key ini aman di
frontend karena akses data dibatasi Row Level Security).

1. Klik **Daftar** di landing page (atau buka `login.html#daftar`), isi
   email + password untuk membuat akun (cek email bila diminta konfirmasi),
   lalu masuk. Panel **Akun & Database** di sidebar aplikasi juga bisa
   dipakai untuk masuk/daftar tanpa meninggalkan aplikasi.
2. Setelah masuk, leads dan template Anda dimuat dari database dan setiap
   perubahan (import CSV, masuk CRM, ubah status, simpan detail, follow-up,
   kirim WhatsApp, edit template, kosongkan data) otomatis tersinkron.
   Indikator "Database: terhubung" menunjukkan status sinkronisasi; kegagalan
   sinkron ditampilkan sebagai pemberitahuan error.
3. Bila database akun Anda masih kosong tetapi browser ini sudah punya data
   lokal, data lokal itu otomatis diunggah ke database saat pertama masuk
   (duplikat nomor telepon dilewati). Bila database sudah berisi data, data
   database yang dipakai sebagai sumber utama.
4. Data tersimpan **per akun**: Row Level Security memastikan setiap
   pengguna hanya bisa membaca dan mengubah leads/templates miliknya
   sendiri. Skema tabel ada di `supabase/schema.sql`.
5. **Belum masuk = mode lokal**: aplikasi tetap bekerja penuh dengan
   `localStorage` di browser ini, tanpa mengirim data ke mana pun. Klik
   **Keluar** untuk kembali ke mode lokal.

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
├── index.html              # landing page
├── login.html              # halaman masuk / daftar akun
├── app.html                # kerangka aplikasi
├── assets/
│   ├── style.css           # tampilan aplikasi, landing, login (aksen teal)
│   ├── supabase-config.js  # URL + publishable key Supabase
│   ├── login.js            # logika halaman login (Supabase Auth)
│   └── app.js              # seluruh logika aplikasi + sinkronisasi
├── data/
│   └── contoh-lead.csv     # 3 lead fiktif untuk mencoba
├── docs/
│   └── SPESIFIKASI.md      # ringkasan spesifikasi produk
├── supabase/
│   └── schema.sql          # skema tabel leads & templates + RLS
├── .gitignore              # mengabaikan data lead asli
└── README.md
```

## Catatan penggunaan yang bertanggung jawab

- Hormati preferensi kontak: bila prospek menolak, tandai **Jangan
  dihubungi** dan berhenti menghubunginya.
- Beri jeda antar pesan WhatsApp dan personalisasi pesan — jangan spam.
- Verifikasi data lead (tombol Buka Maps) sebelum menghubungi.
