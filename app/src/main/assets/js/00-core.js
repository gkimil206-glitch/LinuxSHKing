"use strict";
/* ===== Inti: helper DOM, pengaturan (di memori), ikon, menu, dialog, notifikasi ===== */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const pad2 = n => (n < 10 ? "0" : "") + n;

/* h("div", {cls, text, html, style, on:{click}, data:{k}, attr...}, ...anak) */
function h(tag, a) {
  const e = document.createElement(tag);
  if (a) for (const k in a) {
    const v = a[k];
    if (v == null || v === false) continue;
    if (k === "cls") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k === "html") e.innerHTML = v;
    else if (k === "style") e.style.cssText = v;
    else if (k === "on") for (const t in v) e.addEventListener(t, v[t]);
    else if (k === "data") for (const d in v) e.dataset[d] = v[d];
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (let i = 2; i < arguments.length; i++) {
    const c = arguments[i];
    if (Array.isArray(c)) c.forEach(x => x != null && e.append(x.nodeType ? x : document.createTextNode(x)));
    else if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  }
  return e;
}

/* Pengaturan: hanya di memori (LinuxSHKing tidak menyimpan apa pun) */
const S = {
  dark: true, acc: "#e95420",
  wall: {t: "pin", i: 0, url: null, name: "Pinguin", path: ""},
  anim: true, tp: true, speed: 1.6, accel: true, curSize: 28,
  vol: 0.8, bright: 1, night: false, dnd: false,
  lang: "id", dens: 1280, resH: 0, iconTheme: "ubuntu", dock: "n", dockAuto: false,
  setup: false, user: {name: "", avatar: ""}, pass: null,
  icoPos: "{}", icoSize: "m", icoLabels: true, dockStyle: "", wallSound: false,
  _l: {},
  on(k, f) { (this._l[k] = this._l[k] || []).push(f); },
  set(k, v) { this[k] = v; (this._l[k] || []).forEach(f => f(v)); if (typeof Persist !== "undefined") Persist.touch(); }
};

/* Jembatan ke Java (MainActivity). Aman dipanggil di browser biasa. */
const Native = {
  has: typeof window.Android !== "undefined",
  appLang() { try { return String(window.Android.appLang() || ""); } catch (e) { return ""; } },
  openLsk() { try { window.Android.openLinuxTerminal(); } catch (e) {} },
  pending: new Map(),
  sequence: 0,
  /* Jembatan WebView mencocokkan method Java menurut JUMLAH argumen. Karena itu argumen yang tidak ada
     tidak boleh dikirim sebagai undefined (itu dihitung 1 argumen dan panggilan ditolak diam-diam). */
  call(m) {
    try {
      const f = window.Android && window.Android[m];
      if (f) return f.apply(window.Android, Array.prototype.slice.call(arguments, 1));
    } catch (e) {}
  },
  keyboard(on) { this.call("keyboard", !!on); },
  haptic() { this.call("haptic"); },
  exit() { this.call("exit"); },
  brightness(v) { this.call("brightness", v); },
  storage() { try { return !!(window.Android && window.Android.storage && window.Android.storage()); } catch (e) { return false; } },
  requestStorage() { this.call("requestStorage"); },
  listApps() { this.call("listApps"); },
  launch(pkg) { this.call("launch", String(pkg)); },
  openUrl(u) { this.call("openUrl", String(u)); },
  setPad(on) { this.call("setPad", !!on); },
  readConfig() { try { return window.Android && window.Android.readConfig ? String(window.Android.readConfig() || "") : ""; } catch (e) { return ""; } },
  writeConfig(s) { try { return !!(window.Android && window.Android.writeConfig && window.Android.writeConfig(s)); } catch (e) { return false; } },
  configPath() { try { return String(window.Android.configPath() || ""); } catch (e) { return ""; } },
  dataDir() { try { return String(window.Android.dataDir() || ""); } catch (e) { return ""; } },
  readImage(p) { try { return String(window.Android.readImage(p) || ""); } catch (e) { return ""; } },
  pickWallpaper() { return new Promise(res => { this.wallRes = res; this.call("pickWallpaper"); }); },
  openLinuxTerminal() { try { window.Android.openLinuxTerminal(); } catch (e) {} },
  shOK() { return !!(window.Android && typeof window.Android.shStart === "function"); },
  shStart(id, dir) { try { return !!window.Android.shStart(id, dir || ""); } catch (e) { return false; } },
  shWrite(id, line) { try { window.Android.shWrite(id, String(line)); } catch (e) {} },
  shStop(id) { try { window.Android.shStop(id); } catch (e) {} },
  setLayout(w, h) { try { window.Android.setLayout(w | 0, h | 0); } catch (e) {} },
  deviceInfo() { try { return JSON.parse(String(window.Android.deviceInfo() || "{}")); } catch (e) { return {}; } },
  sharedRoot() { try { return String(window.Android.sharedRoot() || ""); } catch (e) { return ""; } },
  readShared(p) { try { return String(window.Android.readShared(String(p)) || ""); } catch (e) { return ""; } },
  fsOp(op, a, b) { try { return String(window.Android.fsOp(String(op), String(a), String(b || "")) || ""); } catch (e) { return "Aplikasi belum siap"; } },
  listDir(p) { try { return String(window.Android.listDir(p) || "null"); } catch (e) { return "null"; } },
  pickFiles(accept, multiple) {
    return new Promise(res => {
      if (this.pickRes) this.pickRes([]);
      this.pickRes = res;
      try { window.Android.pickFiles(String(accept || ""), !!multiple); } catch (e) { this.pickRes = null; res([]); }
    });
  },
  pickAvatar() { return new Promise(res => { this.avatarRes = res; this.call("pickAvatar"); }); },
  /* Browser berjalan di dalam jendela LinuxSHKing (bukan activity lain) */
  openBrowser(u) { if (typeof WM !== "undefined" && Apps.map.browser) WM.open("browser", String(u)); else window.open(String(u), "_blank"); },
  reloadPage() { this.call("reloadPage"); },
  copy(t) { this.call("copy", String(t)); },
  setCssWidth(w) { this.call("setCssWidth", +w || 0); },
  /* browser native yang menempel di jendela (BrowserHost.java) */
  brCreate(id, url, desk) { this.call("brCreate", String(id), String(url || ""), !!desk); },
  brClose(id) { this.call("brClose", String(id)); },
  brLoad(id, url) { this.call("brLoad", String(id), String(url)); },
  brNav(id, cmd) { this.call("brNav", String(id), String(cmd)); },
  brLayout(id, l, t, w, h, cssW, vis, snap) { this.call("brLayout", String(id), +l, +t, +w, +h, +cssW, !!vis, !!snap); },
  brPtr(id, act, x, y, btn) { this.call("brPtr", String(id), String(act), +x, +y, btn | 0); },
  brWheel(id, x, y, dx, dy) { this.call("brWheel", String(id), +x, +y, +dx, +dy); },
  brHit(id) { try { return JSON.parse(String(window.Android.brHit(String(id)) || "{}")); } catch (e) { return {}; } },
  brZoom(id, dir) { this.call("brZoom", String(id), dir | 0); },
  brDesktop(id, on) { this.call("brDesktop", String(id), !!on); },
  brFocus(id) { this.call("brFocus", String(id)); },
  brCur(on, x, y, size, hx, hy) { this.call("brCur", !!on, +x, +y, +size, +hx, +hy); },
  hashPass(salt, p) { try { return String(window.Android.hashPass(salt, p) || ""); } catch (e) { return ""; } },
  checkPass(salt, p, hash) { try { return !!window.Android.checkPass(salt, p, hash); } catch (e) { return false; } },
  sinks: {}, seq: 0, wallRes: null, avatarRes: null, pickRes: null,
  exec(command) {
    if (!window.Android || !window.Android.exec) {
      return Promise.resolve({output: "Shell Android tidak tersedia.", code: -1});
    }
    const id = String(++this.sequence);
    return new Promise(resolve => {
      this.pending.set(id, resolve);
      try { window.Android.exec(id, command); }
      catch (e) { this.pending.delete(id); resolve({output: String(e), code: -1}); }
    });
  }
};
window.__nativeExec = (id, output, code) => {
  const resolve = Native.pending.get(id);
  if (resolve) { Native.pending.delete(id); resolve({output, code}); }
};
/* callback dari Java: pemilih wallpaper dan keluaran shell */
window.__wallPicked = (path, name) => { const r = Native.wallRes; Native.wallRes = null; if (r) r(path ? {path, name} : null); };
window.__shOut = (id, s) => { const f = Native.sinks[id]; if (f && f.out) f.out(s); };
window.__shExit = (id, code) => { const f = Native.sinks[id]; if (f && f.exit) f.exit(code); };
/* izin penyimpanan berubah (kembali dari layar pengaturan Android) */
window.__storageChanged = ok => {
  if (typeof Notif !== "undefined") Notif.push(ok ? "Izin penyimpanan aktif" : "Izin penyimpanan dicabut", ok ? "Terminal kini bisa membaca /sdcard" : "Akses /sdcard tidak tersedia lagi", IC.settings);
  if (typeof WM !== "undefined") WM.list.forEach(w => { if (w.id === "settings" && w.inst && w.inst.refresh) w.inst.refresh(); });
};
window.__filesPicked = async json => {
  const r = Native.pickRes; Native.pickRes = null;
  let list = [];
  try { list = JSON.parse(json) || []; } catch (e) { list = []; }
  const out = [];
  for (const it of list) {
    try {
      const blob = await (await fetch("https://linuxshking.pick/" + it.id)).blob();
      out.push(new File([blob], it.name, {type: it.mime || blob.type}));
    } catch (e) { /* berkas gagal dibaca: dilewati */ }
    try { window.Android.dropPicked(String(it.id)); } catch (e) {}
  }
  if (r) r(out);
};
window.__avatarPicked = (path, name) => { const r = Native.avatarRes; Native.avatarRes = null; if (r) r(path ? {path, name} : null); };

/* Pemilih berkas dari perangkat (Android memakai onShowFileChooser) */
const Pick = {
  /* input file dibuka langsung di dalam gesture pengguna (tanpa dialog di tengah, karena WebView menolak klik yang sudah “basi”).
     Pemilih sistem Android sudah menjadi persetujuan: aplikasi hanya membaca berkas yang dipilih. */
  files(accept, multiple) {
    if (Native.has && window.Android && window.Android.pickFiles) return Native.pickFiles(accept, multiple);
    return new Promise(res => {
      const i = h("input", {type: "file", accept: accept || "", style: "position:fixed;left:-9999px;opacity:0"});
      if (multiple) i.multiple = true;
      let done = false;
      const fin = v => { if (!done) { done = true; res(v); setTimeout(() => i.remove(), 0); } };
      i.addEventListener("change", () => fin(Array.prototype.slice.call(i.files || [])));
      i.addEventListener("cancel", () => fin([]));
      document.body.appendChild(i);
      i.click();
    });
  }
};


/* ---------- Ikon ---------- */
const SI = d => '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + d + "</svg>";
const I = {
  min: SI('<path d="M3.5 12h9"/>'),
  max: SI('<rect x="3.5" y="3.5" width="9" height="9" rx="1.6"/>'),
  res: SI('<rect x="3.5" y="5.5" width="7" height="7" rx="1.4"/><path d="M5.5 5.5v-2h7v7h-2"/>'),
  close: SI('<path d="M4 4l8 8M12 4l-8 8"/>'),
  back: SI('<path d="M10 3.5L5.5 8l4.5 4.5"/>'),
  fwd: SI('<path d="M6 3.5L10.5 8 6 12.5"/>'),
  up: SI('<path d="M3.5 10L8 5.5l4.5 4.5"/>'),
  menu: SI('<circle cx="8" cy="3.5" r=".9" fill="currentColor"/><circle cx="8" cy="8" r=".9" fill="currentColor"/><circle cx="8" cy="12.5" r=".9" fill="currentColor"/>'),
  search: SI('<circle cx="7" cy="7" r="4"/><path d="M10 10l3.5 3.5"/>'),
  plus: SI('<path d="M8 3v10M3 8h10"/>'),
  minus: SI('<path d="M3 8h10"/>'),
  list: SI('<path d="M5.5 4h8M5.5 8h8M5.5 12h8"/><circle cx="2.8" cy="4" r=".6" fill="currentColor"/><circle cx="2.8" cy="8" r=".6" fill="currentColor"/><circle cx="2.8" cy="12" r=".6" fill="currentColor"/>'),
  grid: SI('<rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="9" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="2.5" y="9" width="4.5" height="4.5" rx="1"/><rect x="9" y="9" width="4.5" height="4.5" rx="1"/>'),
  trash: SI('<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/>'),
  folderPlus: SI('<path d="M2 4.5a1 1 0 0 1 1-1h3l1.3 1.5H13a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z"/><path d="M8 7.5v3M6.5 9h3"/>'),
  save: SI('<path d="M3 3h8l2 2v8H3z"/><path d="M5.5 3v3h4V3M5.5 13V9.5h5V13"/>'),
  open: SI('<path d="M2 12.5V4a1 1 0 0 1 1-1h3l1.3 1.5H12a1 1 0 0 1 1 1V7"/><path d="M2.3 12.5l1.7-5h10l-1.7 5z"/>'),
  doc: SI('<path d="M4 2.5h5l3 3v8H4z"/><path d="M9 2.5v3h3"/>'),
  play: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M4.5 2.8v10.4a.6.6 0 0 0 .9.5l8.2-5.2a.6.6 0 0 0 0-1L5.4 2.3a.6.6 0 0 0-.9.5z"/></svg>',
  pause: '<svg viewBox="0 0 16 16" fill="currentColor"><rect x="3.5" y="2.5" width="3.2" height="11" rx="1"/><rect x="9.3" y="2.5" width="3.2" height="11" rx="1"/></svg>',
  next: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M3 3v10l7-5z"/><rect x="11" y="3" width="2" height="10" rx=".8"/></svg>',
  prev: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M13 3v10L6 8z"/><rect x="3" y="3" width="2" height="10" rx=".8"/></svg>',
  stop: '<svg viewBox="0 0 16 16" fill="currentColor"><rect x="3.5" y="3.5" width="9" height="9" rx="1.5"/></svg>',
  vol: SI('<path d="M2.5 6v4h2.7L9 13V3L5.2 6z"/><path d="M11 5.5a3.6 3.6 0 0 1 0 5M12.8 3.8a6 6 0 0 1 0 8.4"/>'),
  sun: SI('<circle cx="8" cy="8" r="2.8"/><path d="M8 1.8v1.5M8 12.7v1.5M1.8 8h1.5M12.7 8h1.5M3.6 3.6l1 1M11.4 11.4l1 1M12.4 3.6l-1 1M4.6 11.4l-1 1"/>'),
  moon: SI('<path d="M12.5 9.5A5 5 0 0 1 6.5 3.5a5.2 5.2 0 1 0 6 6z"/>'),
  lock: SI('<rect x="3.5" y="7" width="9" height="6.5" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>'),
  power: SI('<path d="M8 2v5.5"/><path d="M4.8 4.4a5 5 0 1 0 6.4 0"/>'),
  gear: SI('<circle cx="8" cy="8" r="2"/><path d="M8 1.8l.8 1.6 1.7-.5.5 1.7 1.7.5-.5 1.7 1.6.8-1.6.8.5 1.7-1.7.5-.5 1.7-1.7-.5L8 14.2l-.8-1.6-1.7.5-.5-1.7-1.7-.5.5-1.7L2.2 8l1.6-.8-.5-1.7 1.7-.5.5-1.7 1.7.5z"/>'),
  wifi: SI('<path d="M1.8 6.2a8.5 8.5 0 0 1 12.4 0M4 8.7a5.4 5.4 0 0 1 8 0M6.2 11a2.4 2.4 0 0 1 3.6 0"/><circle cx="8" cy="13" r=".7" fill="currentColor"/>'),
  pointer: SI('<path d="M4 2.5v9l2.3-2.1 1.6 3.4 1.5-.7-1.6-3.3H11z"/>'),
  rotate: SI('<path d="M13 8a5 5 0 1 1-1.6-3.7"/><path d="M13 2.8v2.7h-2.7"/>'),
  fit: SI('<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>'),
  image: SI('<rect x="2" y="3" width="12" height="10" rx="1.5"/><circle cx="5.8" cy="6.5" r="1.1"/><path d="M2.5 12l3.5-3.5 2.3 2.3 2-2 3.2 3.2"/>'),
  wall: SI('<rect x="2" y="3" width="12" height="9" rx="1.5"/><path d="M5 14.5h6"/>'),
  info: SI('<circle cx="8" cy="8" r="6"/><path d="M8 7.2v3.6"/><circle cx="8" cy="5.2" r=".5" fill="currentColor"/>'),
  copy: SI('<rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.4"/><path d="M10.5 5.5V4a1.2 1.2 0 0 0-1.2-1.2H4A1.2 1.2 0 0 0 2.8 4v5.3A1.2 1.2 0 0 0 4 10.5h1.5"/>'),
  edit: SI('<path d="M3 13l.8-3L11 2.8a1.4 1.4 0 0 1 2 2L5.8 12z"/>'),
  expand: SI('<path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5L9 7M2.5 13.5L7 9"/>'),
  term: SI('<path d="M3 4.5l3.5 3.5L3 11.5M8 12h5"/>'),
  notes: SI('<path d="M4 2.5h8l2 2v9H4z"/><path d="M6 6.5h5M6 9h5M6 11.5h3"/>'),
  todo: SI('<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5 8l2 2 4-4"/>'),
  convert: SI('<path d="M3 5.5h9l-2-2M13 10.5H4l2 2"/>'),
  chars: SI('<path d="M3 3h10v10H3z"/><path d="M6 6h4M8 6v4"/>'),
  snake: SI('<path d="M3 11c0-4 4-4 4-1s4 3 4-1 2-3 2-3"/><circle cx="13" cy="5" r="1" fill="currentColor"/>'),
  mine: SI('<circle cx="8" cy="8.5" r="3.2"/><path d="M8 2.5v2M8 12.5v2M2.5 8.5h2M11.5 8.5h2M4.2 4.7l1.4 1.4M10.4 10.9l1.4 1.4M11.8 4.7l-1.4 1.4"/>'),
  about: SI('<circle cx="8" cy="8" r="6"/><path d="M8 7.2v3.6"/><circle cx="8" cy="5.2" r=".5" fill="currentColor"/>'),
  check: SI('<path d="M3.5 8.5l3 3 6-7"/>'),
  upload: SI('<path d="M8 10.5V3M5 5.8L8 2.8l3 3M3 10.5v2.5h10v-2.5"/>'),
  apps: SI('<rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="9" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="2.5" y="9" width="4.5" height="4.5" rx="1"/><rect x="9" y="9" width="4.5" height="4.5" rx="1"/>'),
  panel: SI('<rect x="2" y="2.5" width="12" height="3" rx="1"/><rect x="2" y="10.5" width="12" height="3" rx="1"/>'),
  windows: SI('<rect x="2.5" y="3.5" width="8" height="7" rx="1.2"/><path d="M5 12.5h8.5V6"/>'),
  prefs: SI('<path d="M3 4.5h10M3 8h10M3 11.5h10"/><circle cx="6" cy="4.5" r="1.6" fill="currentColor"/><circle cx="10.5" cy="8" r="1.6" fill="currentColor"/><circle cx="6" cy="11.5" r="1.6" fill="currentColor"/>'),
  globe: SI('<circle cx="8" cy="8" r="5.8"/><path d="M2.2 8h11.6M8 2.2c2 2.2 2 9.4 0 11.6M8 2.2c-2 2.2-2 9.4 0 11.6"/>'),
  lang: SI('<path d="M2.5 4h6M5.5 2.5V4M4 4c.6 2.5 2.5 4.5 4.5 5M7.5 4c-.6 2.5-2.5 4.5-4.5 5"/><path d="M9 13.5l2.2-6 2.3 6M9.8 11.5h2.8"/>')
};


/* Ikon Material (Google, Apache-2.0) disematkan langsung sebagai path: tidak memakai jaringan. */
const MI = d => '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="' + d + '"/></svg>';
const MAT = {
  close: "M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z",
  back: "M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z",
  fwd: "M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z",
  up: "M4 12l1.41 1.41L11 7.83V20h2V7.83l5.58 5.59L20 12l-8-8-8 8z",
  refresh: "M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z",
  home: "M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z",
  lock: "M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z",
  search: "M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z",
  plus: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z",
  minus: "M19 13H5v-2h14v2z",
  menu: "M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z",
  min: "M6 19h12v2H6z",
  max: "M3 3v18h18V3H3zm16 16H5V5h14v14z",
  fit: "M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z",
  list: "M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z",
  grid: "M4 8h4V4H4v4zm6 12h4v-4h-4v4zm-6 0h4v-4H4v4zm0-6h4v-4H4v4zm6 0h4v-4h-4v4zm6-10v4h4V4h-4zm-6 4h4V4h-4v4zm6 6h4v-4h-4v4zm0 6h4v-4h-4v4z",
  trash: "M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z",
  save: "M17 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm-5 16c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3zm3-10H5V5h10v4z",
  open: "M20 6h-8l-2-2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2z",
  doc: "M8 16h8v2H8zm0-4h8v2H8zm6-10H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm4 18H6V4h7v5h5v11z",
  vol: "M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z",
  sun: "M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zM2 13h2v-2H2v2zm18 0h2v-2h-2v2zM11 2v2h2V2h-2zm0 18v2h2v-2h-2zM5.99 4.58L4.58 5.99l1.41 1.41 1.41-1.41-1.41-1.41zm12.02 14.84l-1.41 1.41 1.41 1.41 1.41-1.41-1.41-1.41zM18.36 4.58l-1.41 1.41 1.41 1.41 1.41-1.41-1.41-1.41zM7.4 17.6l-1.41 1.41 1.41 1.41 1.41-1.41-1.41-1.41z",
  moon: "M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.389 5.389 0 0 1-4.4 2.26 5.403 5.403 0 0 1-3.14-9.8c-.44-.06-.9-.1-1.36-.1z",
  power: "M13 3h-2v10h2V3zm4.83 2.17l-1.42 1.42C17.99 7.86 19 9.81 19 12c0 3.87-3.13 7-7 7s-7-3.13-7-7c0-2.19 1.01-4.14 2.58-5.42L6.17 5.17C4.23 6.82 3 9.26 3 12c0 4.97 4.03 9 9 9s9-4.03 9-9c0-2.74-1.23-5.18-3.17-6.83z",
  copy: "M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z",
  edit: "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z",
  expand: "M10 21H3v-7h2v3.59l4.29-4.3 1.42 1.42L6.41 19H10v2zm4-18h7v7h-2V6.41l-4.29 4.3-1.42-1.42L17.59 5H14V3z",
  term: "M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H4V8h16v10zm-2-1h-6v-2h6v2zM7.5 17l-1.41-1.41L8.67 13l-2.59-2.59L7.5 9l4 4-4 4z",
  check: "M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z",
  info: "M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z",
  upload: "M9 16h6v-6h4l-7-7-7 7h4zm-4 2h14v2H5z",
  image: "M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z",
  apps: "M4 8h4V4H4v4zm6 12h4v-4h-4v4zm-6 0h4v-4H4v4zm0-6h4v-4H4v4zm6 0h4v-4h-4v4zm6-10v4h4V4h-4zm-6 4h4V4h-4v4zm6 6h4v-4h-4v4zm0 6h4v-4h-4v4z",
  play: "M8 5v14l11-7z",
  pause: "M6 19h4V5H6v14zm8-14v14h4V5h-4z",
  next: "M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z",
  prev: "M6 6h2v12H6zm3.5 6l8.5 6V6z",
  stop: "M6 6h12v12H6z",
  palette: "M12 3c-4.97 0-9 4.03-9 9s4.03 9 9 9c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8zm-5.5 9c-.83 0-1.5-.67-1.5-1.5S5.67 9 6.5 9 8 9.67 8 10.5 7.33 12 6.5 12zm3-4C8.67 8 8 7.33 8 6.5S8.67 5 9.5 5s1.5.67 1.5 1.5S10.33 8 9.5 8zm5 0c-.83 0-1.5-.67-1.5-1.5S13.67 5 14.5 5s1.5.67 1.5 1.5S15.33 8 14.5 8zm3 4c-.83 0-1.5-.67-1.5-1.5S16.67 9 17.5 9s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z"
};
/* ikon yang tidak tersedia di MAT tetap memakai gambar bawaan */
Object.keys(MAT).forEach(k => {
  const map = {min: "min", max: "max", fit: "fit", list: "list", grid: "grid", trash: "trash", save: "save", open: "open", doc: "doc", vol: "vol", sun: "sun", moon: "moon", power: "power", copy: "copy", edit: "edit", expand: "expand", term: "term", check: "check", info: "info", upload: "upload", image: "image", apps: "apps", play: "play", pause: "pause", next: "next", prev: "prev", stop: "stop", palette: "palette", back: "back", fwd: "fwd", up: "up", close: "close", refresh: "rotate", home: "home", lock: "lock", search: "search", plus: "plus", minus: "minus", menu: "menu"};
  if (map[k] && I[map[k]] !== undefined) I[map[k]] = MI(MAT[k]);
});
I.rotate = MI(MAT.refresh);
I.about = MI(MAT.info);
I.prefs = MI(MAT.palette);
I.gear = MI("M19.14 12.94c.04-.3.06-.61.06-.94s-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96a7.03 7.03 0 0 0-1.62-.94l-.36-2.54A.48.48 0 0 0 14 2h-4a.48.48 0 0 0-.48.41l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.47a.49.49 0 0 0 .12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h4c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.49.49 0 0 0-.12-.61l-2.01-1.58zM12 15.6a3.6 3.6 0 1 1 0-7.2 3.6 3.6 0 0 1 0 7.2z");
I.terminal = I.term;


/* Bingkai ikon per tema. Gaya ini dibuat sendiri (bukan aset Apple/Microsoft). */
const ICT = {
  ubuntu: bg => '<svg viewBox="0 0 48 48"><rect width="48" height="48" rx="11" fill="' + bg + '"/><path d="M0 11A11 11 0 0 1 11 0h26a11 11 0 0 1 11 11v11H0z" fill="#fff" opacity=".13"/>',
  mac: bg => '<svg viewBox="0 0 48 48"><defs><linearGradient id="g' + bg.slice(1) + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset=".45" stop-color="' + bg + '"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient></defs><rect x="1" y="1" width="46" height="46" rx="13" fill="url(#g' + bg.slice(1) + ')" stroke="rgba(0,0,0,.28)" stroke-width="1"/><rect x="2" y="1.5" width="44" height="22" rx="11" fill="#fff" opacity=".12"/>',
  windows: bg => '<svg viewBox="0 0 48 48"><rect width="48" height="48" rx="3" fill="' + bg + '"/><rect width="48" height="48" rx="3" fill="#000" opacity=".08"/><path d="M0 0h48v2H0z" fill="#fff" opacity=".22"/>'
};
let ICON_THEME = "ubuntu", ICON_OVR = {};
const ico = (bg, g) => (ICT[ICON_THEME] || ICT.ubuntu)(bg) + g + "</svg>";
function buildIC() { return {
  files: ico("#3a6fb0", '<path d="M9 15a3 3 0 0 1 3-3h8l4 4h12a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3z" fill="#fff"/><path d="M9 21h30v11a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3z" fill="#d7e6f7"/>'),
  editor: ico("#e5a50a", '<path d="M14 9h14l7 7v23H14z" fill="#fff"/><path d="M28 9v7h7" fill="#f3d57a"/><path d="M18 24h13M18 29h13M18 34h8" stroke="#986a44" stroke-width="2" stroke-linecap="round"/>'),
  terminal: ico("#300a24", '<rect x="7" y="10" width="34" height="28" rx="4" fill="#1d0616"/><path d="M13 20l7 5-7 5" stroke="#8ae234" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M24 31h10" stroke="#fff" stroke-width="3" stroke-linecap="round"/>'),
  calc: ico("#4b5563", '<rect x="11" y="8" width="26" height="9" rx="2" fill="#cfe7d6"/><g fill="#fff"><rect x="11" y="21" width="7" height="6" rx="1.5"/><rect x="20.5" y="21" width="7" height="6" rx="1.5"/><rect x="30" y="21" width="7" height="6" rx="1.5"/><rect x="11" y="30" width="7" height="6" rx="1.5"/><rect x="20.5" y="30" width="7" height="6" rx="1.5"/></g><rect x="30" y="30" width="7" height="6" rx="1.5" fill="#e95420"/>'),
  settings: ico("#5b6577", '<circle cx="24" cy="24" r="12" fill="none" stroke="#fff" stroke-width="5" stroke-dasharray="4.7 4.7"/><circle cx="24" cy="24" r="9.5" fill="#fff"/><circle cx="24" cy="24" r="4" fill="#5b6577"/>'),
  photos: ico("#2f9e72", '<rect x="8" y="10" width="32" height="28" rx="4" fill="#fff"/><circle cx="18" cy="19" r="3.2" fill="#f6c343"/><path d="M8 34l10-10 7 7 5-5 10 10v2a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z" fill="#3b82c4"/>'),
  media: ico("#e8590c", '<circle cx="24" cy="24" r="13" fill="#fff"/><path d="M20.5 17.5v13l11-6.5z" fill="#e8590c"/>'),
  browser: ico("#4285f4", '<circle cx="24" cy="24" r="16" fill="#fff"/><circle cx="24" cy="24" r="10" fill="#4285f4"/><circle cx="24" cy="24" r="4" fill="#fff"/><path d="M24 8v8M37 31l-7-4M11 31l7-4" stroke="#ea4335" stroke-width="4"/>'),
  youtube: ico("#212121", '<rect x="7" y="13" width="34" height="22" rx="7" fill="#ff0000"/><path d="M20.5 19v10l8.5-5z" fill="#ffffff"/>'),
  monitor: ico("#2b8a3e", '<rect x="8" y="10" width="32" height="26" rx="4" fill="#fff"/><path d="M12 28l6-8 5 5 5-9 8 12" stroke="#2b8a3e" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
  clock: ico("#6741d9", '<circle cx="24" cy="24" r="14" fill="#fff"/><path d="M24 15v9.5l6 3.5" stroke="#6741d9" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
  calendar: ico("#fff", '<path d="M0 11A11 11 0 0 1 11 0h26a11 11 0 0 1 11 11v8H0z" fill="#e03131"/><text x="24" y="40" text-anchor="middle" font-size="22" font-weight="700" font-family="sans-serif" fill="#2a2a2a">15</text>'),
  paint: ico("#e95420", '<path d="M24 11c-9 0-15 6-15 13 0 6 4 8 8 8 3 0 3 3 3 4 0 2 2 3 4 3 9 0 14-6 14-14 0-8-6-14-14-14z" fill="#fff"/><circle cx="17" cy="21" r="2.6" fill="#e01b24"/><circle cx="25" cy="17" r="2.6" fill="#3584e4"/><circle cx="32" cy="23" r="2.6" fill="#26a269"/>'),
  notes: ico("#f0b90b", '<rect x="11" y="8" width="26" height="32" rx="3" fill="#fff"/><path d="M16 17h16M16 23h16M16 29h10" stroke="#c18a00" stroke-width="2.6" stroke-linecap="round"/>'),
  todo: ico("#2b7bd6", '<rect x="9" y="9" width="30" height="30" rx="6" fill="#fff"/><path d="M15 24l6 6 12-12" stroke="#2b7bd6" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
  convert: ico("#0f9d8a", '<path d="M11 19h22l-6-6M37 29H15l6 6" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
  chars: ico("#8e44ad", '<text x="24" y="34" text-anchor="middle" font-size="24" font-family="serif" font-weight="700" fill="#fff">Ω</text>'),
  snake: ico("#2e7d32", '<path d="M10 33c0-9 8-9 8-3s8 6 8-3 6-7 10-7" stroke="#b9f6ca" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="36" cy="15" r="2.6" fill="#fff"/>'),
  browser: ico("#1e88e5", '<circle cx="24" cy="24" r="13" fill="none" stroke="#fff" stroke-width="3"/><path d="M11 24h26M24 11c-5 6-5 20 0 26M24 11c5 6 5 20 0 26" fill="none" stroke="#fff" stroke-width="2.4"/>'),
  mine: ico("#546e7a", '<circle cx="24" cy="25" r="10" fill="#fff"/><path d="M24 9v6M24 35v6M8 25h6M34 25h6M13 14l4 4M31 32l4 4M35 14l-4 4M17 32l-4 4" stroke="#fff" stroke-width="3" stroke-linecap="round"/>'),
  grid: '<svg viewBox="0 0 24 24" fill="#fff"><g><rect x="3" y="3" width="4.6" height="4.6" rx="1.2"/><rect x="9.7" y="3" width="4.6" height="4.6" rx="1.2"/><rect x="16.4" y="3" width="4.6" height="4.6" rx="1.2"/><rect x="3" y="9.7" width="4.6" height="4.6" rx="1.2"/><rect x="9.7" y="9.7" width="4.6" height="4.6" rx="1.2"/><rect x="16.4" y="9.7" width="4.6" height="4.6" rx="1.2"/><rect x="3" y="16.4" width="4.6" height="4.6" rx="1.2"/><rect x="9.7" y="16.4" width="4.6" height="4.6" rx="1.2"/><rect x="16.4" y="16.4" width="4.6" height="4.6" rx="1.2"/></g></svg>'
};
}

let IC = buildIC();
/* ikon kustom dari berkas tema (.json): menimpa ikon aplikasi tertentu */
function applyIconOverrides() {
  IC = buildIC();
  Object.keys(ICON_OVR).forEach(k => { if (IC[k]) IC[k] = ICON_OVR[k]; });
}
/* ikon folder/berkas mengikuti warna aksen */
const FI = {
  folder: '<svg viewBox="0 0 48 48"><path d="M5 12a3 3 0 0 1 3-3h10l5 5h17a3 3 0 0 1 3 3v22a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z" fill="var(--fold,var(--acc))" style="filter:brightness(.82)"/><path d="M5 19a3 3 0 0 1 3-3h32a3 3 0 0 1 3 3v19a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z" fill="var(--fold,var(--acc))"/><path d="M5 19a3 3 0 0 1 3-3h32a3 3 0 0 1 3 3v3H5z" fill="#fff" opacity=".18"/></svg>',
  home: '<svg viewBox="0 0 48 48"><path d="M5 12a3 3 0 0 1 3-3h10l5 5h17a3 3 0 0 1 3 3v22a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z" fill="var(--fold,var(--acc))" style="filter:brightness(.82)"/><path d="M5 19a3 3 0 0 1 3-3h32a3 3 0 0 1 3 3v19a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z" fill="var(--fold,var(--acc))"/><path d="M24 22l-9 8h2.5v6h4.5v-4h4v4h4.5v-6H33z" fill="#fff"/></svg>',
  trash: '<svg viewBox="0 0 48 48"><path d="M12 14h24l-2 26a3 3 0 0 1-3 2.8H17a3 3 0 0 1-3-2.8z" fill="#9aa0a6"/><path d="M9 14h30" stroke="#c9ccd0" stroke-width="4" stroke-linecap="round"/><path d="M19 9h10v5H19z" fill="#c9ccd0"/><path d="M20 20v16M24 20v16M28 20v16" stroke="#6b7076" stroke-width="2" stroke-linecap="round"/></svg>',
  file: '<svg viewBox="0 0 48 48"><path d="M11 5h18l9 9v29H11z" fill="#e8e8e8"/><path d="M29 5v9h9" fill="#c8c8c8"/><path d="M16 24h16M16 29h16M16 34h10" stroke="#8a8a8a" stroke-width="2" stroke-linecap="round"/></svg>',
  text: '<svg viewBox="0 0 48 48"><path d="M11 5h18l9 9v29H11z" fill="#f4f4f4"/><path d="M29 5v9h9" fill="#d6d6d6"/><path d="M16 22h16M16 27h16M16 32h16M16 37h9" stroke="#3584e4" stroke-width="2" stroke-linecap="round"/></svg>',
  image: '<svg viewBox="0 0 48 48"><rect x="6" y="9" width="36" height="30" rx="3" fill="#fff"/><circle cx="17" cy="18" r="3.3" fill="#f6c343"/><path d="M6 33l10-10 7 7 6-6 13 13v2a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3z" fill="#3b82c4"/></svg>',
  audio: '<svg viewBox="0 0 48 48"><rect x="6" y="6" width="36" height="36" rx="6" fill="#e8590c"/><path d="M20 31V15l14-3v16" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="17" cy="32" r="4" fill="#fff"/><circle cx="31" cy="29" r="4" fill="#fff"/></svg>',
  video: '<svg viewBox="0 0 48 48"><rect x="6" y="8" width="36" height="32" rx="5" fill="#364152"/><path d="M20 17v14l12-7z" fill="#fff"/><path d="M9 11h2M9 17h2M9 23h2M9 29h2M9 35h2M37 11h2M37 17h2M37 23h2M37 29h2M37 35h2" stroke="#8892a6" stroke-width="1.6" stroke-linecap="round"/></svg>'
};

/* ---------- Notifikasi (banner di bawah top bar) ---------- */
const Notif = {
  list: [],
  push(title, body, icon) {
    this.list.unshift({title, body, icon, t: new Date()});
    if (this.list.length > 12) this.list.pop();
    if (S.dnd) return;
    const t = h("div", {cls: "toast", html: (icon || IC.settings)}, h("div", null, h("b", {text: title}), body ? h("small", {text: body}) : null));
    $("#toasts").appendChild(t);
    setTimeout(() => { t.style.opacity = "0"; t.style.transition = "opacity .3s"; setTimeout(() => t.remove(), 320); }, 3600);
    if (typeof Shell !== "undefined" && Shell.refreshPop) Shell.refreshPop();
  }
};

/* ---------- Menu konteks (dengan submenu) ---------- */
const Menu = {
  el: $("#menu"),
  sel: null,
  open: false,
  show(items, x, y, xfce) {
    this.hide(true);
    const m = this.el;
    m.className = xfce ? "xfce" : "";
    m.innerHTML = "";
    this.fill(m, items, true);
    m.hidden = false;
    this.place(m, x, y);
    this.open = true;
  },
  fill(m, items, top) {
    items.forEach(it => {
      if (it === "-") { m.appendChild(h("div", {cls: "msep"})); return; }
      if (it.hdr) { m.appendChild(h("div", {cls: "mi hdr-m", text: it.hdr})); return; }
      const cls = "mi" + (it.dis ? " dis" : "") + (it.rad ? " rad" : "") + (it.chk ? " chk" : "") + (it.on ? " on" : "");
      const row = h("div", {cls, html: it.i || ""}, h("span", {text: it.t}));
      if (it.sub) row.appendChild(h("span", {cls: "chev", text: "›"}));
      row.addEventListener("click", e => {
        e.stopPropagation();
        if (it.sub) { Menu.sub(it.sub, row); return; }
        if (it.dis) return;
        Menu.hide();
        it.fn && it.fn();
      });
      if (it.sub && top) row.addEventListener("pointerenter", () => Menu.sub(it.sub, row));
      else if (top) row.addEventListener("pointerenter", () => Menu.hideSub());
      m.appendChild(row);
    });
  },
  place(m, x, y) {
    const w = m.offsetWidth, hh = m.offsetHeight;
    m.style.left = clamp(x, 4, innerWidth - w - 4) + "px";
    m.style.top = clamp(y, 4, innerHeight - hh - 4) + "px";
  },
  sub(items, row) {
    if (this.sel === row) return;
    this.hideSub();
    const m = h("div", {id: "menu2", cls: "xfce"});
    document.body.appendChild(m);
    this.fill(m, items, false);
    m.hidden = false;
    const r = row.getBoundingClientRect();
    const w = m.offsetWidth;
    const x = r.right + w + 6 > innerWidth ? r.left - w - 4 : r.right + 2;
    this.place(m, x, r.top - 6);
    this.sel = row;
    this.subEl = m;
  },
  hideSub() { if (this.subEl) { this.subEl.remove(); this.subEl = null; } this.sel = null; },
  hide(keepOpen) {
    this.el.hidden = true;
    this.hideSub();
    this.open = false;
  }
};

/* ---------- Dialog modal ---------- */
const Dialog = {
  el: $("#modal"),
  open(title, text, body, buttons) {
    return new Promise(res => {
      const m = this.el;
      const done = v => { m.hidden = true; m.innerHTML = ""; res(v); };
      m.innerHTML = "";
      const f = h("div", {cls: "df"});
      buttons.forEach(b => f.appendChild(h("button", {cls: "btn" + (b.cls ? " " + b.cls : ""), text: b.t, on: {click: () => done(b.v(body))}})));
      m.appendChild(h("div", {cls: "dlg"}, h("h3", {text: title}), text ? h("div", {cls: "dt", text}) : null, body ? h("div", {cls: "dbody"}, body) : null, f));
      m.hidden = false;
      m.onclick = e => { if (e.target === m) done(null); };
      Dialog.cancel = () => done(null);
      const inp = $("input", m);
      if (inp) setTimeout(() => { inp.focus(); inp.select(); Native.keyboard(true); }, 60);
    });
  },
  prompt(title, text, value, ok) {
    const inp = h("input", {cls: "inp", type: "text", autocomplete: "off", spellcheck: "false", value: value || ""});
    inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); $(".btn.sug", Dialog.el).click(); } });
    return this.open(title, text, inp, [{t: "Batal", v: () => null}, {t: ok || "OK", cls: "sug", v: b => b.value}]);
  },
  confirm(title, text, ok, danger) {
    return this.open(title, text, null, [{t: "Batal", v: () => false}, {t: ok || "OK", cls: danger ? "dng" : "sug", v: () => true}]);
  },
  choose(title, items) {
    const ul = h("ul", {cls: "lst"});
    let sel = -1;
    items.forEach((t, k) => ul.appendChild(h("li", {text: t, on: {click: () => { sel = k; $$("li", ul).forEach((x, j) => x.classList.toggle("on", j === k)); }, dblclick: () => { sel = k; $(".btn.sug", Dialog.el).click(); }}})));
    return this.open(title, null, ul, [{t: "Batal", v: () => -1}, {t: "Pilih", cls: "sug", v: () => sel}]);
  },
  info(title, text) { return this.open(title, text, null, [{t: "Tutup", cls: "sug", v: () => true}]); },
  cancel() {}
};

/* ---------- Warna aksen & tema ---------- */
function applyTheme() {
  const r = document.documentElement;
  r.classList.toggle("light", !S.dark);
  const c = S.acc.replace("#", "");
  r.style.setProperty("--acc", S.acc);
  r.style.setProperty("--acc-rgb", parseInt(c.slice(0, 2), 16) + "," + parseInt(c.slice(2, 4), 16) + "," + parseInt(c.slice(4, 6), 16));
}
S.on("dark", applyTheme);
S.on("acc", applyTheme);

/* ---------- Penyimpanan permanen: /sdcard/.LinuxSHKing/config/desktop.cfg ----------
   Pengaturan disimpan otomatis setiap berubah dan dibaca lagi saat aplikasi dibuka.
   Wallpaper disimpan di /sdcard/.LinuxSHKing/background/<nama asli>. */
const Persist = (function () {
  const KEYS = {dark: "b", acc: "s", anim: "b", tp: "b", speed: "n", accel: "b", curSize: "n", vol: "n", bright: "n",
    night: "b", dnd: "b", lang: "s", dens: "n", resH: "n", iconTheme: "s", dock: "s", dockAuto: "b", setup: "b",
    icoPos: "s", icoSize: "s", icoLabels: "b", dockStyle: "s", wallSound: "b"};
  let timer = 0, warned = false;
  function snapshot() {
    const o = {v: 3};
    Object.keys(KEYS).forEach(k => { o[k] = S[k]; });
    o.wall = {t: S.wall.t, i: S.wall.i, name: S.wall.name || "", path: S.wall.path || ""};
    o.user = {name: S.user.name || "", avatar: S.user.avatar || ""};
    o.pass = S.pass || null;
    if (S.iconTheme === "custom") o.iconOvr = ICON_OVR;
    return o;
  }
  function save() {
    timer = 0;
    if (!Native.has) return;
    const ok = Native.writeConfig(JSON.stringify(snapshot(), null, 2));
    if (!ok && !warned && typeof Notif !== "undefined") {
      warned = true;
      Notif.push("Pengaturan tidak tersimpan", "Periksa izin penyimpanan LinuxSHKing", IC.settings);
    }
  }
  return {
    touch() { clearTimeout(timer); timer = setTimeout(save, 350); },
    now() { clearTimeout(timer); save(); },
    save,
    path() { return Native.configPath(); },
    load() {
      const txt = Native.readConfig();
      if (!txt) return false;
      let o;
      try { o = JSON.parse(txt); } catch (e) { return false; }
      if (!o || typeof o !== "object") return false;
      Object.keys(KEYS).forEach(k => {
        const t = KEYS[k], v = o[k];
        const okType = t === "b" ? typeof v === "boolean" : t === "n" ? (typeof v === "number" && isFinite(v)) : typeof v === "string";
        if (okType) S[k] = v;
      });
      if (o.wall && typeof o.wall === "object") {
        S.wall = {t: o.wall.t === "img" ? "img" : o.wall.t === "pin" ? "pin" : "gl", i: ((o.wall.i | 0) % 8 + 8) % 8, url: null,
          name: String(o.wall.name || ""), path: String(o.wall.path || "")};
      }
      if (o.user && typeof o.user === "object") S.user = {name: String(o.user.name || ""), avatar: String(o.user.avatar || "")};
      if (o.pass && typeof o.pass === "object" && o.pass.salt && o.pass.hash) S.pass = {salt: String(o.pass.salt), hash: String(o.pass.hash)};
      if (S.iconTheme === "custom" && o.iconOvr && typeof o.iconOvr === "object") ICON_OVR = o.iconOvr;
      return true;
    }
  };
})();
Persist.load();
window.addEventListener("pagehide", () => { if (typeof Persist !== "undefined") Persist.now(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && typeof Persist !== "undefined") Persist.now(); });
