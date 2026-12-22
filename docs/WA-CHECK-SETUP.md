# Panduan Memasang Cek WhatsApp (WuzAPI atau Fonnte)

Fitur **Cek WhatsApp** di tab Prospek mengecek apakah nomor prospek
terdaftar aktif di WhatsApp. Pengecekannya dilakukan gateway WhatsApp
pilihan Anda lewat Supabase Edge Function `check-whatsapp` — token
gateway hanya disimpan sebagai Edge Function secrets, tidak pernah
terlihat di browser.

Ada **dua jalur**, hasil dan tampilannya di aplikasi sama persis:

| | A. WuzAPI (self-host) | B. Fonnte (hosted) |
|---|---|---|
| Server | VPS Anda sendiri, jalan 24 jam | Server Fonnte, **tanpa VPS** |
| Biaya | Sewa VPS (puluhan ribu/bln) | Paket Fonnte per device/bulan |
| Kendali | Penuh, open-source | Tergantung layanan Fonnte |
| Usaha pasang | Lebih banyak (Docker, HTTPS) | Sedikit (daftar + scan QR) |

Gateway self-host seperti WuzAPI **tidak bisa numpang di Vercel**
karena sesi WhatsApp-nya harus hidup terus-menerus; gateway hosted
seperti Fonnte bisa, karena sesinya hidup di server mereka dan
RazoProspek hanya memanggil API-nya.

> ⚠️ **Peringatan risiko (berlaku untuk kedua jalur).** Keduanya gateway
> WhatsApp tidak resmi. Repo WuzAPI sendiri memperingatkan nomor bisa
> kena **blokir/ban** bila dipakai melanggar ketentuan WhatsApp.
>
> - Gunakan **nomor WhatsApp khusus** untuk pengecekan — jangan nomor
>   pribadi atau nomor bisnis utama Anda.
> - Jangan mengecek ribuan nomor sekaligus. Aplikasi sudah membatasi
>   maksimal 50 nomor per klik; tetap beri jeda antar sesi pengecekan.
> - Hasil tidak 100%: nomor dengan pengaturan privasi ketat kadang
>   terbaca tidak aktif padahal aktif.

Sampai salah satu jalur selesai dipasang, tombol Cek WhatsApp di
aplikasi hanya menampilkan pemberitahuan bahwa gateway belum
terhubung — tidak ada yang rusak.

## Gambaran alur

```
Browser (tab Prospek) → Supabase Edge Function "check-whatsapp"
  → gateway pilihan Anda (WuzAPI di VPS / Fonnte)
  → hasil tersimpan ke database (kolom wa_status) → badge di tabel
```

Provider dipilih lewat secret `WA_CHECK_PROVIDER` (`wuzapi` atau
`fonnte`). Bila tidak diisi, terdeteksi otomatis dari secret yang ada:
`FONNTE_TOKEN` → Fonnte; `WUZAPI_URL` + `WUZAPI_TOKEN` → WuzAPI.

---

# Jalur B — Fonnte (tanpa VPS, paling cepat)

1. Daftar di [fonnte.com](https://fonnte.com), pilih paket yang sesuai,
   lalu tambah **device** baru.
2. Hubungkan **nomor WhatsApp khusus** Anda: di dashboard Fonnte buka
   device tersebut dan scan QR-nya lewat WhatsApp di HP
   (**Pengaturan → Perangkat tertaut → Tautkan perangkat**) sampai
   status device **connected**.
3. Salin **token device** dari dashboard Fonnte (menu Device → Token).
   Jangan kirim token ini ke chat mana pun.
4. Simpan di Supabase: **Dashboard → project razoprospek → Edge
   Functions → Secrets**, tambahkan:
   - `WA_CHECK_PROVIDER` = `fonnte`
   - `FONNTE_TOKEN` = token device dari langkah 3
5. Deploy Edge Function (lihat "Deploy Edge Function" di bawah), lalu
   tes dari aplikasi.

Di balik layar, Edge Function memanggil
`POST https://api.fonnte.com/validate` dengan header
`Authorization: <token>` dan form `target` berisi nomor dipisah koma
(maksimal 500; aplikasi membatasi 50 sekali klik).

---

# Jalur A — WuzAPI (self-host di VPS)

Yang perlu Anda siapkan: **satu VPS kecil** (1 CPU / 1–2 GB RAM cukup),
**satu domain/subdomain** untuk HTTPS (mis. `wa.domainanda.com`), dan
**satu nomor WhatsApp khusus**.

## Langkah A1 — Sewa VPS dan pasang Docker

1. Sewa VPS Ubuntu 24.04 dari penyedia mana pun, lalu login SSH.
2. Pasang Docker:

   ```bash
   curl -fsSL https://get.docker.com | sh
   ```

3. Arahkan DNS domain Anda: buat record **A** untuk subdomain
   (mis. `wa`) ke alamat IP VPS. Tunggu sampai menyebar.

## Langkah A2 — Jalankan WuzAPI

```bash
git clone https://github.com/asternic/wuzapi.git
cd wuzapi
cp .env.sample .env
```

Edit file `.env`, ganti minimal nilai berikut dengan nilai acak kuat
(buat dengan `openssl rand -hex 24`):

```ini
WUZAPI_ADMIN_TOKEN=<token-admin-acak-kuat>
WUZAPI_GLOBAL_ENCRYPTION_KEY=<tepat-32-karakter>
DB_PASSWORD=<password-database-acak-kuat>
TZ=Asia/Jakarta
```

Lalu edit `docker-compose.yml` demi keamanan (port Docker tidak
terlindungi firewall biasa, jadi ikat ke localhost dan tutup port
RabbitMQ dari internet):

- Pada service `wuzapi-server`, ubah ports menjadi
  `- "127.0.0.1:${WUZAPI_PORT:-8080}:8080"`.
- Pada service `rabbitmq`, **hapus** bagian `ports:` seluruhnya.

Jalankan:

```bash
docker compose up -d --build
docker compose ps
curl -s http://localhost:8080/session/status -H 'Token: apapun'
```

Perintah terakhir wajar membalas error token — artinya server hidup.

## Langkah A3 — HTTPS dengan Caddy

Token WuzAPI dikirim sebagai header, jadi **wajib HTTPS** — jangan
memakai `http://IP-VPS:8080` langsung. Cara termudah memakai
[Caddy](https://caddyserver.com) yang mengurus sertifikat otomatis:

```bash
sudo apt install -y caddy
```

Isi `/etc/caddy/Caddyfile`:

```
wa.domainanda.com {
    reverse_proxy 127.0.0.1:8080
}
```

```bash
sudo systemctl restart caddy
```

Buka `https://wa.domainanda.com/session/status` dari browser — balasan
JSON error token berarti HTTPS dan proxy sudah jalan.

## Langkah A4 — Buat user WuzAPI dan hubungkan nomor khusus

Ganti `ADMIN_TOKEN` dengan `WUZAPI_ADMIN_TOKEN` dari `.env`, dan
`TOKEN_USER` dengan token acak baru (mis. hasil `openssl rand -hex 24`).
Token user inilah yang nanti disimpan di Supabase.

```bash
# Buat user
curl -s -X POST https://wa.domainanda.com/admin/users \
  -H 'Authorization: ADMIN_TOKEN' -H 'Content-Type: application/json' \
  --data '{"name":"razoprospek","token":"TOKEN_USER"}'

# Mulai sesi (memicu pembuatan QR)
curl -s -X POST https://wa.domainanda.com/session/connect \
  -H 'Token: TOKEN_USER' -H 'Content-Type: application/json' \
  --data '{"Subscribe":["Message"],"Immediate":true}'

# Ambil QR (balasan berisi gambar base64 di data.QRCode)
curl -s https://wa.domainanda.com/session/qr -H 'Token: TOKEN_USER'
```

Simpan nilai `QRCode` dari balasan terakhir sebagai gambar: salin teks
base64-nya (setelah `data:image/png;base64,`) ke file, lalu:

```bash
base64 -d qr.txt > qr.png
```

Unduh `qr.png` ke komputer Anda dan scan dengan WhatsApp nomor khusus:
**Pengaturan → Perangkat tertaut → Tautkan perangkat**. QR cepat
kedaluwarsa — bila gagal, ulangi perintah `session/connect` lalu
`session/qr` dan scan segera.

Cek status sampai `loggedIn: true`:

```bash
curl -s https://wa.domainanda.com/session/status -H 'Token: TOKEN_USER'
```

Tes pengecekan nomor (pakai nomor Anda sendiri dulu):

```bash
curl -s -X POST https://wa.domainanda.com/user/check \
  -H 'Token: TOKEN_USER' -H 'Content-Type: application/json' \
  --data '{"Phone":["6281234567890"]}'
```

Balasan berisi `IsInWhatsapp: true/false` per nomor.

## Langkah A5 — Simpan secrets di Supabase

1. Buka [Supabase Dashboard](https://supabase.com/dashboard) → project
   **razoprospek** → **Edge Functions** → **Secrets**.
2. Tambahkan (jangan kirim nilainya ke chat mana pun):
   - `WA_CHECK_PROVIDER` = `wuzapi`
   - `WUZAPI_URL` = `https://wa.domainanda.com`
   - `WUZAPI_TOKEN` = token user dari Langkah A4 (`TOKEN_USER`)

---

# Deploy Edge Function `check-whatsapp` (kedua jalur)

Kode fungsinya sudah ada di repo ini:
`supabase/functions/check-whatsapp/index.ts`.

**Cara dashboard (tanpa CLI):** Edge Functions → **Deploy a new
function** → nama persis `check-whatsapp` → tempel seluruh isi file
`index.ts` → Deploy. Biarkan verifikasi JWT menyala (default).

**Cara CLI** (bila Anda memakai Supabase CLI):

```bash
supabase link --project-ref zcgdtrfduxtubatcpcsz
supabase functions deploy check-whatsapp
# Jalur Fonnte:
supabase secrets set WA_CHECK_PROVIDER=fonnte FONNTE_TOKEN=TOKEN_DEVICE
# Jalur WuzAPI:
supabase secrets set WA_CHECK_PROVIDER=wuzapi \
  WUZAPI_URL=https://wa.domainanda.com WUZAPI_TOKEN=TOKEN_USER
```

# Tes dari aplikasi

1. Login ke RazoProspek, buka tab **Prospek**.
2. Pilih beberapa prospek (centang) atau biarkan tanpa pilihan untuk
   mengecek prospek tampil yang belum dicek, lalu klik **Cek WhatsApp**.
3. Badge **WA aktif** / **WA tidak aktif** muncul di kolom nomor, filter
   status WA dan hitungan "WA aktif" di subtitle langsung berfungsi.

# Bila bermasalah

- **"Gateway WhatsApp belum terhubung"** di aplikasi → secrets provider
  belum tersimpan di Supabase, atau Edge Function belum di-deploy.
- **"Gateway WhatsApp tidak bisa dihubungi atau sesi/device belum
  terhubung"** →
  - Fonnte: cek status device di dashboard Fonnte harus **connected**;
    bila terputus, scan QR ulang.
  - WuzAPI: cek `docker compose ps` di VPS, status sesi
    (`/session/status` harus `loggedIn: true`), dan HTTPS domain Anda.
    Sesi bisa terputus bila nomor dikeluarkan dari Perangkat tertaut —
    ulangi Langkah A4 bagian connect + QR.
- **Nomor pengecek kena pembatasan** → berhenti mengecek beberapa
  hari, kurangi volume, dan jangan memakai nomor itu untuk broadcast.
