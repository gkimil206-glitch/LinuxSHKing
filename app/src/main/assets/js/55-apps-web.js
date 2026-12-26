"use strict";
/* ===== Browser di dalam jendela (gaya Falkon) =====
   Tab, alamat, dan tombol digambar di sini. Isi halaman adalah WebView asli (BrowserHost.java) yang ditempelkan
   tepat di atas area .br-view; kita hanya melaporkan posisi, ukuran, dan apakah area itu terlihat (tidak tertutup
   jendela/menu lain). Saat tertutup, WebView disembunyikan dan diganti foto halaman terakhir. */

const WebKit = {
  SITES: [
    ["Wikipedia", "https://id.wikipedia.org/"],
    ["DuckDuckGo", "https://duckduckgo.com/"],
    ["BBC Indonesia", "https://www.bbc.com/indonesia"],
    ["OpenStreetMap", "https://www.openstreetmap.org/"],
    ["GitHub", "https://github.com/"]
  ],
  HOME: "https://duckduckgo.com/",
  /* isi kolom alamat -> URL: alamat langsung, domain, atau pencarian */
  norm(s) {
    s = String(s || "").trim();
    if (!s) return "";
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) || /^(about|data|mailto|tel):/i.test(s)) return s;
    if (!/\s/.test(s) && (/^localhost(:\d+)?(\/\S*)?$/.test(s) || /^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/.test(s))) return "https://" + s;
    return "https://duckduckgo.com/?q=" + encodeURIComponent(s);
  },
  host(u) { const m = /^[a-z]+:\/\/([^/?#]+)/i.exec(u || ""); return m ? m[1].replace(/^www\./, "") : (u || ""); }
};

/* Penghubung jendela Browser <-> WebView native */
const Brw = (function () {
  const wins = new Set(), byId = new Map();
  let raf = 0, frame = 0, seq = 0, lastZoom = 0;
  const key = new Map();

  const tabOf = id => byId.get(id) || null;

  /* apakah area isi benar-benar terlihat: titik contoh di area itu harus jatuh pada .br-view sendiri */
  function free(B, r) {
    const xs = [0.03, 0.27, 0.5, 0.73, 0.97], ys = [0.03, 0.3, 0.6, 0.97];
    for (const fy of ys) for (const fx of xs) {
      const x = r.left + fx * r.width, y = r.top + fy * r.height;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      const e = document.elementFromPoint(x, y);
      if (!e || !B.view.contains(e)) return false;
    }
    return true;
  }
  function push(B, t, r, vis, snap) {
    const k = [r.left.toFixed(1), r.top.toFixed(1), r.width.toFixed(1), r.height.toFixed(1), innerWidth, vis ? 1 : 0].join(",");
    if (key.get(t.id) === k && t.vis === vis) return;
    key.set(t.id, k);
    Native.brLayout(t.id, r.left, r.top, r.width, r.height, innerWidth, vis, snap);
    if (t.vis !== vis) {
      t.vis = vis;
      if (B.render) B.render();
      if (typeof Cur !== "undefined") Cur.moveBy(0, 0);   // kursor ikut berpindah (DOM <-> native)
    }
  }
  const OVER = "#menu:not([hidden]),#modal:not([hidden]),.cp-ov,.sh-ov:not([hidden])";
  function covered(r) {
    const els = document.querySelectorAll(OVER);
    for (let i = 0; i < els.length; i++) {
      const q = els[i].getBoundingClientRect();
      if (q.width > 0 && q.height > 0 && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top) return true;
    }
    return false;
  }
  const HID = {left: 0, top: 0, width: 1, height: 1};
  function syncWin(B) {
    B.tabs.forEach(t => { if (t.native && t !== B.cur && (t.vis || !key.has(t.id))) push(B, t, HID, false, false); });
    const t = B.cur;
    if (!t || !t.native) return;
    const r = B.view.getBoundingClientRect();
    const rk = [r.left, r.top, r.width, r.height, innerWidth].join();
    let ok = !B.w.min && B.w.el.isConnected && !(typeof Shell !== "undefined" && Shell.ovOpen) && r.width > 8 && r.height > 8;
    /* menu popup, dialog, dan panel pengaturan di atas desktop harus tampil di atas WebView native */
    if (ok && covered(r)) ok = false;
    if (ok) {
      if (B.rk !== rk || frame % 4 === 0) { B.free = free(B, r); B.rk = rk; }
      ok = B.free;
    }
    /* saat tertutup (menu, overlay desk, dok) ukuran WebView dibekukan di posisi terakhir yang terlihat:
       jendela yang mengecil di overview tidak boleh ikut mengubah ukuran WebView (halaman jadi gepeng) */
    if (ok) B.lastR = {left: r.left, top: r.top, width: r.width, height: r.height};
    push(B, t, ok || !B.lastR ? r : B.lastR, ok, true);
  }
  function loop() {
    raf = requestAnimationFrame(loop);
    frame++;
    wins.forEach(syncWin);
  }

  const api = {
    nextId() { return "b" + (++seq); },
    add(B) { wins.add(B); if (!raf) raf = requestAnimationFrame(loop); },
    drop(B) {
      B.tabs.forEach(t => { if (t.native) { Native.brClose(t.id); byId.delete(t.id); key.delete(t.id); } });
      wins.delete(B);
      if (!wins.size && raf) { cancelAnimationFrame(raf); raf = 0; }
    },
    reg(t) { byId.set(t.id, t); },
    unreg(t) { byId.delete(t.id); key.delete(t.id); },
    tab: tabOf,
    sync() { wins.forEach(syncWin); },

    /* ----- kursor virtual di atas WebView ----- */
    under(x, y) {
      if (!wins.size) return null;
      const e = document.elementFromPoint(x, y);
      const v = e && e.closest && e.closest(".br-view");
      if (!v || !v._B) return null;
      const t = v._B.cur;
      return t && t.native && t.vis ? {id: t.id, B: v._B} : null;
    },
    rel(nb, x, y) {
      const r = nb.B.view.getBoundingClientRect();
      return {x: clamp(x - r.left, 0, r.width), y: clamp(y - r.top, 0, r.height)};
    },
    send(nb, act, x, y, btn) { const p = this.rel(nb, x, y); Native.brPtr(nb.id, act, p.x, p.y, btn || 0); },
    wheel(nb, x, y, dx, dy) { const p = this.rel(nb, x, y); Native.brWheel(nb.id, p.x, p.y, dx, dy); },
    focus(nb) { Native.brFocus(nb.id); },
    zoom(nb, dir) { const n = Date.now(); if (n - lastZoom < 160) return; lastZoom = n; Native.brZoom(nb.id, dir); },
    context(nb, x, y) {
      const p = this.rel(nb, x, y), B = nb.B;
      Native.brPtr(nb.id, "down", p.x, p.y, 2);
      Native.brPtr(nb.id, "up", p.x, p.y, 2);
      setTimeout(() => {
        const r = Native.brHit(nb.id) || {}, u = r.u || "", ty = r.t | 0;
        const link = [1, 6, 7, 8].indexOf(ty) >= 0 && /^https?:/i.test(u), img = [5, 6, 8].indexOf(ty) >= 0 && /^https?:/i.test(u);
        const items = [];
        if (link) items.push({t: "Buka tautan di tab baru", fn: () => B.newTab(u, false)}, {t: "Salin alamat tautan", fn: () => Native.copy(u)});
        if (img) items.push({t: "Buka gambar di tab baru", fn: () => B.newTab(u, false)}, {t: "Salin alamat gambar", fn: () => Native.copy(u)});
        if (items.length) items.push("-");
        items.push({t: "Kembali", dis: !B.cur.back, fn: () => B.go("back")}, {t: "Maju", dis: !B.cur.fwd, fn: () => B.go("forward")},
          {t: "Muat ulang", fn: () => B.go("reload")});
        Menu.show(items, x, y);
      }, 90);
    },
    /* tombol Back Android: mundur di halaman bila bisa */
    back() {
      const w = typeof WM !== "undefined" ? WM.act : null;
      if (!w || w.id !== "browser" || w.min || !w.br) return false;
      const t = w.br.cur;
      if (t && t.native && t.back) { w.br.go("back"); return true; }
      return false;
    }
  };

  /* panggilan balik dari Java */
  window.__brSt = (id, st) => {
    const t = tabOf(id);
    if (!t) return;
    if (st.u && st.u !== "about:blank") t.url = st.u;
    t.title = st.t || "";
    t.prog = st.p | 0; t.loading = !!st.l; t.back = !!st.b; t.fwd = !!st.f;
    if (t.B) t.B.update(t);
  };
  window.__brNew = (pid, nid) => { const p = tabOf(pid); if (p && p.B) p.B.adopt(nid, p); };
  window.__brClosed = id => { const t = tabOf(id); if (t && t.B) t.B.closeTab(t); };
  window.__brSnap = (id, data) => { const t = tabOf(id); if (t) { t.snap = data; if (t.B) t.B.render(); } };
  window.__brDl = name => Notif.push("Mengunduh", name, IC.browser);
  return api;
})();

Apps.reg({
  id: "browser", name: "Browser", icon: "", w: 960, h: 620, multi: true,
  mount(w, arg) {
    /* di peramban biasa (bukan aplikasi Android) halaman dibuka di tab baru peramban */
    if (!Native.has) return mountPlain(w, arg);

    const B = {w, tabs: [], cur: null, desktop: true, view: null, free: false, rk: "", lastR: null};
    w.br = B;
    const view = h("div", {cls: "br-view"});
    view._B = B;
    B.view = view;
    const home = h("div", {cls: "br-home"});
    const snap = h("img", {cls: "br-snap", alt: "", draggable: "false"});
    view.append(home, snap);
    const tabbar = h("div", {cls: "br-tabs"});
    const url = h("input", {cls: "inp br-url", type: "text", placeholder: "Ketik alamat atau pencarian", autocomplete: "off", spellcheck: "false", autocapitalize: "off"});
    const lockI = h("span", {cls: "br-lock"});
    const prog = h("div", {cls: "br-prog"}, h("i"));
    const bBack = h("button", {cls: "ibtn", html: I.back, "aria-label": "Mundur", on: {click: () => B.go("back")}});
    const bFwd = h("button", {cls: "ibtn", html: I.fwd, "aria-label": "Maju", on: {click: () => B.go("forward")}});
    const bRel = h("button", {cls: "ibtn", "aria-label": "Muat ulang", on: {click: () => B.go(B.cur && B.cur.loading ? "stop" : "reload")}});
    const bHome = h("button", {cls: "ibtn", html: I.globe, "aria-label": "Beranda", on: {click: () => B.open(WebKit.HOME)}});
    const bMenu = h("button", {cls: "ibtn", html: I.menu, "aria-label": "Menu", on: {click: e => menu(e)}});
    const addr = h("div", {cls: "br-addr"}, lockI, url);
    const bar = h("div", {cls: "br-bar"}, bBack, bFwd, bRel, bHome, addr, bMenu);
    w.body.appendChild(h("div", {cls: "br"}, tabbar, bar, prog, view));

    /* halaman awal (tab baru) */
    function drawHome() {
      home.innerHTML = "";
      const tiles = h("div", {cls: "br-tiles"});
      WebKit.SITES.forEach(([n, u]) => tiles.appendChild(h("button", {cls: "br-tile", type: "button", on: {click: () => B.open(u)}},
        h("span", {cls: "br-ti", text: n.charAt(0)}), h("span", {text: n}))));
      home.append(h("div", {cls: "br-hero", text: "Mau buka halaman apa?"}), tiles,
        h("p", {cls: "br-note", text: "Halaman dibuka langsung di jendela ini: login, cookie, dan unduhan berfungsi seperti browser biasa."}));
    }
    drawHome();

    const short = t => t.title || (t.home ? "Tab baru" : WebKit.host(t.url) || "Memuat…");
    B.render = function () {
      const t = B.cur;
      home.hidden = !(t && t.home);
      const showSnap = !!(t && t.native && !t.vis && t.snap);
      snap.hidden = !showSnap;
      if (showSnap && snap.src !== t.snap) snap.src = t.snap;
      if (!showSnap && snap.getAttribute("src")) snap.removeAttribute("src");
    };
    function renderBar() {
      const t = B.cur;
      bBack.disabled = !(t && t.native && t.back);
      bFwd.disabled = !(t && t.native && t.fwd);
      bRel.innerHTML = t && t.loading ? I.close : I.rotate;
      if (document.activeElement !== url) url.value = t && !t.home ? t.url : "";
      const https = t && /^https:/i.test(t.url || "");
      lockI.innerHTML = t && !t.home ? (https ? I.lock : I.info) : "";
      lockI.classList.toggle("ok", !!https);
      prog.firstChild.style.width = t && t.loading ? Math.max(6, t.prog) + "%" : "0";
      prog.classList.toggle("on", !!(t && t.loading));
      w.setTitle(t ? short(t) + " – Browser" : "Browser");
    }
    function renderTabs() {
      tabbar.innerHTML = "";
      B.tabs.forEach(t => {
        const el = h("div", {cls: "br-tab" + (t === B.cur ? " on" : ""), on: {click: () => B.select(t)}},
          h("span", {cls: "br-tt", text: short(t)}),
          h("button", {cls: "br-tx", html: I.close, "aria-label": "Tutup tab", on: {click: e => { e.stopPropagation(); B.closeTab(t); }}}));
        tabbar.appendChild(el);
      });
      tabbar.appendChild(h("button", {cls: "ibtn br-plus", html: I.plus, "aria-label": "Tab baru", on: {click: () => B.newTab("")}}));
    }
    B.update = function (t) { if (t === B.cur) renderBar(); renderTabs(); };

    B.select = function (t) {
      B.cur = t;
      renderTabs(); renderBar(); B.render();
      Brw.sync();
      if (t.home) setTimeout(() => { try { url.focus(); } catch (e) {} }, 30);
    };
    function mkTab(id) { const t = {id, url: "", title: "", loading: false, prog: 0, back: false, fwd: false, native: false, home: true, vis: false, snap: "", B}; return t; }
    function place(t, after) {
      const i = after ? B.tabs.indexOf(after) : B.tabs.length - 1;
      B.tabs.splice(i + 1, 0, t);
    }
    B.newTab = function (u, select) {
      if (B.tabs.length >= 12) { Notif.push("Terlalu banyak tab", "Tutup beberapa tab dulu", IC.browser); return null; }
      const t = mkTab(Brw.nextId());
      place(t, B.cur);
      if (u) B.navigate(t, u);
      if (select !== false) B.select(t); else { renderTabs(); }
      return t;
    };
    /* tab yang dibuat Java (window.open / target=_blank) */
    B.adopt = function (nid, parent) {
      const t = mkTab(nid);
      t.native = true; t.home = false; t.loading = true;
      Brw.reg(t);
      place(t, parent);
      B.select(t);
    };
    B.navigate = function (t, u) {
      u = WebKit.norm(u);
      if (!u) return;
      t.url = u; t.home = false; t.loading = true; t.prog = 5; t.title = "";
      if (!t.native) { t.native = true; Brw.reg(t); Native.brCreate(t.id, u, B.desktop); }
      else Native.brLoad(t.id, u);
      if (t === B.cur) { renderBar(); B.render(); }
      renderTabs();
    };
    B.open = function (u) { if (!B.cur) B.newTab(u); else B.navigate(B.cur, u); };
    B.go = function (cmd) { const t = B.cur; if (t && t.native) Native.brNav(t.id, cmd); };
    B.closeTab = function (t) {
      const i = B.tabs.indexOf(t);
      if (i < 0) return;
      B.tabs.splice(i, 1);
      if (t.native) { Native.brClose(t.id); Brw.unreg(t); }
      if (!B.tabs.length) { const n = mkTab(Brw.nextId()); B.tabs.push(n); B.select(n); return; }
      if (B.cur === t) B.select(B.tabs[Math.min(i, B.tabs.length - 1)]); else renderTabs();
    };

    function menu(e) {
      const t = B.cur, r = bMenu.getBoundingClientRect();
      Menu.show([
        {t: "Tab baru", fn: () => B.newTab("")},
        {t: "Tutup tab", fn: () => t && B.closeTab(t)},
        "-",
        {t: "Situs versi desktop", chk: true, on: B.desktop, fn: () => { B.desktop = !B.desktop; B.tabs.forEach(x => { if (x.native) Native.brDesktop(x.id, B.desktop); }); }},
        {t: "Perbesar", dis: !(t && t.native), fn: () => Native.brZoom(t.id, 1)},
        {t: "Perkecil", dis: !(t && t.native), fn: () => Native.brZoom(t.id, -1)},
        {t: "Ukuran asli", dis: !(t && t.native), fn: () => Native.brZoom(t.id, 0)},
        "-",
        {t: "Salin alamat", dis: !(t && t.url), fn: () => Native.copy(t.url)},
        {t: "Buka di aplikasi lain", dis: !(t && /^https?:/i.test(t.url || "")), fn: () => Native.openUrl(t.url)}
      ], Math.max(4, r.right - 220), r.bottom + 4);
    }

    url.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); const u = WebKit.norm(url.value); if (u) { B.open(u); url.blur(); Native.keyboard(false); } }
      else if (e.key === "Escape") { url.value = B.cur && !B.cur.home ? B.cur.url : ""; url.blur(); }
    });
    url.addEventListener("focus", () => { setTimeout(() => { try { url.select(); } catch (e) {} }, 0); });
    url.addEventListener("blur", renderBar);
    /* ukuran tampilan berubah (kerapatan/rotasi): kirim ulang posisi */
    const onDens = () => Brw.sync();
    window.addEventListener("dens", onDens);

    Brw.add(B);
    B.newTab(typeof arg === "string" ? arg : "");
    w.onclose = () => { window.removeEventListener("dens", onDens); Brw.drop(B); };
    return {
      focus() { Brw.sync(); },
      resize() { Brw.sync(); },
      open(a) { if (typeof a === "string" && a) B.open(a); }
    };
  }
});

/* Peramban biasa (tanpa Android): hanya peluncur halaman */
function mountPlain(w, arg) {
  const url = h("input", {cls: "inp", type: "text", placeholder: "Ketik alamat atau pencarian", autocomplete: "off", spellcheck: "false"});
  const openUrl = u => { if (u) window.open(u, "_blank"); };
  const go = () => openUrl(WebKit.norm(url.value));
  url.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); go(); } });
  const tiles = h("div", {cls: "br-tiles"});
  WebKit.SITES.forEach(([n, u]) => tiles.appendChild(h("button", {cls: "br-tile", type: "button", on: {click: () => openUrl(u)}},
    h("span", {cls: "br-ti", text: n.charAt(0)}), h("span", {text: n}))));
  w.body.appendChild(h("div", {cls: "br"},
    h("div", {cls: "br-bar"}, url, h("button", {cls: "btn sug", type: "button", text: "Buka", on: {click: go}})),
    h("div", {cls: "br-stage"}, h("div", {cls: "br-home"}, h("div", {cls: "br-hero", text: "Mau buka halaman apa?"}), tiles,
      h("p", {cls: "br-note", text: "Mode peramban: halaman dibuka di tab baru."})))));
  if (typeof arg === "string" && arg) openUrl(arg);
  return {};
}

/* YouTube: aplikasi peramban yang langsung membuka YouTube (versi seluler) */
Apps.reg({
  id: "youtube", name: "YouTube", icon: "", w: 960, h: 620, multi: false,
  mount(w) {
    WM.open("browser", "https://m.youtube.com");
    setTimeout(() => { if (w.close) w.close(); }, 0);
  }
});
