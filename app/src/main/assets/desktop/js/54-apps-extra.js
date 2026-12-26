"use strict";
/* ===== Aplikasi tambahan: Catatan, Tugas, Konverter, Peta Karakter, Ular, Ranjau.
   Data hanya di memori (sesuai kebijakan LinuxSHKing). "Simpan ke Dokumen" menulis ke sistem berkas virtual. */

/* ---------- Catatan ---------- */
Apps.reg({
  id: "notes", name: "Catatan", icon: "", w: 560, h: 380, multi: true,
  mount(w) {
    const notes = [{t: "Catatan 1", b: ""}];
    let cur = 0;
    const side = h("div", {cls: "nt-side"}), main = h("div", {cls: "nt-main"});
    const title = h("input", {cls: "inp", type: "text", placeholder: "Judul", autocomplete: "off"});
    const area = h("textarea", {placeholder: "Tulis sesuatu…", spellcheck: "false"});
    const bAdd = h("button", {cls: "ibtn", html: I.plus, "aria-label": "Catatan baru", "data-tip": "Catatan baru"});
    const bSave = h("button", {cls: "btn", html: I.save, text: "Simpan ke Dokumen"});
    const bDel = h("button", {cls: "ibtn", html: I.trash, "aria-label": "Hapus", "data-tip": "Hapus catatan"});
    w.hl.append(bAdd);
    w.hr.append(bDel);
    w.setCenter(h("span", {text: "Catatan"}));
    main.append(h("div", {cls: "todo-add"}, title, bSave), area);
    w.body.appendChild(h("div", {cls: "nt"}, side, main));
    function drawSide() {
      side.innerHTML = "";
      notes.forEach((n, i) => side.appendChild(h("div", {cls: "pl" + (i === cur ? " on" : ""), on: {click: () => { save(); cur = i; load(); }}}, h("span", {text: n.t || "Tanpa judul"}))));
    }
    function save() { const n = notes[cur]; if (!n) return; n.t = title.value; n.b = area.value; }
    function load() { const n = notes[cur]; title.value = n.t; area.value = n.b; drawSide(); }
    function input() { save(); drawSide(); }
    title.addEventListener("input", input);
    area.addEventListener("input", () => { notes[cur].b = area.value; });
    bAdd.addEventListener("click", () => { save(); notes.push({t: "Catatan " + (notes.length + 1), b: ""}); cur = notes.length - 1; load(); area.focus(); });
    bDel.addEventListener("click", () => { if (notes.length === 1) { notes[0] = {t: "", b: ""}; } else notes.splice(cur, 1); cur = clamp(cur, 0, notes.length - 1); load(); });
    bSave.addEventListener("click", () => {
      save();
      const n = notes[cur], name = (n.t || "Catatan").replace(/[\/\\]/g, "-") + ".txt";
      const p = FS.uniq(FS.HOME + "/Dokumen", name);
      FS.write(FS.HOME + "/Dokumen/" + p, n.b);
      Notif.push("Catatan disimpan", "~/Dokumen/" + p, IC.notes);
    });
    load();
  }
});

/* ---------- Tugas ---------- */
Apps.reg({
  id: "todo", name: "Tugas", icon: "", w: 420, h: 400,
  mount(w) {
    let items = [{t: "Selamat datang di Tugas", d: false}], filt = "all";
    const inp = h("input", {cls: "inp", type: "text", placeholder: "Tambah tugas…", autocomplete: "off"});
    const ul = h("ul", {cls: "todo-list"});
    const count = h("span", {style: "color:var(--mut);font-size:12px"});
    const seg = h("div", {cls: "seg"});
    w.setCenter(seg);
    const add = () => { const v = inp.value.trim(); if (!v) return; items.unshift({t: v, d: false}); inp.value = ""; draw(); };
    inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); add(); } });
    const bAdd = h("button", {cls: "btn sug", text: "Tambah", on: {click: add}});
    w.body.appendChild(h("div", {cls: "nt-main", style: "padding:10px;height:100%"}, h("div", {cls: "todo-add"}, inp, bAdd), ul, h("div", {style: "display:flex;justify-content:space-between;align-items:center"}, count,
      h("button", {cls: "btn", text: "Hapus yang selesai", on: {click: () => { items = items.filter(x => !x.d); draw(); }}}))));
    function draw() {
      seg.innerHTML = "";
      [["all", "Semua"], ["open", "Belum"], ["done", "Selesai"]].forEach(f => seg.appendChild(h("button", {text: f[1], cls: filt === f[0] ? "on" : "", on: {click: () => { filt = f[0]; draw(); }}})));
      ul.innerHTML = "";
      const shown = items.filter(x => filt === "all" || (filt === "done") === x.d);
      if (!shown.length) ul.appendChild(h("li", {style: "color:var(--mut);justify-content:center", text: "Tidak ada tugas"}));
      shown.forEach(it => {
        const cb = h("button", {cls: "ibtn" + (it.d ? " on" : ""), html: it.d ? I.check : "", style: "border:1px solid var(--bd);border-radius:6px", "aria-label": "Selesai"});
        cb.addEventListener("click", () => { it.d = !it.d; draw(); });
        const li = h("li", {cls: it.d ? "done" : ""}, cb, h("span", {text: it.t}), h("button", {cls: "ibtn", html: I.close, "aria-label": "Hapus", on: {click: () => { items = items.filter(x => x !== it); draw(); }}}));
        ul.appendChild(li);
      });
      count.textContent = items.filter(x => !x.d).length + " tugas belum selesai";
    }
    draw();
  }
});

/* ---------- Konverter satuan ---------- */
Apps.reg({
  id: "convert", name: "Konverter", icon: "", w: 440, h: 300,
  mount(w) {
    const G = {
      "Panjang": {m: 1, km: 1000, cm: 0.01, mm: 0.001, mil: 1609.344, kaki: 0.3048, inci: 0.0254, yard: 0.9144},
      "Massa": {kg: 1, g: 0.001, mg: 0.000001, ons: 0.028349523125, pon: 0.45359237, ton: 1000},
      "Data": {B: 1, KB: 1024, MB: 1048576, GB: 1073741824, TB: 1099511627776},
      "Waktu": {detik: 1, menit: 60, jam: 3600, hari: 86400, minggu: 604800},
      "Suhu": {"°C": "c", "°F": "f", K: "k"}
    };
    const cat = h("select", {cls: "inp"}), from = h("select", {cls: "inp"}), to = h("select", {cls: "inp"});
    const val = h("input", {cls: "inp", type: "text", inputmode: "decimal", value: "1"});
    const out = h("div", {cls: "pm-big", style: "font-size:26px;margin:10px 0"});
    const fill = (sel, keys) => { sel.innerHTML = ""; keys.forEach(k => sel.appendChild(h("option", {value: k, text: k}))); };
    Object.keys(G).forEach(k => cat.appendChild(h("option", {value: k, text: k})));
    function units() { return Object.keys(G[cat.value]); }
    function conv(v, a, b) {
      const U = G[cat.value];
      if (cat.value === "Suhu") {
        const A = U[a], B = U[b];
        const c = A === "c" ? v : A === "f" ? (v - 32) * 5 / 9 : v - 273.15;
        return B === "c" ? c : B === "f" ? c * 9 / 5 + 32 : c + 273.15;
      }
      return v * U[a] / U[b];
    }
    function fmt(x) { if (!isFinite(x)) return "—"; const r = Math.abs(x) >= 1e12 || (Math.abs(x) < 1e-6 && x !== 0) ? x.toExponential(6) : String(Math.round(x * 1e9) / 1e9); return r; }
    function run() {
      const v = parseFloat(String(val.value).replace(",", "."));
      if (isNaN(v)) { out.textContent = "—"; return; }
      out.textContent = fmt(conv(v, from.value, to.value)) + " " + to.value;
    }
    function reset() { const u = units(); fill(from, u); fill(to, u); to.selectedIndex = Math.min(1, u.length - 1); run(); }
    cat.addEventListener("change", reset);
    from.addEventListener("change", run); to.addEventListener("change", run);
    val.addEventListener("input", run);
    w.body.appendChild(h("div", {cls: "nt-main", style: "padding:12px"},
      h("div", {cls: "cv-row"}, cat), h("div", {cls: "cv-row"}, val, h("span", {text: "→"}), out),
      h("div", {cls: "cv-row"}, from, h("span", {text: "→"}), to)));
    reset();
  }
});

/* ---------- Peta karakter ---------- */
Apps.reg({
  id: "chars", name: "Peta Karakter", icon: "", w: 520, h: 380,
  mount(w) {
    const SETS = {
      "Umum": "!\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]{}",
      "Mata uang": "$€£¥¢₹₩₽₺₴₦₱฿₫₪₡",
      "Panah": "←↑→↓↔↕↖↗↘↙⇐⇑⇒⇓⇔➜➤✓✗★☆♥♦♣♠",
      "Matematika": "±×÷≈≠≤≥∞√∑∏∫∂Δπ°µ‰‱∈∉∪∩⊂⊃∀∃∅",
      "Yunani": "αβγδεζηθικλμνξοπρστυφχψωΑΒΓΔΘΛΞΠΣΦΨΩ",
      "Lainnya": "©®™§¶†‡•…–—«»‹›¿¡ªº№℃℉✶✷⌘⌥⇧⎋☺☻♪♫☐☑☒"
    };
    let set = "Umum", picked = "";
    const grid = h("div", {cls: "pm-grid"});
    const big = h("div", {cls: "pm-big", text: " "});
    const tabs = h("select", {cls: "inp", style: "width:auto"});
    Object.keys(SETS).forEach(k => tabs.appendChild(h("option", {value: k, text: k})));
    tabs.addEventListener("change", () => { set = tabs.value; draw(); });
    const copy = h("button", {cls: "btn sug", text: "Salin", on: {click: async () => {
      if (!picked) return;
      try { await navigator.clipboard.writeText(picked); Notif.push("Disalin", picked, IC.chars); }
      catch (e) { Notif.push("Tidak dapat menyalin", "Salin dari pratinjau secara manual", IC.chars); }
    }}});
    const txt = h("input", {cls: "inp", type: "text", placeholder: "Kumpulkan karakter di sini", autocomplete: "off"});
    w.setCenter(tabs);
    w.body.appendChild(h("div", {cls: "nt-main", style: "padding:10px"}, big, h("div", {cls: "todo-add"}, txt, copy), grid));
    function draw() {
      grid.innerHTML = "";
      Array.from(SETS[set]).forEach(c => grid.appendChild(h("button", {text: c, on: {click: () => { picked = c; big.textContent = c; txt.value += c; }}})));
    }
    draw();
  }
});

/* ---------- Ular ---------- */
Apps.reg({
  id: "snake", name: "Ular", icon: "", w: 420, h: 400,
  mount(w) {
    const N = 20;
    let snake, dir, nextDir, food, score, over, timer = 0, best = 0;
    const cv = h("canvas", {cls: "snake-cv", width: 300, height: 300});
    const g = cv.getContext("2d");
    const info = h("span", {text: ""});
    const pad = (k, t) => h("button", {cls: "btn", text: t, on: {click: () => turn(k)}});
    const bNew = h("button", {cls: "btn sug", text: "Main lagi", on: {click: start}});
    w.hr.append(bNew);
    w.body.appendChild(h("div", {cls: "nt-main", style: "padding:8px;align-items:center"}, info, cv,
      h("div", {style: "display:flex;gap:6px;justify-content:center"}, pad("u", "▲"), pad("d", "▼"), pad("l", "◀"), pad("r", "▶"))));
    const DIRS = {u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0]};
    function turn(k) {
      const d = DIRS[k], c = dir;
      if (!d || (c && d[0] === -c[0] && d[1] === -c[1])) return;
      nextDir = d;
    }
    function place() {
      let p;
      do { p = [Math.floor(Math.random() * N), Math.floor(Math.random() * N)]; }
      while (snake.some(s => s[0] === p[0] && s[1] === p[1]));
      return p;
    }
    function start() {
      snake = [[10, 10], [9, 10], [8, 10]]; dir = DIRS.r; nextDir = dir; food = place(); score = 0; over = false;
      info.textContent = "Skor 0 · Terbaik " + best;
      clearInterval(timer); timer = setInterval(step, 130); draw();
    }
    function step() {
      if (over) return;
      dir = nextDir;
      const head = [snake[0][0] + dir[0], snake[0][1] + dir[1]];
      if (head[0] < 0 || head[1] < 0 || head[0] >= N || head[1] >= N || snake.some(s => s[0] === head[0] && s[1] === head[1])) {
        over = true; best = Math.max(best, score);
        info.textContent = "Permainan selesai · skor " + score + " · tekan Main lagi";
        draw(); return;
      }
      snake.unshift(head);
      if (head[0] === food[0] && head[1] === food[1]) { score++; food = place(); info.textContent = "Skor " + score + " · Terbaik " + Math.max(best, score); }
      else snake.pop();
      draw();
    }
    function draw() {
      const c = 300 / N;
      g.fillStyle = "#111"; g.fillRect(0, 0, 300, 300);
      g.fillStyle = "#ff6b5b"; g.fillRect(food[0] * c + 2, food[1] * c + 2, c - 4, c - 4);
      g.fillStyle = "#8ae234";
      snake.forEach(s => g.fillRect(s[0] * c + 1, s[1] * c + 1, c - 2, c - 2));
      if (over) { g.fillStyle = "rgba(0,0,0,.5)"; g.fillRect(0, 0, 300, 300); g.fillStyle = "#fff"; g.font = "bold 22px sans-serif"; g.textAlign = "center"; g.fillText("Selesai", 150, 150); }
    }
    const kd = e => {
      if (WM.act !== w) return;
      const m = {ArrowUp: "u", ArrowDown: "d", ArrowLeft: "l", ArrowRight: "r"}[e.key];
      if (m) { e.preventDefault(); turn(m); }
    };
    addEventListener("keydown", kd);
    start();
    return {destroy() { clearInterval(timer); removeEventListener("keydown", kd); }};
  }
});

/* ---------- Ranjau ---------- */
Apps.reg({
  id: "mine", name: "Ranjau", icon: "", w: 340, h: 380,
  mount(w) {
    const R = 9, C = 9, M = 10;
    let board, open, flag, over, won, flags, t0 = 0, tm = 0, iv = 0;
    const top = h("div", {cls: "gm-top"});
    const grid = h("div", {cls: "gm-board", style: "grid-template-columns:repeat(" + C + ",26px)"});
    const bNew = h("button", {cls: "btn sug", text: "Baru", on: {click: reset}});
    w.hr.append(bNew);
    w.body.appendChild(h("div", {cls: "nt-main", style: "padding:10px;align-items:center;justify-content:center"}, top, grid));
    function reset() {
      board = Array.from({length: R}, () => Array(C).fill(0));
      open = Array.from({length: R}, () => Array(C).fill(false));
      flag = Array.from({length: R}, () => Array(C).fill(false));
      over = false; won = false; flags = 0; tm = 0; t0 = 0;
      clearInterval(iv);
      render();
    }
    function seed(r0, c0) {
      let n = 0;
      while (n < M) {
        const r = Math.floor(Math.random() * R), c = Math.floor(Math.random() * C);
        if (board[r][c] === -1 || (Math.abs(r - r0) <= 1 && Math.abs(c - c0) <= 1)) continue;
        board[r][c] = -1; n++;
      }
      for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) if (board[r][c] !== -1) {
        let k = 0;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr, cc = c + dc;
          if (rr >= 0 && cc >= 0 && rr < R && cc < C && board[rr][cc] === -1) k++;
        }
        board[r][c] = k;
      }
      t0 = Date.now();
      iv = setInterval(() => { tm = Math.min(999, Math.floor((Date.now() - t0) / 1000)); updTop(); }, 500);
    }
    function reveal(r, c) {
      if (r < 0 || c < 0 || r >= R || c >= C || open[r][c] || flag[r][c]) return;
      open[r][c] = true;
      if (board[r][c] === 0) for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) reveal(r + dr, c + dc);
    }
    function check() {
      let left = 0;
      for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) if (!open[r][c] && board[r][c] !== -1) left++;
      if (left === 0) { over = won = true; clearInterval(iv); }
    }
    function updTop() {
      const left = M - flags;
      top.innerHTML = "";
      top.append(h("span", {text: "💣 " + left}), h("span", {text: over ? (won ? "Menang!" : "Kalah") : "Waktu " + tm}));
    }
    function render() {
      grid.innerHTML = "";
      for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
        const b = h("button", {cls: open[r][c] ? "open" : ""});
        if (flag[r][c]) b.textContent = "⚑";
        else if (open[r][c]) {
          if (board[r][c] === -1) b.textContent = "✸";
          else if (board[r][c] > 0) { b.textContent = board[r][c]; b.style.color = ["", "#3584e4", "#26a269", "#e01b24", "#813d9c", "#a51d2d", "#0e9aa7", "#000", "#777"][board[r][c]]; }
        }
        b.addEventListener("click", () => {
          if (over || flag[r][c] || open[r][c]) return;
          if (board[r][c] === undefined) return;
          if (!t0) seed(r, c);
          if (board[r][c] === -1) { over = true; clearInterval(iv); for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) if (board[y][x] === -1) open[y][x] = true; }
          else { reveal(r, c); check(); }
          render();
        });
        b.addEventListener("contextmenu", e => {
          e.preventDefault();
          if (over || open[r][c]) return;
          flag[r][c] = !flag[r][c]; flags += flag[r][c] ? 1 : -1; render();
        });
        grid.appendChild(b);
      }
      updTop();
    }
    reset();
    return {destroy() { clearInterval(iv); }};
  }
});
