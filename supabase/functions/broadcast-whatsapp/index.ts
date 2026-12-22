// RazoProspek — Edge Function "broadcast-whatsapp".
//
// Mengirim pesan broadcast WhatsApp ke prospek CRM pilihan pengguna,
// lewat gateway yang sama dengan Cek WhatsApp:
//   A) Fonnte hosted (https://fonnte.com) — tanpa VPS.
//   B) WuzAPI self-host di VPS sendiri (https://github.com/asternic/wuzapi).
// Panduan pemasangan + secrets: docs/BROADCAST-SETUP.md.
// Provider dipilih lewat secret WA_CHECK_PROVIDER ("fonnte" | "wuzapi");
// bila tidak diisi, terdeteksi otomatis dari secret yang tersedia
// (FONNTE_TOKEN -> fonnte; WUZAPI_URL + WUZAPI_TOKEN -> wuzapi) —
// secret yang sama persis dengan Edge Function check-whatsapp.
//
// Kontrak Fonnte (docs.fonnte.com/api-send-message, diverifikasi
// 2026-12-22):
//   POST https://api.fonnte.com/send
//   Header: Authorization: <token device> (tanpa Bearer)
//   Form:   target=08123456789&message=<teks>&countryCode=62
//           &connectOnly=true
//   Balas sukses: {"detail":"success! message in queue","id":[...],
//                  "process":"pending","status":true,"target":[...]}
//   Balas gagal:  {"reason":"token invalid"|"insufficient quota"|...,
//                  "status":false}
//   "status":true berarti pesan diterima antrean gateway untuk
//   dikirim dari nomor pengguna, bukan jaminan sudah terkirim.
//
// Kontrak WuzAPI (API.md repo asternic/wuzapi, "Send Text Message"):
//   POST {WUZAPI_URL}/chat/send/text
//   Header: Token: <token user WuzAPI>, Content-Type: application/json
//   Body:   {"Phone":"6281234567890","Body":"<teks>"}
//   Balas:  {"code":200,"success":true,"data":{...}}
//
// Keamanan & rem pengiriman:
// - Pemanggil wajib login (JWT Supabase diverifikasi ke /auth/v1/user).
// - Penerima diambil dari database milik pemanggil sendiri; nomor,
//   status CRM, dan preferensi kontak dari body request tidak
//   dipercaya. Yang berpreferensi "Jangan dihubungi", belum masuk CRM,
//   atau nomornya bukan HP valid selalu dilewati (skipped).
// - Maksimal 50 penerima per panggilan (frontend mengirim per
//   kelompok 10 agar progres terlihat), jeda 4 detik antar pesan.
// - Token gateway hanya hidup di Edge Function secrets.
// - Setelah gateway menerima pesan: riwayat kontak ditambah, dan
//   bila diminta, status tahap pertama funnel menjadi tahap kedua
//   (tahapan dibaca dari tabel crm_stages milik pemanggil; bawaan
//   "Belum dihubungi" -> "Dihubungi" bila funnel belum diedit).

const MAX_BATCH = 50;
const SEND_DELAY_MS = 4000;
const MAX_MESSAGE_CHARS = 10000;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

// Nomor tersimpan ternormalisasi bentuk 08...; gateway butuh format
// internasional tanpa plus untuk WuzAPI: 628...
export function toWhatsappNumber(raw: string): string {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  else if (digits.startsWith("8")) digits = "62" + digits;
  return /^628\d{7,11}$/.test(digits) ? digits : "";
}

type Deps = {
  env: Record<string, string | undefined>;
  fetchFn: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => Date;
};

type SendItem = { clientId: string; message: string };
type Result = {
  client_id: string;
  ok: boolean;
  status: "accepted" | "failed" | "skipped";
  reason?: string;
};

export async function handleBroadcast(req: Request, deps: Deps): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return jsonResponse(405, { error: "method_not_allowed" });
  }
  const { env, fetchFn, sleep, now } = deps;
  const supabaseUrl = (env.SUPABASE_URL || "").replace(/\/+$/, "");
  const anonKey = env.SUPABASE_ANON_KEY || "";
  const authHeader = req.headers.get("Authorization") || "";
  if (!supabaseUrl || !anonKey) {
    return jsonResponse(500, { error: "supabase_not_configured" });
  }
  if (!/^Bearer\s+\S+/i.test(authHeader)) {
    return jsonResponse(401, { error: "unauthorized" });
  }

  // 1) Verifikasi JWT pemanggil.
  let userId = "";
  try {
    const userRes = await fetchFn(supabaseUrl + "/auth/v1/user", {
      headers: { apikey: anonKey, Authorization: authHeader },
    });
    if (!userRes.ok) return jsonResponse(401, { error: "unauthorized" });
    const user = await userRes.json();
    userId = String(user?.id || "");
  } catch (_e) {
    return jsonResponse(502, { error: "auth_unreachable" });
  }
  if (!userId) return jsonResponse(401, { error: "unauthorized" });

  // 2) Tentukan provider gateway; belum dipasang -> beri tahu frontend.
  const wuzapiUrl = (env.WUZAPI_URL || "").replace(/\/+$/, "");
  const wuzapiToken = env.WUZAPI_TOKEN || "";
  const fonnteToken = env.FONNTE_TOKEN || "";
  let provider = String(env.WA_CHECK_PROVIDER || "").trim().toLowerCase();
  if (!provider) {
    provider = fonnteToken ? "fonnte" : (wuzapiUrl && wuzapiToken) ? "wuzapi" : "";
  }
  const configured = provider === "fonnte"
    ? !!fonnteToken
    : provider === "wuzapi"
      ? !!(wuzapiUrl && wuzapiToken)
      : false;
  if (!configured) {
    return jsonResponse(503, { error: "broadcast_not_configured" });
  }

  // 3) Baca daftar penerima + pesan per penerima (dibatasi).
  let items: SendItem[] = [];
  let updateStatus = true;
  let templateName = "Broadcast";
  try {
    const body = await req.json();
    updateStatus = body?.update_status !== false;
    templateName = String(body?.template_name || "Broadcast").slice(0, 80);
    const raw = Array.isArray(body?.items) ? body.items : [];
    const seen = new Set<string>();
    for (const it of raw) {
      const clientId = String(it?.client_id || "");
      const message = String(it?.message || "").trim().slice(0, MAX_MESSAGE_CHARS);
      if (!clientId || !message || seen.has(clientId)) continue;
      seen.add(clientId);
      items.push({ clientId, message });
      if (items.length >= MAX_BATCH) break;
    }
  } catch (_e) {
    return jsonResponse(400, { error: "invalid_json" });
  }
  if (!items.length) {
    return jsonResponse(400, { error: "no_recipients" });
  }

  const restHeaders = {
    apikey: anonKey,
    Authorization: authHeader,
    "Content-Type": "application/json",
  };

  // Tahapan funnel pemanggil dari database (bukan body request).
  let firstStage = "Belum dihubungi";
  let nextStage = "Dihubungi";
  try {
    const stageUrl = supabaseUrl + "/rest/v1/crm_stages?select=nama,urutan" +
      "&owner_id=eq." + encodeURIComponent(userId) + "&order=urutan.asc";
    const stageRes = await fetchFn(stageUrl, { headers: restHeaders });
    if (stageRes.ok) {
      const stageRows = await stageRes.json();
      const names = (Array.isArray(stageRows) ? stageRows : [])
        .map((r: Record<string, unknown>) => String(r.nama || "").trim())
        .filter(Boolean);
      if (names.length >= 2) { firstStage = names[0]; nextStage = names[1]; }
    }
  } catch (_e) { /* tabel belum termigrasi: pakai bawaan */ }

  // 4) Ambil lead milik pemanggil dari database (RLS + filter owner).
  //    Nomor/status/preferensi dicek dari database, bukan body request.
  const inList = items.map((i) => '"' + i.clientId.replace(/"/g, "") + '"').join(",");
  let rows: Array<Record<string, unknown>> = [];
  try {
    const url = supabaseUrl + "/rest/v1/leads?select=client_id,nama,telepon," +
      "telepon_normalized,in_crm,status,preferensi,max_status_rank,riwayat" +
      "&owner_id=eq." + encodeURIComponent(userId) +
      "&client_id=in.(" + encodeURIComponent(inList) + ")";
    const res = await fetchFn(url, { headers: restHeaders });
    if (!res.ok) return jsonResponse(502, { error: "database_error", status: res.status });
    rows = await res.json();
  } catch (_e) {
    return jsonResponse(502, { error: "database_unreachable" });
  }
  const rowById = new Map(rows.map((r) => [String(r.client_id || ""), r]));

  // 4b) Penanda "Jangan dihubungi" berlaku juga untuk nomor yang sama
  //     di proyek lain: ambil semua nomor ternormalisasi milik pemanggil
  //     yang berpenanda itu, penerima bernomor sama ikut dilewati.
  const janganNumbers = new Set<string>();
  try {
    const url = supabaseUrl + "/rest/v1/leads?select=telepon_normalized" +
      "&owner_id=eq." + encodeURIComponent(userId) +
      "&preferensi=eq." + encodeURIComponent("Jangan dihubungi");
    const res = await fetchFn(url, { headers: restHeaders });
    if (res.ok) {
      const janganRows = await res.json();
      for (const r of janganRows) {
        const n = String(r.telepon_normalized || "").replace(/\D/g, "");
        if (n) janganNumbers.add(n.startsWith("62") ? "0" + n.slice(2) : n);
      }
    }
  } catch (_e) { /* pengecekan per-baris di bawah tetap berjalan */ }

  // 5) Kirim satu-satu dengan jeda; catat hasil per penerima.
  const results: Result[] = [];
  let sentSoFar = 0;
  for (const item of items) {
    const row = rowById.get(item.clientId);
    if (!row) {
      results.push({ client_id: item.clientId, ok: false, status: "skipped",
        reason: "Prospek tidak ditemukan di akun Anda." });
      continue;
    }
    if (row.in_crm !== true) {
      results.push({ client_id: item.clientId, ok: false, status: "skipped",
        reason: "Prospek belum masuk CRM." });
      continue;
    }
    const normalized = String(row.telepon_normalized || "").replace(/\D/g, "");
    const normalizedLocal = normalized.startsWith("62")
      ? "0" + normalized.slice(2) : normalized;
    if (String(row.preferensi || "") === "Jangan dihubungi" ||
        (normalizedLocal && janganNumbers.has(normalizedLocal))) {
      results.push({ client_id: item.clientId, ok: false, status: "skipped",
        reason: "Preferensi kontak: Jangan dihubungi." });
      continue;
    }
    const phone = toWhatsappNumber(String(row.telepon_normalized || row.telepon || ""));
    if (!phone) {
      results.push({ client_id: item.clientId, ok: false, status: "skipped",
        reason: "Nomor bukan HP valid." });
      continue;
    }
    if (sentSoFar > 0) await sleep(SEND_DELAY_MS);
    sentSoFar++;

    let accepted = false;
    let reason = "";
    try {
      if (provider === "fonnte") {
        const res = await fetchFn("https://api.fonnte.com/send", {
          method: "POST",
          headers: {
            Authorization: fonnteToken,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            target: "0" + phone.slice(2),
            message: item.message,
            countryCode: "62",
            connectOnly: "true",
          }).toString(),
          signal: AbortSignal.timeout(30000),
        });
        let payload: Record<string, unknown> | null = null;
        try { payload = await res.json(); } catch (_e) { /* di bawah */ }
        const status = payload?.status ?? payload?.Status;
        if (res.ok && status === true) accepted = true;
        else reason = String(payload?.reason || ("HTTP " + res.status)).slice(0, 160);
      } else {
        const res = await fetchFn(wuzapiUrl + "/chat/send/text", {
          method: "POST",
          headers: { "Content-Type": "application/json", Token: wuzapiToken },
          body: JSON.stringify({ Phone: phone, Body: item.message }),
          signal: AbortSignal.timeout(30000),
        });
        let payload: Record<string, unknown> | null = null;
        try { payload = await res.json(); } catch (_e) { /* di bawah */ }
        if (res.ok && payload?.success === true) accepted = true;
        else {
          reason = String(payload?.error || payload?.message ||
            ("HTTP " + res.status)).slice(0, 160);
        }
      }
    } catch (_e) {
      reason = "Gateway tidak terjangkau (koneksi gagal atau timeout).";
    }

    if (!accepted) {
      results.push({ client_id: item.clientId, ok: false, status: "failed", reason });
      continue;
    }

    // 6) Gateway menerima: tambah riwayat + naikkan status bila diminta.
    const sentAt = now().toISOString();
    const riwayat = Array.isArray(row.riwayat) ? [...row.riwayat] : [];
    riwayat.push({
      tanggal: sentAt,
      catatan: 'Pesan broadcast WhatsApp template "' + templateName +
        '" diterima gateway.',
    });
    const patch: Record<string, unknown> = { riwayat, updated_at: sentAt };
    if (updateStatus && String(row.status || "") === firstStage) {
      patch.status = nextStage;
    }
    patch.max_status_rank = Math.max(Number(row.max_status_rank) || 0, 1);
    let dbNote = "";
    try {
      const url = supabaseUrl + "/rest/v1/leads?owner_id=eq." +
        encodeURIComponent(userId) + "&client_id=eq." +
        encodeURIComponent(item.clientId);
      const res = await fetchFn(url, {
        method: "PATCH",
        headers: { ...restHeaders, Prefer: "return=minimal" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) dbNote = "Pesan diterima gateway, tetapi status/riwayat gagal disimpan (HTTP " + res.status + ").";
    } catch (_e) {
      dbNote = "Pesan diterima gateway, tetapi status/riwayat gagal disimpan (database tidak terjangkau).";
    }
    results.push({ client_id: item.clientId, ok: true, status: "accepted",
      ...(dbNote ? { reason: dbNote } : {}) });
  }

  return jsonResponse(200, {
    provider,
    results,
    sent: results.filter((r) => r.ok).length,
    failed: results.filter((r) => r.status === "failed").length,
    skipped: results.filter((r) => r.status === "skipped").length,
  });
}

// @ts-ignore Deno hanya ada saat berjalan sebagai Supabase Edge Function.
if (typeof Deno !== "undefined") {
  // @ts-ignore lihat di atas.
  Deno.serve((req: Request) =>
    handleBroadcast(req, {
      // @ts-ignore lihat di atas.
      env: Deno.env.toObject(),
      fetchFn: fetch,
      sleep: (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
      now: () => new Date(),
    }));
}
