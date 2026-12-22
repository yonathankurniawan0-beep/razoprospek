function bindDashboard() {
  document.querySelectorAll("[data-dash-goto]").forEach((b) => {
    b.onclick = () => {
      currentView = b.dataset.dashGoto;
      render();
    };
  });
}

/* Ringkasan filter Prospek yang aktif, untuk konteks modal hapus massal. */
function prospekFilterSummary() {
  const f = prospekFilter;
  const parts = [];
  if (f.q.trim()) parts.push('pencarian "' + f.q.trim() + '"');
  const waLabels = { aktif: "WA aktif", tidak_aktif: "WA tidak aktif",
    belum: "WA belum dicek", ada: "punya nomor WA", tidak: "tanpa nomor WA valid" };
  if (waLabels[f.wa]) parts.push(waLabels[f.wa]);
  if (f.projectId === "__tanpa") parts.push("tanpa proyek");
  else if (f.projectId) parts.push("proyek " + projectName(f.projectId));
  if (f.wilayah) parts.push("wilayah " + f.wilayah);
  if (f.kota) parts.push("kota/kabupaten " + f.kota);
  if (f.kategori) parts.push("kategori " + f.kategori);
  if (f.tier) parts.push("tier " + f.tier);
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
      berikut akan dihapus <strong>permanen</strong> dari daftar prospek,
      termasuk catatan, riwayat, dan jadwal follow-up-nya.
      Tindakan ini tidak bisa dibatalkan.</p>
    <ul class="bulk-delete-list">${names}${more}</ul>
    <div class="modal-actions">
      <button class="btn btn-danger" type="button" id="bulkDeleteProspekConfirm">Ya, hapus ${leads.length} prospek</button>
      <button class="btn" type="button" id="bulkDeleteProspekCancel">Batal</button>
    </div>`;
  openModal("sm");
  document.getElementById("bulkDeleteProspekCancel").onclick = closeDetail;
  document.getElementById("bulkDeleteProspekConfirm").onclick = async () => {
    const idSet = new Set(leads.map((l) => String(l.id)));
    state.leads = state.leads.filter((l) => !idSet.has(String(l.id)));
    cleanupLeadChildren([...idSet]);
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
      </div>
      <div class="modal-actions">
        <button class="btn btn-primary" type="submit">Buat Proyek &amp; Pindahkan ${n} Lead</button>
        <button class="btn" type="button" id="tanpaProjectCancel">Batal</button>
      </div>
    </form>`;
  openModal("sm");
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
    const result = createProjectFromTanpa({ nama });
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
   proyek yang sudah ada atau proyek baru (input nama). Import
   selalu masuk ke sebuah proyek (tidak ada opsi tanpa proyek). */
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
  const previewHead = TEMPLATE_CSV_HEADERS.map((h) =>
    `<th>${esc(h)}${h === "Nama Bisnis" || h === "Nomor Telepon"
      ? ' <span class="import-required">wajib</span>' : ""}</th>`).join("");
  const previewRows = TEMPLATE_CSV_ROWS.map((r) =>
    `<tr>${r.map((c) => `<td title="${esc(c)}">${esc(c)}</td>`).join("")}</tr>`).join("");
  document.getElementById("modalBody").innerHTML = `
    <div class="import-format">
      <div class="import-format-head">
        <div>
          <p class="import-format-title">Belum punya file CSV-nya?</p>
          <p class="hint">Isi template di Excel/Google Sheets, lalu import kembali di sini.</p>
        </div>
        <button class="btn btn-primary" type="button" id="importDownloadTemplate">⬇ Unduh template CSV</button>
      </div>
      <p class="import-format-guide"><strong>Wajib:</strong> Nama Bisnis, Nomor Telepon.
        <strong>Opsional:</strong> Kategori, Kota, Alamat, Proyek, Google Maps.
        Nomor 08…/62… bisa; pemisah dan nama kolom fleksibel ("Nama Usaha"/"No HP" dikenali).</p>
      <div class="import-preview-wrap"><table class="import-preview">
        <thead><tr>${previewHead}</tr></thead><tbody>${previewRows}</tbody>
      </table></div>
    </div>
    <p class="hint import-note">Duplikat nomor sama yang belum berproyek ikut masuk ke proyek tujuan.</p>
    <p class="import-choice-title">Proyek tujuan</p>
    <div class="import-choices${hasProjects ? "" : " import-choices-single"}" role="radiogroup" aria-label="Proyek tujuan">
      ${hasProjects ? radio("existing", "Pilih proyek yang ada",
        "Ke proyek yang sudah ada.") : ""}
      ${radio("new", "Buat proyek baru",
        "Dibuat saat import.")}
    </div>
    <div id="importExistingBox" ${defaultMode !== "existing" ? "hidden" : ""}>
      <label for="importProject">Nama proyek</label>
      <select id="importProject">${options}</select>
    </div>
    <div id="importNewBox" ${defaultMode !== "new" ? "hidden" : ""}>
      <div class="form-grid" style="margin-bottom:.4rem">
        <div><label for="iNama">Nama proyek baru</label>
          <input id="iNama" placeholder="Contoh: Renovasi Depok" autocomplete="off"></div>
      </div>
      <p class="hint" id="importDupHint" hidden></p>
    </div>
    <div class="modal-actions">
      <button class="btn btn-primary" type="button" id="importChooseFile">Pilih File CSV</button>
      <button class="btn" type="button" id="importCancel">Batal</button>
    </div>`;
  openModal("import");
  const radios = [...document.querySelectorAll('input[name="importMode"]')];
  const existingBox = document.getElementById("importExistingBox");
  const newBox = document.getElementById("importNewBox");
  const namaInput = document.getElementById("iNama");
  const dupHint = document.getElementById("importDupHint");
  const mode = () => (radios.find((r) => r.checked) || {}).value || defaultMode;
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
  document.getElementById("importDownloadTemplate").onclick = () => {
    downloadTemplateCSV();
    showNotice("Template CSV diunduh — isi datanya, lalu import file itu di sini.");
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
        pendingImport = { newProject: { nama } };
      }
    } else {
      pendingImport = { projectId: document.getElementById("importProject").value };
    }
    closeDetail();
    document.getElementById("importFile").click();
  };
}

/* Modal tambah prospek manual satu per satu (tab Prospek). Kontak
   dari media sosial (mis. Threads) sering tidak lengkap: hanya Nama
   Bisnis yang wajib, nomor telepon boleh kosong asal ada
   username/link profil. Proyek dipilih dari yang ada atau dibuat
   baru sekalian. "Simpan & tambah lagi" untuk entri beruntun —
   sumber/proyek/kategori/kota dipertahankan, sisanya dikosongkan. */
function openManualProspekModal() {
  document.getElementById("modalTitle").textContent = "Tambah Prospek Manual";
  const hasProjects = state.projects.length > 0;
  const options = state.projects.map((p) =>
    `<option value="${esc(p.id)}">${esc(projectDisplayName(p))}</option>`).join("");
  document.getElementById("modalBody").innerHTML = `
    <form id="manualProspekForm" novalidate>
      <div class="form-grid manual-grid">
        <div><label for="mNama">Nama Bisnis *</label>
          <input id="mNama" placeholder="Contoh: CV Contoh Interior" autocomplete="off" required></div>
        <div><label for="mSumber">Sumber kontak</label>
          <select id="mSumber">
            ${SUMBER_KONTAK_OPTIONS.map((o) =>
              `<option value="${esc(o)}">${esc(o)}</option>`).join("")}
          </select></div>
        <div><label for="mUsername">Username / link profil</label>
          <input id="mUsername" placeholder="@username atau link profil" autocomplete="off"></div>
        <div><label for="mTelepon">Nomor Telepon</label>
          <input id="mTelepon" placeholder="08… atau 62… (boleh kosong)" inputmode="tel" autocomplete="off"></div>
        <div><label for="mKategori">Kategori</label>
          <input id="mKategori" placeholder="Contoh: interior designer" autocomplete="off"></div>
        <div><label for="mKota">Kota</label>
          <input id="mKota" placeholder="Contoh: Depok" autocomplete="off"></div>
        <div class="manual-wide"><label for="mAlamat">Alamat</label>
          <input id="mAlamat" placeholder="Alamat lengkap usaha" autocomplete="off"></div>
        <div><label for="mProyek">Proyek</label>
          <select id="mProyek">
            ${options}
            <option value="__new" ${hasProjects ? "" : "selected"}>+ Buat proyek baru…</option>
          </select></div>
        <div id="mProyekBaruBox" ${hasProjects ? "hidden" : ""}>
          <label for="mProyekBaru">Nama proyek baru</label>
          <input id="mProyekBaru" placeholder="Contoh: Renovasi Depok" autocomplete="off"></div>
        <div class="manual-wide"><label for="mMaps">Link Google Maps</label>
          <input id="mMaps" placeholder="https://maps.google.com/…" inputmode="url" autocomplete="off"></div>
        <div class="manual-wide"><label for="mCatatan">Catatan singkat</label>
          <textarea id="mCatatan" rows="3" placeholder="Contoh: tanya harga renovasi dapur di Threads" autocomplete="off"></textarea></div>
      </div>
      <p class="hint manual-hint">* wajib diisi. Data boleh tidak lengkap — isi minimal satu jalur kontak: nomor telepon atau username/link profil. Kontak yang sudah terdaftar tidak akan ditambahkan lagi.</p>
      <div class="modal-actions manual-actions">
        <button class="btn" type="button" id="manualCancel">Batal</button>
        <button class="btn" type="submit" id="manualSaveMore">Simpan &amp; tambah lagi</button>
        <button class="btn btn-primary" type="submit" id="manualSave">Simpan prospek</button>
      </div>
    </form>`;
  openModal("manual");
  const $ = (id) => document.getElementById(id);
  const proyekSelect = $("mProyek");
  const proyekBaruBox = $("mProyekBaruBox");
  const refreshProyek = () => { proyekBaruBox.hidden = proyekSelect.value !== "__new"; };
  proyekSelect.onchange = () => {
    refreshProyek();
    if (proyekSelect.value === "__new") $("mProyekBaru").focus();
  };
  $("manualCancel").onclick = closeDetail;
  $("mNama").focus();
  let tambahLagi = false;
  $("manualSaveMore").onclick = () => { tambahLagi = true; };
  $("manualSave").onclick = () => { tambahLagi = false; };
  $("manualProspekForm").onsubmit = async (e) => {
    e.preventDefault();
    const nama = $("mNama").value.trim();
    const telepon = $("mTelepon").value.trim();
    const username = $("mUsername").value.trim();
    if (!nama) { showNotice("Nama bisnis wajib diisi.", true); $("mNama").focus(); return; }
    if (!telepon && !username) {
      showNotice("Isi minimal satu jalur kontak: nomor telepon atau username/link profil (mis. @username Threads).", true);
      $("mUsername").focus();
      return;
    }
    if (telepon && !isValidMobilePhone(telepon)) {
      showNotice("Nomor telepon tidak valid — pakai nomor HP format 08… atau 62… (10–13 digit), atau kosongkan bila hanya punya username.", true);
      $("mTelepon").focus();
      return;
    }
    /* Proyek: yang ada, atau buat baru (nama sama = pakai yang ada,
       sama seperti import CSV). Proyek dibuat hanya setelah data
       prospek lolos validasi + cek duplikat di addManualLead. */
    let projectId = proyekSelect.value;
    let newProjectName = "";
    if (projectId === "__new") {
      newProjectName = $("mProyekBaru").value.trim();
      if (!newProjectName) {
        showNotice("Isi nama proyek baru dulu, atau pilih proyek yang ada.", true);
        $("mProyekBaru").focus();
        return;
      }
      const dup = findProjectByName(newProjectName);
      if (dup) { projectId = dup.id; newProjectName = ""; }
    }
    const result = addManualLead({
      nama, telepon,
      sumberKontak: $("mSumber").value, usernameSosmed: username,
      kategori: $("mKategori").value, kota: $("mKota").value,
      alamat: $("mAlamat").value, maps: $("mMaps").value,
      catatan: $("mCatatan").value,
      projectId: newProjectName ? "" : projectId,
    });
    if (result.error) {
      showNotice(result.error, true);
      $({ nama: "mNama", telepon: "mTelepon", username: "mUsername",
        maps: "mMaps" }[result.field] || "mNama").focus();
      return;
    }
    const lead = result.lead;
    if (newProjectName) {
      const project = createProject({ nama: newProjectName });
      lead.projectId = project.id;
      saveState();
      await syncProject(project);
      /* Dropdown diperbarui agar entri berikutnya memakai proyek ini. */
      const opt = document.createElement("option");
      opt.value = project.id;
      opt.textContent = project.nama;
      proyekSelect.insertBefore(opt, proyekSelect.lastElementChild);
      proyekSelect.value = project.id;
      $("mProyekBaru").value = "";
      refreshProyek();
    }
    await syncLead(lead);
    if (tambahLagi) {
      render();
      showNotice('Prospek "' + lead.nama + '" ditambahkan. Silakan isi berikutnya.');
      $("mNama").value = "";
      $("mTelepon").value = "";
      $("mUsername").value = "";
      $("mAlamat").value = "";
      $("mMaps").value = "";
      $("mCatatan").value = "";
      $("mNama").focus();
      return;
    }
    closeDetail();
    /* Tampilkan prospek yang baru disimpan: saring daftar ke namanya. */
    currentView = "prospek";
    prospekFilter.q = lead.nama;
    prospekPage = 1;
    render();
    showNotice('Prospek "' + lead.nama + '" ditambahkan' +
      (lead.projectId ? ' ke proyek "' + projectName(lead.projectId) + '".' : "."));
  };
}

/* ---------- CRM ----------
   Tab CRM langsung membuka list; pemilih proyek (dropdown), toggle
   Daftar|Pipeline, dan tombol Broadcast WhatsApp tinggal di header
   (topbar), sebelum lonceng/avatar — hanya
   tampil saat tab CRM aktif. Mengganti proyek langsung mengubah
   list/pipeline/chip/broadcast. projectId "" = semua proyek,
   "__tanpa" = tanpa proyek, selain itu id proyek. Pilihan tersimpan
   di UI state (refresh tetap). */
const crmFilter = { status: "", dueOnly: false, q: "", projectId: "" };
const BROADCAST_MAX = 50;
const BROADCAST_CHUNK = 10;

function setStatus(lead, status) {
  const previous = lead.inCRM ? lead.status : "";
  lead.inCRM = true;
  lead.status = status;
  lead.maxStatusRank = Math.max(Number(lead.maxStatusRank) || 0, progressRank(status));
  if (previous !== status) {
    lead.riwayat = lead.riwayat || [];
    lead.riwayat.push({
      tanggal: new Date().toISOString(),
      catatan: previous
        ? "Status CRM berubah dari " + previous + " menjadi " + status + "."
        : "Masuk CRM dengan status " + status + ".",
    });
  }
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

function normalizeCrmProjectId() {
  /* Nilai lama "__list" (landing versi sebelumnya) dan proyek yang
     sudah terhapus jatuh ke "Semua proyek". */
  if (crmFilter.projectId === "__list" ||
      (crmFilter.projectId && crmFilter.projectId !== "__tanpa" &&
       !projectById(crmFilter.projectId))) {
    crmFilter.projectId = "";
  }
}

/* Kontrol CRM di header (topbar): pemilih proyek, toggle
   Daftar|Pipeline, tombol Broadcast WhatsApp. Dirender render()
   ke #topbarCrm hanya saat tab CRM aktif; bindCRM() mengikatnya. */
function crmHeaderControls() {
  normalizeCrmProjectId();
  const crmAll = crmLeads();
  const tanpaCount = crmAll.filter((l) => !l.projectId).length;
  const projectOptions = [
    ["", "Semua proyek (" + crmAll.length + ")"],
    ...state.projects.map((p) => [p.id, projectDisplayName(p) + " (" +
      crmAll.filter((l) => l.projectId === p.id).length + ")"]),
  ];
  if (tanpaCount || crmFilter.projectId === "__tanpa") {
    projectOptions.push(["__tanpa", "Tanpa proyek (" + tanpaCount + ")"]);
  }
  return `
      <label class="crm-project-picker" for="crmProjectSelect">
        <span>Proyek</span>
        <select id="crmProjectSelect" aria-label="Pilih proyek CRM">
          ${projectOptions.map(([v, t]) =>
            `<option value="${esc(v)}" ${v === crmFilter.projectId ? "selected" : ""}>${esc(t)}</option>`).join("")}
        </select>
      </label>
      <div class="crm-mode-toggle" role="tablist" aria-label="Mode tampilan CRM">
        <button type="button" data-crm-mode="daftar" aria-pressed="${crmMode === "daftar"}" class="${crmMode === "daftar" ? "active" : ""}">Daftar</button>
        <button type="button" data-crm-mode="pipeline" aria-pressed="${crmMode === "pipeline"}" class="${crmMode === "pipeline" ? "active" : ""}">Pipeline</button>
      </div>
      ${crmMode === "pipeline" ? `<button type="button" class="btn crm-funnel-btn" id="crmFunnelBtn"
        title="Edit tahapan funnel pipeline">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h13M21 18h-1"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="19" cy="18" r="2"/></svg>
        Edit funnel</button>` : ""}
      <button type="button" class="btn btn-primary crm-broadcast-btn" id="crmBroadcastBtn">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>
        Broadcast WA</button>`;
}

function viewCRM() {
  normalizeCrmProjectId();
  const meta = crmProjectMeta(crmFilter.projectId);
  const crm = meta.crm;
  if (!crm.length) {
    if (!crmLeads().length) {
      return emptyState("CRM masih kosong",
        "Buka menu Prospek, pilih lead potensial, lalu klik Masukkan ke CRM. " +
        "Prospeknya akan langsung tampil di list ini.");
    }
    return emptyState("Belum ada prospek CRM di " + meta.nama,
      "Pilih proyek lain di pemilih proyek pada header di atas, atau " +
      "masukkan prospek ke CRM dari menu Prospek.");
  }
  return crmMode === "pipeline" ? crmPipeline(crm) : crmList(crm);
}

/* Aksen warna tahap funnel, dipakai Pipeline dan Daftar agar konsisten:
   palet lembut bergilir, Closing selalu hijau, Gagal selalu rose. */
function stageAccent(status) {
  const stagePalette = [
    ["#64748b", "#f1f5f9"], ["#0f766e", "#ccfbf1"], ["#b45309", "#fef3c7"],
    ["#7c3aed", "#ede9fe"], ["#15803d", "#dcfce7"], ["#be123c", "#ffe4e6"],
    ["#0369a1", "#e0f2fe"], ["#c026d3", "#fae8ff"],
  ];
  if (isDealStage(status)) return ["#15803d", "#dcfce7"];
  if (isLostStage(status)) return ["#be123c", "#ffe4e6"];
  const idx = Math.max(0, STATUSES.indexOf(status));
  return stagePalette[idx % stagePalette.length];
}

function crmPipeline(crm) {
  const q = crmFilter.q.trim().toLowerCase();
  const pool = q ? crm.filter((l) =>
    (l.nama + " " + l.telepon + " " + l.catatan).toLowerCase().includes(q)) : crm;
  const cols = STATUSES.map((status) => {
    const items = pool.filter((l) => l.status === status)
      .sort((a, b) => b.skor - a.skor);
    const [stageColor, stageSoft] = stageAccent(status);
    const cards = items.map((l) => `
      <article class="kcard" draggable="true" data-drag-id="${esc(l.id)}">
        <strong title="${esc(l.nama)}">${esc(l.nama)}</strong>
        ${(() => { const meta = [
          nearestFollowup(l) ? "Follow-up: " + esc(fmtFollowupWhen(nearestFollowup(l))) : "",
          isDealStage(l.status) && l.nilaiDeal ? esc(fmtRupiah(l.nilaiDeal)) : "",
        ].filter(Boolean); return meta.length ? `<div class="meta">${meta.join("<br>")}</div>` : ""; })()}
        <select id="st-${esc(l.id)}" data-status-select="${esc(l.id)}" aria-label="Pindah tahap ${esc(l.nama)}">
          ${STATUSES.map((s) => `<option value="${esc(s)}" ${s === l.status ? "selected" : ""}>${esc(s)}</option>`).join("")}
        </select>
        <div class="kcard-actions">
          <button class="btn btn-sm" data-action="detail" data-id="${esc(l.id)}">Detail</button>
          ${waLink(l)}
        </div>
      </article>`).join("");
    return `<section class="kcol" data-drop-status="${esc(status)}" style="--stage:${stageColor};--stage-soft:${stageSoft}">
      <h3 class="kcol-head"><span class="kcol-dot" aria-hidden="true"></span><span class="kcol-title">${esc(status)}</span><span class="kcol-count">${items.length}</span></h3>
      ${cards || '<p class="kempty">Belum ada prospek</p>'}
    </section>`;
  }).join("");
  return `<div class="kanban" style="--kcols:${STATUSES.length}">${cols}</div>`;
}

/* ---------- Edit funnel CRM ----------
   Tahapan per akun (global semua proyek): rename, urutkan (seret atau
   tombol naik/turun), tambah, hapus. Nama tahap = status lead, jadi
   rename memindahkan lead-nya; tahap terhapus yang masih berisi lead
   wajib memilih tahap tujuan. Satu tahap ditandai Closing/Deal,
   tahap Gagal opsional. Funnel pendek (mis. 3) dan panjang (mis. 9)
   sama-sama didukung (kolom pipeline bisa digeser). */
function validateFunnelDraft(draft) {
  if (!Array.isArray(draft) || draft.length < STAGE_MIN) {
    return "Funnel minimal " + STAGE_MIN + " tahap.";
  }
  if (draft.length > STAGE_MAX) return "Funnel maksimal " + STAGE_MAX + " tahap.";
  const seen = new Set();
  for (const st of draft) {
    const nama = String(st.nama || "").trim();
    if (!nama) return "Nama tahap tidak boleh kosong.";
    if (seen.has(nama.toLowerCase())) return 'Nama tahap "' + nama + '" dipakai dua kali.';
    seen.add(nama.toLowerCase());
  }
  const deals = draft.filter((x) => x.isDeal);
  if (deals.length !== 1) return "Tandai tepat satu tahap sebagai Closing/Deal.";
  if (draft[0].isDeal) return "Tahap Closing/Deal tidak boleh tahap pertama.";
  if (draft[0].isLost) return "Tahap pertama tidak boleh ditandai Gagal.";
  if (deals[0].isLost) return "Tahap Closing/Deal tidak boleh sekaligus Gagal.";
  return "";
}

/* Terapkan draft funnel: rename + pindah lead dari tahap terhapus.
   moves = { namaTahapTerhapus: namaTujuan }. Mengembalikan
   { ok, error, changedLeads }. Tidak menyentuh database (pemanggil
   yang sinkron), agar bisa diuji murni. */
function applyFunnelStages(draft, moves) {
  const error = validateFunnelDraft(draft);
  if (error) return { ok: false, error, changedLeads: [] };
  const stages = draft.map((st) => ({
    id: String(st.id || uid()).replace(/[^a-zA-Z0-9_-]/g, "-"),
    nama: String(st.nama).trim(),
    isDeal: !!st.isDeal, isLost: !!st.isLost,
  }));
  const rename = new Map();
  draft.forEach((st, i) => {
    if (st.origName && st.origName !== stages[i].nama) rename.set(st.origName, stages[i].nama);
  });
  const names = new Set(stages.map((x) => x.nama));
  const changed = [];
  for (const lead of state.leads) {
    let next = rename.get(lead.status) || lead.status;
    if (!names.has(next)) {
      const target = (moves || {})[lead.status];
      next = names.has(target) ? target : stages[0].nama;
    }
    if (next !== lead.status) { lead.status = next; changed.push(lead); }
  }
  state.stages = stages;
  refreshStatuses(stages);
  for (const lead of state.leads) {
    lead.maxStatusRank = Math.min(
      Math.max(Number(lead.maxStatusRank) || 0, progressRank(lead.status)),
      STATUSES.length - 1);
  }
  if (crmFilter.status && !names.has(crmFilter.status)) {
    crmFilter.status = rename.get(crmFilter.status) || "";
  }
  saveState();
  return { ok: true, error: "", changedLeads: changed };
}

function openFunnelEditor() {
  let draft = stageList().map((st) => ({ ...st, origName: st.nama }));
  let removed = []; // { origName, moveTo }
  const leadCount = (nama) => state.leads.filter((l) => l.inCRM && l.status === nama).length;
  document.getElementById("modalTitle").textContent = "Edit Funnel CRM";
  const body = document.getElementById("modalBody");
  const renderEditor = () => {
    const optionsFor = (exclude) => draft
      .map((st) => st.nama.trim()).filter((n) => n && n !== exclude);
    body.innerHTML = `
    <p class="hint funnel-hint">Atur tahapan pipeline sesuai strategi Anda — funnel pendek
      maupun panjang. Tahap pertama adalah titik masuk CRM; satu tahap ditandai
      Closing/Deal; tahap Gagal (opsional) untuk prospek yang berhenti.</p>
    <div class="funnel-rows">
    ${draft.map((st, i) => `
      <div class="funnel-row" draggable="true" data-funnel-row="${i}">
        <span class="funnel-drag" title="Seret untuk mengurutkan" aria-hidden="true">⠿</span>
        <span class="funnel-num">${i + 1}</span>
        <input class="funnel-name" data-funnel-name="${i}" value="${esc(st.nama)}"
          maxlength="60" aria-label="Nama tahap ${i + 1}" autocomplete="off">
        <span class="funnel-count" title="Prospek di tahap ini">${st.origName ? leadCount(st.origName) : 0}</span>
        <label class="funnel-flag" title="Tahap closing/deal">
          <input type="radio" name="funnelDeal" data-funnel-deal="${i}" ${st.isDeal ? "checked" : ""}> Closing</label>
        <label class="funnel-flag" title="Tahap gagal/berhenti">
          <input type="checkbox" data-funnel-lost="${i}" ${st.isLost ? "checked" : ""}
            ${i === 0 || st.isDeal ? "disabled" : ""}> Gagal</label>
        <span class="funnel-move">
          <button type="button" class="btn btn-sm" data-funnel-up="${i}" ${i === 0 ? "disabled" : ""}
            aria-label="Naikkan tahap ${esc(st.nama)}">↑</button>
          <button type="button" class="btn btn-sm" data-funnel-down="${i}" ${i === draft.length - 1 ? "disabled" : ""}
            aria-label="Turunkan tahap ${esc(st.nama)}">↓</button>
          <button type="button" class="btn btn-sm funnel-del" data-funnel-del="${i}"
            ${draft.length <= STAGE_MIN ? "disabled" : ""}
            aria-label="Hapus tahap ${esc(st.nama)}">🗑</button>
        </span>
      </div>`).join("")}
    </div>
    ${removed.filter((r) => leadCount(r.origName) > 0).map((r) => `
      <div class="funnel-removed">
        <span>Tahap <strong>${esc(r.origName)}</strong> dihapus — ${leadCount(r.origName)}
          prospek dipindahkan ke:</span>
        <select data-funnel-moveto="${esc(r.origName)}" aria-label="Tujuan pindah dari ${esc(r.origName)}">
          ${optionsFor(r.origName).map((n) =>
            `<option value="${esc(n)}" ${n === r.moveTo ? "selected" : ""}>${esc(n)}</option>`).join("")}
        </select>
      </div>`).join("")}
    <div class="modal-actions funnel-actions">
      <button class="btn" type="button" id="funnelAdd" ${draft.length >= STAGE_MAX ? "disabled" : ""}>+ Tambah tahap</button>
      <span class="funnel-actions-spacer"></span>
      <button class="btn" type="button" id="funnelCancel">Batal</button>
      <button class="btn btn-primary" type="button" id="funnelSave">Simpan funnel</button>
    </div>`;
    const syncNames = () => {
      body.querySelectorAll("[data-funnel-name]").forEach((input) => {
        draft[Number(input.dataset.funnelName)].nama = input.value;
      });
    };
    body.querySelectorAll("[data-funnel-name]").forEach((input) => {
      input.oninput = () => { draft[Number(input.dataset.funnelName)].nama = input.value; };
    });
    body.querySelectorAll("[data-funnel-deal]").forEach((radio) => {
      radio.onchange = () => {
        syncNames();
        draft.forEach((st, i) => {
          st.isDeal = i === Number(radio.dataset.funnelDeal);
          if (st.isDeal) st.isLost = false;
        });
        renderEditor();
      };
    });
    body.querySelectorAll("[data-funnel-lost]").forEach((cb) => {
      cb.onchange = () => { draft[Number(cb.dataset.funnelLost)].isLost = cb.checked; };
    });
    const move = (i, dir) => {
      syncNames();
      const j = i + dir;
      if (j < 0 || j >= draft.length) return;
      [draft[i], draft[j]] = [draft[j], draft[i]];
      renderEditor();
    };
    body.querySelectorAll("[data-funnel-up]").forEach((b) =>
      b.onclick = () => move(Number(b.dataset.funnelUp), -1));
    body.querySelectorAll("[data-funnel-down]").forEach((b) =>
      b.onclick = () => move(Number(b.dataset.funnelDown), 1));
    body.querySelectorAll("[data-funnel-del]").forEach((b) => {
      b.onclick = () => {
        syncNames();
        const [gone] = draft.splice(Number(b.dataset.funnelDel), 1);
        if (gone.origName) {
          removed.push({ origName: gone.origName,
            moveTo: (draft[0] && draft[0].nama.trim()) || "" });
        }
        if (gone.isDeal && draft.length > 1) draft[draft.length - 1].isDeal = true;
        renderEditor();
      };
    });
    body.querySelectorAll("[data-funnel-moveto]").forEach((sel) => {
      sel.onchange = () => {
        const r = removed.find((x) => x.origName === sel.dataset.funnelMoveto);
        if (r) r.moveTo = sel.value;
      };
    });
    /* Seret untuk mengurutkan (selain tombol naik/turun). */
    body.querySelectorAll("[data-funnel-row]").forEach((row) => {
      row.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("text/plain", row.dataset.funnelRow);
        e.dataTransfer.effectAllowed = "move";
      });
      row.addEventListener("dragover", (e) => { e.preventDefault(); row.classList.add("drag-over"); });
      row.addEventListener("dragleave", () => row.classList.remove("drag-over"));
      row.addEventListener("drop", (e) => {
        e.preventDefault();
        syncNames();
        const from = Number(e.dataTransfer.getData("text/plain"));
        const to = Number(row.dataset.funnelRow);
        if (isNaN(from) || from === to) { renderEditor(); return; }
        const [item] = draft.splice(from, 1);
        draft.splice(to, 0, item);
        renderEditor();
      });
    });
    document.getElementById("funnelAdd").onclick = () => {
      syncNames();
      draft.push({ id: "tahap-" + Date.now().toString(36), nama: "Tahap baru",
        isDeal: false, isLost: false, origName: null });
      renderEditor();
      const inputs = body.querySelectorAll("[data-funnel-name]");
      const last = inputs[inputs.length - 1];
      if (last) { last.focus(); last.select(); }
    };
    document.getElementById("funnelCancel").onclick = closeDetail;
    document.getElementById("funnelSave").onclick = async () => {
      syncNames();
      body.querySelectorAll("[data-funnel-moveto]").forEach((sel) => {
        const r = removed.find((x) => x.origName === sel.dataset.funnelMoveto);
        if (r) r.moveTo = sel.value;
      });
      const moves = {};
      for (const r of removed) moves[r.origName] = r.moveTo;
      const result = applyFunnelStages(draft, moves);
      if (!result.ok) { showNotice(result.error, true); return; }
      closeDetail();
      render();
      await Promise.all([syncStages(), syncLeads(result.changedLeads)]);
      showNotice("Funnel diperbarui: " + STATUSES.length + " tahap (" +
        STATUSES.join(" → ") + ").");
    };
  };
  renderEditor();
  openModal();
}

/* Tombol WhatsApp per baris di CRM mode Daftar: membuka wa.me dengan
   template pertama terisi placeholder (sama seperti kirim dari tab
   WhatsApp di detail), riwayat tercatat dan status Belum dihubungi
   menjadi Dihubungi. Nonaktif (dengan penjelasan saat diklik) bila
   preferensi "Jangan dihubungi" atau nomor bukan HP valid. Bila belum
   ada template, membuka tab WhatsApp di detail prospek. */
function crmWaButton(lead) {
  const jangan = isJanganDihubungi(lead);
  const valid = isValidMobilePhone(lead.telepon);
  const off = jangan || !valid;
  const title = jangan
    ? lead.nama + " berpreferensi jangan dihubungi"
    : !valid
      ? "Nomor " + lead.nama + " bukan nomor HP valid"
      : "Kirim WhatsApp ke " + lead.nama + " (template pertama)";
  return `<button type="button" class="btn btn-sm crm-wa-btn${off ? " is-disabled" : ""}"
    data-crm-wa="${esc(lead.id)}" title="${esc(title)}"
    aria-label="${esc(title)}"${off ? ' aria-disabled="true"' : ""}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
    WA</button>`;
}

function sendCrmWhatsApp(lead) {
  if (isJanganDihubungi(lead)) {
    showNotice(lead.nama + " berpreferensi jangan dihubungi. Hormati permintaan tersebut.", true);
    return;
  }
  if (!isValidMobilePhone(lead.telepon)) {
    showNotice("Nomor " + lead.nama + " bukan nomor HP valid, WhatsApp tidak dibuka.", true);
    return;
  }
  const tpl = state.templates[0] || null;
  const message = tpl ? fillTemplate(tpl.isi, lead).trim() : "";
  if (!message) {
    // Belum ada template: arahkan ke tab WhatsApp detail untuk menulis pesan.
    openDetail(lead.id, "crm");
    detailTab = "whatsapp";
    render();
    showNotice("Belum ada template pesan — tulis pesan untuk " + lead.nama + " di sini, atau buat template di menu Template.");
    return;
  }
  const opened = window.open("https://wa.me/" + waNumber(lead.telepon) +
    "?text=" + encodeURIComponent(message), "_blank", "noopener");
  if (!opened) {
    showNotice("Popup WhatsApp diblokir browser. Izinkan popup untuk situs ini, lalu coba lagi.", true);
    return;
  }
  markLeadContacted(lead,
    'Pesan WhatsApp template "' + tpl.nama + '" dibuka untuk dikirim dari daftar CRM.');
  render();
  showNotice("WhatsApp dibuka untuk " + lead.nama + "; riwayat tercatat, status: " + lead.status + ".");
}

function crmList(crm) {
  const q = crmFilter.q.trim().toLowerCase();
  const list = crm.filter((l) => {
    if (crmFilter.dueOnly) { if (!followupDue(l)) return false; }
    else if (crmFilter.status && l.status !== crmFilter.status) return false;
    if (q && !(l.nama + " " + l.telepon + " " + l.catatan + " " +
      (l.usernameSosmed || "") + " " + (l.sumberKontak || "")).toLowerCase().includes(q)) return false;
    return true;
  }).sort((a, b) => b.skor - a.skor);
  const dueCount = crm.filter(followupDue).length;
  const chips = [["", "Semua", crm.length], ["__due", "Follow-up hari ini", dueCount],
    ...STATUSES.map((s) => [s, s, crm.filter((l) => l.status === s).length])];
  const activeChip = crmFilter.dueOnly ? "__due" : crmFilter.status;
  return `
  <div class="card crm-list-card">
    <form class="crm-search" id="crmSearchForm">
      <span class="crm-search-field">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
        <input id="crmQ" type="search" placeholder="Cari nama bisnis, nomor, atau catatan"
          value="${esc(crmFilter.q)}" aria-label="Cari nama bisnis, nomor, atau catatan">
      </span>
      <button class="btn" type="submit">Cari</button>
    </form>
    <div class="crm-chips">${chips.map(([v, t, n]) => {
      const dot = v === "__due" ? "#d97706" : v ? stageAccent(v)[0] : "";
      return `<button type="button" data-crm-chip="${esc(v)}" aria-pressed="${activeChip === v}"
        class="crm-chip${activeChip === v ? " active" : ""}">${dot
          ? `<span class="crm-chip-dot" style="background:${dot}" aria-hidden="true"></span>` : ""}${esc(t)}
        <span class="crm-chip-count${v === "__due" ? " amber" : ""}">${n}</span></button>`;
    }).join("")}
    </div>
    <div class="table-wrap crm-table-wrap"><table class="crm-table">
      <thead><tr><th class="col-no">No.</th><th>Prospek</th><th>Status</th><th>Follow-up</th><th class="crm-th-aksi">Aksi</th></tr></thead>
      <tbody>${list.map((l, i) => {
        const [stageColor, stageSoft] = stageAccent(l.status);
        const fu = nearestFollowup(l);
        return `<tr>
        <td class="col-no">${i + 1}</td>
        <td class="crm-lead-cell"><span class="crm-lead-name" title="${esc(l.nama)}">${esc(l.nama)}</span>
          <div class="sub">${esc(l.telepon)}</div></td>
        <td><span class="crm-status-wrap" style="--stage:${stageColor};--stage-soft:${stageSoft}">
          <span class="crm-status-dot" aria-hidden="true"></span>
          <select class="crm-status-select" data-status-select="${esc(l.id)}" aria-label="Status ${esc(l.nama)}">
          ${STATUSES.map((s) => `<option value="${esc(s)}" ${s === l.status ? "selected" : ""}>${esc(s)}</option>`).join("")}
        </select></span></td>
        <td>${fu
          ? `<span class="crm-followup${followupDue(l) ? " is-due" : ""}">${esc(fmtFollowupWhen(fu))}</span>` +
            (fu.tindakan
              ? '<div class="sub crm-followup-note">' + esc(fu.tindakan) + "</div>" : "")
          : '<span class="crm-followup-none">—</span>'}</td>
        <td><div class="row-actions crm-row-actions">
          <button class="btn btn-sm crm-detail-btn" data-action="detail" data-id="${esc(l.id)}">Detail</button>
          ${crmWaButton(l)}
          <button class="crm-remove-btn" type="button" data-crm-remove="${esc(l.id)}"
            title="Keluarkan ${esc(l.nama)} dari CRM" aria-label="Keluarkan ${esc(l.nama)} dari CRM">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
            Hapus</button>
        </div></td></tr>`;
      }).join("") ||
        '<tr><td colspan="5" class="empty">Tidak ada prospek yang cocok.</td></tr>'}
      </tbody></table></div>
  </div>`;
}

function bindCRM() {
  const projectSelect = document.getElementById("crmProjectSelect");
  if (projectSelect) projectSelect.onchange = () => {
    crmFilter.projectId = projectSelect.value;
    render();
  };
  const broadcastBtn = document.getElementById("crmBroadcastBtn");
  if (broadcastBtn) broadcastBtn.onclick = () => openBroadcast(crmFilter.projectId);
  const funnelBtn = document.getElementById("crmFunnelBtn");
  if (funnelBtn) funnelBtn.onclick = openFunnelEditor;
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
  document.querySelectorAll("[data-crm-remove]").forEach((b) => {
    b.onclick = () => openCRMRemoveConfirm(b.dataset.crmRemove);
  });
  document.querySelectorAll("[data-crm-wa]").forEach((b) => {
    b.onclick = () => {
      const lead = leadById(b.dataset.crmWa);
      if (lead) sendCrmWhatsApp(lead);
    };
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
      Prospeknya <strong>tidak dihapus</strong> — akan kembali tampil di tab Prospek
      beserta catatan dan riwayatnya, dan bisa dipindahkan lagi ke CRM kapan saja.</p>
    <div class="modal-actions">
      <button class="btn btn-danger" type="button" id="crmRemoveConfirm">Ya, keluarkan dari CRM</button>
      <button class="btn" type="button" id="crmRemoveCancel">Batal</button>
    </div>`;
  openModal("sm");
  document.getElementById("crmRemoveCancel").onclick = closeDetail;
  document.getElementById("crmRemoveConfirm").onclick = () => {
    lead.inCRM = false;
    saveState(); syncLead(lead);
    closeDetail(); render();
    showNotice(lead.nama + " dikeluarkan dari CRM dan kembali ke tab Prospek.");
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
    if (isJanganDihubungi(lead)) { excluded.jangan++; continue; }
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
      <span>Ubah status prospek <strong>${esc(firstStageName())}</strong> menjadi <strong>${esc(secondStageName())}</strong>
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
    if (s.updateStatus && lead.status === firstStageName()) lead.status = secondStageName();
    lead.maxStatusRank = Math.max(Number(lead.maxStatusRank) || 0, 1, progressRank(lead.status));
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
          first_stage: firstStageName(),
          next_stage: secondStageName(),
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
let aktivitasFilter = "semua";
function isRepeatOrderFollowup(f) {
  return /^penawaran ulang\b/i.test(String((f && f.tindakan) || "").trim());
}
function fmtAktivitasWhen(f) {
  const date = followupDateStr(f);
  if (!date) return "—";
  const d = new Date(date + "T00:00:00");
  const weekday = isNaN(d) ? "" :
    d.toLocaleDateString("id-ID", { weekday: "long" }) + ", ";
  const time = String(f.jadwal || "").slice(11, 16);
  return weekday + fmtDate(date) +
    (time && !f.legacy ? " · " + time + " WIB" : "");
}
function viewAktivitas() {
  const scheduled = pendingFollowups();
  const today = todayStr();
  const isToday = (x) => followupDateStr(x.followup) === today;
  const isOverdue = (x) => followupDateStr(x.followup) < today;
  const isUpcoming = (x) => followupDateStr(x.followup) > today;
  const isRepeat = (x) => isRepeatOrderFollowup(x.followup);
  const chips = [
    ["semua", "Semua", scheduled.length, ""],
    ["hari-ini", "Hari ini", scheduled.filter(isToday).length, " amber"],
    ["terlambat", "Terlambat", scheduled.filter(isOverdue).length, " red"],
    ["mendatang", "Mendatang", scheduled.filter(isUpcoming).length, ""],
    ["repeat-order", "Repeat order", scheduled.filter(isRepeat).length, ""],
  ];
  if (!chips.some(([v]) => v === aktivitasFilter)) aktivitasFilter = "semua";
  const filtered = scheduled.filter((x) =>
    aktivitasFilter === "hari-ini" ? isToday(x) :
    aktivitasFilter === "terlambat" ? isOverdue(x) :
    aktivitasFilter === "mendatang" ? isUpcoming(x) :
    aktivitasFilter === "repeat-order" ? isRepeat(x) : true);
  const header = `<div class="aktivitas-head">
      <div>
        <p class="page-eyebrow">Tindak lanjut</p>
        <h2 class="aktivitas-title">Aktivitas</h2>
        <p class="aktivitas-sub">Daftar follow-up dan repeat order yang perlu Anda kerjakan. Tandai selesai setelah menghubungi prospek.</p>
      </div>
      <button class="btn btn-primary aktivitas-buka-crm" type="button"
        data-aktivitas-goto="crm">Buka CRM</button>
    </div>
    <div class="crm-chips aktivitas-chips">${chips.map(([v, t, n, cls]) =>
      `<button type="button" data-aktivitas-filter="${v}"
        aria-pressed="${aktivitasFilter === v}"
        class="crm-chip${aktivitasFilter === v ? " active" : ""}">${t}
        <span class="crm-chip-count${cls}">${n}</span></button>`).join("")}
    </div>`;
  const emptyMessages = {
    "semua": ["Tidak ada aktivitas terjadwal",
      "Jadwalkan follow-up dari detail prospek agar muncul di sini sebagai pengingat."],
    "hari-ini": ["Tidak ada aktivitas hari ini",
      "Tidak ada follow-up atau repeat order yang jatuh tempo hari ini."],
    "terlambat": ["Tidak ada aktivitas terlambat",
      "Semua jadwal sudah dikerjakan tepat waktu."],
    "mendatang": ["Tidak ada aktivitas mendatang",
      "Belum ada follow-up atau repeat order yang dijadwalkan untuk hari berikutnya."],
    "repeat-order": ["Tidak ada repeat order terjadwal",
      "Pengingat penawaran ulang dari pencatatan pembelian akan muncul di sini."],
  };
  const body = filtered.length ? filtered.map(({ followup: f, lead: l }) => {
    const date = followupDateStr(f);
    const state = date < today ? ["Terlambat", "overdue"] :
      date === today ? ["Hari ini", "today"] : ["Terjadwal", "scheduled"];
    const repeat = isRepeatOrderFollowup(f);
    const title = repeat
      ? String(f.tindakan).replace(/^penawaran ulang\s*:\s*/i, "").trim() || "Penawaran ulang"
      : (f.tindakan || "Follow-up");
    const proyek = l.projectId ? projectName(l.projectId) : "Tanpa proyek";
    return `<div class="activity">
      <div class="grow">
        <div class="activity-badges">
          <span class="activity-badge ${state[1]}">${state[0]}</span>
          <span class="activity-badge type">${repeat ? "Repeat order" : "Follow-up"}</span>
        </div>
        <h3 class="activity-title">${esc(title)}</h3>
        <div class="activity-meta">${esc(fmtAktivitasWhen(f))} ·
          <button type="button" class="activity-lead" data-action="detail"
            data-id="${esc(l.id)}" title="Buka detail ${esc(l.nama)}">${esc(l.nama)}</button>
          <span>(${esc(proyek)})</span></div>
      </div>
      <button class="btn activity-done" type="button" data-action="done-followup"
        data-id="${esc(f.id)}" data-lead-id="${esc(l.id)}">Tandai selesai</button>
    </div>`;
  }).join("") : emptyState(...emptyMessages[aktivitasFilter]);
  return header + body;
}
function bindAktivitas() {
  document.querySelectorAll("[data-aktivitas-filter]").forEach((b) => {
    b.onclick = () => { aktivitasFilter = b.dataset.aktivitasFilter; render(); };
  });
  document.querySelectorAll("[data-aktivitas-goto]").forEach((b) => {
    b.onclick = () => { currentView = b.dataset.aktivitasGoto; render(); };
  });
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

function templateNameTaken(nama, exceptId) {
  const key = String(nama || "").trim().toLowerCase();
  return state.templates.some((t) =>
    String(t.id) !== String(exceptId || "") && t.nama.trim().toLowerCase() === key);
}

function viewTemplate() {
  const header = `<div class="template-head">
    <p class="hint">Variabel yang tersedia: <code>{{nama_bisnis}}</code>
      <code>{{nama_projek}}</code> <code>{{kota}}</code> <code>{{kategori}}</code> — terisi otomatis saat mengirim.
      Template dipakai di detail prospek dan popup Broadcast WhatsApp.</p>
    <button class="btn btn-primary" type="button" id="tambahTemplateBtn">+ Tambah template</button>
  </div>`;
  if (!state.templates.length) {
    return header + emptyState("Belum ada template",
      "Buat template pesan WhatsApp pertama Anda dengan tombol Tambah template.",
      '<div class="empty-actions"><button class="btn btn-primary" type="button" ' +
      'data-action="add-template">+ Tambah template</button></div>');
  }
  return header + `<div class="grid grid-2">${state.templates.map((t) => `
    <div class="card template-card">
      <label for="tpl-nama-${esc(t.id)}">Nama template</label>
      <input id="tpl-nama-${esc(t.id)}" value="${esc(t.nama)}">
      <label for="tpl-isi-${esc(t.id)}" style="margin-top:.7rem">Isi pesan</label>
      <textarea id="tpl-isi-${esc(t.id)}">${esc(t.isi)}</textarea>
      <div class="modal-actions template-card-actions">
        <button class="btn btn-primary" type="button" data-action="save-template" data-id="${esc(t.id)}">Simpan Template</button>
        <button class="btn btn-danger-outline" type="button" data-action="delete-template" data-id="${esc(t.id)}"
          title="Hapus template ${esc(t.nama)}">Hapus</button>
      </div>
    </div>`).join("")}</div>`;
}

/* Modal tambah template: nama + isi, validasi wajib & nama unik. */
function openTemplateCreate() {
  document.getElementById("modalTitle").textContent = "Tambah Template";
  document.getElementById("modalBody").innerHTML = `
    <form id="templateCreateForm">
      <label for="newTplNama">Nama template</label>
      <input id="newTplNama" placeholder="Contoh: Promo bulan ini" autocomplete="off">
      <label for="newTplIsi" style="margin-top:.8rem">Isi pesan</label>
      <textarea id="newTplIsi" rows="8"
        placeholder="Halo tim {{nama_bisnis}}, ..."></textarea>
      <p class="hint">Variabel yang tersedia: <code>{{nama_bisnis}}</code>
        <code>{{nama_projek}}</code> <code>{{kota}}</code> <code>{{kategori}}</code> —
        terisi otomatis untuk setiap prospek saat mengirim.</p>
      <div class="modal-actions">
        <button class="btn btn-primary" type="submit">Simpan Template</button>
        <button class="btn" type="button" id="templateCreateCancel">Batal</button>
      </div>
    </form>`;
  openModal();
  const namaEl = document.getElementById("newTplNama");
  const isiEl = document.getElementById("newTplIsi");
  namaEl.focus();
  document.getElementById("templateCreateCancel").onclick = closeDetail;
  document.getElementById("templateCreateForm").onsubmit = async (e) => {
    e.preventDefault();
    const nama = namaEl.value.trim();
    const isi = isiEl.value;
    if (!nama || !isi.trim()) {
      showNotice("Nama dan isi template tidak boleh kosong.", true);
      (nama ? isiEl : namaEl).focus();
      return;
    }
    if (templateNameTaken(nama)) {
      showNotice('Nama template "' + nama + '" sudah dipakai. Pakai nama yang berbeda.', true);
      namaEl.focus();
      return;
    }
    const tpl = {
      id: "tpl-" + Date.now().toString(36) +
        Math.random().toString(36).slice(2, 8),
      nama, isi,
    };
    state.templates.push(tpl);
    state.templatesSeeded = true;
    saveState();
    closeDetail();
    render();
    await syncTemplate(tpl);
    showNotice('Template "' + nama + '" ditambahkan.');
  };
}

function bindTemplate() {
  const tambah = document.getElementById("tambahTemplateBtn");
  if (tambah) tambah.onclick = openTemplateCreate;
  document.querySelectorAll('[data-action="add-template"]').forEach((b) => {
    b.onclick = openTemplateCreate;
  });
  document.querySelectorAll('[data-action="save-template"]').forEach((b) => {
    b.onclick = () => {
      const tpl = state.templates.find((t) => String(t.id) === String(b.dataset.id));
      if (!tpl) return;
      const namaEl = document.getElementById("tpl-nama-" + tpl.id);
      const isiEl = document.getElementById("tpl-isi-" + tpl.id);
      const nama = namaEl.value.trim();
      const isi = isiEl.value;
      if (!nama || !isi.trim()) {
        showNotice("Nama dan isi template tidak boleh kosong.", true);
        (nama ? isiEl : namaEl).focus();
        return;
      }
      if (templateNameTaken(nama, tpl.id)) {
        showNotice('Nama template "' + nama + '" sudah dipakai. Pakai nama yang berbeda.', true);
        namaEl.focus();
        return;
      }
      if (tpl.nama === nama && tpl.isi === isi) {
        showNotice("Tidak ada perubahan template.");
        return;
      }
      tpl.nama = nama;
      tpl.isi = isi;
      state.templatesSeeded = true;
      saveState();
      syncTemplate(tpl);
      render();
      showNotice('Template "' + nama + '" disimpan.');
    };
  });
  document.querySelectorAll('[data-action="delete-template"]').forEach((b) => {
    b.onclick = async () => {
      const tpl = state.templates.find((t) => String(t.id) === String(b.dataset.id));
      if (!tpl) return;
      /* Konfirmasi dua langkah di tombol, sama seperti hapus proyek. */
      if (b.dataset.confirmDelete !== "1") {
        b.dataset.confirmDelete = "1";
        const original = b.textContent;
        b.classList.add("confirming");
        b.textContent = "Yakin hapus?";
        setTimeout(() => {
          if (b.isConnected) {
            delete b.dataset.confirmDelete;
            b.classList.remove("confirming");
            b.textContent = original;
          }
        }, 6000);
        return;
      }
      state.templates = state.templates.filter((t) => String(t.id) !== String(tpl.id));
      state.templatesSeeded = true;
      if (detailWaDraft && detailWaDraft.templateId === tpl.id) detailWaDraft = null;
      saveState();
      render();
      await deleteRemoteTemplate(tpl.id);
      showNotice('Template "' + tpl.nama + '" dihapus.');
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
    Math.max(Number(l.maxStatusRank) || 0, progressRank(l.status),
      l.riwayat && l.riwayat.length ? 1 : 0) >= rank).length;
  /* Funnel laporan mengikuti tahapan akun: tiap tahap progres
     (bukan tahap pertama/gagal) dihitung dari rank terjauh. */
  const funnel = [["Masuk CRM", crm.length],
    ...stageList().map((st, i) => [st, i])
      .filter(([st, i]) => i >= 1 && !st.isLost)
      .map(([st, i]) => [st.isDeal ? st.nama + " / closing" : st.nama, reachedRank(i)])];
  const closingCount = reachedRank(STATUSES.indexOf(dealStageName()));
  const totalDeal = crm.filter((l) => isDealStage(l.status))
    .reduce((s, l) => s + (Number(l.nilaiDeal) || 0), 0);
  const wilayahValues = uniqueSorted(state.leads.map((l) => l.wilayah));
  if (state.leads.some((l) => !l.wilayah)) wilayahValues.push("");
  const wilayahRows = wilayahValues.map((w) => {
    const all = state.leads.filter((l) => (l.wilayah || "") === w);
    const inCrm = all.filter((l) => l.inCRM);
    const deals = inCrm.filter((l) => isDealStage(l.status));
    return `<tr><td><strong>${esc(w || "(Tanpa wilayah)")}</strong></td><td>${all.length}</td><td>${inCrm.length}</td>
      <td>${inCrm.filter((l) => Math.max(Number(l.maxStatusRank) || 0, progressRank(l.status)) >= 1).length}</td>
      <td>${deals.length}</td>
      <td>${esc(fmtRupiah(deals.reduce((s, l) => s + (Number(l.nilaiDeal) || 0), 0)))}</td></tr>`;
  }).join("");
  const proyekRows = projectReportRows().map((r) =>
    `<tr><td><strong>${esc(r.nama)}</strong></td><td>${r.prospek}</td>
      <td>${r.masukCRM}</td><td>${r.dihubungi}</td>
      <td>${r.closing}</td><td>${esc(fmtRupiah(r.nilaiDeal))}</td></tr>`).join("");
  return `
  <div class="grid grid-stats section-gap">
    <div class="card"><div class="stat-label">Prospek CRM</div><div class="stat-num">${crm.length}</div>
      <div class="stat-sub">dari ${state.leads.length} lead hasil pencarian</div></div>
    <div class="card"><div class="stat-label">Sudah Dihubungi</div><div class="stat-num">${funnel[1][1]}</div>
      <div class="stat-sub">${crm.length ? Math.round((funnel[1][1] / crm.length) * 100) : 0}% dari prospek CRM</div></div>
    <div class="card"><div class="stat-label">Closing</div><div class="stat-num">${closingCount}</div>
      <div class="stat-sub">Konversi ${crm.length ? ((closingCount / crm.length) * 100).toFixed(1) : 0}%</div></div>
    <div class="card"><div class="stat-label">Pendapatan Tercatat</div><div class="stat-num stat-num-money">${esc(fmtRupiah(totalDeal))}</div>
      <div class="stat-sub">dari ${closingCount} transaksi deal</div></div>
  </div>
  <div class="card section-gap"><h2>Alur Prospek</h2>
    <p class="hint">Berapa banyak prospek CRM yang sampai ke setiap tahap.</p>
    ${barRows(funnel, crm.length)}</div>
  <h2 class="section-heading">Hasil per Proyek</h2>
  <div class="table-wrap section-gap"><table>
    <thead><tr><th>Proyek</th><th>Prospek</th><th>Masuk CRM</th><th>Dihubungi</th><th>Closing</th><th>Nilai Deal</th></tr></thead>
    <tbody>${proyekRows || '<tr><td colspan="6" class="empty">Belum ada proyek atau lead.</td></tr>'}</tbody></table></div>
  <h2 class="section-heading">Hasil per Wilayah</h2>
  <div class="table-wrap"><table>
    <thead><tr><th>Wilayah</th><th>Lead</th><th>Masuk CRM</th><th>Dihubungi</th><th>Closing</th><th>Nilai Deal</th></tr></thead>
    <tbody>${wilayahRows}</tbody></table></div>`;
}

/* ---------- Detail prospek (halaman penuh ala referensi, 2026-12-22) ----------
   Klik Detail di CRM/Prospek/Aktivitas membuka halaman detail, bukan
   modal: profil bisnis di kiri, tab Tindak lanjut / WhatsApp /
   Pembelian / Riwayat / Lampiran di kanan. Hash #detail/<id>/<tab>
   agar refresh dan tombol back browser tetap bekerja. */
const DETAIL_TABS = [
  ["tindak", "Tindak lanjut"],
  ["whatsapp", "WhatsApp"],
  ["pembelian", "Pembelian"],
  ["riwayat", "Riwayat"],
  ["lampiran", "Lampiran"],
];
let detailReturnView = "crm";
let detailTab = "tindak";
let detailDraft = null;      // isian form Tindak lanjut yang belum disimpan
let detailWaDraft = null;    // template + pesan WhatsApp yang sedang disunting
let detailBusy = false;      // upload/hapus lampiran sedang berjalan

function openDetail(id, returnView) {
  const lead = leadById(id);
  if (!lead) return;
  if (detailLeadId !== String(id)) {
    detailDraft = null;
    detailWaDraft = null;
    detailTab = "tindak";
  }
  detailLeadId = String(id);
  detailReturnView = ["crm", "prospek", "aktivitas"].includes(returnView)
    ? returnView : (["crm", "prospek", "aktivitas"].includes(currentView) ? currentView : "crm");
  currentView = "detail";
  render();
  if (typeof window !== "undefined" && window.scrollTo) window.scrollTo(0, 0);
}
function closeDetailPage() {
  detailLeadId = null;
  detailDraft = null;
  detailWaDraft = null;
  currentView = detailReturnView || "crm";
  render();
}
function detailBackLabel() {
  return detailReturnView === "aktivitas"
    ? "← Kembali ke aktivitas" : "← Kembali ke daftar prospek";
}
function detailStatusLabel(lead) {
  return lead.inCRM ? lead.status : "Belum masuk CRM";
}
function captureDetailDraft() {
  const statusEl = document.getElementById("dStatus");
  if (!statusEl || !detailLeadId) return;
  detailDraft = {
    leadId: detailLeadId,
    status: statusEl.value,
    nilaiDeal: document.getElementById("dNilaiDeal").value,
    catatan: document.getElementById("dCatatan").value,
    projectId: document.getElementById("dProyek").value,
  };
}
function detailDraftFor(lead) {
  if (detailDraft && detailDraft.leadId === lead.id) return detailDraft;
  return {
    leadId: lead.id,
    status: lead.inCRM ? lead.status : "__belum",
    nilaiDeal: Number(lead.nilaiDeal) || 0,
    catatan: lead.catatan || "",
    projectId: lead.projectId || "",
  };
}
function applyDetailDraft(lead, draft) {
  const previousStatus = lead.inCRM ? lead.status : "";
  if (draft.status === "__belum") {
    lead.inCRM = false;
  } else {
    lead.inCRM = true;
    lead.status = draft.status;
    lead.maxStatusRank = Math.max(Number(lead.maxStatusRank) || 0,
      progressRank(draft.status));
  }
  const nextStatus = lead.inCRM ? lead.status : "";
  if (previousStatus !== nextStatus) {
    lead.riwayat = lead.riwayat || [];
    lead.riwayat.push({
      tanggal: new Date().toISOString(),
      catatan: !nextStatus
        ? "Dikeluarkan dari CRM (sebelumnya " + previousStatus + ")."
        : previousStatus
          ? "Status CRM berubah dari " + previousStatus + " menjadi " + nextStatus + "."
          : "Masuk CRM dengan status " + nextStatus + ".",
    });
  }
  lead.projectId = draft.projectId || "";
  lead.nilaiDeal = Math.max(0, Number(draft.nilaiDeal) || 0);
  lead.catatan = String(draft.catatan || "");
  detailDraft = null;
  saveState();
  syncLead(lead);
}

function detailProfileRows(lead) {
  const rating = ratingNum(lead.rating);
  const rows = [
    ["Alamat lengkap", lead.alamat || "—"],
    ["Kategori bisnis", lead.kategori || "—"],
    ["Telepon / WhatsApp", null], // khusus: nomor + keterangan WA
    ...(lead.sumberKontak ? [["Sumber kontak", lead.sumberKontak]] : []),
    ...(lead.usernameSosmed ? [["Username / profil", null]] : []),
    ["Rating Google Maps", rating ? String(lead.rating).replace(".", ",") + " / 5" : "—"],
    ["Jumlah ulasan", lead.ulasan ? ulasanNum(lead.ulasan).toLocaleString("id-ID") + " ulasan" : "—"],
  ];
  return rows.map(([label, value]) => {
    let body;
    if (label === "Username / profil") {
      const url = profileUrl(lead);
      body = url
        ? '<a href="' + esc(url) + '" target="_blank" rel="noopener">' +
          esc(usernameDisplay(lead)) + " ↗</a>"
        : esc(usernameDisplay(lead));
    } else if (label === "Telepon / WhatsApp") {
      body = esc(lead.telepon || "—") +
        (waBadge(lead) ? '<span class="detail-wa-badge">' + waBadge(lead) + "</span>" : "") +
        (isJanganDihubungi(lead)
          ? '<span class="detail-profile-note">Preferensi: jangan dihubungi</span>' : "");
    } else {
      body = esc(value);
    }
    return '<div class="detail-profile-row"><dt>' + esc(label) + "</dt><dd>" + body + "</dd></div>";
  }).join("");
}

function detailLabelChips(lead) {
  const labels = String(lead.label || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!labels.length) return "";
  return '<div class="detail-label-chips">' +
    labels.map((l) => '<span class="pill detail-label-chip">' + esc(l) + "</span>").join("") +
    "</div>";
}

function viewDetailPicCard(lead) {
  const sub = lead.picNama
    ? "PIC: " + lead.picNama + (lead.picJabatan ? " · " + lead.picJabatan : "")
    : "Kelola kontak dan label prospek";
  return `<details class="card detail-pic-card" id="detailPicCard">
    <summary class="detail-pic-summary">
      <span class="detail-pic-summary-text">
        <span class="detail-pic-title">Kontak PIC &amp; label</span>
        <span class="detail-pic-sub">${esc(sub)}</span>
      </span>
    </summary>
    <form id="detailPicForm" class="detail-pic-form">
      <label for="dPicNama">Nama PIC</label>
      <input id="dPicNama" value="${esc(lead.picNama || "")}" autocomplete="name">
      <label for="dPicJabatan">Jabatan / peran</label>
      <input id="dPicJabatan" value="${esc(lead.picJabatan || "")}"
        placeholder="Pemilik / Purchasing">
      <label for="dPicTelepon">Nomor kontak PIC</label>
      <input id="dPicTelepon" value="${esc(lead.picTelepon || "")}" inputmode="tel"
        autocomplete="tel">
      <label for="dPicEmail">Email PIC</label>
      <input id="dPicEmail" type="email" value="${esc(lead.picEmail || "")}"
        autocomplete="email">
      <label for="dLabel">Label prospek</label>
      <input id="dLabel" value="${esc(lead.label || "")}"
        placeholder="mis. prioritas, interior, jakarta">
      <p class="hint">Pisahkan label dengan koma.</p>
      ${detailLabelChips(lead)}
      <button class="btn detail-full-btn" type="submit">Simpan kontak PIC</button>
    </form>
  </details>`;
}

function viewDetailTindak(lead) {
  const d = detailDraftFor(lead);
  const schedules = followupsForLead(lead.id);
  const scheduleRows = schedules.map((f) => {
    const date = followupDateStr(f);
    const today = todayStr();
    const cls = f.selesai ? "done" : date < today ? "overdue" : date === today ? "today" : "";
    const tag = f.selesai ? "Selesai" : date < today ? "Terlambat" : date === today ? "Hari ini" : "";
    return `<li class="detail-followup-item ${cls}">
      <div class="detail-followup-main">
        <strong>${esc(f.tindakan || "Follow-up")}</strong>
        <span class="detail-followup-when">${esc(fmtFollowupWhen(f))}${tag ? " · " + esc(tag) : ""}</span>
      </div>
      <div class="detail-followup-actions">
        <button class="btn btn-sm" type="button" data-followup-done="${esc(f.id)}"
          data-done="${f.selesai ? "0" : "1"}">${f.selesai ? "Batalkan selesai" : "Tandai selesai"}</button>
        <button class="crm-remove-btn" type="button" data-followup-delete="${esc(f.id)}"
          title="Hapus jadwal ${esc(f.tindakan || "follow-up")}">🗑 Hapus</button>
      </div>
    </li>`;
  }).join("");
  return `<div class="card detail-tab-card">
    <h3 class="detail-card-title">Status &amp; catatan</h3>
    <form id="detailTindakForm">
      <div class="detail-form-row">
        <div><label for="dStatus">Status prospek</label>
          <select id="dStatus">
            <option value="__belum" ${d.status === "__belum" ? "selected" : ""}>Belum masuk CRM</option>
            ${STATUSES.map((s) => `<option value="${esc(s)}" ${d.status === s ? "selected" : ""}>${esc(s)}</option>`).join("")}
          </select></div>
        <div><label for="dNilaiDeal">Nilai deal (Rupiah, opsional)</label>
          <input id="dNilaiDeal" type="number" min="0" step="1000" value="${esc(d.nilaiDeal)}"></div>
      </div>
      <label for="dCatatan">Catatan</label>
      <textarea id="dCatatan" rows="5" placeholder="Catat percakapan dan rencana tindak lanjut.">${esc(d.catatan)}</textarea>
      <div class="detail-form-row detail-proyek-row">
        <div><label for="dProyek">Proyek</label>
          <select id="dProyek">
            <option value="" ${!d.projectId ? "selected" : ""}>Tanpa proyek</option>
            ${state.projects.map((p) =>
              `<option value="${esc(p.id)}" ${d.projectId === p.id ? "selected" : ""}>${esc(projectDisplayName(p))}</option>`).join("")}
          </select></div>
      </div>
      <div class="detail-save-row">
        <button class="btn btn-primary detail-save-btn" id="dSave" type="submit">Simpan perubahan</button>
      </div>
    </form>
  </div>
  <div class="card detail-tab-card detail-stack-card">
    <h3 class="detail-card-title">Jadwal follow-up</h3>
    ${schedules.length
      ? `<ul class="detail-followup-list">${scheduleRows}</ul>`
      : '<p class="detail-followup-empty">Belum ada jadwal yang perlu dikerjakan.</p>'}
    <form id="detailFollowupForm" class="detail-followup-form">
      <h4 class="detail-sub-title">Tambah jadwal baru</h4>
      <div class="detail-form-row detail-followup-row">
        <div><label for="dFollowupTindakan">Tindakan berikutnya</label>
          <input id="dFollowupTindakan" placeholder="Kirim katalog / telepon purchasing" required></div>
        <div><label for="dFollowupJadwal">Tanggal &amp; jam (WIB)</label>
          <input id="dFollowupJadwal" type="datetime-local" required></div>
      </div>
      <div class="detail-save-row">
        <button class="btn btn-primary detail-save-btn" type="submit">Jadwalkan follow-up</button>
      </div>
      <p class="hint detail-followup-note">Pengingat tampil di dashboard dan menu Aktivitas. Tidak mengirim pesan otomatis.</p>
    </form>
  </div>
  <div class="card detail-tab-card detail-stack-card">
    <h3 class="detail-card-title">Preferensi kontak</h3>
    <form id="detailPreferensiForm">
      <label for="dPreferensi">Preferensi</label>
      <select id="dPreferensi">
        <option ${lead.preferensi === "Boleh dihubungi" ? "selected" : ""}>Boleh dihubungi</option>
        <option ${lead.preferensi === "Jangan dihubungi" ? "selected" : ""}>Jangan dihubungi</option>
      </select>
      <label for="dPreferensiAlasan" style="margin-top:.9rem">Alasan (opsional)</label>
      <input id="dPreferensiAlasan" value="${esc(lead.preferensiAlasan || "")}"
        placeholder="Contoh: pemilik meminta tidak dikontak">
      <p class="hint detail-preferensi-note">Penanda berlaku juga untuk prospek dengan nomor yang sama di proyek lain. Kontak akan dilewati dari broadcast dan tombol WhatsApp dinonaktifkan.</p>
      <button class="btn detail-full-btn" type="submit">Simpan preferensi kontak</button>
    </form>
  </div>`;
}

function detailWaState(lead) {
  if (detailWaDraft && detailWaDraft.leadId === lead.id) return detailWaDraft;
  const tpl = state.templates[0] || null;
  detailWaDraft = {
    leadId: lead.id,
    templateId: tpl ? tpl.id : "",
    message: tpl ? fillTemplate(tpl.isi, lead) : "",
  };
  return detailWaDraft;
}
let detailWaSending = false;
function viewDetailWhatsApp(lead) {
  const wa = detailWaState(lead);
  const jangan = isJanganDihubungi(lead);
  return `<div class="card detail-tab-card">
    <p class="detail-wa-meta"><span class="phone-num">${esc(lead.telepon || "—")}</span>
      ${waBadge(lead)}</p>
    ${jangan
      ? '<p class="notice error detail-inline-notice">Prospek ini menandai preferensi: jangan dihubungi. Hormati permintaan tersebut.</p>'
      : `<label for="dTemplate">Template pesan</label>
    <select id="dTemplate">${state.templates.map((t) =>
      `<option value="${esc(t.id)}" ${t.id === wa.templateId ? "selected" : ""}>${esc(t.nama)}</option>`).join("")}</select>
    <label for="dWaMessage" style="margin-top:.9rem">Pratinjau pesan</label>
    <textarea id="dWaMessage" rows="8">${esc(wa.message)}</textarea>
    <div class="detail-wa-actions">
      <button class="btn btn-primary detail-save-btn" id="dSendGateway" type="button"
        ${detailWaSending ? "disabled" : ""}>${detailWaSending ? "Mengirim…" : "Kirim melalui gateway"}</button>
      <button class="btn" id="dSendWa" type="button">Kirim via WhatsApp (wa.me)</button>
      <button class="btn" id="dMarkContacted" type="button"
        ${lead.inCRM && lead.status !== firstStageName() ? "disabled" : ""}>Tandai dihubungi</button>
    </div>
    <p class="hint detail-gateway-note">Pengirim gateway: nomor gateway WhatsApp yang terhubung.</p>
    <p class="hint detail-gateway-note">Pengiriman melalui gateway tidak otomatis mengubah status prospek. Perbarui status setelah menghubungi bisnis.</p>
    <p class="hint detail-gateway-note">Kirim via WhatsApp (wa.me) membuka WhatsApp dengan pesan terisi; riwayat langsung tercatat dan status menjadi ${esc(secondStageName())}, jadi pastikan pesan benar-benar kamu kirim di WhatsApp.</p>`}
  </div>`;
}

function viewDetailPembelian(lead) {
  const purchases = purchasesForLead(lead.id);
  const total = totalPembelian(lead.id);
  return `<div class="card detail-tab-card">
    <h3 class="detail-card-title">Pembelian &amp; repeat order</h3>
    ${purchases.length ? `<p class="detail-purchase-total">Total pembelian <strong>${esc(fmtRupiah(total))}</strong>
      · ${purchases.length} transaksi · terakhir ${esc(fmtDate(purchases[0].tanggal))}</p>
    <div class="table-wrap detail-table-wrap"><table class="detail-table">
      <thead><tr><th>Tanggal</th><th>Produk / jasa yang dibeli</th><th>Nilai</th><th>Catatan</th><th>Aksi</th></tr></thead>
      <tbody>${purchases.map((p) => `<tr>
        <td>${esc(fmtDate(p.tanggal))}</td>
        <td><strong>${esc(p.produk)}</strong></td>
        <td>${esc(fmtRupiah(p.nilai))}</td>
        <td>${esc(p.catatan || "—")}</td>
        <td><button class="crm-remove-btn" type="button" data-delete-purchase="${esc(p.id)}"
          title="Hapus catatan pembelian ${esc(p.produk)}">🗑 Hapus</button></td>
      </tr>`).join("")}</tbody></table></div>`
      : '<p class="hint detail-purchase-empty">Belum ada pembelian tercatat.</p>'}
    <form id="purchaseForm" class="detail-purchase-form">
      <label for="pProduk">Produk / jasa yang dibeli</label>
      <input id="pProduk" placeholder="mis. Paket layanan" required>
      <div class="detail-form-row" style="margin-top:1rem">
        <div><label for="pTanggal">Tanggal pembelian</label>
          <input id="pTanggal" type="date" value="${esc(todayStr())}" required></div>
        <div><label for="pNilai">Nilai pembelian (Rp)</label>
          <input id="pNilai" type="number" min="0" step="1000" placeholder="0" required></div>
      </div>
      <label for="pIngatkan">Ingatkan penawaran ulang (WIB, opsional)</label>
      <input id="pIngatkan" type="datetime-local">
      <label for="pCatatan" style="margin-top:.9rem">Catatan (opsional)</label>
      <input id="pCatatan" placeholder="mis. DP 50%, pelunasan setelah tayang">
      <p class="hint detail-purchase-note">Pembelian tercatat menjadikan prospek pelanggan dengan status Deal. Nilai pembelian dicatat terpisah dari estimasi nilai deal.</p>
      <div class="detail-save-row">
        <button class="btn btn-primary detail-save-btn" type="submit">Catat pembelian</button>
      </div>
    </form>
  </div>`;
}

function isGatewayRiwayat(r) {
  return /diterima gateway/i.test(String((r && r.catatan) || ""));
}
function detailRiwayatJudul(catatan) {
  const c = String(catatan || "");
  if (/^Masuk CRM/i.test(c)) return ["Ditambahkan ke CRM", "Prospek ditambahkan ke CRM dari proyek."];
  if (/^Dikeluarkan dari CRM/i.test(c)) return ["Dikeluarkan dari CRM", c];
  if (/^Status CRM berubah/i.test(c)) return ["Status berubah", c];
  if (/^Preferensi kontak/i.test(c)) return ["Preferensi kontak diubah", c];
  if (/WhatsApp/i.test(c)) return ["Pesan WhatsApp", c];
  if (/sudah dihubungi|ditandai/i.test(c)) return ["Ditandai dihubungi", c];
  return [c, ""];
}
function fmtRiwayatWhen(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) +
    " " + pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
}
function detailTimeline(lead) {
  const items = [];
  for (const r of lead.riwayat || []) {
    if (isGatewayRiwayat(r)) continue;
    const [judul, detail] = detailRiwayatJudul(r.catatan);
    items.push({ tanggal: r.tanggal || "", judul, detail });
  }
  for (const p of purchasesForLead(lead.id)) {
    items.push({
      tanggal: p.dibuatPada || (p.tanggal ? p.tanggal + "T00:00:00" : ""),
      judul: "Pembelian tercatat",
      detail: p.produk + " senilai " + fmtRupiah(p.nilai) +
        " pada " + fmtDate(p.tanggal) + (p.catatan ? " — " + p.catatan : ""),
    });
  }
  for (const a of attachmentsForLead(lead.id)) {
    items.push({
      tanggal: a.dibuatPada || "",
      judul: a.localOnly ? "Lampiran dicatat" : "Lampiran diunggah",
      detail: a.nama + (a.localOnly ? " (file belum terunggah)" : ""),
    });
  }
  for (const f of followupsForLead(lead.id)) {
    const jadwal = String(f.jadwal || "").slice(0, 19).replace("T", " ");
    items.push({
      tanggal: f.dibuatPada || f.jadwal || "",
      judul: f.selesai ? "Follow-up selesai" : "Follow-up dijadwalkan",
      detail: "Jadwal: " + (f.tindakan || "Follow-up") + (jadwal ? " - " + jadwal : ""),
    });
  }
  return items.filter((i) => i.judul)
    .sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)));
}
function gatewayTimeline(lead) {
  return (lead.riwayat || []).filter(isGatewayRiwayat)
    .map((r) => ({
      tanggal: r.tanggal || "",
      judul: /broadcast/i.test(r.catatan || "")
        ? "Broadcast diterima gateway" : "Pesan diterima gateway",
      detail: r.catatan || "",
    }))
    .sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)));
}
function detailTimelineHtml(items) {
  return `<ul class="detail-timeline">${items.map((i) => `<li>
    <strong>${esc(i.judul)}</strong>
    ${i.tanggal ? `<span class="detail-timeline-when">${esc(fmtRiwayatWhen(i.tanggal))}</span>` : ""}
    ${i.detail ? `<span class="detail-timeline-detail">${esc(i.detail)}</span>` : ""}
  </li>`).join("")}</ul>`;
}
function viewDetailRiwayat(lead) {
  const items = detailTimeline(lead);
  const gateway = gatewayTimeline(lead);
  return `<div class="card detail-tab-card">
    <h3 class="detail-card-title">Riwayat aktivitas</h3>
    ${items.length ? detailTimelineHtml(items)
      : '<p class="hint">Belum ada riwayat aktivitas untuk prospek ini. Perubahan status, pesan WhatsApp, pembelian, dan lampiran akan tercatat di sini.</p>'}
  </div>
  <div class="card detail-tab-card detail-stack-card">
    <h3 class="detail-card-title">Riwayat pengiriman WhatsApp</h3>
    ${gateway.length ? detailTimelineHtml(gateway)
      : '<p class="detail-followup-empty">Belum ada pengiriman melalui gateway.</p>'}
  </div>`;
}

function viewDetailLampiran(lead) {
  const attachments = attachmentsForLead(lead.id);
  const full = attachments.length >= ATTACHMENT_MAX_PER_LEAD;
  return `<div class="card detail-tab-card">
    <h3 class="detail-card-title">Lampiran prospek</h3>
    ${attachments.length ? `<div class="table-wrap detail-table-wrap"><table class="detail-table">
      <thead><tr><th>Nama file</th><th>Ukuran</th><th>Tanggal</th><th>Aksi</th></tr></thead>
      <tbody>${attachments.map((a) => `<tr>
        <td><strong>${esc(a.nama)}</strong>
          ${a.localOnly ? '<div class="sub">File belum terunggah — unggah ulang file-nya</div>' : ""}</td>
        <td>${esc(fmtFileSize(a.ukuran))}</td>
        <td>${a.dibuatPada ? esc(fmtDate(String(a.dibuatPada).slice(0, 10))) : "—"}</td>
        <td><div class="row-actions">
          ${a.storagePath
            ? `<button class="btn btn-sm" type="button" data-download-attachment="${esc(a.id)}">Unduh</button>`
            : '<span class="hint">Tidak ada file</span>'}
          <button class="crm-remove-btn" type="button" data-delete-attachment="${esc(a.id)}"
            title="Hapus lampiran ${esc(a.nama)}" ${detailBusy ? "disabled" : ""}>🗑 Hapus</button>
        </div></td>
      </tr>`).join("")}</tbody></table></div>`
      : '<p class="hint detail-lampiran-empty">Belum ada lampiran. Simpan katalog, penawaran, atau dokumen untuk prospek ini.</p>'}
    <form id="attachmentForm" class="detail-attachment-form">
      <label for="aFile">Pilih lampiran</label>
      <input id="aFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
        aria-label="Pilih lampiran" ${full ? "disabled" : ""}>
      <p class="hint detail-lampiran-note">Maksimal 5 MB per file dan 20 file per prospek. Lampiran hanya tersedia untuk akun Anda dan tidak otomatis dikirim melalui WhatsApp.</p>
      ${full ? '<p class="hint">Batas 20 file tercapai. Hapus lampiran lama untuk mengunggah yang baru.</p>' : ""}
      <button class="btn btn-primary detail-full-btn detail-upload-btn" id="aUpload" type="submit"
        ${detailBusy || full ? "disabled" : ""}>${detailBusy ? "Mengunggah…" : "Unggah lampiran"}</button>
    </form>
  </div>`;
}

function viewDetail() {
  const lead = detailLeadId ? leadById(detailLeadId) : null;
  if (!lead) {
    return `<button type="button" class="crm-back" id="detailBackBtn">${esc(detailBackLabel())}</button>` +
      emptyState("Prospek tidak ditemukan",
        "Prospek ini mungkin sudah dihapus. Kembali ke daftar untuk memilih prospek lain.");
  }
  const subtitle = [lead.projectId ? projectName(lead.projectId) : "Tanpa proyek",
    lead.kategori].filter(Boolean).join(" · ");
  const tabBody = detailTab === "whatsapp" ? viewDetailWhatsApp(lead)
    : detailTab === "pembelian" ? viewDetailPembelian(lead)
    : detailTab === "riwayat" ? viewDetailRiwayat(lead)
    : detailTab === "lampiran" ? viewDetailLampiran(lead)
    : viewDetailTindak(lead);
  return `
  <button type="button" class="crm-back" id="detailBackBtn">${esc(detailBackLabel())}</button>
  <div class="detail-head">
    <div class="detail-head-text">
      <p class="page-eyebrow">Detail Prospek</p>
      <h2 class="crm-title">${esc(lead.nama)}</h2>
      <p class="crm-subtitle">${esc(subtitle)}</p>
    </div>
    <span class="pill status detail-status-pill">${esc(detailStatusLabel(lead))}</span>
  </div>
  <div class="detail-layout">
    <div class="detail-left">
      <section class="card detail-profile-card">
        <h3 class="detail-card-title">Profil bisnis</h3>
        <dl class="detail-profile">${detailProfileRows(lead)}</dl>
        ${safeHttpUrl(lead.maps)
          ? `<a class="btn detail-full-btn detail-maps-btn" href="${esc(safeHttpUrl(lead.maps))}"
              target="_blank" rel="noopener">Buka Google Maps ↗</a>`
          : ""}
      </section>
      ${viewDetailPicCard(lead)}
    </div>
    <section class="detail-main">
      <div class="detail-tabs" role="tablist" aria-label="Detail prospek">
        ${DETAIL_TABS.map(([value, label]) =>
          `<button type="button" role="tab" data-detail-tab="${value}"
            aria-selected="${detailTab === value}"
            class="detail-tab${detailTab === value ? " active" : ""}">${esc(label)}</button>`).join("")}
      </div>
      ${tabBody}
    </section>
  </div>`;
}

function markLeadContacted(lead, catatan) {
  lead.inCRM = true;
  if (lead.status === firstStageName()) lead.status = secondStageName();
  lead.maxStatusRank = Math.max(Number(lead.maxStatusRank) || 0, 1,
    progressRank(lead.status));
  lead.riwayat = lead.riwayat || [];
  lead.riwayat.push({ tanggal: new Date().toISOString(), catatan });
  saveState();
  syncLead(lead);
}

function bindDetail() {
  const lead = detailLeadId ? leadById(detailLeadId) : null;
  const back = document.getElementById("detailBackBtn");
  if (back) back.onclick = () => { captureDetailDraft(); closeDetailPage(); };
  if (!lead) return;
  document.querySelectorAll("[data-detail-tab]").forEach((b) => {
    b.onclick = () => {
      if (detailTab === "tindak") captureDetailDraft();
      detailTab = b.dataset.detailTab;
      render();
    };
  });

  const tindakForm = document.getElementById("detailTindakForm");
  if (tindakForm) tindakForm.onsubmit = (e) => {
    e.preventDefault();
    captureDetailDraft();
    applyDetailDraft(lead, detailDraftFor(lead));
    render();
    showNotice("Perubahan " + lead.nama + " disimpan.");
  };

  const picForm = document.getElementById("detailPicForm");
  if (picForm) picForm.onsubmit = (e) => {
    e.preventDefault();
    const email = document.getElementById("dPicEmail").value.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showNotice("Email PIC tidak valid.", true);
      document.getElementById("dPicEmail").focus();
      return;
    }
    lead.picNama = document.getElementById("dPicNama").value.trim();
    lead.picJabatan = document.getElementById("dPicJabatan").value.trim();
    lead.picTelepon = document.getElementById("dPicTelepon").value.trim();
    lead.picEmail = email;
    const seenLabel = new Set();
    lead.label = document.getElementById("dLabel").value.split(",")
      .map((x) => x.trim()).filter((x) => x && !seenLabel.has(x.toLowerCase()) &&
        seenLabel.add(x.toLowerCase())).join(", ");
    saveState();
    syncLead(lead);
    captureDetailDraft();
    render();
    const card = document.getElementById("detailPicCard");
    if (card) card.open = true;
    showNotice("Kontak PIC & label " + lead.nama + " disimpan.");
  };

  const followupForm = document.getElementById("detailFollowupForm");
  if (followupForm) followupForm.onsubmit = (e) => {
    e.preventDefault();
    captureDetailDraft();
    const tindakan = document.getElementById("dFollowupTindakan").value.trim();
    const jadwalLocal = document.getElementById("dFollowupJadwal").value;
    if (!tindakan || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(jadwalLocal)) {
      showNotice("Isi tindakan berikutnya dan tanggal & jam follow-up.", true);
      return;
    }
    const followup = addFollowupRecord(lead.id, {
      tindakan, jadwal: jadwalLocal.slice(0, 16) + ":00+07:00",
    });
    syncFollowup(followup);
    syncLead(lead);
    render();
    showNotice("Follow-up " + lead.nama + " dijadwalkan " + fmtFollowupWhen(followup) + ".");
  };
  document.querySelectorAll("[data-followup-done]").forEach((b) => {
    b.onclick = () => {
      captureDetailDraft();
      const followup = setFollowupDone(b.dataset.followupDone, b.dataset.done === "1");
      if (!followup) return;
      syncFollowup(followup);
      syncLead(lead);
      render();
      showNotice(followup.selesai
        ? "Follow-up " + lead.nama + " ditandai selesai."
        : "Follow-up " + lead.nama + " dibuka kembali.");
    };
  });
  document.querySelectorAll("[data-followup-delete]").forEach((b) => {
    b.onclick = () => {
      if (b.dataset.confirm !== "1") {
        b.dataset.confirm = "1";
        b.textContent = "Yakin hapus?";
        setTimeout(() => { if (b.isConnected) { b.dataset.confirm = ""; b.textContent = "🗑 Hapus"; } }, 4000);
        return;
      }
      captureDetailDraft();
      const removed = deleteFollowupRecord(b.dataset.followupDelete);
      if (!removed) return;
      deleteRemoteFollowup(removed.id);
      syncLead(lead);
      render();
      showNotice("Jadwal follow-up " + lead.nama + " dihapus.");
    };
  });

  const preferensiForm = document.getElementById("detailPreferensiForm");
  if (preferensiForm) preferensiForm.onsubmit = (e) => {
    e.preventDefault();
    captureDetailDraft();
    const preferensi = document.getElementById("dPreferensi").value === "Jangan dihubungi"
      ? "Jangan dihubungi" : "Boleh dihubungi";
    const alasan = document.getElementById("dPreferensiAlasan").value.trim();
    if (lead.preferensi !== preferensi) {
      lead.riwayat = lead.riwayat || [];
      lead.riwayat.push({
        tanggal: new Date().toISOString(),
        catatan: "Preferensi kontak diubah menjadi " + preferensi +
          (alasan ? " — " + alasan : "") + ".",
      });
    }
    lead.preferensi = preferensi;
    lead.preferensiAlasan = alasan;
    saveState();
    syncLead(lead);
    render();
    showNotice("Preferensi kontak " + lead.nama + " disimpan: " + preferensi + ".");
  };

  const tplSel = document.getElementById("dTemplate");
  const waMessage = document.getElementById("dWaMessage");
  if (tplSel && waMessage) {
    tplSel.onchange = () => {
      const tpl = state.templates.find((t) => t.id === tplSel.value) || state.templates[0];
      detailWaDraft = {
        leadId: lead.id,
        templateId: tpl ? tpl.id : "",
        message: tpl ? fillTemplate(tpl.isi, lead) : "",
      };
      waMessage.value = detailWaDraft.message;
    };
    waMessage.addEventListener("input", () => {
      detailWaDraft = {
        leadId: lead.id, templateId: tplSel.value, message: waMessage.value,
      };
    });
  }
  const gatewayBtn = document.getElementById("dSendGateway");
  if (gatewayBtn) gatewayBtn.onclick = async () => {
    if (detailWaSending) return;
    const tpl = state.templates.find((t) => t.id === (tplSel && tplSel.value)) || state.templates[0];
    const message = String(waMessage ? waMessage.value : "").trim();
    if (!message) { showNotice("Pratinjau pesan kosong, tidak dikirim.", true); return; }
    if (isJanganDihubungi(lead)) {
      showNotice("Prospek ini berpreferensi Jangan dihubungi, pesan tidak dikirim.", true);
      return;
    }
    if (!isValidMobilePhone(lead.telepon)) {
      showNotice("Nomor prospek bukan nomor HP valid, pesan tidak dikirim.", true);
      return;
    }
    if (!lead.inCRM) {
      showNotice("Masukkan prospek ke CRM dulu sebelum mengirim melalui gateway.", true);
      return;
    }
    if (!sbClient || !sbUser) {
      showNotice("Kirim melalui gateway butuh login dan gateway WhatsApp yang terhubung " +
        "(Fonnte hosted atau WuzAPI di VPS sendiri). Masuk ke akun Anda dulu; " +
        "panduan pemasangannya ada di docs/BROADCAST-SETUP.md.", true);
      return;
    }
    detailWaSending = true;
    render();
    try {
      const { data, error } = await sbClient.functions.invoke("broadcast-whatsapp", {
        body: {
          template_name: tpl ? tpl.nama : "WhatsApp",
          update_status: false,
          items: [{ client_id: lead.id, message }],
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
        showNotice(reason, true);
        return;
      }
      const result = (Array.isArray(data?.results) ? data.results : [])
        .find((r) => String(r.client_id) === String(lead.id));
      if (!result || !result.ok) {
        showNotice("Pesan gagal dikirim melalui gateway" +
          (result && result.reason ? ": " + String(result.reason).slice(0, 160) : "") + ".", true);
        return;
      }
      /* Backend sudah mencatat riwayat yang sama di database; catat
         lokal + sync agar antrean outbox lama tidak menimpanya.
         Status prospek TIDAK diubah (sesuai keterangan referensi). */
      lead.riwayat = lead.riwayat || [];
      lead.riwayat.push({
        tanggal: new Date().toISOString(),
        catatan: 'Pesan WhatsApp template "' + (tpl ? tpl.nama : "WhatsApp") +
          '" diterima gateway.',
      });
      saveState();
      await syncLead(lead);
      showNotice("Pesan diterima gateway untuk " + lead.nama +
        ". Status prospek tidak berubah otomatis.");
    } catch (e) {
      showNotice("Gagal menghubungi gateway: " +
        String((e && e.message) || e).slice(0, 120), true);
    } finally {
      detailWaSending = false;
      render();
    }
  };
  const sendBtn = document.getElementById("dSendWa");
  if (sendBtn) sendBtn.onclick = () => {
    const tpl = state.templates.find((t) => t.id === (tplSel && tplSel.value)) || state.templates[0];
    const message = String(waMessage ? waMessage.value : "").trim();
    if (!message) {
      showNotice("Isi pesan kosong, tidak dikirim.", true);
      return;
    }
    if (!isValidMobilePhone(lead.telepon)) {
      showNotice("Nomor prospek bukan nomor HP valid, WhatsApp tidak dibuka.", true);
      return;
    }
    const opened = window.open("https://wa.me/" + waNumber(lead.telepon) +
      "?text=" + encodeURIComponent(message), "_blank", "noopener");
    if (!opened) {
      showNotice("Popup WhatsApp diblokir browser. Izinkan popup untuk situs ini, lalu coba lagi.", true);
      return;
    }
    markLeadContacted(lead,
      'Pesan WhatsApp template "' + (tpl ? tpl.nama : "WhatsApp") + '" dibuka untuk dikirim.');
    render();
    showNotice("WhatsApp dibuka untuk " + lead.nama + "; riwayat tercatat, status: " + lead.status + ".");
  };
  const markBtn = document.getElementById("dMarkContacted");
  if (markBtn) markBtn.onclick = () => {
    markLeadContacted(lead, "Ditandai sudah dihubungi dari detail prospek.");
    render();
    showNotice(lead.nama + " ditandai dihubungi.");
  };

  const purchaseForm = document.getElementById("purchaseForm");
  if (purchaseForm) purchaseForm.onsubmit = (e) => {
    e.preventDefault();
    const tanggal = document.getElementById("pTanggal").value;
    const produk = document.getElementById("pProduk").value.trim();
    const nilai = Number(document.getElementById("pNilai").value);
    const catatan = document.getElementById("pCatatan").value.trim();
    const ingatkan = document.getElementById("pIngatkan").value;
    if (!tanggal || !produk || !(nilai >= 0)) {
      showNotice("Isi produk/jasa, tanggal pembelian, dan nilai pembelian yang valid.", true);
      return;
    }
    if (ingatkan && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(ingatkan)) {
      showNotice("Tanggal & jam pengingat penawaran ulang tidak valid.", true);
      return;
    }
    const purchase = addPurchaseRecord(lead.id, { tanggal, produk, nilai, catatan });
    syncPurchase(purchase);
    /* Pembelian tercatat menjadikan prospek pelanggan status Deal;
       nilai pembelian tetap terpisah dari estimasi nilai deal. */
    const previousStatus = lead.inCRM ? lead.status : "";
    lead.inCRM = true;
    lead.status = dealStageName();
    lead.maxStatusRank = Math.max(Number(lead.maxStatusRank) || 0,
      progressRank(dealStageName()));
    if (previousStatus !== dealStageName()) {
      lead.riwayat = lead.riwayat || [];
      lead.riwayat.push({
        tanggal: new Date().toISOString(),
        catatan: previousStatus
          ? "Status CRM berubah dari " + previousStatus + " menjadi " + dealStageName() + " (pembelian tercatat)."
          : "Masuk CRM dengan status " + dealStageName() + " (pembelian tercatat).",
      });
    }
    let reminder = null;
    if (ingatkan) {
      reminder = addFollowupRecord(lead.id, {
        tindakan: "Penawaran ulang: " + produk,
        jadwal: ingatkan.slice(0, 16) + ":00+07:00",
      });
      syncFollowup(reminder);
    }
    saveState();
    syncLead(lead);
    render();
    showNotice("Pembelian " + produk + " dicatat untuk " + lead.nama +
      "; status menjadi Deal." +
      (reminder ? " Pengingat penawaran ulang dijadwalkan " + fmtFollowupWhen(reminder) + "." : ""));
  };
  document.querySelectorAll("[data-delete-purchase]").forEach((b) => {
    b.onclick = () => {
      if (b.dataset.confirm !== "1") {
        b.dataset.confirm = "1";
        b.textContent = "Yakin hapus?";
        setTimeout(() => { if (b.isConnected) { b.dataset.confirm = ""; b.textContent = "🗑 Hapus"; } }, 4000);
        return;
      }
      const removed = deletePurchaseRecord(b.dataset.deletePurchase);
      if (removed) deleteRemotePurchase(removed.id);
      render();
      showNotice("Catatan pembelian dihapus.");
    };
  });

  const attachmentForm = document.getElementById("attachmentForm");
  if (attachmentForm) attachmentForm.onsubmit = async (e) => {
    e.preventDefault();
    const input = document.getElementById("aFile");
    const file = input && input.files && input.files[0];
    if (attachmentsForLead(lead.id).length >= ATTACHMENT_MAX_PER_LEAD) {
      showNotice("Batas 20 file per prospek tercapai. Hapus lampiran lama dulu.", true);
      return;
    }
    const problem = validateAttachmentFile(file);
    if (problem) { showNotice(problem, true); return; }
    if (!sbClient || !sbUser) {
      showNotice("Sesi login tidak ditemukan. Masuk lagi untuk mengunggah lampiran.", true);
      redirectToLogin();
      return;
    }
    detailBusy = true;
    render();
    try {
      const attachment = await uploadAttachment(lead, file);
      showNotice("Lampiran " + attachment.nama + " terunggah untuk " + lead.nama + ".");
    } catch (err) {
      showNotice("Gagal mengunggah lampiran: " + ((err && err.message) || err) +
        ". File tidak tersimpan; coba lagi.", true);
    } finally {
      detailBusy = false;
      render();
    }
  };
  document.querySelectorAll("[data-download-attachment]").forEach((b) => {
    b.onclick = async () => {
      const attachment = state.attachments.find((a) => a.id === b.dataset.downloadAttachment);
      if (!attachment || !attachment.storagePath) return;
      if (!sbClient || !sbUser) {
        showNotice("Masuk akun dulu untuk mengunduh lampiran.", true);
        return;
      }
      b.disabled = true;
      try {
        const { data, error } = await sbClient.storage.from("lampiran")
          .createSignedUrl(attachment.storagePath, 3600);
        if (error) throw error;
        window.open(data.signedUrl, "_blank", "noopener");
      } catch (err) {
        showNotice("Gagal membuat tautan unduhan: " + ((err && err.message) || err), true);
      } finally {
        if (b.isConnected) b.disabled = false;
      }
    };
  });
  document.querySelectorAll("[data-delete-attachment]").forEach((b) => {
    b.onclick = async () => {
      if (b.dataset.confirm !== "1") {
        b.dataset.confirm = "1";
        b.textContent = "Yakin hapus?";
        setTimeout(() => { if (b.isConnected) { b.dataset.confirm = ""; b.textContent = "🗑 Hapus"; } }, 4000);
        return;
      }
      const attachment = state.attachments.find((a) => a.id === b.dataset.deleteAttachment);
      if (!attachment) return;
      detailBusy = true;
      render();
      try {
        if (attachment.storagePath) {
          if (!sbClient || !sbUser) throw new Error("masuk akun dulu untuk menghapus file di storage");
          const { error } = await sbClient.storage.from("lampiran")
            .remove([attachment.storagePath]);
          if (error) throw error;
        }
        deleteAttachmentRecord(attachment.id);
        if (!attachment.localOnly) deleteRemoteAttachment(attachment.id);
        showNotice("Lampiran " + attachment.nama + " dihapus.");
      } catch (err) {
        showNotice("Gagal menghapus lampiran: " + ((err && err.message) || err) +
          ". Lampiran tidak dihapus.", true);
      } finally {
        detailBusy = false;
        render();
      }
    };
  });
}

/* Upload lampiran ke bucket privat "lampiran" dengan path
   <owner_id>/<lead_id>/<attachment_id>-<nama file aman>, lalu catat
   metadatanya (tersinkron lewat outbox). Melempar error bila storage
   menolak — tidak ada catatan metadata untuk upload yang gagal. */
async function uploadAttachment(lead, file) {
  const id = "A" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const safeName = String(file.name || "lampiran")
    .normalize("NFKD").replace(/[^\w.\-]+/g, "-").replace(/^-+|-+$/g, "") || "lampiran";
  const storagePath = sbUser.id + "/" + lead.id + "/" + id + "-" + safeName;
  const { error } = await sbClient.storage.from("lampiran").upload(storagePath, file, {
    contentType: file.type, upsert: false,
  });
  if (error) throw error;
  const attachment = addAttachmentRecord(lead.id, {
    id, nama: file.name, ukuran: file.size, tipe: file.type, storagePath,
  });
  await syncAttachment(attachment);
  return attachment;
}

let modalReturnFocus = null;
function openModal(size) {
  if (!modalReturnFocus && document.activeElement) modalReturnFocus = document.activeElement;
  const backdrop = document.getElementById("modalBackdrop");
  const modalEl = backdrop.querySelector(".modal");
  modalEl.classList.toggle("modal-sm", size === "sm");
  modalEl.classList.toggle("modal-import", size === "import");
  modalEl.classList.toggle("modal-manual", size === "manual");
  backdrop.hidden = false;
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
   Aplikasi WAJIB login (mode lokal dihapus 2026-12-22): tanpa sesi,
   gerbang login mengalihkan ke login.html dan dashboard tidak pernah
   dirender. Setelah login, DATABASE adalah sumber kebenaran tunggal: saat masuk,
   leads/proyek/template dimuat dari database dan menggantikan cache
   (cache tidak pernah digabung balik, jadi data yang dihapus di
   perangkat lain tidak hidup lagi). Data lama mode lokal diunggah SEKALI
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
let purchasesTableMissing = false;  // tabel purchases/attachments belum dimigrasi
let followupsTableMissing = false;  // tabel followups/kolom PIC belum dimigrasi
let stagesTableMissing = false;     // tabel crm_stages belum dimigrasi
let migrationNoticeShown = false;
let sessionGeneration = 0;
/* Gerbang login: "checking" (periksa sesi) -> "loading" (muat data akun)
   -> "ready" (aplikasi tampil). "error" bila library/sesi gagal diperiksa,
   "redirecting" saat mengalihkan ke login.html. Selama belum "ready",
   render() ditahan agar tidak ada kilasan dashboard kosong. */
let authGateState = "checking";
let loadingForUserId = null;
let redirectingToLogin = false;

function setAuthGate(nextState, title, sub) {
  authGateState = nextState;
  if (typeof document === "undefined") return;
  const gate = document.getElementById("authGate");
  if (!gate) return;
  gate.hidden = nextState === "ready";
  const spinner = document.getElementById("authGateSpinner");
  if (spinner) spinner.hidden = nextState === "error";
  const text = document.getElementById("authGateText");
  if (text && title) text.textContent = title;
  const subEl = document.getElementById("authGateSub");
  if (subEl && sub) subEl.textContent = sub;
  const actions = document.getElementById("authGateActions");
  if (actions) actions.hidden = nextState !== "error";
  const reload = document.getElementById("authGateReload");
  if (reload && !reload.onclick) {
    reload.onclick = () => { if (typeof window !== "undefined") window.location.reload(); };
  }
}
/* Tujuan login dengan tab/detail yang sedang dibuka dipertahankan. */
function loginUrlWithNext() {
  return "login.html?next=" + encodeURIComponent("app.html" + hashForCurrentView());
}
function redirectToLogin() {
  if (redirectingToLogin) return;
  redirectingToLogin = true;
  setAuthGate("redirecting", "Mengarahkan ke halaman masuk…",
    "Aplikasi ini memerlukan akun. Sebentar…");
  persistUiState();
  if (typeof window !== "undefined" && window.location &&
      typeof window.location.replace === "function") {
    window.location.replace(loginUrlWithNext());
  }
}

function migrationNotice() {
  if (migrationNoticeShown) return;
  migrationNoticeShown = true;
  showNotice("Fitur proyek belum termigrasi di database Supabase, jadi proyek hanya " +
    "tersimpan lokal di browser ini. Terapkan supabase/migration-projects.sql agar " +
    "proyek ikut tersinkron. Data lead lain tetap tersinkron seperti biasa.", true);
}
function isMissingSchemaError(error) {
  const msg = String((error && (error.message || error.code)) || error || "");
  return /project_client_id|max_status_rank|wa_status|wa_checked_at|projects|purchases|attachments|followups|crm_stages|pic_name|pic_role|pic_phone|pic_email|labels|preferensi_alasan|rating|ulasan|sumber_kontak|username_sosmed|schema cache|does not exist|PGRST20[45]|42P01|42703/i.test(msg);
}
let stagesMigrationNoticeShown = false;
function stagesMigrationNotice() {
  if (stagesMigrationNoticeShown) return;
  stagesMigrationNoticeShown = true;
  showNotice("Tabel funnel CRM belum termigrasi di database Supabase, jadi " +
    "tahapan funnel hanya tersimpan lokal di browser ini. " +
    "Terapkan supabase/migration-crm-stages.sql agar ikut tersinkron.", true);
}
let purchasesMigrationNoticeShown = false;
let followupsMigrationNoticeShown = false;
function followupsMigrationNotice() {
  if (followupsMigrationNoticeShown) return;
  followupsMigrationNoticeShown = true;
  showNotice("Tabel jadwal follow-up/kolom PIC belum termigrasi di database Supabase, jadi " +
    "jadwal follow-up dan kontak PIC hanya tersimpan lokal di browser ini. " +
    "Terapkan supabase/migration-pic-label-followups.sql agar ikut tersinkron.", true);
}
function purchasesMigrationNotice() {
  if (purchasesMigrationNoticeShown) return;
  purchasesMigrationNoticeShown = true;
  showNotice("Tabel pembelian/lampiran belum termigrasi di database Supabase, jadi " +
    "catatan pembelian dan metadata lampiran hanya tersimpan lokal di browser ini. " +
    "Terapkan supabase/migration-purchases-attachments.sql agar ikut tersinkron.", true);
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
    status: lead.status || firstStageName(),
    catatan: lead.catatan || "",
    followup_tanggal: lead.followupTanggal ? lead.followupTanggal : null,
    followup_tindakan: lead.followupTindakan || "",
    followup_selesai: !!lead.followupSelesai,
    preferensi: lead.preferensi || "Boleh dihubungi",
    nilai_deal: Number(lead.nilaiDeal) || 0,
    max_status_rank: Math.max(Number(lead.maxStatusRank) || 0,
      progressRank(lead.status || firstStageName())),
    wa_status: ["aktif", "tidak_aktif"].includes(lead.waStatus) ? lead.waStatus : "",
    wa_checked_at: lead.waCheckedAt ? lead.waCheckedAt : null,
    riwayat: Array.isArray(lead.riwayat) ? lead.riwayat : [],
    project_client_id: lead.projectId || "",
    sumber_kontak: lead.sumberKontak || "",
    username_sosmed: lead.usernameSosmed || "",
    pic_name: lead.picNama || "",
    pic_role: lead.picJabatan || "",
    pic_phone: lead.picTelepon || "",
    pic_email: lead.picEmail || "",
    labels: lead.label || "",
    preferensi_alasan: lead.preferensiAlasan || "",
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
    status: row.status || firstStageName(),
    catatan: row.catatan || "",
    followupTanggal: row.followup_tanggal || "",
    followupTindakan: row.followup_tindakan || "",
    followupSelesai: !!row.followup_selesai,
    preferensi: row.preferensi || "Boleh dihubungi",
    nilaiDeal: Number(row.nilai_deal) || 0,
    maxStatusRank: Math.max(Number(row.max_status_rank) || 0,
      progressRank(row.status || firstStageName())),
    waStatus: ["aktif", "tidak_aktif"].includes(row.wa_status) ? row.wa_status : "",
    waCheckedAt: row.wa_checked_at || "",
    riwayat: Array.isArray(row.riwayat) ? row.riwayat : [],
    projectId: row.project_client_id || "",
    sumberKontak: row.sumber_kontak || "",
    usernameSosmed: row.username_sosmed || "",
    picNama: row.pic_name || "",
    picJabatan: row.pic_role || "",
    picTelepon: row.pic_phone || "",
    picEmail: row.pic_email || "",
    label: row.labels || "",
    preferensiAlasan: row.preferensi_alasan || "",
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

function stageToDb(stage, ownerId, urutan) {
  return {
    owner_id: ownerId,
    client_id: String(stage.id),
    nama: String(stage.nama || ""),
    urutan: Number(urutan) || 0,
    is_deal: !!stage.isDeal,
    is_lost: !!stage.isLost,
  };
}
function dbToStage(row) {
  return {
    id: String(row.client_id || ""),
    nama: String(row.nama || ""),
    isDeal: !!row.is_deal,
    isLost: !!row.is_lost,
    urutan: Number(row.urutan) || 0,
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

function purchaseToDb(purchase, ownerId) {
  return {
    owner_id: ownerId,
    client_id: String(purchase.id),
    lead_client_id: String(purchase.leadId),
    tanggal: purchase.tanggal || todayStr(),
    produk: purchase.produk || "",
    nilai: Math.max(0, Number(purchase.nilai) || 0),
    catatan: purchase.catatan || "",
    updated_at: new Date().toISOString(),
  };
}
function dbToPurchase(row) {
  return {
    id: row.client_id,
    leadId: row.lead_client_id || "",
    tanggal: row.tanggal || "",
    produk: row.produk || "",
    nilai: Math.max(0, Number(row.nilai) || 0),
    catatan: row.catatan || "",
    dibuatPada: row.created_at || "",
  };
}
function attachmentToDb(attachment, ownerId) {
  return {
    owner_id: ownerId,
    client_id: String(attachment.id),
    lead_client_id: String(attachment.leadId),
    nama: attachment.nama || "Lampiran",
    ukuran: Math.max(0, Number(attachment.ukuran) || 0),
    tipe: attachment.tipe || "",
    storage_path: attachment.storagePath || "",
    updated_at: new Date().toISOString(),
  };
}
function dbToAttachment(row) {
  return {
    id: row.client_id,
    leadId: row.lead_client_id || "",
    nama: row.nama || "Lampiran",
    ukuran: Math.max(0, Number(row.ukuran) || 0),
    tipe: row.tipe || "",
    storagePath: row.storage_path || "",
    localOnly: !row.storage_path,
    dibuatPada: row.created_at || "",
  };
}

function followupToDb(followup, ownerId) {
  return {
    owner_id: ownerId,
    client_id: String(followup.id),
    lead_client_id: String(followup.leadId),
    tindakan: followup.tindakan || "",
    jadwal: followup.jadwal,
    selesai: !!followup.selesai,
    updated_at: new Date().toISOString(),
  };
}
function dbToFollowup(row) {
  /* jadwal timestamptz -> jam dinding WIB agar tampilan konsisten. */
  const d = new Date(row.jadwal);
  const wib = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const pad = (x) => String(x).padStart(2, "0");
  const jadwal = isNaN(d.getTime()) ? String(row.jadwal || "")
    : wib.getUTCFullYear() + "-" + pad(wib.getUTCMonth() + 1) + "-" +
      pad(wib.getUTCDate()) + "T" + pad(wib.getUTCHours()) + ":" +
      pad(wib.getUTCMinutes()) + ":00+07:00";
  return {
    id: row.client_id,
    leadId: row.lead_client_id || "",
    tindakan: row.tindakan || "",
    jadwal,
    selesai: !!row.selesai,
    dibuatPada: row.created_at || "",
  };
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
   mengantre (akan dicoba lagi otomatis). Tanpa sesi: tidak ada yang dikirim. */
function enqueueSync(op) {
  if (!sbClient || !sbUser) return Promise.resolve(true);
  const ownerId = sbUser.id;
  op.id = op.id || ("op" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
  const ops = readOutbox(ownerId);
  if (["deleteProject", "deleteLead", "deletePurchase", "deleteAttachment", "deleteFollowup", "deleteTemplate"].includes(op.type)) {
    /* Upsert yang belum terkirim untuk entitas ini tidak relevan lagi. */
    const upsertType = { deleteProject: "projects", deleteLead: "leads",
      deletePurchase: "purchases", deleteAttachment: "attachments",
      deleteFollowup: "followups", deleteTemplate: "templates" }[op.type];
    const deletedIds = new Set((op.clientIds || [op.clientId]).map(String));
    for (const o of ops) {
      if (o.type === upsertType) o.items = o.items.filter((x) => !deletedIds.has(String(x.id)));
    }
    ops.push(op);
  } else if (op.type === "stages") {
    /* Funnel adalah satu kesatuan: operasi terbaru menggantikan
       antrean funnel sebelumnya (termasuk tahap yang dihapus). */
    const existing = ops.find((o) => o.type === "stages");
    if (existing) { existing.items = op.items; op.id = existing.id; }
    else ops.push(op);
  } else {
    const existing = ops.find((o) => o.type === op.type);
    if (existing) {
      const byId = new Map(existing.items.map((x) => [String(x.id), x]));
      for (const item of op.items) byId.set(String(item.id), item);
      existing.items = [...byId.values()];
      op.id = existing.id;
    } else ops.push(op);
  }
  writeOutbox(ownerId, ops.filter((o) =>
    o.type.startsWith("delete") || (o.items && o.items.length)));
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
    const strip = (rs) => rs.map(({ project_client_id, rating, ulasan, max_status_rank, wa_status, wa_checked_at, pic_name, pic_role, pic_phone, pic_email, labels, preferensi_alasan, sumber_kontak, username_sosmed, ...rest }) => rest);
    if (leadsColumnsMissing) rows = strip(rows);
    try {
      await upsertRows(rows);
    } catch (e) {
      if (!leadsColumnsMissing && isMissingSchemaError(e)) {
        leadsColumnsMissing = true;
        await upsertRows(strip(rows));
        followupsMigrationNotice();
      } else throw e;
    }
    return;
  }
  if (op.type === "stages") {
    if (stagesTableMissing) { stagesMigrationNotice(); return; }
    const rows = op.items.map((st, i) => stageToDb(st, ownerId, i));
    const { error } = await sbClient.from("crm_stages")
      .upsert(rows, { onConflict: "owner_id,client_id" });
    if (error) throw error;
    const ids = rows.map((r) => r.client_id);
    const { error: delError } = await sbClient.from("crm_stages").delete()
      .eq("owner_id", ownerId)
      .not("client_id", "in", "(" + ids.join(",") + ")");
    if (delError) throw delError;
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
  if (op.type === "purchases" || op.type === "attachments") {
    if (purchasesTableMissing) { purchasesMigrationNotice(); return; }
    const rows = op.items
      .filter((x) => op.type === "purchases" || x.storagePath)
      .map((x) => op.type === "purchases" ? purchaseToDb(x, ownerId) : attachmentToDb(x, ownerId));
    if (!rows.length) return;
    const { error } = await sbClient.from(op.type)
      .upsert(rows, { onConflict: "owner_id,client_id" });
    if (error) throw error;
    return;
  }
  if (op.type === "followups") {
    if (followupsTableMissing) { followupsMigrationNotice(); return; }
    const rows = op.items.map((x) => followupToDb(x, ownerId));
    if (!rows.length) return;
    const { error } = await sbClient.from("followups")
      .upsert(rows, { onConflict: "owner_id,client_id" });
    if (error) throw error;
    return;
  }
  if (op.type === "deleteFollowup") {
    if (followupsTableMissing) { followupsMigrationNotice(); return; }
    const ids = (op.clientIds || [op.clientId]).map(String);
    for (let i = 0; i < ids.length; i += 500) {
      const { error } = await sbClient.from("followups").delete()
        .eq("owner_id", ownerId).in("client_id", ids.slice(i, i + 500));
      if (error) throw error;
    }
    return;
  }
  if (op.type === "deletePurchase" || op.type === "deleteAttachment") {
    if (purchasesTableMissing) { purchasesMigrationNotice(); return; }
    const table = op.type === "deletePurchase" ? "purchases" : "attachments";
    const ids = (op.clientIds || [op.clientId]).map(String);
    for (let i = 0; i < ids.length; i += 500) {
      const { error } = await sbClient.from(table).delete()
        .eq("owner_id", ownerId).in("client_id", ids.slice(i, i + 500));
      if (error) throw error;
    }
    return;
  }
  if (op.type === "deleteTemplate") {
    const { error } = await sbClient.from("templates").delete()
      .eq("owner_id", ownerId).eq("slug", String(op.clientId));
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
        if (["followups", "deleteFollowup"].includes(op.type) && isMissingSchemaError(e)) {
          followupsTableMissing = true;
          followupsMigrationNotice();
          writeOutbox(ownerId, readOutbox(ownerId).filter((o) => o.id !== op.id));
          continue;
        }
        if (op.type === "stages" && isMissingSchemaError(e)) {
          stagesTableMissing = true;
          stagesMigrationNotice();
          writeOutbox(ownerId, readOutbox(ownerId).filter((o) => o.id !== op.id));
          continue;
        }
        if (["purchases", "attachments", "deletePurchase", "deleteAttachment"]
            .includes(op.type) && isMissingSchemaError(e)) {
          purchasesTableMissing = true;
          purchasesMigrationNotice();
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
function syncStages() {
  if (!sbClient || !sbUser) return Promise.resolve(true);
  if (stagesTableMissing) { stagesMigrationNotice(); return Promise.resolve(false); }
  return enqueueSync({ type: "stages",
    items: JSON.parse(JSON.stringify(stageList())) });
}
function deleteRemoteTemplate(clientId) {
  if (!sbClient || !sbUser) return Promise.resolve(true);
  return enqueueSync({ type: "deleteTemplate", clientId: String(clientId) });
}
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
function syncPurchases(purchases) {
  if (!purchases || !purchases.length) return Promise.resolve(true);
  if (purchasesTableMissing) { purchasesMigrationNotice(); return Promise.resolve(false); }
  return enqueueSync({ type: "purchases", items: JSON.parse(JSON.stringify(purchases)) });
}
function syncPurchase(purchase) { return syncPurchases(purchase ? [purchase] : []); }
function syncAttachments(attachments) {
  const uploaded = (attachments || []).filter((a) => a.storagePath);
  if (!uploaded.length) return Promise.resolve(true);
  if (purchasesTableMissing) { purchasesMigrationNotice(); return Promise.resolve(false); }
  return enqueueSync({ type: "attachments", items: JSON.parse(JSON.stringify(uploaded)) });
}
function syncAttachment(attachment) { return syncAttachments(attachment ? [attachment] : []); }
function deleteRemotePurchase(clientId) {
  if (!sbClient || !sbUser) return Promise.resolve(true);
  if (purchasesTableMissing) { purchasesMigrationNotice(); return Promise.resolve(false); }
  return enqueueSync({ type: "deletePurchase", clientId: String(clientId) });
}
function syncFollowups(followups) {
  if (!followups || !followups.length) return Promise.resolve(true);
  if (followupsTableMissing) { followupsMigrationNotice(); return Promise.resolve(false); }
  return enqueueSync({ type: "followups", items: JSON.parse(JSON.stringify(followups)) });
}
function syncFollowup(followup) { return syncFollowups(followup ? [followup] : []); }
function deleteRemoteFollowup(clientId) {
  if (!sbClient || !sbUser) return Promise.resolve(true);
  if (followupsTableMissing) { followupsMigrationNotice(); return Promise.resolve(false); }
  return enqueueSync({ type: "deleteFollowup", clientId: String(clientId) });
}
function deleteRemoteAttachment(clientId) {
  if (!sbClient || !sbUser) return Promise.resolve(true);
  if (purchasesTableMissing) { purchasesMigrationNotice(); return Promise.resolve(false); }
  return enqueueSync({ type: "deleteAttachment", clientId: String(clientId) });
}
/* Lead dihapus: catatan pembelian + metadata lampirannya ikut dibersihkan
   (lokal + database), file storage-nya dihapus best-effort. */
function cleanupLeadChildren(leadIds) {
  const idSet = new Set(leadIds.map(String));
  const purchases = state.purchases.filter((p) => idSet.has(p.leadId));
  const attachments = state.attachments.filter((a) => idSet.has(a.leadId));
  const followups = state.followups.filter((f) => idSet.has(f.leadId));
  if (!purchases.length && !attachments.length && !followups.length) return;
  state.purchases = state.purchases.filter((p) => !idSet.has(p.leadId));
  state.attachments = state.attachments.filter((a) => !idSet.has(a.leadId));
  state.followups = state.followups.filter((f) => !idSet.has(f.leadId));
  if (followups.length && sbClient && sbUser && !followupsTableMissing) {
    enqueueSync({ type: "deleteFollowup", clientIds: followups.map((f) => f.id) });
  }
  const paths = attachments.map((a) => a.storagePath).filter(Boolean);
  if (paths.length && sbClient && sbUser) {
    try {
      sbClient.storage.from("lampiran").remove(paths).then(({ error }) => {
        if (error) showNotice("Lead terhapus, tetapi file lampirannya gagal dihapus dari storage: " +
          error.message, true);
      }).catch(() => {});
    } catch (e) { /* file yatim di storage tidak memblokir hapus lead */ }
  }
  if (purchases.length && sbClient && sbUser && !purchasesTableMissing) {
    enqueueSync({ type: "deletePurchase", clientIds: purchases.map((p) => p.id) });
  }
  const remoteAttachments = attachments.filter((a) => a.storagePath);
  if (remoteAttachments.length && sbClient && sbUser && !purchasesTableMissing) {
    enqueueSync({ type: "deleteAttachment", clientIds: remoteAttachments.map((a) => a.id) });
  }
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
  const selected = [...selectedIds].map(leadById).filter((l) => l && !l.inCRM);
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
    } else if (op.type === "purchases" || op.type === "attachments" || op.type === "followups") {
      const key = op.type;
      const byId = new Map((state[key] || []).map((x) => [String(x.id), x]));
      for (const item of op.items) byId.set(String(item.id), item);
      state[key] = [...byId.values()];
    } else if (op.type === "deletePurchase" || op.type === "deleteAttachment" || op.type === "deleteFollowup") {
      const key = op.type === "deletePurchase" ? "purchases"
        : op.type === "deleteAttachment" ? "attachments" : "followups";
      const deletedIds = new Set((op.clientIds || [op.clientId]).map(String));
      state[key] = (state[key] || []).filter((x) => !deletedIds.has(String(x.id)));
    } else if (op.type === "stages") {
      state.stages = normalizeStages(op.items);
      refreshStatuses(state.stages);
    } else if (op.type === "deleteTemplate") {
      state.templates = state.templates.filter((t) => String(t.id) !== String(op.clientId));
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
   localData = data lama mode lokal di browser ini; hanya diunggah SEKALI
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
    let stageRows = null;
    try {
      stageRows = await fetchAllRows("crm_stages");
    } catch (e) {
      if (isMissingSchemaError(e)) {
        stagesTableMissing = true;
        stagesMigrationNotice();
      } else throw e;
    }
    if (!stillCurrent()) return false;
    let purchaseRows = null, attachmentRows = null;
    try {
      [purchaseRows, attachmentRows] = await Promise.all([
        fetchAllRows("purchases"), fetchAllRows("attachments"),
      ]);
    } catch (e) {
      if (isMissingSchemaError(e)) {
        purchasesTableMissing = true;
        purchasesMigrationNotice();
      } else throw e;
    }
    if (!stillCurrent()) return false;
    let followupRows = null;
    try {
      followupRows = await fetchAllRows("followups");
    } catch (e) {
      if (isMissingSchemaError(e)) {
        followupsTableMissing = true;
        followupsMigrationNotice();
      } else throw e;
    }
    if (!stillCurrent()) return false;

    /* Funnel dari database dipasang sebelum lead dipetakan, agar
       status lead divalidasi terhadap tahapan akun ini. */
    const remoteStages = stageRows && stageRows.length
      ? normalizeStages(stageRows.map(dbToStage)
          .sort((a, b) => a.urutan - b.urutan))
      : null;
    if (remoteStages) {
      state.stages = remoteStages;
      refreshStatuses(remoteStages);
    }
    const migrate = !isMigrated(ownerId) && localData && !localData.ownerId;
    const remoteLeads = leadRows.map(dbToLead);
    const remoteProjects = projectRows ? projectRows.map(dbToProject) : null;
    const remoteTemplates = tplRows.map(dbToTemplate);
    const remotePurchases = purchaseRows ? purchaseRows.map(dbToPurchase) : null;
    const remoteFollowups = followupRows ? followupRows.map(dbToFollowup) : null;
    const remoteAttachments = attachmentRows ? attachmentRows.map(dbToAttachment) : null;
    /* Lampiran metadata-saja lama (file belum terunggah) tidak ada
       di database; pertahankan catatannya di cache akun agar tidak hilang
       diam-diam saat login. */
    const preservedLocalAttachments = [
      ...((localData && localData.attachments) || []),
      ...(state.attachments || []),
    ].filter((a) => a && a.localOnly && !a.storagePath);

    let uploadLeads = [], uploadProjects = [], uploadTemplates = [], uploadPurchases = [],
      uploadFollowups = [];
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
      if (remotePurchases) {
        const remotePurchaseIds = new Set(remotePurchases.map((x) => x.id));
        const knownLeadIds = new Set([...remoteLeads, ...uploadLeads].map((l) => l.id));
        uploadPurchases = (localData.purchases || []).filter((x) =>
          !remotePurchaseIds.has(x.id) && knownLeadIds.has(String(x.leadId || "")));
      }
      if (remoteFollowups) {
        const remoteFollowupIds = new Set(remoteFollowups.map((x) => x.id));
        const knownLeadIds = new Set([...remoteLeads, ...uploadLeads].map((l) => l.id));
        uploadFollowups = (localData.followups || []).filter((x) =>
          !remoteFollowupIds.has(x.id) && knownLeadIds.has(String(x.leadId || "")));
        /* Jadwal lama satu-per-lead dari data lokal ikut jadi baris. */
        for (const lead of uploadLeads) {
          if (lead.followupTanggal &&
              !uploadFollowups.some((x) => x.id === "legacy-" + lead.id)) {
            uploadFollowups.push({
              id: "legacy-" + lead.id, leadId: lead.id,
              tindakan: lead.followupTindakan || "Follow-up",
              jadwal: lead.followupTanggal + "T09:00:00+07:00",
              selesai: !!lead.followupSelesai, dibuatPada: "",
            });
          }
        }
      }
    }

    /* Database menggantikan cache sepenuhnya; hanya unggahan migrasi
       pertama dan operasi outbox yang belum terkirim yang ditambahkan. */
    state.leads = [...remoteLeads, ...uploadLeads];
    if (remoteProjects) state.projects = [...remoteProjects, ...uploadProjects];
    /* Template kosong di database dipertahankan bila akun ini sudah
       pernah termuat (semua template memang dihapus) atau data lokal
       hasil migrasi kosong; akun baru tanpa template di database
       diisi template bawaan dari cache lalu diunggah di bawah. */
    state.templates = (remoteTemplates.length || uploadTemplates.length)
      ? [...remoteTemplates, ...uploadTemplates]
      : (migrate || state.templatesSeeded ? [] : state.templates);
    state.templatesSeeded = true;
    if (remoteFollowups) {
      state.followups = [...remoteFollowups, ...uploadFollowups];
    } else if (migrate && localData.followups) {
      state.followups = [...localData.followups];
    }
    if (remotePurchases) {
      state.purchases = [...remotePurchases, ...uploadPurchases];
    } else if (migrate && localData.purchases) {
      /* Tabel belum termigrasi: catatan lokal dipertahankan di cache. */
      state.purchases = [...localData.purchases];
    }
    if (remoteAttachments) {
      const seenAtt = new Set(remoteAttachments.map((a) => a.id));
      state.attachments = [...remoteAttachments,
        ...preservedLocalAttachments.filter((a) => !seenAtt.has(String(a.id)))];
    } else if (migrate && localData.attachments) {
      state.attachments = [...localData.attachments];
    }
    applyOutboxToState(ownerId);
    state = normalizeState(state);
    state.ownerId = ownerId;
    selectedIds.clear();
    if (prospekFilter.projectId && prospekFilter.projectId !== "__tanpa" &&
        !projectById(prospekFilter.projectId)) prospekFilter.projectId = "";
    if (crmFilter.projectId && crmFilter.projectId !== "__tanpa" &&
        !projectById(crmFilter.projectId)) {
      crmFilter.projectId = "";
    }
    saveState();
    render();

    if (migrate) {
      if (!remoteStages && localData.stages &&
          JSON.stringify(normalizeStages(localData.stages)) !==
            JSON.stringify(normalizeStages(DEFAULT_STAGES))) {
        state.stages = normalizeStages(localData.stages);
        refreshStatuses(state.stages);
        await syncStages();
      }
      const results = await Promise.all([
        syncProjects(uploadProjects),
        syncLeads(uploadLeads),
        syncTemplates(uploadTemplates),
        remotePurchases ? syncPurchases(uploadPurchases) : Promise.resolve(true),
        remoteFollowups ? syncFollowups(uploadFollowups) : Promise.resolve(true),
      ]);
      if (!stillCurrent()) return false;
      if (results.every(Boolean)) {
        markMigrated(ownerId);
        /* Data lama sudah menyatu di database: bersihkan penyimpanan
           tanpa pemilik agar tidak ada salinan kedua yang membingungkan. */
        const emptyLocal = defaultState();
        saveState(emptyLocal);
        if (localSnapshot && !localSnapshot.ownerId) localSnapshot = emptyLocal;
        const total = uploadLeads.length + uploadProjects.length +
          uploadPurchases.length + uploadFollowups.length;
        if (total) {
          showNotice(total + " data lama di browser ini diunggah ke database akun Anda. " +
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
  if (!sbUser) { panel.innerHTML = ""; return; }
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
  panel.innerHTML =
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
  const img = panel.querySelector(".account-avatar img");
  if (img) img.onerror = () => img.remove();
  document.getElementById("signOutBtn").onclick = async () => {
    const { error } = await sbClient.auth.signOut();
    if (error) showNotice("Gagal keluar: " + error.message, true);
    /* Berhasil keluar: onAuthStateChange(null) mengalihkan ke login. */
  };
}

async function handleSession(user) {
  if (!user) {
    ++sessionGeneration;
    sbUser = null;
    sbLoadedFor = null;
    loadingForUserId = null;
    if (state.ownerId) saveState(); // cache akun tetap terpisah per akun
    selectedIds.clear();
    renderAccountPanel();
    redirectToLogin();
    return;
  }
  /* getSession() dan onAuthStateChange bisa melaporkan sesi yang sama
     dua kali; muat data akun cukup sekali. */
  if (loadingForUserId === user.id) return;
  if (sbLoadedFor === user.id && state.ownerId === user.id) {
    sbUser = user;
    setAuthGate("ready");
    renderAccountPanel();
    render();
    processOutbox(user.id);
    return;
  }
  const generation = ++sessionGeneration;
  sbUser = user;
  loadingForUserId = user.id;
  setAuthGate("loading", "Memuat data akun…",
    "Mengambil prospek dan CRM Anda dari database.");
  /* Data lama mode lokal browser ini (kandidat migrasi sekali) vs cache
     akun untuk tampilan cepat setelah muatan database selesai. */
  const localData = !state.ownerId ? state
    : (localSnapshot && !localSnapshot.ownerId ? localSnapshot : loadState());
  localSnapshot = localData;
  if (state.ownerId !== sbUser.id) {
    state = readStoredState(sbUser.id) || { ...defaultState(), ownerId: sbUser.id };
    selectedIds.clear();
  }
  renderAccountPanel();
  try {
    const ok = await loadRemoteData(generation, localData);
    if (generation !== sessionGeneration) return;
    if (ok) sbLoadedFor = sbUser.id;
    /* Gagal memuat (mis. koneksi putus): sesi tetap valid, tampilkan
       cache akun + pemberitahuan error sinkron; dicoba lagi saat online. */
    setAuthGate("ready");
    renderAccountPanel();
    render();
  } finally {
    if (loadingForUserId === user.id) loadingForUserId = null;
  }
}

function initSupabase() {
  const cfg = typeof window !== "undefined" ? window.RAZOPROSPEK_SUPABASE : null;
  if (!cfg || !cfg.url || !cfg.publishableKey ||
      typeof window === "undefined" || !window.supabase ||
      typeof window.supabase.createClient !== "function") {
    sbClient = null;
    setAuthGate("error", "Layanan login tidak tersedia",
      "Library login gagal dimuat, mungkin koneksi internet bermasalah. " +
      "Periksa koneksi Anda, lalu muat ulang halaman ini.");
    return;
  }
  try {
    sbClient = window.supabase.createClient(cfg.url, cfg.publishableKey);
  } catch (e) {
    sbClient = null;
    setAuthGate("error", "Layanan login tidak tersedia",
      "Gagal menyiapkan login: " + e.message + ". Coba muat ulang halaman ini.");
    return;
  }
  /* Dengarkan perubahan sesi dulu (termasuk hasil redirect Google),
     baru periksa sesi tersimpan; handleSession men-dedupe laporan ganda. */
  sbClient.auth.onAuthStateChange((_event, session) => {
    handleSession(session ? session.user : null);
  });
  sbClient.auth.getSession()
    .then(({ data, error }) => {
      if (error) {
        if (!sbUser) {
          setAuthGate("error", "Gagal memeriksa sesi login",
            error.message + ". Coba muat ulang halaman, atau masuk lagi.");
        }
        return;
      }
      handleSession(data && data.session ? data.session.user : null);
    })
    .catch((e) => {
      if (!sbUser) {
        setAuthGate("error", "Gagal memeriksa sesi login",
          e.message + ". Coba muat ulang halaman, atau masuk lagi.");
      }
    });
  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("online", () => {
      if (!sbUser) return;
      if (sbLoadedFor === sbUser.id) processOutbox(sbUser.id);
      else handleSession(sbUser); // muatan awal sempat gagal: coba lagi
    });
  }
}

/* ---------- Render & navigasi ---------- */
const VIEW_TITLES = {
  dashboard: "Dashboard", proyek: "Proyek", prospek: "Prospek", crm: "CRM",
  aktivitas: "Aktivitas", template: "Template", laporan: "Laporan",
  detail: "CRM",
};

/* Tab terakhir dipertahankan saat refresh: hash URL (#prospek) adalah
   penanda utama, localStorage jadi cadangan bila URL dibuka tanpa hash
   (mis. setelah redirect login). Filter + halaman tab Prospek sengaja
   TIDAK disimpan: refresh selalu mengembalikannya ke bawaan, sedangkan
   pindah tab dalam sesi yang sama tetap mempertahankan pilihan filter.
   State CRM dan preferensi tampil/sembunyi filter tetap disimpan. */
const UI_STATE_KEY = "toolsProspekWebsite.ui.v1";
const VALID_VIEWS = Object.keys(VIEW_TITLES);

function routeFromHash() {
  if (typeof window === "undefined") return null;
  let raw = "";
  try { raw = decodeURIComponent(String(window.location.hash || "").replace(/^#/, "")); }
  catch (e) { raw = ""; }
  raw = raw.trim();
  const detailMatch = raw.match(/^detail\/([^/]+)(?:\/(tindak|whatsapp|pembelian|riwayat|lampiran))?$/i);
  if (detailMatch) {
    return { view: "detail", leadId: detailMatch[1],
      tab: (detailMatch[2] || "tindak").toLowerCase() };
  }
  const view = raw.toLowerCase();
  return VALID_VIEWS.includes(view) && view !== "detail" ? { view } : null;
}
function viewFromHash() {
  const route = routeFromHash();
  return route ? route.view : "";
}
function hashForCurrentView() {
  if (currentView === "detail" && detailLeadId) {
    return "#detail/" + encodeURIComponent(detailLeadId) + "/" + detailTab;
  }
  return "#" + currentView;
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
  const route = hasHash ? routeFromHash() : null;
  currentView = hasHash ? (route ? route.view : "dashboard")
    : (VALID_VIEWS.includes(saved.view) ? saved.view : "dashboard");
  const savedDetail = saved.detail && typeof saved.detail === "object" ? saved.detail : {};
  if (route && route.view === "detail") {
    detailLeadId = route.leadId;
    detailTab = route.tab;
    detailReturnView = ["crm", "prospek", "aktivitas"].includes(savedDetail.returnView)
      ? savedDetail.returnView : "crm";
  } else if (!hasHash && currentView === "detail" && uiString(savedDetail.leadId)) {
    detailLeadId = uiString(savedDetail.leadId);
    detailTab = DETAIL_TABS.some(([v]) => v === savedDetail.tab) ? savedDetail.tab : "tindak";
    detailReturnView = ["crm", "prospek", "aktivitas"].includes(savedDetail.returnView)
      ? savedDetail.returnView : "crm";
  } else if (currentView === "detail") {
    currentView = "dashboard";
  }

  /* Refresh = filter Prospek kembali ke bawaan. Nilai lama di
     localStorage (prospekFilter/prospekPage dari versi sebelumnya)
     sengaja diabaikan dan akan terhapus saat persistUiState berikutnya. */
  Object.assign(prospekFilter, {
    q: "", wilayah: "", kota: "", kategori: "", tier: "",
    wa: "", projectId: "", sort: "skor-desc",
  });
  prospekPage = 1;
  prospekFiltersVisible = saved.prospekFiltersVisible !== false;

  const cf = saved.crmFilter && typeof saved.crmFilter === "object" ? saved.crmFilter : {};
  crmFilter.status = STATUSES.includes(cf.status) ? cf.status : "";
  crmFilter.dueOnly = !!cf.dueOnly;
  crmFilter.q = uiString(cf.q);
  crmFilter.projectId = cf.projectId === "__list" ? "" : uiString(cf.projectId);
  crmMode = saved.crmMode === "pipeline" ? "pipeline" : "daftar";
}
function persistUiState() {
  if (!VALID_VIEWS.includes(currentView)) currentView = "dashboard";
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(UI_STATE_KEY, JSON.stringify({
        view: currentView,
        prospekFiltersVisible,
        crmFilter: { ...crmFilter },
        crmMode,
        detail: currentView === "detail" && detailLeadId
          ? { leadId: detailLeadId, tab: detailTab, returnView: detailReturnView }
          : null,
      }));
    }
  } catch (e) { /* penyimpanan penuh/diblokir: hash tetap bekerja */ }
  try {
    if (typeof window !== "undefined" && window.history &&
        typeof window.history.replaceState === "function" &&
        window.location.hash !== hashForCurrentView()) {
      window.history.replaceState(null, "",
        window.location.pathname + window.location.search + hashForCurrentView());
    }
  } catch (e) { /* file:// di sebagian browser menolak replaceState */ }
}

function render() {
  /* Gerbang login: dashboard tidak dirender sebelum sesi terkonfirmasi
     dan data akun termuat (tidak ada kilasan tampilan kosong). */
  if (authGateState !== "ready" || !sbUser) return;
  persistUiState();
  const app = document.getElementById("app");
  const active = document.activeElement;
  let focusSelector = "";
  const topbarCrm = document.getElementById("topbarCrm");
  if (active && (app.contains(active) ||
      (topbarCrm && topbarCrm.contains(active)))) {
    if (active.id) focusSelector = "#" + CSS.escape(active.id);
    else if (active.dataset.action && active.dataset.id) {
      focusSelector = '[data-action="' + CSS.escape(active.dataset.action) +
        '"][data-id="' + CSS.escape(active.dataset.id) + '"]';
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
  document.querySelectorAll("#mainNav button").forEach((b) =>
    b.classList.toggle("active",
      b.dataset.view === (currentView === "detail" ? detailReturnView : currentView)));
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

  /* Kontrol CRM (pemilih proyek, Daftar|Pipeline, Broadcast) tinggal
     di header, hanya saat tab CRM aktif; tab lain header-nya bersih. */
  const showCrmControls = currentView === "crm";
  if (topbarCrm) {
    topbarCrm.hidden = !showCrmControls;
    topbarCrm.innerHTML = showCrmControls ? crmHeaderControls() : "";
    const topbar = topbarCrm.closest(".topbar");
    if (topbar) topbar.classList.toggle("has-crm-controls", showCrmControls);
  }

  if (currentView === "dashboard") { app.innerHTML = viewDashboard(); bindDashboard(); }
  else if (currentView === "proyek") { app.innerHTML = viewProyek(); bindProyek(); }
  else if (currentView === "prospek") { app.innerHTML = viewProspek(); bindProspek(); }
  else if (currentView === "crm") { app.innerHTML = viewCRM(); bindCRM(); }
  else if (currentView === "aktivitas") { app.innerHTML = viewAktivitas(); bindAktivitas(); }
  else if (currentView === "template") { app.innerHTML = viewTemplate(); bindTemplate(); }
  else if (currentView === "laporan") app.innerHTML = viewLaporan();
  else if (currentView === "detail") { app.innerHTML = viewDetail(); bindDetail(); }
  if (focusSelector) {
    const next = document.querySelector(focusSelector);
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
    const route = routeFromHash();
    const view = route ? route.view : "dashboard";
    if (view === "detail" && route) {
      if (detailLeadId !== route.leadId) { detailDraft = null; detailWaDraft = null; }
      detailLeadId = route.leadId;
      detailTab = route.tab;
      currentView = "detail";
      setSidebarOpen(false);
      render();
    } else if (view !== currentView) {
      currentView = view;
      setSidebarOpen(false);
      render();
    } else persistUiState(); // hash tidak valid -> rapikan ke tab aktif
  });
  document.querySelectorAll("#mainNav button").forEach((b) => {
    b.onclick = () => {
      currentView = b.dataset.view;
      detailLeadId = null;
      detailDraft = null;
      detailWaDraft = null;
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
          ", " + r.dilewati + " baris tidak valid dilewati.");
      } catch (err) {
        showNotice("Import gagal: " + err.message, true);
        /* Format salah: buka lagi modal import agar tombol
           "Unduh template CSV" langsung terlihat. */
        if (/Kolom wajib|CSV kosong/.test(err.message)) {
          openImportModal(pending ? pending.projectId || "" : "");
        }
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
      if (emptyBtn.dataset.emptyAction === "manual") openManualProspekModal();
      else if (emptyBtn.dataset.emptyAction === "import") openImportModal("");
      else if (emptyBtn.dataset.emptyAction === "template") {
        downloadTemplateCSV();
        showNotice("Template CSV diunduh — isi datanya, lalu klik Import CSV.");
      } else loadSampleData();
      return;
    }
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const lead = leadById(btn.dataset.leadId || btn.dataset.id);
    if (!lead) return;
    if (btn.dataset.action === "detail") openDetail(lead.id);
    else if (btn.dataset.action === "to-crm") {
      lead.inCRM = true;
      lead.status = firstStageName();
      selectedIds.delete(lead.id);
      saveState(); syncLead(lead); render();
      showNotice(lead.nama + " dipindahkan ke CRM.");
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
      cleanupLeadChildren([lead.id]);
      selectedIds.delete(lead.id);
      saveState(); deleteRemoteLead(lead.id); render();
      showNotice(lead.nama + " dihapus.");
    } else if (btn.dataset.action === "done-followup") {
      const followup = setFollowupDone(btn.dataset.id, true);
      if (followup) {
        syncFollowup(followup);
        syncLead(lead);
      } else {
        lead.followupSelesai = true;
        saveState(); syncLead(lead);
      }
      render();
      showNotice("Follow-up " + lead.nama + " ditandai selesai.");
    }
  });

  window.addEventListener("storage", (e) => {
    if (!sbUser || !state.ownerId) return; // gerbang login: abaikan
    if (e.key !== storageKeyFor(state.ownerId)) return;
    if (!document.getElementById("modalBackdrop").hidden) return;
    /* Jangan timpa isian form detail yang belum disimpan. */
    if (currentView === "detail") return;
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
  setAuthGate("checking", "Memeriksa sesi login…",
    "Sebentar, kami memastikan akun Anda.");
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
    purchaseToDb, dbToPurchase, attachmentToDb, dbToAttachment,
    followupToDb, dbToFollowup, followupsForLead, nearestFollowup,
    addFollowupRecord, setFollowupDone, deleteFollowupRecord,
    pendingFollowups, followupDue, dueFollowups, isJanganDihubungi,
    syncFollowups, syncFollowup, deleteRemoteFollowup, viewAktivitas,
    setAktivitasFilter: (v) => { aktivitasFilter = v; },
    purchasesForLead, totalPembelian, addPurchaseRecord, deletePurchaseRecord,
    attachmentsForLead, addAttachmentRecord, deleteAttachmentRecord,
    validateAttachmentFile, ATTACHMENT_MAX_PER_LEAD, viewDetail, detailTimeline, gatewayTimeline, applyDetailDraft,
    syncPurchases, syncPurchase, syncAttachments, syncAttachment,
    deleteRemotePurchase, deleteRemoteAttachment, cleanupLeadChildren,
    uploadAttachment, routeFromHash, hashForCurrentView,
    getDetailState: () => ({ leadId: detailLeadId, tab: detailTab, returnView: detailReturnView }),
    setDetailState: (leadId, tab, returnView) => {
      detailLeadId = leadId; detailTab = tab || "tindak";
      detailReturnView = returnView || "crm"; detailDraft = null; detailWaDraft = null;
    },
    dedupeLeadsByPhone, SAMPLE_CSV, CSV_HEADERS,
    TEMPLATE_CSV_HEADERS, TEMPLATE_CSV_ROWS, templateCSVText, validateCSVText,
    missingRequiredColumns, headerIndex, emptyImportActions,
    /* Untuk pengujian Node: logika proyek/filter/laporan + client palsu. */
    importCSVText, addManualLead, openManualProspekModal, createProject, createProjectFromTanpa, openTanpaProjectName, findProjectByName, openImportModal, updateProject, deleteProject,
    projectById, projectLeads, projectStats, projectReportRows,
    prospekPool, filteredProspek, viewDashboard, viewProyek, viewProspek,
    viewCRM, crmHeaderControls, crmPipeline, viewLaporan, crmProjectMeta, broadcastRecipientPool, syncProjects, syncProject, deleteRemoteProject, deleteRemoteLead,
    deleteRemoteLeadsByIds, prospekFilterSummary, openProspekBulkDeleteConfirm,
    getSelectedIds: () => selectedIds,
    syncLeads, syncTemplates, deleteRemoteTemplate, viewTemplate, openTemplateCreate, templateNameTaken,
    stageToDb, dbToStage, syncStages, applyFunnelStages, validateFunnelDraft, openFunnelEditor,
    firstStageName, secondStageName, dealStageName, isDealStage, isLostStage, progressRank,
    getStatuses: () => STATUSES.slice(),
    processOutbox, readOutbox, loadRemoteData, handleSession, prospekFilter, crmFilter,
    loginUrlWithNext, redirectToLogin, setAuthGate,
    getAuthGateState: () => authGateState,
    isRedirectingToLogin: () => redirectingToLogin,
    getSessionGeneration: () => sessionGeneration,
    setSessionGeneration: (n) => { sessionGeneration = n; },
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
      authGateState = user ? "ready" : "checking";
      loadingForUserId = null; redirectingToLogin = false;
      projectsTableMissing = false; leadsColumnsMissing = false;
      purchasesTableMissing = false; followupsTableMissing = false;
      stagesTableMissing = false; stagesMigrationNoticeShown = false;
      migrationNoticeShown = false; purchasesMigrationNoticeShown = false;
      followupsMigrationNoticeShown = false;
    },
  };
}
