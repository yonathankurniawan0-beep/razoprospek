function bindDashboard() {
  document.querySelectorAll("[data-dash-goto]").forEach((b) => {
    b.onclick = () => {
      currentView = b.dataset.dashGoto;
      if (currentView === "crm") crmFilter.projectId = "__list";
      render();
    };
  });
}

/* Konfirmasi hapus massal proyek: lead TIDAK ikut terhapus,
   menjadi tanpa proyek (sama seperti hapus satu proyek). */
function openProjectBulkDeleteConfirm(ids) {
  const projects = ids.map((id) => projectById(id)).filter(Boolean);
  if (!projects.length) return;
  const leadCount = projects.reduce((n, p) => n + projectLeads(p.id).length, 0);
  const names = projects.slice(0, 8).map((p) => `<li>${esc(projectDisplayName(p))}</li>`).join("");
  const more = projects.length > 8
    ? `<li>…dan ${projects.length - 8} proyek lainnya</li>` : "";
  document.getElementById("modalTitle").textContent = "Hapus " + projects.length + " proyek?";
  document.getElementById("modalBody").innerHTML = `
    <p style="margin-top:0">Proyek berikut akan dihapus permanen:</p>
    <ul class="bulk-delete-list">${names}${more}</ul>
    <p><strong>${leadCount} lead</strong> di dalam proyek tersebut <strong>tidak ikut
      terhapus</strong> — mereka menjadi <strong>tanpa proyek</strong> dan tetap ada
      di daftar prospek/CRM.</p>
    <div class="modal-actions">
      <button class="btn btn-danger" type="button" id="bulkDeleteProjectsConfirm">Ya, hapus ${projects.length} proyek</button>
      <button class="btn" type="button" id="bulkDeleteProjectsCancel">Batal</button>
    </div>`;
  openModal();
  document.getElementById("bulkDeleteProjectsCancel").onclick = closeDetail;
  document.getElementById("bulkDeleteProjectsConfirm").onclick = async () => {
    const changedLeads = [];
    let deleted = 0;
    for (const p of projects) {
      const result = deleteProject(p.id);
      if (!result) continue;
      deleted++;
      changedLeads.push(...result.changedLeads);
    }
    selectedProjectIds.clear();
    closeDetail();
    await syncLeads(changedLeads);
    for (const p of projects) await deleteRemoteProject(p.id);
    render();
    showNotice(deleted + " proyek dihapus; " + changedLeads.length +
      " lead menjadi tanpa proyek.");
  };
}

/* Ringkasan filter Prospek yang aktif, untuk konteks modal hapus massal. */
function prospekFilterSummary() {
  const f = prospekFilter;
  const parts = [];
  if (f.q.trim()) parts.push('pencarian "' + f.q.trim() + '"');
  if (f.website === "belum") parts.push("web belum terdeteksi");
  if (f.website === "punya") parts.push("punya website");
  const waLabels = { aktif: "WA aktif", tidak_aktif: "WA tidak aktif",
    belum: "WA belum dicek", ada: "punya nomor WA", tidak: "tanpa nomor WA valid" };
  if (waLabels[f.wa]) parts.push(waLabels[f.wa]);
  if (f.projectId === "__tanpa") parts.push("tanpa proyek");
  else if (f.projectId) parts.push("proyek " + projectName(f.projectId));
  if (f.wilayah) parts.push("wilayah " + f.wilayah);
  if (f.kota) parts.push("kota/kabupaten " + f.kota);
  if (f.kategori) parts.push("kategori " + f.kategori);
  if (f.tier) parts.push("tier " + f.tier);
  if (f.status === "__belum_crm") parts.push("belum masuk CRM");
  else if (f.status) parts.push("status CRM " + f.status);
  return parts.join(", ");
}

/* Konfirmasi hapus massal prospek (tombol "Hapus terpilih" di bar
   pilihan, sejajar "Masukkan ke CRM"): lead dihapus permanen,
   termasuk data CRM-nya. */
function openProspekBulkDeleteConfirm(ids) {
  const leads = ids.map((id) => leadById(id)).filter(Boolean);
  if (!leads.length) return;
  const filtered = filteredProspek();
  const allFiltered = filtered.length > 0 &&
    filtered.every((l) => selectedIds.has(l.id)) && leads.length >= filtered.length;
  const crmCount = leads.filter((l) => l.inCRM).length;
  const names = leads.slice(0, 8).map((l) => `<li>${esc(l.nama)}</li>`).join("");
  const more = leads.length > 8
    ? `<li>…dan ${leads.length - 8} prospek lainnya</li>` : "";
  const filterSummary = prospekFilterSummary();
  document.getElementById("modalTitle").textContent =
    "Hapus " + leads.length + " prospek?";
  document.getElementById("modalBody").innerHTML = `
    ${allFiltered ? `<p style="margin-top:0">Pilihan ini mencakup <strong>semua
      ${filtered.length} prospek hasil filter</strong>${filterSummary
        ? " (" + esc(filterSummary) + ")" : ""}.</p>` : ""}
    <p${allFiltered ? "" : ' style="margin-top:0"'}><strong>${leads.length} prospek</strong>
      berikut akan dihapus <strong>permanen</strong> dari daftar prospek dan CRM,
      termasuk status CRM, catatan, riwayat, dan jadwal follow-up-nya.
      Tindakan ini tidak bisa dibatalkan.</p>
    <ul class="bulk-delete-list">${names}${more}</ul>
    ${crmCount ? `<p>Di antaranya <strong>${crmCount} prospek</strong> sudah masuk CRM
      dan akan hilang dari pipeline juga.</p>` : ""}
    <div class="modal-actions">
      <button class="btn btn-danger" type="button" id="bulkDeleteProspekConfirm">Ya, hapus ${leads.length} prospek</button>
      <button class="btn" type="button" id="bulkDeleteProspekCancel">Batal</button>
    </div>`;
  openModal();
  document.getElementById("bulkDeleteProspekCancel").onclick = closeDetail;
  document.getElementById("bulkDeleteProspekConfirm").onclick = async () => {
    const idSet = new Set(leads.map((l) => String(l.id)));
    state.leads = state.leads.filter((l) => !idSet.has(String(l.id)));
    selectedIds.clear();
    if (detailLeadId && idSet.has(String(detailLeadId))) detailLeadId = null;
    saveState();
    closeDetail();
    await deleteRemoteLeadsByIds([...idSet]);
    render();
    showNotice(leads.length + " prospek dihapus.");
  };
}

/* Beri nama grup "Tanpa proyek": modal nama proyek baru; semua lead
   tanpa proyek dipindahkan ke proyek itu sekaligus. */
function openTanpaProjectName() {
  const n = projectLeads("").length;
  if (!n) { showNotice("Tidak ada lead tanpa proyek.", true); return; }
  document.getElementById("modalTitle").textContent = "Beri Nama Proyek";
  document.getElementById("modalBody").innerHTML = `
    <p style="margin-top:0">Semua <strong>${n} lead</strong> tanpa proyek akan
      dipindahkan ke proyek baru ini.</p>
    <form id="tanpaProjectForm">
      <div class="form-grid">
        <div><label for="tNama">Nama Proyek</label>
          <input id="tNama" placeholder="Contoh: Renovasi Depok" required></div>
        <div><label for="tKataKunci">Kata Kunci Bisnis</label>
          <input id="tKataKunci" placeholder="Opsional: Renovasi, Interior..."></div>
        <div><label for="tArea">Area Lokasi</label>
          <input id="tArea" placeholder="Opsional: Depok"></div>
        <div><label for="tMaksHasil">Maksimal Hasil</label>
          ${maksHasilSelect("tMaksHasil", 50)}</div>
      </div>
      <div class="modal-actions">
        <button class="btn btn-primary" type="submit">Buat Proyek &amp; Pindahkan ${n} Lead</button>
        <button class="btn" type="button" id="tanpaProjectCancel">Batal</button>
      </div>
    </form>`;
  openModal();
  document.getElementById("tNama").focus();
  document.getElementById("tanpaProjectCancel").onclick = closeDetail;
  document.getElementById("tanpaProjectForm").onsubmit = async (e) => {
    e.preventDefault();
    const nama = document.getElementById("tNama").value.trim();
    if (!nama) {
      showNotice("Nama proyek wajib diisi.", true);
      document.getElementById("tNama").focus();
      return;
    }
    const duplikat = findProjectByName(nama);
    if (duplikat) {
      showNotice('Nama "' + duplikat.nama + '" sudah dipakai proyek lain. Pakai nama yang berbeda.', true);
      document.getElementById("tNama").focus();
      return;
    }
    const result = createProjectFromTanpa({
      nama,
      kataKunci: document.getElementById("tKataKunci").value,
      area: document.getElementById("tArea").value,
      maksHasil: document.getElementById("tMaksHasil").value,
    });
    if (!result) {
      closeDetail();
      render();
      showNotice("Tidak ada lead tanpa proyek.", true);
      return;
    }
    closeDetail();
    /* Proyek diantrekan lebih dulu, baru lead-nya (urutan outbox). */
    await syncProject(result.project);
    await syncLeads(result.movedLeads);
    render();
    showNotice('Proyek "' + result.project.nama + '" dibuat, ' +
      result.movedLeads.length + " lead dipindahkan.");
  };
}

function bindProyek() {
  const buat = document.getElementById("buatProyekBtn");
  if (buat) buat.onclick = () => openProjectCreate();
  const beriNamaTanpa = document.getElementById("beriNamaTanpaBtn");
  if (beriNamaTanpa) beriNamaTanpa.onclick = () => openTanpaProjectName();
  document.querySelectorAll(".project-check").forEach((cb) => {
    cb.onchange = () => {
      if (cb.checked) selectedProjectIds.add(cb.dataset.id);
      else selectedProjectIds.delete(cb.dataset.id);
      render();
    };
  });
  const checkAll = document.getElementById("projectCheckAll");
  if (checkAll) {
    const boxes = [...document.querySelectorAll(".project-check")];
    const checked = boxes.filter((cb) => cb.checked).length;
    checkAll.indeterminate = checked > 0 && checked < boxes.length;
    checkAll.onchange = () => {
      selectedProjectIds = checkAll.checked
        ? new Set(state.projects.map((p) => p.id)) : new Set();
      render();
    };
  }
  const bulkDelete = document.getElementById("bulkDeleteProjectsBtn");
  if (bulkDelete) bulkDelete.onclick = () =>
    openProjectBulkDeleteConfirm([...selectedProjectIds]);
  const bulkClear = document.getElementById("bulkClearProjectsBtn");
  if (bulkClear) bulkClear.onclick = () => { selectedProjectIds.clear(); render(); };
  document.querySelectorAll("[data-project-action]").forEach((b) => {
    b.onclick = async () => {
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
        if (b.dataset.confirmDelete !== "1") {
          b.dataset.confirmDelete = "1";
          const original = b.innerHTML;
          b.classList.add("confirming");
          b.textContent = "Yakin hapus? " + n + " lead jadi tanpa proyek";
          setTimeout(() => {
            if (b.isConnected) {
              delete b.dataset.confirmDelete;
              b.classList.remove("confirming");
              b.innerHTML = original;
            }
          }, 6000);
          return;
        }
        const result = deleteProject(id);
        await syncLeads(result.changedLeads);
        await deleteRemoteProject(id);
        render();
        showNotice('Proyek "' + projectDisplayName(p) + '" dihapus; ' + result.changedLeads.length +
          " lead menjadi tanpa proyek.");
      }
    };
  });
}

/* Modal import CSV: pilih proyek tujuan secara eksplisit —
   proyek yang sudah ada, proyek baru (input nama), atau tanpa proyek. */
let pendingImport = null; // {projectId} atau {newProject:{...}}
function findProjectByName(nama) {
  const key = String(nama || "").trim().toLowerCase();
  if (!key) return null;
  return state.projects.find((p) => !isUnnamedProject(p) && p.nama.trim().toLowerCase() === key) || null;
}
function openImportModal(preselectedProjectId) {
  document.getElementById("modalTitle").textContent = "Import CSV Lead";
  const hasProjects = state.projects.length > 0;
  const defaultMode = preselectedProjectId ? "existing"
    : hasProjects ? "existing" : "new";
  const options = state.projects.map((p) =>
    `<option value="${esc(p.id)}" ${preselectedProjectId === p.id ? "selected" : ""}>${esc(projectDisplayName(p))}</option>`).join("");
  const radio = (value, label, desc) => `
    <label class="import-choice${defaultMode === value ? " active" : ""}">
      <input type="radio" name="importMode" value="${value}" ${defaultMode === value ? "checked" : ""}>
      <span><strong>${label}</strong><span class="sub">${desc}</span></span>
    </label>`;
  document.getElementById("modalBody").innerHTML = `
    <p class="hint" style="margin-top:0">Lead hasil import akan masuk ke proyek tujuan yang dipilih.
      Lead duplikat (nomor sama) yang belum berproyek ikut dimasukkan ke proyek tujuan.</p>
    <p class="import-choice-title">Proyek tujuan</p>
    <div class="import-choices" role="radiogroup" aria-label="Proyek tujuan">
      ${hasProjects ? radio("existing", "Pilih proyek yang ada",
        "Lead masuk ke proyek yang sudah dibuat sebelumnya.") : ""}
      ${radio("new", "Buat proyek baru",
        "Ketik nama proyeknya, proyek dibuat saat import.")}
      ${radio("none", "Tanpa proyek",
        "Lead masuk daftar prospek tanpa proyek.")}
    </div>
    <div id="importExistingBox" ${defaultMode !== "existing" ? "hidden" : ""}>
      <label for="importProject">Nama proyek</label>
      <select id="importProject">${options}</select>
    </div>
    <div id="importNewBox" ${defaultMode !== "new" ? "hidden" : ""}>
      <div class="form-grid" style="margin-bottom:.4rem">
        <div><label for="iNama">Nama proyek baru</label>
          <input id="iNama" placeholder="Contoh: Renovasi Depok" autocomplete="off"></div>
        <div><label for="iKataKunci">Kata Kunci Bisnis <span class="hint">(opsional)</span></label>
          <input id="iKataKunci" placeholder="Contoh: Renovasi, Interior..."></div>
        <div><label for="iArea">Area Lokasi <span class="hint">(opsional)</span></label>
          <input id="iArea" placeholder="Contoh: Depok"></div>
      </div>
      <p class="hint" id="importDupHint" hidden></p>
    </div>
    <div class="modal-actions">
      <button class="btn btn-primary" type="button" id="importChooseFile">Pilih File CSV</button>
      <button class="btn" type="button" id="importCancel">Batal</button>
    </div>`;
  openModal();
  const radios = [...document.querySelectorAll('input[name="importMode"]')];
  const existingBox = document.getElementById("importExistingBox");
  const newBox = document.getElementById("importNewBox");
  const namaInput = document.getElementById("iNama");
  const dupHint = document.getElementById("importDupHint");
  const mode = () => (radios.find((r) => r.checked) || {}).value || "none";
  const refresh = () => {
    existingBox.hidden = mode() !== "existing";
    newBox.hidden = mode() !== "new";
    radios.forEach((r) => r.closest(".import-choice")
      .classList.toggle("active", r.checked));
    if (mode() === "new") namaInput.focus();
  };
  radios.forEach((r) => { r.onchange = refresh; });
  namaInput.oninput = () => {
    const dup = findProjectByName(namaInput.value);
    dupHint.hidden = !dup;
    if (dup) dupHint.textContent = 'Nama "' + dup.nama +
      '" sudah ada — lead akan masuk ke proyek itu, bukan membuat proyek baru.';
  };
  document.getElementById("importCancel").onclick = closeDetail;
  document.getElementById("importChooseFile").onclick = () => {
    if (mode() === "new") {
      const nama = namaInput.value.trim();
      if (!nama) {
        showNotice("Isi nama proyek baru dulu, atau pilih proyek yang ada.", true);
        namaInput.focus();
        return;
      }
      const dup = findProjectByName(nama);
      if (dup) {
        pendingImport = { projectId: dup.id, reusedProjectName: dup.nama };
      } else {
        pendingImport = { newProject: {
          nama,
          kataKunci: document.getElementById("iKataKunci").value.trim(),
          area: document.getElementById("iArea").value.trim(),
          maksHasil: 50,
        } };
      }
    } else if (mode() === "existing") {
      pendingImport = { projectId: document.getElementById("importProject").value };
    } else {
      pendingImport = { projectId: "" };
    }
    closeDetail();
    document.getElementById("importFile").click();
  };
}

/* ---------- CRM (tampilan ala referensi Gmap Prospek, 2026-12-22) ----------
   Landing: daftar proyek CRM ("Semua proyek CRM"). Klik proyek ->
   tampilan CRM proyek: header + tombol Broadcast WhatsApp, toggle
   Daftar|Pipeline, kartu pencarian + chip status, tabel prospek.
   projectId "__list" = landing, "" = semua proyek, "__tanpa" = tanpa
   proyek, selain itu id proyek. */
const crmFilter = { status: "", dueOnly: false, q: "", projectId: "__list" };
const BROADCAST_MAX = 50;
const BROADCAST_CHUNK = 10;

function setStatus(lead, status) {
  lead.inCRM = true;
  lead.status = status;
  lead.maxStatusRank = Math.max(Number(lead.maxStatusRank) || 0, STATUSES.indexOf(status));
  saveState();
  syncLead(lead);
}

function crmProjectMeta(projectId) {
  const crm = crmLeads().filter((l) => matchProjectFilter(l, projectId));
  if (projectId === "") {
    return { id: "", nama: "Semua proyek", sub: "Seluruh prospek CRM dari semua proyek",
      crm, subtitle: "Semua proyek · " + crm.length + " prospek di CRM" };
  }
  if (projectId === "__tanpa") {
    return { id: "__tanpa", nama: "Tanpa proyek", sub: "Prospek CRM yang belum masuk proyek",
      crm, subtitle: "Tanpa proyek · " + crm.length + " prospek di CRM" };
  }
  const p = projectById(projectId);
  const meta = p ? [p.kataKunci, p.area].filter(Boolean).join(" · ") : "";
  return { id: projectId, nama: p ? projectDisplayName(p) : "Proyek", sub: meta, crm,
    subtitle: (meta ? meta + " · " : "") + crm.length + " prospek di CRM" };
}

function viewCRM() {
  if (crmFilter.projectId === "__list") return viewCRMProjects();
  const meta = crmProjectMeta(crmFilter.projectId);
  const crm = meta.crm;
  const header = `
    <button type="button" class="crm-back" id="crmBackBtn">← Semua proyek CRM</button>
    <div class="crm-head">
      <div class="crm-head-text">
        <p class="page-eyebrow">CRM Proyek</p>
        <h2 class="crm-title">${esc(meta.nama)}</h2>
        <p class="crm-subtitle">${esc(meta.subtitle)}</p>
      </div>
      <button type="button" class="btn btn-primary crm-broadcast-btn" id="crmBroadcastBtn">Broadcast WhatsApp</button>
    </div>
    <div class="crm-mode-toggle" role="tablist" aria-label="Mode tampilan CRM">
      <button type="button" data-crm-mode="daftar" aria-pressed="${crmMode === "daftar"}" class="${crmMode === "daftar" ? "active" : ""}">Daftar</button>
      <button type="button" data-crm-mode="pipeline" aria-pressed="${crmMode === "pipeline"}" class="${crmMode === "pipeline" ? "active" : ""}">Pipeline</button>
    </div>`;
  if (!crm.length) {
    return header + emptyState("Belum ada prospek CRM di sini",
      "Masukkan prospek ke CRM dari menu Prospek, lalu kelola tindak lanjutnya di sini.");
  }
  return header + (crmMode === "pipeline" ? crmPipeline(crm) : crmList(crm));
}

function viewCRMProjects() {
  const crmAll = crmLeads();
  const entries = [crmProjectMeta(""),
    ...state.projects.map((p) => crmProjectMeta(p.id))];
  const tanpa = crmProjectMeta("__tanpa");
  if (tanpa.crm.length) entries.push(tanpa);
  const rows = entries.map((m) => {
    const belum = m.crm.filter((l) => l.status === "Belum dihubungi").length;
    const deal = m.crm.filter((l) => l.status === "Deal").length;
    const due = m.crm.filter(followupDue).length;
    return `<article class="crm-project-row">
      <div class="crm-project-main">
        <strong>${esc(m.nama)}</strong>
        <div class="sub">${esc(m.sub || "—")}</div>
        <div class="crm-project-stats">
          <span><strong>${m.crm.length}</strong> prospek di CRM</span>
          <span><strong>${belum}</strong> belum dihubungi</span>
          <span><strong>${due}</strong> follow-up jatuh tempo</span>
          <span><strong>${deal}</strong> deal</span>
        </div>
      </div>
      <button type="button" class="btn btn-sm btn-primary" data-crm-project="${esc(m.id)}">Buka CRM</button>
    </article>`;
  }).join("");
  return `
    <div class="crm-head">
      <div class="crm-head-text">
        <p class="page-eyebrow">CRM</p>
        <h2 class="crm-title">Semua proyek CRM</h2>
        <p class="crm-subtitle">${crmAll.length} prospek di CRM dari ${state.projects.length} proyek. Pilih proyek untuk mengelola prospek dan broadcast WhatsApp-nya.</p>
      </div>
    </div>
    <div class="card crm-projects-card">${rows ||
      '<p class="hint">Belum ada proyek. Buat proyek di menu Proyek, import lead, lalu masukkan prospek ke CRM.</p>'}
    </div>
    ${crmAll.length ? "" : '<p class="hint" style="margin-top:.8rem">CRM masih kosong — buka menu Prospek, pilih lead potensial, lalu klik Masukkan ke CRM.</p>'}`;
}

function crmPipeline(crm) {
  const q = crmFilter.q.trim().toLowerCase();
  const pool = q ? crm.filter((l) =>
    (l.nama + " " + l.telepon + " " + l.catatan).toLowerCase().includes(q)) : crm;
  const cols = STATUSES.map((status) => {
    const items = pool.filter((l) => l.status === status)
      .sort((a, b) => b.skor - a.skor);
    const cards = items.map((l) => `
      <article class="kcard" draggable="true" data-drag-id="${esc(l.id)}">
        <strong>${esc(l.nama)}</strong>
        <div class="meta">${esc(l.kota)}, ${esc(l.wilayah)} · Tier ${esc(l.tier || "-")}
          ${l.followupTanggal && !l.followupSelesai ? "<br>Follow-up: " + esc(fmtDate(l.followupTanggal)) : ""}
          ${l.status === "Deal" && l.nilaiDeal ? "<br>" + esc(fmtRupiah(l.nilaiDeal)) : ""}</div>
        <div class="meta">${websitePill(l)} ${waBadge(l)}</div>
        <label class="hint" for="st-${esc(l.id)}">Pindah tahap</label>
        <select id="st-${esc(l.id)}" data-status-select="${esc(l.id)}">
          ${STATUSES.map((s) => `<option value="${esc(s)}" ${s === l.status ? "selected" : ""}>${esc(s)}</option>`).join("")}
        </select>
        <div class="kcard-actions">
          <button class="btn btn-sm" data-action="detail" data-id="${esc(l.id)}">Detail</button>
          ${waLink(l)}
        </div>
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
    if (crmFilter.dueOnly) { if (!followupDue(l)) return false; }
    else if (crmFilter.status && l.status !== crmFilter.status) return false;
    if (q && !(l.nama + " " + l.telepon + " " + l.catatan).toLowerCase().includes(q)) return false;
    return true;
  }).sort((a, b) => b.skor - a.skor);
  const dueCount = crm.filter(followupDue).length;
  const chips = [["", "Semua", crm.length], ["__due", "Follow-up hari ini", dueCount],
    ...STATUSES.map((s) => [s, s, crm.filter((l) => l.status === s).length])];
  const activeChip = crmFilter.dueOnly ? "__due" : crmFilter.status;
  return `
  <div class="card crm-list-card">
    <form class="crm-search" id="crmSearchForm">
      <input id="crmQ" type="search" placeholder="Cari nama bisnis, nomor, atau catatan"
        value="${esc(crmFilter.q)}" aria-label="Cari nama bisnis, nomor, atau catatan">
      <button class="btn" type="submit">Cari</button>
    </form>
    <div class="crm-chips">${chips.map(([v, t, n]) =>
      `<button type="button" data-crm-chip="${esc(v)}" aria-pressed="${activeChip === v}"
        class="crm-chip${activeChip === v ? " active" : ""}">${esc(t)}
        <span class="crm-chip-count${v === "__due" ? " amber" : ""}">${n}</span></button>`).join("")}
    </div>
    <div class="table-wrap crm-table-wrap"><table class="crm-table">
      <thead><tr><th>Prospek</th><th>Status</th><th>Follow-up</th><th>Catatan</th><th>Aksi</th></tr></thead>
      <tbody>${list.map((l) => `<tr>
        <td><strong>${esc(l.nama)}</strong>
          <div class="sub">${esc(l.telepon)} ${waBadge(l)}</div></td>
        <td><select class="crm-status-select" data-status-select="${esc(l.id)}" aria-label="Status ${esc(l.nama)}">
          ${STATUSES.map((s) => `<option value="${esc(s)}" ${s === l.status ? "selected" : ""}>${esc(s)}</option>`).join("")}
        </select></td>
        <td>${l.followupTanggal && !l.followupSelesai
          ? esc(fmtDate(l.followupTanggal)) +
            (l.followupTindakan ? '<div class="sub">' + esc(l.followupTindakan) + "</div>" : "")
          : '<span class="hint">—</span>'}</td>
        <td><input class="crm-note-input" data-crm-note="${esc(l.id)}" value="${esc(l.catatan || "")}"
          placeholder="+ Tambahkan catatan" aria-label="Catatan ${esc(l.nama)}"></td>
        <td><div class="row-actions crm-row-actions">
          <button class="btn btn-sm" data-action="detail" data-id="${esc(l.id)}">Detail</button>
          <button class="crm-remove-btn" type="button" data-crm-remove="${esc(l.id)}"
            title="Keluarkan ${esc(l.nama)} dari CRM">🗑 Hapus</button>
        </div></td></tr>`).join("") ||
        '<tr><td colspan="5" class="empty">Tidak ada prospek yang cocok.</td></tr>'}
      </tbody></table></div>
  </div>`;
}

function bindCRM() {
  document.querySelectorAll("[data-crm-project]").forEach((b) => {
    b.onclick = () => { crmFilter.projectId = b.dataset.crmProject; render(); };
  });
  const back = document.getElementById("crmBackBtn");
  if (back) back.onclick = () => { crmFilter.projectId = "__list"; render(); };
  const broadcastBtn = document.getElementById("crmBroadcastBtn");
  if (broadcastBtn) broadcastBtn.onclick = () => openBroadcast(crmFilter.projectId);
  document.querySelectorAll("[data-crm-mode]").forEach((b) => {
    b.onclick = () => { crmMode = b.dataset.crmMode; render(); };
  });
  document.querySelectorAll("[data-crm-chip]").forEach((b) => {
    b.onclick = () => {
      const v = b.dataset.crmChip;
      crmFilter.dueOnly = v === "__due";
      crmFilter.status = v === "__due" ? "" : v;
      render();
    };
  });
  const searchForm = document.getElementById("crmSearchForm");
  if (searchForm) searchForm.onsubmit = (e) => {
    e.preventDefault();
    crmFilter.q = document.getElementById("crmQ").value;
    render();
  };
  document.querySelectorAll("[data-status-select]").forEach((sel) => {
    sel.onchange = () => {
      const lead = leadById(sel.dataset.statusSelect);
      if (lead) { setStatus(lead, sel.value); render(); showNotice(lead.nama + " → " + sel.value); }
    };
  });
  document.querySelectorAll("[data-crm-note]").forEach((input) => {
    const save = () => {
      const lead = leadById(input.dataset.crmNote);
      if (!lead || lead.catatan === input.value) return;
      lead.catatan = input.value;
      saveState(); syncLead(lead);
      showNotice("Catatan " + lead.nama + " disimpan.");
    };
    input.addEventListener("change", save);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); input.blur(); } });
  });
  document.querySelectorAll("[data-crm-remove]").forEach((b) => {
    b.onclick = () => openCRMRemoveConfirm(b.dataset.crmRemove);
  });
  /* Drag and drop HTML5 (mode Pipeline) */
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

/* Hapus di tabel CRM = keluarkan dari CRM (prospek tetap ada di
   daftar Prospek beserta catatan/riwayatnya), bukan hapus permanen. */
function openCRMRemoveConfirm(id) {
  const lead = leadById(id);
  if (!lead) return;
  document.getElementById("modalTitle").textContent = "Keluarkan dari CRM?";
  document.getElementById("modalBody").innerHTML = `
    <p style="margin-top:0"><strong>${esc(lead.nama)}</strong> akan dikeluarkan dari CRM.
      Prospeknya <strong>tidak dihapus</strong> — tetap ada di daftar Prospek
      beserta catatan dan riwayatnya, dan bisa dimasukkan lagi kapan saja.</p>
    <div class="modal-actions">
      <button class="btn btn-danger" type="button" id="crmRemoveConfirm">Ya, keluarkan dari CRM</button>
      <button class="btn" type="button" id="crmRemoveCancel">Batal</button>
    </div>`;
  openModal();
  document.getElementById("crmRemoveCancel").onclick = closeDetail;
  document.getElementById("crmRemoveConfirm").onclick = () => {
    lead.inCRM = false;
    saveState(); syncLead(lead);
    closeDetail(); render();
    showNotice(lead.nama + " dikeluarkan dari CRM.");
  };
}

/* ---------- Broadcast WhatsApp (popup ala referensi) ----------
   Langkah: 1) pilih template + sunting isi, 2) periksa penerima,
   3) konfirmasi akhir -> kirim lewat Edge Function broadcast-whatsapp
   (gateway Fonnte/WuzAPI, token hanya di server). Maksimal 50 penerima
   sekali broadcast, dikirim per kelompok 10 dengan jeda antar pesan
   di backend. Penerima bawaan hanya yang WA-nya terbukti aktif;
   "Jangan dihubungi" dan nomor non-HP selalu dikeluarkan. */
let broadcastState = null;

function broadcastRecipientPool(projectId) {
  const crm = crmProjectMeta(projectId).crm;
  const excluded = { jangan: 0, nonHp: 0 };
  const recipients = [];
  for (const lead of crm) {
    if (lead.preferensi === "Jangan dihubungi") { excluded.jangan++; continue; }
    if (!isValidMobilePhone(lead.telepon)) { excluded.nonHp++; continue; }
    recipients.push(lead);
  }
  recipients.sort((a, b) =>
    (b.waStatus === "aktif") - (a.waStatus === "aktif") || b.skor - a.skor);
  return { recipients, excluded, totalCrm: crm.length };
}

function openBroadcast(projectId) {
  const meta = crmProjectMeta(projectId);
  const pool = broadcastRecipientPool(projectId);
  const checked = new Set();
  for (const lead of pool.recipients) {
    if (lead.waStatus === "aktif" && checked.size < BROADCAST_MAX) checked.add(lead.id);
  }
  broadcastState = {
    projectId, meta, pool, checked,
    templateId: state.templates[0] ? state.templates[0].id : "",
    message: state.templates[0] ? state.templates[0].isi : "",
    saveToTemplate: true, updateStatus: true,
    step: 1, sending: false, results: null,
  };
  renderBroadcastModal();
  openModal();
}

function broadcastModalHead() {
  const s = broadcastState;
  return `<p class="page-eyebrow" style="margin-top:0">Broadcast WhatsApp</p>
    <p class="crm-subtitle" style="margin:.1rem 0 1rem">${esc(s.meta.subtitle)}</p>`;
}

function renderBroadcastModal() {
  const s = broadcastState;
  if (!s) return;
  document.getElementById("modalTitle").textContent = "CRM " + s.meta.nama;
  if (s.step === 1) renderBroadcastStep1();
  else if (s.step === 2) renderBroadcastStep2();
  else renderBroadcastStep3();
}

function renderBroadcastStep1() {
  const s = broadcastState;
  const tplOptions = state.templates.map((t) =>
    `<option value="${esc(t.id)}" ${t.id === s.templateId ? "selected" : ""}>${esc(t.nama)}</option>`).join("");
  document.getElementById("modalBody").innerHTML = `
    ${broadcastModalHead()}
    <label for="bcTemplate">Template pesan</label>
    <select id="bcTemplate">${tplOptions}</select>
    <label for="bcMessage" style="margin-top:.9rem">Isi pesan
      <span class="hint" style="font-weight:500">periksa sekali lagi sebelum dikirim</span></label>
    <textarea id="bcMessage" rows="9">${esc(s.message)}</textarea>
    <p class="hint"><code>{{nama_bisnis}}</code> dan <code>{{nama_projek}}</code>
      otomatis diganti untuk setiap penerima. Variabel lain yang tersedia:
      <code>{{kota}}</code> <code>{{kategori}}</code>.</p>
    <label class="bc-check"><input type="checkbox" id="bcSaveTemplate" ${s.saveToTemplate ? "checked" : ""}>
      <span>Simpan perubahan ini ke template</span></label>
    <label class="bc-check"><input type="checkbox" id="bcUpdateStatus" ${s.updateStatus ? "checked" : ""}>
      <span>Ubah status prospek <strong>Belum dihubungi</strong> menjadi <strong>Dihubungi</strong>
      setelah pesan diterima gateway</span></label>
    <div class="modal-actions">
      <button class="btn btn-primary" type="button" id="bcNext">Lanjut: periksa penerima</button>
      <button class="btn" type="button" id="bcCancel">Batal</button>
    </div>`;
  const tplSel = document.getElementById("bcTemplate");
  tplSel.onchange = () => {
    s.templateId = tplSel.value;
    const tpl = state.templates.find((t) => t.id === tplSel.value);
    s.message = tpl ? tpl.isi : "";
    document.getElementById("bcMessage").value = s.message;
  };
  document.getElementById("bcCancel").onclick = closeDetail;
  document.getElementById("bcNext").onclick = () => {
    s.message = document.getElementById("bcMessage").value;
    s.saveToTemplate = document.getElementById("bcSaveTemplate").checked;
    s.updateStatus = document.getElementById("bcUpdateStatus").checked;
    if (!s.message.trim()) {
      showNotice("Isi pesan masih kosong. Tulis pesannya dulu sebelum lanjut.", true);
      document.getElementById("bcMessage").focus();
      return;
    }
    if (s.saveToTemplate) {
      const tpl = state.templates.find((t) => t.id === s.templateId);
      if (tpl && tpl.isi !== s.message) {
        tpl.isi = s.message;
        saveState(); syncTemplate(tpl);
      }
    }
    s.step = 2;
    renderBroadcastModal();
  };
}

function broadcastWaLabel(lead) {
  if (lead.waStatus === "aktif") return '<span class="wa-status wa-aktif"><span class="wa-dot"></span>WA aktif</span>';
  if (lead.waStatus === "tidak_aktif") return '<span class="wa-status wa-tidak"><span class="wa-dot"></span>WA tidak aktif</span>';
  return '<span class="wa-status wa-belum"><span class="wa-dot"></span>Belum dicek</span>';
}

function renderBroadcastStep2() {
  const s = broadcastState;
  const { recipients, excluded, totalCrm } = s.pool;
  const aktifCount = recipients.filter((l) => l.waStatus === "aktif").length;
  const rows = recipients.map((l) => `
    <label class="bc-recipient">
      <input type="checkbox" data-bc-recipient="${esc(l.id)}" ${s.checked.has(l.id) ? "checked" : ""}>
      <span class="bc-recipient-main"><strong>${esc(l.nama)}</strong>
        <span class="sub">${esc(l.telepon)} · ${esc(l.status)}</span></span>
      ${broadcastWaLabel(l)}
    </label>`).join("");
  document.getElementById("modalBody").innerHTML = `
    ${broadcastModalHead()}
    <p style="margin-top:0">Periksa penerima broadcast untuk <strong>${esc(s.meta.nama)}</strong>.
      Secara bawaan hanya prospek yang <strong>WA-nya terbukti aktif</strong> yang terpilih
      (${aktifCount} dari ${recipients.length} prospek bernomor HP valid).
      Prospek <em>WA tidak aktif</em> / <em>Belum dicek</em> bisa kamu sertakan manual,
      tapi pesan ke nomor yang tidak terdaftar WhatsApp akan gagal dan menambah risiko
      pembatasan nomor gateway.</p>
    ${excluded.jangan || excluded.nonHp ? `<p class="hint">Dikeluarkan otomatis:
      ${excluded.jangan ? excluded.jangan + " prospek berpreferensi Jangan dihubungi" : ""}${excluded.jangan && excluded.nonHp ? " · " : ""}${excluded.nonHp ? excluded.nonHp + " prospek tanpa nomor HP valid" : ""}
      (dari ${totalCrm} prospek CRM).</p>` : ""}
    <p class="hint">Maksimal <strong>${BROADCAST_MAX} penerima</strong> sekali broadcast.
      Pesan dikirim satu-satu dengan jeda antar pesan lewat nomor gateway Anda —
      pengiriman massal tetap berisiko membuat nomor dibatasi/diblokir WhatsApp,
      jadi gunakan secukupnya dan jangan berulang ke daftar yang sama.</p>
    <div class="bc-recipient-list">${rows ||
      '<p class="hint">Tidak ada penerima yang bisa dikirimi: semua prospek CRM di sini tanpa nomor HP valid atau berpreferensi Jangan dihubungi.</p>'}
    </div>
    <div class="modal-actions">
      <button class="btn btn-primary" type="button" id="bcSend"></button>
      <button class="btn" type="button" id="bcBack">Kembali</button>
      <button class="btn" type="button" id="bcCancel2">Batal</button>
    </div>`;
  const sendBtn = document.getElementById("bcSend");
  const refreshSendBtn = () => {
    sendBtn.textContent = "Kirim ke " + s.checked.size + " penerima";
    sendBtn.disabled = s.checked.size === 0;
  };
  refreshSendBtn();
  document.querySelectorAll("[data-bc-recipient]").forEach((cb) => {
    cb.onchange = () => {
      if (cb.checked && s.checked.size >= BROADCAST_MAX) {
        cb.checked = false;
        showNotice("Maksimal " + BROADCAST_MAX + " penerima sekali broadcast. " +
          "Kurangi pilihan dulu, atau kirim sisanya pada broadcast berikutnya.", true);
        return;
      }
      if (cb.checked) s.checked.add(cb.dataset.bcRecipient);
      else s.checked.delete(cb.dataset.bcRecipient);
      refreshSendBtn();
    };
  });
  document.getElementById("bcBack").onclick = () => { s.step = 1; renderBroadcastModal(); };
  document.getElementById("bcCancel2").onclick = closeDetail;
  sendBtn.onclick = () => sendBroadcast();
}

function renderBroadcastStep3() {
  const s = broadcastState;
  const results = s.results || [];
  const sent = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  const rows = results.map((r) => {
    const lead = leadById(r.client_id);
    return `<div class="bc-result-row">
      <span class="bc-recipient-main"><strong>${esc(lead ? lead.nama : r.client_id)}</strong>
        <span class="sub">${esc(lead ? lead.telepon : "")}</span></span>
      ${r.ok ? '<span class="wa-status wa-aktif"><span class="wa-dot"></span>Diterima gateway</span>'
        : '<span class="wa-status wa-tidak"><span class="wa-dot"></span>Gagal' +
          (r.reason ? ": " + esc(r.reason) : "") + "</span>"}
    </div>`;
  }).join("");
  document.getElementById("modalBody").innerHTML = `
    ${broadcastModalHead()}
    ${s.sending
      ? `<p style="margin-top:0">Mengirim broadcast… <strong>${esc(s.progressText || "")}</strong></p>
         <p class="hint">Jangan tutup popup ini sampai selesai. Pesan dikirim satu-satu
           dengan jeda antar pesan, jadi prosesnya memang memakan waktu.</p>`
      : `<p style="margin-top:0">Broadcast selesai: <strong>${sent} pesan diterima gateway</strong>${failed.length ? ", <strong>" + failed.length + " gagal</strong>" : ""}.
           "Diterima gateway" berarti pesan masuk antrean gateway untuk dikirim dari nomor Anda;
           status prospek dan riwayat kontak sudah diperbarui untuk yang berhasil.</p>`}
    <div class="bc-recipient-list">${rows}</div>
    <div class="modal-actions">
      <button class="btn btn-primary" type="button" id="bcDone" ${s.sending ? "disabled" : ""}>Selesai</button>
    </div>`;
  const done = document.getElementById("bcDone");
  if (done) done.onclick = () => { closeDetail(); render(); };
}

async function sendBroadcast() {
  const s = broadcastState;
  if (!s || s.sending) return;
  const targets = [...s.checked].map(leadById).filter(Boolean)
    .filter((l) => l.inCRM && l.preferensi !== "Jangan dihubungi" && isValidMobilePhone(l.telepon))
    .slice(0, BROADCAST_MAX);
  if (!targets.length) {
    showNotice("Tidak ada penerima terpilih yang bisa dikirimi.", true);
    return;
  }
  if (!sbClient || !sbUser) {
    showNotice("Broadcast WhatsApp butuh login dan gateway WhatsApp yang terhubung " +
      "(Fonnte hosted atau WuzAPI di VPS sendiri). Masuk ke akun Anda dulu; " +
      "panduan pemasangannya ada di docs/BROADCAST-SETUP.md.", true);
    return;
  }
  const tpl = state.templates.find((t) => t.id === s.templateId);
  s.sending = true;
  s.results = [];
  s.progressText = "0 dari " + targets.length + " penerima";
  s.step = 3;
  renderBroadcastModal();
  const applyResult = (r) => {
    s.results.push(r);
    if (!r.ok) return;
    const lead = leadById(r.client_id);
    if (!lead) return;
    if (s.updateStatus && lead.status === "Belum dihubungi") lead.status = "Dihubungi";
    lead.maxStatusRank = Math.max(Number(lead.maxStatusRank) || 0, 1, STATUSES.indexOf(lead.status));
    lead.riwayat = lead.riwayat || [];
    lead.riwayat.push({
      tanggal: new Date().toISOString(),
      catatan: 'Pesan broadcast WhatsApp template "' + (tpl ? tpl.nama : "Broadcast") +
        '" diterima gateway.',
    });
  };
  try {
    for (let i = 0; i < targets.length; i += BROADCAST_CHUNK) {
      const chunk = targets.slice(i, i + BROADCAST_CHUNK);
      const { data, error } = await sbClient.functions.invoke("broadcast-whatsapp", {
        body: {
          template_name: tpl ? tpl.nama : "Broadcast",
          update_status: s.updateStatus,
          items: chunk.map((lead) => ({
            client_id: lead.id,
            message: fillTemplate(s.message, lead).trim(),
          })),
        },
      });
      if (error) {
        let payload = null;
        try {
          const ctx = error.context;
          if (ctx && typeof ctx.json === "function") payload = await ctx.json();
        } catch (e) { /* pesan umum di bawah */ }
        const code = String(payload?.error || "");
        const reason = code === "broadcast_not_configured"
          ? "Gateway WhatsApp belum terhubung (secret belum diisi). Ikuti docs/BROADCAST-SETUP.md."
          : /not found|404|failed to fetch|functions/i.test(String(error.message || error))
            ? "Edge Function broadcast-whatsapp belum di-deploy. Ikuti docs/BROADCAST-SETUP.md."
            : "Gateway menolak pengiriman" +
              (payload?.reason ? ": " + String(payload.reason).slice(0, 120) : "") + ".";
        for (const lead of targets.slice(i)) {
          s.results.push({ client_id: lead.id, ok: false, reason });
        }
        break;
      }
      const results = Array.isArray(data?.results) ? data.results : [];
      const seen = new Set(results.map((r) => String(r.client_id)));
      for (const r of results) applyResult({
        client_id: String(r.client_id || ""), ok: !!r.ok,
        reason: r.reason ? String(r.reason).slice(0, 160) : "",
      });
      for (const lead of chunk) {
        if (!seen.has(String(lead.id))) {
          s.results.push({ client_id: lead.id, ok: false,
            reason: "Tidak ada hasil dari gateway untuk penerima ini." });
        }
      }
      s.progressText = Math.min(i + BROADCAST_CHUNK, targets.length) +
        " dari " + targets.length + " penerima";
      renderBroadcastModal();
    }
  } catch (e) {
    for (const lead of targets) {
      if (!s.results.some((r) => String(r.client_id) === String(lead.id))) {
        s.results.push({ client_id: lead.id, ok: false,
          reason: "Gagal menghubungi server: " + String((e && e.message) || e).slice(0, 120) });
      }
    }
  } finally {
    s.sending = false;
    saveState();
    /* Backend sudah menulis status/riwayat ke database; syncLeads di
       sini memastikan antrean outbox lama tidak menimpanya. */
    const changed = s.results.filter((r) => r.ok)
      .map((r) => leadById(r.client_id)).filter(Boolean);
    if (changed.length) await syncLeads(changed);
    renderBroadcastModal();
    render();
    const sent = s.results.filter((r) => r.ok).length;
    showNotice("Broadcast selesai: " + sent + " dari " + targets.length +
      " pesan diterima gateway.", sent === 0);
  }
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
        <div class="hint">${esc(l.kota)}, ${esc(l.wilayah)} · ${esc(l.inCRM ? l.status : "Belum masuk CRM")} · ${esc(l.telepon)}</div>
        <div>${esc(l.followupTindakan || "Follow-up")}</div>
        <div class="due ${cls}">${label}${esc(fmtDate(l.followupTanggal))}</div>
      </div>
      <button class="btn btn-sm" data-action="detail" data-id="${esc(l.id)}">Detail</button>
      <button class="btn btn-sm btn-primary" data-action="done-followup" data-id="${esc(l.id)}">Tandai Selesai</button>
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
      lead && lead.projectId ? projectName(lead.projectId) : "")
    .replace(/\{\{[^}]*\}\}/g, "");
}

function viewTemplate() {
  return `<p class="hint" style="margin-top:0">Variabel yang tersedia: <code>{{nama_bisnis}}</code>
    <code>{{kota}}</code> <code>{{kategori}}</code> <code>{{nama_proyek}}</code> — terisi otomatis saat mengirim dari detail prospek.
    Pengiriman satu-satu lewat detail prospek, atau broadcast ke prospek CRM satu proyek lewat tombol Broadcast WhatsApp di menu CRM (maksimal 50 penerima, hanya yang WA-nya aktif secara bawaan).</p>
  <div class="grid grid-2">${state.templates.map((t) => `
    <div class="card template-card">
      <label for="tpl-nama-${esc(t.id)}">Nama template</label>
      <input id="tpl-nama-${esc(t.id)}" value="${esc(t.nama)}">
      <label for="tpl-isi-${esc(t.id)}" style="margin-top:.7rem">Isi pesan</label>
      <textarea id="tpl-isi-${esc(t.id)}">${esc(t.isi)}</textarea>
      <div class="modal-actions">
        <button class="btn btn-primary" data-action="save-template" data-id="${esc(t.id)}">Simpan Template</button>
      </div>
    </div>`).join("")}</div>`;
}

function bindTemplate() {
  document.querySelectorAll('[data-action="save-template"]').forEach((b) => {
    b.onclick = () => {
      const changed = [];
      for (const t of state.templates) {
        const namaEl = document.getElementById("tpl-nama-" + t.id);
        const isiEl = document.getElementById("tpl-isi-" + t.id);
        if (!namaEl || !isiEl) continue;
        const nama = namaEl.value.trim();
        const isi = isiEl.value;
        if (!nama || !isi.trim()) {
          showNotice("Nama dan isi template tidak boleh kosong.", true);
          (nama ? isiEl : namaEl).focus();
          return;
        }
        if (t.nama !== nama || t.isi !== isi) { t.nama = nama; t.isi = isi; changed.push(t); }
      }
      saveState();
      changed.forEach((t) => syncTemplate(t));
      render();
      showNotice(changed.length
        ? changed.length + " template disimpan (semua kartu ikut tersimpan)."
        : "Tidak ada perubahan template.");
    };
  });
}

/* ---------- Laporan ---------- */
function viewLaporan() {
  const crm = crmLeads();
  if (!state.leads.length) {
    return emptyState("Belum ada data laporan",
      "Import CSV lead, masukkan prospek ke CRM, dan gerakkan statusnya untuk melihat funnel penjualan.",
      emptyImportActions());
  }
  const reachedRank = (rank) => crm.filter((l) =>
    Math.max(Number(l.maxStatusRank) || 0, STATUSES.indexOf(l.status),
      l.riwayat && l.riwayat.length ? 1 : 0) >= rank).length;
  const funnel = [
    ["Masuk CRM", crm.length],
    ["Sudah dihubungi", reachedRank(1)],
    ["Tertarik / negosiasi", reachedRank(2)],
    ["Deal / closing", reachedRank(4)],
  ];
  const totalDeal = crm.filter((l) => l.status === "Deal")
    .reduce((s, l) => s + (Number(l.nilaiDeal) || 0), 0);
  const wilayahValues = uniqueSorted(state.leads.map((l) => l.wilayah));
  if (state.leads.some((l) => !l.wilayah)) wilayahValues.push("");
  const wilayahRows = wilayahValues.map((w) => {
    const all = state.leads.filter((l) => (l.wilayah || "") === w);
    const inCrm = all.filter((l) => l.inCRM);
    const deals = inCrm.filter((l) => l.status === "Deal");
    return `<tr><td><strong>${esc(w || "(Tanpa wilayah)")}</strong></td><td>${all.length}</td><td>${inCrm.length}</td>
      <td>${inCrm.filter((l) => Math.max(Number(l.maxStatusRank) || 0, STATUSES.indexOf(l.status)) >= 1).length}</td>
      <td>${inCrm.filter((l) => l.status === "Negosiasi").length}</td>
      <td>${deals.length}</td>
      <td>${esc(fmtRupiah(deals.reduce((s, l) => s + (Number(l.nilaiDeal) || 0), 0)))}</td></tr>`;
  }).join("");
  const proyekRows = projectReportRows().map((r) =>
    `<tr><td><strong>${esc(r.nama)}</strong></td><td>${r.prospek}</td>
      <td>${r.webBelumTerdeteksi}</td><td>${r.masukCRM}</td><td>${r.dihubungi}</td>
      <td>${r.closing}</td><td>${esc(fmtRupiah(r.nilaiDeal))}</td></tr>`).join("");
  return `
  <div class="grid grid-stats section-gap">
    <div class="card"><div class="stat-label">Prospek CRM</div><div class="stat-num">${crm.length}</div>
      <div class="stat-sub">dari ${state.leads.length} lead hasil pencarian</div></div>
    <div class="card"><div class="stat-label">Sudah Dihubungi</div><div class="stat-num">${funnel[1][1]}</div>
      <div class="stat-sub">${crm.length ? Math.round((funnel[1][1] / crm.length) * 100) : 0}% dari prospek CRM</div></div>
    <div class="card"><div class="stat-label">Closing</div><div class="stat-num">${funnel[3][1]}</div>
      <div class="stat-sub">Konversi ${crm.length ? ((funnel[3][1] / crm.length) * 100).toFixed(1) : 0}%</div></div>
    <div class="card"><div class="stat-label">Pendapatan Tercatat</div><div class="stat-num stat-num-money">${esc(fmtRupiah(totalDeal))}</div>
      <div class="stat-sub">dari ${funnel[3][1]} transaksi deal</div></div>
  </div>
  <div class="card section-gap"><h2>Alur Prospek</h2>
    <p class="hint">Berapa banyak prospek CRM yang sampai ke setiap tahap.</p>
    ${barRows(funnel, crm.length)}</div>
  <h2 class="section-heading">Hasil per Proyek</h2>
  <div class="table-wrap section-gap"><table>
    <thead><tr><th>Proyek</th><th>Prospek</th><th>Web Belum Terdeteksi</th><th>Masuk CRM</th><th>Dihubungi</th><th>Closing</th><th>Nilai Deal</th></tr></thead>
    <tbody>${proyekRows || '<tr><td colspan="7" class="empty">Belum ada proyek atau lead.</td></tr>'}</tbody></table></div>
  <h2 class="section-heading">Hasil per Wilayah</h2>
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
      <div><dt>Telepon / WhatsApp</dt><dd>${esc(lead.telepon)} ${waBadge(lead)}</dd></div>
      <div><dt>Skor / Tier</dt><dd>${lead.skor} · Tier ${esc(lead.tier || "-")}</dd></div>
      <div><dt>Status Website</dt><dd>${websitePill(lead)}</dd></div>
      <div><dt>Proyek</dt><dd>${esc(projectName(lead.projectId))}</dd></div>
      ${ratingNum(lead.rating) ? `<div><dt>Rating / Ulasan</dt><dd>★ ${esc(lead.rating)}${lead.ulasan ? " · " + esc(lead.ulasan) + " ulasan" : ""}</dd></div>` : ""}
      <div><dt>Jam Operasional Tercantum</dt><dd>${esc(lead.jamOperasional || "-")}</dd></div>
      <div><dt>Muncul di Pencarian</dt><dd>${esc(lead.munculDiPencarian || "-")} kali</dd></div>
      <div><dt>Alasan Skor</dt><dd>${esc(lead.alasanSkor || "-")}</dd></div>
      <div><dt>Google Maps</dt><dd>${safeHttpUrl(lead.maps)
        ? `<a href="${esc(safeHttpUrl(lead.maps))}" target="_blank" rel="noopener">Buka Google Maps ↗</a>` : "-"}</dd></div>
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
            `<option value="${esc(p.id)}" ${lead.projectId === p.id ? "selected" : ""}>${esc(projectDisplayName(p))}</option>`).join("")}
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
  openModal();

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

  const applyDetailForm = () => {
    const statusVal = document.getElementById("dStatus").value;
    if (statusVal === "__belum") lead.inCRM = false;
    else {
      lead.inCRM = true; lead.status = statusVal;
      lead.maxStatusRank = Math.max(Number(lead.maxStatusRank) || 0, STATUSES.indexOf(statusVal));
    }
    lead.projectId = document.getElementById("dProyek").value;
    lead.preferensi = document.getElementById("dPreferensi").value;
    lead.followupTanggal = document.getElementById("dFollowupTanggal").value;
    lead.followupTindakan = document.getElementById("dFollowupTindakan").value.trim();
    /* Menyimpan dari detail mengaktifkan kembali follow-up terjadwal. */
    if (lead.followupTanggal) lead.followupSelesai = false;
    lead.nilaiDeal = Math.max(0, Number(document.getElementById("dNilaiDeal").value) || 0);
    lead.catatan = document.getElementById("dCatatan").value;
    saveState(); syncLead(lead);
  };
  document.getElementById("dSave").onclick = () => {
    applyDetailForm();
    closeDetail();
    render();
    showNotice("Perubahan " + lead.nama + " disimpan.");
  };

  const sendBtn = document.getElementById("dSendWa");
  if (sendBtn) sendBtn.onclick = () => {
    const tpl = state.templates.find((t) => t.id === tplSel.value) || state.templates[0];
    if (!tpl || !String(tpl.isi || "").trim()) {
      showNotice("Template pesan kosong. Isi template dulu di menu Template.", true);
      return;
    }
    applyDetailForm();
    if (lead.preferensi === "Jangan dihubungi") {
      closeDetail(); render();
      showNotice("Preferensi kontak: Jangan dihubungi. Perubahan disimpan; pesan tidak dikirim.", true);
      return;
    }
    const message = fillTemplate(tpl.isi, lead).trim();
    if (!message) {
      showNotice("Pesan hasil template kosong, tidak dikirim.", true);
      return;
    }
    const opened = window.open("https://wa.me/" + waNumber(lead.telepon) + "?text=" + encodeURIComponent(message),
      "_blank", "noopener");
    if (!opened) {
      showNotice("Popup WhatsApp diblokir browser. Izinkan popup untuk situs ini, lalu coba lagi.", true);
      return;
    }
    lead.inCRM = true;
    if (lead.status === "Belum dihubungi") lead.status = "Dihubungi";
    lead.maxStatusRank = Math.max(Number(lead.maxStatusRank) || 0, 1, STATUSES.indexOf(lead.status));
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

let modalReturnFocus = null;
function openModal() {
  if (!modalReturnFocus && document.activeElement) modalReturnFocus = document.activeElement;
  document.getElementById("modalBackdrop").hidden = false;
  document.body.classList.add("modal-open");
  const first = document.querySelector("#modalBody input, #modalBody select, #modalBody textarea, #modalBody button");
  if (first) first.focus();
}
function closeDetail() {
  const backdrop = document.getElementById("modalBackdrop");
  if (backdrop.hidden) return;
  backdrop.hidden = true;
  document.body.classList.remove("modal-open");
  detailLeadId = null;
  if (modalReturnFocus && modalReturnFocus.isConnected) modalReturnFocus.focus();
  modalReturnFocus = null;
}


/* ---------- Supabase: auth + sinkronisasi database ----------
   Mode lokal (belum login / CDN gagal dimuat): data hanya di
   localStorage browser ini, tidak masuk database.
   Setelah login, DATABASE adalah sumber kebenaran tunggal: saat masuk,
   leads/proyek/template dimuat dari database dan menggantikan cache
   (cache tidak pernah digabung balik, jadi data yang dihapus di
   perangkat lain tidak hidup lagi). Data mode lokal diunggah SEKALI
   saat pertama masuk (penanda migrasi per akun), lalu dibersihkan dari
   penyimpanan lokal. Setiap perubahan ditulis ke database lewat
   antrean persisten (outbox): bila koneksi putus, operasi tetap
   tersimpan di antrean dan dicoba lagi saat online/login berikutnya,
   dengan status terlihat di kartu akun — tidak ada divergensi diam-diam.
   localStorage saat login hanya cache tampilan + antrean outbox. */
let sbClient = null;
let sbUser = null;
let sbLoadedFor = null;      // user id yang datanya sudah dimuat
let localSnapshot = null;    // state lokal sebelum data database dimuat
let syncStatusText = "";
let syncStatusError = false;
let projectsTableMissing = false;   // database belum dimigrasi (migration-projects.sql)
let leadsColumnsMissing = false;    // kolom project_client_id/rating/ulasan belum ada
let migrationNoticeShown = false;
let sessionGeneration = 0;

function migrationNotice() {
  if (migrationNoticeShown) return;
  migrationNoticeShown = true;
  showNotice("Fitur proyek belum termigrasi di database Supabase, jadi proyek hanya " +
    "tersimpan lokal di browser ini. Terapkan supabase/migration-projects.sql agar " +
    "proyek ikut tersinkron. Data lead lain tetap tersinkron seperti biasa.", true);
}
function isMissingSchemaError(error) {
  const msg = String((error && (error.message || error.code)) || error || "");
  return /project_client_id|max_status_rank|wa_status|wa_checked_at|projects|rating|ulasan|schema cache|does not exist|PGRST20[45]|42P01|42703/i.test(msg);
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
    max_status_rank: Math.max(Number(lead.maxStatusRank) || 0,
      STATUSES.indexOf(lead.status || "Belum dihubungi")),
    wa_status: ["aktif", "tidak_aktif"].includes(lead.waStatus) ? lead.waStatus : "",
    wa_checked_at: lead.waCheckedAt ? lead.waCheckedAt : null,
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
    maxStatusRank: Math.max(Number(row.max_status_rank) || 0,
      STATUSES.indexOf(row.status || "Belum dihubungi")),
    waStatus: ["aktif", "tidak_aktif"].includes(row.wa_status) ? row.wa_status : "",
    waCheckedAt: row.wa_checked_at || "",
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

/* Label tampil status database di kartu akun: teks internal tetap
   "Database: ..." (dipakai apa adanya di tempat lain), tampilannya
   dipersingkat dan diberi titik indikator berwarna. */
function syncStatusView(text, isError) {
  const t = String(text || "");
  if (isError) return { label: "Gagal sinkron", cls: " error" };
  if (/menyinkronkan/.test(t)) return { label: "Menyinkronkan\u2026", cls: " pending" };
  if (/memuat/.test(t)) return { label: "Memuat data\u2026", cls: " pending" };
  return { label: "Database terhubung", cls: "" };
}

function setSyncStatus(text, isError) {
  syncStatusText = text;
  syncStatusError = !!isError;
  if (typeof document === "undefined") return;
  const el = document.getElementById("syncStatus");
  if (!el) return;
  const view = syncStatusView(text, isError);
  if (el.classList.contains("sync-dot")) {
    el.className = "sync-dot" + view.cls;
    el.title = view.label;
    el.setAttribute("aria-label", view.label);
    return;
  }
  el.className = "sync-status" + view.cls;
  const label = el.querySelector(".sync-text");
  if (label) label.textContent = view.label;
  else el.textContent = view.label;
}

function syncError(action, error) {
  const msg = (error && error.message) || String(error || "kesalahan tidak dikenal");
  setSyncStatus("Database: gagal sinkron", true);
  showNotice("Gagal sinkron ke database (" + action + "): " + msg +
    ". Perubahan masuk antrean sinkron dan akan dikirim otomatis saat koneksi pulih.", true);
}

/* ---------- Outbox: antrean tulis persisten ke database ----------
   Setiap mutasi saat login masuk antrean localStorage per akun, lalu
   dikirim berurutan. Gagal kirim = operasi tetap di antrean (status
   error terlihat), dicoba lagi saat event online / login berikutnya.
   Operasi upsert sejenis digabung per id (payload terbaru menang). */
const OUTBOX_PREFIX = "toolsProspekWebsite.outbox.";
const MIGRATED_PREFIX = "toolsProspekWebsite.migrated.";
let outboxProcessing = null;

function readOutbox(ownerId) {
  try {
    if (typeof localStorage === "undefined") return [];
    const parsed = JSON.parse(localStorage.getItem(OUTBOX_PREFIX + ownerId) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) { return []; }
}
function writeOutbox(ownerId, ops) {
  try {
    if (typeof localStorage === "undefined") return;
    if (ops.length) localStorage.setItem(OUTBOX_PREFIX + ownerId, JSON.stringify(ops));
    else localStorage.removeItem(OUTBOX_PREFIX + ownerId);
  } catch (e) { /* antrean gagal disimpan: status error tetap ditampilkan pemanggil */ }
}
function isMigrated(ownerId) {
  try {
    return typeof localStorage !== "undefined" &&
      !!localStorage.getItem(MIGRATED_PREFIX + ownerId);
  } catch (e) { return false; }
}
function markMigrated(ownerId) {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(MIGRATED_PREFIX + ownerId, new Date().toISOString());
    }
  } catch (e) {}
}

/* Masukkan operasi ke antrean lalu proses. Mengembalikan Promise<boolean>:
   true bila operasi ini sudah terkirim ke database, false bila masih
   mengantre (akan dicoba lagi otomatis). Mode lokal: selalu true. */
function enqueueSync(op) {
  if (!sbClient || !sbUser) return Promise.resolve(true);
  const ownerId = sbUser.id;
  op.id = op.id || ("op" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
  const ops = readOutbox(ownerId);
  if (op.type === "deleteProject" || op.type === "deleteLead") {
    /* Upsert yang belum terkirim untuk entitas ini tidak relevan lagi. */
    const upsertType = op.type === "deleteProject" ? "projects" : "leads";
    const deletedIds = new Set((op.clientIds || [op.clientId]).map(String));
    for (const o of ops) {
      if (o.type === upsertType) o.items = o.items.filter((x) => !deletedIds.has(String(x.id)));
    }
    ops.push(op);
  } else {
    const existing = ops.find((o) => o.type === op.type);
    if (existing) {
      const byId = new Map(existing.items.map((x) => [String(x.id), x]));
      for (const item of op.items) byId.set(String(item.id), item);
      existing.items = [...byId.values()];
      op.id = existing.id;
    } else ops.push(op);
  }
  writeOutbox(ownerId, ops.filter((o) => o.type === "deleteProject" || o.type === "deleteLead" || (o.items && o.items.length)));
  return processOutbox(ownerId).then(() =>
    !readOutbox(ownerId).some((o) => o.id === op.id));
}

async function sendSyncOp(op, ownerId) {
  if (op.type === "leads") {
    const upsertRows = async (rows) => {
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await sbClient.from("leads")
          .upsert(rows.slice(i, i + 500), { onConflict: "owner_id,client_id" });
        if (error) throw error;
      }
    };
    let rows = op.items.map((l) => leadToDb(l, ownerId));
    const strip = (rs) => rs.map(({ project_client_id, rating, ulasan, max_status_rank, wa_status, wa_checked_at, ...rest }) => rest);
    if (leadsColumnsMissing) rows = strip(rows);
    try {
      await upsertRows(rows);
    } catch (e) {
      if (!leadsColumnsMissing && isMissingSchemaError(e)) {
        leadsColumnsMissing = true;
        await upsertRows(strip(rows));
        migrationNotice();
      } else throw e;
    }
    return;
  }
  if (op.type === "templates") {
    const rows = op.items.map((t) => templateToDb(t, ownerId));
    const { error } = await sbClient.from("templates")
      .upsert(rows, { onConflict: "owner_id,slug" });
    if (error) throw error;
    return;
  }
  if (op.type === "projects") {
    if (projectsTableMissing) { migrationNotice(); return; }
    const rows = op.items.map((pr) => projectToDb(pr, ownerId));
    const { error } = await sbClient.from("projects")
      .upsert(rows, { onConflict: "owner_id,client_id" });
    if (error) throw error;
    return;
  }
  if (op.type === "deleteProject") {
    if (projectsTableMissing) { migrationNotice(); return; }
    const { error } = await sbClient.from("projects").delete()
      .eq("owner_id", ownerId).eq("client_id", String(op.clientId));
    if (error) throw error;
  }
  if (op.type === "deleteLead") {
    /* Satu operasi bisa memuat banyak id (hapus massal): hapus per
       potongan 500 id agar URL query tidak kepanjangan. */
    const ids = (op.clientIds || [op.clientId]).map(String);
    for (let i = 0; i < ids.length; i += 500) {
      const { error } = await sbClient.from("leads").delete()
        .eq("owner_id", ownerId).in("client_id", ids.slice(i, i + 500));
      if (error) throw error;
    }
  }
}

function processOutbox(ownerId) {
  if (outboxProcessing) return outboxProcessing;
  outboxProcessing = (async () => {
    while (sbClient && sbUser && sbUser.id === ownerId) {
      const ops = readOutbox(ownerId);
      if (!ops.length) break;
      setSyncStatus("Database: menyinkronkan\u2026");
      const op = ops[0];
      try {
        await sendSyncOp(op, ownerId);
        writeOutbox(ownerId, readOutbox(ownerId).filter((o) => o.id !== op.id));
      } catch (e) {
        if ((op.type === "projects" || op.type === "deleteProject") && isMissingSchemaError(e)) {
          projectsTableMissing = true;
          migrationNotice();
          writeOutbox(ownerId, readOutbox(ownerId).filter((o) => o.id !== op.id));
          continue;
        }
        syncError("menyimpan perubahan", e);
        break; /* tetap di antrean; dicoba lagi saat online/login */
      }
    }
    if (sbUser && sbUser.id === ownerId && !readOutbox(ownerId).length) {
      setSyncStatus("Database: terhubung");
    }
  })().finally(() => { outboxProcessing = null; });
  return outboxProcessing;
}

function syncLeads(leads) {
  if (!leads || !leads.length) return Promise.resolve(true);
  return enqueueSync({ type: "leads", items: JSON.parse(JSON.stringify(leads)) });
}
function syncLead(lead) { return syncLeads(lead ? [lead] : []); }
function syncTemplates(templates) {
  if (!templates || !templates.length) return Promise.resolve(true);
  return enqueueSync({ type: "templates", items: JSON.parse(JSON.stringify(templates)) });
}
function syncTemplate(tpl) { return syncTemplates(tpl ? [tpl] : []); }
function syncProjects(projects) {
  if (!projects || !projects.length) return Promise.resolve(true);
  if (projectsTableMissing) { migrationNotice(); return Promise.resolve(false); }
  return enqueueSync({ type: "projects", items: JSON.parse(JSON.stringify(projects)) });
}
function syncProject(project) { return syncProjects(project ? [project] : []); }
function deleteRemoteLead(clientId) {
  if (!sbClient || !sbUser) return Promise.resolve(true);
  return enqueueSync({ type: "deleteLead", clientId: String(clientId) });
}
/* Hapus massal: satu operasi outbox untuk semua id terpilih. */
function deleteRemoteLeadsByIds(clientIds) {
  if (!sbClient || !sbUser || !clientIds.length) return Promise.resolve(true);
  return enqueueSync({ type: "deleteLead", clientIds: clientIds.map(String) });
}
function deleteRemoteProject(clientId) {
  if (!sbClient || !sbUser) return Promise.resolve(true);
  if (projectsTableMissing) { migrationNotice(); return Promise.resolve(false); }
  return enqueueSync({ type: "deleteProject", clientId: String(clientId) });
}


/* ---------- Cek WhatsApp aktif (gateway WA lewat Edge Function) ----------
   Tombol di tab Prospek: mengecek prospek terpilih, atau bila tidak ada
   yang dipilih, prospek tampil (sesuai filter) yang belum pernah dicek —
   maksimal 50 sekali jalan. Pengecekan dilakukan gateway WhatsApp
   pilihan pengguna (WuzAPI self-host atau Fonnte hosted) lewat Edge
   Function check-whatsapp; token tidak pernah ada di browser. Bila
   gateway belum terhubung, tampil pemberitahuan ramah. */
let waCheckRunning = false;
/* Susun pesan gagal Cek WhatsApp dari payload error Edge Function.
   Alasan mentah dari gateway (mis. reason Fonnte "device disconnected")
   ikut ditampilkan agar penyebabnya langsung terdiagnosis dari layar;
   alasan umum dipetakan ke petunjuk berbahasa Indonesia. Teks alasan
   dibersihkan dari karakter kontrol dan dibatasi 120 karakter; aman
   ditampilkan karena showNotice memakai textContent. */
function waCheckErrorNotice(payload) {
  const code = String(payload?.error || "");
  const provider = payload?.provider === "fonnte" ? "Fonnte"
    : payload?.provider === "wuzapi" ? "WuzAPI" : "Gateway";
  const reason = String(payload?.reason || "")
    .replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  if (code === "wa_check_unreachable" || code === "wuzapi_unreachable") {
    return "Gateway WhatsApp tidak terjangkau (koneksi ke " + provider +
      " gagal atau timeout). Periksa koneksi/status gateway Anda, lalu coba lagi.";
  }
  if (code === "wa_check_bad_response" || code === "wuzapi_bad_response") {
    return "Gateway WhatsApp memberi balasan yang tidak dikenal, jadi hasil cek " +
      "tidak bisa dibaca. Coba lagi; bila berulang, periksa gateway Anda.";
  }
  let hint = "";
  if (/disconnect|not connected|belum terhubung/i.test(reason)) {
    hint = provider === "Fonnte"
      ? "device Fonnte terputus — hubungkan ulang/scan QR di dashboard Fonnte"
      : "sesi WhatsApp gateway terputus — hubungkan ulang sesi WhatsApp-nya";
  } else if (/token invalid|invalid token|unauthori[sz]ed|token tidak valid/i.test(reason)) {
    hint = "token tidak valid — periksa secret " +
      (provider === "WuzAPI" ? "WUZAPI_TOKEN" : "FONNTE_TOKEN") + " di Supabase";
  } else if (/quota|limit|kuota/i.test(reason)) {
    hint = "kuota/limit gateway tercapai — periksa paket dan sisa kuota gateway Anda";
  }
  const detail = reason ? " (" + provider + ": " + reason + ")"
    : payload?.status ? " (" + provider + ": HTTP " + payload.status + ")" : "";
  return (hint
    ? "Gateway WhatsApp menolak pengecekan: " + hint + ". Lalu coba lagi."
    : "Gateway WhatsApp tidak bisa dihubungi atau sesi/device WhatsApp-nya belum terhubung. " +
      "Periksa gateway Anda, lalu coba lagi.") + detail;
}
async function checkWhatsApp(button) {
  if (waCheckRunning) return;
  if (!sbClient || !sbUser) {
    showNotice("Cek WhatsApp butuh login dan gateway WhatsApp yang terhubung " +
      "(WuzAPI di VPS sendiri atau Fonnte hosted). Masuk ke akun Anda dulu; " +
      "panduan pemasangannya ada di docs/WA-CHECK-SETUP.md.", true);
    return;
  }
  const selected = [...selectedIds].map(leadById).filter(Boolean);
  const pool = selected.length
    ? selected
    : filteredProspek().filter((l) => !l.waStatus);
  const targets = pool.filter((l) => isValidMobilePhone(l.telepon)).slice(0, 50);
  if (!targets.length) {
    showNotice(selected.length
      ? "Prospek terpilih tidak punya nomor HP valid untuk dicek."
      : "Semua prospek yang tampil sudah pernah dicek. Pilih prospek tertentu untuk mengecek ulang.");
    return;
  }
  waCheckRunning = true;
  const originalHtml = button ? button.innerHTML : "";
  if (button) {
    button.disabled = true;
    button.textContent = "Mengecek " + targets.length + " nomor…";
  }
  showNotice("Mengecek " + targets.length + " nomor WhatsApp…");
  try {
    const { data, error } = await sbClient.functions.invoke("check-whatsapp", {
      body: { client_ids: targets.map((l) => l.id) },
    });
    if (error) {
      let payload = null;
      try {
        const ctx = error.context;
        if (ctx && typeof ctx.json === "function") payload = await ctx.json();
      } catch (e) { /* abaikan: pesan umum di bawah */ }
      const code = String(payload?.error || "");
      if (code === "wa_check_not_configured" || code === "wuzapi_not_configured") {
        showNotice("Gateway WhatsApp belum terhubung, jadi nomor belum bisa dicek. " +
          "Ikuti panduan docs/WA-CHECK-SETUP.md (pilih WuzAPI di VPS atau Fonnte tanpa VPS).", true);
      } else if (code.startsWith("wa_check_") || code.startsWith("wuzapi_")) {
        showNotice(waCheckErrorNotice(payload), true);
      } else if (/not found|404|failed to fetch|functions/i.test(String(error.message || error))) {
        showNotice("Fitur Cek WhatsApp belum terpasang di server (Edge Function check-whatsapp " +
          "belum di-deploy). Ikuti panduan docs/WA-CHECK-SETUP.md.", true);
      } else {
        showNotice("Gagal mengecek WhatsApp: " + (error.message || error), true);
      }
      return;
    }
    const results = Array.isArray(data?.results) ? data.results : [];
    const changed = [];
    for (const r of results) {
      const lead = leadById(String(r.client_id || ""));
      if (!lead) continue;
      lead.waStatus = ["aktif", "tidak_aktif"].includes(r.wa_status) ? r.wa_status : "";
      lead.waCheckedAt = r.wa_checked_at || new Date().toISOString();
      changed.push(lead);
    }
    saveState();
    /* Edge Function sudah menulis ke database; syncLeads di sini hanya
       memastikan payload outbox yang masih mengantre tidak menimpa hasil
       cek dengan status WA lama. */
    if (changed.length) await syncLeads(changed);
    render();
    const aktif = changed.filter((l) => l.waStatus === "aktif").length;
    showNotice("Selesai: " + changed.length + " nomor dicek, " + aktif +
      " WA aktif, " + (changed.length - aktif) + " tidak aktif.");
  } catch (e) {
    showNotice("Gagal mengecek WhatsApp: " + ((e && e.message) || e), true);
  } finally {
    waCheckRunning = false;
    if (button && button.isConnected) {
      button.disabled = false;
      button.innerHTML = originalHtml;
    }
  }
}

/* Terapkan operasi yang masih mengantre di atas state hasil muatan
   database, agar perubahan yang belum terkirim tetap terlihat. */
function applyOutboxToState(ownerId) {
  for (const op of readOutbox(ownerId)) {
    if (op.type === "leads") {
      const byId = new Map(state.leads.map((l) => [String(l.id), l]));
      for (const item of op.items) byId.set(String(item.id), item);
      state.leads = [...byId.values()];
    } else if (op.type === "projects") {
      const byId = new Map(state.projects.map((pr) => [String(pr.id), pr]));
      for (const item of op.items) byId.set(String(item.id), item);
      state.projects = [...byId.values()];
    } else if (op.type === "templates") {
      const byId = new Map(state.templates.map((t) => [String(t.id), t]));
      for (const item of op.items) byId.set(String(item.id), item);
      state.templates = [...byId.values()];
    } else if (op.type === "deleteLead") {
      const deletedIds = new Set((op.clientIds || [op.clientId]).map(String));
      state.leads = state.leads.filter((l) => !deletedIds.has(String(l.id)));
    } else if (op.type === "deleteProject") {
      state.projects = state.projects.filter((pr) => String(pr.id) !== String(op.clientId));
    }
  }
}

/* Ambil semua baris tabel milik pengguna, 1000 per halaman. */
async function fetchAllRows(table) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sbClient.from(table)
      .select("*").order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

/* Muat data dari database (sumber kebenaran tunggal saat login).
   localData = data mode lokal di browser ini; hanya diunggah SEKALI
   (migrasi pertama per akun), setelah itu tidak pernah digabung lagi. */
async function loadRemoteData(generation, localData) {
  const ownerId = sbUser && sbUser.id;
  const stillCurrent = () => generation === sessionGeneration && sbUser && sbUser.id === ownerId;
  setSyncStatus("Database: memuat data\u2026");
  try {
    const [leadRows, tplRows] = await Promise.all([
      fetchAllRows("leads"), fetchAllRows("templates"),
    ]);
    if (!stillCurrent()) return false;
    let projectRows = null;
    try {
      projectRows = await fetchAllRows("projects");
    } catch (e) {
      if (isMissingSchemaError(e)) {
        projectsTableMissing = true;
        migrationNotice();
      } else throw e;
    }
    if (!stillCurrent()) return false;

    const migrate = !isMigrated(ownerId) && localData && !localData.ownerId;
    const remoteLeads = leadRows.map(dbToLead);
    const remoteProjects = projectRows ? projectRows.map(dbToProject) : null;
    const remoteTemplates = tplRows.map(dbToTemplate);

    let uploadLeads = [], uploadProjects = [], uploadTemplates = [];
    if (migrate) {
      const remoteLeadIds = new Set(remoteLeads.map((l) => l.id));
      const remotePhones = new Set(remoteLeads.map((l) => normalizePhone(l.telepon)).filter(Boolean));
      uploadLeads = dedupeLeadsByPhone((localData.leads || []).filter((l) =>
        !remoteLeadIds.has(l.id) && !remotePhones.has(normalizePhone(l.telepon))));
      if (remoteProjects) {
        const remoteProjectIds = new Set(remoteProjects.map((pr) => pr.id));
        uploadProjects = (localData.projects || []).filter((pr) => !remoteProjectIds.has(pr.id));
      }
      const remoteSlugs = new Set(remoteTemplates.map((t) => t.id));
      uploadTemplates = (localData.templates || []).filter((t) => !remoteSlugs.has(t.id));
    }

    /* Database menggantikan cache sepenuhnya; hanya unggahan migrasi
       pertama dan operasi outbox yang belum terkirim yang ditambahkan. */
    state.leads = [...remoteLeads, ...uploadLeads];
    if (remoteProjects) state.projects = [...remoteProjects, ...uploadProjects];
    state.templates = remoteTemplates.length
      ? [...remoteTemplates, ...uploadTemplates]
      : (state.templates.length ? state.templates : normalizeState({}).templates);
    applyOutboxToState(ownerId);
    state = normalizeState(state);
    state.ownerId = ownerId;
    selectedIds.clear();
    if (prospekFilter.projectId && prospekFilter.projectId !== "__tanpa" &&
        !projectById(prospekFilter.projectId)) prospekFilter.projectId = "";
    if (crmFilter.projectId && crmFilter.projectId !== "__tanpa" &&
        crmFilter.projectId !== "__list" && !projectById(crmFilter.projectId)) {
      crmFilter.projectId = "__list";
    }
    saveState();
    render();

    if (migrate) {
      const results = await Promise.all([
        syncProjects(uploadProjects),
        syncLeads(uploadLeads),
        syncTemplates(uploadTemplates),
      ]);
      if (!stillCurrent()) return false;
      if (results.every(Boolean)) {
        markMigrated(ownerId);
        /* Data lokal sudah menyatu di database: bersihkan penyimpanan
           mode lokal agar tidak ada salinan kedua yang membingungkan. */
        const emptyLocal = defaultState();
        saveState(emptyLocal);
        if (localSnapshot && !localSnapshot.ownerId) localSnapshot = emptyLocal;
        const total = uploadLeads.length + uploadProjects.length;
        if (total) {
          showNotice(total + " data lokal diunggah ke database akun Anda. " +
            "Mulai sekarang semua data tersimpan di database.");
        }
      }
      /* Gagal unggah: penanda migrasi tidak dipasang, dicoba lagi saat
         login berikutnya; operasi yang gagal tetap di outbox. */
    } else if (!remoteTemplates.length) {
      await syncTemplates(state.templates);
    }
    if (!stillCurrent()) return false;
    await processOutbox(ownerId);
    if (!stillCurrent()) return false;
    if (!readOutbox(ownerId).length) setSyncStatus("Database: terhubung");
    render();
    return true;
  } catch (e) {
    if (stillCurrent()) syncError("memuat data", e);
    return false;
  }
}

function renderTopbarAvatar(initial, avatarUrl, label) {
  const el = document.getElementById("topbarAvatar");
  if (!el) return;
  el.innerHTML = "<span aria-hidden=\"true\">" + esc(initial) + "</span>" +
    (/^https:\/\//.test(avatarUrl || "")
      ? '<img src="' + esc(avatarUrl) + '" alt="" referrerpolicy="no-referrer">'
      : "");
  el.title = label;
  el.setAttribute("aria-label", label);
  const img = el.querySelector("img");
  if (img) img.onerror = () => img.remove();
}

function renderAccountPanel() {
  const panel = document.getElementById("accountPanel");
  if (!panel) return;
  const note = document.getElementById("storageNote");
  const foot = document.getElementById("sidebarFoot");
  const head = "";
  if (!sbClient) {
    panel.innerHTML = head +
      '<div class="account-user">' +
      '<span class="account-avatar account-avatar-local" aria-hidden="true">!</span>' +
      '<div class="account-identity">' +
      '<p class="account-name">Mode lokal</p>' +
      '<p class="account-email">Database tidak tersedia</p></div></div>' +
      '<p class="account-note">Library Supabase gagal dimuat, aplikasi berjalan ' +
      'dalam mode lokal. <a href="login.html">Coba halaman login</a>.</p>';
    renderTopbarAvatar("!", "", "Mode lokal — database tidak tersedia");
    if (foot) foot.hidden = false;
    if (note) { note.hidden = false; note.textContent = "Mode lokal: data tersimpan di browser ini (localStorage). Database sedang tidak tersedia."; }
    return;
  }
  if (sbUser) {
    const meta = sbUser.user_metadata || {};
    const email = sbUser.email || "";
    const name = String(meta.full_name || meta.name || "").trim();
    const avatarUrl = String(meta.avatar_url || meta.picture || "").trim();
    const initial = (name || email || "?").trim().charAt(0).toUpperCase() || "?";
    const avatar = '<span class="account-avatar" aria-hidden="true">' + esc(initial) +
      (/^https:\/\//.test(avatarUrl)
        ? '<img src="' + esc(avatarUrl) + '" alt="" referrerpolicy="no-referrer">'
        : "") + "</span>";
    const view = syncStatusView(syncStatusText || "Database: terhubung", syncStatusError);
    panel.innerHTML = head +
      '<div class="account-user">' +
      '<span class="account-avatar-wrap">' + avatar +
      '<span class="sync-dot' + view.cls + '" id="syncStatus" role="status" title="' +
      esc(view.label) + '" aria-label="' + esc(view.label) + '"></span></span>' +
      '<div class="account-identity">' +
      (name
        ? '<p class="account-name" title="' + esc(name) + '">' + esc(name) + "</p>" +
          '<p class="account-email" title="' + esc(email) + '">' + esc(email) + "</p>"
        : '<p class="account-name" title="' + esc(email) + '">' + esc(email) + "</p>") +
      "</div>" +
      '<button class="account-signout-icon" id="signOutBtn" type="button" title="Keluar" aria-label="Keluar">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>' +
      "</button></div>";
    renderTopbarAvatar(initial, avatarUrl, name || email || "Akun");
    if (note) { note.textContent = ""; note.hidden = true; }
    if (foot) foot.hidden = true;
    const img = panel.querySelector(".account-avatar img");
    if (img) img.onerror = () => img.remove();
    document.getElementById("signOutBtn").onclick = async () => {
      const { error } = await sbClient.auth.signOut();
      if (error) showNotice("Gagal keluar: " + error.message, true);
    };
    return;
  }
  panel.innerHTML = head +
    '<div class="account-user">' +
    '<span class="account-avatar account-avatar-local" aria-hidden="true">\u25cb</span>' +
    '<div class="account-identity">' +
    '<p class="account-name">Mode lokal</p>' +
    '<p class="account-email">Belum masuk akun</p></div></div>' +
    '<form id="authForm" class="account-form">' +
    '<label for="authEmail">Email</label>' +
    '<input id="authEmail" type="email" autocomplete="email" required placeholder="nama@email.com">' +
    '<label for="authPassword">Password</label>' +
    '<input id="authPassword" type="password" autocomplete="current-password" required minlength="6" placeholder="Minimal 6 karakter">' +
    '<div class="account-actions">' +
    '<button class="btn btn-sm btn-primary" id="signInBtn" type="submit">Masuk</button>' +
    '<button class="btn btn-sm" id="signUpBtn" type="button">Daftar</button>' +
    "</div></form>" +
    '<p class="account-note">Masuk untuk menyimpan data ke database dan mengaksesnya dari perangkat lain.</p>';
  renderTopbarAvatar("○", "", "Mode lokal — belum masuk akun");
  if (foot) foot.hidden = false;
  if (note) { note.hidden = false; note.textContent = "Mode lokal: data hanya tersimpan di browser ini dan tidak masuk database. Masuk akun agar semua data tersimpan di database Supabase."; }
  const creds = () => ({
    email: document.getElementById("authEmail").value.trim(),
    password: document.getElementById("authPassword").value,
  });
  const setAuthBusy = (busy) => {
    for (const id of ["authEmail", "authPassword", "signInBtn", "signUpBtn"]) {
      const el = document.getElementById(id);
      if (el) el.disabled = busy;
    }
  };
  document.getElementById("authForm").onsubmit = async (e) => {
    e.preventDefault();
    const { email, password } = creds();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 6) {
      showNotice("Isi email valid dan password minimal 6 karakter.", true); return;
    }
    setAuthBusy(true);
    try {
      const { error } = await sbClient.auth.signInWithPassword({ email, password });
      if (error) showNotice("Gagal masuk: " + error.message, true);
      else showNotice("Berhasil masuk sebagai " + email + ".");
    } catch (err) {
      showNotice("Gagal masuk: " + err.message, true);
    } finally { setAuthBusy(false); }
  };
  document.getElementById("signUpBtn").onclick = async () => {
    const { email, password } = creds();
    document.getElementById("authPassword").setAttribute("autocomplete", "new-password");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 6) {
      showNotice("Isi email valid dan password minimal 6 karakter untuk daftar.", true);
      return;
    }
    setAuthBusy(true);
    try {
      const { data, error } = await sbClient.auth.signUp({ email, password });
      if (error) showNotice("Gagal daftar: " + error.message, true);
      else if (!data.session) showNotice("Pendaftaran diterima. Cek email Anda untuk konfirmasi, lalu masuk.");
      else showNotice("Akun dibuat dan Anda sudah masuk sebagai " + email + ".");
    } catch (err) {
      showNotice("Gagal daftar: " + err.message, true);
    } finally { setAuthBusy(false); }
  };
}

async function handleSession(user) {
  const generation = ++sessionGeneration;
  sbUser = user || null;
  if (!sbUser) {
    sbLoadedFor = null;
    if (state.ownerId) saveState(); // cache akun tetap terpisah, tidak tampil lokal
    state = localSnapshot && !localSnapshot.ownerId ? localSnapshot : loadState();
    localSnapshot = null;
    selectedIds.clear();
    saveState();
    render();
    setSyncStatus("");
    renderAccountPanel();
    return;
  }
  /* Data mode lokal browser ini (kandidat migrasi sekali) vs cache akun
     untuk tampilan cepat sebelum muatan database selesai. */
  const localData = !state.ownerId ? state
    : (localSnapshot && !localSnapshot.ownerId ? localSnapshot : loadState());
  localSnapshot = localData;
  if (state.ownerId !== sbUser.id) {
    state = readStoredState(sbUser.id) || { ...defaultState(), ownerId: sbUser.id };
    selectedIds.clear();
    render();
  }
  renderAccountPanel();
  if (sbLoadedFor === sbUser.id && state.ownerId === sbUser.id) {
    processOutbox(sbUser.id);
    return;
  }
  const ok = await loadRemoteData(generation, localData);
  if (ok && generation === sessionGeneration) sbLoadedFor = sbUser.id;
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
    .then(({ data, error }) => {
      if (error) showNotice("Gagal memeriksa sesi login: " + error.message, true);
      handleSession(data && data.session ? data.session.user : null);
    })
    .catch((e) => showNotice("Gagal memeriksa sesi login: " + e.message, true));
  sbClient.auth.onAuthStateChange((_event, session) => {
    handleSession(session ? session.user : null);
  });
  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("online", () => {
      if (sbUser) processOutbox(sbUser.id);
    });
  }
}

/* ---------- Render & navigasi ---------- */
const VIEW_TITLES = {
  dashboard: "Dashboard", proyek: "Proyek", prospek: "Prospek", crm: "CRM",
  aktivitas: "Aktivitas", template: "Template", laporan: "Laporan",
};

/* Tab terakhir dipertahankan saat refresh: hash URL (#prospek) adalah
   penanda utama, localStorage jadi cadangan bila URL dibuka tanpa hash
   (mis. setelah redirect login). State ringan tab Prospek/CRM ikut
   disimpan agar refresh tidak mengosongkan filter & halaman. */
const UI_STATE_KEY = "toolsProspekWebsite.ui.v1";
const VALID_VIEWS = Object.keys(VIEW_TITLES);

function viewFromHash() {
  if (typeof window === "undefined") return "";
  let raw = "";
  try { raw = decodeURIComponent(String(window.location.hash || "").replace(/^#/, "")); }
  catch (e) { raw = ""; }
  raw = raw.trim().toLowerCase();
  return VALID_VIEWS.includes(raw) ? raw : "";
}
function readUiState() {
  try {
    if (typeof localStorage === "undefined") return null;
    const parsed = JSON.parse(localStorage.getItem(UI_STATE_KEY) || "null");
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (e) { return null; }
}
function uiString(value) {
  return typeof value === "string" ? value.slice(0, 200) : "";
}
function restoreUiState() {
  const saved = readUiState() || {};
  const hasHash = typeof window !== "undefined" && !!window.location.hash;
  /* Hash yang ada tapi tidak dikenal -> Dashboard (bukan tab lama),
     agar tautan rusak tidak menampilkan tab yang tidak diminta. */
  currentView = hasHash ? (viewFromHash() || "dashboard")
    : (VALID_VIEWS.includes(saved.view) ? saved.view : "dashboard");

  const pf = saved.prospekFilter && typeof saved.prospekFilter === "object"
    ? saved.prospekFilter : {};
  for (const key of ["q", "wilayah", "kota", "kategori", "tier", "projectId"]) {
    prospekFilter[key] = uiString(pf[key]);
  }
  prospekFilter.website = ["", "belum", "punya"].includes(pf.website) ? pf.website : "";
  prospekFilter.wa = ["", "aktif", "tidak_aktif", "belum", "ada", "tidak"].includes(pf.wa)
    ? pf.wa : "";
  prospekFilter.status = pf.status === "__belum_crm" || STATUSES.includes(pf.status)
    ? pf.status : "";
  prospekFilter.sort = ["skor-desc", "skor-asc", "ulasan-desc", "ulasan-asc",
    "nama", "nama-desc", "wilayah"].includes(pf.sort) ? pf.sort : "skor-desc";
  const page = Math.floor(Number(saved.prospekPage));
  prospekPage = page >= 1 && page <= 10000 ? page : 1;
  prospekFiltersVisible = saved.prospekFiltersVisible !== false;

  const cf = saved.crmFilter && typeof saved.crmFilter === "object" ? saved.crmFilter : {};
  crmFilter.status = STATUSES.includes(cf.status) ? cf.status : "";
  crmFilter.dueOnly = !!cf.dueOnly;
  crmFilter.q = uiString(cf.q);
  crmFilter.projectId = uiString(cf.projectId);
  crmMode = saved.crmMode === "pipeline" ? "pipeline" : "daftar";
}
function persistUiState() {
  if (!VALID_VIEWS.includes(currentView)) currentView = "dashboard";
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(UI_STATE_KEY, JSON.stringify({
        view: currentView,
        prospekFilter: { ...prospekFilter },
        prospekPage,
        prospekFiltersVisible, 
        crmFilter: { ...crmFilter },
        crmMode,
      }));
    }
  } catch (e) { /* penyimpanan penuh/diblokir: hash tetap bekerja */ }
  try {
    if (typeof window !== "undefined" && window.history &&
        typeof window.history.replaceState === "function" &&
        window.location.hash !== "#" + currentView) {
      window.history.replaceState(null, "",
        window.location.pathname + window.location.search + "#" + currentView);
    }
  } catch (e) { /* file:// di sebagian browser menolak replaceState */ }
}

function render() {
  persistUiState();
  const app = document.getElementById("app");
  const active = document.activeElement;
  let focusSelector = "";
  if (active && app.contains(active)) {
    if (active.id) focusSelector = "#" + CSS.escape(active.id);
    else if (active.dataset.action && active.dataset.id) {
      focusSelector = '[data-action="' + CSS.escape(active.dataset.action) +
        '"][data-id="' + CSS.escape(active.dataset.id) + '"]';
    } else if (active.dataset.websiteFilter !== undefined) {
      focusSelector = '[data-website-filter="' + CSS.escape(active.dataset.websiteFilter) + '"]';
    } else if (active.dataset.crmStatus !== undefined) {
      focusSelector = '[data-crm-status="' + CSS.escape(active.dataset.crmStatus) + '"]';
    } else if (active.dataset.crmMode) {
      focusSelector = '[data-crm-mode="' + CSS.escape(active.dataset.crmMode) + '"]';
    } else if (active.dataset.projectAction && active.dataset.id) {
      focusSelector = '[data-project-action="' + CSS.escape(active.dataset.projectAction) +
        '"][data-id="' + CSS.escape(active.dataset.id) + '"]';
    } else if (active.classList.contains("row-check") && active.dataset.id) {
      focusSelector = '.row-check[data-id="' + CSS.escape(active.dataset.id) + '"]';
    }
  }
  document.getElementById("pageTitle").textContent = VIEW_TITLES[currentView] || "Dashboard";
  document.querySelectorAll("#mainNav button").forEach((b) =>
    b.classList.toggle("active", b.dataset.view === currentView));
  const due = dueFollowups().length;
  const badge = document.getElementById("badgeAktivitas");
  badge.hidden = due === 0;
  badge.textContent = due;
  const bellBadge = document.getElementById("bellBadge");
  if (bellBadge) bellBadge.textContent = due;
  const bellBtn = document.getElementById("bellBtn");
  if (bellBtn) {
    bellBtn.title = due ? due + " follow-up jatuh tempo" : "Tidak ada follow-up jatuh tempo";
    bellBtn.setAttribute("aria-label", bellBtn.title);
  }

  if (currentView === "dashboard") { app.innerHTML = viewDashboard(); bindDashboard(); }
  else if (currentView === "proyek") { app.innerHTML = viewProyek(); bindProyek(); }
  else if (currentView === "prospek") { app.innerHTML = viewProspek(); bindProspek(); }
  else if (currentView === "crm") { app.innerHTML = viewCRM(); bindCRM(); }
  else if (currentView === "aktivitas") app.innerHTML = viewAktivitas();
  else if (currentView === "template") { app.innerHTML = viewTemplate(); bindTemplate(); }
  else if (currentView === "laporan") app.innerHTML = viewLaporan();
  if (focusSelector) {
    const next = app.querySelector(focusSelector);
    if (next) next.focus({ preventScroll: true });
  }
}

function setSidebarOpen(open) {
  const sidebar = document.getElementById("sidebar");
  sidebar.classList.toggle("open", open);
  document.getElementById("menuBtn").setAttribute("aria-expanded", String(open));
  document.getElementById("sidebarScrim").hidden = !open;
  if ("inert" in sidebar) sidebar.inert = !open && window.innerWidth <= 820;
}

/* Muat data contoh fiktif (dari empty-state; tombol header dihapus 2026-12-22). */
function loadSampleData() {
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
}

function init() {
  restoreUiState();
  window.addEventListener("hashchange", () => {
    const view = viewFromHash() || "dashboard";
    if (view !== currentView) {
      currentView = view;
      setSidebarOpen(false);
      render();
    } else persistUiState(); // hash tidak valid -> rapikan ke tab aktif
  });
  document.querySelectorAll("#mainNav button").forEach((b) => {
    b.onclick = () => {
      currentView = b.dataset.view;
      if (currentView === "crm") crmFilter.projectId = "__list";
      setSidebarOpen(false);
      render();
    };
  });
  document.getElementById("menuBtn").onclick = () => {
    if (window.innerWidth <= 820) {
      setSidebarOpen(!document.getElementById("sidebar").classList.contains("open"));
    } else {
      const collapsed = document.body.classList.toggle("sidebar-collapsed");
      document.getElementById("menuBtn").setAttribute("aria-expanded", String(!collapsed));
    }
  };
  document.getElementById("bellBtn").onclick = () => {
    currentView = "aktivitas";
    setSidebarOpen(false);
    render();
  };
  document.getElementById("topbarAvatar").onclick = () => {
    document.body.classList.remove("sidebar-collapsed");
    if (window.innerWidth <= 820) setSidebarOpen(true);
    const panel = document.getElementById("accountPanel");
    if (panel) panel.scrollIntoView({ block: "end", behavior: "smooth" });
  };
  document.getElementById("sidebarScrim").onclick = () => setSidebarOpen(false);

  document.getElementById("importFile").addEventListener("change", (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    const pending = pendingImport;
    pendingImport = null;
    if (!file) return;
    file.text().then(async (text) => {
      try {
        validateCSVText(text); // validasi dulu: CSV invalid tidak meninggalkan proyek yatim
        let projectId = pending ? pending.projectId || "" : "";
        if (pending && pending.newProject) {
          const project = createProject(pending.newProject);
          projectId = project.id;
          await syncProject(project);
        }
        const r = importCSVText(text, projectId);
        await syncLeads(r.leads);
        prospekPage = 1;
        render();
        showNotice((pending && pending.reusedProjectName
            ? 'Proyek "' + pending.reusedProjectName + '" sudah ada, dipakai kembali. ' : "") +
          "Import selesai: " + r.ditambah + " lead ditambah" +
          (projectId ? ' ke proyek "' + projectName(projectId) + '"' : "") + ", " +
          r.duplikat + " duplikat dilewati" +
          (r.diperbarui ? " (" + r.diperbarui + " di antaranya dimasukkan ke proyek tujuan)" : "") +
          ", " + r.dilewati + " baris tidak valid dilewati" +
          (r.dibatasi ? ", " + r.dibatasi + " melebihi maksimal hasil proyek" : "") + ".");
      } catch (err) {
        showNotice("Import gagal: " + err.message, true);
      }
    }).catch((err) => showNotice("Tidak bisa membaca file: " + err.message, true));
  });



  document.getElementById("modalClose").onclick = closeDetail;
  document.getElementById("modalBackdrop").addEventListener("click", (e) => {
    if (e.target.id === "modalBackdrop") closeDetail();
  });
  document.addEventListener("keydown", (e) => {
    const backdrop = document.getElementById("modalBackdrop");
    if (e.key === "Escape") {
      if (!backdrop.hidden) closeDetail();
      else setSidebarOpen(false);
      return;
    }
    if (e.key !== "Tab" || backdrop.hidden) return;
    const focusable = [...backdrop.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]')]
      .filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  /* Aksi global dari tombol data-action */
  document.getElementById("app").addEventListener("click", (e) => {
    const emptyBtn = e.target.closest("[data-empty-action]");
    if (emptyBtn) {
      if (emptyBtn.dataset.emptyAction === "import") openImportModal("");
      else loadSampleData();
      return;
    }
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
    } else if (btn.dataset.action === "delete-lead") {
      if (btn.dataset.confirm !== "1") {
        btn.dataset.confirm = "1";
        btn.classList.add("confirming");
        btn.title = "Klik lagi untuk menghapus " + lead.nama;
        btn.setAttribute("aria-label", "Klik lagi untuk menghapus " + lead.nama);
        showNotice("Klik ikon sampah sekali lagi untuk menghapus " + lead.nama + ".", true);
        setTimeout(() => {
          if (btn.isConnected) {
            btn.dataset.confirm = "";
            btn.classList.remove("confirming");
            btn.title = "Hapus prospek";
          }
        }, 4000);
        return;
      }
      state.leads = state.leads.filter((l) => String(l.id) !== String(lead.id));
      selectedIds.delete(lead.id);
      saveState(); deleteRemoteLead(lead.id); render();
      showNotice(lead.nama + " dihapus.");
    } else if (btn.dataset.action === "done-followup") {
      lead.followupSelesai = true;
      saveState(); syncLead(lead); render();
      showNotice("Follow-up " + lead.nama + " ditandai selesai.");
    }
  });

  window.addEventListener("storage", (e) => {
    if (e.key !== storageKeyFor(state.ownerId || "")) return;
    if (!document.getElementById("modalBackdrop").hidden) return;
    const fresh = readStoredState(state.ownerId || "");
    if (!fresh) return;
    state = fresh;
    selectedIds.clear();
    render();
    showNotice("Data diperbarui dari tab lain.");
  });
  setSidebarOpen(false);
  window.addEventListener("resize", () => {
    if (window.innerWidth > 820) setSidebarOpen(false);
    else if (!document.getElementById("sidebar").classList.contains("open")) setSidebarOpen(false);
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
    importCSVText, createProject, createProjectFromTanpa, openTanpaProjectName, findProjectByName, openImportModal, updateProject, deleteProject,
    projectById, projectLeads, projectStats, projectReportRows,
    websiteGroup, websiteCounts, filteredProspek, viewDashboard, viewProyek, viewProspek,
    viewCRM, viewLaporan, crmProjectMeta, broadcastRecipientPool, syncProjects, syncProject, deleteRemoteProject, deleteRemoteLead,
    deleteRemoteLeadsByIds, prospekFilterSummary, openProspekBulkDeleteConfirm,
    getSelectedIds: () => selectedIds,
    syncLeads, syncTemplates, processOutbox, readOutbox, loadRemoteData, handleSession, prospekFilter, crmFilter,
    restoreUiState, persistUiState, viewFromHash,
    getCurrentView: () => currentView,
    setCurrentView: (v) => { currentView = v; },
    getProspekPage: () => prospekPage,
    getProspekFiltersVisible: () => prospekFiltersVisible,
    setProspekFiltersVisible: (v) => { prospekFiltersVisible = !!v; },
    setProspekPage: (n) => { prospekPage = n; },
    getCrmMode: () => crmMode,
    getState: () => state,
    setState: (s) => { state = normalizeState(s); },
    setSupabaseForTest: (client, user) => {
      sbClient = client; sbUser = user;
      projectsTableMissing = false; leadsColumnsMissing = false;
      migrationNoticeShown = false;
    },
  };
}
