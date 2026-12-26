"use strict";
/* ===== Bunyi sederhana (Web Audio) ===== */
const Snd = {
  ctx: null,
  beep(n) {
    try {
      const A = window.AudioContext || window.webkitAudioContext;
      if (!this.ctx) this.ctx = new A();
      const c = this.ctx;
      if (c.state === "suspended") c.resume();
      for (let i = 0; i < (n || 3); i++) {
        const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.28;
        o.type = "sine"; o.frequency.value = 880;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.01, S.vol * 0.5), t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + 0.25);
      }
    } catch (e) {}
  }
};

/* ===== Kalkulator ===== */
function calcEval(src) {
  const s = src.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/\s+/g, "");
  let i = 0;
  const fail = () => { throw new Error("x"); };
  function expr() { let v = term(); while (s[i] === "+" || s[i] === "-") { const o = s[i++]; const r = term(); v = o === "+" ? v + r : v - r; } return v; }
  function term() { let v = pw(); while (s[i] === "*" || s[i] === "/") { const o = s[i++]; const r = pw(); v = o === "*" ? v * r : v / r; } return v; }
  function pw() { const b = un(); if (s[i] === "^") { i++; return Math.pow(b, pw()); } return b; }
  function un() { if (s[i] === "-") { i++; return -un(); } if (s[i] === "+") { i++; return un(); } return post(); }
  function post() { let v = prim(); while (s[i] === "%") { i++; v /= 100; } return v; }
  function prim() {
    if (s[i] === "(") { i++; const v = expr(); if (s[i] === ")") i++; return v; }
    const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i));
    if (m) { i += m[0].length; return parseFloat(m[0]); }
    const f = /^(sin|cos|tan|asin|acos|atan|sqrt|ln|log|abs|π|pi|e)/.exec(s.slice(i));
    if (f) {
      i += f[0].length;
      if (f[0] === "π" || f[0] === "pi") return Math.PI;
      if (f[0] === "e") return Math.E;
      if (s[i] !== "(") fail();
      i++; const a = expr(); if (s[i] === ")") i++;
      const D = Math.PI / 180;
      return {sin: x => Math.sin(x * D), cos: x => Math.cos(x * D), tan: x => Math.tan(x * D), asin: x => Math.asin(x) / D, acos: x => Math.acos(x) / D, atan: x => Math.atan(x) / D, sqrt: Math.sqrt, ln: Math.log, log: Math.log10, abs: Math.abs}[f[0]](a);
    }
    return fail();
  }
  const v = expr();
  if (i < s.length) fail();
  return v;
}
Apps.reg({
  id: "calc", name: "Kalkulator", icon: IC.calc, w: 330, h: 410,
  mount(w) {
    let ex = "", sci = false, done = false;
    const d1 = h("div", {cls: "cd1"}), d2 = h("div", {cls: "cd2", text: "0"});
    const pad = h("div", {cls: "cpad"});
    const bSci = h("button", {cls: "btn", text: "Ilmiah"});
    w.hr.append(bSci);
    w.body.append(h("div", {cls: "calc"}, h("div", {cls: "cdisp"}, d1, d2), pad));
    const fmt = v => { if (!isFinite(v)) return "Kesalahan"; const r = Math.round(v * 1e10) / 1e10; return String(Math.abs(r) >= 1e15 || (Math.abs(r) < 1e-9 && r !== 0) ? r.toExponential(6) : r); };
    function show() {
      d1.textContent = ex;
      let r = "0";
      try { if (ex) { r = fmt(calcEval(ex)); } } catch (e) { r = d2.textContent === "Kesalahan" ? "Kesalahan" : (ex ? d2.dataset.last || "0" : "0"); }
      d2.textContent = r;
      d2.dataset.last = r;
    }
    function put(t) {
      if (done && /^[\d.π(]|^[a-z]/.test(t)) ex = "";
      done = false;
      ex += t;
      show();
    }
    function key(k) {
      if (k === "C") { ex = ""; done = false; show(); }
      else if (k === "⌫") { ex = ex.replace(/(sin\(|cos\(|tan\(|asin\(|acos\(|atan\(|sqrt\(|ln\(|log\(|abs\(|.)$/, ""); show(); }
      else if (k === "=") {
        if (!ex) return;
        try { const r = fmt(calcEval(ex)); d1.textContent = ex + " ="; d2.textContent = r; d2.dataset.last = r; ex = r === "Kesalahan" ? "" : r; done = true; } catch (e) { d2.textContent = "Kesalahan"; }
      } else if (k === "±") { ex = ex ? (ex[0] === "-" ? ex.slice(1) : "-" + ex) : ""; show(); }
      else put(k);
    }
    function build() {
      pad.innerHTML = "";
      const rows = (sci ? [["sin(", "cos(", "tan(", "π", "^"], ["asin(", "acos(", "atan(", "e", "sqrt("], ["ln(", "log(", "abs(", "(", ")"]] : []).concat([["C", "⌫", "%", "÷"], ["7", "8", "9", "×"], ["4", "5", "6", "−"], ["1", "2", "3", "+"], ["±", "0", ".", "="]]);
      rows.forEach(r => {
        const row = h("div", {cls: "crow"});
        r.forEach(k => row.appendChild(h("button", {cls: "ck" + (/[÷×−+]/.test(k) ? " op" : k === "=" ? " eq" : /^\d|\.|±/.test(k) ? " nm" : ""), text: k.replace("sqrt(", "√").replace("(", k.length > 1 ? "" : "("), on: {click: () => key(k)}})));
        pad.appendChild(row);
      });
      pad.style.setProperty("--rows", rows.length);
    }
    bSci.addEventListener("click", () => { sci = !sci; bSci.classList.toggle("sug", sci); build(); w.el.style.width = sci ? "420px" : "330px"; w.el.style.height = sci ? "460px" : "410px"; });
    const kd = e => {
      if (WM.act !== w) return;
      if (e.target.closest && e.target.closest("input,textarea")) return;
      const m = {Enter: "=", "=": "=", Backspace: "⌫", Escape: "C", "*": "×", "/": "÷", "-": "−"};
      const k = m[e.key] || e.key;
      if (/^[\d.+()%^]$/.test(k) || ["=", "⌫", "C", "×", "÷", "−"].indexOf(k) >= 0) { e.preventDefault(); key(k); }
    };
    addEventListener("keydown", kd);
    build(); show();
    return {destroy() { removeEventListener("keydown", kd); }};
  }
});

/* ===== Pengaturan ===== */
Apps.reg({
  id: "settings", name: "Pengaturan", icon: IC.settings, w: 700, h: 430,
  mount(w, arg) {
    const CATS = [["bg", "Latar Belakang", I.wall], ["look", "Tampilan", I.moon], ["lang", "Bahasa", I.globe], ["panel", "Panel & Dok", I.panel],
      ["pointer", "Penunjuk & Trackpad", I.pointer], ["storage", "Penyimpanan & Terminal", I.term], ["about", "Tentang", I.info]];
    const ACC = [["Oranye", "#e95420"], ["Bark", "#787859"], ["Sage", "#657b69"], ["Zaitun", "#4b8501"], ["Viridian", "#03875b"], ["Prusia", "#308280"], ["Biru", "#0073e5"], ["Ungu", "#7764d8"], ["Magenta", "#b34cb3"], ["Merah", "#da3450"]];
    const side = h("div", {cls: "st-side"}), pane = h("div", {cls: "st-pane"});
    w.body.appendChild(h("div", {cls: "st"}, side, pane));
    let cur = "bg";
    const row = (title, sub, ctl) => h("div", {cls: "st-row"}, h("div", {cls: "st-t"}, h("b", {text: title}), sub ? h("small", {text: sub}) : null), ctl);
    const sw = (key, fn) => { const b = h("button", {cls: "sw" + (S[key] ? " on" : ""), role: "switch"}); b.addEventListener("click", () => { S.set(key, !S[key]); b.classList.toggle("on", S[key]); fn && fn(); }); return b; };
    const slider = (min, max, step, val, fn) => { const r = h("input", {type: "range", min, max, step, value: val, style: "width:180px"}); r.addEventListener("input", () => fn(+r.value)); return r; };
    const thumb = c => "radial-gradient(circle at 30% 85%, rgb(" + c[2].map(v => Math.round(v * 255)).join(",") + ") 0, rgb(" + c[1].map(v => Math.round(v * 255)).join(",") + ") 45%, rgb(" + c[0].map(v => Math.round(v * 255)).join(",") + ") 90%)";
    /* segmen: daftar [nilai, label] */
    const seg = (list, cur, fn) => {
      const box = h("div", {cls: "seg"});
      const paint = v => $$("button", box).forEach((b, i) => b.classList.toggle("on", list[i][0] === v));
      list.forEach(o => box.appendChild(h("button", {text: o[1], cls: cur === o[0] ? "on" : "", on: {click: () => { fn(o[0]); paint(o[0]); }}})));
      return box;
    };

    function pBg() {
      const g = h("div", {cls: "st-wg"});
      if (S.wall.t === "img") g.appendChild(h("div", {cls: "st-w on", style: "background:url(" + S.wall.url + ") center/cover", data: {tip: S.wall.name}}));
      Wall.PALS.forEach((p, i) => g.appendChild(h("div", {cls: "st-w" + (S.wall.t === "gl" && S.wall.i === i ? " on" : ""), style: "background:" + thumb(p.c), data: {tip: p.n}, on: {click: () => { Wall.preset(i); render(); }}})));
      g.appendChild(h("div", {cls: "st-w add", html: I.plus + "<span>Dari perangkat</span>", on: {click: async () => { await Wall.pick(); render(); }}}));
      return [h("h3", {text: "Latar Belakang"}), g, row("Animasi latar", "Wallpaper gradien bergerak pelan (menguras baterai sedikit)", sw("anim")),
        h("p", {cls: "st-hint", text: "Gambar dari perangkat dikecilkan otomatis dan hanya disimpan di memori. Pilih ulang kapan saja."})];
    }
    function pLook() {
      const style = h("div", {cls: "st-cards"});
      [[true, "Gelap", "#2b2b2b", "#323232"], [false, "Terang", "#fafafa", "#ebe9e7"]].forEach(s => style.appendChild(h("div", {cls: "st-card" + (S.dark === s[0] ? " on" : ""), on: {click: () => { S.set("dark", s[0]); render(); }}},
        h("div", {cls: "st-mini", style: "background:" + s[2]}, h("i", {style: "background:" + s[3]}), h("b", {style: "background:var(--acc)"})), h("span", {text: s[1]}))));
      const acc = h("div", {cls: "st-acc"});
      ACC.forEach(a => acc.appendChild(h("button", {cls: "st-a" + (S.acc === a[1] ? " on" : ""), style: "background:" + a[1], data: {tip: a[0]}, on: {click: () => { S.set("acc", a[1]); render(); }}})));
      /* tombol terakhir: warna kustom lewat pemilih warna */
      const customOn = !ACC.some(a => a[1] === S.acc);
      acc.appendChild(h("button", {cls: "st-a st-a-cp" + (customOn ? " on" : ""), style: customOn ? "background:" + S.acc : "", data: {tip: "Pilih warna kustom"}, html: I.palette,
        on: {click: () => ColorPick.open(S.acc, c => { S.set("acc", c); render(); })}}));
      const themes = h("div", {cls: "st-cards"});
      /* pratinjau tiap tema memakai bingkainya sendiri (bukan tema yang sedang aktif) */
      const folder = '<path d="M9 21h30v11a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3z" fill="#d7e6f7"/><path d="M9 15a3 3 0 0 1 3-3h8l4 4h12a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3z" fill="#fff"/></svg>';
      Themes.NAMES.forEach(n => themes.appendChild(h("div", {cls: "st-card" + (S.iconTheme === n[0] ? " on" : ""), on: {click: () => { Themes.set(n[0]); render(); }}},
        h("div", {cls: "st-mini", style: "background:#3a3a3a;display:grid;place-items:center"}, h("i", {style: "width:44px;height:44px;display:block", html: ICT[n[0]]("#3a6fb0") + folder})), h("span", {text: n[1]}))));
      themes.appendChild(h("div", {cls: "st-card", on: {click: async () => { if (await Themes.loadFile()) render(); }}},
        h("div", {cls: "st-mini", style: "display:grid;place-items:center;color:var(--mut)", html: I.upload}), h("span", {text: "Muat dari berkas…"})));
      /* resolusi: pilih template (rasio tetap, sisa layar hitam) atau isi W × H sendiri */
      const cur = S.dens > 0 && S.resH > 0 ? S.dens + "x" + S.resH : "0x0";
      const wIn = h("input", {cls: "inp", type: "number", min: "640", max: "7680", inputmode: "numeric", value: S.resH > 0 ? String(S.dens) : "", placeholder: "lebar", style: "width:88px"});
      const hIn = h("input", {cls: "inp", type: "number", min: "360", max: "4320", inputmode: "numeric", value: S.resH > 0 ? String(S.resH) : "", placeholder: "tinggi", style: "width:88px"});
      const apply = (W, H) => {
        if (!isFinite(W) || !isFinite(H) || W < 640 || W > 7680 || H < 360 || H > 4320) { Notif.push("Resolusi tidak valid", "Lebar 640–7680, tinggi 360–4320 px", IC.settings); return; }
        S.set("dens", W);
        S.set("resH", H);
        render();
      };
      const tpl = row("Resolusi", "Pilih template. Desktop selalu muat penuh di layar dengan rasio tetap; sisanya hitam.",
        seg(Dens.PRESETS, cur, v => { const p = v.split("x"); S.set("dens", +p[0]); S.set("resH", +p[1]); render(); }));
      const resRow = row("Resolusi custom (W × H)", "Isi lebar dan tinggi sendiri, lalu tekan Terapkan.",
        h("div", {style: "display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:flex-end"}, wIn, h("span", {text: "×"}), hIn,
          h("button", {cls: "btn sug", text: "Terapkan", on: {click: () => apply(Math.round(+wIn.value), Math.round(+hIn.value))}})));
      const info = h("b", {cls: "dd-info", text: innerWidth + " × " + innerHeight + " px"});
      const infoRow = row("Ukuran desktop sekarang", "Diukur langsung dari tampilan yang sedang dipakai", info);
      return [Account.block(render), h("h3", {text: "Gaya"}), style, h("h3", {text: "Warna Aksen"}), acc, h("h3", {text: "Tema Ikon"}), themes,
        h("h3", {text: "Layar"}), tpl, resRow, infoRow, row("Cahaya Malam", "Warna layar lebih hangat", sw("night"))];
    }
    function pLang() {
      const sg = seg([["id", "Bahasa Indonesia"], ["en", "English"], ["fr", "Français"]], S.lang, v => I18N.set(v));
      return [h("h3", {text: "Bahasa"}), row("Bahasa antarmuka", "Berlaku untuk menu, panel, dan aplikasi yang sudah dibuka.", sg),
        h("p", {cls: "st-hint", text: "Teks dari aplikasi Android di perangkat tidak ikut berubah."})];
    }
    function pPanel() {
      const dock = seg(Panel.SIZES, S.dock, v => S.set("dock", v));
      return [h("h3", {text: "Dok"}), row("Ukuran dok", "Kecil, normal, atau besar", dock),
        row("Gaya dok", "Penuh: bilah di seluruh lebar layar. Tengah: pill mengambang di tengah bawah", seg([["full", "Penuh"], ["center", "Tengah"]], S.dockStyle, v => S.set("dockStyle", v))),
        row("Sembunyikan dok otomatis", "Dok muncul lagi saat kursor atau jari menyentuh tepi bawah layar", sw("dockAuto")),
        h("h3", {text: "Ikon desktop"}),
        row("Ukuran ikon desktop", "Semua ikon desktop, bawaan maupun aplikasi, memakai ukuran yang sama", seg([["s", "Kecil"], ["m", "Normal"], ["l", "Besar"]], S.icoSize, v => S.set("icoSize", v))),
        row("Tampilkan label ikon", "Nama di bawah setiap ikon desktop", sw("icoLabels")),
        h("h3", {text: "Bilah atas"}), h("p", {cls: "st-hint", text: "Menu Aplikasi di kiri atas berisi Preferensi, Panel, Windows, dan Ikon. Tekan tombol Aplikasi untuk membukanya."})];
    }
    function pPointer() {
      const src = document.documentElement.dataset.src === "pad" ? "Trackpad" : "Jari / layar sentuh";
      const prev = h("div", {cls: "st-cp"});
      ["default", "pointer", "text", "crosshair", "openhand", "size_fdiag", "col-resize", "help", "not-allowed", "zoom-in"].forEach(n => prev.appendChild(h("img", {src: "cursors/" + n + ".svg", alt: n, draggable: "false"})));
      const test = h("div", {cls: "st-test"},
        h("button", {cls: "btn", text: "Tombol"}), h("a", {cls: "lnk", text: "Tautan", style: "cursor:pointer;color:var(--acc)"}),
        h("input", {cls: "inp", type: "text", value: "Ketuk untuk menaruh kursor teks", style: "width:230px"}), h("span", {data: {cursor: "crosshair"}, cls: "st-x", text: "Crosshair"}), h("span", {data: {cursor: "help"}, cls: "st-x", text: "Bantuan"}), h("span", {data: {cursor: "wait"}, cls: "st-x", text: "Sibuk"}));
      return [h("h3", {text: "Kursor Virtual"}), row("Trackpad virtual", "Mati = sentuh langsung seperti layar sentuh biasa", sw("tp")),
        row("Sumber input terakhir", "Terdeteksi otomatis dari Android", h("b", {text: src})),
        row("Kecepatan", "Seberapa jauh kursor bergerak per geseran jari", slider(0.6, 3.2, 0.1, S.speed, v => S.set("speed", v))),
        row("Akselerasi", "Geseran cepat menempuh jarak lebih jauh", sw("accel")), row("Ukuran kursor", null, seg([[22, "Kecil"], [28, "Normal"], [36, "Besar"], [46, "Sangat besar"]], S.curSize, v => S.set("curSize", v))),
        h("h3", {text: "Tema Kursor (dark)"}), prev, h("h3", {text: "Uji Kursor"}), test,
        h("p", {cls: "st-hint", text: "Tap = klik · tap dua kali = klik ganda · tahan lalu geser = seret · dua jari geser = gulir · cubit = zoom · tap dua jari = klik kanan · tiga jari geser = ringkasan / ganti jendela. Di trackpad, kursor hanya diklik saat ketukan singkat tanpa geser."})];
    }
    function pStorage() {
      const ok = Native.has && Native.storage();
      const kv = (k, v) => h("div", {cls: "st-kv"}, h("span", {text: k}), h("b", {text: v}));
      const grant = h("button", {cls: "btn sug", text: ok ? "Kelola izin" : "Beri izin penyimpanan", on: {click: () => {
        if (!Native.has) { Notif.push("Hanya di aplikasi Android", "Izin penyimpanan tidak dapat diatur dari peramban", IC.settings); return; }
        Native.requestStorage();
      }}});
      const term = h("button", {cls: "btn", text: "Buka Terminal", on: {click: () => WM.open("terminal")}});
      const cfg = Native.has ? Native.configPath() : "tidak tersedia di peramban";
      return [h("h3", {text: "Penyimpanan"}), kv("Pengaturan disimpan di", cfg),
        row(ok ? "Akses /sdcard diizinkan" : "Akses /sdcard belum diizinkan", "Diperlukan untuk membaca Download, DCIM, dan folder lain di penyimpanan bersama.", grant),
        h("h3", {text: "Terminal"}),
        kv("Mode default", Native.has ? "Shell Android asli" : "Virtual (peramban)"),
        kv("Lokasi awal", Native.has ? (Native.dataDir() || "direktori aplikasi") : "~"),
        row("Coba perintah", "Contoh: cd /sdcard lalu ls. Tombol Android/Virtual di terminal mengganti mode.", term),
        h("p", {cls: "st-hint", text: "Android 11 ke atas memakai izin \"Akses semua berkas\". Jika terminal tidak melihat isi /sdcard, buka izin tersebut lalu tutup dan buka lagi LinuxSHKing."})];
    }
    function pAbout() {
      const di = Native.has ? Native.deviceInfo() : {};
      const wv = (navigator.userAgent.match(/Chrome\/([\d.]+)/) || [])[1] || "?";
      const kv = (k, v) => h("div", {cls: "st-kv"}, h("span", {text: k}), h("b", {text: v}));
      /* ROM: dari data perangkat; bila belum ada, dari kapasitas penyimpanan browser (diperbarui setelah dihitung) */
      const romB = h("b", {text: di.rom ? fmtB(di.rom) : "…"});
      if (!di.rom && navigator.storage && navigator.storage.estimate) {
        navigator.storage.estimate().then(e => { if (e && e.quota) romB.textContent = fmtB(e.quota); }).catch(() => {});
      }
      return [h("div", {cls: "st-logo", html: IC.settings.replace("#5b6577", "#e95420")}), h("h3", {text: "LinuxSHKing 1.0.2", style: "text-align:center"}),
        kv("Layar", innerWidth + " × " + innerHeight + " px (" + devicePixelRatio.toFixed(2) + "×)"), kv("Kerapatan", S.dens > 0 ? S.dens + " px logis" : "Asli perangkat"),
        kv("WebView", "Chromium " + wv), kv("Prosesor", (navigator.hardwareConcurrency || "?") + " inti"),
        kv("Perangkat", ((di.brand || "") + " " + (di.model || (navigator.userAgent.match(/Android [\d.]+; ([^;)]+?)\s*(?:Build\/|\))/) || [])[1] || "")).trim() || "Android"), kv("Versi Android", (di.android || (navigator.userAgent.match(/Android ([\d.]+)/) || [])[1] || "?") + (di.sdk ? " (API " + di.sdk + ")" : "")), kv("RAM", fmtB(di.ram || (navigator.deviceMemory || 0) * 1073741824) + (di.ramFree ? " · tersedia " + fmtB(di.ramFree) : "")), h("div", {cls: "st-kv"}, h("span", {text: "ROM (penyimpanan internal)"}), romB), kv("Tema ikon", S.iconTheme === "custom" ? "dari berkas" : ({ubuntu: "Ubuntu Linux", mac: "Mac", windows: "Windows"})[S.iconTheme]), kv("Penyimpanan", "Memori + /sdcard (jika diizinkan)")];
    }
    function render() {
      side.innerHTML = "";
      CATS.forEach(c => side.appendChild(h("div", {cls: "pl" + (cur === c[0] ? " on" : ""), html: c[2], on: {click: () => { cur = c[0]; render(); }}}, h("span", {text: c[1]}))));
      pane.innerHTML = "";
      pane.append.apply(pane, {bg: pBg, look: pLook, lang: pLang, panel: pPanel, pointer: pPointer, storage: pStorage, about: pAbout}[cur]());
      pane.scrollTop = 0;
    }
    if (arg) cur = arg;
    render();
    const upd = () => { const e = $(".dd-info", pane); if (e) e.textContent = innerWidth + " × " + innerHeight + " px"; };
    window.addEventListener("resize", upd);
    window.addEventListener("dens", upd);
    return {open(a) { if (a) { cur = a; render(); } }, refresh: render,
      destroy() { window.removeEventListener("resize", upd); window.removeEventListener("dens", upd); }};
  }
});

/* ===== Kanvas (gambar) ===== */
Apps.reg({
  id: "paint", name: "Kanvas", icon: IC.paint, w: 640, h: 420,
  mount(w) {
    const C = ["#241f31", "#ffffff", "#e01b24", "#f6d32d", "#26a269", "#3584e4", "#9141ac", "#e95420"];
    let col = C[0], size = 6, eraser = false, dn = false, lx = 0, ly = 0;
    const cv = h("canvas", {width: 960, height: 540, data: {cursor: "pencil"}});
    const g = cv.getContext("2d");
    const hist = [];
    const snap = () => { hist.push(g.getImageData(0, 0, 960, 540)); if (hist.length > 12) hist.shift(); };
    const clear = () => { g.fillStyle = "#fff"; g.fillRect(0, 0, 960, 540); };
    clear();
    const sv = h("b", {cls: "sv", text: "6"});
    const tools = h("div", {cls: "ptools"});
    C.forEach(c => tools.appendChild(h("i", {cls: "psw" + (c === col ? " on" : ""), style: "background:" + c, on: {click: e => { col = c; eraser = false; $$(".psw", tools).forEach(x => x.classList.remove("on")); e.currentTarget.classList.add("on"); }}})));
    const mk = (t, fn, c) => h("button", {cls: "btn" + (c ? " " + c : ""), html: t, on: {click: fn}});
    tools.append(mk(I.minus, () => { size = clamp(size - 2, 1, 40); sv.textContent = size; }), sv, mk(I.plus, () => { size = clamp(size + 2, 1, 40); sv.textContent = size; }),
      mk("Penghapus", e => { eraser = !eraser; e.currentTarget.classList.toggle("sug", eraser); }), mk("Urungkan", () => { const s = hist.pop(); if (s) g.putImageData(s, 0, 0); }),
      mk("Hapus", () => { snap(); clear(); }), mk(I.save + "Simpan", () => { cv.toBlob(b => { const n = FS.uniq(FS.HOME + "/Gambar", "Lukisan.png"); FS.write(FS.HOME + "/Gambar/" + n, b, "image/png"); Notif.push("Lukisan disimpan", "~/Gambar/" + n, IC.paint); }); }, "sug"));
    const holder = h("div", {cls: "pcv"}, cv);
    w.body.append(h("div", {cls: "paint"}, tools, holder));
    const pt = e => { const r = cv.getBoundingClientRect(); return {x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height}; };
    const line = (a, b) => { g.strokeStyle = eraser ? "#fff" : col; g.fillStyle = g.strokeStyle; g.lineWidth = eraser ? size * 3 : size; g.lineCap = g.lineJoin = "round"; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); };
    cv.addEventListener("pointerdown", e => { if (e.button !== 0) return; snap(); dn = true; const p = pt(e); lx = p.x; ly = p.y; line(p, {x: p.x + 0.01, y: p.y}); e.preventDefault(); });
    const mv = e => { if (!dn) return; const p = pt(e); line({x: lx, y: ly}, p); lx = p.x; ly = p.y; };
    const up = () => { dn = false; };
    document.addEventListener("pointermove", mv); document.addEventListener("pointerup", up);
    return {destroy() { document.removeEventListener("pointermove", mv); document.removeEventListener("pointerup", up); }};
  }
});

/* ===== Jam: dunia, stopwatch, timer ===== */
Apps.reg({
  id: "clock", name: "Jam", icon: IC.clock, w: 420, h: 380,
  mount(w) {
    let tab = "world", sw = {run: false, t0: 0, acc: 0, laps: []}, tm = {run: false, end: 0, left: 5 * 60, set: 5 * 60}, iv = 0;
    const seg = h("div", {cls: "seg"}), view = h("div", {cls: "clk"});
    w.setCenter(seg);
    w.body.appendChild(view);
    const Z = [["Lokal", undefined], ["Jakarta (WIB)", "Asia/Jakarta"], ["Makassar (WITA)", "Asia/Makassar"], ["Jayapura (WIT)", "Asia/Jayapura"], ["London", "Europe/London"], ["New York", "America/New_York"], ["Tokyo", "Asia/Tokyo"], ["Sydney", "Australia/Sydney"]];
    const fmtT = ms => { const s = Math.floor(ms / 1000), c = Math.floor(ms % 1000 / 10); return pad2(Math.floor(s / 60)) + ":" + pad2(s % 60) + "." + pad2(c); };
    const fmtS = s => pad2(Math.floor(s / 3600)) + ":" + pad2(Math.floor(s % 3600 / 60)) + ":" + pad2(s % 60);
    function draw() {
      seg.innerHTML = "";
      [["world", "Dunia"], ["sw", "Stopwatch"], ["tm", "Timer"]].forEach(t => seg.appendChild(h("button", {text: t[1], cls: tab === t[0] ? "on" : "", on: {click: () => { tab = t[0]; draw(); }}})));
      view.innerHTML = "";
      if (tab === "world") {
        Z.forEach(z => view.appendChild(h("div", {cls: "zrow", "data-z": z[1] || ""}, h("span", {text: z[0]}), h("b", {cls: "zt"}))));
      } else if (tab === "sw") {
        view.append(h("div", {cls: "big", id: "swv"}), h("div", {cls: "crow2"},
          h("button", {cls: "btn sug", text: sw.run ? "Berhenti" : "Mulai", on: {click: () => { if (sw.run) { sw.acc += Date.now() - sw.t0; sw.run = false; } else { sw.t0 = Date.now(); sw.run = true; } draw(); }}}),
          h("button", {cls: "btn", text: sw.run ? "Putaran" : "Atur ulang", on: {click: () => { if (sw.run) sw.laps.unshift(sw.acc + Date.now() - sw.t0); else { sw.acc = 0; sw.laps = []; } draw(); }}})),
          h("div", {cls: "laps"}, sw.laps.map((l, i) => h("div", {cls: "zrow"}, h("span", {text: "Putaran " + (sw.laps.length - i)}), h("b", {text: fmtT(l)})))));
      } else {
        const adj = (d, l) => h("button", {cls: "btn", text: l, on: {click: () => { if (!tm.run) { tm.set = clamp(tm.set + d, 10, 359999); tm.left = tm.set; draw(); } }}});
        view.append(h("div", {cls: "big", id: "tmv"}), h("div", {cls: "crow2"}, adj(-60, "−1 mnt"), adj(60, "+1 mnt"), adj(10, "+10 dtk")),
          h("div", {cls: "crow2"}, h("button", {cls: "btn sug", text: tm.run ? "Jeda" : "Mulai", on: {click: () => { if (tm.run) { tm.left = Math.max(0, Math.round((tm.end - Date.now()) / 1000)); tm.run = false; } else { if (tm.left <= 0) tm.left = tm.set; tm.end = Date.now() + tm.left * 1000; tm.run = true; } draw(); }}}),
            h("button", {cls: "btn", text: "Atur ulang", on: {click: () => { tm.run = false; tm.left = tm.set; draw(); }}})));
      }
      upd();
    }
    function upd() {
      if (tab === "world") $$(".zrow", view).forEach(r => { const z = r.dataset.z; $(".zt", r).textContent = new Date().toLocaleTimeString("id-ID", {hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: z || undefined}).replace(/\./g, ":"); });
      else if (tab === "sw") { const e = $("#swv", view); if (e) e.textContent = fmtT(sw.acc + (sw.run ? Date.now() - sw.t0 : 0)); }
      else { const e = $("#tmv", view); if (tm.run) { const l = Math.ceil((tm.end - Date.now()) / 1000); if (l <= 0) { tm.run = false; tm.left = 0; Snd.beep(4); Notif.push("Timer selesai", fmtS(tm.set), IC.clock); draw(); return; } tm.left = l; } if (e) e.textContent = fmtS(tm.left); }
    }
    iv = setInterval(upd, 100);
    draw();
    return {destroy() { clearInterval(iv); }};
  }
});

/* ===== Kalender ===== */
Apps.reg({
  id: "calendar", name: "Kalender", icon: IC.calendar, w: 340, h: 380,
  mount(w) {
    const d = new Date();
    let y = d.getFullYear(), m = d.getMonth(), sel = d.getDate();
    const box = h("div", {cls: "cal-app"});
    w.body.appendChild(box);
    const bT = h("button", {cls: "btn", text: "Hari ini"});
    w.hr.append(bT);
    function draw() {
      box.innerHTML = "";
      box.append(h("div", {cls: "calh"}, h("b", {text: Shell.MON[m] + " " + y}), h("span", {style: "flex:1"}),
        h("button", {cls: "ibtn", html: I.back, on: {click: () => { m--; if (m < 0) { m = 11; y--; } draw(); }}}), h("button", {cls: "ibtn", html: I.fwd, on: {click: () => { m++; if (m > 11) { m = 0; y++; } draw(); }}})),
        Shell.calGrid(y, m, sel, v => { sel = v; draw(); }),
        h("div", {cls: "calsel", text: Shell.DAYS[new Date(y, m, sel).getDay()] + ", " + sel + " " + Shell.MON[m] + " " + y}));
    }
    bT.addEventListener("click", () => { const t = new Date(); y = t.getFullYear(); m = t.getMonth(); sel = t.getDate(); draw(); });
    draw();
  }
});


/* Pemilih warna kustom: kotak saturasi/kecerahan, geser hue, dan kolom hex. Tanpa input type=color (tidak tampil di WebView Android). */
const ColorPick = (function () {
  const hx = n => ("0" + Math.round(n).toString(16)).slice(-2);
  function hsvToRgb(hh, s, v) {
    const c = v * s, x = c * (1 - Math.abs((hh / 60) % 2 - 1)), m = v - c;
    let r = 0, g = 0, b = 0;
    if (hh < 60) { r = c; g = x; } else if (hh < 120) { r = x; g = c; } else if (hh < 180) { g = c; b = x; }
    else if (hh < 240) { g = x; b = c; } else if (hh < 300) { r = x; b = c; } else { r = c; b = x; }
    return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
  }
  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let hh = 0;
    if (d) {
      if (mx === r) hh = 60 * (((g - b) / d) % 6);
      else if (mx === g) hh = 60 * ((b - r) / d + 2);
      else hh = 60 * ((r - g) / d + 4);
    }
    if (hh < 0) hh += 360;
    return [hh, mx ? d / mx : 0, mx];
  }
  const toHex = rgb => "#" + rgb.map(hx).join("");
  function fromHex(s) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(s || ""));
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return rgbToHsv(n >> 16 & 255, n >> 8 & 255, n & 255);
  }
  return {
    open(initial, onOk) {
      const start = fromHex(initial) || [18, 0.8, 0.9];
      let hue = start[0], sat = start[1], val = start[2];
      const cv = h("canvas", {cls: "cp-sv"});
      cv.width = 260; cv.height = 170;
      const ctx = cv.getContext("2d");
      const hueIn = h("input", {cls: "cp-hue", type: "range", min: "0", max: "359", value: String(Math.round(hue))});
      const prev = h("div", {cls: "cp-prev"});
      const hexIn = h("input", {cls: "inp cp-hex", type: "text", maxlength: "7", spellcheck: "false", autocomplete: "off"});
      const msg = h("div", {cls: "cp-msg"});
      const curHex = () => toHex(hsvToRgb(hue, sat, val));
      const draw = () => {
        const W = cv.width, H = cv.height;
        ctx.fillStyle = "#" + "ffffff";
        ctx.fillRect(0, 0, W, H);
        const base = hsvToRgb(hue, 1, 1).map(Math.round);
        const gx = ctx.createLinearGradient(0, 0, W, 0);
        gx.addColorStop(0, "#ffffff");
        gx.addColorStop(1, "rgb(" + base.join(",") + ")");
        ctx.fillStyle = gx; ctx.fillRect(0, 0, W, H);
        const gy = ctx.createLinearGradient(0, 0, 0, H);
        gy.addColorStop(0, "rgba(0,0,0,0)");
        gy.addColorStop(1, "#000000");
        ctx.fillStyle = gy; ctx.fillRect(0, 0, W, H);
        ctx.beginPath();
        ctx.arc(sat * W, (1 - val) * H, 7, 0, Math.PI * 2);
        ctx.lineWidth = 3; ctx.strokeStyle = "#ffffff"; ctx.stroke();
        ctx.lineWidth = 1; ctx.strokeStyle = "#000000"; ctx.stroke();
        const hex = curHex();
        prev.style.background = hex;
        if (document.activeElement !== hexIn) hexIn.value = hex;
      };
      const pickAt = e => {
        const r = cv.getBoundingClientRect();
        sat = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
        val = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height));
        draw();
      };
      let drag = false;
      cv.addEventListener("pointerdown", e => { drag = true; try { cv.setPointerCapture(e.pointerId); } catch (x) {} pickAt(e); });
      cv.addEventListener("pointermove", e => { if (drag) pickAt(e); });
      cv.addEventListener("pointerup", () => { drag = false; });
      cv.addEventListener("pointercancel", () => { drag = false; });
      hueIn.addEventListener("input", () => { hue = +hueIn.value; draw(); });
      hexIn.addEventListener("input", () => {
        const v = fromHex(hexIn.value);
        if (v) { hue = v[0]; sat = v[1]; val = v[2]; hueIn.value = String(Math.round(hue)); msg.textContent = ""; prev.style.background = curHex(); draw(); }
        else msg.textContent = "Gunakan format #RRGGBB";
      });
      const close = () => ov.remove();
      const ok = h("button", {cls: "btn", type: "button", text: "Pilih", on: {click: () => { const c = curHex(); close(); onOk(c); }}});
      const cancel = h("button", {cls: "btn", type: "button", text: "Batal", on: {click: close}});
      const card = h("div", {cls: "cp-card", role: "dialog", "aria-label": "Pilih warna kustom"},
        h("div", {cls: "cp-title", text: "Warna kustom"}), cv, hueIn,
        h("div", {cls: "cp-row"}, prev, hexIn), msg,
        h("div", {cls: "cp-actions"}, cancel, ok));
      const ov = h("div", {cls: "cp-ov", on: {click: e => { if (e.target === ov) close(); }}}, card);
      document.body.appendChild(ov);
      draw();
    }
  };
})();
