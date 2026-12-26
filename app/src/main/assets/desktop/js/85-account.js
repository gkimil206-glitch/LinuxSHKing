"use strict";
/* ===== Splash saat booting, pengaturan awal, akun, dan layar kunci ===== */

const fmtB = b => {
  if (!b) return "tidak diketahui";
  const gb = b / 1073741824;
  return gb >= 1 ? gb.toFixed(gb >= 10 ? 0 : 1) + " GB" : Math.max(1, Math.round(b / 1048576)) + " MB";
};

/* Ikon boot: huruf A dengan gradasi biru (gaya Arch Linux; bentuk digambar ulang, bukan logo resmi) */
const ARCH_SVG = '<svg viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="archG" x1="0" y1="1" x2="1" y2="0">'
  + '<stop offset="0" stop-color="#1793d1"/><stop offset=".5" stop-color="#4fc3f7"/><stop offset="1" stop-color="#eaf8ff"/>'
  + '</linearGradient></defs><path d="M50 6 L10 94 L28 94 L50 46 L72 94 L90 94 Z" fill="url(#archG)"/>'
  + '<path d="M50 30 L41 58 L59 58 Z" fill="#06040a" opacity=".6"/></svg>';

/* ---------- splash ---------- */
const Splash = {
  /* logo di tengah; teks booting di kiri bawah; setelah teks hilang, ikon loading muncul */
  run() {
    /* muat ulang otomatis setelah ubah DPI: tidak perlu splash lagi */
    if (location.hash.indexOf("#dens=") === 0) return Promise.resolve();
    return new Promise(res => {
      const SPIN = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="rgba(255,255,255,.18)" stroke-width="3"/><path d="M21 12a9 9 0 0 0-9-9" stroke="#4fc3f7" stroke-width="3" stroke-linecap="round"/></svg>';
      const el = h("div", {id: "splash", cls: "splash"},
        h("div", {cls: "sp-logo", html: ARCH_SVG}),
        h("div", {cls: "sp-name", text: "LinuxSHKing"}),
        h("div", {cls: "sp-boot"},
          h("div", {cls: "sp-log"}),
          h("div", {cls: "sp-spin", html: SPIN})));
      document.body.appendChild(el);
      const log = el.querySelector(".sp-log"), spin = el.querySelector(".sp-spin");
      spin.classList.add("on");
      let end = false;
      const done = () => {
        if (end) return;
        end = true;
        el.classList.add("out");
        setTimeout(() => { el.remove(); res(); }, 600);
      };
      el.addEventListener("click", done);
      setTimeout(done, 3700);
    });
  }
};

/* ---------- akun: nama, foto, dan kata sandi layar kunci ---------- */
const Account = {
  avatarUrl() { return S.user.avatar && Native.has ? Native.readImage(S.user.avatar) : ""; },
  setPass(p) {
    if (!Native.has) {
      Notif.push("Kata sandi hanya di aplikasi Android", "Layar kunci dengan kata sandi butuh aplikasi", IC.settings);
      return false;
    }
    const salt = Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
    const hash = Native.hashPass(salt, p);
    if (!hash) return false;
    S.set("pass", {salt, hash});
    return true;
  },
  check(p) { return !S.pass || Native.checkPass(S.pass.salt, String(p || ""), S.pass.hash); },
  async pickAvatar() {
    if (!Native.has) { Notif.push("Foto profil hanya di aplikasi Android", "", IC.photos); return false; }
    const r = await Native.pickAvatar();
    if (!r) return false;
    S.set("user", {name: S.user.name || "", avatar: r.path});
    return true;
  },
  askPass(title) {
    const inp = h("input", {cls: "inp", type: "password", autocomplete: "new-password", style: "width:240px"});
    return Dialog.open(title, "Minimal 4 karakter. Dipakai untuk membuka layar kunci.", inp,
      [{t: "Batal", v: () => null}, {t: "Simpan", cls: "sug", v: b => (b.value.length >= 4 ? b.value : null)}]);
  },
  block(render) {
    const av = h("div", {cls: "su-av"});
    const paintAv = () => {
      av.innerHTML = "";
      const u = Account.avatarUrl();
      if (u) av.append(h("img", {src: u, alt: ""}));
      else av.append(h("span", {text: (S.user.name || "?").charAt(0).toUpperCase(), style: "font-size:32px;color:#ccc"}));
    };
    paintAv();
    const nameIn = h("input", {cls: "inp", type: "text", value: S.user.name || "", placeholder: "Nama akun", style: "width:200px"});
    nameIn.addEventListener("change", () => { S.set("user", {name: nameIn.value.trim(), avatar: S.user.avatar || ""}); paintAv(); });
    const photo = h("button", {cls: "btn", text: "Ganti foto", on: {click: async () => { if (await Account.pickAvatar()) { paintAv(); } }}});
    const passBtn = h("button", {cls: "btn", text: S.pass ? "Ubah kata sandi" : "Atur kata sandi", on: {click: async () => {
      const p = await Account.askPass(S.pass ? "Ubah kata sandi" : "Atur kata sandi");
      if (p && Account.setPass(p)) render();
    }}});
    const passOff = S.pass ? h("button", {cls: "btn dng", text: "Hapus", on: {click: async () => {
      const ok = await Dialog.confirm("Hapus kata sandi?", "Layar kunci tidak lagi memerlukan kata sandi.", "Hapus", true);
      if (ok) { S.set("pass", null); render(); }
    }}}) : null;
    return h("div", {cls: "st-acc"},
      h("h3", {text: "Akun"}),
      h("div", {cls: "st-row"}, h("span", {text: "Nama"}), nameIn),
      h("div", {cls: "st-row"}, h("span", {text: "Foto profil"}), h("div", {style: "display:flex;gap:10px;align-items:center"}, av, photo)),
      h("div", {cls: "st-row"}, h("span", {text: "Kata sandi layar kunci"}), h("div", {style: "display:flex;gap:6px"}, passBtn, passOff)),
      h("p", {cls: "st-hint", text: "Nama, foto, dan kata sandi juga bisa diatur saat pengaturan awal."}));
  }
};

/* ---------- pengaturan awal (sekali saat pertama dibuka; setiap langkah bisa dilewati) ---------- */
const Setup = {
  run() {
    return new Promise(res => {
      const root = h("div", {id: "setup", cls: "setup", role: "dialog", "aria-label": "Pengaturan awal"});
      document.body.appendChild(root);
      const STEPS = ["welcome", "name", "avatar", "pass", "wall"];
      const d = {i: 0, name: S.user.name || "", avatar: S.user.avatar || "", pass: "", pass2: "", msg: "", wall: -1};
      const end = () => { root.remove(); S.set("setup", true); res(); };
      const finish = () => {
        S.set("user", {name: d.name.trim() || "Pengguna", avatar: d.avatar || ""});
        if (d.pass) Account.setPass(d.pass);
        end();
      };
      const go = n => { d.i = clamp(n, 0, STEPS.length - 1); d.msg = ""; draw(); };
      const btn = (t, fn, cls) => h("button", {cls: "btn" + (cls ? " " + cls : ""), text: t, on: {click: fn}});
      const field = (label, el) => h("label", {cls: "su-field"}, h("span", {text: label}), el);
      function draw() {
        const st = STEPS[d.i], last = d.i === STEPS.length - 1;
        const dots = h("div", {cls: "su-dots"}, STEPS.map((_, k) => h("i", {cls: k === d.i ? "on" : ""})));
        const next = () => go(d.i + 1);
        const back = d.i > 0 ? btn("Kembali", () => go(d.i - 1)) : null;
        const skip = btn("Lewati", () => { if (st === "pass") d.pass = d.pass2 = ""; next(); });
        const ok = last ? btn("Selesai", finish, "sug") : btn("Lanjut", () => next(), "sug");
        let body;
        if (st === "welcome") {
          body = [h("div", {cls: "su-logo", html: ARCH_SVG}), h("h2", {cls: "su-title", text: "Selamat datang di LinuxSHKing"}),
            h("p", {cls: "su-text", text: "Atur akun dan tampilan awal dalam beberapa langkah. Semua bisa dilewati dan diubah lagi di Pengaturan."})];
          body.push(h("div", {cls: "su-actions"}, h("button", {cls: "su-skip", text: "Lewati semua", on: {click: end}}), btn("Mulai", next, "sug")));
        } else if (st === "name") {
          const inp = h("input", {cls: "inp", type: "text", value: d.name, placeholder: "Nama akun", autocomplete: "off"});
          inp.addEventListener("input", () => { d.name = inp.value; });
          body = [h("h2", {cls: "su-title", text: "Siapa namamu?"}), h("p", {cls: "su-text", text: "Nama ini tampil di layar kunci dan pengaturan."}), field("Nama akun", inp)];
        } else if (st === "avatar") {
          const pv = h("div", {cls: "su-av"});
          const u = d.avatar && Native.has ? Native.readImage(d.avatar) : "";
          if (u) pv.append(h("img", {src: u, alt: ""})); else pv.append(h("span", {text: (d.name || "?").charAt(0).toUpperCase(), style: "font-size:32px;color:#ccc"}));
          body = [h("h2", {cls: "su-title", text: "Foto profil"}), pv,
            h("div", {style: "display:flex;justify-content:center;margin-bottom:12px"}, btn("Pilih foto", async () => {
              if (!Native.has) { Notif.push("Foto profil hanya di aplikasi Android", "", IC.photos); return; }
              const r = await Native.pickAvatar();
              if (r) { d.avatar = r.path; draw(); }
            }))];
        } else if (st === "pass") {
          const p1 = h("input", {cls: "inp", type: "password", placeholder: "Kata sandi", autocomplete: "new-password"});
          const p2 = h("input", {cls: "inp", type: "password", placeholder: "Ulangi kata sandi", autocomplete: "new-password"});
          p1.addEventListener("input", () => { d.pass = p1.value; });
          p2.addEventListener("input", () => { d.pass2 = p2.value; });
          p1.value = d.pass; p2.value = d.pass2;
          body = [h("h2", {cls: "su-title", text: "Kata sandi layar kunci"}),
            h("p", {cls: "su-text", text: "Opsional. Jika diisi, layar kunci meminta kata sandi sebelum dibuka."}),
            field("Kata sandi", p1), field("Ulangi kata sandi", p2), h("div", {cls: "su-msg", text: d.msg})];
        } else {
          const pal = h("div", {cls: "su-pal"});
          Wall.PALS.forEach((p, k) => pal.appendChild(h("button", {cls: k === d.wall ? "on" : "", type: "button",
            style: "background:linear-gradient(135deg," + rgb(p.c[0]) + "," + rgb(p.c[1]) + " 55%," + rgb(p.c[2]) + ")",
            on: {click: () => { d.wall = k; Wall.preset(k); draw(); }}})));
          body = [h("h2", {cls: "su-title", text: "Latar belakang"}), pal,
            h("div", {style: "display:flex;justify-content:center;margin-top:12px"}, btn("Dari perangkat…", async () => {
              if (await Wall.pick()) { d.wall = -2; draw(); }
            }))];
        }
        const actions = h("div", {cls: "su-actions"}, back, skip, ok);
        if (st === "pass") {
          const ok2 = btn(last ? "Selesai" : "Lanjut", () => {
            if (!Native.has) { d.pass = d.pass2 = ""; return last ? finish() : next(); }
            if (d.pass || d.pass2) {
              if (d.pass.length < 4) { d.msg = "Kata sandi minimal 4 karakter"; return draw(); }
              if (d.pass !== d.pass2) { d.msg = "Kata sandi tidak sama"; return draw(); }
            }
            next();
          }, "sug");
          actions.lastChild.replaceWith(ok2);
        }
        root.innerHTML = "";
        root.append(h("div", {cls: "su-card"}, h("div", {cls: "su-top"}, dots,
          st === "welcome" ? null : h("button", {cls: "su-skip", text: "Lewati semua", on: {click: end}})),
          body, st === "welcome" ? null : actions));
      }
      draw();
    });
  }
};

/* ---------- layar kunci: foto, nama, dan kolom kata sandi bila diatur ---------- */
const Lock = {
  build(l) {
    if (l._lk) return;
    const av = h("div", {cls: "lk-av"}), nm = h("div", {cls: "lk-name"});
    const inp = h("input", {cls: "lk-in", type: "password", placeholder: "Kata sandi", autocomplete: "off"});
    const btn = h("button", {cls: "lk-btn", type: "button", text: "Buka"});
    const form = h("div", {cls: "lk-form"}, inp, btn);
    const msg = h("div", {cls: "lk-msg"}), hint = h("div", {cls: "lk-hint"});
    l.append(h("div", {cls: "lk-wrap"}, av, nm, form, msg, hint));
    l._lk = {av, nm, form, inp, msg, hint, path: null};
    btn.addEventListener("click", e => { e.stopPropagation(); Lock.attempt(); });
    inp.addEventListener("click", e => e.stopPropagation());
    inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); Lock.attempt(); } });
  },
  render() {
    const L = $("#lock") && $("#lock")._lk;
    if (!L) return;
    L.nm.textContent = S.user.name || "";
    if (S.user.avatar !== L.path) {
      L.path = S.user.avatar;
      L.av.innerHTML = "";
      const u = Account.avatarUrl();
      if (u) L.av.append(h("img", {src: u, alt: ""}));
    }
    L.form.hidden = !S.pass;
    L.hint.textContent = S.pass ? "Masukkan kata sandi untuk membuka" : "Ketuk di mana saja untuk membuka";
  },
  tap() {
    const l = $("#lock");
    if (!S.pass) { l.hidden = true; return; }
    if (l._lk) l._lk.inp.focus();
    Native.keyboard(true);
  },
  attempt() {
    const l = $("#lock"), L = l && l._lk;
    if (!L) return;
    if (Account.check(L.inp.value)) { L.inp.value = ""; L.msg.textContent = ""; l.hidden = true; }
    else { L.msg.textContent = "Kata sandi salah"; L.inp.select(); }
  }
};

/* warna RGB 0..1 dari palet wallpaper untuk pratinjau */
function rgb(c) { return "rgb(" + c.map(v => Math.round(v * 255)).join(",") + ")"; }
