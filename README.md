# RazoProspek

Aplikasi web untuk mengelola lead bisnis dari bidang apa pun:
saring prospek, masukkan ke CRM, kirim WhatsApp satu-satu dengan template,
jadwalkan follow-up, dan pantau funnel penjualan sampai closing.

Dibuat dengan HTML + CSS + JavaScript vanilla, **tanpa build step**.
Aplikasi **wajib login** (tidak ada mode lokal): tanpa sesi, `app.html`
mengalihkan ke `login.html`. Setelah masuk akun, data tersinkron ke
database **Supabase** (lihat bagian "Database Supabase" di bawah);
`localStorage` browser hanya cache tampilan akun + antrean sinkron.

## Struktur halaman

- `index.html` — **landing page**: penjelasan produk, fitur, cara kerja,
  dan tombol Masuk / Daftar.
- `login.html` — **halaman login**: masuk atau daftar akun Supabase
  (`login.html#daftar` langsung membuka mode daftar). Setelah berhasil,
  Anda diarahkan ke aplikasi. Bila sesi masih aktif, halaman ini
  menampilkan status akun dan tombol lanjut ke aplikasi.
- `app.html` — **aplikasi** RazoProspek (dashboard, proyek, prospek, CRM,
  aktivitas, template, laporan) dengan panel akun di sidebar. Wajib
  login: tanpa sesi aktif, halaman ini menampilkan gerbang
  "Memeriksa sesi login…" lalu mengalihkan ke `login.html` (tab yang
  dibuka dipertahankan). Sesi login dari `login.html` terbaca di sini,
  dan sebaliknya.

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

1. Cara termudah: buka modal **Import CSV** di aplikasi lalu klik
   **Unduh template CSV** — file `template-import-prospek.csv` berisi header
   siap isi + 2 baris contoh fiktif:
   `Nama Bisnis, Kategori, Kota, Alamat, Proyek, Nomor Telepon, Google Maps`
   (hanya kolom yang ditampilkan di tab Prospek).
   Hanya **Nama Bisnis** dan **Nomor Telepon** yang wajib; kolom lain opsional.
   Parser juga fleksibel: nama kolom alias dikenali (mis. "Nama Usaha",
   "No HP", "WhatsApp", "Link Maps"), tidak peka huruf besar/kecil,
   dan pemisah koma/titik koma/tab terdeteksi otomatis. Format lama seperti
   `data/contoh-lead.csv` tetap diterima.
2. Masuk akun lalu buka aplikasi (`app.html`), klik **Import CSV** di tab Prospek.
   Muncul panduan format + preview template dan pilihan **proyek tujuan**:
   proyek yang sudah ada atau buat proyek baru langsung dari modal import
   (import selalu masuk ke sebuah proyek). Lalu pilih file tersebut.
3. Lead dengan nomor telepon yang sudah ada otomatis dilewati (deduplikasi),
   jadi import ulang file yang sama aman. Lead duplikat yang belum berproyek
   ikut dimasukkan ke proyek tujuan import.
4. Untuk mencoba tanpa data asli, klik **Muat Data Contoh** pada tampilan kosong (3 lead fiktif,
   masuk ke proyek "Contoh — Renovasi & Interior").
5. Kolom CSV opsional `Rating` dan `Jumlah Ulasan` dikenali bila ada; opsi
   urutan rating/ulasan di menu Prospek hanya muncul bila datanya tersedia.

Data hasil import tersimpan di database akun Anda. Gunakan
**Export CSV Hasil Filter** di menu Prospek untuk cadangan/berbagi
hasil saringan.

## Database Supabase

RazoProspek terhubung ke project Supabase lewat
`assets/supabase-config.js` (URL project + publishable key; key ini aman di
frontend karena akses data dibatasi Row Level Security).

1. Klik **Daftar** di landing page (atau buka `login.html#daftar`), isi
   email + password untuk membuat akun (cek email bila diminta konfirmasi),
   lalu masuk — atau masuk dengan Google. Aplikasi tidak bisa dibuka
   tanpa akun: `app.html` tanpa sesi mengalihkan ke halaman login.
2. Setelah masuk, **database adalah sumber kebenaran tunggal**: leads,
   proyek, dan template dimuat dari database (menggantikan cache browser,
   tidak digabung balik), dan setiap perubahan (import CSV, buat/edit/hapus
   proyek, masuk CRM, ubah status, simpan detail, follow-up, kirim
   WhatsApp, edit template) ditulis ke database. Bila
   koneksi terputus, perubahan masuk antrean sinkron persisten di browser
   dan dikirim otomatis saat online lagi; statusnya terlihat di kartu
   **Akun & Database** ("Database terhubung" / "Menyinkronkan…" /
   "Gagal sinkron"). Cache browser saat login hanya untuk tampilan cepat
   dan antrean tersebut — bukan tempat penyimpanan utama.
   **Migration proyek:** database yang dibuat sebelum fitur proyek perlu
   menerapkan `supabase/migration-projects.sql` sekali (Supabase SQL Editor)
   agar tabel `projects` dan kolom `leads.project_client_id` tersedia.
   Sebelum migration diterapkan, aplikasi tetap berjalan: proyek tersimpan
   lokal di browser dan muncul pemberitahuan, sedangkan lead lain tetap
   tersinkron seperti biasa. Database lama juga perlu
   `supabase/migration-max-status-rank.sql` agar tahap CRM tertinggi lead
   ikut tersimpan di database (tanpanya aplikasi tetap berjalan, kolom itu
   saja yang dilewati), dan `supabase/migration-purchases-attachments.sql`
   agar catatan pembelian, metadata lampiran, dan bucket privat `lampiran`
   tersedia (tanpanya pembelian/lampiran hanya tersimpan lokal dan muncul
   pemberitahuan).
3. Data lama dari mode lokal di browser ini (versi sebelum mode lokal
   dihapus) diunggah ke database **sekali saja**, saat pertama kali masuk
   akun (duplikat nomor telepon dilewati), lalu penyimpanan tanpa pemilik
   dibersihkan agar semua data menyatu di database. Login berikutnya
   selalu memakai isi database apa adanya.
4. Data tersimpan **per akun**: Row Level Security memastikan setiap
   pengguna hanya bisa membaca dan mengubah leads/templates miliknya
   sendiri. Skema tabel ada di `supabase/schema.sql`.
5. **Belum masuk = dialihkan ke login**: tidak ada mode lokal. Klik
   **Keluar** di panel akun untuk mengakhiri sesi; aplikasi langsung
   kembali ke halaman login.

### Login dengan Google (perlu diaktifkan sekali)

Tombol **Masuk dengan Google** di `login.html` memakai Supabase Auth
OAuth. Provider Google harus diaktifkan manual oleh pemilik project
(kredensialnya tidak bisa dibuatkan dari kode):

1. **Google Cloud Console** (console.cloud.google.com) → buat/pilih
   project → *APIs & Services → OAuth consent screen*: User type
   **External** (agar siapa pun bisa masuk dengan akun Google-nya
   sendiri), isi nama aplikasi + email dukungan. Lalu klik
   **Publish app** sampai statusnya *In production* — kalau dibiarkan
   *Testing*, hanya email yang didaftarkan sebagai test user yang bisa
   masuk. Login ini hanya memakai scope dasar (openid, email, profil),
   jadi tidak perlu proses verifikasi penuh Google.
   Lanjut ke *Credentials → Create credentials → OAuth client ID* →
   tipe **Web application**. Di *Authorized redirect URIs* isi persis:
   `https://zcgdtrfduxtubatcpcsz.supabase.co/auth/v1/callback`
   Simpan **Client ID** dan **Client secret**-nya.
2. **Supabase Dashboard** → project `razoprospek` →
   *Authentication → Providers → Google* → aktifkan, tempel Client ID +
   Client secret dari langkah 1, simpan.
3. **Supabase Dashboard** → *Authentication → URL Configuration* →
   **Site URL**: `https://razoprospek.vercel.app` dan tambahkan
   **Redirect URLs**: `https://razoprospek.vercel.app/app.html`
   (tombol Google mengarahkan kembali ke `app.html`; sesi terbaca
   otomatis di sana sama seperti login email).

## Cek WhatsApp aktif (opsional, WuzAPI atau Fonnte)

Tombol **Cek WhatsApp** di tab Prospek mengecek apakah nomor prospek
terdaftar aktif di WhatsApp, lalu menampilkan badge **WA aktif** /
**WA tidak aktif** dan mengaktifkan filter status WA. Pengecekannya
lewat Supabase Edge Function `check-whatsapp`
(`supabase/functions/check-whatsapp/index.ts`) ke salah satu gateway
pilihan Anda:

- **Fonnte (hosted, tanpa VPS)** — sesi WhatsApp hidup di server
  Fonnte; cukup simpan secret `WA_CHECK_PROVIDER=fonnte` dan
  `FONNTE_TOKEN` di Supabase.
- **WuzAPI (self-host di VPS)** — server
  [WuzAPI](https://github.com/asternic/wuzapi) milik Anda sendiri;
  simpan secret `WA_CHECK_PROVIDER=wuzapi`, `WUZAPI_URL`, dan
  `WUZAPI_TOKEN`.

Token gateway hanya disimpan sebagai Edge Function secrets, tidak
pernah ada di browser. Hasil tersimpan di kolom
`wa_status`/`wa_checked_at` tabel `leads` (migration
`supabase/migration-wa-status.sql`). Panduan lengkap kedua jalur —
termasuk peringatan risiko blokir nomor — ada di
[`docs/WA-CHECK-SETUP.md`](docs/WA-CHECK-SETUP.md). Tanpa gateway,
tombolnya hanya menampilkan pemberitahuan bahwa gateway belum
terhubung; fitur lain tidak terpengaruh.

## Fitur

- **Dashboard** — total lead, per wilayah, per Tier, per status CRM,
  follow-up jatuh tempo hari ini/terlambat.
- **Proyek** — proyek prospek (cukup nama proyek) dengan ringkasan jumlah
  prospek dan masuk CRM per proyek; buat/edit/hapus proyek (menghapus proyek tidak
  menghapus lead, lead menjadi tanpa proyek). Proyek diisi lewat Import CSV.
- **Prospek** — hanya lead yang **belum masuk CRM**; klik **+ CRM** atau
  pilih banyak lalu **Masukkan ke CRM** memindahkan barisnya ke tab CRM
  (hilang dari Prospek; dikeluarkan dari CRM membuatnya kembali tampil di
  sini). Pencarian nama/alamat/telepon; filter status WA, proyek, wilayah,
  kota, kategori; urut skor, nama A–Z/Z–A, wilayah, ulasan;
  pagination 25 per halaman; export CSV hasil filter; tombol **+ Tambah manual**
  untuk menambah prospek satu per satu lewat form — data boleh tidak
  lengkap (kontak dari Threads/Instagram/Facebook): hanya nama bisnis
  yang wajib, plus minimal satu jalur kontak (nomor telepon atau
  username/link profil, dengan pilihan sumber kontak dan catatan
  singkat); duplikat nomor maupun username+sumber ditolak, ada
  **Simpan & tambah lagi** untuk entri beruntun.
- **Detail prospek** — halaman penuh (klik **Detail** di CRM/Prospek):
  profil bisnis di kiri (alamat, kategori, telepon/WA + status WA,
  sumber kontak + username/profil bila ada, rating,
  jumlah ulasan, tombol Buka Google Maps) dan kartu lipat
  **Kontak PIC & label** (nama PIC, jabatan/peran, nomor kontak, email,
  label), tab di kanan:
  **Tindak lanjut** (kartu Status & catatan; kartu Jadwal follow-up —
  banyak jadwal per prospek dengan tanggal & jam WIB, bisa ditandai
  selesai/dihapus, tampil sebagai pengingat di Dashboard/Aktivitas;
  kartu Preferensi kontak — penanda Jangan dihubungi berlaku juga untuk
  nomor yang sama di proyek lain), **WhatsApp** (template pesan + pratinjau
  pesan bisa disunting; **Kirim melalui gateway** mengirim satu pesan lewat
  Edge Function `broadcast-whatsapp` tanpa mengubah status prospek
  otomatis, atau kirim via `wa.me`, tandai dihubungi), **Pembelian &
  repeat order** (catat pembelian menjadikan prospek status Deal, nilai
  terpisah dari estimasi nilai deal, pengingat penawaran ulang opsional
  menjadi jadwal follow-up), **Riwayat** (kartu Riwayat aktivitas +
  kartu Riwayat pengiriman WhatsApp khusus pengiriman gateway), dan
  **Lampiran prospek** (upload gambar/PDF maks 5 MB per file dan 20 file
  per prospek ke bucket privat Supabase Storage `lampiran`).
- **CRM** — langsung membuka list CRM; pemilih proyek, toggle
  Daftar/Pipeline, dan tombol Broadcast WA ada di header.
  Pemilih proyek (Semua proyek / proyek tertentu / Tanpa proyek)
  langsung mengubah
  cakupan list: tampilan Daftar (tabel prospek, status dropdown,
  catatan inline, chip filter
  status/follow-up) dan Pipeline kanban dengan drag-and-drop. Tahapan
  funnel bisa diedit per akun lewat tombol **Edit funnel** di mode
  Pipeline (rename, urutkan, tambah/hapus tahap — funnel pendek maupun
  panjang, 2–12 tahap; bawaan Belum dihubungi → Dihubungi → Tertarik →
  Negosiasi → Deal → Tidak lanjut). Satu tahap ditandai Closing/Deal,
  tahap Gagal opsional; lead di tahap terhapus dipindahkan ke tahap
  pilihan. Tahapan tersimpan di tabel `crm_stages` Supabase
  (`supabase/migration-crm-stages.sql` untuk database lama).
  Tombol **Broadcast WA** membuka popup kirim pesan template ke
  prospek CRM proyek terpilih (atau semua proyek; maksimal 50 penerima, bawaan hanya yang
  WA-nya aktif, jeda antar pesan) lewat Edge Function
  `broadcast-whatsapp` dan gateway yang sama dengan Cek WhatsApp;
  panduan + peringatan risikonya di
  [`docs/BROADCAST-SETUP.md`](docs/BROADCAST-SETUP.md).
- **Template WhatsApp** — 3 template awal (Perkenalan izin-dulu, Penawaran
  singkat, Follow-up); tombol **+ Tambah template** membuat template baru
  (nama unik + isi pesan), tiap template bisa diedit dan dihapus
  (konfirmasi dua langkah), semuanya tersinkron ke database; variabel `{{nama_bisnis}}`,
  `{{kota}}`, `{{kategori}}`, `{{nama_proyek}}` terisi otomatis. Kirim satu-satu dari detail
  prospek lewat `wa.me`; status dan riwayat tercatat otomatis. Broadcast
  per proyek terpilih (atau semua proyek) tersedia di menu CRM dengan rem pengiriman (lihat di atas).
- **Aktivitas** — daftar follow-up terjadwal, yang terlambat/hari ini
  ditandai, bisa ditandai selesai.
- **Laporan** — funnel mengikuti tahapan akun (Masuk CRM → tiap tahap
  progres → Closing),
  total nilai deal, tabel hasil per proyek (prospek, masuk CRM,
  dihubungi, closing, nilai deal), dan tabel per wilayah.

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
│   ├── SPESIFIKASI.md      # ringkasan spesifikasi produk
│   ├── WA-CHECK-SETUP.md   # panduan Cek WhatsApp (WuzAPI/Fonnte)
│   └── BROADCAST-SETUP.md  # panduan Broadcast WhatsApp CRM
├── supabase/
│   ├── schema.sql              # skema tabel leads, templates, projects, purchases, attachments + RLS + bucket lampiran
│   ├── migration-projects.sql  # migration fitur proyek untuk database lama
│   ├── migration-max-status-rank.sql  # migration kolom tahap CRM tertinggi
│   ├── migration-wa-status.sql # migration kolom status WhatsApp
│   ├── migration-purchases-attachments.sql # tabel pembelian/lampiran + bucket
│   └── functions/
│       ├── check-whatsapp/index.ts      # Edge Function Cek WhatsApp
│       └── broadcast-whatsapp/index.ts  # Edge Function Broadcast WhatsApp
├── .gitignore              # mengabaikan data lead asli
└── README.md
```

## Catatan penggunaan yang bertanggung jawab

- Hormati preferensi kontak: bila prospek menolak, tandai **Jangan
  dihubungi** dan berhenti menghubunginya.
- Beri jeda antar pesan WhatsApp dan personalisasi pesan — jangan spam.
- Verifikasi data lead (tombol Buka Maps) sebelum menghubungi.
