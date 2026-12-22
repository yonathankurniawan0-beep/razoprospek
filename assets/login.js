"use strict";
/* RazoProspek — halaman login (Supabase Auth).
   Memakai konfigurasi dan storage key default Supabase yang sama dengan
   app.html, jadi sesi dari halaman ini terbaca di aplikasi. */

(function () {
  var mode = "masuk"; // "masuk" | "daftar"
  var client = null;
  var busy = false;

  var els = {
    title: document.getElementById("loginTitle"),
    lead: document.getElementById("loginLead"),
    notice: document.getElementById("loginNotice"),
    sessionBox: document.getElementById("sessionBox"),
    sessionEmail: document.getElementById("sessionEmail"),
    signOutBtn: document.getElementById("signOutBtn"),
    authBox: document.getElementById("authBox"),
    tabMasuk: document.getElementById("tabMasuk"),
    tabDaftar: document.getElementById("tabDaftar"),
    form: document.getElementById("authForm"),
    email: document.getElementById("authEmail"),
    password: document.getElementById("authPassword"),
    submitBtn: document.getElementById("submitBtn"),
    googleBtn: document.getElementById("googleBtn"),
    googleBtnLabel: document.getElementById("googleBtnLabel"),
    switchText: document.getElementById("loginSwitch"),
  };

  /* Tab terakhir di aplikasi (disimpan app.js) agar setelah login
     pengguna kembali ke halaman yang terakhir ditempati. */
  function appUrl() {
    /* Tujuan setelah login dari gerbang aplikasi (app.html?next=...):
       hanya terima app.html + hash tab/detail yang aman. */
    try {
      var next = new URLSearchParams(window.location.search).get("next") || "";
      if (/^app\.html(#[a-z0-9][a-z0-9/_-]*)?$/i.test(next)) return next;
    } catch (e) {}
    try {
      var saved = JSON.parse(localStorage.getItem("toolsProspekWebsite.ui.v1") || "null");
      var views = ["dashboard", "proyek", "prospek", "crm", "aktivitas", "template", "laporan"];
      if (saved && views.indexOf(saved.view) !== -1) return "app.html#" + saved.view;
    } catch (e) {}
    return "app.html";
  }
  document.querySelectorAll('a[href="app.html"]').forEach(function (a) {
    a.setAttribute("href", appUrl());
  });

  function showNotice(message, isError) {
    els.notice.textContent = message;
    els.notice.className = "notice login-notice" + (isError ? " error" : "");
    els.notice.hidden = false;
  }

  function hideNotice() {
    els.notice.hidden = true;
  }

  function setMode(next, updateHash) {
    if (busy) return;
    mode = next === "daftar" ? "daftar" : "masuk";
    var daftar = mode === "daftar";
    els.tabMasuk.classList.toggle("active", !daftar);
    els.tabDaftar.classList.toggle("active", daftar);
    els.tabMasuk.setAttribute("aria-pressed", String(!daftar));
    els.tabDaftar.setAttribute("aria-pressed", String(daftar));
    els.title.textContent = daftar ? "Daftar akun RazoProspek" : "Masuk ke RazoProspek";
    document.title = (daftar ? "Daftar" : "Masuk") + " — RazoProspek";
    els.lead.textContent = daftar
      ? "Buat akun agar prospek, CRM, dan template Anda tersimpan di database Supabase dan bisa diakses dari perangkat mana pun."
      : "Masuk untuk menyimpan prospek, CRM, dan template Anda di database Supabase dan mengaksesnya dari perangkat mana pun.";
    els.submitBtn.textContent = daftar ? "Daftar" : "Masuk";
    els.password.setAttribute("autocomplete", daftar ? "new-password" : "current-password");
    els.switchText.innerHTML = daftar
      ? 'Sudah punya akun? <a href="login.html" id="switchLink">Masuk di sini</a>.'
      : 'Belum punya akun? <a href="login.html#daftar" id="switchLink">Daftar di sini</a>.';
    var link = document.getElementById("switchLink");
    if (link) {
      link.addEventListener("click", function (e) {
        e.preventDefault();
        setMode(daftar ? "masuk" : "daftar", true);
      });
    }
    if (updateHash) {
      var hash = daftar ? "#daftar" : "";
      if (window.location.hash !== hash) {
        history.replaceState(null, "", window.location.pathname + window.location.search + hash);
      }
    }
  }

  function setBusy(value) {
    busy = value;
    els.submitBtn.disabled = value || !client;
    els.googleBtn.disabled = value || !client;
    els.email.disabled = value;
    els.password.disabled = value;
    els.tabMasuk.disabled = value;
    els.tabDaftar.disabled = value;
    var link = document.getElementById("switchLink");
    if (link) link.style.pointerEvents = value ? "none" : "";
    if (value) {
      els.submitBtn.textContent = mode === "daftar" ? "Mendaftarkan…" : "Memproses masuk…";
    } else {
      els.submitBtn.textContent = mode === "daftar" ? "Daftar" : "Masuk";
    }
  }

  /* Terjemahkan pesan error Supabase Auth yang umum ke Bahasa Indonesia. */
  function translateError(error) {
    var msg = (error && error.message) || String(error || "");
    var lower = msg.toLowerCase();
    if (lower.indexOf("invalid login credentials") !== -1) {
      return "Email atau password salah. Periksa kembali, atau daftar bila belum punya akun.";
    }
    if (lower.indexOf("email not confirmed") !== -1) {
      return "Email belum dikonfirmasi. Buka tautan konfirmasi di email Anda, lalu masuk lagi.";
    }
    if (lower.indexOf("user already registered") !== -1 || lower.indexOf("already been registered") !== -1) {
      return "Email ini sudah terdaftar. Silakan masuk, bukan daftar lagi.";
    }
    if (lower.indexOf("password should be at least") !== -1) {
      return "Password terlalu pendek. Gunakan minimal 6 karakter.";
    }
    if (lower.indexOf("unable to validate email") !== -1 || lower.indexOf("invalid email") !== -1) {
      return "Alamat email tidak valid. Periksa kembali penulisannya.";
    }
    if (lower.indexOf("rate limit") !== -1 || lower.indexOf("too many requests") !== -1) {
      return "Terlalu banyak percobaan. Tunggu sebentar, lalu coba lagi.";
    }
    if (lower.indexOf("failed to fetch") !== -1 || lower.indexOf("network") !== -1) {
      return "Koneksi ke server gagal. Periksa internet Anda, lalu coba lagi.";
    }
    if (lower.indexOf("signups not allowed") !== -1) {
      return "Pendaftaran akun baru sedang tidak dibuka. Hubungi pengelola RazoProspek.";
    }
    if (lower.indexOf("provider is not enabled") !== -1 || lower.indexOf("unsupported provider") !== -1) {
      return "Login dengan Google belum diaktifkan. Gunakan email dan password dulu.";
    }
    return msg || "Terjadi kesalahan. Coba lagi.";
  }

  function showSession(user) {
    els.sessionEmail.textContent = "Anda sudah masuk sebagai " + (user.email || "");
    els.sessionBox.hidden = false;
    els.authBox.hidden = true;
    els.title.textContent = "Anda sudah masuk";
    document.title = "Akun — RazoProspek";
    els.lead.textContent = window.location.hash === "#daftar"
      ? "Anda sudah masuk. Lanjutkan ke aplikasi, atau keluar dulu bila ingin mendaftarkan akun lain."
      : "Sesi akun Anda masih aktif di browser ini. Lanjutkan ke aplikasi untuk mengelola prospek.";
  }

  function showAuthForm() {
    els.sessionBox.hidden = true;
    els.authBox.hidden = false;
    setMode(mode, false);
  }

  function initClient() {
    var cfg = window.RAZOPROSPEK_SUPABASE;
    if (!cfg || !cfg.url || !cfg.publishableKey ||
        !window.supabase || typeof window.supabase.createClient !== "function") {
      client = null;
      showNotice(
        "Layanan login tidak tersedia (library Supabase gagal dimuat, mungkin koneksi internet bermasalah). " +
        "Periksa koneksi internet Anda, lalu muat ulang halaman ini.",
        true
      );
      els.submitBtn.disabled = true;
      els.googleBtn.disabled = true;
      return false;
    }
    try {
      /* Storage key default Supabase — sama dengan app.html. */
      client = window.supabase.createClient(cfg.url, cfg.publishableKey);
    } catch (e) {
      client = null;
      showNotice("Layanan login tidak tersedia: " + e.message + ". Coba muat ulang halaman.", true);
      els.submitBtn.disabled = true;
      els.googleBtn.disabled = true;
      return false;
    }
    return true;
  }

  els.tabMasuk.addEventListener("click", function () { hideNotice(); setMode("masuk", true); });
  els.tabDaftar.addEventListener("click", function () { hideNotice(); setMode("daftar", true); });
  [els.tabMasuk, els.tabDaftar].forEach(function (tab, idx, tabs) {
    tab.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      var next = tabs[(idx + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
      next.focus();
      next.click();
    });
  });
  window.addEventListener("hashchange", function () {
    setMode(window.location.hash === "#daftar" ? "daftar" : "masuk", false);
  });

  els.form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (busy) return;
    if (!client) {
      showNotice("Layanan login tidak tersedia. Coba muat ulang halaman.", true);
      return;
    }
    var email = els.email.value.trim();
    var password = els.password.value;
    if (!email || email.indexOf("@") === -1) {
      showNotice("Isi alamat email yang valid.", true);
      els.email.focus();
      return;
    }
    if (password.length < 6) {
      showNotice("Password minimal 6 karakter.", true);
      els.password.focus();
      return;
    }
    hideNotice();
    setBusy(true);

    var requestMode = mode;
    var request = requestMode === "daftar"
      ? client.auth.signUp({ email: email, password: password })
      : client.auth.signInWithPassword({ email: email, password: password });

    request.then(function (result) {
      setBusy(false);
      if (result.error) {
        showNotice((requestMode === "daftar" ? "Gagal daftar: " : "Gagal masuk: ") + translateError(result.error), true);
        return;
      }
      if (requestMode === "daftar" && !(result.data && result.data.session)) {
        showNotice("Pendaftaran diterima. Cek email Anda dan klik tautan konfirmasi, lalu masuk di sini.", false);
        setMode("masuk", true);
        return;
      }
      showNotice("Berhasil " + (requestMode === "daftar" ? "daftar" : "masuk") + " sebagai " + email + ". Mengarahkan ke aplikasi…", false);
      window.location.href = appUrl();
    }).catch(function (err) {
      setBusy(false);
      showNotice("Gagal terhubung: " + translateError(err), true);
    });
  });

  /* Login dengan Google (OAuth). Setelah Google selesai, Supabase
     mengarahkan kembali ke app.html — sama seperti alur login email —
     dan sesi terbaca otomatis di sana (getSession/onAuthStateChange). */
  els.googleBtn.addEventListener("click", function () {
    if (busy) return;
    if (!client) {
      showNotice("Layanan login tidak tersedia. Coba muat ulang halaman.", true);
      return;
    }
    hideNotice();
    setBusy(true);
    els.googleBtnLabel.textContent = "Mengarahkan ke Google…";
    client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: new URL("app.html", window.location.href).href },
    }).then(function (result) {
      /* Bila berhasil, browser langsung diarahkan ke Google;
         kode di bawah hanya jalan bila ada error sebelum redirect. */
      if (result && result.error) {
        setBusy(false);
        els.googleBtnLabel.textContent = "Masuk dengan Google";
        showNotice("Gagal masuk dengan Google: " + translateError(result.error), true);
      }
    }).catch(function (err) {
      setBusy(false);
      els.googleBtnLabel.textContent = "Masuk dengan Google";
      showNotice("Gagal terhubung: " + translateError(err), true);
    });
  });

  els.signOutBtn.addEventListener("click", function () {
    if (!client) return;
    els.signOutBtn.disabled = true;
    client.auth.signOut().then(function (result) {
      els.signOutBtn.disabled = false;
      if (result.error) {
        showNotice("Gagal keluar: " + translateError(result.error), true);
        return;
      }
      hideNotice();
      showAuthForm();
      showNotice("Anda sudah keluar. Masuk lagi kapan pun untuk mengakses database Anda.", false);
    }).catch(function (err) {
      els.signOutBtn.disabled = false;
      showNotice("Gagal keluar: " + translateError(err), true);
    });
  });

  setMode(window.location.hash === "#daftar" ? "daftar" : "masuk", false);
  if (initClient()) {
    client.auth.getSession().then(function (result) {
      if (result && result.error) {
        showNotice("Gagal memeriksa sesi login: " + translateError(result.error), true);
        return;
      }
      var session = result && result.data ? result.data.session : null;
      if (session && session.user) showSession(session.user);
    }).catch(function (err) {
      showNotice("Gagal memeriksa sesi login: " + translateError(err), true);
    });
  }
})();
