"use strict";
/* ===== Manajer jendela + registri aplikasi =====
   Apps.reg({id, name, icon, multi, w, h, mount(win, arg) -> inst}) ; win.setTitle / win.hl / win.hr / win.body */
const Apps = {
  map: {}, order: [],
  /* ikon selalu dibaca dari IC (mengikuti tema ikon yang sedang dipakai) */
  reg(d) {
    Object.defineProperty(d, "icon", {get: () => IC[d.id] || "", enumerable: true, configurable: true});
    this.map[d.id] = d; this.order.push(d.id);
  },
  launch(id, arg) { return WM.open(id, arg); }
};

const WM = (function () {
  const desk = $("#desk"), snapEl = $("#snap");
  const list = [];
  let zTop = 10, pidN = 1000, act = null, casc = 0;
  const MINW = 280, MINH = 170;
  const area = () => ({w: desk.clientWidth, h: desk.clientHeight});

  function open(id, arg) {
    const app = Apps.map[id];
    if (!app) return null;
    if (!app.multi) {
      const ex = list.find(w => w.id === id);
      if (ex) { focus(ex); if (arg !== undefined && ex.inst && ex.inst.open) ex.inst.open(arg); return ex; }
    }
    Cur.busy(650);
    const A = area();
    const w = {id, app, pid: ++pidN, min: false, max: false, snap: null, rest: null, inst: null, guard: null};
    const bw = Math.min(app.w || 640, A.w - 16), bh = Math.min(app.h || 400, A.h - 12);
    const off = (casc++ % 6) * 26;
    const el = h("section", {cls: "win", data: {app: id}});
    el.style.width = bw + "px"; el.style.height = bh + "px";
    el.style.left = clamp(40 + off, 0, Math.max(0, A.w - bw)) + "px";
    el.style.top = clamp(14 + off, 0, Math.max(0, A.h - bh)) + "px";
    w.hl = h("div", {cls: "hl"});
    w.hr = h("div", {cls: "hr"});
    w.hi = h("i", {cls: "hi", html: app.icon});
    w.tt = h("span", {cls: "tt", text: app.name});
    w.ht = h("div", {cls: "ht"}, w.hi, w.tt);
    const mk = (a, ic, c, label) => h("button", {cls: "wbtn" + (c ? " " + c : ""), html: ic, data: {a}, "aria-label": label || a});
    w.bMax = mk("max", I.max, "", "Maksimalkan / pulihkan");
    w.hdr = h("header", {cls: "hdr"}, w.hl, w.ht, w.hr, h("div", {cls: "wb"}, mk("min", I.min, "", "Kecilkan"), w.bMax, mk("x", I.close, "x", "Tutup")));
    w.body = h("div", {cls: "body"});
    el.appendChild(h("div", {cls: "wbox"}, w.hdr, w.body));
    ["n", "s", "e", "w", "ne", "nw", "se", "sw"].forEach(d => el.appendChild(h("i", {cls: "rz rzd-" + d, data: {d}})));
    w.el = el;
    desk.appendChild(el);
    list.push(w);

    w.setTitle = t => { w.tt.textContent = t; };
    w.setCenter = n => { w.ht.innerHTML = ""; w.ht.appendChild(n); };
    w.close = () => close(w);

    w.hdr.addEventListener("pointerdown", e => { if (e.button === 0 && !e.target.closest("button,input,.hl>*,.hr>*,.ht input")) { focus(w); startDrag(w, e); } });
    w.hdr.addEventListener("dblclick", e => { if (Date.now() - (w.dragEnd || 0) < 600) return; if (!e.target.closest("button,input,.hl>*,.hr>*")) toggleMax(w); });
    $(".wb", el).addEventListener("click", e => {
      const b = e.target.closest("button");
      if (!b) return;
      const a = b.dataset.a;
      if (a === "x") close(w); else if (a === "min") minimize(w); else toggleMax(w);
    });
    el.addEventListener("pointerdown", e => {
      if (Shell.ovOpen) return;
      if (act !== w) focus(w);
      const r = e.target.closest(".rz");
      if (r && e.button === 0) startResize(w, r.dataset.d, e);
    }, true);
    el.addEventListener("click", () => { if (Shell.ovOpen) { focus(w); Shell.overview(false); } });

    w.inst = app.mount(w, arg) || {};
    focus(w);
    Shell.dockUpdate();
    return w;
  }

  function focus(w) {
    if (w.min) restore(w);
    w.el.style.zIndex = ++zTop;
    act = w;
    list.forEach(x => x.el.classList.toggle("act", x === w));
    Shell.dockUpdate();
    if (w.inst && w.inst.focus) w.inst.focus();
  }
  function minimize(w) {
    if (w.min) return;
    w.min = true;
    w.el.classList.add("mini");
    setTimeout(() => { if (w.min && !Shell.ovOpen) w.el.hidden = true; }, 200);
    if (act === w) { act = null; const nx = list.filter(x => !x.min).sort((a, b) => b.el.style.zIndex - a.el.style.zIndex)[0]; if (nx) focus(nx); }
    list.forEach(x => x.el.classList.toggle("act", x === act));
    Shell.dockUpdate();
  }
  function restore(w) {
    w.min = false;
    w.el.hidden = false;
    void w.el.offsetWidth;
    w.el.classList.remove("mini");
  }
  function close(w, force) {
    if (w.guard && !force) { Promise.resolve(w.guard()).then(ok => { if (ok) close(w, true); }); return; }
    if (w.onclose) { try { w.onclose(); } catch (e) {} }
    if (w.inst && w.inst.destroy) { try { w.inst.destroy(); } catch (e) {} }
    w.el.remove();
    list.splice(list.indexOf(w), 1);
    if (act === w) { act = null; const nx = list.filter(x => !x.min).sort((a, b) => b.el.style.zIndex - a.el.style.zIndex)[0]; if (nx) focus(nx); }
    Shell.dockUpdate();
    if (Shell.ovOpen) Shell.ovLayout();
  }
  function setMax(w, on) {
    if (on === w.max) return;
    if (on) { if (!w.snap) w.rest = geom(w); w.max = true; w.snap = null; w.el.classList.add("max"); }
    else { w.max = false; w.el.classList.remove("max"); if (w.rest) setGeom(w, w.rest); w.rest = null; }
    w.bMax.innerHTML = w.max ? I.res : I.max;
    if (w.inst && w.inst.resize) w.inst.resize();
  }
  function toggleMax(w) {
    if (w.max) setMax(w, false);
    else if (w.snap) { setGeom(w, w.rest); w.snap = null; w.rest = null; }
    else setMax(w, true);
  }
  const geom = w => ({l: w.el.offsetLeft, t: w.el.offsetTop, w: w.el.offsetWidth, h: w.el.offsetHeight});
  function setGeom(w, g) {
    const s = w.el.style;
    s.left = g.l + "px"; s.top = g.t + "px"; s.width = g.w + "px"; s.height = g.h + "px";
  }
  function snapTo(w, side) {
    const A = area();
    if (side === "max") { setMax(w, true); return; }
    if (!w.snap && !w.max) w.rest = geom(w);
    if (w.max) { w.max = false; w.el.classList.remove("max"); w.bMax.innerHTML = I.max; }
    w.snap = side;
    setGeom(w, {l: side === "l" ? 0 : A.w / 2, t: 0, w: A.w / 2, h: A.h});
    if (w.inst && w.inst.resize) w.inst.resize();
  }

  /* seret jendela (pointer events: berlaku untuk kursor virtual, mouse, dan sentuhan langsung) */
  function startDrag(w, e) {
    const dr = desk.getBoundingClientRect();
    const r = w.el.getBoundingClientRect();
    const g = {ox: e.clientX, oy: e.clientY, rel: (e.clientX - r.left) / Math.max(1, r.width), l0: r.left - dr.left, t0: r.top - dr.top, moved: false, snap: null};
    const move = ev => {
      if (!g.moved && Math.hypot(ev.clientX - g.ox, ev.clientY - g.oy) < 4) return;
      const A = area();
      if (!g.moved) {
        g.moved = true;
        if (w.max || w.snap) {
          const rs = w.rest || {w: 560, h: 360};
          if (w.max) { w.max = false; w.el.classList.remove("max"); w.bMax.innerHTML = I.max; }
          w.snap = null;
          w.el.style.width = Math.min(rs.w, A.w) + "px"; w.el.style.height = Math.min(rs.h, A.h) + "px";
          g.l0 = ev.clientX - dr.left - g.rel * w.el.offsetWidth; g.t0 = 0; g.ox = ev.clientX; g.oy = ev.clientY;
          w.rest = null;
        }
      }
      const W = w.el.offsetWidth;
      const l = clamp(g.l0 + ev.clientX - g.ox, 48 - W, A.w - 48), t = clamp(g.t0 + ev.clientY - g.oy, 0, A.h - 40);
      w.el.style.left = l + "px"; w.el.style.top = t + "px";
      const cx = ev.clientX - dr.left, cy = ev.clientY - dr.top;
      g.snap = cy < 2 ? "max" : cx < 4 ? "l" : cx > A.w - 4 ? "r" : null;
      if (g.snap) {
        snapEl.hidden = false;
        const s = snapEl.style;
        s.left = (g.snap === "r" ? A.w / 2 : 0) + 4 + "px"; s.top = "4px";
        s.width = (g.snap === "max" ? A.w : A.w / 2) - 8 + "px"; s.height = A.h - 8 + "px";
      } else snapEl.hidden = true;
    };
    const up = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", up);
      snapEl.hidden = true;
      if (g.moved) w.dragEnd = Date.now();
      if (g.moved && g.snap) snapTo(w, g.snap);
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", up);
  }

  /* ubah ukuran dari 8 arah */
  const RZC = {n: "n-resize", s: "s-resize", e: "e-resize", w: "w-resize", ne: "ne-resize", nw: "nw-resize", se: "se-resize", sw: "sw-resize"};
  function startResize(w, d, e) {
    if (w.max) return;
    const g0 = geom(w), sx = e.clientX, sy = e.clientY, A = area();
    Cur.force(RZC[d]);
    const move = ev => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      let {l, t, w: ww, h: hh} = g0;
      if (d.indexOf("e") >= 0) ww = Math.max(MINW, g0.w + dx);
      if (d.indexOf("s") >= 0) hh = Math.max(MINH, g0.h + dy);
      if (d.indexOf("w") >= 0) { ww = Math.max(MINW, g0.w - dx); l = g0.l + g0.w - ww; }
      if (d.indexOf("n") >= 0) { hh = Math.max(MINH, g0.h - dy); t = g0.t + g0.h - hh; if (t < 0) { hh += t; t = 0; } }
      w.snap = null;
      setGeom(w, {l, t, w: ww, h: hh});
      if (w.inst && w.inst.resize) w.inst.resize();
    };
    const up = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", up);
      Cur.force(null);
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", up);
  }

  /* jaga jendela tetap terlihat (rotasi layar, keyboard layar) */
  function fit() {
    const A = area();
    const kb = innerHeight < screen.height * 0.72 && innerHeight < innerWidth * 0.75;
    list.forEach(w => {
      if (w.max) return;
      const s = w.el.style;
      if (w.snap) { snapTo(w, w.snap); return; }
      let W = w.el.offsetWidth, H = w.el.offsetHeight, l = w.el.offsetLeft, t = w.el.offsetTop;
      if (W > A.w) { W = A.w; s.width = W + "px"; }
      if (kb && w === act) {
        if (!w.kb) w.kb = {t, h: H};
        if (H > A.h) { H = A.h; s.height = H + "px"; }
        t = Math.max(0, A.h - H);
      } else if (w.kb) { H = w.kb.h; t = w.kb.t; s.height = H + "px"; w.kb = null; }
      if (H > A.h) { H = A.h; s.height = H + "px"; }
      s.left = clamp(l, Math.min(0, A.w - W), Math.max(0, A.w - W)) + "px";
      s.top = clamp(t, 0, Math.max(0, A.h - Math.min(H, A.h))) + "px";
    });
  }
  addEventListener("resize", fit);

  function cycle(dir) {
    const v = list.filter(x => true).sort((a, b) => a.pid - b.pid);
    if (v.length < 2) return;
    const i = v.indexOf(act);
    focus(v[(i + dir + v.length) % v.length]);
  }

  return {list, desk, area, open, focus, minimize, restore, close, toggleMax, setMax, snapTo, cycle, fit,
    get act() { return act; }, byApp: id => list.filter(w => w.id === id)};
})();
