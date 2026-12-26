"use strict";
/* ===== Gambar (penampil foto) ===== */
Apps.reg({
  id: "photos", name: "Gambar", icon: IC.photos, multi: true, w: 640, h: 400,
  mount(w, arg) {
    let items = [], idx = 0, z = 1, px = 0, py = 0, rot = 0, fitMode = true, urls = [];
    const stage = h("div", {cls: "ph-stage", data: {cursor: "grab"}});
    const img = h("img", {alt: "", draggable: "false"});
    stage.appendChild(img);
    const info = h("span", {cls: "ph-info"});
    const mk = (ic, tip, fn) => h("button", {cls: "ibtn", html: ic, data: {tip}, on: {click: fn}});
    const bar = h("div", {cls: "ph-bar"}, mk(I.prev, "Sebelumnya", () => show(idx - 1)), mk(I.next, "Berikutnya", () => show(idx + 1)), info,
      mk(I.minus, "Perkecil", () => zoom(1 / 1.25)), mk(I.fit, "Pas layar", () => fit()), mk(I.plus, "Perbesar", () => zoom(1.25)), mk(I.rotate, "Putar", () => { rot = (rot + 90) % 360; fit(); }));
    const empty = h("div", {cls: "ph-empty"}, h("div", {html: FI.image}), h("div", {text: "Belum ada gambar"}), h("button", {cls: "btn sug", text: "Buka gambar…", on: {click: openDev}}));
    w.hl.append(h("button", {cls: "btn", html: I.open, on: {click: openDev}}, h("span", {text: "Buka"})));
    w.hr.append(h("button", {cls: "ibtn", html: I.wall, data: {tip: "Jadikan wallpaper"}, on: {click: setWall}}));
    w.body.append(h("div", {cls: "ph"}, stage, empty, bar));

    function apply() {
      const r = img.naturalWidth ? img : null;
      if (!r) return;
      img.style.transform = "translate(-50%,-50%) translate(" + px + "px," + py + "px) rotate(" + rot + "deg) scale(" + z + ")";
    }
    function fit() {
      if (!img.naturalWidth) return;
      const sw = stage.clientWidth, sh = stage.clientHeight, side = rot % 180 !== 0;
      const iw = side ? img.naturalHeight : img.naturalWidth, ih = side ? img.naturalWidth : img.naturalHeight;
      z = Math.min(sw / iw, sh / ih, 1); px = py = 0; fitMode = true;
      apply();
    }
    function zoom(f, cx, cy) {
      const nz = clamp(z * f, 0.05, 16), k = nz / z;
      if (cx !== undefined) { const r = stage.getBoundingClientRect(), ox = cx - r.left - r.width / 2, oy = cy - r.top - r.height / 2; px = ox - (ox - px) * k; py = oy - (oy - py) * k; }
      else { px *= k; py *= k; }
      z = nz; fitMode = false; apply();
    }
    function show(i) {
      if (!items.length) { empty.hidden = false; stage.hidden = true; info.textContent = ""; return; }
      idx = (i + items.length) % items.length;
      empty.hidden = true; stage.hidden = false;
      const it = items[idx];
      img.style.visibility = "hidden";
      img.onload = () => { rot = 0; fit(); img.style.visibility = ""; };
      img.onerror = () => { Notif.push("Tidak dapat menampilkan gambar", it.name, IC.photos); img.style.visibility = ""; };
      img.src = it.url;
      info.textContent = it.name + "  (" + (idx + 1) + "/" + items.length + ")";
      w.setTitle(it.name);
    }
    async function openDev() {
      const fs = await Pick.files("image/*", true);
      if (!fs.length) return;
      fs.forEach(f => { const u = URL.createObjectURL(f); urls.push(u); items.push({name: f.name, url: u, file: f}); });
      show(items.length - fs.length);
    }
    async function setWall() {
      const it = items[idx];
      if (!it) return;
      if (it.file) Wall.fromFile(it.file);
      else { const b = await (await fetch(it.url)).blob(); Wall.fromFile(new File([b], it.name, {type: b.type})); }
    }
    function load(p) {
      const dir = FS.dirname(p), l = (FS.list(dir) || []).filter(e => e.node.t === "f" && FS.kind(e.name, e.node.m) === "image");
      items = l.map(e => ({name: e.name, url: FS.url(e.node), path: e.path, node: e.node}));
      show(Math.max(0, items.findIndex(x => x.path === p)));
    }
    /* seret / zoom */
    let drag = null;
    stage.addEventListener("pointerdown", e => { if (e.button !== 0) return; drag = {x: e.clientX, y: e.clientY, px, py}; Cur.force("grabbing"); });
    const mv = e => { if (!drag) return; px = drag.px + e.clientX - drag.x; py = drag.py + e.clientY - drag.y; fitMode = false; apply(); };
    const up = () => { if (drag) { drag = null; Cur.force(null); } };
    document.addEventListener("pointermove", mv); document.addEventListener("pointerup", up);
    stage.addEventListener("wheel", e => { e.preventDefault(); if (e.ctrlKey) zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX, e.clientY); else { px -= e.deltaX; py -= e.deltaY; apply(); } }, {passive: false});
    stage.addEventListener("dblclick", e => { if (fitMode) { zoom(1 / z, e.clientX, e.clientY); } else fit(); });
    const ro = new ResizeObserver(() => { if (fitMode) fit(); });
    ro.observe(stage);
    if (arg && arg.path) load(arg.path); else show(0);
    return {open(a) { if (a && a.path) load(a.path); }, destroy() { ro.disconnect(); document.removeEventListener("pointermove", mv); document.removeEventListener("pointerup", up); urls.forEach(u => URL.revokeObjectURL(u)); }};
  }
});

/* ===== Pemutar Media (audio & video) ===== */
Apps.reg({
  id: "media", name: "Pemutar Media", icon: IC.media, w: 620, h: 380,
  mount(w, arg) {
    let list = [], cur = -1, urls = [], seeking = false;
    const v = h("video", {playsinline: "", preload: "metadata"});
    const art = h("div", {cls: "md-art", html: FI.audio}, h("div", {cls: "md-t"}));
    const stage = h("div", {cls: "md-stage"}, v, art);
    const pl = h("ul", {cls: "lst md-list"});
    const seek = h("input", {type: "range", min: 0, max: 1000, step: 1, value: 0, cls: "md-seek"});
    const tm = h("span", {cls: "md-time", text: "0:00 / 0:00"});
    const vol = h("input", {type: "range", min: 0, max: 1, step: 0.05, value: S.vol, cls: "md-vol"});
    const mk = (ic, tip, fn) => h("button", {cls: "ibtn", html: ic, data: {tip}, on: {click: fn}});
    const bPlay = mk(I.play, "Putar", () => toggle());
    const bar = h("div", {cls: "md-bar"}, mk(I.prev, "Sebelumnya", () => go(cur - 1)), bPlay, mk(I.next, "Berikutnya", () => go(cur + 1)), seek, tm, h("span", {html: I.vol, cls: "md-vi"}), vol);
    const side = h("div", {cls: "md-side"}, pl);
    w.hl.append(h("button", {cls: "btn", html: I.open, on: {click: openDev}}, h("span", {text: "Buka"})));
    w.hr.append(h("button", {cls: "ibtn", html: I.list, data: {tip: "Daftar putar"}, on: {click: () => root.classList.toggle("noside")}}));
    stage.appendChild(bar);   /* kontrol jadi overlay di atas video */
    const root = h("div", {cls: "md"}, h("div", {cls: "md-main"}, stage), side);
    w.body.appendChild(root);
    const fmt = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ":" + pad2(s % 60); };
    function drawList() {
      pl.innerHTML = "";
      if (!list.length) pl.appendChild(h("li", {text: "Daftar putar kosong", style: "color:var(--mut)"}));
      list.forEach((it, i) => pl.appendChild(h("li", {cls: i === cur ? "on" : "", html: it.kind === "video" ? FI.video : FI.audio, on: {click: () => go(i)}}, h("span", {text: it.name, style: "overflow:hidden;text-overflow:ellipsis;white-space:nowrap"}))));
    }
    function go(i) {
      if (!list.length) return;
      cur = (i + list.length) % list.length;
      const it = list[cur];
      v.src = it.url;
      art.classList.toggle("show", it.kind !== "video");
      $(".md-t", art).textContent = it.name;
      w.setTitle(it.name);
      v.volume = S.vol;
      v.play().catch(() => {});
      drawList();
    }
    function toggle() { if (!v.src) { openDev(); return; } if (v.paused) v.play().catch(() => {}); else v.pause(); }
    async function openDev() {
      const fs = await Pick.files("audio/*,video/*", true);
      if (!fs.length) return;
      const n0 = list.length;
      fs.forEach(f => { const u = URL.createObjectURL(f); urls.push(u); list.push({name: f.name, url: u, kind: (f.type || FS.mimeOf(f.name)).indexOf("video") === 0 ? "video" : "audio"}); });
      go(n0);
    }
    v.addEventListener("play", () => { bPlay.innerHTML = I.pause; });
    v.addEventListener("pause", () => { bPlay.innerHTML = I.play; });
    v.addEventListener("ended", () => { if (cur < list.length - 1) go(cur + 1); });
    v.addEventListener("error", () => { if (v.src) Notif.push("Tidak dapat memutar", list[cur] ? list[cur].name : "", IC.media); });
    v.addEventListener("timeupdate", () => { if (!seeking && v.duration) seek.value = Math.round(v.currentTime / v.duration * 1000); tm.textContent = fmt(v.currentTime) + " / " + fmt(v.duration); });
    seek.addEventListener("input", () => { seeking = true; if (v.duration) v.currentTime = seek.value / 1000 * v.duration; });
    seek.addEventListener("change", () => { seeking = false; });
    vol.addEventListener("input", () => { v.volume = +vol.value; S.vol = +vol.value; });
    S.on("vol", x => { if (v.volume !== x) { v.volume = x; vol.value = x; } });
    stage.addEventListener("click", e => { if (!e.target.closest(".md-bar")) toggle(); });
    /* kontrol muncul saat kursor/jari bergerak di video, dan hilang sendiri setelah 2,5 dtk saat memutar */
    let idleT = 0;
    const wake = () => { stage.classList.remove("idle"); clearTimeout(idleT); idleT = setTimeout(() => { if (!v.paused) stage.classList.add("idle"); }, 2500); };
    stage.addEventListener("pointermove", wake);
    v.addEventListener("play", wake);
    v.addEventListener("pause", () => { clearTimeout(idleT); stage.classList.remove("idle"); });
    function load(p) {
      const dir = FS.dirname(p), l = (FS.list(dir) || []).filter(e => e.node.t === "f" && /^(audio|video)$/.test(FS.kind(e.name, e.node.m)));
      list = l.map(e => ({name: e.name, url: FS.url(e.node), kind: FS.kind(e.name, e.node.m), path: e.path}));
      go(Math.max(0, list.findIndex(x => x.path === p)));
    }
    if (arg && arg.path) load(arg.path); else drawList();
    return {open(a) { if (a && a.path) load(a.path); }, destroy() { v.pause(); v.removeAttribute("src"); v.load(); urls.forEach(u => URL.revokeObjectURL(u)); }};
  }
});
