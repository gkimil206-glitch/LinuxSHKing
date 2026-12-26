"use strict";
/* ===== Kursor virtual + trackpad =====
   Tema kursor: dark.zip (SVG di assets/cursors). Bentuk kursor mengikuti nilai CSS `cursor`
   elemen di bawah penunjuk (atau atribut data-cursor). Perilaku meniru mouse sungguhan:
   pointer dan mouse event, hover (.hv), klik ganda, fokus, caret teks, slider, roda gulir.
   Gestur: 1 jari = gerak, tap = klik, tap 2x = klik ganda, tahan/tap-lalu-geser = seret,
   2 jari geser = gulir (kursor diam), 2 jari cubit = zoom, tap 2 jari = klik kanan,
   3 jari geser atas/bawah = ringkasan, kiri/kanan = ganti jendela. */
const Cur = (function () {
  const DIR = "cursors/";
  /* hotspot per kursor dalam grid 24x24 */
  const HS = {
    "default": [4, 1.5], help: [4, 1.5], progress: [4, 1.5], copy: [4, 1.5], alias: [4, 1.5], "no-drop": [4, 1.5], "context-menu": [4, 1.5],
    pointer: [12, 5.6], pencil: [3.2, 21], draft: [3.5, 21], "color-picker": [3.4, 21],
    "zoom-in": [11.5, 11.5], "zoom-out": [11.5, 11.5],
    top_left_corner: [10.2, 10], bottom_right_corner: [14.2, 13.4], top_right_corner: [14.2, 10.4], bottom_left_corner: [10.2, 14],
    left_side: [11, 12], right_side: [14.2, 12], top_side: [12, 9.9], bottom_side: [12, 12.9]
  };
  const MAP = {
    "default": "default", auto: "default", pointer: "pointer", text: "text", "vertical-text": "vertical-text", crosshair: "crosshair",
    help: "help", wait: "wait", progress: "progress", move: "fleur", "all-scroll": "all-scroll", grab: "openhand", grabbing: "dnd-move",
    "not-allowed": "not-allowed", "no-drop": "no-drop", copy: "copy", alias: "alias", "context-menu": "context-menu", cell: "cell",
    "zoom-in": "zoom-in", "zoom-out": "zoom-out", "col-resize": "col-resize", "row-resize": "row-resize",
    "ew-resize": "size_hor", "ns-resize": "size_ver", "nwse-resize": "size_fdiag", "nesw-resize": "size_bdiag",
    "n-resize": "top_side", "s-resize": "bottom_side", "e-resize": "right_side", "w-resize": "left_side",
    "nw-resize": "top_left_corner", "ne-resize": "top_right_corner", "sw-resize": "bottom_left_corner", "se-resize": "bottom_right_corner"
  };
  const TAP_MS = 260, SLOP = 7, HOLD_MS = 380, DBL_MS = 330, PAD_TAP_MS = 230, PAD_TAP_TRAVEL = 8;
  const isPad = () => document.documentElement.dataset.src === "pad";

  const el = $("#cur"), img = el.firstElementChild, tip = $("#tip");
  const st = {x: innerWidth / 2, y: innerHeight / 2, down: false, btn: 0, name: "", hov: null, chain: [], pt: null, rng: null, sel: null,
    hw: false, busyUntil: 0, forced: null, drag: false};
  const clk = {t: 0, x: 0, y: 0, n: 0};
  let size = 28, animT = 0, rafH = 0, tipT = 0;

  /* ---------- gambar kursor & animasi ---------- */
  const FR = {};
  function frames(n) {
    if (FR[n]) return FR[n];
    const a = [];
    let ok = 0;
    for (let i = 0; i < 24; i++) {
      const im = new Image();
      im.onload = im.onerror = () => { if (++ok === 24) a.ready = true; };
      im.src = DIR + n + "-" + pad2(i) + ".svg";
      a.push(im);
    }
    return (FR[n] = a);
  }
  function stopAnim() { if (animT) { clearInterval(animT); animT = 0; } }
  /* gambar kursor. Bila SVG gagal dimuat, panah bawaan dipakai agar kursor tidak pernah hilang */
  function setImg(file) {
    img.dataset.fb = "";
    img.onerror = () => { if (img.dataset.fb) return; img.dataset.fb = "1"; img.src = DIR + "default.svg"; };
    img.src = DIR + file;
  }
  function shape(name, force) {
    if (name === st.name && !force) return;
    st.name = name;
    stopAnim();
    if (!name) { el.style.visibility = "hidden"; return; }
    el.style.visibility = "";
    if (name === "wait" || name === "progress") {
      const a = frames(name);
      let f = 0;
      img.onerror = null;
      img.src = a[0].complete && a[0].naturalWidth ? a[0].src : DIR + "default.svg";
      animT = setInterval(() => {
        const nx = a[(f + 1) % 24];
        if (!nx.complete || !nx.naturalWidth) return;   /* bingkai belum siap: pertahankan bingkai sekarang */
        f = (f + 1) % 24;
        img.src = nx.src;
      }, 42);
    } else setImg(name + ".svg");
    place();
  }
  function place() {
    const k = size / 24, hs = HS[st.name] || [12, 12];
    el.style.transform = "translate3d(" + (st.x - hs[0] * k).toFixed(1) + "px," + (st.y - hs[1] * k).toFixed(1) + "px,0)";
  }
  function setSize(n) { size = n * (typeof Dens !== "undefined" ? Dens.ld() : 1); img.style.width = img.style.height = size + "px"; place(); }

  function wanted(t) {
    if (st.busyUntil > performance.now()) return "progress";
    if (st.forced) return st.forced;
    if (st.down && st.lock) return st.lock;
    return shapeFor(t);
  }
  function shapeFor(t) {
    if (!t || !t.closest) return "default";
    const o = t.closest("[data-cursor]");
    if (o) return o.dataset.cursor === "none" ? "" : o.dataset.cursor;
    let c = getComputedStyle(t).cursor;
    if (c === "none") return "";
    if (c.indexOf("url") === 0) c = "default";
    if (c === "auto") {
      const tg = t.tagName;
      if (tg === "TEXTAREA" || t.isContentEditable || (tg === "INPUT" && /^(text|search|number|password|email|url|tel)?$/i.test(t.type))) return "text";
      return t.closest("a[href]") ? "pointer" : "default";
    }
    return MAP[c] || "default";
  }
  function refresh() { shape(wanted(st.hov || document.body)); }

  /* ---------- hover (.hv) + tooltip ---------- */
  /* tooltip: tampil setelah kursor diam 350 ms di tombol; sembunyi saat ditekan */
  function scheduleTip(t) {
    clearTimeout(tipT); tipT = 0; tip.hidden = true;
    const tt = t && t.closest && t.closest("[data-tip],button,[role=button]");
    if (tt && !tt.disabled) tipT = setTimeout(() => { tipT = 0; showTip(tt); }, 350);
  }
  document.addEventListener("pointerdown", () => { clearTimeout(tipT); tipT = 0; tip.hidden = true; }, true);
  function setHover(t) {
    if (t === st.hov) { if (tip.hidden && !tipT) scheduleTip(t); return; }
    const old = st.hov;
    st.hov = t;
    const chain = [];
    for (let n = t; n && n !== document.body && n !== document.documentElement; n = n.parentElement) chain.push(n);
    const keep = new Set(chain);
    st.chain.forEach(n => { if (!keep.has(n)) n.classList.remove("hv"); });
    chain.forEach(n => n.classList.add("hv"));
    st.chain = chain;
    if (!st.hw) {
      if (old && old.isConnected) fireM("mouseout", old, {relatedTarget: t});
      fireM("mouseover", t, {relatedTarget: old});
    }
    scheduleTip(t);
    refresh();
  }
  function showTip(t) {
    if (!t.isConnected) return;
    const r = t.getBoundingClientRect();
    tip.textContent = t.dataset.tip || t.getAttribute("aria-label") || t.getAttribute("title") || (t.tagName === "BUTTON" ? t.textContent.trim() : "");
    if (!tip.textContent) return;
    tip.hidden = false;
    const w = tip.offsetWidth, hh = tip.offsetHeight;
    if (t.closest("#dock")) {
      if (getComputedStyle(t.closest("#dock")).flexDirection === "row") {
        tip.style.left = clamp(r.left + r.width / 2 - w / 2, 4, innerWidth - w - 4) + "px";
        tip.style.top = r.top - hh - 8 + "px";
      } else {
        tip.style.left = r.right + 8 + "px";
        tip.style.top = r.top + r.height / 2 - hh / 2 + "px";
      }
    }
    else { tip.style.left = clamp(r.left + r.width / 2 - w / 2, 4, innerWidth - w - 4) + "px"; const below = r.bottom + 6 + hh <= innerHeight; tip.style.top = (below ? r.bottom + 6 : Math.max(4, r.top - hh - 6)) + "px"; }
  }

  /* ---------- pembuat event ---------- */
  function mInit(x) {
    return Object.assign({bubbles: true, cancelable: true, composed: true, view: window, clientX: st.x, clientY: st.y,
      screenX: st.x, screenY: st.y, button: 0, buttons: st.down ? 1 : 0, detail: 1}, x);
  }
  function fireM(type, t, x) { return t.dispatchEvent(new MouseEvent(type, mInit(x))); }
  function fireP(type, t, x) {
    if (typeof PointerEvent === "undefined") return true;
    return t.dispatchEvent(new PointerEvent(type, mInit(Object.assign({pointerId: 1, pointerType: "mouse", isPrimary: true, width: 1, height: 1, pressure: st.down ? 0.5 : 0}, x))));
  }
  const hit = () => document.elementFromPoint(st.x, st.y) || document.body;
  function common(a, b) {
    if (!a || !b || !a.isConnected || !b.isConnected) return null;
    for (let n = a; n; n = n.parentElement) if (n.contains(b)) return n;
    return null;
  }

  /* ---------- caret & seleksi teks pada input/textarea ---------- */
  const isText = f => f.tagName === "TEXTAREA" || f.isContentEditable || (f.tagName === "INPUT" && /^(text|search|number|password|email|url|tel)?$/i.test(f.type));
  function caretAt(f, x, y) {
    const v = f.value;
    if (!v) return 0;
    if (v.length > 12000) return v.length;
    const cs = getComputedStyle(f), m = document.createElement("div"), s = m.style;
    ["fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing", "lineHeight", "textTransform", "textIndent", "tabSize", "wordSpacing",
      "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth"].forEach(p => { s[p] = cs[p]; });
    const multi = f.tagName === "TEXTAREA";
    s.boxSizing = "border-box"; s.position = "fixed"; s.left = "0"; s.top = "-99999px"; s.visibility = "hidden"; s.overflow = "hidden";
    s.whiteSpace = multi ? "pre-wrap" : "pre"; s.overflowWrap = "break-word"; s.borderStyle = "solid"; s.borderColor = "transparent";
    s.width = multi ? f.clientWidth + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth) + "px" : "max-content";
    m.textContent = v + (multi ? "\u200b" : "");
    document.body.appendChild(m);
    const tn = m.firstChild, fr = f.getBoundingClientRect(), mr = m.getBoundingClientRect(), rg = document.createRange();
    const px = x - fr.left + f.scrollLeft, py = y - fr.top + f.scrollTop;
    const rc = [];
    for (let i = 0; i < v.length; i++) {
      rg.setStart(tn, i); rg.setEnd(tn, i + 1);
      const r = rg.getClientRects()[0];
      rc.push(r ? {l: r.left - mr.left, r: r.right - mr.left, t: r.top - mr.top, b: r.bottom - mr.top} : null);
    }
    m.remove();
    let last = null;
    rc.forEach((r, i) => { if (r) last = r; else if (last) rc[i] = {l: last.r, r: last.r, t: last.t, b: last.b}; });
    let lineTop = null, bestD = 1e9;
    rc.forEach(r => { if (!r) return; const d = py < r.t ? r.t - py : py > r.b ? py - r.b : 0; if (d < bestD - 0.5) { bestD = d; lineTop = r.t; } });
    let idx = v.length, lastIn = -1;
    for (let i = 0; i < v.length; i++) {
      const r = rc[i];
      if (!r || Math.abs(r.t - lineTop) > 2) continue;
      lastIn = i;
      if (v[i] === "\n") { idx = i; return px >= r.l ? i : i; }
      if (px < (r.l + r.r) / 2) return i;
      idx = i + 1;
    }
    return lastIn < 0 ? v.length : idx;
  }
  function wordAt(f, i) {
    const v = f.value, re = /[\p{L}\p{N}_]/u;
    let a = i, b = i;
    if (!re.test(v[i] || "") && re.test(v[i - 1] || "")) { a = b = i - 1; }
    while (a > 0 && re.test(v[a - 1])) a--;
    while (b < v.length && re.test(v[b])) b++;
    return [a, b];
  }
  function setSel(f, a, b, dir) { try { f.setSelectionRange(a, b, dir || "none"); } catch (e) {} }

  function mouseDefaults(t) {
    if (t.matches && t.matches("input[type=range]")) { st.rng = t; setRange(t); return; }
    const f = t.closest && t.closest("input,textarea,[contenteditable='true'],[contenteditable='']");
    if (f && isText(f)) {
      f.focus({preventScroll: true});
      if (f.tagName === "INPUT" || f.tagName === "TEXTAREA") {
        const i = caretAt(f, st.x, st.y);
        if (clk.n === 2) { const w = wordAt(f, i); setSel(f, w[0], w[1]); }
        else if (clk.n >= 3) setSel(f, 0, f.value.length);
        else { setSel(f, i, i); st.sel = {f, i}; }
      }
      Native.keyboard(true);
      return;
    }
    if (t.closest && t.closest("button,[role=button],select,input,label")) return;
    const a = document.activeElement;
    if (a && a !== document.body && a.blur) { a.blur(); Native.keyboard(false); }
    const tx = t.closest && t.closest(".txt");
    if (tx && document.caretRangeFromPoint) {
      const r = document.caretRangeFromPoint(st.x, st.y), sl = getSelection();
      if (r) {
        sl.removeAllRanges();
        sl.setBaseAndExtent(r.startContainer, r.startOffset, r.startContainer, r.startOffset);
        if (clk.n === 2 && sl.modify) { sl.modify("move", "backward", "word"); sl.modify("extend", "forward", "word"); }
        else if (clk.n >= 3 && sl.modify) { sl.modify("move", "backward", "lineboundary"); sl.modify("extend", "forward", "lineboundary"); }
        else st.sel = {r};
      }
    } else if (!tx) getSelection().removeAllRanges();
  }
  function setRange(r) {
    const b = r.getBoundingClientRect(), mn = +r.min || 0, mx = r.max === "" ? 100 : +r.max, sp = +r.step || 1;
    const f = clamp((st.x - b.left - 9) / Math.max(1, b.width - 18), 0, 1);
    let v = mn + f * (mx - mn);
    v = Math.round((v - mn) / sp) * sp + mn;
    v = clamp(v, mn, mx);
    if (String(v) !== r.value) { r.value = v; r.dispatchEvent(new Event("input", {bubbles: true})); }
  }
  function dragSel(t) {
    if (st.rng) { setRange(st.rng); return; }
    if (!st.sel) return;
    if (st.sel.f) { const f = st.sel.f, j = caretAt(f, st.x, st.y), i = st.sel.i; setSel(f, Math.min(i, j), Math.max(i, j), j < i ? "backward" : "forward"); }
    else if (st.sel.r && document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(st.x, st.y); if (r) getSelection().extend(r.startContainer, r.startOffset); }
  }

  /* ---------- tombol mouse ---------- */
  function press(btn) {
    if (hasBrw() && !(btn === 2)) {
      const nb = Brw.under(st.x, st.y);
      if (nb) { st.natT = nb; st.down = true; st.btn = 0; Brw.send(nb, "down", st.x, st.y, 0); Brw.focus(nb); return; }
    }
    const t = hit();
    setHover(t);
    btn = btn || 0;
    const now = performance.now();
    if (btn === 0 && now - clk.t < 420 && Math.hypot(st.x - clk.x, st.y - clk.y) < 26) clk.n++; else clk.n = 1;
    clk.t = now; clk.x = st.x; clk.y = st.y;
    st.pt = t; st.btn = btn; st.down = true; st.lock = shapeFor(t);
    const x = {button: btn, buttons: btn === 2 ? 2 : 1, detail: clk.n};
    const p = fireP("pointerdown", t, x), m = fireM("mousedown", t, x);
    if (btn === 0 && p && m) mouseDefaults(t);
    if (btn === 2) fireM("contextmenu", t, {button: 2, buttons: 2});
  }
  function release() {
    if (st.natT) { const nb = st.natT; st.natT = null; st.down = false; Brw.send(nb, "up", st.x, st.y, 0); return; }
    const t = hit(), d = st.pt, btn = st.btn;
    st.down = false;
    const x = {button: btn, buttons: 0, detail: clk.n};
    fireP("pointerup", t, x);
    fireM("mouseup", t, x);
    if (st.rng) { st.rng.dispatchEvent(new Event("change", {bubbles: true})); st.rng = null; }
    if (btn === 0) {
      const c = common(d, t);
      if (c) { fireM("click", c, x); if (clk.n === 2) fireM("dblclick", c, x); }
    }
    st.pt = null; st.sel = null; st.lock = null;
    refresh();
  }
  function click(n) { press(0); release(); }
  function rightClick() {
    if (hasBrw()) { const nb = Brw.under(st.x, st.y); if (nb) { Brw.context(nb, st.x, st.y); return; } }
    press(2); release();
  }

  /* ---------- roda gulir ---------- */
  function canScroll(e, vert, d) {
    const cs = getComputedStyle(e), o = vert ? cs.overflowY : cs.overflowX;
    if (!/(auto|scroll)/.test(o)) return false;
    if (vert) return d < 0 ? e.scrollTop > 0 : e.scrollTop + e.clientHeight < e.scrollHeight - 1;
    return d < 0 ? e.scrollLeft > 0 : e.scrollLeft + e.clientWidth < e.scrollWidth - 1;
  }
  function wheel(dx, dy, ctrl) {
    if (hasBrw()) {
      const nb = Brw.under(st.x, st.y);
      if (nb) { if (ctrl) Brw.zoom(nb, dy < 0 ? 1 : -1); else Brw.wheel(nb, st.x, st.y, dx, dy); return; }
    }
    const t = hit();
    const ok = t.dispatchEvent(new WheelEvent("wheel", {bubbles: true, cancelable: true, composed: true, view: window, clientX: st.x, clientY: st.y,
      deltaX: dx, deltaY: dy, deltaMode: 0, ctrlKey: !!ctrl}));
    if (!ok || ctrl) return;
    let vy = dy, vx = dx;
    for (let e = t; e && e !== document.documentElement && (vx || vy); e = e.parentElement) {
      if (vy && canScroll(e, true, vy)) { e.scrollTop += vy; vy = 0; }
      if (vx && canScroll(e, false, vx)) { e.scrollLeft += vx; vx = 0; }
    }
  }

  /* ---------- gerak ---------- */
  function moveBy(dx, dy) {
    st.x = clamp(st.x + dx, 0, innerWidth - 1);
    st.y = clamp(st.y + dy, 0, innerHeight - 1);
    place();
    if (!rafH) rafH = requestAnimationFrame(tick);
  }
  /* ---------- WebView browser (native) di bawah kursor ----------
     DOM tidak bisa menggambar di atas WebView asli, jadi kursor panah digambar TrackPad.java dan gerak/klik/gulir
     diteruskan ke WebView sebagai event mouse (lewat Brw di 55-apps-web.js). */
  const hasBrw = () => typeof Brw !== "undefined";
  /* jenis kursor di atas halaman browser native: loading = sibuk, tautan = tangan, input = I-beam */
  let natKindV = "default", natKindAt = 0;
  function nativeKind(nb) {
    if (nb.loading) return "wait";
    const n = Date.now();
    if (n - natKindAt < 120) return natKindV;
    natKindAt = n;
    const r = Native.brHit(nb.id), ty = r && r.t;
    natKindV = ty === 7 || ty === 8 ? "pointer" : ty === 9 ? "text" : "default";
    return natKindV;
  }
  /* seleksi rentang: jari kedua diam sebagai jangkar, jari pertama menggeser kursor.
     Semua item (berkas, ikon, aplikasi) di wadah yang sama antara jangkar dan kursor dipilih. */
  const SEL_ITEMS = ".fm-it,.fm-g,.dico,.ova";
  let rsAnchor = null;
  function rangeStart() { const t = hit(); rsAnchor = t && t.closest ? t.closest(SEL_ITEMS) : null; }
  function rangeUpdate() {
    const t = hit(), cur = t && t.closest ? t.closest(SEL_ITEMS) : null;
    if (!rsAnchor || !cur || rsAnchor.parentElement !== cur.parentElement) return;
    const items = Array.prototype.slice.call(rsAnchor.parentElement.children).filter(n => n.matches(SEL_ITEMS));
    const a = items.indexOf(rsAnchor), c = items.indexOf(cur), lo = Math.min(a, c), hi = Math.max(a, c);
    items.forEach((n, i) => n.classList.toggle("sel", i >= lo && i <= hi));
  }
  function rangeEnd() { rsAnchor = null; }
  function natCur(nb) {
    if (nb) { const k = size / 24, kind = nativeKind(nb); const hot = kind === "pointer" ? [8, 1.5] : (kind === "text" || kind === "wait") ? [12, 12] : [4, 1.5]; Native.brCur(true, st.x, st.y, size, hot[0] * k, hot[1] * k, kind); el.classList.add("nat"); }
    else if (st.natShown) { Native.brCur(false, 0, 0, 0, 0, 0); el.classList.remove("nat"); }
    st.natShown = !!nb;
  }
  function tick() {
    rafH = 0;
    if (!el.isConnected) document.body.appendChild(el);
    if (hasBrw()) {
      if (st.natT) { natCur(st.natT); Brw.send(st.natT, "move", st.x, st.y); return; }
      const nb = Brw.under(st.x, st.y);
      natCur(nb);
      if (nb) { Brw.send(nb, "hover", st.x, st.y); return; }
    }
    const t = hit();
    setHover(t);
    fireP("pointermove", t, {});
    fireM("mousemove", t, {});
    dragSel(t);
  }
  const gain = (dx, dy, dt) => {
    if (!S.accel) return S.speed;
    const v = Math.hypot(dx, dy) / Math.max(dt, 4);
    return S.speed * (0.62 + 0.9 * (1 - Math.exp(-v / 0.8)));
  };

  /* ---------- mesin gestur sentuh ---------- */
  const T = new Map();
  let mode = "", g = null, holdT = 0, lastTap = {t: 0, x: 0, y: 0};
  const cen = () => {
    let x = 0, y = 0;
    T.forEach(p => { x += p.x; y += p.y; });
    return {x: x / T.size, y: y / T.size};
  };
  function twoDist() { const a = Array.from(T.values()); return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); }

  function startHold() {
    if (mode !== "one" || g.moving) return;
    press(0);
    mode = "drag";
    el.classList.add("hold");
    Native.haptic();
  }
  function reset() {
    clearTimeout(holdT);
    if (st.down) release();
    el.classList.remove("hold");
    T.clear(); mode = ""; g = null;
  }

  function onDown(e) {
    if (e.pointerType === "mouse") return;
    st.hw = false; el.classList.toggle("off", !S.tp);
    if (!S.tp) return;
    e.preventDefault();
    T.set(e.pointerId, {x: e.clientX, y: e.clientY, t: e.timeStamp});
    if (T.size === 1) {
      mode = "one";
      const pad = isPad();
      g = {t0: e.timeStamp, travel: 0, moving: false, id: e.pointerId, pad,
        dbl: e.timeStamp - lastTap.t < DBL_MS && Math.hypot(st.x - lastTap.x, st.y - lastTap.y) < 30};
      clearTimeout(holdT);
      if (!pad) holdT = setTimeout(startHold, HOLD_MS);
    } else if (T.size === 2 && mode !== "drag") {
      clearTimeout(holdT);
      mode = "scroll";
      const c = cen();
      g = {t0: e.timeStamp, travel: 0, cx: c.x, cy: c.y, d: twoDist(), moved: false};
    } else if (T.size === 3 && mode !== "drag") {
      mode = "three";
      const c = cen();
      g = {x: c.x, y: c.y, fired: false};
    }
  }
  function onMove(e) {
    if (e.pointerType === "mouse") {
      /* di mode trackpad Android sentuhan mouse tidak sampai ke halaman; jangan sembunyikan kursor */
      if (e.isTrusted && !(Native.has && S.tp)) { st.hw = true; el.classList.add("off"); setHover(e.target); }
      return;
    }
    if (!S.tp) return;
    const p = T.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    const dx = e.clientX - p.x, dy = e.clientY - p.y, dt = e.timeStamp - p.t;
    p.x = e.clientX; p.y = e.clientY; p.t = e.timeStamp;
    if (mode === "one" || mode === "drag") {
      if (e.pointerId !== g.id) return;
      g.travel += Math.abs(dx) + Math.abs(dy);
      if (mode === "one" && !g.moving) {
        if (g.travel < SLOP) return;
        g.moving = true;
        clearTimeout(holdT);
        if (g.dbl) { press(0); mode = "drag"; el.classList.add("hold"); }
      }
      const k = gain(dx, dy, dt);
      moveBy(dx * k, dy * k);
    } else if (mode === "scroll" && T.size === 2) {
      const c = cen(), d = twoDist();
      const cdx = c.x - g.cx, cdy = c.y - g.cy, dd = d - g.d;
      g.cx = c.x; g.cy = c.y; g.d = d;
      g.travel += Math.abs(cdx) + Math.abs(cdy) + Math.abs(dd);
      if (Math.abs(dd) > Math.abs(cdx) + Math.abs(cdy) + 1) { g.moved = true; wheel(0, -dd * 3.2, true); }
      else if (cdx || cdy) { g.moved = true; wheel(-cdx * 2.2, -cdy * 2.4, false); }
    } else if (mode === "three" && T.size === 3 && !g.fired) {
      const c = cen(), dx3 = c.x - g.x, dy3 = c.y - g.y;
      if (Math.abs(dy3) > 55 && Math.abs(dy3) > Math.abs(dx3)) { g.fired = true; dy3 < 0 ? typeof Shell !== "undefined" && Shell.overview(true) : typeof Shell !== "undefined" && Shell.overview(false); }
      else if (Math.abs(dx3) > 70) { g.fired = true; typeof WM !== "undefined" && WM.cycle(dx3 < 0 ? 1 : -1); }
    }
  }
  function onUp(e) {
    if (e.pointerType === "mouse") return;
    if (!S.tp) return;
    if (!T.has(e.pointerId)) return;
    const p = T.get(e.pointerId);
    T.delete(e.pointerId);
    clearTimeout(holdT);
    if (mode === "one") {
      const tapMs = g.pad ? PAD_TAP_MS : TAP_MS;
      const tapOk = g.pad ? g.travel <= PAD_TAP_TRAVEL : true;
      if (!g.moving && tapOk && e.timeStamp - g.t0 < tapMs) {
        click();
        lastTap = {t: e.timeStamp, x: st.x, y: st.y};
        if (clk.n >= 2) lastTap.t = 0;
      } else if (!g.moving) { /* tahan lalu lepas tanpa gerak: abaikan */ }
      mode = "";
    } else if (mode === "drag") {
      if (e.pointerId === g.id) { release(); el.classList.remove("hold"); lastTap.t = 0; mode = ""; }
    } else if (mode === "scroll") {
      if (!g.moved && g.travel < 12 && e.timeStamp - g.t0 < 320) { rightClick(); }
      mode = "cool";
    } else if (mode === "three") mode = "cool";
    if (T.size === 0) { mode = ""; g = null; }
  }

  function bind() {
    addEventListener("pointerdown", onDown, {passive: false});
    addEventListener("pointermove", onMove, {passive: false});
    addEventListener("pointerup", onUp, {passive: false});
    addEventListener("pointercancel", e => { if (e.pointerType !== "mouse") reset(); });
    addEventListener("blur", reset);
    /* Saat kursor virtual aktif, klik native dari jari/trackpad diblokir agar tombol tidak terpicu dua kali
       atau langsung dari sentuhan. Klik sintetis dari kursor (isTrusted = false) tetap lewat. */
    ["click", "dblclick", "mousedown", "mouseup", "auxclick", "contextmenu"].forEach(t => document.addEventListener(t, e => {
      if (e.isTrusted && S.tp) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true));
    document.addEventListener("visibilitychange", () => { if (document.hidden) reset(); });
    addEventListener("resize", () => { st.x = Math.min(st.x, innerWidth - 1); st.y = Math.min(st.y, innerHeight - 1); place(); });
    document.addEventListener("contextmenu", e => { if (e.isTrusted) e.preventDefault(); });
    S.on("tp", v => { Native.setPad(v); document.documentElement.classList.toggle("direct", !v); el.classList.toggle("off", !v || st.hw); if (!v) reset(); });
    S.on("curSize", setSize);
    document.documentElement.classList.toggle("direct", !S.tp);
    setSize(S.curSize);
    shape("default");
  }
  bind();

  /* Dipanggil dari TrackPad.java: gestur sentuh dan trackpad sudah diterjemahkan di Android */
  const PAD = {
    move(dx, dy, dt) { const k = gain(dx, dy, dt || 16); moveBy(dx * k, dy * k); },
    click() { click(); },
    down() { if (!st.down) press(0); },
    up() { if (st.down) release(); },
    right() { rightClick(); },
    wheel(dx, dy) { wheel(dx, dy, false); },
    overview(up) { if (typeof Shell !== "undefined" && Shell.overview) Shell.overview(!!up); },
    cycle(d) { if (typeof WM !== "undefined" && WM.cycle) WM.cycle(d); }
  };
  return {
    pad: PAD,
    st, hit, press, release, click, rightClick, wheel, moveBy, refresh, setSize, rangeStart, rangeUpdate, rangeEnd,
    pos() { return {x: st.x, y: st.y}; },
    moveTo(x, y) { st.x = clamp(x, 0, innerWidth - 1); st.y = clamp(y, 0, innerHeight - 1); place(); tick(); },
    busy(ms) { st.busyUntil = performance.now() + ms; refresh(); setTimeout(refresh, ms + 40); },
    force(n) { st.forced = n; refresh(); }
  };
})();
window.__pad = Cur.pad;
