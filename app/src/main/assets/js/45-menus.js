"use strict";
/* ===== Menu Aplikasi (gaya XFCE), Start (gaya Windows 11), dan dok yang bisa disembunyikan =====
   XMenu : tombol "Aplikasi" di bilah atas. Submenu: Aplikasi, Preferensi, Panel, Windows, Ikon.
   Start : popup dari bawah dengan aplikasi LinuxSHKing dan daftar aplikasi Android perangkat. */

const XMenu = (function () {
  const CATS = [
    ["Aksesori", ["notes", "todo", "convert", "calc", "chars", "clock", "calendar", "files", "editor", "terminal"]],
    ["Internet", ["browser"]],
    ["Grafis", ["photos", "paint", "media"]],
    ["Permainan", ["snake", "mine"]],
    ["Sistem", ["monitor", "settings"]]
  ];
  const openApp = id => () => WM.open(id);

  function appSub(ids) {
    return ids.filter(id => Apps.map[id]).map(id => ({t: Apps.map[id].name, i: Apps.map[id].icon, fn: openApp(id)}));
  }
  function langSub() {
    return [
      {t: "Bahasa Indonesia", rad: true, chk: true, on: S.lang === "id", fn: () => I18N.set("id")},
      {t: "English", rad: true, chk: true, on: S.lang === "en", fn: () => I18N.set("en")}
    ];
  }
  function prefSub() {
    return [
      {t: "Pengaturan", i: I.gear, fn: () => WM.open("settings")},
      {t: "Latar Belakang", i: I.wall, fn: () => WM.open("settings", "bg")},
      {t: "Tampilan", i: I.moon, fn: () => WM.open("settings", "look")},
      {t: "Kerapatan layar", i: I.fit, fn: () => WM.open("settings", "look")},
      {t: "Penunjuk & Trackpad", i: I.pointer, fn: () => WM.open("settings", "pointer")},
      {t: "Penyimpanan & Terminal", i: I.folderPlus, fn: () => WM.open("settings", "storage")},
      "-",
      {t: "Bahasa", i: I.globe, sub: langSub()}
    ];
  }
  function panelSub() {
    const sizes = Panel.SIZES.map(z => ({t: z[1], rad: true, chk: true, on: S.dock === z[0], fn: () => S.set("dock", z[0])}));
    return [
      {t: "Ukuran dok", i: I.grid, sub: sizes},
      {t: "Gaya dok", i: I.panel, sub: [{t: "Penuh", rad: true, chk: true, on: S.dockStyle === "full", fn: () => S.set("dockStyle", "full")}, {t: "Tengah", rad: true, chk: true, on: S.dockStyle === "center", fn: () => S.set("dockStyle", "center")}]},
      {t: "Sembunyikan dok otomatis", i: I.pointer, chk: true, on: S.dockAuto, fn: () => S.set("dockAuto", !S.dockAuto)},
      "-",
      {t: "Pengaturan panel", i: I.panel, fn: () => WM.open("settings", "look")}
    ];
  }
  function windowsSub() {
    const list = WM.list.map(w => ({t: w.tt.textContent + (w.min ? " (diperkecil)" : ""), i: w.app.icon, fn: () => WM.focus(w)}));
    return (list.length ? list : [{t: "Tidak ada jendela terbuka", dis: true}]).concat([
      "-",
      {t: "Ringkasan jendela", i: I.windows, fn: () => Shell.overview(true, "win")},
      {t: "Tampilkan desktop", i: I.min, fn: () => WM.list.forEach(w => { if (!w.min) WM.minimize(w); })},
      {t: "Tutup semua jendela", i: I.close, dis: !WM.list.length, fn: () => WM.list.slice().forEach(w => WM.close(w))}
    ]);
  }
  function iconSub() {
    const cur = S.iconTheme;
    const rows = Themes.NAMES.map(n => ({t: n[1], rad: true, chk: true, on: cur === n[0], fn: () => Themes.set(n[0])}));
    if (cur === "custom") rows.push({t: "Tema dari berkas", rad: true, chk: true, on: true, dis: true});
    return rows.concat([
      "-",
      {t: "Muat tema ikon…", i: I.upload, fn: () => Themes.loadFile()},
      {t: "Kembali ke tema bawaan", i: I.image, dis: cur !== "custom", fn: () => Themes.set("ubuntu")}
    ]);
  }
  function items() {
    const cats = CATS.map(c => ({t: c[0], i: I.apps, sub: appSub(c[1])}));
    return [
      {t: "Semua aplikasi", i: I.grid, fn: () => Start.toggle()},
      ...cats,
      "-",
      {t: "Preferensi", i: I.prefs, sub: prefSub()},
      {t: "Panel", i: I.panel, sub: panelSub()},
      {t: "Windows", i: I.windows, sub: windowsSub()},
      {t: "Ikon", i: I.image, sub: iconSub()},
      "-",
      {t: "Kunci layar", i: I.lock, fn: () => Shell.lock()},
      {t: "Keluar dari LinuxSHKing", i: I.power, fn: async () => { if (await Dialog.confirm("Keluar dari LinuxSHKing?", "Semua jendela dan berkas di memori akan hilang.", "Keluar", true)) Native.exit(); }}
    ];
  }
  function isOpen() { return Menu.open && Menu.el.className === "xfce"; }
  function show() {
    Start.hide();
    const r = $("#act").getBoundingClientRect();
    Menu.show(items(), r.left, r.bottom + 2, true);
    $("#act").classList.add("on");
  }
  function hide() {
    if (isOpen()) Menu.hide();
    $("#act").classList.remove("on");
  }
  function toggle() { if (isOpen()) hide(); else show(); }
  return {show, hide, toggle, isOpen};
})();

const Start = (function () {
  const el = $("#start");
  let tab = "apps", q = "", dev = null;   /* dev: null = belum dimuat, "load" = menunggu, Array = daftar */

  function isOpen() { return !el.hidden; }
  function show() {
    XMenu.hide();
    if (dev === null) {
      if (Native.has) { dev = "load"; Native.listApps(); }
      else dev = [];
    }
    el.hidden = false;
    render();
  }
  function hide() { el.hidden = true; el.innerHTML = ""; }
  function toggle() { if (isOpen()) hide(); else show(); }

  function appBtn(icon, name, fn) {
    return h("button", {cls: "st-app", on: {click: fn}}, h("i", {html: icon, style: "display:block"}), h("span", {text: name}));
  }
  function addToDesk(app) {
    const list = (S.dapps || []).slice();
    if (list.some(x => x.p === app.p)) { Notif.push("Sudah ada di desktop", app.n, IC.files); return; }
    list.push({p: app.p, n: app.n, i: app.i || ""});
    S.set("dapps", list);
    Shell.drawIcons();
    Notif.push("Ditambahkan ke desktop", app.n, IC.files);
  }
  function devRow(app) {
    const pin = h("button", {cls: "st-pin", title: "Tambah ke desktop", "aria-label": "Tambah ke desktop", html: I.plus,
      on: {click: e => { e.stopPropagation(); addToDesk(app); }}});
    return h("div", {cls: "st-row-wrap"},
      h("button", {cls: "st-row", on: {click: () => { hide(); Native.launch(app.p); }}},
        h("img", {src: app.i, alt: "", draggable: "false"}), h("span", {text: app.n})), pin);
  }

  function render() {
    el.innerHTML = "";
    const search = h("input", {cls: "st-q", type: "search", placeholder: "Cari aplikasi dan berkas", autocomplete: "off", value: q,
      on: {input: e => { q = e.target.value.trim().toLowerCase(); renderBody(); }}});
    const tabs = h("div", {cls: "st-tabs"});
    [["apps", "Aplikasi LinuxSHKing"], ["dev", "Aplikasi perangkat"]].forEach(t => tabs.appendChild(h("button", {cls: tab === t[0] ? "on" : "", text: t[1], on: {click: () => { tab = t[0]; render(); }}})));
    const body = h("div", {cls: "st-body"});
    const foot = h("div", {cls: "st-foot"},
      h("span", {cls: "ibtn", style: "width:30px;height:30px;border-radius:15px;background:var(--acc);display:grid;place-items:center;color:#fff;font-weight:700", text: "P"}),
      h("span", {text: "Pengguna"}), h("span", {cls: "sp"}),
      h("button", {cls: "ibtn", html: I.gear, "aria-label": "Pengaturan", on: {click: () => { hide(); WM.open("settings"); }}}),
      h("button", {cls: "ibtn", html: I.lock, "aria-label": "Kunci", on: {click: () => { hide(); Shell.lock(); }}}),
      h("button", {cls: "ibtn", html: I.power, "aria-label": "Keluar", on: {click: async () => { hide(); if (await Dialog.confirm("Keluar dari LinuxSHKing?", "Semua jendela dan berkas di memori akan hilang.", "Keluar", true)) Native.exit(); }}}));
    el.append(h("div", {cls: "st-top"}, search), tabs, body, foot);
    el.dataset.body = "1";
    el._body = body;
    renderBody();
  }

  function renderBody() {
    const body = el._body;
    if (!body) return;
    body.innerHTML = "";
    if (tab === "apps") {
      const ids = Apps.order.filter(id => !q || Apps.map[id].name.toLowerCase().indexOf(q) >= 0)
        .sort((a, b) => Apps.map[a].name.localeCompare(Apps.map[b].name, "id"));
      body.appendChild(h("div", {cls: "st-h", text: "Aplikasi"}));
      const grid = h("div", {cls: "st-grid"});
      ids.forEach(id => grid.appendChild(appBtn(Apps.map[id].icon, Apps.map[id].name, () => { hide(); WM.open(id); })));
      body.appendChild(grid);
      if (q) {
        const fs = FS.find(q, 12);
        if (fs.length) {
          body.appendChild(h("div", {cls: "st-h", text: "Berkas"}));
          const g2 = h("div", {cls: "st-grid"});
          fs.forEach(e => g2.appendChild(appBtn(e.node.t === "d" ? FI.folder : (FI[FS.kind(e.name, e.node.m)] || FI.file), e.name, () => { hide(); sh_open(e.path); })));
          body.appendChild(g2);
        }
      }
      if (!ids.length && !(q && FS.find(q, 1).length)) body.appendChild(h("div", {cls: "st-msg", text: "Tidak ada hasil untuk “" + q + "”"}));
      return;
    }
    /* aplikasi perangkat */
    if (!Native.has) { body.appendChild(h("div", {cls: "st-msg", text: "Daftar aplikasi perangkat hanya tersedia di aplikasi Android LinuxSHKing."})); return; }
    if (dev === "load") { body.appendChild(h("div", {cls: "st-msg", text: "Memuat daftar aplikasi…"})); return; }
    const list = (dev || []).filter(a => !q || a.n.toLowerCase().indexOf(q) >= 0);
    if (!list.length) { body.appendChild(h("div", {cls: "st-msg", text: dev && dev.length ? "Tidak ada hasil" : "Tidak ada aplikasi yang dapat dibuka"})); return; }
    const box = h("div", {cls: "st-list"});
    list.forEach(a => box.appendChild(devRow(a)));
    body.appendChild(box);
  }
  function sh_open(p) { if (typeof Shell !== "undefined") Shell.openPath(p); }

  window.__appList = function (json) {
    try { dev = JSON.parse(json) || []; } catch (e) { dev = []; }
    if (isOpen()) renderBody();
  };

  return {show, hide, toggle, isOpen, render};
})();

/* Dok bisa disembunyikan: muncul saat kursor/jari menyentuh tepi bawah layar */
const Reveal = (function () {
  let t = 0;
  const dock = $("#dock"), hot = $("#dhot");
  function show() { dock.classList.add("show"); clearTimeout(t); t = 0; }
  function maybeHide() {
    if (t) return;
    t = setTimeout(() => {
      t = 0;
      const under = Cur.hit();
      if (under && under.closest && under.closest("#dock")) return;
      if (typeof Start !== "undefined" && Start.isOpen()) return;
      dock.classList.remove("show");
    }, 900);
  }
  hot.addEventListener("click", show);
  hot.addEventListener("pointerenter", show);
  setInterval(() => {
    if (!document.documentElement.classList.contains("dock-auto")) return;
    const p = Cur.pos();
    if (p.y > innerHeight - Math.max(40, dock.offsetHeight) && !Shell.ovOpen) show();
    else maybeHide();
  }, 160);
  return {show};
})();
