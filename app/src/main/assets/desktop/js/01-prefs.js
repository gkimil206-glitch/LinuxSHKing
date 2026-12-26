"use strict";
/* ===== Preferensi: bahasa (terjemahan saat tampil), kerapatan layar virtual,
   inset notch dari Android, sumber input (jari / trackpad), tema ikon, dok. ===== */

/* ---------- Bahasa ----------
   Teks UI ditulis dalam Bahasa Indonesia. Daftar LANG_PAIRS (01-lang.js) memetakan
   setiap teks ke versi Inggris. Penerjemah bekerja di dua arah dan dijalankan ke
   seluruh DOM (termasuk elemen baru lewat MutationObserver). */
const I18N = (function () {
  const TO_EN = Object.create(null), TO_ID = Object.create(null);
  LANG_PAIRS.forEach(p => { TO_EN[p[0]] = p[1]; TO_ID[p[1]] = p[0]; });
  const ATTRS = ["title", "aria-label", "placeholder", "data-tip"];
  function tr(k) {
    const map = S.lang === "en" ? TO_EN : TO_ID;
    return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : k;
  }
  function fixText(n) {
    const t = n.nodeValue;
    if (!t) return;
    const k = t.trim();
    if (!k) return;
    const v = tr(k);
    if (v !== k) n.nodeValue = t.replace(k, v);
  }
  function fixAttrs(el) {
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (!v) continue;
      const k = v.trim(), t = tr(k);
      if (t !== k) el.setAttribute(a, t);
    }
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { fixText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) fixAttrs(root);
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n;
    while ((n = tw.nextNode())) {
      if (n.nodeType === 3) fixText(n);
      else fixAttrs(n);
    }
  }
  let mo = null;
  function observe() {
    if (mo || !window.MutationObserver) return;
    mo = new MutationObserver(list => {
      for (const m of list) {
        if (m.type === "characterData") { fixText(m.target); continue; }
        m.addedNodes.forEach(walk);
      }
    });
    mo.observe(document.body, {childList: true, subtree: true, characterData: true});
  }
  function apply(lang) {
    document.documentElement.lang = lang === "en" ? "en" : "id";
    walk(document.body);
  }
  return {
    tr, walk, observe, apply,
    get lang() { return S.lang; },
    set(lang) {
      if (lang !== "en" && lang !== "id") return;
      S.set("lang", lang);
    }
  };
})();
S.on("lang", v => { I18N.apply(v); if (typeof Shell !== "undefined" && Shell.refreshIcons) Shell.refreshIcons(); });

/* ---------- Kerapatan layar virtual ----------
   S.dens = lebar desktop logis (px CSS) yang dipakai. Lewat meta viewport WebView, halaman
   dirender seolah-olah selebar itu, sehingga ikon, teks, dan jendela ikut mengecil.
   0 = ikuti lebar layar perangkat (normal). */
const Dens = {
  PRESETS: [["1280x720", "1280×720"], ["1366x768", "1366×768"], ["1600x900", "1600×900"], ["1920x1080", "1920×1080"], ["2560x1440", "2560×1440"], ["0x0", "Asli perangkat"]],
  timer: 0, vt: 0,
  /* Lebar layout yang diharapkan (px CSS). 0 = ikuti lebar layar perangkat. */
  want() { return S.dens > 0 ? S.dens : Math.round(screen.width || innerWidth); },
  /* Terapkan beberapa perubahan sekaligus (mis. lebar dan tinggi) dalam satu kali kerja. */
  apply(now) {
    clearTimeout(this.timer);
    if (now) this.run(); else this.timer = setTimeout(() => this.run(), 40);
  },
  run() {
    Native.setLayout(S.dens, S.resH);
    this.setMeta();
    this.verify();
  },
  /* WebView tidak memproses ulang <meta viewport> bila atributnya hanya diubah lewat setAttribute, dan
     "initial-scale=1" mengunci lebar ke lebar layar. Karena itu elemen meta diganti dengan yang baru,
     tanpa initial-scale; minimum-scale kecil agar lebar sampai 8000 px tetap bisa dipakai. */
  setMeta() {
    const old = document.getElementById("vp");
    const m = document.createElement("meta");
    m.id = "vp";
    m.name = "viewport";
    const w = S.dens > 0 ? "width=" + S.dens : "width=device-width";
    m.content = w + ",minimum-scale=0.05,maximum-scale=5,user-scalable=no,viewport-fit=cover";
    if (old) old.replaceWith(m); else document.head.appendChild(m);
  },
  /* Setelah meta diganti, lebar halaman harus sama dengan yang diminta. Bila WebView masih menolak,
     halaman dimuat ulang satu kali (pengaturan sudah tersimpan di berkas) agar nilai pasti dipakai. */
  verify() {
    const want = this.want();
    clearTimeout(this.vt);
    this.vt = setTimeout(() => {
      const got = innerWidth;
      if (Math.abs(got - want) <= Math.max(3, want * 0.01)) { this.after(); return; }
      const mark = "#dens=" + want;
      if (Native.has && location.hash !== mark) {
        try { history.replaceState(null, "", mark); } catch (e) {}
        if (typeof Persist !== "undefined") Persist.save();
        Notif.push("Menerapkan tampilan", "Memuat ulang desktop untuk ukuran " + want + " px", IC.settings);
        setTimeout(() => Native.reloadPage(), 350);
      } else this.after();
    }, 380);
    this.after();
  },
  after() {
    if (typeof WM !== "undefined") WM.fit();
    if (typeof Cur !== "undefined") Cur.setSize(S.curSize);
    Native.setCssWidth(innerWidth);
    window.dispatchEvent(new Event("dens"));
  },
  /* px logis per dp layar: dipakai untuk menyesuaikan ukuran yang berasal dari perangkat */
  ld() { return Math.max(1, innerWidth / Math.max(1, screen.width || innerWidth)); }
};
S.on("dens", () => Dens.apply());
S.on("resH", () => Dens.apply());
addEventListener("resize", () => { Native.setCssWidth(innerWidth); });

/* Halaman tetap: tanpa zoom cubit/ctrl+roda dan tanpa geser halaman */
["gesturestart", "gesturechange", "gestureend"].forEach(t => document.addEventListener(t, e => e.preventDefault(), {passive: false}));
document.addEventListener("wheel", e => { if (e.ctrlKey && e.isTrusted) e.preventDefault(); }, {passive: false});

/* Inset dari Android (notch dan gesture bar) dikirim dalam dp */
window.__insets = function (t, r, b, l) {
  const k = Dens.ld(), st = document.documentElement.style;
  st.setProperty("--it", (t * k).toFixed(1) + "px");
  st.setProperty("--ir", "0px");
  st.setProperty("--ib", (b * k).toFixed(1) + "px");
  st.setProperty("--il", "0px");
  if (typeof WM !== "undefined") WM.fit();
};

/* Sumber input dari Android: "pad" (trackpad/mouse) atau "touch" (jari). */
window.__src = function (s) { document.documentElement.dataset.src = s; };

/* ---------- Tema ikon ---------- */
const Themes = {
  NAMES: [["ubuntu", "Ubuntu Linux"], ["mac", "Mac"], ["windows", "Windows"]],
  FOLD: {ubuntu: "", mac: "#7fb6ec", windows: "#f2b632"},
  set(name) {
    if (name !== "custom") ICON_THEME = name;
    S.set("iconTheme", name);
    const f = this.FOLD[ICON_THEME] || "";
    if (f) document.documentElement.style.setProperty("--fold", f);
    else document.documentElement.style.removeProperty("--fold");
    applyIconOverrides();
    if (typeof Shell !== "undefined" && Shell.refreshIcons) Shell.refreshIcons();
  },
  /* muat tema ikon dari berkas .json: {"icons": {"files": "<svg ...>", ...}} */
  async loadFile() {
    const fs = await Pick.files(".json,application/json", false);
    const f = fs[0];
    if (!f) return false;
    try {
      const data = JSON.parse(await f.text());
      const src = data && data.icons;
      if (!src || typeof src !== "object") throw new Error("format");
      const ok = {};
      Object.keys(src).forEach(k => {
        const v = String(src[k] || "");
        if (/^[a-z]+$/.test(k) && /^<svg[\s>]/i.test(v) && !/<script|on\w+=|javascript:|<foreignObject/i.test(v)) ok[k] = v;
      });
      if (!Object.keys(ok).length) throw new Error("kosong");
      ICON_OVR = ok;
      S.set("iconTheme", "custom");
      applyIconOverrides();
      if (typeof Shell !== "undefined" && Shell.refreshIcons) Shell.refreshIcons();
      Notif.push("Tema ikon dimuat", Object.keys(ok).length + " ikon ditimpa", IC.settings);
      return true;
    } catch (e) {
      Notif.push("Tema ikon tidak valid", "Berkas harus berisi \"icons\" dengan SVG", IC.settings);
      return false;
    }
  }
};

/* ---------- Dok ---------- */
const Panel = {
  SIZES: [["s", "Kecil"], ["n", "Normal"], ["l", "Besar"]],
  /* terapkan saja (dipanggil dari listener S, jangan memanggil S.set di sini) */
  applySize(v) {
    const c = document.documentElement.classList;
    c.toggle("dock-s", v === "s");
    c.toggle("dock-l", v === "l");
    if (typeof WM !== "undefined") WM.fit();
  },
  /* gaya dok: "full" = bilah penuh di bawah, "center" = pill mengambang di tengah (seperti dok XFCE) */
  applyStyle(v) {
    document.documentElement.classList.toggle("dock-center", v === "center");
  },
  applyAuto(on) {
    document.documentElement.classList.toggle("dock-auto", !!on);
    const d = $("#dock");
    if (d && !on) d.classList.remove("show");
    if (typeof WM !== "undefined") WM.fit();
  }
};
S.on("dock", v => Panel.applySize(v));
S.on("dockAuto", v => Panel.applyAuto(v));
/* ukuran dan label ikon desktop: hanya kelas CSS pada <html> */
S.on("icoSize", v => { const c = document.documentElement.classList; c.toggle("ico-s", v === "s"); c.toggle("ico-l", v === "l"); try { Shell.drawIcons(); } catch (e) {} });
S.on("icoLabels", v => { document.documentElement.classList.toggle("ico-nolabel", !v); try { Shell.drawIcons(); } catch (e) {} });
S.on("wallSound", () => { if (typeof Wall !== "undefined") Wall.apply(); });
S.on("dockStyle", v => Panel.applyStyle(v));
