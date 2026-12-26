"use strict";
/* ===== Shell: top bar, dok, ringkasan aktivitas, wallpaper, popover, kunci layar ===== */
const Wall = (function () {
  /* palet: [dasar, tengah, cahaya] */
  const PALS = [
    {n: "Aubergine", c: [[.17, 0, .12], [.47, .13, .44], [.91, .33, .13]]},
    {n: "Fajar", c: [[.10, .04, .18], [.48, .16, .42], [1, .48, .24]]},
    {n: "Samudra", c: [[.01, .09, .11], [.05, .35, .35], [.18, .82, .65]]},
    {n: "Biru Malam", c: [[.04, .08, .15], [.12, .30, .54], [.38, .63, 1]]},
    {n: "Jingga", c: [[.08, .04, .02], [.42, .18, .07], [.94, .54, .24]]},
    {n: "Hutan", c: [[.02, .08, .05], [.11, .29, .18], [.48, .83, .54]]},
    {n: "Magenta", c: [[.10, .02, .09], [.48, .11, .42], [1, .37, .69]]},
    {n: "Grafit", c: [[.05, .05, .06], [.16, .16, .19], [.44, .44, .48]]}
  ];
  const cv = $("#gl"), wall = $("#wall");
  let gl = null, pr = null, U = {}, raf = 0, t0 = performance.now(), last = 0, blobUrl = null;

  function init() {
    gl = cv.getContext("webgl", {alpha: false, antialias: false, depth: false, powerPreference: "low-power"});
    if (!gl) { document.body.classList.add("nogl"); return; }
    const sh = (t, src) => { const o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); return o; };
    pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}"));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER,
      "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n" +
      "uniform vec2 r;uniform float t;uniform vec3 A;uniform vec3 B;uniform vec3 C;\n" +
      "void main(){vec2 uv=gl_FragCoord.xy/r;vec2 q=(uv-.5)*vec2(r.x/r.y,1.);\n" +
      "float a=length(q-vec2(.32*sin(t*.11),-.3+.06*cos(t*.17)));\n" +
      "float b=length(q-vec2(-.4,.36+.05*sin(t*.13)));\n" +
      "float g=clamp((1.-smoothstep(0.,.95,a))*.9+(1.-smoothstep(0.,.8,b))*.35,0.,1.);\n" +
      "float w=sin(q.x*3.2+t*.15+sin(q.y*2.3+t*.1)*1.6)*.5+.5;\n" +
      "float rib=w*(1.-smoothstep(.2,.9,a))*.35;\n" +
      "vec3 col=mix(A,B,g);col=mix(col,C,clamp(pow(g,2.2)*.9+rib*.5,0.,1.));\n" +
      "col*=.82+.18*(1.-uv.y);\n" +
      "col+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;\n" +
      "gl_FragColor=vec4(col,1.);}"));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { gl = null; document.body.classList.add("nogl"); return; }
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(pr, "p");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    ["r", "t", "A", "B", "C"].forEach(k => { U[k] = gl.getUniformLocation(pr, k); });
    size();
    addEventListener("resize", size);
    loop();
  }
  /* resolusi shader dibatasi agar tetap ringan saat kerapatan layar tinggi (gradien tidak butuh detail) */
  function size() { if (!gl) return; cv.width = Math.max(64, Math.round(Math.min(innerWidth / 2, 640))); cv.height = Math.max(64, Math.round(cv.width * innerHeight / Math.max(1, innerWidth))); gl.viewport(0, 0, cv.width, cv.height); draw(); }
  function draw() {
    if (!gl) return;
    const c = PALS[S.wall.i].c;
    gl.uniform2f(U.r, cv.width, cv.height);
    gl.uniform1f(U.t, (performance.now() - t0) / 1000);
    gl.uniform3fv(U.A, c[0]); gl.uniform3fv(U.B, c[1]); gl.uniform3fv(U.C, c[2]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  function loop() {
    raf = requestAnimationFrame(loop);
    const n = performance.now();
    if (document.hidden || n - last < 40 || !S.anim || S.wall.t !== "gl") return;
    last = n;
    draw();
  }
  let vid = null;
  function apply() {
    const img = S.wall.t === "img", vd = S.wall.t === "vid", pin = S.wall.t === "pin";
    cv.hidden = img || vd || pin;
    wall.style.backgroundImage = img ? "url(" + S.wall.url + ")" : pin ? "url(img/penguin.png)" : "";
    wall.style.backgroundColor = pin ? "#1d1d1f" : "";
    wall.style.backgroundRepeat = pin ? "no-repeat" : "";
    wall.style.backgroundPosition = pin ? "center" : "";
    wall.style.backgroundSize = pin ? "min(55vmin, 80%) auto" : "";
    if (vd) {
      if (!vid) { vid = document.createElement("video"); vid.className = "wall-vid"; vid.loop = true; vid.setAttribute("playsinline", ""); wall.appendChild(vid); }
      if (vid.src !== S.wall.url) vid.src = S.wall.url;
      vid.muted = !S.wallSound;
      vid.hidden = false;
      vid.play().catch(() => {});
    } else if (vid) { vid.pause(); vid.hidden = true; }
    if (!img && !vd && !pin) draw();
    Shell.refreshLock();
  }
  function preset(i) { S.wall = {t: "gl", i, url: null, name: PALS[i].n, path: ""}; apply(); Persist.touch(); }

  /* gambar wallpaper ditampilkan dalam ukuran kecil; berkas asli tersimpan di /sdcard/.LinuxSHKing/background */
  function setImage(src, name, path, keep) {
    const im = new Image();
    im.onload = () => {
      const W0 = im.naturalWidth || 1, H0 = im.naturalHeight || 1;
      const k = Math.min(1, 2560 / Math.max(W0, H0));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(W0 * k)); c.height = Math.max(1, Math.round(H0 * k));
      c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
      c.toBlob(blob => {
        if (!blob) { Notif.push("Gagal memuat gambar", "Format tidak didukung atau berkas rusak", IC.photos); return; }
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        blobUrl = URL.createObjectURL(blob);
        S.wall = {t: "img", i: S.wall.i, url: blobUrl, name: name || "", path: path || ""};
        apply();
        if (keep) { Persist.touch(); Notif.push("Wallpaper diubah", name || "", IC.photos); }
      }, "image/jpeg", 0.9);
    };
    im.onerror = () => Notif.push("Gagal memuat gambar", "Format tidak didukung atau berkas rusak", IC.photos);
    im.src = src;
  }
  async function fromFile(f) {
    Cur.busy(1200);
    setImage(URL.createObjectURL(f), f.name, "", true);
    return true;
  }
  /* muat ulang wallpaper tersimpan saat aplikasi dibuka */
  function restore() {
    if (S.wall.t !== "img" || !S.wall.path || !Native.has) return;
    const src = Native.readImage(S.wall.path);
    if (src) setImage(src, S.wall.name, S.wall.path, false);
  }
  async function pick() {
    Cur.busy(1500);
    if (Native.has) {
      const r = await Native.pickWallpaper();
      if (!r) return false;
      const src = Native.readImage(r.path);
      if (!src) { Notif.push("Gagal memuat gambar", "Berkas tidak dapat dibaca", IC.photos); return false; }
      setImage(src, r.name, r.path, true);
      return true;
    }
    const fs = await Pick.files("image/*", false);
    if (fs[0]) return fromFile(fs[0]);
    return false;
  }
  S.on("anim", v => { if (v) draw(); });
  /* video latar: disimpan di memori saja (tidak ke cache atau penyimpanan) */
  function setVideo(f) {
    S.wall = {t: "vid", i: S.wall.i, url: URL.createObjectURL(f), name: f.name, path: ""};
    apply(); Persist.touch();
  }
  async function pickVideo() { const fs = await Pick.files("video/*", false); if (fs[0]) setVideo(fs[0]); }
  function pin() { S.wall = {t: "pin", i: 0, url: null, name: "Pinguin", path: ""}; apply(); Persist.touch(); }
  return {PALS, init, apply, preset, pin, fromFile, pick, draw, restore, pickVideo};
})();

const Shell = (function () {
  const desk = $("#desk"), dockApps = $("#dock-apps"), ov = $("#ov"), ovq = $("#ov-q"), ovg = $("#ov-grid"), ovl = $("#ov-lab");
  const sh = {ovOpen: false};
  const FAV = ["files", "browser", "youtube", "editor", "terminal", "calc", "photos", "settings"];
  const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  const MON = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  sh.DAYS = DAYS; sh.MON = MON;

  /* ---------- top bar ---------- */
  let battery = null;
  function sysIcons() {
    const pct = battery ? Math.round(battery.level * 100) + "%" : "";
    $("#sysb").innerHTML = I.vol + (pct ? "<span>" + pct + "</span>" : "") + I.power.replace('viewBox', 'style="width:14px;height:14px" viewBox');
  }
  function clock() {
    const d = new Date();
    $("#clk").textContent = DAYS[d.getDay()].slice(0, 3) + " " + d.getDate() + " " + MON[d.getMonth()].slice(0, 3) + "  " + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
    if (!$("#lock").hidden) lockDraw();
  }
  $("#act").addEventListener("click", () => { if (typeof XMenu !== "undefined") XMenu.toggle(); });
  $("#clk").addEventListener("click", () => togglePop("cal"));
  $("#sysb").addEventListener("click", () => togglePop("sys"));
  $("#ov-si").innerHTML = I.search;

  /* ---------- dok ---------- */
  function dockItem(app, running) {
    const ws = WM.byApp(app.id);
    const b = h("button", {cls: "di", html: app.icon, data: {tip: app.name, app: app.id}});
    if (ws.length) {
      b.appendChild(h("span", {cls: "dots"}, ws.slice(0, 3).map(() => h("i"))));
      if (ws.some(w => w === WM.act && !w.min)) b.classList.add("on");
    }
    b.addEventListener("click", () => dockClick(app));
    b.addEventListener("contextmenu", e => {
      const items = [{t: ws.length ? "Jendela baru" : "Buka", fn: () => { if (app.multi || !ws.length) WM.open(app.id); else WM.focus(ws[0]); }}];
      if (ws.length) items.push({t: "Tutup" + (ws.length > 1 ? " semua" : ""), fn: () => ws.slice().forEach(w => WM.close(w))});
      Menu.show(items, e.clientX + 6, e.clientY - 10);
    });
    return b;
  }
  function dockClick(app) {
    if (sh.ovOpen) sh.overview(false);
    const ws = WM.byApp(app.id);
    if (!ws.length) { WM.open(app.id); return; }
    const vis = ws.filter(w => !w.min);
    if (vis.includes(WM.act)) {
      if (ws.length > 1) { const i = ws.indexOf(WM.act); WM.focus(ws[(i + 1) % ws.length]); }
      else WM.minimize(WM.act);
    } else WM.focus(ws.slice().sort((a, b) => b.el.style.zIndex - a.el.style.zIndex)[0]);
  }
  sh.dockUpdate = function () {
    dockApps.innerHTML = "";
    FAV.forEach(id => dockApps.appendChild(dockItem(Apps.map[id])));
    const extra = Apps.order.filter(id => !FAV.includes(id) && WM.byApp(id).length);
    if (extra.length) { dockApps.appendChild(h("div", {cls: "dsep"})); extra.forEach(id => dockApps.appendChild(dockItem(Apps.map[id]))); }
  };
  $("#showapps").innerHTML = IC.grid;
  $("#showapps").addEventListener("click", () => { if (typeof Start !== "undefined") Start.toggle(); });

  /* ---------- ikon desktop ---------- */
  const icons = $("#icons");
  /* ukuran sel grid (ikut ukuran ikon); dipakai drawIcons dan layoutIcons */
  function cellSize() {
    const cs = getComputedStyle(document.documentElement);
    const bw = parseFloat(cs.getPropertyValue("--cw")) || 82, bh = parseFloat(cs.getPropertyValue("--rh")) || 86;
    const dw = desk.clientWidth, dh = desk.clientHeight;
    if (!dw || !dh) return {cw: bw, rh: bh, cols: 1, rows: 1};
    /* jumlah kolom/baris bulat; sel dilebarkan sedikit supaya grid pas penuh di layar, tanpa sisa */
    const cols = Math.max(1, Math.floor(dw / bw)), rows = Math.max(1, Math.floor(dh / bh));
    return {cw: dw / cols, rh: dh / rows, cols, rows};
  }
  /* sel (x,y) kosong bila tidak ada ikon lain yang hampir di situ */
  function isFreeAt(el, x, y, others) {
    const {cw, rh} = cellSize();
    return !others.some(o => o !== el && Math.abs(parseFloat(o.style.left) - x) < cw * 0.5 && Math.abs(parseFloat(o.style.top) - y) < rh * 0.5);
  }
  sh.drawIcons = function () {
    icons.innerHTML = "";
    let savedPos = {};
    try { savedPos = JSON.parse(S.icoPos || "{}") || {}; } catch (e) { savedPos = {}; }
    /* ketuk dua kali lalu geser = pindahkan ikon; posisi disimpan per ikon */
    /* saat dilepas, ikon menempel ke sel grid kosong terdekat; grid tetap seukuran layar */
    function snapIcon(el) {
      const {cw, rh, cols, rows} = cellSize();
      const maxC = cols - 1, maxR = rows - 1;
      const x0 = parseFloat(el.style.left) || 0, y0 = parseFloat(el.style.top) || 0;
      const c0 = clamp(Math.round(x0 / cw), 0, maxC), r0 = clamp(Math.round(y0 / rh), 0, maxR);
      const others = $$(".dico", icons).filter(o => o !== el && o.style.position === "absolute");
      let best = null;
      for (let r = 0; r <= maxR; r++) for (let c = 0; c <= maxC; c++) {
        const d = Math.abs(c - c0) + Math.abs(r - r0);
        if (best && d >= best.d) continue;
        if (!isFreeAt(el, c * cw, r * rh, others)) continue;
        best = {x: c * cw, y: r * rh, d};
      }
      if (best) { el.style.left = best.x + "px"; el.style.top = best.y + "px"; }
    }
    function bindIconDrag(el, key) {
      let last = 0, drag = null, lastE = null;
      /* taruh ikon di bawah jari/kursor, dibatasi di dalam area grid */
      const place = () => {
        if (!drag || !drag.moved || !lastE) return;
        const ir = icons.getBoundingClientRect();
        const x = Math.max(0, Math.min(ir.width - el.offsetWidth, lastE.clientX - ir.left - drag.ox));
        const y = Math.max(0, Math.min(ir.height - el.offsetHeight, lastE.clientY - ir.top - drag.oy));
        el.style.position = "absolute"; el.style.left = x + "px"; el.style.top = y + "px";
      };
      const move = e => {
        if (!drag) return;
        if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
        drag.moved = true;
        lastE = e;
        place();
      };
      const end = () => {
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerup", end);
        document.removeEventListener("pointercancel", end);
        if (!drag) return;
        const d = drag; drag = null;
        el.classList.remove("dragging");
        document.documentElement.classList.remove("grid-on");
        if (!d.moved) return;
        el.dataset.moved = "1";
        const pos = {};
        try { Object.assign(pos, JSON.parse(S.icoPos || "{}") || {}); } catch (e) { /* abaikan */ }
        snapIcon(el);
        pos[key] = {x: parseFloat(el.style.left), y: parseFloat(el.style.top)};
        S.set("icoPos", JSON.stringify(pos));
      };
      el.addEventListener("pointerdown", e => {
        if (e.button !== 0) return;
        const now = Date.now(), second = now - last < 450;
        last = now;
        delete el.dataset.moved;
        if (!second) return;
        const r = el.getBoundingClientRect();
        drag = {ox: e.clientX - r.left, oy: e.clientY - r.top, ir: icons.getBoundingClientRect(), sx: e.clientX, sy: e.clientY, moved: false};
        el.classList.add("dragging");
        document.documentElement.classList.add("grid-on");
        document.addEventListener("pointermove", move);
        document.addEventListener("pointerup", end);
        document.addEventListener("pointercancel", end);
      });
    }
    const mk = (svg, name, fn, key) => {
      const el = h("div", {cls: "dico", html: svg, on: {
        dblclick: e => { if (el.dataset.moved) return; fn(); },
        click: e => { if (el.dataset.moved) return; if (!S.tp) fn(); else { $$(".dico.sel").forEach(x => x.classList.remove("sel")); el.classList.add("sel"); } }
      }}, h("span", {text: name}));
      const p = savedPos[key];
      if (p) { el.dataset.free = "1"; el.style.position = "absolute"; el.style.left = p.x + "px"; el.style.top = p.y + "px"; }
      bindIconDrag(el, key);
      icons.appendChild(el);
    };
    mk(FI.home, "Rumah", () => WM.open("files", FS.HOME), "home");
    mk(FI.trash, "Sampah", () => WM.open("files", FS.TRASH), "trash");
    (FS.list(FS.HOME + "/Desktop") || []).forEach(e => {
      const k = e.node.t === "d" ? "folder" : FS.kind(e.name, e.node.m);
      mk(FI[k] || FI.file, e.name, () => sh.openPath(e.path), "f:" + e.path);
      icons.lastElementChild.addEventListener("contextmenu", ev => {
        ev.preventDefault(); ev.stopPropagation();
        Menu.show([
          {t: "Buka", i: I.open, fn: () => sh.openPath(e.path)},
          {t: "Ganti Nama…", i: I.edit, fn: async () => {
            const n = await Dialog.prompt("Ganti Nama", null, e.name, "Ganti");
            if (!n || n === e.name) return;
            if (FS.get(FS.dirname(e.path) + "/" + n)) Notif.push("Nama sudah dipakai", n, IC.files);
            else { FS.mv(e.path, FS.dirname(e.path) + "/" + n); sh.drawIcons(); }
          }},
          "-",
          {t: "Pindahkan ke Sampah", i: I.trash, fn: () => { FS.trash(e.path); sh.drawIcons(); }},
          {t: "Hapus permanen", i: I.trash, fn: async () => {
            if (await Dialog.confirm("Hapus permanen?", e.name, "Hapus", true)) { FS.rm(e.path); sh.drawIcons(); }
          }}
        ], ev.clientX, ev.clientY);
      });
    });
    /* pintasan aplikasi Android yang ditambahkan dari Aplikasi perangkat */
    (S.dapps || []).forEach(a => {
      mk(a.i ? '<img alt="" draggable="false" src="' + a.i + '">' : FI.file, a.n, () => Native.launch(a.p), "a:" + a.p);
      icons.lastElementChild.addEventListener("contextmenu", ev => {
        ev.preventDefault(); ev.stopPropagation();
        Menu.show([{t: "Hapus dari desktop", i: I.trash, fn: () => { S.set("dapps", (S.dapps || []).filter(x => x.p !== a.p)); sh.drawIcons(); }}], ev.clientX, ev.clientY);
      });
    });
  };
  /* ikon yang belum punya posisi tersimpan ditaruh di grid awal (kanan atas layar, lalu ke kiri) */
  function layoutIcons() {
    const dw = desk.clientWidth, dh = desk.clientHeight;
    if (!dw || !dh) return;
    const {cw, rh, cols, rows} = cellSize();
    /* grid fixed: tepat selebar dan setinggi area desktop, tanpa sel sisa */
    icons.style.width = dw + "px"; icons.style.height = dh + "px";
    let gl = icons.querySelector("#gridlines");
    if (!gl) { gl = document.createElement("div"); gl.id = "gridlines"; icons.insertBefore(gl, icons.firstChild); }
    gl.style.backgroundSize = cw + "px " + rh + "px";
    const els = $$(".dico", icons), placed = [];
    els.forEach(el => {
      el.style.position = "absolute";
      el.style.width = cw + "px"; el.style.height = rh + "px";   /* satu ikon = satu sel */
      if (!el.dataset.free) return;
      /* posisi tersimpan yang di luar grid (mis. setelah resolusi berubah) ditarik masuk */
      const c = clamp(Math.round((parseFloat(el.style.left) || 0) / cw), 0, cols - 1), r = clamp(Math.round((parseFloat(el.style.top) || 0) / rh), 0, rows - 1);
      el.style.left = c * cw + "px"; el.style.top = r * rh + "px";
      placed.push(el);
    });
    let n = 0;
    els.forEach(el => {
      if (el.dataset.free) return;
      let x = 0, y = 0, guard = 0;
      do {
        const col = Math.floor(n / rows), row = n % rows; n++; guard++;
        x = Math.max(0, (cols - 1 - col) * cw); y = row * rh;
      } while (!isFreeAt(el, x, y, placed) && guard < 500);
      el.style.left = x + "px"; el.style.top = y + "px";
      placed.push(el);
    });
  }
  const drawIconsGrid = sh.drawIcons;
  sh.drawIcons = function () { drawIconsGrid(); layoutIcons(); };
  window.addEventListener("dens", () => { try { sh.drawIcons(); } catch (e) {} });
  window.addEventListener("resize", () => { try { layoutIcons(); } catch (e) {} });
  icons.addEventListener("click", e => { if (e.target === icons) $$(".dico.sel").forEach(x => x.classList.remove("sel")); });
  desk.addEventListener("click", e => { if (e.target === desk || e.target === icons) $$(".dico.sel").forEach(x => x.classList.remove("sel")); });
  desk.addEventListener("contextmenu", e => {
    if (e.target !== desk && e.target !== icons) return;
    const r = desk.getBoundingClientRect();
    Menu.show([
      {t: "Folder Baru", i: I.folderPlus, fn: async () => { const n = await Dialog.prompt("Folder Baru", "Nama folder", "Folder tanpa nama", "Buat"); if (n) { FS.mkdir(FS.HOME + "/Desktop/" + n); sh.drawIcons(); } }},
      {t: "Dokumen Baru", i: I.doc, fn: () => { FS.write(FS.HOME + "/Desktop/" + FS.uniq(FS.HOME + "/Desktop", "Dokumen baru.txt"), ""); sh.drawIcons(); }},
      "-",
      {t: "Ukuran ikon", i: I.grid, sub: [
        {t: "Kecil", rad: true, chk: true, on: S.icoSize === "s", fn: () => S.set("icoSize", "s")},
        {t: "Normal", rad: true, chk: true, on: S.icoSize === "m", fn: () => S.set("icoSize", "m")},
        {t: "Besar", rad: true, chk: true, on: S.icoSize === "l", fn: () => S.set("icoSize", "l")}]},
      {t: "Tampilkan label ikon", chk: true, on: S.icoLabels, fn: () => S.set("icoLabels", !S.icoLabels)},
      {t: "Atur ulang posisi ikon", fn: () => { S.set("icoPos", "{}"); sh.drawIcons(); }},
      {t: "Wallpaper video dari perangkat…", i: I.image, fn: () => Wall.pickVideo()},
      {t: "Suara latar video", chk: true, on: S.wallSound, fn: () => S.set("wallSound", !S.wallSound)},
      {t: "Ubah Latar Belakang…", i: I.wall, fn: () => WM.open("settings", "bg")},
      {t: "Wallpaper Pinguin", i: I.wall, fn: () => Wall.pin()},
      {t: "Ganti wallpaper dari perangkat…", i: I.image, fn: () => Wall.pick()},
      {t: "Pengaturan Tampilan", i: I.gear, fn: () => WM.open("settings", "look")},
      {t: "Buka di Terminal", i: I.term, fn: () => WM.open("terminal")}
    ], e.clientX, e.clientY);
  });

  /* dipanggil saat tema ikon / bahasa berubah: ikon dok, desktop, dan jendela ikut diperbarui */
  sh.refreshIcons = function () {
    $("#showapps").innerHTML = IC.grid;
    sh.dockUpdate();
    sh.drawIcons();
    WM.list.forEach(w => { w.hi.innerHTML = w.app.icon; });
    if (sh.ovOpen) { appGrid(ovq.value.trim().toLowerCase()); }
    if (typeof Start !== "undefined" && Start.isOpen()) Start.render();
  };

  sh.openPath = function (p) {
    const n = FS.get(p);
    if (!n) return;
    if (n.t === "d") { WM.open("files", p); return; }
    const k = FS.kind(FS.basename(p), n.m);
    if (k === "image") WM.open("photos", {path: p});
    else if (k === "audio" || k === "video") WM.open("media", {path: p});
    else WM.open("editor", {path: p});
  };

  /* ---------- ringkasan & grid aplikasi ---------- */
  function appGrid(q) {
    ovg.innerHTML = "";
    const apps = Apps.order.map(id => Apps.map[id]).filter(a => !q || a.name.toLowerCase().indexOf(q) >= 0);
    apps.sort((a, b) => a.name.localeCompare(b.name, "id"));
    apps.forEach(a => ovg.appendChild(h("div", {cls: "ova", html: a.icon, on: {click: () => { sh.overview(false); WM.open(a.id); }}}, h("span", {text: a.name}))));
    if (q) {
      const fs = FS.find(q, 12);
      if (fs.length) {
        ovg.appendChild(h("div", {cls: "ovh", text: "Berkas"}));
        fs.forEach(e => ovg.appendChild(h("div", {cls: "ova", html: e.node.t === "d" ? FI.folder : (FI[FS.kind(e.name, e.node.m)] || FI.file), on: {click: () => { sh.overview(false); sh.openPath(e.path); }}}, h("span", {text: e.name}))));
      }
      if (!apps.length && !fs.length) ovg.appendChild(h("div", {cls: "ovh", text: "Tidak ada hasil untuk “" + q + "”"}));
    }
  }
  sh.ovLayout = function () {
    ovl.innerHTML = "";
    const ws = WM.list;
    const A = WM.area();
    const top = 52, pd = 14;
    const n = ws.length;
    if (!n) return;
    const aw = A.w - pd * 2, ah = A.h - top - pd;
    const cols = clamp(Math.round(Math.sqrt(n * aw / ah)), 1, n), rows = Math.ceil(n / cols);
    const cw = aw / cols, ch = ah / rows, lab = 24;
    ws.forEach((w, i) => {
      const c = i % cols, r = Math.floor(i / cols);
      const W = w.el.offsetWidth, H = w.el.offsetHeight;
      const s = Math.min((cw - 16) / W, (ch - lab - 10) / H, 1);
      const x = pd + c * cw + (cw - W * s) / 2, y = top + r * ch + (ch - lab - H * s) / 2;
      w.el.style.setProperty("--tx", x - w.el.offsetLeft + "px");
      w.el.style.setProperty("--ty", y - w.el.offsetTop + "px");
      w.el.style.setProperty("--s", s);
      const l = h("div", {cls: "ovl"}, h("span", {html: ""}), h("button", {cls: "ovx", html: I.close, on: {click: ev => { ev.stopPropagation(); WM.close(w); }}}));
      l.firstChild.textContent = w.tt.textContent;
      l.insertBefore(h("i", {html: w.app.icon, style: "width:18px;height:18px;display:block;flex:none"}), l.firstChild);
      l.style.left = x + "px"; l.style.top = y + H * s + 4 + "px"; l.style.width = Math.max(90, W * s) + "px";
      ovl.appendChild(l);
    });
  };
  sh.overview = function (on, mode) {
    if (on === sh.ovOpen && (!on || !mode || ov.dataset.m === mode)) return;
    Menu.hide(); closePops();
    if (on) {
      mode = mode || (WM.list.length ? "win" : "apps");
      sh.ovOpen = true;
      ov.dataset.m = mode;
      ov.hidden = false;
      ovq.value = "";
      WM.list.forEach(w => { if (w.min) { w.el.hidden = false; } });
      desk.classList.add("ov");
      desk.classList.toggle("ovapps", mode === "apps");
      if (mode === "apps") { ovl.innerHTML = ""; appGrid(""); ovg.classList.add("on"); }
      else { ovg.classList.remove("on"); sh.ovLayout(); }
      $("#act").classList.add("on");
    } else {
      sh.ovOpen = false;
      ov.hidden = true;
      desk.classList.remove("ov", "ovapps");
      ovg.classList.remove("on");
      ovl.innerHTML = "";
      ovq.blur();
      WM.list.forEach(w => { w.el.style.removeProperty("--tx"); w.el.style.removeProperty("--ty"); w.el.style.removeProperty("--s"); if (w.min) setTimeout(() => { if (w.min && !sh.ovOpen) w.el.hidden = true; }, 300); });
      $("#act").classList.remove("on");
    }
  };
  ovq.addEventListener("input", () => {
    const q = ovq.value.trim().toLowerCase();
    if (q) { desk.classList.add("ovapps"); ovl.innerHTML = ""; ovg.classList.add("on"); ov.dataset.m = "apps"; appGrid(q); }
    else if (WM.list.length) { ov.dataset.m = "win"; desk.classList.remove("ovapps"); ovg.classList.remove("on"); sh.ovLayout(); }
    else appGrid("");
  });
  ovq.addEventListener("keydown", e => { if (e.key === "Enter") { const f = $(".ova", ovg); if (f) f.click(); } });
  $("#ov-s").addEventListener("pointerdown", () => {});
  ov.addEventListener("click", e => { if (e.target === ov || e.target === ovl || e.target === ovg) sh.overview(false); });
  desk.addEventListener("click", e => { if (sh.ovOpen && (e.target === desk)) sh.overview(false); });

  /* ---------- popover: menu sistem + kalender ---------- */
  const pops = {sys: $("#pop-sys"), cal: $("#pop-cal")};
  let calY, calM, calSel;
  function closePops() { Object.keys(pops).forEach(k => { pops[k].hidden = true; }); $("#sysb").classList.remove("on"); $("#clk").classList.remove("on"); }
  function togglePop(k) {
    const was = !pops[k].hidden;
    Menu.hide(); closePops();
    if (was) return;
    if (sh.ovOpen) sh.overview(false);
    if (k === "sys") { buildSys(); $("#sysb").classList.add("on"); }
    else { const d = new Date(); calY = d.getFullYear(); calM = d.getMonth(); calSel = d.getDate(); buildCal(); $("#clk").classList.add("on"); }
    pops[k].hidden = false;
  }
  sh.refreshPop = function () { if (!pops.cal.hidden) buildCal(); };
  function calGrid(y, m, sel, onPick) {
    const first = new Date(y, m, 1).getDay(), dim = new Date(y, m + 1, 0).getDate(), t = new Date();
    const g = h("div", {style: "display:grid;grid-template-columns:repeat(7,1fr);gap:2px;text-align:center;font-size:12px"});
    ["M", "S", "S", "R", "K", "J", "S"].forEach(d => g.appendChild(h("div", {text: d, style: "color:#999;padding:3px 0"})));
    for (let i = 0; i < first; i++) g.appendChild(h("div"));
    for (let d = 1; d <= dim; d++) {
      const today = d === t.getDate() && m === t.getMonth() && y === t.getFullYear();
      const b = h("button", {text: d, style: "height:28px;border:0;border-radius:14px;background:" + (today ? "var(--acc)" : d === sel ? "rgba(255,255,255,.18)" : "transparent") + ";color:inherit;font-weight:" + (today ? 700 : 400)});
      b.addEventListener("click", () => onPick(d));
      g.appendChild(b);
    }
    return g;
  }
  sh.calGrid = calGrid;
  function buildCal() {
    const p = pops.cal;
    p.innerHTML = "";
    const n = h("div", {cls: "cal-n"}, h("h4", {text: "Notifikasi"}));
    if (!Notif.list.length) n.appendChild(h("div", {cls: "nn", text: "Tidak ada notifikasi"}));
    Notif.list.slice(0, 5).forEach(x => n.appendChild(h("div", {cls: "ni"}, h("b", {text: x.title}), x.body || "")));
    const d = new Date();
    const c = h("div", {cls: "cal-c"},
      h("div", {style: "font-size:13px;color:#bbb"}, DAYS[d.getDay()]),
      h("div", {style: "font-size:20px;font-weight:600;margin-bottom:8px", text: d.getDate() + " " + MON[d.getMonth()] + " " + d.getFullYear()}),
      h("div", {style: "display:flex;align-items:center;gap:6px;margin-bottom:6px"},
        h("b", {style: "flex:1", text: MON[calM] + " " + calY}),
        h("button", {cls: "rb", html: I.back, style: "width:28px;height:28px", on: {click: () => { calM--; if (calM < 0) { calM = 11; calY--; } buildCal(); }}}),
        h("button", {cls: "rb", html: I.fwd, style: "width:28px;height:28px", on: {click: () => { calM++; if (calM > 11) { calM = 0; calY++; } buildCal(); }}})),
      calGrid(calY, calM, calSel, v => { calSel = v; buildCal(); }));
    p.append(n, c);
  }
  function qsRow(icon, min, max, step, val, fn) {
    const r = h("input", {type: "range", min, max, step, value: val});
    r.addEventListener("input", () => fn(+r.value));
    return h("div", {cls: "qs-row", html: icon}, r);
  }
  function buildSys() {
    const p = pops.sys;
    p.innerHTML = "";
    const tgl = (icon, name, key, inv) => {
      const b = h("button", {cls: "qs-t" + ((inv ? !S[key] : S[key]) ? " on" : ""), html: icon}, h("span", {text: name}));
      b.addEventListener("click", () => { S.set(key, !S[key]); buildSys(); });
      return b;
    };
    p.append(
      qsRow(I.vol, 0, 1, 0.01, S.vol, v => S.set("vol", v)),
      qsRow(I.sun, 0.15, 1, 0.01, S.bright, v => S.set("bright", v)),
      h("div", {cls: "qs-grid"}, tgl(I.moon, "Gaya Gelap", "dark"), tgl(I.sun, "Cahaya Malam", "night"), tgl(I.pointer, "Trackpad", "tp"), tgl(I.info, "Jangan Ganggu", "dnd")),
      h("div", {cls: "qs-f"},
        h("span", {style: "font-size:12px;color:#bbb", text: battery ? "Baterai " + Math.round(battery.level * 100) + "%" + (battery.charging ? " (mengisi)" : "") : ""}),
        h("span", {cls: "sp"}),
        h("button", {cls: "rb", html: I.gear, "aria-label": "Pengaturan", on: {click: () => { closePops(); WM.open("settings"); }}}),
        h("button", {cls: "rb", html: I.lock, "aria-label": "Kunci", on: {click: () => { closePops(); sh.lock(); }}}),
        h("button", {cls: "rb", html: I.power, "aria-label": "Keluar", on: {click: async () => { closePops(); if (await Dialog.confirm("Keluar dari LinuxSHKing?", "Semua jendela dan berkas di memori akan hilang.", "Keluar", true)) Native.exit(); }}})));
  }

  /* ---------- kunci layar ---------- */
  function lockDraw() {
    const d = new Date(), l = $("#lock");
    let t = l.querySelector(".lk-time");
    if (!t) { t = h("div", {cls: "lk-time"}); l.prepend(t); }
    t.innerHTML = "";
    t.append(h("div", {cls: "lt", text: pad2(d.getHours()) + ":" + pad2(d.getMinutes())}),
      h("div", {cls: "ld", text: DAYS[d.getDay()] + ", " + d.getDate() + " " + MON[d.getMonth()]}));
    if (typeof Lock !== "undefined") { Lock.build(l); Lock.render(); }
  }
  sh.lock = function () { Menu.hide(); closePops(); lockDraw(); $("#lock").hidden = false; };
  sh.refreshLock = function () {};
  $("#lock").addEventListener("click", () => Lock.tap());

  /* ---------- efek layar ---------- */
  S.on("bright", v => { $("#dim").style.opacity = String(1 - v); Native.brightness(v); });
  S.on("night", v => { $("#night").hidden = !v; });
  S.on("vol", () => {});

  /* ---------- Back Android ---------- */
  window.desk = {
    back() {
      if (!$("#lock").hidden) { if (!S.pass) $("#lock").hidden = true; return true; }
      if (typeof Start !== "undefined" && Start.isOpen()) { Start.hide(); return true; }
      if (typeof XMenu !== "undefined" && XMenu.isOpen()) { XMenu.hide(); return true; }
      if (!$("#modal").hidden) { Dialog.cancel(); return true; }
      if (Menu.open) { Menu.hide(); return true; }
      if (Object.keys(pops).some(k => !pops[k].hidden)) { closePops(); return true; }
      if (sh.ovOpen) { sh.overview(false); return true; }
      if (typeof Brw !== "undefined" && Brw.back()) return true;
      const top = WM.list.filter(w => !w.min).sort((a, b) => b.el.style.zIndex - a.el.style.zIndex)[0];
      if (top) { WM.minimize(top); return true; }
      return false;
    }
  };

  /* ---------- klik di luar menutup menu/popover ---------- */
  addEventListener("pointerdown", e => {
    if (Menu.open && !e.target.closest("#menu,#menu2")) Menu.hide();
    if (typeof Start !== "undefined" && Start.isOpen() && !e.target.closest("#start,#showapps")) Start.hide();
    if (!e.target.closest(".pop,#sysb,#clk")) closePops();
  }, true);

  /* ---------- keyboard fisik ---------- */
  addEventListener("keydown", e => {
    if (e.key === "Meta" || e.key === "OS") { e.preventDefault(); sh.overview(!sh.ovOpen); }
    else if (e.key === "Escape") { if (!window.desk.back()) {} }
    else if (e.altKey && e.key === "Tab") { e.preventDefault(); WM.cycle(1); }
    else if (e.altKey && e.key === "F4") { e.preventDefault(); if (WM.act) WM.close(WM.act); }
    else if (e.ctrlKey && e.altKey && (e.key === "t" || e.key === "T")) { e.preventDefault(); WM.open("terminal"); }
  });

  /* ---------- baterai (jika tersedia) ---------- */
  if (navigator.getBattery) navigator.getBattery().then(b => { battery = b; sysIcons(); b.addEventListener("levelchange", sysIcons); }).catch(() => {});

  sh.start = function () {
    sysIcons();
    clock();
    setInterval(clock, 10000);
    sh.dockUpdate();
    sh.drawIcons();
  };
  return sh;
})();
