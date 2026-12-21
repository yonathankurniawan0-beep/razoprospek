"use strict";
/* RazoProspek — MVP lokal (vanilla JS, localStorage).
   Data lead hanya hidup di browser pengguna; tidak ada server. */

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
   "Muat Data Contoh" tetap jalan saat index.html dibuka via file://. */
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

function defaultState() {
  return { leads: [], templates: JSON.parse(JSON.stringify(DEFAULT_TEMPLATES)) };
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
    return parsed;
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
  const el = document.getElementById("notice");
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
   Mengembalikan {ditambah, duplikat, dilewati}. */
function importCSVText(text) {
  const rows = parseCSV(text);
  if (rows.length < 2) throw new Error("CSV kosong atau hanya berisi header.");
  const headers = rows[0].map((h) => h.trim());
  const missing = ["Nama Usaha", "Telepon"].filter((h) => !headers.includes(h));
  if (missing.length) {
    throw new Error("Kolom wajib tidak ditemukan: " + missing.join(", ") +
      ". Pastikan format CSV sama dengan data/contoh-lead.csv.");
  }
  const existing = new Set(state.leads.map((l) => normalizePhone(l.telepon)).filter(Boolean));
  let ditambah = 0, duplikat = 0, dilewati = 0;
  for (const cells of rows.slice(1)) {
    const lead = rowToLead(headers, cells);
    const phoneKey = normalizePhone(lead.telepon);
    if (!lead.nama || !phoneKey) { dilewati++; continue; }
    if (existing.has(phoneKey)) { duplikat++; continue; }
    existing.add(phoneKey);
    state.leads.push(lead);
    ditambah++;
  }
  saveState();
  return { ditambah, duplikat, dilewati };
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
  const noWeb = /tidak ada|belum terdeteksi/i.test(lead.statusWebsite || "");
  return '<span class="pill' + (noWeb ? " no-web" : "") + '">' +
    esc(lead.statusWebsite || "Status website tidak diketahui") + "</span>";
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
const prospekFilter = { q: "", wilayah: "", kota: "", kategori: "", tier: "", status: "", sort: "skor-desc" };

function filteredProspek() {
  const f = prospekFilter;
  const q = f.q.trim().toLowerCase();
  let list = state.leads.filter((l) => {
    if (q && !(l.nama + " " + l.alamat + " " + l.telepon).toLowerCase().includes(q)) return false;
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
          <div class="sub">${esc(l.alamat)}</div></td>
      <td>${esc(l.telepon)}<div class="sub">${websitePill(l)}</div></td>
      <td>${statusPill(l)}<div class="sub">${esc(l.alasanSkor)}</div></td>
      <td><div class="row-actions">
        ${l.maps ? `<a class="btn btn-sm" href="${esc(l.maps)}" target="_blank" rel="noopener">Buka Maps</a>` : ""}
        ${waLink(l)}
        <button class="btn btn-sm" data-action="detail" data-id="${l.id}">Detail</button>
        ${l.inCRM ? "" : `<button class="btn btn-sm btn-primary" data-action="to-crm" data-id="${l.id}">+ CRM</button>`}
      </div></td>
    </tr>`).join("");

  return `
  <div class="filters">
    <div><label for="fQ">Cari nama, alamat, atau telepon</label>
      <input id="fQ" type="search" value="${esc(f.q)}" placeholder="mis. interior, Depok, 0812..."></div>
    ${filterSelect("fWilayah", "Wilayah", opts(uniqueSorted(state.leads.map((l) => l.wilayah)), "Semua wilayah"), f.wilayah)}
    ${filterSelect("fKota", "Kota/Kabupaten", opts(uniqueSorted(state.leads.map((l) => l.kota)), "Semua kota"), f.kota)}
    ${filterSelect("fKategori", "Kategori", opts(uniqueSorted(state.leads.map((l) => l.kategori)), "Semua kategori"), f.kategori)}
    ${filterSelect("fTier", "Tier", opts(uniqueSorted(state.leads.map((l) => l.tier)), "Semua tier"), f.tier)}
    ${filterSelect("fStatus", "Status CRM", [["", "Semua status"], ["__belum_crm", "Belum masuk CRM"], ...STATUSES.map((s) => [s, s])], f.status)}
  </div>
  <div style="display:flex;gap:.6rem;align-items:end;margin-bottom:.9rem;flex-wrap:wrap">
    <div style="min-width:200px"><label for="fSort">Urutkan</label>
      <select id="fSort">
        <option value="skor-desc" ${f.sort === "skor-desc" ? "selected" : ""}>Skor tertinggi</option>
        <option value="skor-asc" ${f.sort === "skor-asc" ? "selected" : ""}>Skor terendah</option>
        <option value="nama" ${f.sort === "nama" ? "selected" : ""}>Nama A-Z</option>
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
  onFilter("fQ", "q"); onFilter("fWilayah", "wilayah"); onFilter("fKota", "kota");
  onFilter("fKategori", "kategori"); onFilter("fTier", "tier"); onFilter("fStatus", "status");
  onFilter("fSort", "sort");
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
    let n = 0;
    for (const id of selectedIds) {
      const lead = leadById(id);
      if (lead && !lead.inCRM) { lead.inCRM = true; lead.status = "Belum dihubungi"; n++; }
    }
    selectedIds.clear();
    saveState(); render();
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

/* ---------- CRM ---------- */
const crmFilter = { status: "", dueOnly: false, q: "" };

function setStatus(lead, status) {
  lead.inCRM = true;
  lead.status = status;
  saveState();
}

function viewCRM() {
  const crm = crmLeads();
  if (!crm.length) {
    return emptyState("CRM masih kosong",
      "Buka menu Prospek, pilih lead yang potensial, lalu klik Masukkan ke CRM.");
  }
  const tabs = `<div class="tabs">
    <button data-crm-mode="pipeline" class="${crmMode === "pipeline" ? "active" : ""}">Pipeline</button>
    <button data-crm-mode="daftar" class="${crmMode === "daftar" ? "active" : ""}">Daftar</button>
  </div>`;
  return tabs + (crmMode === "pipeline" ? crmPipeline(crm) : crmList(crm));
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
        <option value="1" ${crmFilter.dueOnly ? "selected" : ""}>Jatuh tempo hari ini / terlambat (${dueFollowups().length})</option>
      </select></div>
  </div>
  <div class="tabs">${chips.map(([v, t, n]) =>
    `<button data-crm-status="${esc(v)}" class="${crmFilter.status === v ? "active" : ""}">${esc(t)} (${n})</button>`).join("")}</div>
  <div class="table-wrap"><table>
    <thead><tr><th>Prospek</th><th>Status</th><th>Follow-up</th><th>Catatan</th><th>Aksi</th></tr></thead>
    <tbody>${list.map((l) => `<tr>
      <td><strong>${esc(l.nama)}</strong><div class="sub">${esc(l.kota)}, ${esc(l.wilayah)} · Skor ${l.skor}</div></td>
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
    .replace(/\{\{\s*kategori\s*\}\}/g, () => lead ? lead.kategori : "{{kategori}}");
}

function viewTemplate() {
  return `<p class="hint" style="margin-top:0">Variabel yang tersedia: <code>{{nama_bisnis}}</code>
    <code>{{kota}}</code> <code>{{kategori}}</code> — terisi otomatis saat mengirim dari detail prospek.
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
      saveState(); render();
      showNotice('Template "' + t.nama + '" disimpan.');
    };
  });
}

/* ---------- Laporan ---------- */
function viewLaporan() {
  const crm = crmLeads();
  if (!crm.length) {
    return emptyState("Belum ada data laporan",
      "Masukkan prospek ke CRM dan gerakkan statusnya untuk melihat funnel penjualan.");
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
    lead.preferensi = document.getElementById("dPreferensi").value;
    const newDate = document.getElementById("dFollowupTanggal").value;
    if (newDate !== lead.followupTanggal) lead.followupSelesai = false;
    lead.followupTanggal = newDate;
    lead.followupTindakan = document.getElementById("dFollowupTindakan").value.trim();
    lead.nilaiDeal = Number(document.getElementById("dNilaiDeal").value) || 0;
    lead.catatan = document.getElementById("dCatatan").value;
    saveState();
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
    saveState();
    openDetail(lead.id);
    render();
    showNotice("WhatsApp dibuka untuk " + lead.nama + "; riwayat tercatat, status: " + lead.status + ".");
  };
}

function closeDetail() {
  document.getElementById("modalBackdrop").hidden = true;
  detailLeadId = null;
}

/* ---------- Render & navigasi ---------- */
const VIEW_TITLES = {
  dashboard: "Dashboard", prospek: "Prospek", crm: "CRM",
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

  document.getElementById("importBtn").onclick = () => document.getElementById("importFile").click();
  document.getElementById("importFile").addEventListener("change", (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    file.text().then((text) => {
      try {
        const r = importCSVText(text);
        prospekPage = 1;
        render();
        showNotice("Import selesai: " + r.ditambah + " lead ditambah, " +
          r.duplikat + " duplikat dilewati, " + r.dilewati + " baris tidak valid dilewati.");
      } catch (err) {
        showNotice("Import gagal: " + err.message, true);
      }
    }).catch((err) => showNotice("Tidak bisa membaca file: " + err.message, true));
  });

  document.getElementById("loadSampleBtn").onclick = () => {
    try {
      const r = importCSVText(SAMPLE_CSV);
      render();
      showNotice(r.ditambah
        ? r.ditambah + " lead contoh fiktif dimuat. Ganti dengan Import CSV data asli Anda."
        : "Data contoh sudah pernah dimuat (duplikat dilewati).");
    } catch (err) {
      showNotice("Gagal memuat data contoh: " + err.message, true);
    }
  };

  document.getElementById("clearDataBtn").onclick = () => {
    if (!state.leads.length) { showNotice("Data sudah kosong."); return; }
    if (!confirm("Kosongkan semua data lead, CRM, catatan, dan riwayat di browser ini? Template tetap disimpan. Tindakan ini tidak bisa dibatalkan.")) return;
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
      saveState(); render();
      showNotice(lead.nama + " dimasukkan ke CRM.");
    } else if (btn.dataset.action === "done-followup") {
      lead.followupSelesai = true;
      saveState(); render();
      showNotice("Follow-up " + lead.nama + " ditandai selesai.");
    }
  });

  render();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}

/* Ekspor fungsi murni untuk pengujian Node (tidak berpengaruh di browser). */
if (typeof module !== "undefined" && module.exports) {
  module.exports = { parseCSV, toCSV, csvEscape, normalizePhone, waNumber, fillTemplate, SAMPLE_CSV, CSV_HEADERS };
}
