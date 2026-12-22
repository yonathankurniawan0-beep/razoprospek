# Panduan Memasang Broadcast WhatsApp (Fonnte atau WuzAPI)

Fitur **Broadcast WhatsApp** di menu CRM mengirim pesan template ke
prospek CRM satu proyek (maksimal **50 penerima** sekali broadcast),
lewat gateway WhatsApp yang sama dengan Cek WhatsApp. Pengiriman
dilakukan Supabase Edge Function `broadcast-whatsapp` — token gateway
hanya disimpan sebagai Edge Function secrets, tidak pernah terlihat
di browser.

Kalau Cek WhatsApp sudah jalan (Fonnte terhubung atau WuzAPI di VPS),
secret-nya **sudah terpasang** dan tidak perlu diisi ulang:
`WA_CHECK_PROVIDER` (`fonnte`/`wuzapi`), `FONNTE_TOKEN`, atau
`WUZAPI_URL` + `WUZAPI_TOKEN`. Satu-satunya langkah tambahan adalah
men-deploy Edge Function barunya (di bawah). Kalau gateway belum
pernah dipasang sama sekali, ikuti dulu panduan
[WA-CHECK-SETUP.md](WA-CHECK-SETUP.md) sampai device terhubung dan
secret tersimpan, lalu lanjut ke sini.

> ⚠️ **Peringatan risiko.** Fonnte dan WuzAPI adalah gateway WhatsApp
> tidak resmi. Mengirim pesan massal — apalagi ke nomor yang belum
> pernah berinteraksi dengan Anda — adalah pemicu utama nomor
> **dibatasi atau diblokir** WhatsApp.
>
> - Gunakan **nomor WhatsApp khusus**, jangan nomor pribadi/bisnis utama.
> - Aplikasi sudah memberi rem: maksimal 50 penerima sekali broadcast,
>   jeda 4 detik antar pesan, penerima bawaan hanya yang WA-nya
>   terbukti aktif (hasil Cek WhatsApp), dan prospek berpreferensi
>   "Jangan dihubungi" selalu dikeluarkan. Tetap beri jeda antar sesi
>   broadcast dan jangan mengulang ke daftar yang sama berkali-kali.
> - "Diterima gateway" berarti pesan masuk antrean gateway untuk
>   dikirim dari nomor Anda, bukan jaminan sudah sampai ke penerima.
> - Kuota paket gateway ikut terpakai per pesan terkirim (mis. paket
>   Free Fonnte 1.000 pesan/bulan).

Sampai Edge Function-nya di-deploy, tombol Broadcast WhatsApp tetap
bisa dibuka untuk melihat popup dan daftar penerima, tetapi saat
mengirim akan muncul pemberitahuan bahwa fiturnya belum terpasang —
tidak ada pesan yang terkirim.

## Deploy Edge Function `broadcast-whatsapp`

### Lewat dashboard Supabase (tanpa CLI)

1. Buka [Supabase Dashboard](https://supabase.com/dashboard) → project
   **razoprospek** → menu **Edge Functions**.
2. Klik **Deploy a new function** → **Via Editor**.
3. Nama function isi persis: `broadcast-whatsapp`
4. Hapus kode contoh di editor, lalu tempel seluruh isi file
   `supabase/functions/broadcast-whatsapp/index.ts` dari repo ini.
5. Opsi **Verify JWT** biarkan menyala (default).
6. Klik **Deploy function**, tunggu sampai berhasil.

### Lewat Supabase CLI (alternatif)

```bash
supabase functions deploy broadcast-whatsapp
```

(dijalankan dari folder repo ini, setelah `supabase link` ke project
razoprospek.)

## Cara memakai

1. Login ke RazoProspek, buka menu **CRM**, pilih proyek.
2. Klik **Broadcast WhatsApp** di kanan atas.
3. Pilih template, periksa/sunting isi pesan. Variabel
   `{{nama_bisnis}}`, `{{nama_projek}}`, `{{kota}}`, dan
   `{{kategori}}` otomatis diganti per penerima.
4. Klik **Lanjut: periksa penerima**. Secara bawaan hanya prospek
   berstatus **WA aktif** yang terpilih; yang *WA tidak aktif* /
   *Belum dicek* bisa disertakan manual dengan risiko gagal kirim.
   Prospek "Jangan dihubungi" dan tanpa nomor HP valid selalu
   dikeluarkan.
5. Klik **Kirim ke N penerima** dan tunggu sampai selesai — jangan
   tutup popup-nya. Hasil per penerima (diterima gateway / gagal +
   alasannya) ditampilkan di popup yang sama; status prospek
   "Belum dihubungi" menjadi "Dihubungi" dan riwayat kontak tercatat
   untuk yang berhasil (bila checkbox-nya dicentang).

## Di balik layar

```
Browser (menu CRM) → Supabase Edge Function "broadcast-whatsapp"
  → Fonnte: POST https://api.fonnte.com/send
    (Authorization: token device, form target/message/countryCode)
  → atau WuzAPI: POST {WUZAPI_URL}/chat/send/text
    (header Token, body {"Phone":"628...","Body":"..."})
  → status + riwayat prospek diperbarui di database
```

Backend tidak mempercaya nomor dari browser: penerima, nomor, status
CRM, dan preferensi kontak selalu dibaca ulang dari database milik
pengguna yang login.
