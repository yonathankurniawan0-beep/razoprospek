// RazoProspek — Edge Function "check-whatsapp".
//
// Mengecek apakah nomor telepon prospek terdaftar aktif di WhatsApp,
// lewat salah satu gateway pilihan pengguna:
//   A) WuzAPI self-host di VPS sendiri (https://github.com/asternic/wuzapi)
//   B) Fonnte hosted (https://fonnte.com) — sesi WhatsApp hidup di server
//      Fonnte, jadi tidak butuh VPS sama sekali.
// Panduan pemasangan + secrets: docs/WA-CHECK-SETUP.md.
//
// Provider dipilih lewat secret WA_CHECK_PROVIDER ("wuzapi" | "fonnte").
// Bila tidak diisi, terdeteksi otomatis dari secret yang tersedia:
// FONNTE_TOKEN -> fonnte; WUZAPI_URL + WUZAPI_TOKEN -> wuzapi.
//
// Kontrak WuzAPI (API.md repo asternic/wuzapi, bagian "Checks Users"):
//   POST {WUZAPI_URL}/user/check
//   Header: Token: <token user WuzAPI>, Content-Type: application/json
//   Body:   {"Phone":["6281234567890", ...]}
//   Balas:  {"code":200,"success":true,"data":{"Users":[
//             {"IsInWhatsapp":true,"JID":"628...@s.whatsapp.net",
//              "Query":"628...","VerifiedName":"..."}]}}
//
// Keamanan:
// - Pemanggil wajib login (JWT Supabase diverifikasi ke /auth/v1/user).
// - Nomor yang dicek diambil dari database (telepon_normalized) milik
//   pemanggil sendiri — nomor dari body request tidak dipercaya.
// - Token gateway hanya hidup di Edge Function secrets, tidak pernah
//   sampai ke browser.
// - Maksimal 50 lead per panggilan, dikirim ke WuzAPI per 10 nomor
//   dengan jeda, supaya ritme pengecekan tidak agresif.

const MAX_BATCH = 50;
const WUZAPI_CHUNK = 10;
const CHUNK_DELAY_MS = 700;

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

// Nomor tersimpan ternormalisasi bentuk 08..., WuzAPI butuh format
// internasional tanpa plus: 628...
export function toWhatsappNumber(raw: string): string {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  else if (digits.startsWith("8")) digits = "62" + digits;
  return /^628\d{7,11}$/.test(digits) ? digits : "";
}

// Petakan balasan WuzAPI -> Map nomor -> boolean aktif.
export function parseWuzapiUsers(payload: unknown): Map<string, boolean> {
  const out = new Map<string, boolean>();
  const users = (payload as { data?: { Users?: unknown } } | null)?.data?.Users;
  if (!Array.isArray(users)) return out;
  for (const u of users as Array<Record<string, unknown>>) {
    const query = String(u?.Query || "").replace(/\D/g, "");
    if (!query) continue;
    out.set(query, u?.IsInWhatsapp === true || u?.isInWhatsapp === true);
  }
  return out;
}

// Kontrak Fonnte (docs.fonnte.com/api-validate-number):
//   POST https://api.fonnte.com/validate
//   Header: Authorization: <token device Fonnte>
//   Form:   target=08123456789,08987654321&countryCode=62  (maks 500)
//   Balas:  {"registered":[...],"not_registered":[...],"status":true}
//           gagal: {"reason":"...","status":false}
// Petakan balasan Fonnte -> Map nomor 62... -> boolean aktif.
export function parseFonnte(payload: unknown): Map<string, boolean> {
  const out = new Map<string, boolean>();
  const p = payload as { registered?: unknown; not_registered?: unknown } | null;
  const add = (list: unknown, active: boolean) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      const phone = toWhatsappNumber(String(item || ""));
      if (phone) out.set(phone, active);
    }
  };
  add(p?.registered, true);
  add(p?.not_registered, false);
  return out;
}

type Deps = {
  env: Record<string, string | undefined>;
  fetchFn: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => Date;
};

export async function handleCheck(req: Request, deps: Deps): Promise<Response> {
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
    return jsonResponse(503, { error: "wa_check_not_configured" });
  }

  // 3) Baca daftar lead yang diminta (dibatasi).
  let clientIds: string[] = [];
  try {
    const body = await req.json();
    const raw = Array.isArray(body?.client_ids)
      ? body.client_ids
      : Array.isArray(body?.leads)
        ? body.leads.map((l: { client_id?: unknown }) => l?.client_id)
        : [];
    clientIds = [...new Set(raw.map((x: unknown) => String(x || "")).filter(Boolean))]
      .slice(0, MAX_BATCH);
  } catch (_e) {
    return jsonResponse(400, { error: "invalid_json" });
  }
  if (!clientIds.length) {
    return jsonResponse(400, { error: "no_leads" });
  }

  const restHeaders = {
    apikey: anonKey,
    Authorization: authHeader,
    "Content-Type": "application/json",
  };

  // 4) Ambil lead milik pemanggil dari database (RLS + filter owner).
  //    Nomor dicek dari database, bukan dari body request.
  const inList = clientIds.map((id) => '"' + id.replace(/"/g, "") + '"').join(",");
  let rows: Array<Record<string, unknown>> = [];
  try {
    const url = supabaseUrl + "/rest/v1/leads?select=client_id,telepon,telepon_normalized" +
      "&owner_id=eq." + encodeURIComponent(userId) +
      "&client_id=in.(" + encodeURIComponent(inList) + ")";
    const res = await fetchFn(url, { headers: restHeaders });
    if (!res.ok) return jsonResponse(502, { error: "database_error", status: res.status });
    rows = await res.json();
  } catch (_e) {
    return jsonResponse(502, { error: "database_unreachable" });
  }

  const targets = rows
    .map((r) => ({
      clientId: String(r.client_id || ""),
      phone: toWhatsappNumber(String(r.telepon_normalized || r.telepon || "")),
    }))
    .filter((t) => t.clientId && t.phone);
  if (!targets.length) {
    return jsonResponse(200, { results: [], checked: 0, active: 0, inactive: 0 });
  }

  // 5) Tanyakan ke gateway terpilih.
  const activeByPhone = new Map<string, boolean>();
  if (provider === "fonnte") {
    // Satu panggilan untuk seluruh batch (Fonnte maks 500; kita maks 50).
    // Nomor dikirim format 08... dengan countryCode 62 sesuai contoh docs.
    let res: Response;
    try {
      res = await fetchFn("https://api.fonnte.com/validate", {
        method: "POST",
        headers: {
          Authorization: fonnteToken,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          target: targets.map((t) => "0" + t.phone.slice(2)).join(","),
          countryCode: "62",
        }).toString(),
        signal: AbortSignal.timeout(30000),
      });
    } catch (_e) {
      return jsonResponse(502, { error: "wa_check_unreachable", provider });
    }
    let payload: unknown = null;
    try { payload = await res.json(); } catch (_e) { /* ditangani di bawah */ }
    const status = (payload as { status?: unknown } | null)?.status;
    if (!res.ok || status === false) {
      const reason = String((payload as { reason?: unknown } | null)?.reason || "");
      return jsonResponse(502, {
        error: "wa_check_error", provider, status: res.status,
        reason: reason.slice(0, 120),
      });
    }
    const parsed = parseFonnte(payload);
    if (!parsed.size) {
      return jsonResponse(502, { error: "wa_check_bad_response", provider });
    }
    for (const [phone, active] of parsed) activeByPhone.set(phone, active);
  } else {
    // WuzAPI: per kelompok kecil dengan jeda antar kelompok.
    for (let i = 0; i < targets.length; i += WUZAPI_CHUNK) {
      if (i > 0) await sleep(CHUNK_DELAY_MS);
      const chunk = targets.slice(i, i + WUZAPI_CHUNK);
      let res: Response;
      try {
        res = await fetchFn(wuzapiUrl + "/user/check", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Token: wuzapiToken,
            Authorization: wuzapiToken,
          },
          body: JSON.stringify({ Phone: chunk.map((t) => t.phone) }),
          signal: AbortSignal.timeout(20000),
        });
      } catch (_e) {
        return jsonResponse(502, { error: "wa_check_unreachable", provider });
      }
      if (!res.ok) {
        return jsonResponse(502, { error: "wa_check_error", provider, status: res.status });
      }
      let payload: unknown = null;
      try { payload = await res.json(); } catch (_e) { /* ditangani di bawah */ }
      const parsed = parseWuzapiUsers(payload);
      if (!parsed.size) {
        return jsonResponse(502, { error: "wa_check_bad_response", provider });
      }
      for (const [phone, active] of parsed) activeByPhone.set(phone, active);
    }
  }

  // 6) Simpan hasil ke lead milik pemanggil + kembalikan ke frontend.
  const checkedAt = now().toISOString();
  const results = targets
    .filter((t) => activeByPhone.has(t.phone))
    .map((t) => ({
      client_id: t.clientId,
      phone: t.phone,
      wa_status: activeByPhone.get(t.phone) ? "aktif" : "tidak_aktif",
      wa_checked_at: checkedAt,
    }));
  for (const r of results) {
    const url = supabaseUrl + "/rest/v1/leads?owner_id=eq." +
      encodeURIComponent(userId) + "&client_id=eq." + encodeURIComponent(r.client_id);
    try {
      const res = await fetchFn(url, {
        method: "PATCH",
        headers: { ...restHeaders, Prefer: "return=minimal" },
        body: JSON.stringify({
          wa_status: r.wa_status,
          wa_checked_at: r.wa_checked_at,
          updated_at: checkedAt,
        }),
      });
      if (!res.ok) return jsonResponse(502, { error: "database_error", status: res.status });
    } catch (_e) {
      return jsonResponse(502, { error: "database_unreachable" });
    }
  }

  return jsonResponse(200, {
    provider,
    results,
    checked: results.length,
    active: results.filter((r) => r.wa_status === "aktif").length,
    inactive: results.filter((r) => r.wa_status === "tidak_aktif").length,
  });
}

// @ts-ignore Deno hanya ada saat berjalan sebagai Supabase Edge Function.
if (typeof Deno !== "undefined") {
  // @ts-ignore lihat di atas.
  Deno.serve((req: Request) =>
    handleCheck(req, {
      // @ts-ignore lihat di atas.
      env: Deno.env.toObject(),
      fetchFn: fetch,
      sleep: (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
      now: () => new Date(),
    }));
}
