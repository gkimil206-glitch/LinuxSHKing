"use strict";
/* ===== Aplikasi versi web (Firefox, Chrome, YouTube), pemasang aplikasi .zip =====
   Daftar aplikasi dibatasi: hanya ALLOWED yang tampil di menu, start, dan dok.
   Aplikasi .zip yang dipasang disimpan di Rumah/Aplikasi (File Manager) dan
   HTML-nya disimpan di SharedPreferences supaya tetap ada setelah aplikasi ditutup. */

const Custom = (function () {
  const ALLOWED = ["files", "terminal", "calc", "settings", "firefox", "chrome", "youtube"];
  const REQUIRED = ["linuxemu.ex", "linux.html", "linuxstyle.css", "linuxapp.js", "pekage.js", "linuxaxo.txt"];
  const REG_KEY = "lsk_apps";

  /* ---------- penyimpanan: SharedPreferences lewat bridge, cadangan localStorage ---------- */
  function kvGet(key) {
    try { if (window.Android && typeof Android.spGet === "function") return Android.spGet(key) || ""; } catch (e) {}
    try { return localStorage.getItem(key) || ""; } catch (e) { return ""; }
  }
  function kvSet(key, val) {
    try { if (window.Android && typeof Android.spSet === "function") Android.spSet(key, val); } catch (e) {}
    try { localStorage.setItem(key, val); } catch (e) {}
  }
  function readRegistry() {
    try { return JSON.parse(kvGet(REG_KEY) || "[]"); } catch (e) { return []; }
  }
  function writeRegistry(list) { kvSet(REG_KEY, JSON.stringify(list)); }

  /* ---------- aplikasi web: URL bar + GO + halaman dalam frame ---------- */
  function webMount(name, startUrl) {
    return function (w) {
      const input = document.createElement("input");
      input.className = "inp wa-url";
      input.type = "text";
      input.placeholder = "Enter URL...";
      input.autocomplete = "off";
      input.spellcheck = false;
      const go = document.createElement("button");
      go.className = "btn";
      go.type = "button";
      go.textContent = "GO";
      const bar = document.createElement("div");
      bar.className = "wa-bar";
      bar.style.cssText = "display:flex;gap:8px;padding:8px;";
      input.style.cssText = "flex:1;min-width:0;";
      bar.append(input, go);
      const note = document.createElement("div");
      note.className = "wa-note";
      note.style.cssText = "font-size:12px;opacity:.7;padding:0 8px 6px;";
      note.textContent = "Situs yang melarang ditampilkan di dalam frame tidak akan muncul.";
      const frame = document.createElement("iframe");
      frame.className = "wa-frame";
      frame.style.cssText = "flex:1;width:100%;border:0;background:#fff;";
      frame.referrerPolicy = "no-referrer";
      w.body.style.cssText = "display:flex;flex-direction:column;height:100%;";
      w.body.append(bar, note, frame);

      const load = raw => {
        let u = String(raw || "").trim();
        if (!u) return;
        if (!/^https?:\/\//i.test(u)) u = "https://" + u;
        input.value = u;
        frame.src = u;
        w.setTitle(name + " – " + u.replace(/^https?:\/\//i, "").split("/")[0]);
      };
      go.addEventListener("click", () => load(input.value));
      input.addEventListener("keydown", e => { if (e.key === "Enter") load(input.value); });
      load(startUrl);
      return {};
    };
  }

  /* ---------- aplikasi hasil install: berkas digabung jadi satu HTML ---------- */
  function inlineApp(files) {
    let html = files["linux.html"];
    html = html.replace(/<link\s+[^>]*href="([^"]+)"[^>]*>/g,
      (m, href) => files[href] != null ? "<style>" + files[href] + "</style>" : m);
    html = html.replace(/<script\s+src="([^"]+)"\s*><\/script>/g,
      (m, src) => files[src] != null ? "<script>" + files[src] + "<\/script>" : m);
    return html;
  }

  function installedMount(app) {
    return function (w) {
      const frame = document.createElement("iframe");
      frame.className = "wa-frame";
      frame.style.cssText = "width:100%;height:100%;border:0;background:#000;";
      frame.setAttribute("sandbox", "allow-scripts allow-forms");
      frame.srcdoc = app.html;
      w.body.style.cssText = "height:100%;";
      w.body.appendChild(frame);
      w.setTitle(app.name);
      return {};
    };
  }

  function registerInstalled(app) {
    const id = "app-" + app.slug;
    if (Apps.map[id]) return;
    Apps.reg({ id, name: app.name, icon: FI.file, w: 900, h: 600, multi: false, mount: installedMount(app) });
    if (!Apps.order.includes(id)) Apps.order.push(id);
  }

  /* ---------- zip: baca direktori pusat, lalu isi tiap berkas ---------- */
  async function unpack(raw, method, name) {
    if (method === 0) return new TextDecoder().decode(raw);
    if (method === 8) {
      if (typeof DecompressionStream === "undefined")
        throw new Error("browser ini belum mendukung zip terkompresi (" + name + ")");
      const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return await new Response(stream).text();
    }
    throw new Error("metode kompresi zip tidak didukung: " + name);
  }

  async function readZip(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 22 - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("berkas bukan zip yang valid");
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const files = {};
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("direktori zip rusak");
      const method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true);
      const xlen = dv.getUint16(p + 30, true);
      const clen = dv.getUint16(p + 32, true);
      const lho = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
      p += 46 + nlen + xlen + clen;
      if (name.endsWith("/")) continue;
      if (dv.getUint32(lho, true) !== 0x04034b50) throw new Error("data zip rusak: " + name);
      const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
      files[name] = await unpack(u8.subarray(start, start + csize), method, name);
    }
    return files;
  }

  /* zip boleh berisi satu folder pembungkus: "nama/linux.html" -> "linux.html" */
  function stripWrapper(files) {
    if (files["linux.html"] != null) return files;
    const keys = Object.keys(files);
    const prefix = keys.length && keys[0].includes("/") ? keys[0].slice(0, keys[0].indexOf("/") + 1) : "";
    if (!prefix || !keys.every(k => k.startsWith(prefix))) return files;
    const out = {};
    keys.forEach(k => { out[k.slice(prefix.length)] = files[k]; });
    return out;
  }

  function slugOf(s) {
    return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "app";
  }

  function appNameOf(files, fallback) {
    const m = /^\s*name\s*=\s*(.+)$/m.exec(files["linuxemu.ex"] || "");
    return m ? m[1].trim() : fallback;
  }

  async function installBuffer(buf, fileName) {
    const files = stripWrapper(await readZip(buf));
    const missing = REQUIRED.filter(f => files[f] == null);
    if (missing.length) throw new Error("berkas wajib tidak ada di dalam zip: " + missing.join(", "));

    const base = fileName.replace(/\.zip$/i, "");
    const name = appNameOf(files, base);
    const slug = slugOf(name);
    const html = inlineApp(files);

    // tampil di File Manager (Rumah/Aplikasi/<nama>/)
    const dir = FS.HOME + "/Aplikasi/" + slug;
    FS.mkdir(FS.HOME + "/Aplikasi", true);
    FS.mkdir(dir, true);
    Object.keys(files).forEach(path => FS.write(dir + "/" + path, files[path]));

    // simpan agar tetap ada setelah aplikasi ditutup
    const reg = readRegistry().filter(a => a.slug !== slug);
    reg.push({ slug, name, html });
    writeRegistry(reg);
    registerInstalled({ slug, name, html });
    return name;
  }

  function pickZip() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".zip,application/zip";
    input.addEventListener("change", async () => {
      const f = input.files && input.files[0];
      if (!f) return;
      try {
        const buf = await f.arrayBuffer();
        const name = await installBuffer(buf, f.name);
        Notif.push("Aplikasi terpasang", name + " ada di menu aplikasi dan di Rumah/Aplikasi", IC.files);
      } catch (e) {
        Notif.push("Gagal memasang aplikasi", (e && e.message) || "kesalahan tidak diketahui", IC.files);
      }
    });
    input.click();
  }

  /* ---------- daftar aplikasi ---------- */
  Apps.reg({ id: "firefox", name: "Firefox", icon: FI.browser, w: 960, h: 620, multi: true,
    mount: webMount("Firefox", "https://www.google.com/") });
  Apps.reg({ id: "chrome", name: "Chrome", icon: FI.browser, w: 960, h: 620, multi: true,
    mount: webMount("Chrome", "https://www.google.com/") });
  Apps.reg({ id: "youtube", name: "YouTube", icon: FI.browser, w: 960, h: 620, multi: true,
    mount: webMount("YouTube", "https://www.youtube.com/") });

  readRegistry().forEach(registerInstalled);

  // sembunyikan aplikasi di luar daftar (menu, start, dok, dan pencarian ikut tersaring)
  Apps.order = Apps.order.filter(id => ALLOWED.includes(id) || id.indexOf("app-") === 0);

  return { pickZip, installBuffer, readZip, slugOf };
})();

window.LSKInstall = { pick: () => Custom.pickZip() };
