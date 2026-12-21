"use strict";
/* RazoProspek — vanilla JS.
   Tanpa login: data hidup di localStorage browser (mode lokal).
   Setelah login Supabase: leads & templates tersinkron ke database
   (Row Level Security: tiap pengguna hanya mengakses datanya sendiri),
   localStorage tetap dipakai sebagai cache lokal. */

const STORAGE_KEY = "toolsProspekWebsite.v1";
const STATUSES = ["Belum dihubungi", "Dihubungi", "Tertarik", "Negosiasi", "Deal", "Tidak lanjut"];
const CSV_HEADERS = [
  "Skor", "Tier", "Wilayah", "Kota/Kabupaten", "Nama Usaha", "Kategori", "Alamat",
  "Telepon", "Link WA", "Status Website", "Jam Operasional Tercantum",
  "Muncul di Pencarian", "Listing dengan Telepon Sama", "Alasan Skor",
  "Cek di Google Maps", "Latitude", "Longitude", "Place ID",
];

const DEFAULT_TEMPLATES = [
  {
    id: "perkenalan",
    nama: "Perkenalan",
    isi: "Halo tim {{nama_bisnis}}, salam kenal.\n\nSaya menemukan profil usaha Bapak/Ibu di Google Maps. Saya membantu usaha lokal di {{kota}} yang belum punya website agar lebih mudah ditemukan dan dipercaya calon pelanggan.\n\nBoleh saya kirimkan informasi singkatnya untuk Bapak/Ibu pertimbangkan? Tidak ada kewajiban apa pun.",
  },
  {
    id: "penawaran",
    nama: "Penawaran singkat",
    isi: "Halo tim {{nama_bisnis}}, terima kasih sudah berkenan menerima pesan saya.\n\nUntuk usaha {{kategori}} seperti {{nama_bisnis}}, website sederhana bisa menampilkan layanan, galeri hasil kerja, testimoni, dan tombol WhatsApp dalam satu tautan yang rapi dibagikan ke calon pelanggan.\n\nKalau berkenan, saya bisa buatkan contoh tampilannya dulu. Boleh saya kirimkan contohnya?",
  },
  {
    id: "followup",
    nama: "Follow-up",
    isi: "Halo tim {{nama_bisnis}}, izin follow-up pesan saya sebelumnya soal website untuk usaha Bapak/Ibu di {{kota}}.\n\nKalau saat ini belum membutuhkan, tidak apa-apa — cukup balas saja, saya tidak akan mengganggu lagi. Kalau mau lihat contohnya dulu juga boleh, gratis.",
  },
];

/* Data contoh fiktif (sama dengan data/contoh-lead.csv) agar tombol
   "Muat Data Contoh" tetap jalan saat app.html dibuka via file://. */
const SAMPLE_CSV = [
  CSV_HEADERS.join(","),
  '95,A,Depok,Depok,CV Contoh Interior Satu,interior designer,"Jl. Contoh Raya No. 1, Depok",0800-0000-0001,https://wa.me/080000000001,Tidak ada website,Ya,4,1,"belum ada website; nomor HP (potensi WA); nama usaha punya brand",https://www.google.com/maps/search/?api=1&query=CV+Contoh+Interior+Satu+Depok,-6.400000,106.800000,contoh-1',
  '88,A,Bekasi,Bekasi,Studio Contoh Renovasi Dua,jasa renovasi,"Jl. Contoh Indah No. 2, Bekasi",0800-0000-0002,https://wa.me/080000000002,Tidak ada website,Ya,3,1,"belum ada website; nomor HP (potensi WA); ada Studio",https://www.google.com/maps/search/?api=1&query=Studio+Contoh+Renovasi+Dua+Bekasi,-6.240000,107.000000,contoh-2',
  '76,B,Jogja,Sleman,PT Contoh Desain Tiga,arsitek,"Jl. Contoh Asri No. 3, Sleman",0800-0000-0003,https://wa.me/080000000003,Tidak ada website,Tidak,2,1,"belum ada website; nomor HP (potensi WA)",https://www.google.com/maps/search/?api=1&query=PT+Contoh+Desain+Tiga+Sleman,-7.750000,110.380000,contoh-3',
].join("\n");

let state = loadState();
let currentView = "dashboard";
let prospekPage = 1;
const PAGE_SIZE = 25;
let selectedIds = new Set();
let crmMode = "pipeline"; // "pipeline" | "daftar"
let detailLeadId = null;

const MAKS_HASIL_OPTIONS = [10, 20, 50, 100];

function defaultState() {
  return { leads: [], projects: [], templates: JSON.parse(JSON.stringify(DEFAULT_TEMPLATES)) };
}

/* Pastikan state lama (sebelum fitur proyek) tetap valid. */
function normalizeState(s) {
  if (!Array.isArray(s.projects)) s.projects = [];
  s.projects = s.projects.filter((p) => p && p.id).map((p) => ({
    id: String(p.id),
    nama: p.nama || "",
    kataKunci: p.kataKunci || "",
    area: p.area || "",
    maksHasil: MAKS_HASIL_OPTIONS.includes(Number(p.maksHasil)) ? Number(p.maksHasil) : 20,
    dibuatPada: p.dibuatPada || "",
  }));
  const projectIds = new Set(s.projects.map((p) => p.id));
  for (const lead of s.leads) {
    if (!lead.projectId || !projectIds.has(lead.projectId)) lead.projectId = "";
    if (lead.rating == null) lead.rating = "";
    if (lead.ulasan == null) lead.ulasan = "";
  }
  return s;
}

function loadState() {
  try {
    if (typeof localStorage === "undefined") return defaultState();
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.leads)) return defaultState();
    if (!Array.isArray(parsed.templates) || !parsed.templates.length) {
      parsed.templates = JSON.parse(JSON.stringify(DEFAULT_TEMPLATES));
    }
    return normalizeState(parsed);
  } catch (e) {
    return defaultState();
  }
}

function saveState() {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    showNotice("Gagal menyimpan ke localStorage: " + e.message, true);
  }
}

/* ---------- Util ---------- */
function esc(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function uid() {
  return "L" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function normalizePhone(phone) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith("62")) digits = "0" + digits.slice(2);
  return digits;
}
function waNumber(phone) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  return digits;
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
  if (typeof document === "undefined") return;
  const el = document.getElementById("notice");
  if (!el) return;
  el.textContent = message;
  el.className = "notice" + (isError ? " error" : "");
  el.hidden = false;
  clearTimeout(showNotice._t);
  showNotice._t = setTimeout(() => { el.hidden = true; }, 6000);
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
/* Parser CSV RFC 4180: mendukung field berkutip berisi koma, kutip ganda
   yang di-escape (""), dan baris baru di dalam field. */
function parseCSV(text) {
  const rows = [];
  let row = [], field = "", inQuotes = false;
  const src = String(text || "").replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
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
  const s = String(value == null ? "" : value);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function toCSV(headers, rows) {
  return [headers, ...rows].map((r) => r.map(csvEscape).join(",")).join("\r\n");
}

function rowToLead(headers, cells) {
  const get = (name) => {
    const idx = headers.indexOf(name);
    return idx >= 0 ? String(cells[idx] || "").trim() : "";
  };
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
    rating: get("Rating"),
    ulasan: get("Jumlah Ulasan") || get("Ulasan"),
    projectId: "",
    inCRM: false,
    status: "Belum dihubungi",
    catatan: "",
    followupTanggal: "",
    followupTindakan: "",
    followupSelesai: false,
    preferensi: "Boleh dihubungi",
    nilaiDeal: 0,
    riwayat: [],
  };
}

function leadToRow(lead) {
  return [
    lead.skor, lead.tier, lead.wilayah, lead.kota, lead.nama, lead.kategori,
    lead.alamat, lead.telepon, lead.linkWA, lead.statusWebsite,
    lead.jamOperasional, lead.munculDiPencarian, lead.listingTeleponSama,
    lead.alasanSkor, lead.maps, lead.latitude, lead.longitude, lead.placeId,
  ];
}

/* Import teks CSV: deduplikasi berdasarkan nomor telepon ternormalisasi.
   Lead baru masuk ke proyek tujuan (projectId, "" = tanpa proyek).
   Lead duplikat yang belum berproyek ikut dimasukkan ke proyek tujuan.
   Mengembalikan {ditambah, duplikat, dilewati, diperbarui, leads}. */
function importCSVText(text, projectId) {
  const rows = parseCSV(text);
  if (rows.length < 2) throw new Error("CSV kosong atau hanya berisi header.");
  const headers = rows[0].map((h) => h.trim());
  const missing = ["Nama Usaha", "Telepon"].filter((h) => !headers.includes(h));
  if (missing.length) {
    throw new Error("Kolom wajib tidak ditemukan: " + missing.join(", ") +
      ". Pastikan format CSV sama dengan data/contoh-lead.csv.");
  }
  const targetProjectId = projectId && projectById(projectId) ? projectId : "";
  const existingByPhone = new Map();
  for (const l of state.leads) {
    const key = normalizePhone(l.telepon);
    if (key && !existingByPhone.has(key)) existingByPhone.set(key, l);
  }
  const added = [];
  let ditambah = 0, duplikat = 0, dilewati = 0, diperbarui = 0;
  for (const cells of rows.slice(1)) {
    const lead = rowToLead(headers, cells);
    const phoneKey = normalizePhone(lead.telepon);
    if (!lead.nama || !phoneKey) { dilewati++; continue; }
    if (existingByPhone.has(phoneKey)) {
      duplikat++;
      const existingLead = existingByPhone.get(phoneKey);
      if (targetProjectId && !existingLead.projectId) {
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

/* ---------- Proyek pencarian ---------- */
function projectById(id) { return state.projects.find((p) => p.id === id); }
function projectName(id) {
  const p = projectById(id);
  return p ? p.nama : "Tanpa proyek";
}
function createProject(data) {
  const kataKunci = String((data && data.kataKunci) || "").trim();
  const area = String((data && data.area) || "").trim();
  const nama = String((data && data.nama) || "").trim() ||
    [kataKunci, area].filter(Boolean).join(" ") || "Proyek baru";
  const project = {
    id: (data && data.id) || ("P" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)),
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
  project.kataKunci = String(data.kataKunci || "").trim();
  project.area = String(data.area || "").trim();
  project.maksHasil = MAKS_HASIL_OPTIONS.includes(Number(data.maksHasil))
    ? Number(data.maksHasil) : project.maksHasil;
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
  const deals = crm.filter((l) => l.status === "Deal");
  return {
    prospek: leads.length,
    webBelumTerdeteksi: leads.filter((l) => websiteGroup(l) === "belum").length,
    punyaWebsite: leads.filter((l) => websiteGroup(l) === "punya").length,
    masukCRM: crm.length,
    dihubungi: crm.filter((l) =>
      ["Dihubungi", "Tertarik", "Negosiasi", "Deal"].includes(l.status)).length,
    closing: deals.length,
    nilaiDeal: deals.reduce((s, l) => s + (Number(l.nilaiDeal) || 0), 0),
  };
}
/* Baris laporan per proyek, termasuk "Tanpa proyek" bila ada lead-nya. */
function projectReportRows() {
  const rows = state.projects.map((p) => ({ id: p.id, nama: p.nama, ...projectStats(p.id) }));
  const tanpa = projectStats("");
  if (tanpa.prospek) rows.push({ id: "", nama: "Tanpa proyek", ...tanpa });
  return rows;
}

/* Kelompok status website untuk filter seperti di video:
   "belum" = web belum terdeteksi (tidak ada website / kosong / tidak
   diketahui), "punya" = ada website apa pun (domain sendiri maupun
   website lemah/subdomain gratis/Instagram). */
function websiteGroup(lead) {
  const s = String((lead && lead.statusWebsite) || "").trim().toLowerCase();
  if (!s || /tidak ada|belum ada|belum terdeteksi|tidak terdeteksi|tidak diketahui|no website|none|-/.test(s)) {
    return "belum";
  }
  return "punya";
}
function websiteCounts(leads) {
  const belum = leads.filter((l) => websiteGroup(l) === "belum").length;
  return { semua: leads.length, belum, punya: leads.length - belum };
}
function followupDue(lead) {
  return lead.followupTanggal && !lead.followupSelesai && lead.followupTanggal <= todayStr();
}
function dueFollowups() {
  return state.leads.filter(followupDue)
    .sort((a, b) => a.followupTanggal.localeCompare(b.followupTanggal));
}
function tierPill(tier) {
  const cls = tier === "A" ? "tier-a" : tier === "B" ? "tier-b" : "tier-c";
  return '<span class="pill ' + cls + '">Tier ' + esc(tier || "-") + "</span>";
}
function websitePill(lead) {
  if (websiteGroup(lead) === "belum") {
    return '<span class="pill no-web" title="' + esc(lead.statusWebsite || "Status website kosong") +
      '">Web belum terdeteksi</span>';
  }
  const lemah = /lemah|subdomain|gratis|instagram|facebook|linktree/i.test(lead.statusWebsite || "");
  return '<span class="pill' + (lemah ? " web-weak" : "") + '">' +
    esc(lead.statusWebsite || "Punya website") + "</span>";
}
function projectPill(lead) {
  if (!lead.projectId || !projectById(lead.projectId)) return "";
  return '<span class="pill project">' + esc(projectName(lead.projectId)) + "</span>";
}
function waLink(lead) {
  if (lead.preferensi === "Jangan dihubungi") return '<span class="hint">Jangan dihubungi</span>';
  return '<a class="btn btn-sm" href="https://wa.me/' + waNumber(lead.telepon) + '" target="_blank" rel="noopener">WhatsApp</a>';
}
function statusPill(lead) {
  if (!lead.inCRM) return '<span class="hint">Belum masuk CRM</span>';
  return '<span class="pill status">' + esc(lead.status) + "</span>";
}
function emptyState(title, body) {
  return '<div class="card empty"><strong>' + esc(title) + "</strong>" + esc(body) + "</div>";
}
function barRows(entries, total) {
  if (!entries.length) return '<p class="hint">Belum ada data.</p>';
  return entries.map(([label, n]) => {
    const pct = total ? Math.round((n / total) * 100) : 0;
    return '<div class="bar-row"><span>' + esc(label) + '</span>' +
      '<span class="bar-track"><span class="bar-fill" style="display:block;width:' + pct + '%"></span></span>' +
      "<span>" + n + " (" + pct + "%)</span></div>";
  }).join("");
}

/* ---------- Dashboard ---------- */
function viewDashboard() {
  const leads = state.leads;
  if (!leads.length) {
    return emptyState("Belum ada data lead",
      "Klik Import CSV untuk memuat file lead Anda, atau Muat Data Contoh untuk mencoba aplikasinya.");
  }
  const crm = crmLeads();
  const due = dueFollowups();
  const overdue = due.filter((l) => l.followupTanggal < todayStr()).length;
  const deal = crm.filter((l) => l.status === "Deal");
  const totalDeal = deal.reduce((s, l) => s + (Number(l.nilaiDeal) || 0), 0);
  const statusEntries = STATUSES.map((s) => [s, crm.filter((l) => l.status === s).length]);
  return `
  <div class="grid grid-stats" style="margin-bottom:1rem">
    <div class="card"><div class="stat-label">Total Lead</div><div class="stat-num">${leads.length}</div>
      <div class="stat-sub">${crm.length} sudah masuk CRM</div></div>
    <div class="card"><div class="stat-label">Follow-up Jatuh Tempo</div><div class="stat-num">${due.length}</div>
      <div class="stat-sub">${overdue} terlambat, ${due.length - overdue} hari ini</div></div>
    <div class="card"><div class="stat-label">Deal</div><div class="stat-num">${deal.length}</div>
      <div class="stat-sub">Nilai tercatat ${esc(fmtRupiah(totalDeal))}</div></div>
    <div class="card"><div class="stat-label">Belum Masuk CRM</div><div class="stat-num">${leads.length - crm.length}</div>
      <div class="stat-sub">Saring di menu Prospek lalu masukkan ke CRM</div></div>
    <div class="card"><div class="stat-label">Proyek Pencarian</div><div class="stat-num">${state.projects.length}</div>
      <div class="stat-sub">${websiteCounts(leads).belum} lead web belum terdeteksi</div></div>
  </div>
  <div class="grid grid-2">
    <div class="card"><h2>Lead per Wilayah</h2>${barRows(countBy(leads, (l) => l.wilayah), leads.length)}</div>
    <div class="card"><h2>Lead per Tier</h2>${barRows(countBy(leads, (l) => "Tier " + (l.tier || "-")), leads.length)}</div>
    <div class="card"><h2>Status CRM</h2>${crm.length ? barRows(statusEntries, crm.length) : '<p class="hint">Belum ada prospek di CRM.</p>'}</div>
    <div class="card"><h2>Follow-up Terdekat</h2>${due.length ? due.slice(0, 5).map((l) =>
      '<p style="margin:.4rem 0"><strong>' + esc(l.nama) + '</strong> — ' + esc(l.followupTindakan || "Follow-up") +
      ' <span class="hint">(' + esc(fmtDate(l.followupTanggal)) + ")</span></p>").join("")
      : '<p class="hint">Tidak ada follow-up yang jatuh tempo. Jadwalkan dari detail prospek.</p>'}</div>
  </div>`;
}

/* ---------- Prospek ---------- */
const prospekFilter = {
  q: "", wilayah: "", kota: "", kategori: "", tier: "", status: "",
  website: "", projectId: "", sort: "skor-desc",
};

/* projectId filter: "" = semua proyek, "__tanpa" = tanpa proyek. */
function matchProjectFilter(lead, projectFilter) {
  if (!projectFilter) return true;
  if (projectFilter === "__tanpa") return !lead.projectId;
  return lead.projectId === projectFilter;
}
function projectFilterOptions(allLabel) {
  const opts = [["", allLabel]];
  for (const p of state.projects) {
    opts.push([p.id, p.nama + " (" + projectLeads(p.id).length + ")"]);
  }
  opts.push(["__tanpa", "Tanpa proyek (" + projectLeads("").length + ")"]);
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

function filteredProspek(skipWebsite) {
  const f = prospekFilter;
  const q = f.q.trim().toLowerCase();
  let list = state.leads.filter((l) => {
    if (q && !(l.nama + " " + l.alamat + " " + l.telepon).toLowerCase().includes(q)) return false;
    if (!matchProjectFilter(l, f.projectId)) return false;
    if (!skipWebsite && f.website && websiteGroup(l) !== f.website) return false;
    if (f.wilayah && l.wilayah !== f.wilayah) return false;
    if (f.kota && l.kota !== f.kota) return false;
    if (f.kategori && l.kategori !== f.kategori) return false;
    if (f.tier && l.tier !== f.tier) return false;
    if (f.status === "__belum_crm" && l.inCRM) return false;
    if (f.status && f.status !== "__belum_crm" && !(l.inCRM && l.status === f.status)) return false;
    return true;
  });
  const by = {
    "skor-desc": (a, b) => b.skor - a.skor || a.nama.localeCompare(b.nama, "id"),
    "skor-asc": (a, b) => a.skor - b.skor || a.nama.localeCompare(b.nama, "id"),
    "nama": (a, b) => a.nama.localeCompare(b.nama, "id"),
    "nama-desc": (a, b) => b.nama.localeCompare(a.nama, "id"),
    "rating-desc": (a, b) => ratingNum(b.rating) - ratingNum(a.rating) || b.skor - a.skor,
    "rating-asc": (a, b) => ratingNum(a.rating) - ratingNum(b.rating) || b.skor - a.skor,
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
      "Klik Import CSV untuk memuat file lead Anda, atau Muat Data Contoh untuk mencoba aplikasinya.");
  }
  const f = prospekFilter;
  const list = filteredProspek();
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  if (prospekPage > pages) prospekPage = pages;
  const start = (prospekPage - 1) * PAGE_SIZE;
  const pageItems = list.slice(start, start + PAGE_SIZE);
  const opts = (values, allLabel) => [["", allLabel], ...values.map((v) => [v, v])];

  const rows = pageItems.map((l) => `
    <tr>
      <td><input type="checkbox" class="row-check" data-id="${l.id}" ${selectedIds.has(l.id) ? "checked" : ""} aria-label="Pilih ${esc(l.nama)}" style="width:auto"></td>
      <td><strong>${l.skor}</strong><div class="sub">${tierPill(l.tier)}</div></td>
      <td><strong>${esc(l.nama)}</strong><div class="sub">${esc(l.kategori)} · ${esc(l.kota)}, ${esc(l.wilayah)}</div>
          <div class="sub">${esc(l.alamat)}</div>
          ${l.projectId ? `<div class="sub">${projectPill(l)}</div>` : ""}
          ${ratingNum(l.rating) ? `<div class="sub">★ ${esc(l.rating)}${l.ulasan ? " (" + esc(l.ulasan) + " ulasan)" : ""}</div>` : ""}</td>
      <td>${esc(l.telepon)}<div class="sub">${websitePill(l)}</div></td>
      <td>${statusPill(l)}<div class="sub">${esc(l.alasanSkor)}</div></td>
      <td><div class="row-actions">
        ${l.maps ? `<a class="btn btn-sm" href="${esc(l.maps)}" target="_blank" rel="noopener">Buka Maps</a>` : ""}
        ${waLink(l)}
        <button class="btn btn-sm" data-action="detail" data-id="${l.id}">Detail</button>
        ${l.inCRM ? "" : `<button class="btn btn-sm btn-primary" data-action="to-crm" data-id="${l.id}">+ CRM</button>`}
      </div></td>
    </tr>`).join("");

  const webCounts = websiteCounts(filteredProspek(true));
  const webChips = [
    ["", "Semua website (" + webCounts.semua + ")"],
    ["belum", "Web belum terdeteksi (" + webCounts.belum + ")"],
    ["punya", "Punya website (" + webCounts.punya + ")"],
  ];
  return `
  <div class="tabs" role="group" aria-label="Filter status website">${webChips.map(([v, t]) =>
    `<button data-website-filter="${v}" class="${f.website === v ? "active" : ""}">${esc(t)}</button>`).join("")}</div>
  <div class="filters">
    <div><label for="fQ">Cari nama, alamat, atau telepon</label>
      <input id="fQ" type="search" value="${esc(f.q)}" placeholder="mis. interior, Depok, 0812..."></div>
    ${filterSelect("fProyek", "Proyek", projectFilterOptions("Semua proyek"), f.projectId)}
    ${filterSelect("fWilayah", "Wilayah", opts(uniqueSorted(state.leads.map((l) => l.wilayah)), "Semua wilayah"), f.wilayah)}
    ${filterSelect("fKota", "Kota/Kabupaten", opts(uniqueSorted(state.leads.map((l) => l.kota)), "Semua kota"), f.kota)}
    ${filterSelect("fKategori", "Kategori", opts(uniqueSorted(state.leads.map((l) => l.kategori)), "Semua kategori"), f.kategori)}
    ${filterSelect("fTier", "Tier", opts(uniqueSorted(state.leads.map((l) => l.tier)), "Semua tier"), f.tier)}
    ${filterSelect("fStatus", "Status CRM", [["", "Semua status"], ["__belum_crm", "Belum masuk CRM"], ...STATUSES.map((s) => [s, s])], f.status)}
  </div>
  <div style="display:flex;gap:.6rem;align-items:end;margin-bottom:.9rem;flex-wrap:wrap">
    <div style="min-width:200px"><label for="fSort">Urutkan</label>
      <select id="fSort">
        <option value="skor-desc" ${f.sort === "skor-desc" ? "selected" : ""}>Skor tertinggi (default)</option>
        <option value="skor-asc" ${f.sort === "skor-asc" ? "selected" : ""}>Skor terendah</option>
        ${hasRatingData() ? `
        <option value="rating-desc" ${f.sort === "rating-desc" ? "selected" : ""}>Rating tertinggi</option>
        <option value="rating-asc" ${f.sort === "rating-asc" ? "selected" : ""}>Rating terendah</option>` : ""}
        ${hasUlasanData() ? `
        <option value="ulasan-desc" ${f.sort === "ulasan-desc" ? "selected" : ""}>Ulasan terbanyak</option>
        <option value="ulasan-asc" ${f.sort === "ulasan-asc" ? "selected" : ""}>Ulasan tersedikit</option>` : ""}
        <option value="nama" ${f.sort === "nama" ? "selected" : ""}>Nama (A–Z)</option>
        <option value="nama-desc" ${f.sort === "nama-desc" ? "selected" : ""}>Nama (Z–A)</option>
        <option value="wilayah" ${f.sort === "wilayah" ? "selected" : ""}>Wilayah</option>
      </select></div>
    <button class="btn" id="exportBtn" type="button">Export CSV Hasil Filter (${list.length})</button>
    <span class="hint">Menampilkan ${list.length ? start + 1 : 0}–${Math.min(start + PAGE_SIZE, list.length)} dari ${list.length} lead</span>
  </div>
  ${selectedIds.size ? `<div class="bulkbar"><strong>${selectedIds.size} prospek dipilih</strong>
    <button class="btn btn-sm btn-primary" id="bulkCrmBtn" type="button">Masukkan ke CRM</button>
    <button class="btn btn-sm" id="bulkClearBtn" type="button">Batal pilih</button></div>` : ""}
  <div class="table-wrap"><table>
    <thead><tr>
      <th><input type="checkbox" id="checkAll" aria-label="Pilih semua di halaman ini" style="width:auto" ${pageItems.length && pageItems.every((l) => selectedIds.has(l.id)) ? "checked" : ""}></th>
      <th>Skor</th><th>Usaha</th><th>Telepon / Website</th><th>Status / Alasan Skor</th><th>Aksi</th>
    </tr></thead>
    <tbody>${rows || '<tr><td colspan="6" class="empty">Tidak ada lead yang cocok dengan filter.</td></tr>'}</tbody>
  </table></div>
  <div class="pagination">
    <button class="btn btn-sm" id="prevPage" ${prospekPage <= 1 ? "disabled" : ""}>← Sebelumnya</button>
    <span>Halaman ${prospekPage} dari ${pages}</span>
    <button class="btn btn-sm" id="nextPage" ${prospekPage >= pages ? "disabled" : ""}>Berikutnya →</button>
  </div>`;
}

function bindProspek() {
  const onFilter = (id, key) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("input", () => { prospekFilter[key] = el.value; prospekPage = 1; render(); restoreFocus(id); });
  };
  onFilter("fQ", "q"); onFilter("fProyek", "projectId"); onFilter("fWilayah", "wilayah");
  onFilter("fKota", "kota");
  onFilter("fKategori", "kategori"); onFilter("fTier", "tier"); onFilter("fStatus", "status");
  onFilter("fSort", "sort");
  document.querySelectorAll("[data-website-filter]").forEach((b) => {
    b.onclick = () => { prospekFilter.website = b.dataset.websiteFilter; prospekPage = 1; render(); };
  });
  const prev = document.getElementById("prevPage");
  const next = document.getElementById("nextPage");
  if (prev) prev.onclick = () => { prospekPage--; render(); };
  if (next) next.onclick = () => { prospekPage++; render(); };
  const checkAll = document.getElementById("checkAll");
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
  if (bulk) bulk.onclick = () => {
    const changed = [];
    for (const id of selectedIds) {
      const lead = leadById(id);
      if (lead && !lead.inCRM) { lead.inCRM = true; lead.status = "Belum dihubungi"; changed.push(lead); }
    }
    const n = changed.length;
    selectedIds.clear();
    saveState(); syncLeads(changed); render();
    showNotice(n + " prospek dimasukkan ke CRM.");
  };
  const bulkClear = document.getElementById("bulkClearBtn");
  if (bulkClear) bulkClear.onclick = () => { selectedIds.clear(); render(); };
  const exp = document.getElementById("exportBtn");
  if (exp) exp.onclick = () => {
    const list = filteredProspek();
    downloadCSV("prospek-terfilter.csv", toCSV(CSV_HEADERS, list.map(leadToRow)));
    showNotice(list.length + " lead diexport ke CSV.");
  };
}

function restoreFocus(id) {
  const el = document.getElementById(id);
  if (el && el.type === "search") {
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }
}

/* ---------- Proyek pencarian ---------- */
function maksHasilSelect(id, value) {
  return `<select id="${id}">${MAKS_HASIL_OPTIONS.map((n) =>
    `<option value="${n}" ${Number(value) === n ? "selected" : ""}>${n} Lead Potensial</option>`).join("")}</select>`;
}

function viewProyek() {
  const cards = state.projects.map((p) => {
    const s = projectStats(p.id);
    return `<div class="card project-card">
      <h2>${esc(p.nama)}</h2>
      <p class="hint" style="margin:.1rem 0 .7rem">${esc(p.kataKunci || "-")} · ${esc(p.area || "-")} ·
        maks ${p.maksHasil} hasil${p.dibuatPada ? " · dibuat " + esc(fmtDate(String(p.dibuatPada).slice(0, 10))) : ""}</p>
      <div class="project-stats">
        <div><strong>${s.prospek}</strong><span>Prospek</span></div>
        <div><strong>${s.webBelumTerdeteksi}</strong><span>Web belum terdeteksi</span></div>
        <div><strong>${s.masukCRM}</strong><span>Masuk CRM</span></div>
        <div><strong>${s.closing}</strong><span>Closing</span></div>
      </div>
      <div class="row-actions" style="margin-top:.9rem">
        <button class="btn btn-sm btn-primary" data-project-action="prospek" data-id="${p.id}">Lihat Prospek</button>
        <button class="btn btn-sm" data-project-action="crm" data-id="${p.id}">Buka CRM</button>
        <button class="btn btn-sm" data-project-action="import" data-id="${p.id}">Import CSV ke Proyek Ini</button>
        <button class="btn btn-sm" data-project-action="edit" data-id="${p.id}">Edit</button>
        <button class="btn btn-sm btn-danger-ghost" data-project-action="delete" data-id="${p.id}">Hapus</button>
      </div>
    </div>`;
  }).join("");
  const tanpa = projectStats("");
  return `
  <div class="card" style="margin-bottom:1rem">
    <h2>Cari Lead Potensial</h2>
    <p class="hint" style="margin-top:0">Buat proyek pencarian berdasarkan kata kunci bisnis dan area,
      seperti alur di video Gmap Prospek. <strong>Catatan jujur:</strong> pencarian Google Maps otomatis
      belum tersedia di RazoProspek — proyek diisi lewat <strong>Import CSV</strong> (tombol di atas atau
      di kartu proyek), lalu disaring dengan filter website dan dikelola di CRM.</p>
    <form id="projectForm">
      <div class="form-grid">
        <div><label for="pNama">Nama Proyek</label>
          <input id="pNama" placeholder="Opsional: Restoran Bekasi"></div>
        <div><label for="pKataKunci">Kata Kunci Bisnis</label>
          <input id="pKataKunci" placeholder="Contoh: Laundry, Cafe, Bengkel..."></div>
        <div><label for="pArea">Area Lokasi</label>
          <input id="pArea" placeholder="Contoh: Bekasi, Surabaya, Jakarta..."></div>
        <div><label for="pMaksHasil">Maksimal Hasil</label>
          ${maksHasilSelect("pMaksHasil", 20)}</div>
      </div>
      <button class="btn btn-primary" type="submit">+ Buat Proyek</button>
    </form>
  </div>
  <h2 style="margin:.2rem 0 .8rem">Daftar Proyek
    <span class="pill">${state.projects.length} Proyek Aktif</span></h2>
  ${state.projects.length
    ? `<div class="grid grid-2">${cards}</div>`
    : emptyState("Belum ada proyek pencarian",
        "Buat proyek pertama di atas, lalu import CSV lead ke proyek tersebut.")}
  ${tanpa.prospek ? `<div class="card" style="margin-top:1rem">
    <h2>Tanpa proyek</h2>
    <p class="hint" style="margin:0">${tanpa.prospek} lead belum tergabung ke proyek mana pun
      (${tanpa.webBelumTerdeteksi} web belum terdeteksi, ${tanpa.masukCRM} masuk CRM).
      Pindahkan lewat detail prospek atau import ulang CSV ke proyek tujuan.</p>
    <div class="row-actions" style="margin-top:.8rem">
      <button class="btn btn-sm" data-project-action="prospek" data-id="__tanpa">Lihat Prospek Tanpa Proyek</button>
    </div></div>` : ""}`;
}

function openProjectEdit(id) {
  const p = projectById(id);
  if (!p) return;
  document.getElementById("modalTitle").textContent = "Edit Proyek";
  document.getElementById("modalBody").innerHTML = `
    <form id="projectEditForm">
      <div class="form-grid">
        <div><label for="eNama">Nama Proyek</label>
          <input id="eNama" value="${esc(p.nama)}"></div>
        <div><label for="eKataKunci">Kata Kunci Bisnis</label>
          <input id="eKataKunci" value="${esc(p.kataKunci)}"></div>
        <div><label for="eArea">Area Lokasi</label>
          <input id="eArea" value="${esc(p.area)}"></div>
        <div><label for="eMaksHasil">Maksimal Hasil</label>
          ${maksHasilSelect("eMaksHasil", p.maksHasil)}</div>
      </div>
      <div class="modal-actions">
        <button class="btn btn-primary" type="submit">Simpan Proyek</button>
        <button class="btn" type="button" id="projectEditCancel">Batal</button>
      </div>
    </form>`;
  document.getElementById("modalBackdrop").hidden = false;
  document.getElementById("projectEditCancel").onclick = closeDetail;
  document.getElementById("projectEditForm").onsubmit = (e) => {
    e.preventDefault();
    const updated = updateProject(id, {
      nama: document.getElementById("eNama").value,
      kataKunci: document.getElementById("eKataKunci").value,
      area: document.getElementById("eArea").value,
      maksHasil: document.getElementById("eMaksHasil").value,
    });
    syncProject(updated);
    closeDetail();
    render();
    showNotice('Proyek "' + updated.nama + '" disimpan.');
  };
}

function bindProyek() {
  const form = document.getElementById("projectForm");
  if (form) form.onsubmit = (e) => {
    e.preventDefault();
    const kataKunci = document.getElementById("pKataKunci").value.trim();
    const area = document.getElementById("pArea").value.trim();
    const nama = document.getElementById("pNama").value.trim();
    if (!nama && !kataKunci && !area) {
      showNotice("Isi nama proyek, kata kunci, atau area terlebih dahulu.", true);
      return;
    }
    const project = createProject({
      nama, kataKunci, area,
      maksHasil: document.getElementById("pMaksHasil").value,
    });
    syncProject(project);
    render();
    showNotice('Proyek "' + project.nama + '" dibuat. Import CSV untuk mengisi prospeknya.');
  };
  document.querySelectorAll("[data-project-action]").forEach((b) => {
    b.onclick = () => {
      const id = b.dataset.id;
      const action = b.dataset.projectAction;
      if (action === "prospek") {
        prospekFilter.projectId = id;
        prospekPage = 1;
        currentView = "prospek";
        render();
      } else if (action === "crm") {
        crmFilter.projectId = id;
        currentView = "crm";
        render();
      } else if (action === "import") {
        openImportModal(id);
      } else if (action === "edit") {
        openProjectEdit(id);
      } else if (action === "delete") {
        const p = projectById(id);
        if (!p) return;
        const n = projectLeads(id).length;
        /* Konfirmasi dua langkah di tombol (bukan confirm() bawaan browser,
           yang bisa tertutup otomatis di sebagian lingkungan). */
        if (btn.dataset.confirmDelete !== "1") {
          btn.dataset.confirmDelete = "1";
          btn.textContent = "Yakin hapus? " + n + " lead jadi tanpa proyek";
          setTimeout(() => {
            if (btn.isConnected) {
              delete btn.dataset.confirmDelete;
              btn.textContent = "Hapus";
            }
          }, 6000);
          return;
        }
        const result = deleteProject(id);
        syncLeads(result.changedLeads);
        deleteRemoteProject(id);
        render();
        showNotice('Proyek "' + p.nama + '" dihapus; ' + result.changedLeads.length +
          " lead menjadi tanpa proyek.");
      }
    };
  });
}

/* Modal pilihan proyek tujuan sebelum memilih file CSV. */
let pendingImport = null; // {projectId} atau {newProject:{...}}
function openImportModal(preselectedProjectId) {
  document.getElementById("modalTitle").textContent = "Import CSV Lead";
  const options = [
    `<option value="" ${!preselectedProjectId ? "selected" : ""}>Tanpa proyek</option>`,
    ...state.projects.map((p) =>
      `<option value="${esc(p.id)}" ${preselectedProjectId === p.id ? "selected" : ""}>Proyek: ${esc(p.nama)}</option>`),
    `<option value="__baru">+ Buat proyek baru...</option>`,
  ].join("");
  document.getElementById("modalBody").innerHTML = `
    <p class="hint" style="margin-top:0">Lead hasil import akan tergabung ke proyek tujuan.
      Lead duplikat (nomor sama) yang belum berproyek ikut dimasukkan ke proyek tujuan.
      Pencarian Google Maps otomatis belum tersedia, jadi proyek diisi lewat file CSV ini.</p>
    <label for="importProject">Proyek tujuan</label>
    <select id="importProject">${options}</select>
    <div id="importNewProject" hidden>
      <div class="form-grid" style="margin-top:.9rem">
        <div><label for="iNama">Nama Proyek</label>
          <input id="iNama" placeholder="Opsional: Renovasi Depok"></div>
        <div><label for="iKataKunci">Kata Kunci Bisnis</label>
          <input id="iKataKunci" placeholder="Contoh: Renovasi, Interior..."></div>
        <div><label for="iArea">Area Lokasi</label>
          <input id="iArea" placeholder="Contoh: Depok"></div>
        <div><label for="iMaksHasil">Maksimal Hasil</label>
          ${maksHasilSelect("iMaksHasil", 50)}</div>
      </div>
    </div>
    <div class="modal-actions">
      <button class="btn btn-primary" type="button" id="importChooseFile">Pilih File CSV</button>
      <button class="btn" type="button" id="importCancel">Batal</button>
    </div>`;
  document.getElementById("modalBackdrop").hidden = false;
  const sel = document.getElementById("importProject");
  const newBox = document.getElementById("importNewProject");
  sel.onchange = () => { newBox.hidden = sel.value !== "__baru"; };
  document.getElementById("importCancel").onclick = closeDetail;
  document.getElementById("importChooseFile").onclick = () => {
    if (sel.value === "__baru") {
      const data = {
        nama: document.getElementById("iNama").value.trim(),
        kataKunci: document.getElementById("iKataKunci").value.trim(),
        area: document.getElementById("iArea").value.trim(),
        maksHasil: document.getElementById("iMaksHasil").value,
      };
      if (!data.nama && !data.kataKunci && !data.area) {
        showNotice("Isi nama proyek, kata kunci, atau area untuk proyek baru.", true);
        return;
      }
      pendingImport = { newProject: data };
    } else {
      pendingImport = { projectId: sel.value };
    }
    closeDetail();
    document.getElementById("importFile").click();
  };
}

/* ---------- CRM ---------- */
const crmFilter = { status: "", dueOnly: false, q: "", projectId: "" };

function setStatus(lead, status) {
  lead.inCRM = true;
  lead.status = status;
  saveState();
  syncLead(lead);
}

function viewCRM() {
  const crmAll = crmLeads();
  if (!crmAll.length) {
    return emptyState("CRM masih kosong",
      "Buka menu Prospek, pilih lead yang potensial, lalu klik Masukkan ke CRM.");
  }
  const crm = crmAll.filter((l) => matchProjectFilter(l, crmFilter.projectId));
  const projectBar = `<div style="display:flex;gap:.6rem;align-items:end;margin-bottom:1rem;flex-wrap:wrap">
    <div style="min-width:240px"><label for="crmProyek">Proyek</label>
      <select id="crmProyek">${projectFilterOptions("Semua proyek").map(([v, t]) =>
        `<option value="${esc(v)}" ${crmFilter.projectId === v ? "selected" : ""}>${esc(t)}</option>`).join("")}
      </select></div>
    <span class="hint">${crm.length} dari ${crmAll.length} prospek CRM ditampilkan</span>
  </div>`;
  const tabs = `<div class="tabs">
    <button data-crm-mode="pipeline" class="${crmMode === "pipeline" ? "active" : ""}">Pipeline</button>
    <button data-crm-mode="daftar" class="${crmMode === "daftar" ? "active" : ""}">Daftar</button>
  </div>`;
  if (!crm.length) {
    return projectBar + tabs + emptyState("Tidak ada prospek CRM di proyek ini",
      "Pilih proyek lain, atau masukkan prospek proyek ini ke CRM dari menu Prospek.");
  }
  return projectBar + tabs + (crmMode === "pipeline" ? crmPipeline(crm) : crmList(crm));
}

function crmPipeline(crm) {
  const cols = STATUSES.map((status) => {
    const items = crm.filter((l) => l.status === status)
      .sort((a, b) => b.skor - a.skor);
    const cards = items.map((l) => `
      <article class="kcard" draggable="true" data-drag-id="${l.id}">
        <strong>${esc(l.nama)}</strong>
        <div class="meta">${esc(l.kota)}, ${esc(l.wilayah)} · Skor ${l.skor} · Tier ${esc(l.tier || "-")}
          ${l.followupTanggal && !l.followupSelesai ? "<br>Follow-up: " + esc(fmtDate(l.followupTanggal)) : ""}
          ${l.status === "Deal" && l.nilaiDeal ? "<br>" + esc(fmtRupiah(l.nilaiDeal)) : ""}</div>
        <div class="meta">${websitePill(l)} ${projectPill(l)}</div>
        <label class="hint" for="st-${l.id}">Pindah tahap</label>
        <select id="st-${l.id}" data-status-select="${l.id}">
          ${STATUSES.map((s) => `<option value="${esc(s)}" ${s === l.status ? "selected" : ""}>${esc(s)}</option>`).join("")}
        </select>
        <button class="btn btn-sm" data-action="detail" data-id="${l.id}">Detail</button>
        ${waLink(l)}
      </article>`).join("");
    return `<section class="kcol" data-drop-status="${esc(status)}">
      <h3>${esc(status)} <span>${items.length}</span></h3>
      ${cards || '<p class="kempty">Belum ada prospek di tahap ini.</p>'}
    </section>`;
  }).join("");
  return `<p class="hint">Seret kartu untuk memindah tahap, atau gunakan dropdown di kartu.</p>
    <div class="kanban">${cols}</div>`;
}

function crmList(crm) {
  const q = crmFilter.q.trim().toLowerCase();
  const list = crm.filter((l) => {
    if (crmFilter.status && l.status !== crmFilter.status) return false;
    if (crmFilter.dueOnly && !followupDue(l)) return false;
    if (q && !(l.nama + " " + l.telepon + " " + l.catatan).toLowerCase().includes(q)) return false;
    return true;
  }).sort((a, b) => b.skor - a.skor);
  const chips = [["", "Semua", crm.length],
    ...STATUSES.map((s) => [s, s, crm.filter((l) => l.status === s).length])];
  return `
  <div class="filters" style="grid-template-columns:2fr 1fr">
    <div><label for="crmQ">Cari nama, nomor, atau catatan</label>
      <input id="crmQ" type="search" value="${esc(crmFilter.q)}"></div>
    <div><label for="crmDue">Follow-up</label>
      <select id="crmDue">
        <option value="" ${!crmFilter.dueOnly ? "selected" : ""}>Semua</option>
        <option value="1" ${crmFilter.dueOnly ? "selected" : ""}>Jatuh tempo hari ini / terlambat (${crm.filter(followupDue).length})</option>
      </select></div>
  </div>
  <div class="tabs">${chips.map(([v, t, n]) =>
    `<button data-crm-status="${esc(v)}" class="${crmFilter.status === v ? "active" : ""}">${esc(t)} (${n})</button>`).join("")}</div>
  <div class="table-wrap"><table>
    <thead><tr><th>Prospek</th><th>Status</th><th>Follow-up</th><th>Catatan</th><th>Aksi</th></tr></thead>
    <tbody>${list.map((l) => `<tr>
      <td><strong>${esc(l.nama)}</strong><div class="sub">${esc(l.kota)}, ${esc(l.wilayah)} · Skor ${l.skor}</div>
        <div class="sub">${websitePill(l)} ${projectPill(l)}</div></td>
      <td><select data-status-select="${l.id}" aria-label="Status ${esc(l.nama)}">
        ${STATUSES.map((s) => `<option value="${esc(s)}" ${s === l.status ? "selected" : ""}>${esc(s)}</option>`).join("")}
      </select></td>
      <td>${l.followupTanggal && !l.followupSelesai ? esc(fmtDate(l.followupTanggal)) + '<div class="sub">' + esc(l.followupTindakan) + "</div>" : '<span class="hint">-</span>'}</td>
      <td>${esc(l.catatan || "-")}</td>
      <td><div class="row-actions">
        <button class="btn btn-sm" data-action="detail" data-id="${l.id}">Detail</button>
        ${waLink(l)}
      </div></td></tr>`).join("") ||
      '<tr><td colspan="5" class="empty">Tidak ada prospek yang cocok.</td></tr>'}
    </tbody></table></div>`;
}

function bindCRM() {
  document.querySelectorAll("[data-crm-mode]").forEach((b) => {
    b.onclick = () => { crmMode = b.dataset.crmMode; render(); };
  });
  document.querySelectorAll("[data-crm-status]").forEach((b) => {
    b.onclick = () => { crmFilter.status = b.dataset.crmStatus; render(); };
  });
  const proyekSel = document.getElementById("crmProyek");
  if (proyekSel) proyekSel.onchange = () => { crmFilter.projectId = proyekSel.value; render(); };
  const q = document.getElementById("crmQ");
  if (q) q.addEventListener("input", () => { crmFilter.q = q.value; render(); restoreFocus("crmQ"); });
  const due = document.getElementById("crmDue");
  if (due) due.onchange = () => { crmFilter.dueOnly = due.value === "1"; render(); };
  document.querySelectorAll("[data-status-select]").forEach((sel) => {
    sel.onchange = () => {
      const lead = leadById(sel.dataset.statusSelect);
      if (lead) { setStatus(lead, sel.value); render(); showNotice(lead.nama + " → " + sel.value); }
    };
  });
  /* Drag and drop HTML5 */
  document.querySelectorAll("[data-drag-id]").forEach((card) => {
    card.addEventListener("dragstart", (e) => {
      e.dataTransfer.setData("text/plain", card.dataset.dragId);
      e.dataTransfer.effectAllowed = "move";
    });
  });
  document.querySelectorAll("[data-drop-status]").forEach((col) => {
    col.addEventListener("dragover", (e) => { e.preventDefault(); col.classList.add("drag-over"); });
    col.addEventListener("dragleave", () => col.classList.remove("drag-over"));
    col.addEventListener("drop", (e) => {
      e.preventDefault();
      col.classList.remove("drag-over");
      const lead = leadById(e.dataTransfer.getData("text/plain"));
      if (lead) {
        setStatus(lead, col.dataset.dropStatus);
        render();
        showNotice(lead.nama + " → " + lead.status);
      }
    });
  });
}

/* ---------- Aktivitas ---------- */
function viewAktivitas() {
  const scheduled = state.leads
    .filter((l) => l.followupTanggal && !l.followupSelesai)
    .sort((a, b) => a.followupTanggal.localeCompare(b.followupTanggal));
  if (!scheduled.length) {
    return emptyState("Tidak ada follow-up terjadwal",
      "Jadwalkan follow-up dari detail prospek agar muncul di sini sebagai pengingat.");
  }
  const today = todayStr();
  return scheduled.map((l) => {
    const cls = l.followupTanggal < today ? "overdue" : l.followupTanggal === today ? "today" : "";
    const label = l.followupTanggal < today ? "Terlambat · " : l.followupTanggal === today ? "Hari ini · " : "";
    return `<div class="activity">
      <div class="grow">
        <strong>${esc(l.nama)}</strong>
        <div class="hint">${esc(l.kota)}, ${esc(l.wilayah)} · ${esc(l.status)} · ${esc(l.telepon)}</div>
        <div>${esc(l.followupTindakan || "Follow-up")}</div>
        <div class="due ${cls}">${label}${esc(fmtDate(l.followupTanggal))}</div>
      </div>
      <button class="btn btn-sm" data-action="detail" data-id="${l.id}">Detail</button>
      <button class="btn btn-sm btn-primary" data-action="done-followup" data-id="${l.id}">Tandai Selesai</button>
    </div>`;
  }).join("");
}

/* ---------- Template ---------- */
function fillTemplate(text, lead) {
  return String(text || "")
    .replace(/\{\{\s*nama_bisnis\s*\}\}/g, () => lead ? lead.nama : "{{nama_bisnis}}")
    .replace(/\{\{\s*kota\s*\}\}/g, () => lead ? lead.kota : "{{kota}}")
    .replace(/\{\{\s*kategori\s*\}\}/g, () => lead ? lead.kategori : "{{kategori}}")
    .replace(/\{\{\s*nama_proyek\s*\}\}/g, () =>
      lead && lead.projectId ? projectName(lead.projectId) : "{{nama_proyek}}");
}

function viewTemplate() {
  return `<p class="hint" style="margin-top:0">Variabel yang tersedia: <code>{{nama_bisnis}}</code>
    <code>{{kota}}</code> <code>{{kategori}}</code> <code>{{nama_proyek}}</code> — terisi otomatis saat mengirim dari detail prospek.
    Pengiriman dilakukan satu-satu lewat WhatsApp, tanpa broadcast massal.</p>
  <div class="grid grid-2">${state.templates.map((t) => `
    <div class="card template-card">
      <label for="tpl-nama-${t.id}">Nama template</label>
      <input id="tpl-nama-${t.id}" value="${esc(t.nama)}">
      <label for="tpl-isi-${t.id}" style="margin-top:.7rem">Isi pesan</label>
      <textarea id="tpl-isi-${t.id}">${esc(t.isi)}</textarea>
      <div class="modal-actions">
        <button class="btn btn-primary" data-action="save-template" data-id="${t.id}">Simpan Template</button>
      </div>
    </div>`).join("")}</div>`;
}

function bindTemplate() {
  document.querySelectorAll('[data-action="save-template"]').forEach((b) => {
    b.onclick = () => {
      const t = state.templates.find((x) => x.id === b.dataset.id);
      if (!t) return;
      t.nama = document.getElementById("tpl-nama-" + t.id).value.trim() || t.nama;
      t.isi = document.getElementById("tpl-isi-" + t.id).value;
      saveState(); syncTemplate(t); render();
      showNotice('Template "' + t.nama + '" disimpan.');
    };
  });
}

/* ---------- Laporan ---------- */
function viewLaporan() {
  const crm = crmLeads();
  if (!state.leads.length) {
    return emptyState("Belum ada data laporan",
      "Import CSV lead, masukkan prospek ke CRM, dan gerakkan statusnya untuk melihat funnel penjualan.");
  }
  const reached = (statuses) => crm.filter((l) => statuses.includes(l.status)).length;
  const funnel = [
    ["Masuk CRM", crm.length],
    ["Sudah dihubungi", reached(["Dihubungi", "Tertarik", "Negosiasi", "Deal"])],
    ["Tertarik / negosiasi", reached(["Tertarik", "Negosiasi", "Deal"])],
    ["Deal / closing", reached(["Deal"])],
  ];
  const totalDeal = crm.filter((l) => l.status === "Deal")
    .reduce((s, l) => s + (Number(l.nilaiDeal) || 0), 0);
  const wilayahRows = uniqueSorted(state.leads.map((l) => l.wilayah)).map((w) => {
    const all = state.leads.filter((l) => l.wilayah === w);
    const inCrm = all.filter((l) => l.inCRM);
    const deals = inCrm.filter((l) => l.status === "Deal");
    return `<tr><td><strong>${esc(w)}</strong></td><td>${all.length}</td><td>${inCrm.length}</td>
      <td>${inCrm.filter((l) => ["Dihubungi", "Tertarik", "Negosiasi", "Deal"].includes(l.status)).length}</td>
      <td>${inCrm.filter((l) => ["Negosiasi", "Deal"].includes(l.status)).length}</td>
      <td>${deals.length}</td>
      <td>${esc(fmtRupiah(deals.reduce((s, l) => s + (Number(l.nilaiDeal) || 0), 0)))}</td></tr>`;
  }).join("");
  const proyekRows = projectReportRows().map((r) =>
    `<tr><td><strong>${esc(r.nama)}</strong></td><td>${r.prospek}</td>
      <td>${r.webBelumTerdeteksi}</td><td>${r.masukCRM}</td><td>${r.dihubungi}</td>
      <td>${r.closing}</td><td>${esc(fmtRupiah(r.nilaiDeal))}</td></tr>`).join("");
  return `
  <div class="grid grid-stats" style="margin-bottom:1rem">
    <div class="card"><div class="stat-label">Prospek CRM</div><div class="stat-num">${crm.length}</div>
      <div class="stat-sub">dari ${state.leads.length} lead hasil pencarian</div></div>
    <div class="card"><div class="stat-label">Sudah Dihubungi</div><div class="stat-num">${funnel[1][1]}</div>
      <div class="stat-sub">${crm.length ? Math.round((funnel[1][1] / crm.length) * 100) : 0}% dari prospek CRM</div></div>
    <div class="card"><div class="stat-label">Closing</div><div class="stat-num">${funnel[3][1]}</div>
      <div class="stat-sub">Konversi ${crm.length ? ((funnel[3][1] / crm.length) * 100).toFixed(1) : 0}%</div></div>
    <div class="card"><div class="stat-label">Pendapatan Tercatat</div><div class="stat-num" style="font-size:1.45rem">${esc(fmtRupiah(totalDeal))}</div>
      <div class="stat-sub">dari ${funnel[3][1]} transaksi deal</div></div>
  </div>
  <div class="card" style="margin-bottom:1rem"><h2>Alur Prospek</h2>
    <p class="hint">Berapa banyak prospek CRM yang sampai ke setiap tahap.</p>
    ${barRows(funnel, crm.length)}</div>
  <h2 style="margin:.2rem 0 .8rem">Hasil per Proyek</h2>
  <div class="table-wrap" style="margin-bottom:1rem"><table>
    <thead><tr><th>Proyek</th><th>Prospek</th><th>Web Belum Terdeteksi</th><th>Masuk CRM</th><th>Dihubungi</th><th>Closing</th><th>Nilai Deal</th></tr></thead>
    <tbody>${proyekRows || '<tr><td colspan="7" class="empty">Belum ada proyek atau lead.</td></tr>'}</tbody></table></div>
  <h2 style="margin:.2rem 0 .8rem">Hasil per Wilayah</h2>
  <div class="table-wrap"><table>
    <thead><tr><th>Wilayah</th><th>Lead</th><th>Masuk CRM</th><th>Dihubungi</th><th>Negosiasi</th><th>Deal</th><th>Nilai Deal</th></tr></thead>
    <tbody>${wilayahRows}</tbody></table></div>`;
}

/* ---------- Detail prospek (modal) ---------- */
function openDetail(id) {
  const lead = leadById(id);
  if (!lead) return;
  detailLeadId = id;
  document.getElementById("modalTitle").textContent = lead.nama;
  const tplOptions = state.templates.map((t) =>
    `<option value="${esc(t.id)}">${esc(t.nama)}</option>`).join("");
  document.getElementById("modalBody").innerHTML = `
    <dl class="detail-grid">
      <div><dt>Kategori</dt><dd>${esc(lead.kategori)}</dd></div>
      <div><dt>Kota / Wilayah</dt><dd>${esc(lead.kota)}, ${esc(lead.wilayah)}</dd></div>
      <div><dt>Alamat</dt><dd>${esc(lead.alamat)}</dd></div>
      <div><dt>Telepon / WhatsApp</dt><dd>${esc(lead.telepon)}</dd></div>
      <div><dt>Skor / Tier</dt><dd>${lead.skor} · Tier ${esc(lead.tier || "-")}</dd></div>
      <div><dt>Status Website</dt><dd>${websitePill(lead)}</dd></div>
      <div><dt>Proyek</dt><dd>${esc(projectName(lead.projectId))}</dd></div>
      ${ratingNum(lead.rating) ? `<div><dt>Rating / Ulasan</dt><dd>★ ${esc(lead.rating)}${lead.ulasan ? " · " + esc(lead.ulasan) + " ulasan" : ""}</dd></div>` : ""}
      <div><dt>Jam Operasional Tercantum</dt><dd>${esc(lead.jamOperasional || "-")}</dd></div>
      <div><dt>Muncul di Pencarian</dt><dd>${esc(lead.munculDiPencarian || "-")} kali</dd></div>
      <div><dt>Alasan Skor</dt><dd>${esc(lead.alasanSkor || "-")}</dd></div>
      <div><dt>Google Maps</dt><dd>${lead.maps
        ? `<a href="${esc(lead.maps)}" target="_blank" rel="noopener">Buka Google Maps ↗</a>` : "-"}</dd></div>
    </dl>

    <h3 class="section-title">CRM &amp; Tindak Lanjut</h3>
    <div class="form-grid">
      <div><label for="dStatus">Status CRM</label>
        <select id="dStatus">
          <option value="__belum" ${!lead.inCRM ? "selected" : ""}>Belum masuk CRM</option>
          ${STATUSES.map((s) => `<option value="${esc(s)}" ${lead.inCRM && lead.status === s ? "selected" : ""}>${esc(s)}</option>`).join("")}
        </select></div>
      <div><label for="dProyek">Proyek</label>
        <select id="dProyek">
          <option value="" ${!lead.projectId ? "selected" : ""}>Tanpa proyek</option>
          ${state.projects.map((p) =>
            `<option value="${esc(p.id)}" ${lead.projectId === p.id ? "selected" : ""}>${esc(p.nama)}</option>`).join("")}
        </select></div>
      <div><label for="dPreferensi">Preferensi kontak</label>
        <select id="dPreferensi">
          <option ${lead.preferensi === "Boleh dihubungi" ? "selected" : ""}>Boleh dihubungi</option>
          <option ${lead.preferensi === "Jangan dihubungi" ? "selected" : ""}>Jangan dihubungi</option>
        </select></div>
      <div><label for="dFollowupTanggal">Tanggal follow-up</label>
        <input id="dFollowupTanggal" type="date" value="${esc(lead.followupTanggal)}"></div>
      <div><label for="dFollowupTindakan">Tindakan berikutnya</label>
        <input id="dFollowupTindakan" value="${esc(lead.followupTindakan)}" placeholder="mis. Kirim contoh website"></div>
      <div><label for="dNilaiDeal">Nilai deal (Rp)</label>
        <input id="dNilaiDeal" type="number" min="0" step="1000" value="${Number(lead.nilaiDeal) || 0}"></div>
    </div>
    <label for="dCatatan">Catatan</label>
    <textarea id="dCatatan" rows="3" placeholder="Catatan hasil komunikasi, nama PIC, kebutuhan, dll.">${esc(lead.catatan)}</textarea>
    <div class="modal-actions">
      <button class="btn btn-primary" id="dSave" type="button">Simpan Perubahan</button>
    </div>

    <h3 class="section-title">Kirim WhatsApp</h3>
    ${lead.preferensi === "Jangan dihubungi"
      ? '<p class="notice error" style="margin:0">Prospek ini menandai preferensi: jangan dihubungi. Hormati permintaan tersebut.</p>'
      : `<label for="dTemplate">Template pesan</label>
    <select id="dTemplate">${tplOptions}</select>
    <div class="wa-preview" id="dWaPreview"></div>
    <div class="modal-actions">
      <button class="btn btn-primary" id="dSendWa" type="button">Kirim via WhatsApp</button>
      <span class="hint">Membuka WhatsApp dengan pesan terisi; riwayat langsung tercatat dan status menjadi Dihubungi, jadi pastikan pesan benar-benar kamu kirim di WhatsApp.</span>
    </div>`}

    <h3 class="section-title">Riwayat Kontak</h3>
    ${lead.riwayat && lead.riwayat.length
      ? `<ul class="history">${[...lead.riwayat].reverse().map((r) =>
          `<li><span class="when">${esc(new Date(r.tanggal).toLocaleString("id-ID"))}</span><br>${esc(r.catatan)}</li>`).join("")}</ul>`
      : '<p class="hint">Belum ada riwayat kontak.</p>'}
  `;
  document.getElementById("modalBackdrop").hidden = false;

  const preview = () => {
    const sel = document.getElementById("dTemplate");
    const box = document.getElementById("dWaPreview");
    if (!sel || !box) return;
    const tpl = state.templates.find((t) => t.id === sel.value) || state.templates[0];
    box.textContent = fillTemplate(tpl.isi, lead);
  };
  preview();
  const tplSel = document.getElementById("dTemplate");
  if (tplSel) tplSel.onchange = preview;

  document.getElementById("dSave").onclick = () => {
    const statusVal = document.getElementById("dStatus").value;
    if (statusVal === "__belum") lead.inCRM = false;
    else { lead.inCRM = true; lead.status = statusVal; }
    lead.projectId = document.getElementById("dProyek").value;
    lead.preferensi = document.getElementById("dPreferensi").value;
    const newDate = document.getElementById("dFollowupTanggal").value;
    if (newDate !== lead.followupTanggal) lead.followupSelesai = false;
    lead.followupTanggal = newDate;
    lead.followupTindakan = document.getElementById("dFollowupTindakan").value.trim();
    lead.nilaiDeal = Number(document.getElementById("dNilaiDeal").value) || 0;
    lead.catatan = document.getElementById("dCatatan").value;
    saveState(); syncLead(lead);
    closeDetail();
    render();
    showNotice("Perubahan " + lead.nama + " disimpan.");
  };

  const sendBtn = document.getElementById("dSendWa");
  if (sendBtn) sendBtn.onclick = () => {
    const tpl = state.templates.find((t) => t.id === tplSel.value) || state.templates[0];
    const message = fillTemplate(tpl.isi, lead);
    window.open("https://wa.me/" + waNumber(lead.telepon) + "?text=" + encodeURIComponent(message),
      "_blank", "noopener");
    lead.inCRM = true;
    if (lead.status === "Belum dihubungi") lead.status = "Dihubungi";
    lead.riwayat = lead.riwayat || [];
    lead.riwayat.push({
      tanggal: new Date().toISOString(),
      catatan: 'Pesan WhatsApp template "' + tpl.nama + '" dibuka untuk dikirim.',
    });
    saveState(); syncLead(lead);
    openDetail(lead.id);
    render();
    showNotice("WhatsApp dibuka untuk " + lead.nama + "; riwayat tercatat, status: " + lead.status + ".");
  };
}

function closeDetail() {
  document.getElementById("modalBackdrop").hidden = true;
  detailLeadId = null;
}


/* ---------- Supabase: auth + sinkronisasi database ----------
   Mode lokal (belum login / CDN gagal dimuat): aplikasi berjalan persis
   seperti sebelumnya dengan localStorage. Setelah login, leads dan
   templates dimuat dari database dan setiap perubahan di-upsert. */
let sbClient = null;
let sbUser = null;
let sbLoadedFor = null;      // user id yang datanya sudah dimuat
let localSnapshot = null;    // state lokal sebelum data database dimuat
let syncStatusText = "";
let syncStatusError = false;
let projectsTableMissing = false;   // database belum dimigrasi (migration-projects.sql)
let leadsColumnsMissing = false;    // kolom project_client_id/rating/ulasan belum ada
let migrationNoticeShown = false;

function migrationNotice() {
  if (migrationNoticeShown) return;
  migrationNoticeShown = true;
  showNotice("Fitur proyek belum termigrasi di database Supabase, jadi proyek hanya " +
    "tersimpan lokal di browser ini. Terapkan supabase/migration-projects.sql agar " +
    "proyek ikut tersinkron. Data lead lain tetap tersinkron seperti biasa.", true);
}
function isMissingSchemaError(error) {
  const msg = String((error && (error.message || error.code)) || error || "");
  return /project_client_id|projects|rating|ulasan|schema cache|does not exist|PGRST20[45]|42P01|42703/i.test(msg);
}

function leadToDb(lead, ownerId) {
  return {
    owner_id: ownerId,
    client_id: String(lead.id),
    skor: Number(lead.skor) || 0,
    tier: lead.tier || "",
    wilayah: lead.wilayah || "",
    kota: lead.kota || "",
    nama: lead.nama || "",
    kategori: lead.kategori || "",
    alamat: lead.alamat || "",
    telepon: lead.telepon || "",
    telepon_normalized: normalizePhone(lead.telepon),
    link_wa: lead.linkWA || "",
    status_website: lead.statusWebsite || "",
    jam_operasional: lead.jamOperasional || "",
    muncul_di_pencarian: String(lead.munculDiPencarian == null ? "" : lead.munculDiPencarian),
    listing_telepon_sama: String(lead.listingTeleponSama == null ? "" : lead.listingTeleponSama),
    alasan_skor: lead.alasanSkor || "",
    maps: lead.maps || "",
    latitude: String(lead.latitude == null ? "" : lead.latitude),
    longitude: String(lead.longitude == null ? "" : lead.longitude),
    place_id: lead.placeId || "",
    in_crm: !!lead.inCRM,
    status: lead.status || "Belum dihubungi",
    catatan: lead.catatan || "",
    followup_tanggal: lead.followupTanggal ? lead.followupTanggal : null,
    followup_tindakan: lead.followupTindakan || "",
    followup_selesai: !!lead.followupSelesai,
    preferensi: lead.preferensi || "Boleh dihubungi",
    nilai_deal: Number(lead.nilaiDeal) || 0,
    riwayat: Array.isArray(lead.riwayat) ? lead.riwayat : [],
    project_client_id: lead.projectId || "",
    rating: String(lead.rating == null ? "" : lead.rating),
    ulasan: String(lead.ulasan == null ? "" : lead.ulasan),
    updated_at: new Date().toISOString(),
  };
}

function dbToLead(row) {
  return {
    id: row.client_id,
    skor: Number(row.skor) || 0,
    tier: row.tier || "",
    wilayah: row.wilayah || "",
    kota: row.kota || "",
    nama: row.nama || "",
    kategori: row.kategori || "",
    alamat: row.alamat || "",
    telepon: row.telepon || "",
    linkWA: row.link_wa || "",
    statusWebsite: row.status_website || "",
    jamOperasional: row.jam_operasional || "",
    munculDiPencarian: row.muncul_di_pencarian || "",
    listingTeleponSama: row.listing_telepon_sama || "",
    alasanSkor: row.alasan_skor || "",
    maps: row.maps || "",
    latitude: row.latitude || "",
    longitude: row.longitude || "",
    placeId: row.place_id || "",
    inCRM: !!row.in_crm,
    status: row.status || "Belum dihubungi",
    catatan: row.catatan || "",
    followupTanggal: row.followup_tanggal || "",
    followupTindakan: row.followup_tindakan || "",
    followupSelesai: !!row.followup_selesai,
    preferensi: row.preferensi || "Boleh dihubungi",
    nilaiDeal: Number(row.nilai_deal) || 0,
    riwayat: Array.isArray(row.riwayat) ? row.riwayat : [],
    projectId: row.project_client_id || "",
    rating: row.rating == null ? "" : String(row.rating),
    ulasan: row.ulasan == null ? "" : String(row.ulasan),
  };
}

function projectToDb(project, ownerId) {
  return {
    owner_id: ownerId,
    client_id: String(project.id),
    nama: project.nama || "",
    kata_kunci: project.kataKunci || "",
    area: project.area || "",
    maks_hasil: MAKS_HASIL_OPTIONS.includes(Number(project.maksHasil))
      ? Number(project.maksHasil) : 20,
    updated_at: new Date().toISOString(),
  };
}

function dbToProject(row) {
  return {
    id: row.client_id,
    nama: row.nama || "",
    kataKunci: row.kata_kunci || "",
    area: row.area || "",
    maksHasil: MAKS_HASIL_OPTIONS.includes(Number(row.maks_hasil))
      ? Number(row.maks_hasil) : 20,
    dibuatPada: row.created_at || "",
  };
}

function templateToDb(tpl, ownerId) {
  return {
    owner_id: ownerId,
    slug: String(tpl.id),
    nama: tpl.nama || "",
    isi: tpl.isi || "",
    updated_at: new Date().toISOString(),
  };
}

function dbToTemplate(row) {
  return { id: row.slug, nama: row.nama || "", isi: row.isi || "" };
}

/* Buang duplikat berdasarkan nomor ternormalisasi (yang pertama menang),
   agar unggahan awal tidak menabrak unique index telepon per pemilik. */
function dedupeLeadsByPhone(leads) {
  const seen = new Set();
  const out = [];
  for (const lead of leads) {
    const key = normalizePhone(lead.telepon);
    if (key) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    out.push(lead);
  }
  return out;
}

function setSyncStatus(text, isError) {
  syncStatusText = text;
  syncStatusError = !!isError;
  if (typeof document === "undefined") return;
  const el = document.getElementById("syncStatus");
  if (el) {
    el.textContent = text;
    el.className = "sync-status" + (isError ? " error" : "");
  }
}

function syncError(action, error) {
  const msg = (error && error.message) || String(error || "kesalahan tidak dikenal");
  setSyncStatus("Database: gagal sinkron", true);
  showNotice("Gagal sinkron ke database (" + action + "): " + msg +
    ". Perubahan tersimpan lokal, coba lagi setelah koneksi pulih.", true);
}

/* Upsert batch leads (chunk 500). Mengembalikan true bila sukses / mode lokal.
   Bila database belum dimigrasi (kolom proyek/rating belum ada), ulangi
   tanpa kolom baru itu agar sinkronisasi lead lama tidak ikut gagal. */
async function syncLeads(leads) {
  if (!sbClient || !sbUser || !leads || !leads.length) return true;
  const upsertRows = async (rows) => {
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await sbClient.from("leads")
        .upsert(rows.slice(i, i + 500), { onConflict: "owner_id,client_id" });
      if (error) throw error;
    }
  };
  try {
    setSyncStatus("Database: menyinkronkan…");
    let rows = leads.map((l) => leadToDb(l, sbUser.id));
    if (leadsColumnsMissing) {
      rows = rows.map(({ project_client_id, rating, ulasan, ...rest }) => rest);
    }
    try {
      await upsertRows(rows);
    } catch (e) {
      if (!leadsColumnsMissing && isMissingSchemaError(e)) {
        leadsColumnsMissing = true;
        await upsertRows(rows.map(({ project_client_id, rating, ulasan, ...rest }) => rest));
        migrationNotice();
      } else throw e;
    }
    setSyncStatus("Database: terhubung");
    return true;
  } catch (e) {
    syncError("menyimpan lead", e);
    return false;
  }
}

function syncLead(lead) { return syncLeads(lead ? [lead] : []); }

async function syncTemplates(templates) {
  if (!sbClient || !sbUser || !templates || !templates.length) return true;
  try {
    const rows = templates.map((t) => templateToDb(t, sbUser.id));
    const { error } = await sbClient.from("templates")
      .upsert(rows, { onConflict: "owner_id,slug" });
    if (error) throw error;
    setSyncStatus("Database: terhubung");
    return true;
  } catch (e) {
    syncError("menyimpan template", e);
    return false;
  }
}

function syncTemplate(tpl) { return syncTemplates(tpl ? [tpl] : []); }

/* Sinkronisasi proyek: kegagalan (mis. tabel belum dimigrasi) hanya
   menampilkan notice, aplikasi dan data lokal tetap berjalan penuh. */
async function syncProjects(projects) {
  if (!sbClient || !sbUser || !projects || !projects.length) return true;
  if (projectsTableMissing) { migrationNotice(); return false; }
  try {
    const rows = projects.map((p) => projectToDb(p, sbUser.id));
    const { error } = await sbClient.from("projects")
      .upsert(rows, { onConflict: "owner_id,client_id" });
    if (error) throw error;
    setSyncStatus("Database: terhubung");
    return true;
  } catch (e) {
    if (isMissingSchemaError(e)) {
      projectsTableMissing = true;
      migrationNotice();
    } else {
      syncError("menyimpan proyek", e);
    }
    return false;
  }
}

function syncProject(project) { return syncProjects(project ? [project] : []); }

async function deleteRemoteProject(clientId) {
  if (!sbClient || !sbUser || projectsTableMissing) return true;
  try {
    const { error } = await sbClient.from("projects").delete()
      .eq("owner_id", sbUser.id).eq("client_id", String(clientId));
    if (error) throw error;
    return true;
  } catch (e) {
    if (isMissingSchemaError(e)) {
      projectsTableMissing = true;
      migrationNotice();
      return false;
    }
    syncError("menghapus proyek", e);
    return false;
  }
}

async function deleteRemoteLeads() {
  if (!sbClient || !sbUser) return true;
  try {
    setSyncStatus("Database: menyinkronkan…");
    const { error } = await sbClient.from("leads").delete().eq("owner_id", sbUser.id);
    if (error) throw error;
    setSyncStatus("Database: terhubung");
    return true;
  } catch (e) {
    syncError("mengosongkan data", e);
    return false;
  }
}

/* Ambil semua baris tabel milik pengguna, 1000 per halaman. */
async function fetchAllRows(table) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sbClient.from(table)
      .select("*").order("created_at", { ascending: true })
      .range(from, from + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

async function loadRemoteData() {
  setSyncStatus("Database: memuat data…");
  try {
    const [leadRows, tplRows] = await Promise.all([
      fetchAllRows("leads"), fetchAllRows("templates"),
    ]);
    /* Proyek dimuat terpisah agar tabel yang belum dimigrasi tidak
       menggagalkan pemuatan leads/templates. */
    let projectRows = null;
    try {
      projectRows = await fetchAllRows("projects");
    } catch (e) {
      if (isMissingSchemaError(e)) {
        projectsTableMissing = true;
        migrationNotice();
      } else throw e;
    }
    if (projectRows && projectRows.length) {
      state.projects = projectRows.map(dbToProject);
    } else if (projectRows && state.projects.length) {
      await syncProjects(state.projects);
    }
    if (leadRows.length) {
      /* Database berisi data: jadikan sumber utama. */
      state.leads = leadRows.map(dbToLead);
      selectedIds.clear();
      prospekPage = 1;
    } else if (state.leads.length) {
      /* Database kosong, ada data lokal: unggah otomatis (dedupe telepon). */
      const upload = dedupeLeadsByPhone(state.leads);
      const skipped = state.leads.length - upload.length;
      state.leads = upload;
      if (await syncLeads(upload)) {
        showNotice(upload.length + " lead lokal diunggah ke database akun Anda." +
          (skipped ? " " + skipped + " duplikat nomor dilewati." : ""));
      }
    }
    if (projectRows) {
      const known = new Set(state.projects.map((p) => p.id));
      for (const lead of state.leads) {
        if (lead.projectId && !known.has(lead.projectId)) lead.projectId = "";
      }
      if (prospekFilter.projectId && prospekFilter.projectId !== "__tanpa" &&
          !known.has(prospekFilter.projectId)) prospekFilter.projectId = "";
      if (crmFilter.projectId && crmFilter.projectId !== "__tanpa" &&
          !known.has(crmFilter.projectId)) crmFilter.projectId = "";
    }
    if (tplRows.length) {
      state.templates = tplRows.map(dbToTemplate);
    } else {
      await syncTemplates(state.templates);
    }
    saveState();
    setSyncStatus("Database: terhubung");
    render();
  } catch (e) {
    syncError("memuat data", e);
  }
}

function renderAccountPanel() {
  const panel = document.getElementById("accountPanel");
  if (!panel) return;
  const note = document.getElementById("storageNote");
  if (!sbClient) {
    panel.innerHTML = "<h2>Akun &amp; Database</h2>" +
      '<p class="account-note">Database tidak tersedia (library Supabase gagal dimuat). Aplikasi berjalan dalam mode lokal.</p>';
    return;
  }
  if (sbUser) {
    panel.innerHTML = "<h2>Akun &amp; Database</h2>" +
      '<p class="account-email">' + esc(sbUser.email || "") + "</p>" +
      '<p class="sync-status' + (syncStatusError ? " error" : "") + '" id="syncStatus">' +
        esc(syncStatusText || "Database: terhubung") + "</p>" +
      '<div class="account-actions"><button class="btn btn-sm" id="signOutBtn" type="button">Keluar</button></div>';
    if (note) note.textContent = "Data tersinkron ke database Supabase akun Anda; salinan cache tetap ada di browser ini.";
    document.getElementById("signOutBtn").onclick = async () => {
      const { error } = await sbClient.auth.signOut();
      if (error) showNotice("Gagal keluar: " + error.message, true);
    };
    return;
  }
  panel.innerHTML = "<h2>Akun &amp; Database</h2>" +
    '<form id="authForm">' +
    '<label for="authEmail">Email</label>' +
    '<input id="authEmail" type="email" autocomplete="email" required placeholder="nama@email.com">' +
    '<label for="authPassword">Password</label>' +
    '<input id="authPassword" type="password" autocomplete="current-password" required minlength="6" placeholder="Minimal 6 karakter">' +
    '<div class="account-actions">' +
    '<button class="btn btn-sm btn-primary" id="signInBtn" type="submit">Masuk</button>' +
    '<button class="btn btn-sm" id="signUpBtn" type="button">Daftar</button>' +
    "</div></form>" +
    '<p class="account-note" style="margin-top:.55rem">Belum masuk = mode lokal di browser ini. Masuk untuk menyimpan data ke database dan mengaksesnya dari perangkat lain.</p>';
  if (note) note.textContent = "Mode lokal: data tersimpan di browser ini (localStorage). Masuk akun untuk menyimpan ke database Supabase.";
  const creds = () => ({
    email: document.getElementById("authEmail").value.trim(),
    password: document.getElementById("authPassword").value,
  });
  document.getElementById("authForm").onsubmit = async (e) => {
    e.preventDefault();
    const { email, password } = creds();
    const { error } = await sbClient.auth.signInWithPassword({ email, password });
    if (error) showNotice("Gagal masuk: " + error.message, true);
    else showNotice("Berhasil masuk sebagai " + email + ".");
  };
  document.getElementById("signUpBtn").onclick = async () => {
    const { email, password } = creds();
    if (!email || password.length < 6) {
      showNotice("Isi email dan password minimal 6 karakter untuk daftar.", true);
      return;
    }
    const { data, error } = await sbClient.auth.signUp({ email, password });
    if (error) showNotice("Gagal daftar: " + error.message, true);
    else if (!data.session) showNotice("Pendaftaran diterima. Cek email Anda untuk konfirmasi, lalu masuk.");
    else showNotice("Akun dibuat dan Anda sudah masuk sebagai " + email + ".");
  };
}

function handleSession(user) {
  sbUser = user || null;
  if (!sbUser) {
    sbLoadedFor = null;
    if (localSnapshot) {
      state = localSnapshot;
      localSnapshot = null;
      selectedIds.clear();
      prospekPage = 1;
      saveState();
      render();
    }
    setSyncStatus("");
    renderAccountPanel();
    return;
  }
  renderAccountPanel();
  if (sbLoadedFor === sbUser.id) return;
  sbLoadedFor = sbUser.id;
  if (!localSnapshot) localSnapshot = JSON.parse(JSON.stringify(state));
  loadRemoteData();
}

function initSupabase() {
  const cfg = typeof window !== "undefined" ? window.RAZOPROSPEK_SUPABASE : null;
  if (!cfg || !cfg.url || !cfg.publishableKey ||
      typeof window === "undefined" || !window.supabase ||
      typeof window.supabase.createClient !== "function") {
    sbClient = null;
    renderAccountPanel();
    return;
  }
  try {
    sbClient = window.supabase.createClient(cfg.url, cfg.publishableKey);
  } catch (e) {
    sbClient = null;
    renderAccountPanel();
    showNotice("Database tidak tersedia: " + e.message + ". Mode lokal tetap berjalan.", true);
    return;
  }
  renderAccountPanel();
  sbClient.auth.getSession()
    .then(({ data }) => handleSession(data && data.session ? data.session.user : null))
    .catch((e) => showNotice("Gagal memeriksa sesi login: " + e.message, true));
  sbClient.auth.onAuthStateChange((_event, session) => {
    handleSession(session ? session.user : null);
  });
}

/* ---------- Render & navigasi ---------- */
const VIEW_TITLES = {
  dashboard: "Dashboard", proyek: "Proyek Pencarian", prospek: "Prospek", crm: "CRM",
  aktivitas: "Aktivitas", template: "Template WhatsApp", laporan: "Laporan",
};

function render() {
  const app = document.getElementById("app");
  document.getElementById("pageTitle").textContent = VIEW_TITLES[currentView] || "Dashboard";
  document.querySelectorAll("#mainNav button").forEach((b) =>
    b.classList.toggle("active", b.dataset.view === currentView));
  const due = dueFollowups().length;
  const badge = document.getElementById("badgeAktivitas");
  badge.hidden = due === 0;
  badge.textContent = due;

  if (currentView === "dashboard") app.innerHTML = viewDashboard();
  else if (currentView === "proyek") { app.innerHTML = viewProyek(); bindProyek(); }
  else if (currentView === "prospek") { app.innerHTML = viewProspek(); bindProspek(); }
  else if (currentView === "crm") { app.innerHTML = viewCRM(); bindCRM(); }
  else if (currentView === "aktivitas") app.innerHTML = viewAktivitas();
  else if (currentView === "template") { app.innerHTML = viewTemplate(); bindTemplate(); }
  else if (currentView === "laporan") app.innerHTML = viewLaporan();
}

function init() {
  document.querySelectorAll("#mainNav button").forEach((b) => {
    b.onclick = () => {
      currentView = b.dataset.view;
      document.getElementById("sidebar").classList.remove("open");
      render();
    };
  });
  document.getElementById("menuBtn").onclick = () =>
    document.getElementById("sidebar").classList.toggle("open");

  document.getElementById("importBtn").onclick = () => openImportModal("");
  document.getElementById("importFile").addEventListener("change", (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    const pending = pendingImport;
    pendingImport = null;
    if (!file) return;
    file.text().then(async (text) => {
      try {
        let projectId = pending ? pending.projectId || "" : "";
        if (pending && pending.newProject) {
          const project = createProject(pending.newProject);
          projectId = project.id;
          await syncProject(project);
        }
        const r = importCSVText(text, projectId);
        syncLeads(r.leads);
        prospekPage = 1;
        render();
        showNotice("Import selesai: " + r.ditambah + " lead ditambah" +
          (projectId ? ' ke proyek "' + projectName(projectId) + '"' : "") + ", " +
          r.duplikat + " duplikat dilewati" +
          (r.diperbarui ? " (" + r.diperbarui + " di antaranya dimasukkan ke proyek tujuan)" : "") +
          ", " + r.dilewati + " baris tidak valid dilewati.");
      } catch (err) {
        showNotice("Import gagal: " + err.message, true);
      }
    }).catch((err) => showNotice("Tidak bisa membaca file: " + err.message, true));
  });

  document.getElementById("loadSampleBtn").onclick = () => {
    try {
      let sampleProject = projectById("proyek-contoh");
      if (!sampleProject) {
        sampleProject = createProject({
          id: "proyek-contoh",
          nama: "Contoh — Renovasi & Interior",
          kataKunci: "Renovasi, Interior",
          area: "Depok, Bekasi, Jogja",
          maksHasil: 20,
        });
        syncProject(sampleProject);
      }
      const r = importCSVText(SAMPLE_CSV, sampleProject.id);
      syncLeads(r.leads);
      render();
      showNotice(r.ditambah
        ? r.ditambah + ' lead contoh fiktif dimuat ke proyek "' + sampleProject.nama +
          '". Ganti dengan Import CSV data asli Anda.'
        : "Data contoh sudah pernah dimuat (duplikat dilewati).");
    } catch (err) {
      showNotice("Gagal memuat data contoh: " + err.message, true);
    }
  };

  document.getElementById("clearDataBtn").onclick = async () => {
    if (!state.leads.length && !sbUser) { showNotice("Data sudah kosong."); return; }
    const where = sbUser ? "di database akun Anda dan browser ini" : "di browser ini";
    if (!confirm("Kosongkan semua data lead, CRM, catatan, dan riwayat " + where + "? Proyek dan template tetap disimpan. Tindakan ini tidak bisa dibatalkan.")) return;
    if (sbUser && !(await deleteRemoteLeads())) return; // error sudah ditampilkan
    state.leads = [];
    selectedIds.clear();
    prospekPage = 1;
    saveState();
    render();
    showNotice("Semua data lead dikosongkan.");
  };

  document.getElementById("modalClose").onclick = closeDetail;
  document.getElementById("modalBackdrop").addEventListener("click", (e) => {
    if (e.target.id === "modalBackdrop") closeDetail();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDetail(); });

  /* Aksi global dari tombol data-action */
  document.getElementById("app").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const lead = leadById(btn.dataset.id);
    if (!lead) return;
    if (btn.dataset.action === "detail") openDetail(lead.id);
    else if (btn.dataset.action === "to-crm") {
      lead.inCRM = true;
      lead.status = "Belum dihubungi";
      saveState(); syncLead(lead); render();
      showNotice(lead.nama + " dimasukkan ke CRM.");
    } else if (btn.dataset.action === "done-followup") {
      lead.followupSelesai = true;
      saveState(); syncLead(lead); render();
      showNotice("Follow-up " + lead.nama + " ditandai selesai.");
    }
  });

  render();
  initSupabase();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}

/* Ekspor fungsi murni untuk pengujian Node (tidak berpengaruh di browser). */
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    parseCSV, toCSV, csvEscape, normalizePhone, waNumber, fillTemplate,
    leadToDb, dbToLead, templateToDb, dbToTemplate, projectToDb, dbToProject,
    dedupeLeadsByPhone, SAMPLE_CSV, CSV_HEADERS,
    /* Untuk pengujian Node: logika proyek/filter/laporan + client palsu. */
    importCSVText, createProject, updateProject, deleteProject,
    projectById, projectLeads, projectStats, projectReportRows,
    websiteGroup, websiteCounts, filteredProspek, viewProyek, viewProspek,
    viewCRM, viewLaporan, syncProjects, syncProject, deleteRemoteProject,
    syncLeads, prospekFilter, crmFilter,
    getState: () => state,
    setState: (s) => { state = normalizeState(s); },
    setSupabaseForTest: (client, user) => {
      sbClient = client; sbUser = user;
      projectsTableMissing = false; leadsColumnsMissing = false;
      migrationNoticeShown = false;
    },
  };
}
