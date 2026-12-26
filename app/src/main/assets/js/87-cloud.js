"use strict";
/* ===== Penyimpanan cloud (Firebase Realtime Database via REST) =====
   Berkas teks di folder rumah (/home/pengguna) disimpan per akun di /files/{user}/{kunci}.
   - Saat masuk: berkas cloud diunduh dan dimuat ke desktop.
   - Selama dipakai: perubahan diunggah otomatis tiap 5 detik, dan saat aplikasi ditutup.
   - Berkas yang dihapus di desktop ikut dihapus di cloud.
   Batasan: berkas gambar/biner tidak diunggah (hanya teks), maks. 512 KB per berkas. */
const Cloud = (function () {
  const DB = "https://app-vortex-default-rtdb.asia-southeast1.firebasedatabase.app";
  const MAX = 512000, INTERVAL = 5000;
  let user = null, timer = 0, busy = false;
  let last = Object.create(null);

  const enc = s => encodeURIComponent(s).replace(/\./g, "%2E");
  const dec = s => decodeURIComponent(s);
  function req(method, path, body) {
    return fetch(DB + "/" + path + ".json", {
      method, headers: {"Content-Type": "application/json"},
      body: body === undefined ? undefined : JSON.stringify(body)
    }).then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.status === 204 ? null : r.json(); });
  }

  /* kumpulkan isi folder rumah yang akan diunggah */
  function collect() {
    const out = Object.create(null);
    const home = FS.get(FS.HOME);
    if (!home) return out;
    (function walk(node, rel) {
      Object.keys(node.c).forEach(name => {
        const n = node.c[name];
        const p = rel ? rel + "/" + name : name;
        if (p.indexOf(".local/share/Trash") === 0) return;
        if (n.t === "d") {
          out[enc(p)] = {k: "d", mt: +n.mt || 0};
          walk(n, p);
        } else if (typeof n.d === "string" && n.d.length <= MAX) {
          out[enc(p)] = {k: "f", m: n.m || "text/plain", mt: +n.mt || 0, d: n.d};
        }
      });
    })(home, "");
    return out;
  }

  /* unggah yang berubah dan hapus yang sudah tidak ada */
  function push() {
    if (!user || busy) return Promise.resolve();
    busy = true;
    const cur = collect();
    const jobs = [];
    Object.keys(cur).forEach(key => {
      const v = cur[key];
      if (last[key] !== v.mt) {
        jobs.push(req("PUT", "files/" + user + "/" + key, v).then(() => { last[key] = v.mt; }).catch(() => {}));
      }
    });
    Object.keys(last).forEach(key => {
      if (!(key in cur)) {
        jobs.push(req("DELETE", "files/" + user + "/" + key).then(() => { delete last[key]; }).catch(() => {}));
      }
    });
    return Promise.all(jobs).finally(() => { busy = false; });
  }

  /* unduh seluruh isi cloud ke folder rumah */
  function pull() {
    return req("GET", "files/" + user).then(obj => {
      if (!obj) return true;
      const keys = Object.keys(obj).sort((a, b) => (obj[a].k === "d" ? 0 : 1) - (obj[b].k === "d" ? 0 : 1));
      keys.forEach(key => {
        const v = obj[key];
        const path = FS.HOME + "/" + dec(key);
        if (v.k === "d") {
          FS.mkdir(path, true);
        } else {
          FS.mkdir(FS.dirname(path), true);
          FS.write(path, v.d, v.m);
        }
        const node = FS.get(path);
        if (node) node.mt = new Date(v.mt || Date.now());
        last[key] = v.mt;
      });
      return true;
    });
  }

  /* status "selamat datang" per akun (/users/{user}/setup) */
  function isSetup() {
    if (!user) return Promise.resolve(false);
    return req("GET", "users/" + user + "/setup").then(v => v === true).catch(() => false);
  }
  function markSetup() {
    if (user) req("PUT", "users/" + user + "/setup", true).catch(() => {});
  }

  function start(u) {
    user = u;
    last = Object.create(null);
    const timeout = new Promise(r => setTimeout(() => r(false), 8000));
    return Promise.race([pull().catch(() => false), timeout]).then(ok => {
      if (!ok) {
        if (typeof Notif !== "undefined") Notif.push("Penyimpanan cloud", "Gagal memuat berkas dari cloud", IC.settings);
        return;
      }
      clearInterval(timer);
      timer = setInterval(push, INTERVAL);
    });
  }

  window.addEventListener("pagehide", () => { if (user) push(); });
  return {start, push, pull, isSetup, markSetup};
})();
