"use strict";
/* RazoProspek — vanilla JS.
   Aplikasi wajib login: tanpa sesi, app.html mengalihkan ke login.html.
   Setelah login Supabase: database adalah sumber kebenaran tunggal
   (Row Level Security: tiap pengguna hanya mengakses datanya sendiri);
   localStorage hanya cache tampilan akun + antrean sinkron (outbox).
   Data lama dari mode lokal (key tanpa pemilik) hanya dibaca sekali
   sebagai kandidat migrasi ke akun saat pertama masuk, lalu dibersihkan. */

const STORAGE_KEY = "toolsProspekWebsite.v1";
const ACCOUNT_STORAGE_PREFIX = "toolsProspekWebsite.account.";
/* Funnel CRM bisa diedit per akun (pendek/panjang sesuai strategi):
   tahapan tersimpan di state.stages, nama tahap = status lead.
   Satu tahap ditandai Closing/Deal, tahap Gagal (isLost, mis. "Tidak
   lanjut") tidak menaikkan progres funnel. STATUSES selalu cerminan
   urutan state.stages lewat refreshStatuses(). */
const DEFAULT_STAGES = [
  { id: "belum-dihubungi", nama: "Belum dihubungi", isDeal: false, isLost: false },
  { id: "dihubungi", nama: "Dihubungi", isDeal: false, isLost: false },
  { id: "tertarik", nama: "Tertarik", isDeal: false, isLost: false },
  { id: "negosiasi", nama: "Negosiasi", isDeal: false, isLost: false },
  { id: "deal", nama: "Deal", isDeal: true, isLost: false },
  { id: "tidak-lanjut", nama: "Tidak lanjut", isDeal: false, isLost: true },
];
const STAGE_MIN = 2, STAGE_MAX = 12;
let STATUSES = DEFAULT_STAGES.map((x) => x.nama);
let currentStages = JSON.parse(JSON.stringify(DEFAULT_STAGES));
function normalizeStages(raw) {
  const seenId = new Set(), seenNama = new Set();
  let stages = (Array.isArray(raw) ? raw : [])
    .filter((x) => x && String(x.nama || "").trim())
    .map((x, i) => ({
      id: String(x.id || ("tahap-" + (i + 1))).replace(/[^a-zA-Z0-9_-]/g, "-"),
      nama: String(x.nama).trim().slice(0, 60),
      isDeal: !!x.isDeal, isLost: !!x.isLost,
    }))
    .filter((x) => !seenId.has(x.id) && seenId.add(x.id) &&
      !seenNama.has(x.nama.toLowerCase()) && seenNama.add(x.nama.toLowerCase()))
    .slice(0, STAGE_MAX);
  if (stages.length < STAGE_MIN) stages = JSON.parse(JSON.stringify(DEFAULT_STAGES));
  /* Tepat satu Closing dan bukan tahap pertama; tahap pertama tidak
     boleh Gagal; Closing tidak boleh sekaligus Gagal. */
  let dealIdx = stages.findIndex((x) => x.isDeal);
  if (dealIdx <= 0) dealIdx = stages.length - 1;
  stages.forEach((x, i) => {
    x.isDeal = i === dealIdx;
    if (x.isDeal || i === 0) x.isLost = false;
  });
  return stages;
}
function refreshStatuses(stages) {
  currentStages = normalizeStages(stages);
  STATUSES = currentStages.map((x) => x.nama);
  return STATUSES;
}
function stageList() { return currentStages; }
function firstStageName() { return STATUSES[0]; }
function secondStageName() { return STATUSES[1] || STATUSES[0]; }
function dealStageName() {
  const d = stageList().find((x) => x.isDeal);
  return d ? d.nama : STATUSES[STATUSES.length - 1];
}
function isDealStage(nama) { return nama === dealStageName(); }
function isLostStage(nama) {
  const x = stageList().find((s) => s.nama === nama);
  return !!(x && x.isLost);
}
/* Rank progres: tahap Gagal tidak dihitung maju di funnel. */
function progressRank(nama) {
  if (isLostStage(nama)) return -1;
  return STATUSES.indexOf(nama);
}
const CSV_HEADERS = [
  "Skor", "Tier", "Wilayah", "Kota/Kabupaten", "Nama Usaha", "Kategori", "Alamat",
  "Telepon", "Link WA", "Jam Operasional Tercantum",
  "Muncul di Pencarian", "Listing dengan Telepon Sama", "Alasan Skor",
  "Cek di Google Maps", "Latitude", "Longitude", "Place ID",
];

/* Template CSV untuk pengguna: hanya kolom yang ditampilkan di tab
   Prospek (nama+kategori/kota/alamat, proyek, telepon, maps),
   header ramah (parser menerima alias ini) + 2 baris contoh fiktif.
   Diunduh dari modal Import CSV / empty state. CSV lama dengan kolom
   lain (Tier/Rating/Jumlah Ulasan/Skor/dll.) tetap diterima parser. */
const TEMPLATE_CSV_HEADERS = [
  "Nama Bisnis", "Kategori", "Kota", "Alamat", "Proyek",
  "Nomor Telepon", "Google Maps",
];
const TEMPLATE_CSV_ROWS = [
  ["CV Contoh Interior", "interior designer", "Depok",
    "Jl. Contoh Raya No. 1", "Contoh Proyek", "0812-3456-7890",
    "https://www.google.com/maps/search/?api=1&query=CV+Contoh+Interior+Depok"],
  ["Studio Contoh Renovasi", "jasa renovasi", "Bekasi",
    "Jl. Contoh Indah No. 2", "Contoh Proyek", "62813-9876-5432",
    "https://www.google.com/maps/search/?api=1&query=Studio+Contoh+Renovasi+Bekasi"],
];

const EXPORT_HEADERS = [...CSV_HEADERS, "Rating", "Jumlah Ulasan", "Proyek",
  "Masuk CRM", "Status CRM", "Catatan", "Tanggal Follow-up", "Tindakan Follow-up",
  "Follow-up Selesai", "Preferensi Kontak", "Nilai Deal", "Status WA", "Dicek WA Pada",
  "Nama PIC", "Jabatan PIC", "Nomor Kontak PIC", "Email PIC", "Label",
  "Alasan Preferensi Kontak", "Sumber Kontak", "Username/Link Profil"];

/* Sumber kontak prospek manual: kontak dari media sosial (mis. Threads)
   sering tidak lengkap — tanpa nomor HP, hanya username. */
const SUMBER_KONTAK_OPTIONS = ["Threads", "Instagram", "Facebook",
  "Google Maps", "Lainnya"];
const DEFAULT_TEMPLATES = [
  {
    id: "perkenalan",
    nama: "Perkenalan",
    isi: "Halo tim {{nama_bisnis}}, salam kenal.\n\nSaya menemukan profil usaha Bapak/Ibu di Google Maps. Saya membantu usaha lokal di {{kota}} menjangkau lebih banyak calon pelanggan.\n\nBoleh saya kirimkan informasi singkatnya untuk Bapak/Ibu pertimbangkan? Tidak ada kewajiban apa pun.",
  },
  {
    id: "penawaran",
    nama: "Penawaran singkat",
    isi: "Halo tim {{nama_bisnis}}, terima kasih sudah berkenan menerima pesan saya.\n\nUntuk usaha {{kategori}} seperti {{nama_bisnis}}, layanan kami bisa membantu usaha Bapak/Ibu lebih mudah ditemukan dan dipercaya calon pelanggan.\n\nKalau berkenan, saya bisa buatkan contoh tampilannya dulu. Boleh saya kirimkan contohnya?",
  },
  {
    id: "followup",
    nama: "Follow-up",
    isi: "Halo tim {{nama_bisnis}}, izin follow-up pesan saya sebelumnya untuk usaha Bapak/Ibu di {{kota}}.\n\nKalau saat ini belum membutuhkan, tidak apa-apa — cukup balas saja, saya tidak akan mengganggu lagi. Kalau mau lihat contohnya dulu juga boleh, gratis.",
  },
];

/* Data contoh fiktif (sama dengan data/contoh-lead.csv) agar tombol
   "Muat Data Contoh" tetap jalan saat app.html dibuka via file://. */
const SAMPLE_CSV = [
  CSV_HEADERS.join(","),
  '95,A,Depok,Depok,CV Contoh Interior Satu,interior designer,"Jl. Contoh Raya No. 1, Depok",0800-0000-0001,https://wa.me/080000000001,Ya,4,1,"nomor HP (potensi WA); nama usaha punya brand",https://www.google.com/maps/search/?api=1&query=CV+Contoh+Interior+Satu+Depok,-6.400000,106.800000,contoh-1',
  '88,A,Bekasi,Bekasi,Studio Contoh Renovasi Dua,jasa renovasi,"Jl. Contoh Indah No. 2, Bekasi",0800-0000-0002,https://wa.me/080000000002,Ya,3,1,"nomor HP (potensi WA); ada Studio",https://www.google.com/maps/search/?api=1&query=Studio+Contoh+Renovasi+Dua+Bekasi,-6.240000,107.000000,contoh-2',
  '76,B,Jogja,Sleman,PT Contoh Desain Tiga,arsitek,"Jl. Contoh Asri No. 3, Sleman",0800-0000-0003,https://wa.me/080000000003,Tidak,2,1,"nomor HP (potensi WA)",https://www.google.com/maps/search/?api=1&query=PT+Contoh+Desain+Tiga+Sleman,-7.750000,110.380000,contoh-3',
].join("\n");

const MAKS_HASIL_OPTIONS = [10, 20, 50, 100];
let state = loadState();
let currentView = "dashboard";
let prospekPage = 1;
let prospekFiltersVisible = true; // toggle show/hide field filter tab Prospek
const PAGE_SIZE = 25;
let selectedIds = new Set();
let crmMode = "daftar"; // "daftar" | "pipeline" (bawaan Daftar, ala referensi)
let detailLeadId = null;

function defaultState() {
  return {
    ownerId: "", leads: [], projects: [], purchases: [], attachments: [],
    followups: [],
    templates: JSON.parse(JSON.stringify(DEFAULT_TEMPLATES)),
    templatesSeeded: false,
    stages: JSON.parse(JSON.stringify(DEFAULT_STAGES)),
  };
}

/* Pastikan state lama / data tersimpan yang tidak sempurna tetap valid.
   Fungsi ini dipanggil saat loadState() di awal file, jadi hanya boleh
   memakai konstanta yang sudah didefinisikan di atasnya. */
function normalizeState(s) {
  const src = s && typeof s === "object" ? s : {};
  src.ownerId = String(src.ownerId || "");
  const seenProjects = new Set();
  src.projects = (Array.isArray(src.projects) ? src.projects : [])
    .filter((p) => p && p.id && !seenProjects.has(String(p.id)) && seenProjects.add(String(p.id)))
    .map((p) => ({
      id: String(p.id),
      nama: String(p.nama || "").trim(),
      kataKunci: String(p.kataKunci || ""),
      area: String(p.area || ""),
      maksHasil: MAKS_HASIL_OPTIONS.includes(Number(p.maksHasil)) ? Number(p.maksHasil) : 20,
      dibuatPada: p.dibuatPada || "",
    }));
  src.stages = normalizeStages(src.stages);
  refreshStatuses(src.stages);
  const projectIds = new Set(src.projects.map((p) => p.id));
  const seenLeads = new Set();
  src.leads = (Array.isArray(src.leads) ? src.leads : [])
    .filter((l) => l && l.id && !seenLeads.has(String(l.id)) && seenLeads.add(String(l.id)))
    .map((lead) => {
      const out = { ...lead, id: String(lead.id) };
      out.skor = Number(out.skor) || 0;
      out.nama = String(out.nama || "Tanpa nama");
      for (const k of ["tier","wilayah","kota","kategori","alamat","telepon","linkWA",
        "statusWebsite","jamOperasional","munculDiPencarian","listingTeleponSama",
        "alasanSkor","maps","latitude","longitude","placeId","catatan",
        "followupTanggal","followupTindakan","rating","ulasan",
        "picNama","picJabatan","picTelepon","picEmail","label",
        "preferensiAlasan","sumberKontak","usernameSosmed"]) {
        out[k] = out[k] == null ? "" : String(out[k]);
      }
      out.projectId = projectIds.has(String(out.projectId || "")) ? String(out.projectId) : "";
      out.inCRM = !!out.inCRM;
      out.status = STATUSES.includes(out.status) ? out.status : firstStageName();
      out.maxStatusRank = Math.max(Number(out.maxStatusRank) || 0,
        out.inCRM ? progressRank(out.status) : 0,
        Array.isArray(out.riwayat) && out.riwayat.length ? 1 : 0);
      /* Rank lama dari funnel yang lebih panjang / tahap Gagal tidak
         boleh terbaca sudah closing. */
      const dealRank = STATUSES.indexOf(dealStageName());
      if (isLostStage(out.status) && out.maxStatusRank >= dealRank) {
        out.maxStatusRank = Math.max(0, dealRank - 1);
      }
      out.maxStatusRank = Math.min(out.maxStatusRank, STATUSES.length - 1);
      out.followupSelesai = !!out.followupSelesai;
      out.waStatus = ["aktif", "tidak_aktif"].includes(out.waStatus) ? out.waStatus : "";
      out.waCheckedAt = out.waCheckedAt ? String(out.waCheckedAt) : "";
      out.preferensi = out.preferensi === "Jangan dihubungi" ? "Jangan dihubungi" : "Boleh dihubungi";
      out.nilaiDeal = Math.max(0, Number(out.nilaiDeal) || 0);
      out.riwayat = Array.isArray(out.riwayat)
        ? out.riwayat.filter((r) => r && typeof r === "object")
            .map((r) => ({ tanggal: String(r.tanggal || ""), catatan: String(r.catatan || "") }))
        : [];
      return out;
    });
  const leadIds = new Set(src.leads.map((l) => l.id));
  const seenPurchases = new Set();
  src.purchases = (Array.isArray(src.purchases) ? src.purchases : [])
    .filter((p) => p && p.id && leadIds.has(String(p.leadId || "")) &&
      !seenPurchases.has(String(p.id)) && seenPurchases.add(String(p.id)))
    .map((p) => ({
      id: String(p.id),
      leadId: String(p.leadId),
      tanggal: /^\d{4}-\d{2}-\d{2}$/.test(String(p.tanggal || "")) ? String(p.tanggal) : "",
      produk: String(p.produk || ""),
      nilai: Math.max(0, Number(p.nilai) || 0),
      catatan: String(p.catatan || ""),
      dibuatPada: String(p.dibuatPada || ""),
    }));
  const seenAttachments = new Set();
  src.attachments = (Array.isArray(src.attachments) ? src.attachments : [])
    .filter((a) => a && a.id && leadIds.has(String(a.leadId || "")) &&
      !seenAttachments.has(String(a.id)) && seenAttachments.add(String(a.id)))
    .map((a) => ({
      id: String(a.id),
      leadId: String(a.leadId),
      nama: String(a.nama || "Lampiran"),
      ukuran: Math.max(0, Number(a.ukuran) || 0),
      tipe: String(a.tipe || ""),
      storagePath: String(a.storagePath || ""),
      localOnly: !!a.localOnly || !a.storagePath,
      dibuatPada: String(a.dibuatPada || ""),
    }));
  const seenFollowups = new Set();
  src.followups = (Array.isArray(src.followups) ? src.followups : [])
    .filter((f) => f && f.id && leadIds.has(String(f.leadId || "")) &&
      !seenFollowups.has(String(f.id)) && seenFollowups.add(String(f.id)))
    .map((f) => ({
      id: String(f.id),
      leadId: String(f.leadId),
      tindakan: String(f.tindakan || ""),
      jadwal: String(f.jadwal || ""),
      selesai: !!f.selesai,
      dibuatPada: String(f.dibuatPada || ""),
    }))
    .filter((f) => /^\d{4}-\d{2}-\d{2}/.test(f.jadwal));
  const seenTemplates = new Set();
  /* Daftar template kosong yang disengaja (semua dihapus pengguna)
     dipertahankan; template bawaan hanya untuk state yang belum
     pernah punya daftar template sama sekali. */
  src.templatesSeeded = !!src.templatesSeeded || Array.isArray(src.templates);
  src.templates = (Array.isArray(src.templates)
      ? src.templates : JSON.parse(JSON.stringify(DEFAULT_TEMPLATES)))
    .filter((t) => t && t.id && !seenTemplates.has(String(t.id)) && seenTemplates.add(String(t.id)))
    .map((t) => ({ id: String(t.id), nama: String(t.nama || "Template"), isi: String(t.isi || "") }));
  return src;
}

function storageKeyFor(ownerId) {
  return ownerId ? ACCOUNT_STORAGE_PREFIX + ownerId : STORAGE_KEY;
}
function readStoredState(ownerId) {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(storageKeyFor(ownerId));
    if (!raw) return null;
    const parsed = normalizeState(JSON.parse(raw));
    if (String(parsed.ownerId || "") !== String(ownerId || "")) {
      /* Cache lama tanpa penanda pemilik yang ternyata milik akun:
         pindahkan ke key akunnya, jangan tampilkan tanpa login. */
      if (parsed.ownerId) {
        try { localStorage.setItem(storageKeyFor(parsed.ownerId), JSON.stringify(parsed)); } catch (e) {}
      }
      return null;
    }
    return parsed;
  } catch (e) { return null; }
}
function loadState() {
  return readStoredState("") || defaultState();
}
let saveFailedAt = 0;
function saveState(targetState) {
  const data = targetState || state;
  try {
    if (typeof localStorage === "undefined") return true;
    localStorage.setItem(storageKeyFor(data.ownerId || ""), JSON.stringify(data));
    return true;
  } catch (e) {
    saveFailedAt = Date.now();
    showNotice("Gagal menyimpan ke localStorage: " + e.message +
      ". Perubahan belum tentu bertahan setelah reload.", true);
    return false;
  }
}

/* ---------- Util ---------- */
function esc(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function safeHttpUrl(value) {
  const url = String(value || "").trim();
  return /^https?:\/\//i.test(url) ? url : "";
}
function uid() {
  return "L" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function normalizePhone(phone) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith("62")) digits = "0" + digits.slice(2);
  else if (digits.startsWith("8")) digits = "0" + digits;
  return digits;
}
function isValidMobilePhone(phone) {
  return /^08\d{8,11}$/.test(normalizePhone(phone));
}
function waNumber(phone) {
  const digits = normalizePhone(phone);
  return digits.startsWith("0") ? "62" + digits.slice(1) : digits;
}
/* Kunci username untuk cek duplikat: "@Budi.Interior",
   "budi.interior", dan "https://www.threads.net/@budi.interior"
   semuanya menjadi "budi.interior". */
function usernameKey(value) {
  let v = String(value || "").trim().toLowerCase();
  if (!v) return "";
  v = v.replace(/^https?:\/\/(www\.)?/, "");
  if (v.includes("/")) v = v.split("/").filter(Boolean).pop() || "";
  return v.replace(/^@/, "").replace(/[?#].*$/, "").trim();
}
function usernameDisplay(lead) {
  const u = String((lead && lead.usernameSosmed) || "").trim();
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) {
    const key = usernameKey(u);
    return key ? "@" + key : u;
  }
  return u.startsWith("@") ? u : "@" + u;
}
/* Tautan profil dari username/link yang disimpan, mengikuti sumbernya. */
function profileUrl(lead) {
  const u = String((lead && lead.usernameSosmed) || "").trim();
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return u;
  const key = usernameKey(u);
  if (!key) return "";
  const sumber = String((lead && lead.sumberKontak) || "");
  if (sumber === "Threads") return "https://www.threads.net/@" + key;
  if (sumber === "Instagram") return "https://www.instagram.com/" + key;
  if (sumber === "Facebook") return "https://www.facebook.com/" + key;
  return "";
}
function fmtRupiah(n) {
  const num = Number(n) || 0;
  return "Rp " + num.toLocaleString("id-ID");
}
function todayStr() {
  const d = new Date();
  const pad = (x) => String(x).padStart(2, "0");
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}
function fmtDate(iso) {
  if (!iso) return "-";
  const d = new Date(iso + (iso.length === 10 ? "T00:00:00" : ""));
  if (isNaN(d)) return iso;
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}
function showNotice(message, isError) {
  if (!isError && Date.now() - saveFailedAt < 1000) return;
  if (typeof document === "undefined") return;
  const el = document.getElementById("notice");
  if (!el) return;
  el.textContent = message;
  el.className = "notice" + (isError ? " error" : "");
  el.hidden = false;
  clearTimeout(showNotice._t);
  /* Notif error ditahan lebih lama agar alasan kegagalan sempat dibaca. */
  showNotice._t = setTimeout(() => { el.hidden = true; }, isError ? 12000 : 6000);
}
function countBy(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const k = keyFn(item) || "-";
    map.set(k, (map.get(k) || 0) + 1);
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}
function uniqueSorted(values) {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, "id"));
}

/* ---------- CSV: parser & serializer ---------- */
/* Alias header yang diterima parser (kunci = nama kanonis internal).
   Pencocokan tidak peka huruf besar/kecil, spasi, tanda hubung/underscore. */
const HEADER_ALIASES = {
  "Skor": ["skor", "score", "nilai skor"],
  "Tier": ["tier", "level", "prioritas"],
  "Wilayah": ["wilayah", "region", "area"],
  "Kota/Kabupaten": ["kota/kabupaten", "kota", "kabupaten", "kota kabupaten", "city"],
  "Nama Usaha": ["nama usaha", "nama bisnis", "nama", "bisnis", "usaha",
    "nama perusahaan", "perusahaan", "business name", "company"],
  "Kategori": ["kategori", "category", "jenis usaha", "bidang", "jenis bisnis"],
  "Alamat": ["alamat", "address", "alamat lengkap"],
  "Telepon": ["telepon", "nomor telepon", "no telepon", "no. telepon",
    "nomor hp", "no hp", "no. hp", "hp", "whatsapp", "nomor whatsapp",
    "no wa", "nomor wa", "phone", "phone number", "kontak", "nomor kontak"],
  "Link WA": ["link wa", "link whatsapp", "wa link", "tautan wa"],
  "Status Website": ["status website", "website", "situs", "web",
    "url website", "alamat website", "punya website"],
  "Jam Operasional Tercantum": ["jam operasional tercantum", "jam operasional", "jam buka"],
  "Muncul di Pencarian": ["muncul di pencarian"],
  "Listing dengan Telepon Sama": ["listing dengan telepon sama"],
  "Alasan Skor": ["alasan skor"],
  "Cek di Google Maps": ["cek di google maps", "google maps", "google map",
    "maps", "link maps", "link google maps", "tautan maps"],
  "Latitude": ["latitude", "lat"],
  "Longitude": ["longitude", "lng", "long"],
  "Place ID": ["place id", "placeid"],
  "Rating": ["rating", "nilai rating", "bintang"],
  "Jumlah Ulasan": ["jumlah ulasan", "ulasan", "reviews", "jumlah review", "review"],
  "Proyek": ["proyek", "project", "nama proyek"],
  "Masuk CRM": ["masuk crm"],
  "Status CRM": ["status crm", "status"],
  "Catatan": ["catatan", "notes", "note"],
  "Tanggal Follow-up": ["tanggal follow-up", "tanggal followup", "follow-up", "followup"],
  "Tindakan Follow-up": ["tindakan follow-up", "tindakan followup"],
  "Follow-up Selesai": ["follow-up selesai", "followup selesai"],
  "Preferensi Kontak": ["preferensi kontak"],
  "Nilai Deal": ["nilai deal", "deal value"],
  "Status WA": ["status wa", "wa aktif"],
  "Dicek WA Pada": ["dicek wa pada"],
  "Nama PIC": ["nama pic", "pic"],
  "Jabatan PIC": ["jabatan pic", "jabatan"],
  "Nomor Kontak PIC": ["nomor kontak pic", "telepon pic", "no hp pic"],
  "Email PIC": ["email pic", "email"],
  "Label": ["label", "labels"],
  "Alasan Preferensi Kontak": ["alasan preferensi kontak"],
  "Sumber Kontak": ["sumber kontak", "sumber"],
  "Username/Link Profil": ["username/link profil", "username", "link profil",
    "profil", "akun sosmed", "username sosmed"],
};
function normalizeHeaderName(h) {
  return String(h || "").trim().toLowerCase()
    .replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}
function headerIndex(headers, canonical) {
  const aliases = HEADER_ALIASES[canonical] || [normalizeHeaderName(canonical)];
  const normalized = headers.map(normalizeHeaderName);
  for (const alias of aliases) {
    const idx = normalized.indexOf(normalizeHeaderName(alias));
    if (idx >= 0) return idx;
  }
  return -1;
}
/* Kolom wajib (label ramah untuk pesan error) yang tidak ditemukan. */
function missingRequiredColumns(headers) {
  const missing = [];
  if (headerIndex(headers, "Nama Usaha") < 0) missing.push("Nama Bisnis");
  if (headerIndex(headers, "Telepon") < 0) missing.push("Nomor Telepon");
  return missing;
}
function csvMissingColumnsError(missing) {
  return new Error("Kolom wajib tidak ditemukan: " + missing.join(", ") +
    ". Baris pertama CSV harus memuat kolom \"Nama Bisnis\" dan \"Nomor Telepon\"" +
    " (kolom lain opsional). Klik \"Unduh template CSV\" di modal Import" +
    " untuk format yang siap diisi.");
}

/* Parser CSV RFC 4180: mendukung field berkutip berisi koma, kutip ganda
   yang di-escape (""), dan baris baru di dalam field. Pemisah terdeteksi
   otomatis dari baris header: koma, titik koma (Excel id-ID), atau tab.
   BOM di awal file dibuang. */
function parseCSV(text) {
  const rows = [];
  let row = [], field = "", inQuotes = false;
  const src = String(text || "").replace(/^\uFEFF/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] || "";
  const counts = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length - 1]);
  counts.sort((a, b) => b[1] - a[1]);
  const delimiter = counts[0][1] > 0 ? counts[0][0] : ",";
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"' && field === "") {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field); field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0].trim() !== "") rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    if (row.length > 1 || row[0].trim() !== "") rows.push(row);
  }
  return rows;
}

function csvEscape(value) {
  let s = String(value == null ? "" : value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function toCSV(headers, rows) {
  return [headers, ...rows].map((r) => r.map(csvEscape).join(",")).join("\r\n");
}

function rowToLead(headers, cells) {
  const get = (name) => {
    const idx = headerIndex(headers, name);
    return idx >= 0 ? String(cells[idx] || "").trim() : "";
  };
  const statusCsv = get("Status CRM");
  const inCrmCsv = /^(ya|true|1)$/i.test(get("Masuk CRM")) || STATUSES.includes(statusCsv);
  return {
    id: uid(),
    skor: Number(get("Skor")) || 0,
    tier: get("Tier"),
    wilayah: get("Wilayah"),
    kota: get("Kota/Kabupaten"),
    nama: get("Nama Usaha"),
    kategori: get("Kategori"),
    alamat: get("Alamat"),
    telepon: get("Telepon"),
    linkWA: get("Link WA"),
    statusWebsite: get("Status Website"),
    jamOperasional: get("Jam Operasional Tercantum"),
    munculDiPencarian: get("Muncul di Pencarian"),
    listingTeleponSama: get("Listing dengan Telepon Sama"),
    alasanSkor: get("Alasan Skor"),
    maps: get("Cek di Google Maps"),
    latitude: get("Latitude"),
    longitude: get("Longitude"),
    placeId: get("Place ID"),
    /* Kolom opsional: dataset saat ini tidak punya rating/ulasan, tetapi
       CSV hasil pencarian lain bisa menyertakannya untuk opsi urutan. */
    rating: get("Rating").replace(/^(\d),(\d)$/, "$1.$2"),
    ulasan: get("Jumlah Ulasan"),
    projectId: "",
    inCRM: inCrmCsv,
    status: STATUSES.includes(statusCsv) ? statusCsv : firstStageName(),
    maxStatusRank: inCrmCsv && STATUSES.includes(statusCsv) ? Math.max(0, progressRank(statusCsv)) : 0,
    catatan: get("Catatan"),
    followupTanggal: get("Tanggal Follow-up"),
    followupTindakan: get("Tindakan Follow-up"),
    followupSelesai: /^(ya|true|1)$/i.test(get("Follow-up Selesai")),
    preferensi: get("Preferensi Kontak") === "Jangan dihubungi" ? "Jangan dihubungi" : "Boleh dihubungi",
    nilaiDeal: Math.max(0, Number(String(get("Nilai Deal")).replace(/[^0-9.-]/g, "")) || 0),
    waStatus: /^(aktif|ya|true|1)$/i.test(get("Status WA")) ? "aktif"
      : /^(tidak[ _-]?aktif|tidak|false|0)$/i.test(get("Status WA")) ? "tidak_aktif" : "",
    waCheckedAt: get("Dicek WA Pada"),
    picNama: get("Nama PIC"),
    picJabatan: get("Jabatan PIC"),
    picTelepon: get("Nomor Kontak PIC"),
    picEmail: get("Email PIC"),
    label: get("Label"),
    preferensiAlasan: get("Alasan Preferensi Kontak"),
    sumberKontak: get("Sumber Kontak"),
    usernameSosmed: get("Username/Link Profil"),
    riwayat: [],
  };
}

function leadToRow(lead) {
  return [
    lead.skor, lead.tier, lead.wilayah, lead.kota, lead.nama, lead.kategori,
    lead.alamat, lead.telepon, lead.linkWA,
    lead.jamOperasional, lead.munculDiPencarian, lead.listingTeleponSama,
    lead.alasanSkor, lead.maps, lead.latitude, lead.longitude, lead.placeId,
    lead.rating || "", lead.ulasan || "", lead.projectId ? projectName(lead.projectId) : "",
    lead.inCRM ? "Ya" : "Tidak", lead.inCRM ? lead.status : "", lead.catatan || "",
    lead.followupTanggal || "", lead.followupTindakan || "",
    lead.followupSelesai ? "Ya" : "Tidak", lead.preferensi || "",
    Number(lead.nilaiDeal) || 0,
    lead.waStatus === "aktif" ? "Aktif" : lead.waStatus === "tidak_aktif" ? "Tidak aktif" : "",
    lead.waCheckedAt || "",
    lead.picNama || "", lead.picJabatan || "", lead.picTelepon || "",
    lead.picEmail || "", lead.label || "", lead.preferensiAlasan || "",
    lead.sumberKontak || "", lead.usernameSosmed || "",
  ];
}

/* Import teks CSV: deduplikasi berdasarkan nomor telepon ternormalisasi.
   Lead baru masuk ke proyek tujuan (projectId, "" = tanpa proyek).
   Lead duplikat yang belum berproyek ikut dimasukkan ke proyek tujuan.
   Mengembalikan {ditambah, duplikat, dilewati, diperbarui, leads}. */
function importCSVText(text, projectId) {
  const rows = parseCSV(text);
  if (rows.length < 2) throw new Error("CSV kosong atau hanya berisi header." +
    " Klik \"Unduh template CSV\" di modal Import untuk format yang siap diisi.");
  const headers = rows[0].map((h) => h.trim());
  const missing = missingRequiredColumns(headers);
  if (missing.length) throw csvMissingColumnsError(missing);
  const targetProjectId = projectId && projectById(projectId) ? projectId : "";
  const existingByPhone = new Map();
  for (const l of state.leads) {
    const key = normalizePhone(l.telepon);
    if (key && !existingByPhone.has(key)) existingByPhone.set(key, l);
  }
  const added = [];
  let ditambah = 0, duplikat = 0, dilewati = 0, diperbarui = 0;
  /* Tanpa batas maksimal hasil: field-nya sudah dihapus dari form proyek
     (2026-12-22), jadi import tidak boleh terpotong diam-diam. */
  for (const cells of rows.slice(1)) {
    const lead = rowToLead(headers, cells);
    const phoneKey = normalizePhone(lead.telepon);
    if (!lead.nama || !isValidMobilePhone(lead.telepon)) { dilewati++; continue; }
    if (existingByPhone.has(phoneKey)) {
      duplikat++;
      const existingLead = existingByPhone.get(phoneKey);
      if (targetProjectId && existingLead.projectId !== targetProjectId) {
        existingLead.projectId = targetProjectId;
        added.push(existingLead);
        diperbarui++;
      }
      continue;
    }
    lead.projectId = targetProjectId;
    existingByPhone.set(phoneKey, lead);
    state.leads.push(lead);
    added.push(lead);
    ditambah++;
  }
  saveState();
  return { ditambah, duplikat, dilewati, diperbarui, leads: added };
}

/* Tambah prospek manual satu per satu (form di tab Prospek).
   Kontak dari media sosial (mis. Threads) sering tidak lengkap:
   hanya Nama Bisnis yang wajib; nomor telepon boleh kosong asal ada
   username/link profil (minimal satu jalur kontak). Nomor yang diisi
   harus HP valid. Duplikat dicek dari nomor (bila ada) dan dari
   username+sumber (bila ada), tidak menimpa data lama.
   Mengembalikan {lead} bila berhasil, atau {error, duplicate?, field?}. */
function addManualLead(data) {
  const nama = String((data && data.nama) || "").trim();
  const telepon = String((data && data.telepon) || "").trim();
  const sumberKontak = String((data && data.sumberKontak) || "").trim();
  const usernameSosmed = String((data && data.usernameSosmed) || "").trim();
  if (!nama) return { error: "Nama bisnis wajib diisi.", field: "nama" };
  if (!telepon && !usernameSosmed) {
    return { error: "Isi minimal satu jalur kontak: nomor telepon atau " +
      "username/link profil (mis. @username Threads).", field: "telepon" };
  }
  if (telepon && !isValidMobilePhone(telepon)) {
    return { error: "Nomor telepon tidak valid — pakai nomor HP format 08… atau 62… (10–13 digit), " +
      "atau kosongkan bila hanya punya username.", field: "telepon" };
  }
  if (usernameSosmed && /\s/.test(usernameSosmed)) {
    return { error: "Username/link profil tidak boleh mengandung spasi — " +
      "isi @username atau link profilnya saja.", field: "username" };
  }
  const maps = String((data && data.maps) || "").trim();
  if (maps && !safeHttpUrl(maps)) {
    return { error: "Link Google Maps harus diawali http:// atau https://.", field: "maps" };
  }
  if (telepon) {
    const phoneKey = normalizePhone(telepon);
    const duplicate = state.leads.find((l) =>
      l.telepon && normalizePhone(l.telepon) === phoneKey);
    if (duplicate) {
      return { duplicate, field: "telepon", error: "Nomor " + telepon +
        " sudah terdaftar untuk \"" + duplicate.nama +
        "\" — prospek tidak ditambahkan lagi." };
    }
  }
  if (usernameSosmed) {
    const key = usernameKey(usernameSosmed);
    const duplicate = key && state.leads.find((l) =>
      usernameKey(l.usernameSosmed) === key &&
      String(l.sumberKontak || "") === sumberKontak);
    if (duplicate) {
      return { duplicate, field: "username", error: "Username " +
        usernameDisplay({ usernameSosmed }) +
        (sumberKontak ? " (" + sumberKontak + ")" : "") +
        " sudah terdaftar untuk \"" + duplicate.nama +
        "\" — prospek tidak ditambahkan lagi." };
    }
  }
  const lead = {
    id: uid(),
    skor: 0, tier: "", wilayah: "",
    kota: String((data && data.kota) || "").trim(),
    nama,
    kategori: String((data && data.kategori) || "").trim(),
    alamat: String((data && data.alamat) || "").trim(),
    telepon, linkWA: "", statusWebsite: "", jamOperasional: "",
    munculDiPencarian: "", listingTeleponSama: "", alasanSkor: "",
    maps, latitude: "", longitude: "", placeId: "",
    rating: "", ulasan: "",
    projectId: data && data.projectId && projectById(data.projectId) ? data.projectId : "",
    inCRM: false, status: firstStageName(), maxStatusRank: 0,
    catatan: String((data && data.catatan) || "").trim(),
    sumberKontak, usernameSosmed,
    followupTanggal: "", followupTindakan: "",
    followupSelesai: false, preferensi: "Boleh dihubungi", nilaiDeal: 0,
    waStatus: "", waCheckedAt: "",
    picNama: "", picJabatan: "", picTelepon: "", picEmail: "",
    label: "", preferensiAlasan: "", riwayat: [],
  };
  state.leads.push(lead);
  saveState();
  return { lead };
}

function validateCSVText(text) {
  const rows = parseCSV(text);
  if (rows.length < 2) throw new Error("CSV kosong atau hanya berisi header." +
    " Klik \"Unduh template CSV\" di modal Import untuk format yang siap diisi.");
  const missing = missingRequiredColumns(rows[0].map((h) => String(h).trim()));
  if (missing.length) throw csvMissingColumnsError(missing);
}
function templateCSVText() {
  return toCSV(TEMPLATE_CSV_HEADERS, TEMPLATE_CSV_ROWS);
}
function downloadTemplateCSV() {
  downloadCSV("template-import-prospek.csv", templateCSVText());
}
function downloadCSV(filename, text) {
  const blob = new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- Query lead ---------- */
function crmLeads() { return state.leads.filter((l) => l.inCRM); }
function leadById(id) { return state.leads.find((l) => l.id === id); }

/* ---------- Pembelian & lampiran per prospek ---------- */
const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
const ATTACHMENT_MAX_PER_LEAD = 20;
const ATTACHMENT_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf"];
function purchasesForLead(leadId) {
  return state.purchases.filter((p) => p.leadId === String(leadId))
    .sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)) ||
      String(b.dibuatPada).localeCompare(String(a.dibuatPada)));
}
function totalPembelian(leadId) {
  return purchasesForLead(leadId).reduce((s, p) => s + (Number(p.nilai) || 0), 0);
}
function addPurchaseRecord(leadId, data) {
  const purchase = {
    id: "B" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    leadId: String(leadId),
    tanggal: String((data && data.tanggal) || todayStr()),
    produk: String((data && data.produk) || "").trim(),
    nilai: Math.max(0, Number(data && data.nilai) || 0),
    catatan: String((data && data.catatan) || "").trim(),
    dibuatPada: new Date().toISOString(),
  };
  state.purchases.push(purchase);
  saveState();
  return purchase;
}
function deletePurchaseRecord(id) {
  const idx = state.purchases.findIndex((p) => p.id === String(id));
  if (idx < 0) return null;
  const [removed] = state.purchases.splice(idx, 1);
  saveState();
  return removed;
}
function attachmentsForLead(leadId) {
  return state.attachments.filter((a) => a.leadId === String(leadId))
    .sort((a, b) => String(b.dibuatPada).localeCompare(String(a.dibuatPada)));
}
function addAttachmentRecord(leadId, data) {
  const attachment = {
    id: (data && data.id) || ("A" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)),
    leadId: String(leadId),
    nama: String((data && data.nama) || "Lampiran"),
    ukuran: Math.max(0, Number(data && data.ukuran) || 0),
    tipe: String((data && data.tipe) || ""),
    storagePath: String((data && data.storagePath) || ""),
    localOnly: !!(data && data.localOnly) || !(data && data.storagePath),
    dibuatPada: String((data && data.dibuatPada) || new Date().toISOString()),
  };
  state.attachments.push(attachment);
  saveState();
  return attachment;
}
function deleteAttachmentRecord(id) {
  const idx = state.attachments.findIndex((a) => a.id === String(id));
  if (idx < 0) return null;
  const [removed] = state.attachments.splice(idx, 1);
  saveState();
  return removed;
}
/* ---------- Jadwal follow-up banyak per prospek ----------
   Jadwal tersimpan sebagai baris tersendiri (state.followups, tabel
   followups di database) dengan jam WIB. Jadwal lama satu-per-lead
   (followupTanggal/followupTindakan di lead) tampil sebagai jadwal
   "legacy" sampai diubah, lalu dimaterialkan jadi baris biasa.
   Kolom lama di lead tetap dicerminkan dari jadwal terdekat yang
   belum selesai agar tampilan lama (CRM, dashboard) konsisten. */
function legacyFollowup(lead) {
  if (!lead || !lead.followupTanggal) return null;
  /* Bila sudah ada baris jadwal, kolom lama di lead hanyalah cermin
     jadwal terdekat — bukan jadwal legacy tambahan. */
  if (state.followups.some((f) => f.leadId === String(lead.id))) return null;
  return {
    id: "legacy-" + lead.id,
    leadId: String(lead.id),
    tindakan: lead.followupTindakan || "Follow-up",
    jadwal: lead.followupTanggal + "T09:00:00+07:00",
    selesai: !!lead.followupSelesai,
    dibuatPada: "",
    legacy: true,
  };
}
function followupsForLead(leadId) {
  const lead = leadById(leadId);
  const list = state.followups.filter((f) => f.leadId === String(leadId));
  const legacy = lead ? legacyFollowup(lead) : null;
  if (legacy) list.push(legacy);
  return list.sort((a, b) =>
    (a.selesai - b.selesai) ||
    (a.selesai
      ? String(b.jadwal).localeCompare(String(a.jadwal))
      : String(a.jadwal).localeCompare(String(b.jadwal))));
}
function nearestFollowup(lead) {
  if (!lead) return null;
  const pending = followupsForLead(lead.id).filter((f) => !f.selesai);
  return pending.length ? pending[0] : null;
}
function followupDateStr(f) {
  return String((f && f.jadwal) || "").slice(0, 10);
}
function fmtFollowupWhen(f) {
  const date = followupDateStr(f);
  if (!date) return "—";
  const time = String(f.jadwal || "").slice(11, 16).replace(":", ".");
  return fmtDate(date) + (time && !f.legacy ? " · " + time + " WIB" : "");
}
function materializeLegacyFollowup(lead) {
  const legacy = legacyFollowup(lead);
  if (!legacy) return state.followups.find((f) => f.id === "legacy-" + lead.id) || null;
  const { legacy: _drop, ...record } = legacy;
  record.dibuatPada = new Date().toISOString();
  state.followups.push(record);
  return record;
}
function syncLeadFollowupMirror(lead) {
  const nearest = nearestFollowup(lead);
  if (nearest) {
    lead.followupTanggal = followupDateStr(nearest);
    lead.followupTindakan = nearest.tindakan || "";
    lead.followupSelesai = false;
    return;
  }
  const done = followupsForLead(lead.id).filter((f) => f.selesai);
  if (done.length) {
    lead.followupTanggal = followupDateStr(done[0]);
    lead.followupTindakan = done[0].tindakan || "";
    lead.followupSelesai = true;
  } else {
    lead.followupTanggal = "";
    lead.followupTindakan = "";
    lead.followupSelesai = false;
  }
}
function addFollowupRecord(leadId, data) {
  const lead = leadById(leadId);
  if (lead) materializeLegacyFollowup(lead);
  const followup = {
    id: "F" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    leadId: String(leadId),
    tindakan: String((data && data.tindakan) || "").trim(),
    jadwal: String((data && data.jadwal) || ""),
    selesai: false,
    dibuatPada: new Date().toISOString(),
  };
  state.followups.push(followup);
  if (lead) syncLeadFollowupMirror(lead);
  saveState();
  return followup;
}
function setFollowupDone(id, done) {
  let followup = state.followups.find((f) => f.id === String(id));
  if (!followup && String(id).startsWith("legacy-")) {
    const lead = leadById(String(id).slice(7));
    if (lead) followup = materializeLegacyFollowup(lead);
  }
  if (!followup) return null;
  followup.selesai = !!done;
  const lead = leadById(followup.leadId);
  if (lead) syncLeadFollowupMirror(lead);
  saveState();
  return followup;
}
function deleteFollowupRecord(id) {
  let idx = state.followups.findIndex((f) => f.id === String(id));
  if (idx < 0 && String(id).startsWith("legacy-")) {
    const lead = leadById(String(id).slice(7));
    if (lead && materializeLegacyFollowup(lead)) {
      idx = state.followups.findIndex((f) => f.id === String(id));
    }
  }
  if (idx < 0) return null;
  const [removed] = state.followups.splice(idx, 1);
  const lead = leadById(removed.leadId);
  if (lead) syncLeadFollowupMirror(lead);
  saveState();
  return removed;
}
function pendingFollowups() {
  const out = [];
  for (const lead of state.leads) {
    for (const f of followupsForLead(lead.id)) {
      if (!f.selesai) out.push({ followup: f, lead });
    }
  }
  return out.sort((a, b) => String(a.followup.jadwal).localeCompare(String(b.followup.jadwal)));
}
/* Preferensi "Jangan dihubungi" berlaku juga untuk prospek lain
   dengan nomor ternormalisasi yang sama (proyek mana pun). */
function isJanganDihubungi(lead) {
  if (!lead) return false;
  if (lead.preferensi === "Jangan dihubungi") return true;
  const key = normalizePhone(lead.telepon);
  if (!key) return false;
  return state.leads.some((l) =>
    l.id !== lead.id && l.preferensi === "Jangan dihubungi" &&
    normalizePhone(l.telepon) === key);
}

function validateAttachmentFile(file) {
  if (!file) return "Pilih file lampiran dulu.";
  if (!ATTACHMENT_TYPES.includes(String(file.type || ""))) {
    return "Lampiran hanya boleh gambar (PNG/JPG/WebP/GIF) atau PDF.";
  }
  if (Number(file.size) > ATTACHMENT_MAX_BYTES) {
    return "Ukuran lampiran maksimal 5 MB.";
  }
  if (!Number(file.size)) return "File lampiran kosong.";
  return "";
}
function fmtFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(1).replace(".", ",") + " KB";
  return (n / (1024 * 1024)).toFixed(1).replace(".", ",") + " MB";
}

/* ---------- Proyek prospek ---------- */
function projectById(id) { return state.projects.find((p) => p.id === id); }
/* Proyek lama bisa belum bernama (nama kosong, atau teks bawaan lama
   "Proyek tanpa nama"). Tampilkan label pengganti, jangan kosong. */
function isUnnamedProject(p) {
  const nama = String((p && p.nama) || "").trim();
  return !nama || nama.toLowerCase() === "proyek tanpa nama";
}
function projectDisplayName(p) {
  return isUnnamedProject(p) ? "Proyek tanpa nama" : String(p.nama).trim();
}
function projectName(id) {
  const p = projectById(id);
  return p ? projectDisplayName(p) : "Tanpa proyek";
}
function createProject(data) {
  const kataKunci = String((data && data.kataKunci) || "").trim();
  const area = String((data && data.area) || "").trim();
  const nama = String((data && data.nama) || "").trim() ||
    [kataKunci, area].filter(Boolean).join(" ") || "Proyek baru";
  const project = {
    id: (data && data.id && !projectById(data.id)) ? data.id
      : ("P" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)),
    nama,
    kataKunci,
    area,
    maksHasil: MAKS_HASIL_OPTIONS.includes(Number(data && data.maksHasil))
      ? Number(data.maksHasil) : 20,
    dibuatPada: (data && data.dibuatPada) || new Date().toISOString(),
  };
  state.projects.push(project);
  saveState();
  return project;
}
function updateProject(id, data) {
  const project = projectById(id);
  if (!project) return null;
  project.nama = String(data.nama || "").trim() ||
    [data.kataKunci, data.area].filter(Boolean).join(" ").trim() || project.nama;
  /* Form proyek kini nama saja; nilai lama kataKunci/area/maksHasil
     dipertahankan, hanya diubah bila pemanggil memang mengirimnya. */
  if ("kataKunci" in data) project.kataKunci = String(data.kataKunci || "").trim();
  if ("area" in data) project.area = String(data.area || "").trim();
  if ("maksHasil" in data && MAKS_HASIL_OPTIONS.includes(Number(data.maksHasil))) {
    project.maksHasil = Number(data.maksHasil);
  }
  saveState();
  return project;
}
/* Hapus proyek: lead tidak ikut terhapus, menjadi tanpa proyek.
   Mengembalikan lead yang berubah (untuk sinkronisasi). */
function deleteProject(id) {
  const idx = state.projects.findIndex((p) => p.id === id);
  if (idx < 0) return null;
  const [removed] = state.projects.splice(idx, 1);
  const changed = [];
  for (const lead of state.leads) {
    if (lead.projectId === id) { lead.projectId = ""; changed.push(lead); }
  }
  if (prospekFilter.projectId === id) prospekFilter.projectId = "";
  if (crmFilter.projectId === id) crmFilter.projectId = "";
  saveState();
  return { project: removed, changedLeads: changed };
}
function projectLeads(projectId) {
  return state.leads.filter((l) => (l.projectId || "") === (projectId || ""));
}
function projectStats(projectId) {
  const leads = projectLeads(projectId);
  const crm = leads.filter((l) => l.inCRM);
  const deals = crm.filter((l) => isDealStage(l.status));
  return {
    prospek: leads.length,
    masukCRM: crm.length,
    dihubungi: crm.filter((l) =>
      Math.max(Number(l.maxStatusRank) || 0, progressRank(l.status)) >= 1).length,
    closing: deals.length,
    nilaiDeal: deals.reduce((s, l) => s + (Number(l.nilaiDeal) || 0), 0),
  };
}
/* Beri nama grup "Tanpa proyek": buat proyek baru lalu pindahkan semua
   lead tanpa proyek ke proyek itu. Mengembalikan proyek + lead yang
   berubah (untuk sinkronisasi); null bila tidak ada lead tanpa proyek. */
function createProjectFromTanpa(data) {
  const moved = projectLeads("");
  if (!moved.length) return null;
  const project = createProject(data);
  for (const lead of moved) lead.projectId = project.id;
  if (prospekFilter.projectId === "__tanpa") prospekFilter.projectId = project.id;
  if (crmFilter.projectId === "__tanpa") crmFilter.projectId = project.id;
  saveState();
  return { project, movedLeads: moved };
}
/* Baris laporan per proyek, termasuk "Tanpa proyek" bila ada lead-nya. */
function projectReportRows() {
  const rows = state.projects.map((p) => ({ id: p.id, nama: projectDisplayName(p), ...projectStats(p.id) }));
  const tanpa = projectStats("");
  if (tanpa.prospek) rows.push({ id: "", nama: "Tanpa proyek", ...tanpa });
  return rows;
}

function followupDue(lead) {
  const nearest = nearestFollowup(lead);
  return !!nearest && followupDateStr(nearest) <= todayStr();
}
function dueFollowups() {
  return state.leads.filter(followupDue)
    .sort((a, b) => String(nearestFollowup(a).jadwal)
      .localeCompare(String(nearestFollowup(b).jadwal)));
}
function projectPill(lead) {
  if (!lead.projectId || !projectById(lead.projectId)) return "";
  return '<span class="pill project">' + esc(projectName(lead.projectId)) + "</span>";
}
function waLink(lead) {
  if (isJanganDihubungi(lead)) return '<span class="hint">Jangan dihubungi</span>';
  if (!isValidMobilePhone(lead.telepon)) {
    return '<span class="hint" title="Prospek ini belum punya nomor HP valid">Tanpa nomor WA</span>';
  }
  return '<a class="btn btn-sm" href="https://wa.me/' + waNumber(lead.telepon) + '" target="_blank" rel="noopener">WhatsApp</a>';
}
/* Keterangan status WhatsApp hasil pengecekan gateway (tombol Cek
   WhatsApp): teks kecil sederhana, dot berwarna + label, di bawah
   nomor. Hanya untuk nomor HP valid; belum dicek netral.
   Mode ikon (tab Prospek): cukup tanda saja — centang hijau untuk
   WA aktif, silang merah untuk tidak aktif, tanda tanya abu untuk
   belum dicek; artinya dijelaskan lewat tooltip. */
function waBadge(lead, iconOnly) {
  if (!isValidMobilePhone(lead.telepon)) return "";
  const when = lead.waCheckedAt ? "Dicek " + fmtDate(String(lead.waCheckedAt).slice(0, 10)) : "";
  if (lead.waStatus === "aktif") {
    if (iconOnly) {
      return '<span class="wa-mark wa-aktif" role="img" aria-label="WA aktif" title="WA aktif' +
        (when ? " — " + esc(when) : "") + '">✓</span>';
    }
    return '<span class="wa-status wa-aktif" title="' + esc(when) + '"><span class="wa-dot"></span>WA aktif</span>';
  }
  if (lead.waStatus === "tidak_aktif") {
    if (iconOnly) {
      return '<span class="wa-mark wa-tidak" role="img" aria-label="WA tidak aktif" title="WA tidak aktif' +
        (when ? " — " + esc(when) : "") + '">✕</span>';
    }
    return '<span class="wa-status wa-tidak" title="' + esc(when) + '"><span class="wa-dot"></span>WA tidak aktif</span>';
  }
  if (iconOnly) {
    return '<span class="wa-mark wa-belum" role="img" aria-label="Belum dicek" ' +
      'title="Belum dicek — belum pernah dicek dengan tombol Cek WhatsApp">?</span>';
  }
  return '<span class="wa-status wa-belum" title="Belum pernah dicek dengan tombol Cek WhatsApp">' +
    '<span class="wa-dot"></span>Belum dicek</span>';
}
function statusPill(lead) {
  if (!lead.inCRM) return '<span class="hint">Belum masuk CRM</span>';
  return '<span class="pill status">' + esc(lead.status) + "</span>";
}
function emptyState(title, body, actionHtml) {
  return '<div class="card empty"><strong>' + esc(title) + "</strong><p>" + esc(body) + "</p>" +
    (actionHtml || "") + "</div>";
}
function emptyImportActions() {
  return '<div class="empty-actions">' +
    '<button class="btn btn-primary" type="button" data-empty-action="manual">+ Tambah manual</button>' +
    '<button class="btn" type="button" data-empty-action="import">Import CSV</button>' +
    '<button class="btn" type="button" data-empty-action="template">Unduh Template CSV</button>' +
    '<button class="btn" type="button" data-empty-action="sample">Muat Data Contoh</button></div>';
}
function barRows(entries, total) {
  if (!entries.length) return '<p class="hint">Belum ada data.</p>';
  return entries.map(([label, n]) => {
    const pct = total ? Math.round((n / total) * 100) : 0;
    return '<div class="bar-row"><span>' + esc(label) + '</span>' +
      '<span class="bar-track"><span class="bar-fill" style="display:block;width:' + pct + '%"></span></span>' +
      '<span class="bar-val">' + n + " · " + pct + "%</span></div>";
  }).join("");
}

/* ---------- Dashboard ---------- */
/* Ikon chip kartu statistik dashboard (SVG garis, currentColor). */
const DASH_ICONS = {
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.4"/><path d="M3.5 19.5c.7-3 2.8-4.5 5.5-4.5s4.8 1.5 5.5 4.5"/><path d="M15.5 5.2a3.4 3.4 0 0 1 0 5.9M17.8 15.3c1.5.7 2.4 2 2.8 4.2"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9A1.5 1.5 0 0 1 18.5 16H9l-5 4z"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.4 2.4 4.6-5"/></svg>',
};

function viewDashboard() {
  const leads = state.leads;
  const crm = crmLeads();
  const today = todayStr();
  const belumDihubungi = crm.filter((l) => l.status === firstStageName()).length;
  /* Menunggu follow-up: sudah melewati tahap pertama, belum closing/
     gagal, dan punya follow-up terjadwal yang belum selesai,
     termasuk yang jadwalnya masih di masa depan. */
  const menungguFollowup = crm.filter((l) =>
    progressRank(l.status) >= 1 && !isDealStage(l.status) &&
    nearestFollowup(l)).length;
  const deal = crm.filter((l) => isDealStage(l.status));
  const totalDeal = deal.reduce((s, l) => s + (Number(l.nilaiDeal) || 0), 0);
  const closingPct = crm.length ? Math.round((deal.length / crm.length) * 100) : 0;
  const scheduled = pendingFollowups();
  const aktivitasHariIni = scheduled.filter((x) => followupDateStr(x.followup) === today).length;
  const aktivitasTerlambat = scheduled.filter((x) => followupDateStr(x.followup) < today).length;
  const due = dueFollowups();
  const statusEntries = STATUSES.map((s) => [s, crm.filter((l) => l.status === s).length]);
  const projectRows = projectReportRows();
  const pct = (n, total) => total ? Math.round((n / total) * 100) : 0;

  const statCard = (tone, icon, label, num, desc, goto, gotoLabel) => `
    <button type="button" class="card dash-stat dash-stat-${tone}" data-dash-goto="${goto}"
      title="${esc(gotoLabel)}" aria-label="${esc(label + ": " + num + ". " + gotoLabel)}">
      <span class="dash-stat-top"><span class="dash-stat-label">${esc(label)}</span>
        <span class="dash-stat-chip" aria-hidden="true">${icon}</span></span>
      <span class="dash-stat-num">${num}</span>
      <span class="dash-stat-desc">${esc(desc)}</span>
    </button>`;

  const projectSummary = projectRows.length ? `
    <div class="dash-project-table-wrap"><table class="dash-project-table">
      <thead><tr><th>Proyek</th><th>Prospek</th>
        <th>Masuk CRM</th><th>Closing</th><th>Konversi</th><th>Nilai deal</th></tr></thead>
      <tbody>${projectRows.map((r) => `<tr>
        <td class="dash-project-name">${esc(r.nama)}</td>
        <td>${r.prospek}</td>
        <td>${r.masukCRM} <span class="hint">(${pct(r.masukCRM, r.prospek)}%)</span></td>
        <td>${r.closing}</td>
        <td>${pct(r.closing, r.prospek)}%</td>
        <td>${esc(fmtRupiah(r.nilaiDeal))}</td>
      </tr>`).join("")}</tbody>
    </table></div>`
    : `<div class="daftar-empty"><strong>Belum ada proyek terdaftar</strong>
        <p>Buat proyek di menu Proyek, lalu import CSV lead ke proyek tersebut.</p>
        ${leads.length ? "" : emptyImportActions()}</div>`;

  return `
  <div class="dash-stats">
    ${statCard("teal", DASH_ICONS.users, "Total prospek di CRM", crm.length,
      "Seluruh prospek di CRM.", "crm", "Buka menu CRM")}
    ${statCard("amber", DASH_ICONS.chat, firstStageName(), belumDihubungi,
      "Masih di tahap awal.", "crm", "Buka menu CRM")}
    ${statCard("red", DASH_ICONS.clock, "Menunggu follow-up", menungguFollowup,
      "Sudah dihubungi · follow-up terjadwal.", "aktivitas", "Buka menu Aktivitas")}
    ${statCard("green", DASH_ICONS.check, "Total closing", deal.length,
      closingPct + "% dari prospek CRM · nilai deal " + fmtRupiah(totalDeal),
      "crm", "Buka menu CRM")}
  </div>
  <div class="card daftar-card dash-card">
    <div class="daftar-head">
      <div>
        <h3 class="card-title-lg">Tindak lanjut penjualan</h3>
      </div>
      <button class="btn dash-outline-btn" type="button" data-dash-goto="aktivitas">Buka aktivitas</button>
    </div>
    <div class="dash-activity-rows">
      <button type="button" class="dash-activity-row dash-activity-amber" data-dash-goto="aktivitas"
        aria-label="Aktivitas hari ini: ${aktivitasHariIni}. Buka menu Aktivitas">
        <strong>${aktivitasHariIni}</strong><span>Aktivitas hari ini</span></button>
      <button type="button" class="dash-activity-row dash-activity-red" data-dash-goto="aktivitas"
        aria-label="Aktivitas terlambat: ${aktivitasTerlambat}. Buka menu Aktivitas">
        <strong>${aktivitasTerlambat}</strong><span>Aktivitas terlambat</span></button>
    </div>
  </div>
  <div class="card daftar-card dash-card">
    <div class="daftar-head">
      <div>
        <h3 class="card-title-lg">Ringkasan Proyek Terdaftar</h3>
      </div>
      <button class="dash-text-link" type="button" data-dash-goto="proyek">Kelola di Menu Proyek <span aria-hidden="true">›</span></button>
    </div>
    ${projectSummary}
  </div>
  <div class="grid grid-2 dash-extra">
    <div class="card"><h2>Lead per Wilayah</h2>${leads.length
      ? barRows(countBy(leads, (l) => l.wilayah), leads.length)
      : '<p class="hint">Belum ada data lead.</p>'}</div>
    <div class="card"><h2>Lead per Tier</h2>${leads.length
      ? barRows(countBy(leads, (l) => "Tier " + (l.tier || "-")), leads.length)
      : '<p class="hint">Belum ada data lead.</p>'}</div>
    <div class="card"><h2>Status CRM</h2>${crm.length
      ? barRows(statusEntries, crm.length)
      : '<p class="hint">Belum ada prospek di CRM.</p>'}
      <p class="dash-lead-summary">Total lead ${leads.length} · ${leads.length - crm.length} belum masuk CRM</p></div>
    <div class="card"><h2>Follow-up Terdekat</h2>${due.length ? due.slice(0, 5).map((l) =>
      '<p class="dash-followup-item"><strong>' + esc(l.nama) + '</strong> — ' +
      esc(nearestFollowup(l).tindakan || "Follow-up") +
      ' <span class="hint">(' + esc(fmtFollowupWhen(nearestFollowup(l))) + ")</span></p>").join("")
      : '<p class="hint">Tidak ada follow-up yang jatuh tempo. Jadwalkan dari detail prospek.</p>'}</div>
  </div>`;
}

/* ---------- Prospek ---------- */
const prospekFilter = {
  q: "", wilayah: "", kota: "", kategori: "",
  wa: "", projectId: "", sort: "skor-desc",
};

/* Pool tab Prospek: hanya lead yang BELUM masuk CRM. Klik "+ CRM" /
   "Masukkan ke CRM" memindahkan barisnya ke tab CRM (hilang dari sini);
   dikeluarkan dari CRM membuatnya kembali tampil di sini. */
function prospekPool() {
  return state.leads.filter((l) => !l.inCRM);
}

/* projectId filter: "" = semua proyek, "__tanpa" = tanpa proyek. */
function matchProjectFilter(lead, projectFilter) {
  if (!projectFilter) return true;
  if (projectFilter === "__tanpa") return !lead.projectId;
  return lead.projectId === projectFilter;
}
function projectFilterOptions(allLabel) {
  const opts = [["", allLabel]];
  for (const p of state.projects) {
    opts.push([p.id, projectDisplayName(p) + " (" +
      projectLeads(p.id).filter((l) => !l.inCRM).length + ")"]);
  }
  opts.push(["__tanpa", "Tanpa proyek (" +
    projectLeads("").filter((l) => !l.inCRM).length + ")"]);
  return opts;
}
function ratingNum(value) {
  /* Rating desimal: "4,9" maupun "4.9" sama-sama 4.9. */
  return Number(String(value == null ? "" : value).replace(",", ".")) || 0;
}
function ulasanNum(value) {
  /* Jumlah ulasan bilangan bulat: "1.250" maupun "1,250" sama-sama 1250. */
  return Number(String(value == null ? "" : value).replace(/\D/g, "")) || 0;
}
function hasRatingData() {
  return state.leads.some((l) => ratingNum(l.rating) > 0);
}
function hasUlasanData() {
  return state.leads.some((l) => ulasanNum(l.ulasan) > 0);
}

function filteredProspek() {
  const f = prospekFilter;
  const q = f.q.trim().toLowerCase();
  let list = prospekPool().filter((l) => {
    if (q && !(l.nama + " " + l.alamat + " " + l.telepon + " " + l.kota + " " +
      l.wilayah + " " + l.kategori + " " + (l.usernameSosmed || "") + " " +
      (l.sumberKontak || "") + " " + projectName(l.projectId)).toLowerCase().includes(q)) return false;
    if (!matchProjectFilter(l, f.projectId)) return false;
    if (f.wa === "ada" && !isValidMobilePhone(l.telepon)) return false;
    if (f.wa === "tidak" && isValidMobilePhone(l.telepon)) return false;
    if (f.wa === "aktif" && l.waStatus !== "aktif") return false;
    if (f.wa === "tidak_aktif" && l.waStatus !== "tidak_aktif") return false;
    if (f.wa === "belum" && !(isValidMobilePhone(l.telepon) && !l.waStatus)) return false;
    if (f.wilayah && l.wilayah !== f.wilayah) return false;
    if (f.kota && l.kota !== f.kota) return false;
    if (f.kategori && l.kategori !== f.kategori) return false;
    return true;
  });
  const by = {
    "skor-desc": (a, b) => b.skor - a.skor || a.nama.localeCompare(b.nama, "id"),
    "skor-asc": (a, b) => a.skor - b.skor || a.nama.localeCompare(b.nama, "id"),
    "nama": (a, b) => a.nama.localeCompare(b.nama, "id"),
    "nama-desc": (a, b) => b.nama.localeCompare(a.nama, "id"),
    "ulasan-desc": (a, b) => ulasanNum(b.ulasan) - ulasanNum(a.ulasan) || b.skor - a.skor,
    "ulasan-asc": (a, b) => ulasanNum(a.ulasan) - ulasanNum(b.ulasan) || b.skor - a.skor,
    "wilayah": (a, b) => (a.wilayah + a.kota).localeCompare(b.wilayah + b.kota, "id") || b.skor - a.skor,
  };
  return list.sort(by[f.sort] || by["skor-desc"]);
}

function filterSelect(id, label, options, value) {
  return "<div><label for=\"" + id + "\">" + label + "</label><select id=\"" + id + "\">" +
    options.map(([v, t]) => '<option value="' + esc(v) + '"' + (v === value ? " selected" : "") + ">" + esc(t) + "</option>").join("") +
    "</select></div>";
}


function viewProspek() {
  if (!state.leads.length) {
    return emptyState("Belum ada data lead",
      "Tambah prospek manual satu per satu, Import CSV untuk memuat file lead Anda, atau Muat Data Contoh untuk mencoba aplikasinya.",
      emptyImportActions());
  }
  const pool = prospekPool();
  if (!pool.length) {
    return emptyState("Semua prospek sudah di CRM",
      "Tidak ada prospek tersisa di tab ini — semuanya sudah dipindahkan ke CRM. " +
      "Keluarkan prospek dari CRM untuk menampilkannya lagi di sini, atau tambah prospek baru secara manual / lewat Import CSV.",
      '<div class="empty-actions"><button class="btn btn-primary" id="tambahManualBtn" type="button">+ Tambah manual</button>' +
      '<button class="btn" id="tambahProspekBtn" type="button">Import CSV</button></div>');
  }
  const f = prospekFilter;
  for (const [key, values] of [["wilayah", pool.map((l) => l.wilayah)],
      ["kota", pool.map((l) => l.kota)], ["kategori", pool.map((l) => l.kategori)],
      ]) {
    if (f[key] && !values.includes(f[key])) f[key] = "";
  }
  if (f.projectId && f.projectId !== "__tanpa" && !projectById(f.projectId)) f.projectId = "";
  for (const id of [...selectedIds]) { const l = leadById(id); if (!l || l.inCRM) selectedIds.delete(id); }
  const list = filteredProspek();
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  if (prospekPage > pages) prospekPage = pages;
  const start = (prospekPage - 1) * PAGE_SIZE;
  const pageItems = list.slice(start, start + PAGE_SIZE);
  const opts = (values, allLabel) => [["", allLabel], ...values.map((v) => [v, v])];
  const waCount = list.filter((l) => isValidMobilePhone(l.telepon)).length;
  const waAktifCount = list.filter((l) => isValidMobilePhone(l.telepon) && l.waStatus === "aktif").length;
  const waCheckedCount = list.filter((l) => isValidMobilePhone(l.telepon) && l.waStatus).length;
  const waSubtitle = waCheckedCount
    ? waAktifCount + " WA aktif"
    : waCount + " punya nomor WA";
  /* Filter aktif (di luar sortir): untuk badge pada tombol toggle saat
     field filter disembunyikan, agar jelas daftar sedang terfilter. */
  const activeFilterCount = ["q", "wa", "projectId", "wilayah",
    "kota", "kategori"].filter((k) => f[k]).length;

  const trashIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16"/><path d="M9.5 7V4.8A.8.8 0 0 1 10.3 4h3.4a.8.8 0 0 1 .8.8V7"/><path d="M6.5 7l.9 12.2A1.8 1.8 0 0 0 9.2 21h5.6a1.8 1.8 0 0 0 1.8-1.8L17.5 7"/><path d="M10 11.5v5M14 11.5v5"/></svg>';
  const pinIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-6.5-5.4-6.5-10.4A6.5 6.5 0 0 1 12 4a6.5 6.5 0 0 1 6.5 6.6C18.5 15.6 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.3"/></svg>';

  const rows = pageItems.map((l, i) => {
    const meta = [l.kategori, [l.kota, l.wilayah].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
    const waWhen = l.waCheckedAt ? " — Dicek " + fmtDate(String(l.waCheckedAt).slice(0, 10)) : "";
    const waAktif = isValidMobilePhone(l.telepon) && l.waStatus === "aktif";
    const waTitle = !isValidMobilePhone(l.telepon) ? ""
      : waAktif ? "WA aktif" + waWhen
      : l.waStatus === "tidak_aktif" ? "WA tidak aktif" + waWhen
      : "Belum dicek — belum pernah dicek dengan tombol Cek WhatsApp";
    const proyek = l.projectId && projectById(l.projectId) ? projectName(l.projectId) : "";
    return `
    <tr>
      <td class="col-no">${start + i + 1}</td>
      <td class="col-check"><input type="checkbox" class="row-check check-input" data-id="${esc(l.id)}" ${selectedIds.has(l.id) ? "checked" : ""} aria-label="Pilih ${esc(l.nama)}"></td>
      <td class="col-name">
        <button type="button" class="prospek-name" data-action="detail" data-id="${esc(l.id)}" title="${esc(l.nama)} — lihat detail prospek">${esc(l.nama)}</button>
        ${meta ? `<div class="prospek-meta-line"><span class="sub sub-meta" title="${esc(meta)}">${esc(meta)}</span></div>` : ""}
        ${l.alamat ? `<div class="sub sub-addr" title="${esc(l.alamat)}">${esc(l.alamat)}</div>` : ""}
      </td>
      <td class="col-project">${proyek
        ? `<span class="project-name" title="${esc(proyek)}">${esc(proyek)}</span>`
        : '<span class="hint">Tanpa proyek</span>'}</td>
      <td class="col-phone">${l.telepon
        ? `<span class="phone-num${waAktif ? " wa-aktif-num" : ""}"${waTitle ? ` title="${esc(waTitle)}" aria-label="${esc(l.telepon)} — ${esc(waTitle)}"` : ""}>${esc(l.telepon)}</span>`
        : (usernameDisplay(l)
          ? `<span class="username-num" title="${esc([l.sumberKontak, usernameDisplay(l)].filter(Boolean).join(" · "))}">${esc(usernameDisplay(l))}</span>`
          : '<span class="hint">—</span>')}
        ${l.preferensi === "Jangan dihubungi"
          ? '<div class="sub"><span class="hint">Jangan dihubungi</span></div>'
          : (!isValidMobilePhone(l.telepon) && usernameDisplay(l)
            ? `<div class="sub"><span class="hint">${esc(l.sumberKontak || "Media sosial")} · belum ada nomor HP</span></div>`
            : (l.telepon && !isValidMobilePhone(l.telepon)
              ? '<div class="sub"><span class="hint">Bukan nomor HP valid</span></div>'
              : ""))}</td>
      <td class="col-maps">${safeHttpUrl(l.maps)
        ? `<a class="maps-btn maps-icon-btn" href="${esc(safeHttpUrl(l.maps))}" target="_blank" rel="noopener" title="Buka Google Maps" aria-label="Buka Google Maps ${esc(l.nama)}">${pinIcon}</a>`
        : '<span class="hint">—</span>'}</td>
      <td class="col-aksi"><div class="row-actions prospek-actions">
        <button type="button" class="crm-add-btn" data-action="to-crm" data-id="${esc(l.id)}" title="Pindahkan ${esc(l.nama)} ke CRM">+ CRM</button>
        <button type="button" class="trash-btn" data-action="delete-lead" data-id="${esc(l.id)}" title="Hapus prospek" aria-label="Hapus ${esc(l.nama)}">${trashIcon}</button>
      </div></td>
    </tr>`;
  }).join("");

  /* Cakupan pilihan: checkbox header memilih halaman ini saja; bila
     seluruh halaman terpilih dan hasil filter lebih banyak, tawarkan
     memilih semua hasil filter (untuk hapus massal lintas halaman). */
  const pageAllSelected = pageItems.length > 0 &&
    pageItems.every((l) => selectedIds.has(l.id));
  const allFilteredSelected = list.length > 0 &&
    list.every((l) => selectedIds.has(l.id));
  const selectionLabel = allFilteredSelected && list.length > PAGE_SIZE
    ? "Semua " + list.length + " prospek hasil filter dipilih"
    : selectedIds.size + " prospek dipilih";

  const sortOptions = [
    ["skor-desc", "Skor tertinggi"], ["skor-asc", "Skor terendah"],
    ["ulasan-desc", "Ulasan terbanyak"], ["ulasan-asc", "Ulasan tersedikit"],
    ["nama", "Nama (A–Z)"], ["nama-desc", "Nama (Z–A)"], ["wilayah", "Wilayah"],
  ];
  const sortArrow = (asc, desc) => f.sort === desc ? " ↓" : f.sort === asc ? " ↑" : " ↕";

  return `
  <div class="card prospek-card">
    <div class="prospek-head">
      <div>
        <h2 class="card-title-lg">Daftar prospek</h2>
        <p class="card-sub">${list.length} dari ${pool.length} prospek belum masuk CRM ditampilkan · ${waSubtitle}</p>
      </div>
      <div class="prospek-head-actions">
        <button class="btn filter-toggle-btn" id="toggleFiltersBtn" type="button"
          aria-expanded="${prospekFiltersVisible ? "true" : "false"}" aria-controls="prospekFilterPanel"
          title="${prospekFiltersVisible ? "Sembunyikan field filter" : "Tampilkan field filter"}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16l-6.2 7.2v5.3l-3.6 2v-7.3L4 5z"/></svg>
          <span id="toggleFiltersLabel">${prospekFiltersVisible ? "Sembunyikan filter" : "Tampilkan filter"}</span>${!prospekFiltersVisible && activeFilterCount ? `<span class="filter-active-badge" title="${activeFilterCount} filter aktif">${activeFilterCount}</span>` : ""}
          <svg class="filter-toggle-chevron${prospekFiltersVisible ? " is-open" : ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
        </button>
        <button class="btn" id="exportBtn" type="button">Export CSV (${list.length})</button>
        <button class="btn" id="tambahManualBtn" type="button"
          title="Tambah satu prospek secara manual">+ Tambah manual</button>
        <button class="btn" id="tambahProspekBtn" type="button"
          title="Import banyak prospek dari file CSV">Import CSV</button>
        <button class="btn btn-primary" id="cekWaBtn" type="button"
          title="Cek apakah nomor terdaftar aktif di WhatsApp (maks 50 sekali cek). Bila ada prospek dipilih, yang dicek hanya yang dipilih; bila tidak, prospek tampil yang belum dicek. Butuh login dan gateway WhatsApp terhubung (WuzAPI/Fonnte).">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5a8.5 8.5 0 0 0-7.3 12.8L3.5 20.5l4.3-1.1A8.5 8.5 0 1 0 12 3.5z"/><path d="M8.8 8.6c.2-.5.5-.5.8-.5h.6c.2 0 .4.1.5.4l.7 1.7c.1.2 0 .4-.1.6l-.5.6c.6 1.2 1.6 2.2 2.8 2.8l.6-.5c.2-.1.4-.2.6-.1l1.7.7c.3.1.4.3.4.5v.6c0 .3-.1.6-.5.8-2.9 1.1-7.6-3.6-6.5-6.5.1-.4.3-.6.5-.8z" fill="currentColor" stroke="none"/></svg>
          Cek WhatsApp</button>
      </div>
    </div>
    <div class="prospek-filter-panel${prospekFiltersVisible ? "" : " is-hidden"}" id="prospekFilterPanel">
     <div class="prospek-filter-panel-inner">
    <div class="prospek-filters">
      <select id="fWa" aria-label="Filter status WhatsApp">
        <option value="" ${!f.wa ? "selected" : ""}>Semua status WA</option>
        <option value="aktif" ${f.wa === "aktif" ? "selected" : ""}>WA aktif</option>
        <option value="tidak_aktif" ${f.wa === "tidak_aktif" ? "selected" : ""}>WA tidak aktif</option>
        <option value="belum" ${f.wa === "belum" ? "selected" : ""}>Belum dicek</option>
        <option value="ada" ${f.wa === "ada" ? "selected" : ""}>Punya nomor WA</option>
        <option value="tidak" ${f.wa === "tidak" ? "selected" : ""}>Tanpa nomor WA valid</option>
      </select>
      <select id="fSort" aria-label="Urutkan prospek">
        ${sortOptions.map(([v, t]) => `<option value="${v}" ${f.sort === v ? "selected" : ""}>${t}</option>`).join("")}
      </select>
      <div class="prospek-search">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>
        <input id="fQ" type="search" value="${esc(f.q)}" placeholder="Cari nama, alamat, no hp..." aria-label="Cari nama, alamat, atau nomor HP">
      </div>
    </div>
    <div class="prospek-filters-sub">
      ${filterSelect("fProyek", "Proyek", projectFilterOptions("Semua proyek"), f.projectId)}
      ${filterSelect("fWilayah", "Wilayah", opts(uniqueSorted(pool.map((l) => l.wilayah)), "Semua wilayah"), f.wilayah)}
      ${filterSelect("fKota", "Kota/Kabupaten", opts(uniqueSorted(pool.map((l) => l.kota)), "Semua kota"), f.kota)}
      ${filterSelect("fKategori", "Kategori", opts(uniqueSorted(pool.map((l) => l.kategori)), "Semua kategori"), f.kategori)}
    </div>
     </div>
    </div>
    ${selectedIds.size ? `<div class="bulkbar"><strong>${selectionLabel}</strong>
      ${pageAllSelected && !allFilteredSelected && list.length > pageItems.length
        ? `<button class="btn btn-sm" id="bulkSelectAllFilteredBtn" type="button">Pilih semua ${list.length} hasil filter</button>` : ""}
      <span class="bulkbar-actions">
      <button class="btn btn-sm btn-primary" id="bulkCrmBtn" type="button">Masukkan ke CRM</button>
      ${selectedIds.size >= 2 ? `<button class="btn btn-sm btn-danger" id="bulkDeleteBtn" type="button"
        title="Hapus ${selectedIds.size} prospek terpilih">Hapus terpilih (${selectedIds.size})</button>` : ""}
      <button class="btn btn-sm" id="bulkClearBtn" type="button">Batal pilih</button></span></div>` : ""}
    <div class="table-wrap prospek-table-wrap"><table class="prospek-table">
      <colgroup><col class="c-no"><col class="c-check"><col class="c-name"><col class="c-project"><col class="c-phone"><col class="c-maps"><col class="c-aksi"></colgroup>
      <thead><tr>
        <th class="col-no">No.</th>
        <th class="col-check"><input type="checkbox" id="checkAll" class="check-input" aria-label="Pilih semua di halaman ini" ${pageItems.length && pageItems.every((l) => selectedIds.has(l.id)) ? "checked" : ""}></th>
        <th><button type="button" class="th-sort" data-sort-toggle="nama" title="Urutkan nama bisnis">Nama Bisnis<span aria-hidden="true">${sortArrow("nama", "nama-desc")}</span></button></th>
        <th>Proyek</th>
        <th>No. Telepon / WA</th>
        <th>Maps</th><th class="col-aksi">Aksi</th>
      </tr></thead>
      <tbody>${rows || '<tr><td colspan="7" class="empty">Tidak ada lead yang cocok dengan filter.</td></tr>'}</tbody>
    </table></div>
    <div class="pagination">
      <span class="hint">Menampilkan ${list.length ? start + 1 : 0}–${Math.min(start + PAGE_SIZE, list.length)} dari ${list.length} lead</span>
      <button class="btn btn-sm" id="prevPage" ${prospekPage <= 1 ? "disabled" : ""}>← Sebelumnya</button>
      <span>Halaman ${prospekPage} dari ${pages}</span>
      <button class="btn btn-sm" id="nextPage" ${prospekPage >= pages ? "disabled" : ""}>Berikutnya →</button>
    </div>
  </div>`;
}

function bindProspek() {
  const onFilter = (id, key) => {
    const el = document.getElementById(id);
    if (!el) return;
    const apply = () => {
      if (prospekFilter[key] === el.value) return;
      if (el.type === "search") lastSearchCursor = el.selectionStart;
      prospekFilter[key] = el.value;
      if (key !== "sort") selectedIds.clear();
      prospekPage = 1; render(); restoreFocus(id);
    };
    el.addEventListener("input", apply);
    el.addEventListener("change", apply);
  };
  onFilter("fQ", "q"); onFilter("fWa", "wa");
  onFilter("fProyek", "projectId"); onFilter("fWilayah", "wilayah");
  onFilter("fKota", "kota");
  onFilter("fKategori", "kategori");
  onFilter("fSort", "sort");
  document.querySelectorAll("[data-sort-toggle]").forEach((b) => {
    b.onclick = () => {
      const kind = b.dataset.sortToggle;
      if (kind === "nama") prospekFilter.sort = prospekFilter.sort === "nama" ? "nama-desc" : "nama";
      prospekPage = 1; render();
    };
  });
  const prev = document.getElementById("prevPage");
  const next = document.getElementById("nextPage");
  if (prev) prev.onclick = () => { prospekPage--; render(); };
  if (next) next.onclick = () => { prospekPage++; render(); };
  const checkAll = document.getElementById("checkAll");
  if (checkAll) {
    const boxes = [...document.querySelectorAll(".row-check")];
    const checked = boxes.filter((cb) => cb.checked).length;
    checkAll.indeterminate = checked > 0 && checked < boxes.length;
  }
  if (checkAll) checkAll.onchange = () => {
    document.querySelectorAll(".row-check").forEach((cb) => {
      if (checkAll.checked) selectedIds.add(cb.dataset.id); else selectedIds.delete(cb.dataset.id);
    });
    render();
  };
  document.querySelectorAll(".row-check").forEach((cb) => {
    cb.onchange = () => {
      if (cb.checked) selectedIds.add(cb.dataset.id); else selectedIds.delete(cb.dataset.id);
      render();
    };
  });
  const bulk = document.getElementById("bulkCrmBtn");
  if (bulk) bulk.onclick = async () => {
    const changed = [];
    for (const id of selectedIds) {
      const lead = leadById(id);
      if (lead && !lead.inCRM) { lead.inCRM = true; lead.status = firstStageName(); changed.push(lead); }
    }
    const n = changed.length;
    selectedIds.clear();
    saveState(); await syncLeads(changed); render();
    showNotice(n ? n + " prospek dipindahkan ke CRM." : "Tidak ada prospek yang dipindahkan.");
  };
  const bulkClear = document.getElementById("bulkClearBtn");
  if (bulkClear) bulkClear.onclick = () => { selectedIds.clear(); render(); };
  const bulkSelectAllFiltered = document.getElementById("bulkSelectAllFilteredBtn");
  if (bulkSelectAllFiltered) bulkSelectAllFiltered.onclick = () => {
    for (const lead of filteredProspek()) selectedIds.add(lead.id);
    render();
  };
  const bulkDelete = document.getElementById("bulkDeleteBtn");
  if (bulkDelete) bulkDelete.onclick = () => {
    if (selectedIds.size) openProspekBulkDeleteConfirm([...selectedIds]);
  };
  const toggleFilters = document.getElementById("toggleFiltersBtn");
  if (toggleFilters) toggleFilters.onclick = () => {
    prospekFiltersVisible = !prospekFiltersVisible;
    /* Toggle langsung di DOM (tanpa render ulang) agar collapse-nya
       beranimasi; pilihan disimpan agar bertahan setelah refresh. */
    const panel = document.getElementById("prospekFilterPanel");
    if (panel) panel.classList.toggle("is-hidden", !prospekFiltersVisible);
    toggleFilters.setAttribute("aria-expanded", prospekFiltersVisible ? "true" : "false");
    toggleFilters.title = prospekFiltersVisible
      ? "Sembunyikan field filter" : "Tampilkan field filter";
    const label = document.getElementById("toggleFiltersLabel");
    if (label) label.textContent = prospekFiltersVisible
      ? "Sembunyikan filter" : "Tampilkan filter";
    const chevron = toggleFilters.querySelector(".filter-toggle-chevron");
    if (chevron) chevron.classList.toggle("is-open", prospekFiltersVisible);
    if (typeof persistUiState === "function") persistUiState();
    /* Badge filter aktif hanya saat tersembunyi: render ulang ringan
       khusus tombolnya tidak perlu — badge muncul pada render berikut;
       tapi agar langsung akurat, perbarui manual di sini. */
    const badge = toggleFilters.querySelector(".filter-active-badge");
    if (prospekFiltersVisible && badge) badge.remove();
    if (!prospekFiltersVisible && !badge) {
      const n = ["q", "wa", "projectId", "wilayah", "kota",
        "kategori"].filter((k) => prospekFilter[k]).length;
      if (n) {
        const el = document.createElement("span");
        el.className = "filter-active-badge";
        el.title = n + " filter aktif";
        el.textContent = n;
        toggleFilters.insertBefore(el, chevron || null);
      }
    }
  };
  const tambah = document.getElementById("tambahProspekBtn");
  if (tambah) tambah.onclick = () => openImportModal("");
  const tambahManual = document.getElementById("tambahManualBtn");
  if (tambahManual) tambahManual.onclick = () => openManualProspekModal();
  const cekWa = document.getElementById("cekWaBtn");
  if (cekWa) cekWa.onclick = () => checkWhatsApp(cekWa);
  const exp = document.getElementById("exportBtn");
  if (exp) exp.onclick = () => {
    const list = filteredProspek();
    downloadCSV("prospek-terfilter.csv", toCSV(EXPORT_HEADERS, list.map(leadToRow)));
    showNotice(list.length + " lead diexport ke CSV.");
  };
}

let lastSearchCursor = null;
function restoreFocus(id) {
  const el = document.getElementById(id);
  if (el && el.type === "search") {
    el.focus();
    const pos = lastSearchCursor == null ? el.value.length
      : Math.min(lastSearchCursor, el.value.length);
    try { el.setSelectionRange(pos, pos); } catch (e) {}
  }
}

/* ---------- Proyek prospek ---------- */
function viewProyek() {
  const cards = state.projects.map((p) => {
    const s = projectStats(p.id);
    const unnamed = isUnnamedProject(p);
    const displayName = projectDisplayName(p);
    const meta = [p.kataKunci, p.area].map((x) => String(x || "").trim()).filter(Boolean);
    if (p.dibuatPada) meta.push("dibuat " + fmtDate(String(p.dibuatPada).slice(0, 10)));
    return `<div class="project-item">
      <div class="project-head">
        <span class="project-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4l2 2.5h9A1.5 1.5 0 0 1 21 10v7.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/></svg></span>
        <div class="project-head-text">
          <h3${unnamed ? ' class="project-unnamed"' : ""} title="${esc(displayName)}">${esc(displayName)}</h3>
          ${meta.length ? `<p class="project-meta">${esc(meta.join(" · "))}</p>` : ""}
        </div>
      </div>
      <div class="project-stats">
        <div><strong>${s.prospek}</strong><span>Prospek</span></div>
        <div><strong>${s.masukCRM}</strong><span>Masuk CRM</span></div>
        <div><strong>${s.closing}</strong><span>Closing</span></div>
      </div>
      <div class="row-actions project-actions">
        <button class="btn btn-sm btn-primary" data-project-action="prospek" data-id="${esc(p.id)}">Lihat Prospek</button>
        <button class="btn btn-sm project-action-quiet" data-project-action="crm" data-id="${esc(p.id)}">Buka CRM</button>
        <button class="btn btn-sm project-action-quiet" data-project-action="import" data-id="${esc(p.id)}" title="Import CSV ke proyek ini">Import CSV</button>
        ${unnamed ? `<button class="btn btn-sm project-name-btn" type="button" data-project-action="edit" data-id="${esc(p.id)}">Beri nama</button>` : ""}
        <span class="project-actions-spacer" aria-hidden="true"></span>
        <button class="project-icon-btn" type="button" data-project-action="edit" data-id="${esc(p.id)}" title="Edit proyek" aria-label="Edit proyek ${esc(displayName)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3.5a2.8 2.8 0 0 1 4 4L8.5 20H4v-4.5z"/><path d="m14.5 6 4 4"/></svg></button>
        <button class="project-icon-btn project-delete-btn" type="button" data-project-action="delete" data-id="${esc(p.id)}" title="Hapus proyek" aria-label="Hapus proyek ${esc(displayName)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16"/><path d="M9.5 7V4.8A.8.8 0 0 1 10.3 4h3.4a.8.8 0 0 1 .8.8V7"/><path d="M6.5 7l.9 12.2A1.8 1.8 0 0 0 9.2 21h5.6a1.8 1.8 0 0 0 1.8-1.8L17.5 7"/><path d="M10 11.5v5M14 11.5v5"/></svg></button>
      </div>
    </div>`;
  }).join("");
  const tanpa = projectStats("");
  return `
  <div class="card daftar-card">
    <div class="daftar-head">
      <div>
        <h3 class="card-title-lg">Daftar Proyek</h3>
      </div>
      <div class="daftar-head-actions">
        <span class="count-badge">${state.projects.length} Proyek Aktif</span>
      </div>
    </div>
    ${state.projects.length
      ? `<div class="project-list">${cards}</div>`
      : `<div class="daftar-empty"><strong>Belum ada proyek</strong>
          <p>Buat proyek pertama, lalu import CSV lead ke proyek tersebut.</p></div>`}
    ${tanpa.prospek ? `<div class="project-item project-item-tanpa">
      <h3>Tanpa proyek</h3>
      <p class="project-meta project-meta-tanpa">${tanpa.prospek} lead belum tergabung ke proyek mana pun
        (${tanpa.masukCRM} masuk CRM).
        Beri nama proyek untuk memindahkan semuanya sekaligus, atau pindahkan
        satu per satu lewat detail prospek.</p>
      <div class="row-actions project-actions">
        <button class="btn btn-sm btn-primary" type="button" id="beriNamaTanpaBtn">Beri Nama Proyek</button>
        <button class="btn btn-sm" data-project-action="prospek" data-id="__tanpa">Lihat Prospek Tanpa Proyek</button>
      </div></div>` : ""}
  </div>
  <button class="project-fab" type="button" id="buatProyekBtn" title="Buat proyek" aria-label="Buat proyek">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
  </button>`;
}

function openProjectCreate() {
  document.getElementById("modalTitle").textContent = "Buat Proyek";
  document.getElementById("modalBody").innerHTML = `
    <form id="projectCreateForm">
      <div class="form-grid">
        <div><label for="cNama">Nama Proyek</label>
          <input id="cNama" placeholder="Contoh: Renovasi Depok" required></div>
      </div>
      <div class="modal-actions">
        <button class="btn btn-primary" type="submit">Buat Proyek</button>
        <button class="btn" type="button" id="projectCreateCancel">Batal</button>
      </div>
    </form>`;
  openModal("sm");
  document.getElementById("cNama").focus();
  document.getElementById("projectCreateCancel").onclick = closeDetail;
  document.getElementById("projectCreateForm").onsubmit = (e) => {
    e.preventDefault();
    const nama = document.getElementById("cNama").value.trim();
    if (!nama) {
      showNotice("Nama proyek wajib diisi.", true);
      document.getElementById("cNama").focus();
      return;
    }
    const project = createProject({ nama });
    syncProject(project);
    closeDetail();
    render();
    showNotice('Proyek "' + project.nama + '" dibuat. Import CSV untuk mengisi prospeknya.');
  };
}

function openProjectEdit(id) {
  const p = projectById(id);
  if (!p) return;
  const unnamed = isUnnamedProject(p);
  document.getElementById("modalTitle").textContent = unnamed ? "Beri Nama Proyek" : "Edit Proyek";
  document.getElementById("modalBody").innerHTML = `
    <form id="projectEditForm">
      <div class="form-grid">
        <div><label for="eNama">Nama Proyek</label>
          <input id="eNama" value="${unnamed ? "" : esc(p.nama)}" placeholder="Contoh: Renovasi Depok" required></div>
      </div>
      <div class="modal-actions">
        <button class="btn btn-primary" type="submit">Simpan Proyek</button>
        <button class="btn" type="button" id="projectEditCancel">Batal</button>
      </div>
    </form>`;
  openModal("sm");
  document.getElementById("eNama").focus();
  document.getElementById("projectEditCancel").onclick = closeDetail;
  document.getElementById("projectEditForm").onsubmit = (e) => {
    e.preventDefault();
    const namaBaru = document.getElementById("eNama").value.trim();
    if (!namaBaru) {
      showNotice("Nama proyek wajib diisi.", true);
      document.getElementById("eNama").focus();
      return;
    }
    const duplikat = state.projects.find((x) => x.id !== id && !isUnnamedProject(x) &&
      x.nama.trim().toLowerCase() === namaBaru.toLowerCase());
    if (duplikat) {
      showNotice('Nama "' + duplikat.nama + '" sudah dipakai proyek lain. Pakai nama yang berbeda.', true);
      document.getElementById("eNama").focus();
      return;
    }
    const updated = updateProject(id, { nama: namaBaru });
    if (!updated) { closeDetail(); render(); showNotice("Proyek sudah tidak ada.", true); return; }
    syncProject(updated);
    closeDetail();
    render();
    showNotice('Proyek "' + updated.nama + '" disimpan.');
  };
}

