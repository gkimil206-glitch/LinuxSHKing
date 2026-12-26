"use strict";
/* ===== Berkas (ala Nautilus) ===== */
Apps.reg({
  id: "files", name: "Berkas", icon: IC.files, multi: true, w: 700, h: 410,
  mount(w, arg) {
    let path = typeof arg === "string" ? arg : FS.HOME, hist = [], hi = -1, view = "grid", sel = null;
    /* D: = penyimpanan bersama (/sdcard), dibaca langsung dari perangkat (hanya baca) */
    /* akar D: = path kanonik dari perangkat (listing memakai path ini); cadangan /sdcard di peramban */
    const DRIVE = Native.sharedRoot() || "/sdcard";
    const isDrive = p => p === DRIVE || p.indexOf(DRIVE + "/") === 0;
    const fileUrl = p => "file://" + p.split("/").map(x => encodeURIComponent(x)).join("/").replace(/^file:\/\/\//, "file:///");
    const places = [["Rumah", FS.HOME, FI.home], ["Desktop", FS.HOME + "/Desktop", FI.folder], ["Dokumen", FS.HOME + "/Dokumen", FI.folder], ["Unduhan", FS.HOME + "/Unduhan", FI.folder],
      ["Musik", FS.HOME + "/Musik", FI.folder], ["Gambar", FS.HOME + "/Gambar", FI.folder], ["Video", FS.HOME + "/Video", FI.folder], ["Sampah", FS.TRASH, FI.trash],
      ["D: (SD)", DRIVE, FI.folder]];
    const bBack = h("button", {cls: "ibtn", html: I.back, "aria-label": "Mundur"}), bFwd = h("button", {cls: "ibtn", html: I.fwd, "aria-label": "Maju"});
    const crumbs = h("div", {cls: "crumbs"});
    const bView = h("button", {cls: "ibtn", html: I.list, "aria-label": "Tampilan"}), bMenu = h("button", {cls: "ibtn", html: I.menu, "aria-label": "Menu"});
    w.hl.append(bBack, bFwd);
    w.setCenter(crumbs);
    w.hr.append(bView, bMenu);
    const side = h("div", {cls: "fm-side"});
    const view_ = h("div", {cls: "fm-view"});
    const stat = h("div", {cls: "fm-stat"});
    const root = h("div", {cls: "fm"}, side, h("div", {cls: "fm-main"}, view_, stat));
    w.body.appendChild(root);

    function drawSide() {
      side.innerHTML = "";
      places.forEach(p => side.appendChild(h("div", {cls: "pl" + (path === p[1] ? " on" : ""), html: p[2], on: {click: () => go(p[1])}}, h("span", {text: p[0]}))));
      side.appendChild(h("div", {cls: "pl imp", html: I.plus, on: {click: doImport}}, h("span", {text: "Impor dari perangkat / SD"})));
    }
    function drawCrumbs() {
      crumbs.innerHTML = "";
      const parts = path === FS.TRASH ? [["Sampah", FS.TRASH]] : [];
      if (isDrive(path)) {
        parts.push(["D:", DRIVE]);
        let acc = DRIVE;
        path.slice(DRIVE.length).split("/").filter(Boolean).forEach(x => { acc += "/" + x; parts.push([x, acc]); });
      }
      if (!parts.length) {
        let acc = "";
        const rel = path.indexOf(FS.HOME) === 0 ? path.slice(FS.HOME.length) : null;
        if (rel !== null) { parts.push(["Rumah", FS.HOME]); acc = FS.HOME; rel.split("/").filter(Boolean).forEach(s => { acc += "/" + s; parts.push([s, acc]); }); }
        else { parts.push(["/", "/"]); acc = ""; path.split("/").filter(Boolean).forEach(s => { acc += "/" + s; parts.push([s, acc]); }); }
      }
      const show = parts.slice(-2);
      if (parts.length > 2) crumbs.appendChild(h("span", {cls: "cr dim", text: "…"}));
      show.forEach((p, i) => crumbs.appendChild(h("button", {cls: "cr" + (i === show.length - 1 ? " last" : ""), text: p[0], on: {click: () => go(p[1])}})));
      w.setTitle(show[show.length - 1][0]);
    }
    function go(p, noPush) {
      if (isDrive(p)) {
        if (!Native.storage()) { Notif.push("Penyimpanan belum diizinkan", "Buka Pengaturan > Penyimpanan & Terminal", IC.files); return; }
      } else if (!FS.get(p) || FS.get(p).t !== "d") { Notif.push("Folder tidak ditemukan", FS.pretty(p), IC.files); return; }
      path = p; sel = null;
      if (!noPush) { hist = hist.slice(0, hi + 1); hist.push(p); hi = hist.length - 1; }
      render();
    }
    function render() {
      bBack.disabled = hi <= 0; bFwd.disabled = hi >= hist.length - 1;
      bView.innerHTML = view === "grid" ? I.list : I.grid;
      drawSide(); drawCrumbs();
      view_.innerHTML = "";
      if (isDrive(path)) { renderDrive(); return; }
      const items = FS.list(path) || [];
      const inTrash = path === FS.TRASH;
      if (!items.length) view_.appendChild(h("div", {cls: "fm-empty", html: inTrash ? FI.trash : FI.folder}, h("div", {text: inTrash ? "Sampah kosong" : "Folder kosong"})));
      const box = h("div", {cls: view === "grid" ? "fm-grid" : "fm-list"});
      if (view === "list") box.appendChild(h("div", {cls: "fm-it hd"}, h("span", {cls: "n", text: "Nama"}), h("span", {cls: "s", text: "Ukuran"}), h("span", {cls: "m", text: "Diubah"})));
      items.forEach(e => {
        const n = e.node, k = n.t === "d" ? "folder" : FS.kind(e.name, n.m);
        let ic = FI[k] || FI.file;
        if (k === "image" && view === "grid") ic = '<img alt="" draggable="false" src="' + FS.url(n) + '">';
        const it = h("div", {cls: (view === "grid" ? "fm-g" : "fm-it") + (sel === e.path ? " sel" : ""), html: ""});
        if (view === "grid") { it.innerHTML = '<div class="ic">' + ic + "</div>"; it.appendChild(h("span", {text: e.name})); }
        else {
          it.innerHTML = '<i class="ic">' + (FI[k] || FI.file) + "</i>";
          it.append(h("span", {cls: "n", text: e.name}), h("span", {cls: "s", text: n.t === "d" ? Object.keys(n.c).length + " item" : FS.fmtSize(FS.size(n))}),
            h("span", {cls: "m", text: n.mt ? n.mt.toLocaleDateString("id-ID", {day: "numeric", month: "short"}) + " " + pad2(n.mt.getHours()) + ":" + pad2(n.mt.getMinutes()) : ""}));
        }
        it.addEventListener("click", ev => { ev.stopPropagation(); sel = e.path; $$(".sel", view_).forEach(x => x.classList.remove("sel")); it.classList.add("sel"); if (!S.tp) openIt(e); });
        it.addEventListener("dblclick", ev => { ev.stopPropagation(); openIt(e); });
        it.addEventListener("contextmenu", ev => { ev.preventDefault(); ev.stopPropagation(); sel = e.path; $$(".sel", view_).forEach(x => x.classList.remove("sel")); it.classList.add("sel"); itemMenu(e, ev); });
        box.appendChild(it);
      });
      view_.appendChild(box);
      stat.innerHTML = "";
      stat.appendChild(h("span", {text: items.length + " item"}));
      if (inTrash && items.length) stat.appendChild(h("button", {cls: "btn", text: "Kosongkan Sampah", on: {click: emptyTrash}}));
    }
    function renderDrive() {
      const raw = Native.listDir(path);
      const list = raw ? JSON.parse(raw) : null;
      stat.innerHTML = "";
      if (list === null) {
        view_.appendChild(h("div", {cls: "fm-empty", html: FI.folder}, h("div", {text: "Izin penyimpanan belum diberikan. Buka Pengaturan > Penyimpanan & Terminal."})));
        return;
      }
      const box = h("div", {cls: view === "grid" ? "fm-grid" : "fm-list"});
      if (!list.length) view_.appendChild(h("div", {cls: "fm-empty", html: FI.folder}, h("div", {text: "Folder kosong"})));
      if (view === "list" && list.length) box.appendChild(h("div", {cls: "fm-it hd"}, h("span", {cls: "n", text: "Nama"}), h("span", {cls: "s", text: "Ukuran"}), h("span", {cls: "m", text: "Diubah"})));
      list.forEach(en => {
        const k = en.d ? "folder" : FS.kind(en.n, "");
        let ic = FI[k] || FI.file;
        if (k === "image" && view === "grid") ic = '<img alt="" draggable="false" loading="lazy" src="' + fileUrl(en.p) + '">';
        const it = h("div", {cls: (view === "grid" ? "fm-g" : "fm-it") + (sel === en.p ? " sel" : ""), html: ""});
        if (view === "grid") { it.innerHTML = '<div class="ic">' + ic + "</div>"; it.appendChild(h("span", {text: en.n})); }
        else {
          it.innerHTML = '<i class="ic">' + (FI[k] || FI.file) + "</i>";
          it.append(h("span", {cls: "n", text: en.n}), h("span", {cls: "s", text: en.d ? "" : FS.fmtSize(en.s)}),
            h("span", {cls: "m", text: en.t ? new Date(en.t).toLocaleDateString("id-ID", {day: "numeric", month: "short"}) : ""}));
        }
        it.addEventListener("click", ev => { ev.stopPropagation(); sel = en.p; $$(".sel", view_).forEach(x => x.classList.remove("sel")); it.classList.add("sel"); });
        it.addEventListener("dblclick", ev => { ev.stopPropagation(); if (en.d) go(en.p); else openDevice(en); });
        it.addEventListener("contextmenu", ev => {
          ev.preventDefault(); ev.stopPropagation();
          driveMenu(en, ev);
        });
        box.appendChild(it);
      });
      view_.appendChild(box);
      stat.appendChild(h("span", {text: list.length + " item"}));
    }
    const parentOf = p => p.slice(0, p.lastIndexOf("/")) || "/";
    function driveNames(dir) {
      const raw = Native.listDir(dir);
      const arr = raw ? JSON.parse(raw) : null;
      return new Set((arr || []).map(e => e.n));
    }
    function driveUniq(dir, name) {
      const names = driveNames(dir);
      if (!names.has(name)) return name;
      const m = name.match(/^(.*?)(\.[^.]*)?$/);
      for (let i = 2; ; i++) { const c = m[1] + " (" + i + ")" + (m[2] || ""); if (!names.has(c)) return c; }
    }
    function driveDone(err, title) {
      if (err) Notif.push(title, err, IC.files);
      render();
    }
    function driveMenu(en, ev) {
      const dir = parentOf(en.p);
      Menu.show([
        {t: "Buka", i: I.open, fn: () => { if (en.d) go(en.p); else openDevice(en); }},
        ...(en.d ? [] : [{t: "Pratinjau", i: I.image, fn: () => previewDrive(en)}]),
        {t: "Ganti Nama…", i: I.edit, fn: async () => {
          const n = await Dialog.prompt("Ganti Nama", null, en.n, "Ganti");
          if (!n || n === en.n) return;
          driveDone(Native.fsOp("rename", en.p, dir + "/" + n), "Ganti nama gagal");
        }},
        {t: "Salin", i: I.copy, fn: () => {
          const copyName = driveUniq(dir, en.n.replace(/(\.[^.]*)?$/, " (salinan)$1"));
          driveDone(Native.fsOp("copy", en.p, dir + "/" + copyName), "Salin gagal");
        }},
        {t: "Salin alamat", i: I.copy, fn: () => Native.copy(en.p)},
        "-",
        {t: "Hapus", i: I.trash, fn: async () => {
          if (!(await Dialog.confirm("Hapus permanen?", en.n, "Hapus", true))) return;
          driveDone(Native.fsOp("delete", en.p, ""), "Hapus gagal");
        }}
      ], ev.clientX, ev.clientY);
    }
    /* berkas perangkat dibuka di aplikasi yang sesuai: disalin dulu ke memori LinuxSHKing (tidak disimpan ke cache) */
    function openDevice(en) {
      const k = FS.kind(en.n, "");
      if (k === "file") { previewDrive(en); return; }
      const b64 = Native.readShared(en.p);
      if (!b64) { Notif.push("Berkas tidak dapat dibuka", "Izin penyimpanan belum aktif, atau berkas lebih dari 32 MB", IC.files); return; }
      const bin = atob(b64), u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const mime = FS.mimeOf(en.n), dir = FS.HOME + "/Unduhan", name = FS.uniq(dir, en.n);
      FS.write(dir + "/" + name, new Blob([u8], {type: mime}), mime);
      Shell.openPath(dir + "/" + name);
    }
    function previewDrive(en) {
      const k = FS.kind(en.n, "");
      const src = fileUrl(en.p);
      let el = null;
      if (k === "image") el = h("img", {cls: "dv-media", alt: en.n, src});
      else if (k === "video" || k === "audio") el = h("video", {cls: "dv-media", src, controls: "", playsinline: "", preload: "metadata"});
      const note = h("div", {cls: "fm-empty"}, h("div", {text: el ? "" : "Pratinjau untuk jenis berkas ini belum tersedia."}));
      const body = el || note;
      if (el) el.addEventListener("error", () => { body.replaceWith(h("div", {cls: "fm-empty"}, h("div", {text: "Berkas tidak bisa dimuat."}))); });
      view_.innerHTML = "";
      view_.appendChild(h("div", {cls: "dv"}, h("div", {cls: "dv-bar"}, h("button", {cls: "btn", text: "Kembali", on: {click: () => render()}}), h("span", {text: en.n})), body));
    }
    function openIt(e) {
      if (path === FS.TRASH) return;
      if (e.node.t === "d") go(e.path); else Shell.openPath(e.path);
    }
    async function emptyTrash() {
      if (!(await Dialog.confirm("Kosongkan Sampah?", "Semua item akan dihapus permanen.", "Kosongkan", true))) return;
      FS.get(FS.TRASH).c = {};
      render();
    }
    function itemMenu(e, ev) {
      if (path === FS.TRASH) {
        Menu.show([{t: "Pulihkan", fn: () => { FS.restore(e.name); render(); }}, {t: "Hapus Permanen", i: I.trash, fn: async () => { if (await Dialog.confirm("Hapus permanen?", e.name, "Hapus", true)) { FS.rm(e.path); render(); } }}], ev.clientX, ev.clientY);
        return;
      }
      const k = e.node.t === "d" ? "d" : FS.kind(e.name, e.node.m);
      const it = [{t: "Buka", i: I.open, fn: () => openIt(e)}];
      if (k === "image") it.push({t: "Jadikan Wallpaper", i: I.wall, fn: async () => { const b = e.node.b || new Blob([e.node.d || ""], {type: e.node.m}); Wall.fromFile(new File([b], e.name, {type: e.node.m})); }});
      it.push({t: "Ganti Nama…", i: I.edit, fn: async () => {
        const n = await Dialog.prompt("Ganti Nama", null, e.name, "Ganti");
        if (n && n !== e.name) { if (FS.get(FS.dirname(e.path) + "/" + n)) Notif.push("Nama sudah dipakai", n, IC.files); else { FS.mv(e.path, FS.dirname(e.path) + "/" + n); render(); Shell.drawIcons(); } }
      }}, {t: "Salin", i: I.copy, fn: () => { const d = FS.dirname(e.path), n = FS.uniq(d, e.name.replace(/(\.[^.]*)?$/, " (salinan)$1")); FS.cp(e.path, d + "/" + n); render(); }},
      "-", {t: "Pindahkan ke Sampah", i: I.trash, fn: () => { FS.trash(e.path); render(); Shell.drawIcons(); }});
      Menu.show(it, ev.clientX, ev.clientY);
    }
    async function newFolder() {
      const n = await Dialog.prompt("Folder Baru", "Nama folder", "Folder tanpa nama", "Buat");
      if (!n) return;
      if (isDrive(path)) { driveDone(Native.fsOp("mkdir", path + "/" + n, ""), "Tidak dapat membuat folder"); return; }
      if (!FS.mkdir(path + "/" + n)) Notif.push("Tidak dapat membuat folder", n, IC.files);
      render(); Shell.drawIcons();
    }
    function newFile() {
      if (isDrive(path)) { driveDone(Native.fsOp("touch", path + "/" + driveUniq(path, "Dokumen baru.txt"), ""), "Tidak dapat membuat berkas"); return; }
      FS.write(path + "/" + FS.uniq(path, "Dokumen baru.txt"), ""); render(); Shell.drawIcons();
    }
    async function doImport() {
      if (isDrive(path)) { Notif.push("Impor belum didukung di D:", "Buka Rumah atau Dokumen lalu impor ke sana", IC.files); return; }
      const fs = await Pick.files("*/*", true);
      if (!fs.length) return;
      const dest = path === FS.TRASH ? FS.HOME + "/Unduhan" : path;
      fs.forEach(f => FS.write(dest + "/" + FS.uniq(dest, f.name), f, f.type || FS.mimeOf(f.name)));
      Notif.push("Impor selesai", fs.length + " berkas ke " + FS.pretty(dest), IC.files);
      if (path === FS.TRASH) go(dest); else render();
      Shell.drawIcons();
    }
    view_.addEventListener("click", () => { sel = null; $$(".sel", view_).forEach(x => x.classList.remove("sel")); });
    view_.addEventListener("contextmenu", ev => {
      ev.preventDefault();
      if (path === FS.TRASH) { Menu.show([{t: "Kosongkan Sampah", i: I.trash, fn: emptyTrash}], ev.clientX, ev.clientY); return; }
      const items = [{t: "Folder Baru", i: I.folderPlus, fn: newFolder}, {t: "Dokumen Baru", i: I.doc, fn: newFile}];
      if (!isDrive(path)) items.push("-", {t: "Impor dari Perangkat…", i: I.plus, fn: doImport});
      Menu.show(items, ev.clientX, ev.clientY);
    });
    bBack.addEventListener("click", () => { if (hi > 0) { hi--; go(hist[hi], true); } });
    bFwd.addEventListener("click", () => { if (hi < hist.length - 1) { hi++; go(hist[hi], true); } });
    bView.addEventListener("click", () => { view = view === "grid" ? "list" : "grid"; render(); });
    bMenu.addEventListener("click", e => { const r = bMenu.getBoundingClientRect(); Menu.show([{t: "Folder Baru", i: I.folderPlus, fn: newFolder}, {t: "Dokumen Baru", i: I.doc, fn: newFile}, {t: "Impor dari Perangkat…", i: I.plus, fn: doImport}, "-", {t: "Naik satu tingkat", i: I.up, fn: () => go(FS.dirname(path))}], r.left - 130, r.bottom + 4); });
    const ro = new ResizeObserver(() => root.classList.toggle("narrow", w.el.offsetWidth < 500));
    ro.observe(w.el);
    go(path);
    return {open(p) { if (typeof p === "string") go(p); }, destroy() { ro.disconnect(); }};
  }
});

/* ===== Editor Teks ===== */
Apps.reg({
  id: "editor", name: "Editor Teks", icon: IC.editor, multi: true, w: 620, h: 390,
  mount(w, arg) {
    let path = null, name = "Tanpa judul", dirty = false;
    const ta = h("textarea", {cls: "ed", spellcheck: "false", placeholder: "Tulis sesuatu…"});
    const stat = h("div", {cls: "ed-stat"});
    const bOpen = h("button", {cls: "btn", html: I.open, "aria-label": "Buka"}, h("span", {text: "Buka"}));
    const bNew = h("button", {cls: "ibtn", html: I.plus, "aria-label": "Baru"});
    const bSave = h("button", {cls: "btn sug", html: I.save}, h("span", {text: "Simpan"}));
    w.hl.append(bNew, bOpen);
    w.hr.append(bSave);
    w.body.append(h("div", {cls: "ed-wrap"}, ta, stat));
    const title = () => w.setTitle((dirty ? "• " : "") + name);
    function upd() {
      const v = ta.value, p = ta.selectionStart, pre = v.slice(0, p).split("\n");
      stat.textContent = "Baris " + pre.length + ", Kolom " + (pre[pre.length - 1].length + 1) + "   •   " + v.length + " karakter" + (path ? "   •   " + FS.pretty(path) : "");
    }
    function load(p) {
      const n = FS.get(p);
      if (!n || n.t !== "f") return;
      FS.readText(n).then(t => { ta.value = t; path = p; name = FS.basename(p); dirty = false; title(); upd(); });
    }
    function setText(t, nm) { ta.value = t; path = null; name = nm || "Tanpa judul"; dirty = false; title(); upd(); }
    async function save(as) {
      let p = path;
      if (!p || as) {
        const v = await Dialog.prompt("Simpan berkas", "Lokasi dan nama berkas", FS.pretty(path || FS.HOME + "/Dokumen/" + (name.indexOf(".") > 0 ? name : name + ".txt")), "Simpan");
        if (!v) return false;
        p = FS.norm(v);
        FS.mkdir(FS.dirname(p), true);
      }
      if (!FS.write(p, ta.value, FS.mimeOf(p))) { Notif.push("Gagal menyimpan", FS.pretty(p), IC.editor); return false; }
      path = p; name = FS.basename(p); dirty = false; title(); upd();
      Notif.push("Tersimpan", FS.pretty(p), IC.editor);
      Shell.drawIcons();
      return true;
    }
    ta.addEventListener("input", () => { dirty = true; title(); upd(); });
    ["keyup", "click", "select"].forEach(ev => ta.addEventListener(ev, upd));
    ta.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); save(); } });
    bSave.addEventListener("click", () => save());
    bNew.addEventListener("click", () => WM.open("editor", {text: ""}));
    bOpen.addEventListener("click", () => {
      const r = bOpen.getBoundingClientRect();
      Menu.show([
        {t: "Dari Dokumen LinuxSHKing…", i: I.doc, fn: async () => {
          const all = [];
          const walk = d => (FS.list(d) || []).forEach(e => { if (e.path === FS.TRASH) return; if (e.node.t === "d") walk(e.path); else if (FS.kind(e.name, e.node.m) === "text") all.push(e.path); });
          walk(FS.HOME);
          if (!all.length) { Notif.push("Tidak ada berkas teks", "", IC.editor); return; }
          const i = await Dialog.choose("Buka berkas", all.map(FS.pretty));
          if (i >= 0) load(all[i]);
        }},
        {t: "Dari perangkat…", i: I.plus, fn: async () => {
          const fs = await Pick.files("text/*,.txt,.md,.json,.csv,.log,.js,.html,.css,.xml,.py,.java,.sh", false);
          if (fs[0]) { const t = await fs[0].text(); setText(t, fs[0].name); }
        }}
      ], r.left, r.bottom + 4);
    });
    w.guard = async () => {
      if (!dirty) return true;
      const r = await Dialog.open("Simpan perubahan?", "“" + name + "” belum disimpan.", null, [{t: "Batal", v: () => 0}, {t: "Buang", cls: "dng", v: () => 1}, {t: "Simpan", cls: "sug", v: () => 2}]);
      if (r === 1) return true;
      if (r === 2) return save();
      return false;
    };
    if (arg && arg.path) load(arg.path); else if (arg && typeof arg.text === "string") setText(arg.text, arg.name);
    title(); upd();
    return {open(a) { if (a && a.path) load(a.path); }, focus() {}};
  }
});

/* ===== Terminal ===== */
/* Emulator terminal kecil: keluaran dari shell masuk sebagai ALIRAN karakter (bukan per potongan = satu baris),
   jadi nama berkas yang terbelah di antara dua pembacaan tetap utuh. Mengerti \n \r \b \t, warna ANSI (SGR 16/256/RGB),
   hapus baris (K), hapus layar (J) dan pindah kolom; urutan escape lain dibuang. */
const TermVT = {
  PAL: ["#2e3436", "#cc0000", "#4e9a06", "#c4a000", "#3465a4", "#75507b", "#06989a", "#d3d7cf",
    "#555753", "#ef2929", "#8ae234", "#fce94f", "#729fcf", "#ad7fa8", "#34e2e2", "#eeeeec"],
  c256(n) {
    n = n | 0;
    if (n < 0 || n > 255) return "";
    if (n < 16) return this.PAL[n];
    if (n >= 232) { const g = 8 + (n - 232) * 10; return "rgb(" + g + "," + g + "," + g + ")"; }
    n -= 16;
    const lv = v => (v ? 55 + v * 40 : 0);
    return "rgb(" + lv(Math.floor(n / 36)) + "," + lv(Math.floor(n / 6) % 6) + "," + lv(n % 6) + ")";
  },
  /* ANSI -> HTML satu baris (untuk prompt) */
  html(str) {
    const d = document.createElement("div"), v = TermVT.make(d, 10);
    v.write(String(str));
    return d.lastChild ? d.lastChild.innerHTML : "";
  },
  make(box, max) {
    const PAL = this.PAL, self = this, MAXROWS = max || 2500;
    const cache = Object.create(null);
    const mk = f => { const k = f.fg + "|" + f.bg + "|" + f.b + f.d + f.u + f.i; return cache[k] || (cache[k] = Object.assign({}, f)); };
    const NS = mk({fg: "", bg: "", b: 0, d: 0, u: 0, i: 0});
    let st = NS, chars = [], styles = [], col = 0, hold = "", rows = 0;
    const live = h("div", {cls: "tl"});
    box.appendChild(live);
    let frag = null;

    function span(s, text) {
      if (s === NS || (!s.fg && !s.bg && !s.b && !s.d && !s.u && !s.i)) return esc(text);
      let fg = s.fg, bg = s.bg;
      if (s.b && fg) { const k = PAL.indexOf(fg); if (k >= 0 && k < 8) fg = PAL[k + 8]; }
      if (s.i) { const t = fg || "#eeeeec"; fg = bg || "#300a24"; bg = t; }
      let css = (fg ? "color:" + fg + ";" : "") + (bg ? "background:" + bg + ";" : "");
      if (s.b) css += "font-weight:700;";
      if (s.d) css += "opacity:.62;";
      if (s.u) css += "text-decoration:underline;";
      return '<span style="' + css + '">' + esc(text) + "</span>";
    }
    function lineHtml() {
      let o = "", run = "", rs = null;
      for (let k = 0; k < chars.length; k++) {
        const c = chars[k] === undefined ? " " : chars[k], sy = styles[k] || NS;
        if (sy !== rs) { if (run) o += span(rs, run); run = ""; rs = sy; }
        run += c;
      }
      if (run) o += span(rs, run);
      return o;
    }
    function newline() {
      const d = h("div", {cls: "tl"});
      d.innerHTML = lineHtml();
      if (!frag) frag = document.createDocumentFragment();
      frag.appendChild(d);
      rows++;
      chars = []; styles = []; col = 0;
    }
    function put(c) {
      if (col > chars.length) { for (let k = chars.length; k < col; k++) { chars[k] = " "; styles[k] = NS; } }
      chars[col] = c; styles[col] = st; col++;
    }
    function clearAll() {
      frag = null; rows = 0; chars = []; styles = []; col = 0;
      while (box.firstChild && box.firstChild !== live) box.removeChild(box.firstChild);
    }
    function sgr(p) {
      if (!p.length) p = [0];
      let f = {fg: st.fg, bg: st.bg, b: st.b, d: st.d, u: st.u, i: st.i};
      for (let k = 0; k < p.length; k++) {
        const v = isNaN(p[k]) ? 0 : p[k];
        if (v === 0) f = {fg: "", bg: "", b: 0, d: 0, u: 0, i: 0};
        else if (v === 1) f.b = 1; else if (v === 2) f.d = 1; else if (v === 4) f.u = 1; else if (v === 7) f.i = 1;
        else if (v === 22) { f.b = 0; f.d = 0; } else if (v === 24) f.u = 0; else if (v === 27) f.i = 0;
        else if (v >= 30 && v <= 37) f.fg = PAL[v - 30];
        else if (v >= 90 && v <= 97) f.fg = PAL[v - 90 + 8];
        else if (v >= 40 && v <= 47) f.bg = PAL[v - 40];
        else if (v >= 100 && v <= 107) f.bg = PAL[v - 100 + 8];
        else if (v === 39) f.fg = ""; else if (v === 49) f.bg = "";
        else if (v === 38 || v === 48) {
          const t = v === 38 ? "fg" : "bg";
          if (p[k + 1] === 5) { f[t] = self.c256(p[k + 2]); k += 2; }
          else if (p[k + 1] === 2) { f[t] = "rgb(" + (p[k + 2] | 0) + "," + (p[k + 3] | 0) + "," + (p[k + 4] | 0) + ")"; k += 4; }
        }
      }
      st = mk(f);
    }
    function csi(params, fin) {
      const p = params.replace(/^[?>=!]/, "").split(";").map(x => (x === "" ? NaN : +x));
      const n1 = isNaN(p[0]) || p[0] < 1 ? 1 : p[0];
      switch (fin) {
        case "m": sgr(p); break;
        case "K": {
          const m = isNaN(p[0]) ? 0 : p[0];
          if (m === 0) { chars.length = Math.min(chars.length, col); styles.length = chars.length; }
          else if (m === 1) { for (let k = 0; k < col && k < chars.length; k++) chars[k] = " "; }
          else { chars = []; styles = []; }
          break;
        }
        case "J": { const m = isNaN(p[0]) ? 0 : p[0]; if (m === 2 || m === 3) clearAll(); break; }
        case "H": case "f": col = isNaN(p[1]) || p[1] < 1 ? 0 : p[1] - 1; break;
        case "C": col += n1; break;
        case "D": col = Math.max(0, col - n1); break;
        case "G": col = n1 - 1; break;
        case "P": chars.splice(col, n1); styles.splice(col, n1); break;
        case "X": for (let k = col; k < col + n1 && k < chars.length; k++) chars[k] = " "; break;
        default: break;
      }
    }
    function write(str) {
      str = hold + String(str); hold = "";
      const n = str.length;
      let i = 0;
      while (i < n) {
        const code = str.charCodeAt(i);
        if (code === 27) {
          if (i + 1 >= n) { hold = str.slice(i); break; }
          const c1 = str[i + 1];
          if (c1 === "[") {
            let j = i + 2;
            while (j < n && str.charCodeAt(j) >= 0x30 && str.charCodeAt(j) <= 0x3f) j++;
            while (j < n && str.charCodeAt(j) >= 0x20 && str.charCodeAt(j) <= 0x2f) j++;
            if (j >= n) { if (n - i < 48) { hold = str.slice(i); break; } i++; continue; }
            csi(str.slice(i + 2, j).replace(/[ -\/]+$/, ""), str[j]);
            i = j + 1; continue;
          }
          if (c1 === "]") {
            let j = i + 2, end = -1;
            while (j < n) {
              if (str.charCodeAt(j) === 7) { end = j + 1; break; }
              if (str.charCodeAt(j) === 27 && str[j + 1] === "\\") { end = j + 2; break; }
              j++;
            }
            if (end < 0) { if (n - i < 300) { hold = str.slice(i); break; } i++; continue; }
            i = end; continue;
          }
          if (c1 === "(" || c1 === ")" || c1 === "#" || c1 === "%") { if (i + 2 >= n) { hold = str.slice(i); break; } i += 3; continue; }
          i += 2; continue;
        }
        if (code === 10) { newline(); i++; continue; }
        if (code === 13) { col = 0; i++; continue; }
        if (code === 8) { if (col > 0) col--; i++; continue; }
        if (code === 9) { const t = (col + 8) & ~7; while (col < t) put(" "); i++; continue; }
        if (code < 32 || code === 127) { i++; continue; }
        if (code >= 0xd800 && code <= 0xdbff) {
          if (i + 1 >= n) { hold = str.slice(i); break; }
          put(str.slice(i, i + 2)); i += 2; continue;
        }
        put(str[i]); i++;
      }
      flush2();
    }
    /* tulis baris-baris baru yang selesai dan perbarui baris yang sedang tumbuh (sekali per write) */
    function flush2() {
      if (frag) { box.insertBefore(frag, live); frag = null; }
      live.innerHTML = lineHtml();
      while (rows > MAXROWS && box.firstChild && box.firstChild !== live) { box.removeChild(box.firstChild); rows--; }
    }
    return {
      write,
      partial() { return chars.length > 0; },
      /* akhiri baris yang belum selesai agar teks berikutnya mulai di baris baru */
      flush() { if (chars.length) { newline(); flush2(); } },
      clear() { clearAll(); flush2(); },
      reset() { st = NS; hold = ""; }
    };
  }
};

Apps.reg({
  id: "terminal", name: "Terminal", icon: IC.terminal, multi: true, w: 640, h: 360,
  mount(w, arg) {
    let cwd = FS.HOME, hist = [], hp = 0;
    /* shell asli perangkat (sh) bila berjalan di aplikasi Android; mode virtual hanya untuk peramban */
    let real = Native.shOK();
    let rcwd = "";
    const dataDir = Native.dataDir() || "";
    let sid = "", shReady = false, pend = null, sacc = "", running = false, bins = null;
    const VIRT = ["help", "clear", "apps", "open", "history", "exit", "neofetch", "cal", "sudo", "apt"];
    const shq = x => "'" + String(x).replace(/'/g, "'\\''") + "'";
    const started = Date.now();
    const out = h("div", {cls: "tout txt"}), inp = h("input", {cls: "tin", type: "text", autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: "false", "aria-label": "Perintah"});
    const ps = h("span", {cls: "ps"});
    const line = h("div", {cls: "tline"}, ps, inp);
    const probe = h("span", {cls: "tprobe", text: "MMMMMMMMMMMMMMMMMMMM"});
    const wrap = h("div", {cls: "term"}, out, line, probe);
    const vt = TermVT.make(out);
    const key = (t, fn) => h("button", {cls: "ibtn tk", text: t, on: {click: fn}});
    const bMode = h("button", {cls: "ibtn tk", text: real ? "Ulang" : "Virtual", "aria-label": "Mulai ulang shell",
      "data-tip": real ? "Mulai ulang shell" : "Mode virtual (peramban)", on: {click: () => {
        if (!real) { print("Mode virtual hanya tersedia di peramban."); return; }
        shRestart();
        print("Shell dimulai ulang di " + (rcwd || dataDir));
      }}});
    w.hr.append(key("⇥", () => { complete(); inp.focus(); }), key("↑", () => histMove(-1)), key("↓", () => histMove(1)), key("^C", () => interrupt()), bMode);
    w.body.appendChild(wrap);
    /* warna ANSI: \x1b[..m */
    const CODE = {g: "1;32", b: "1;34", o: "38;2;252;175;62", r: "91", d: "90"};
    const col = (c, s) => "\x1b[" + CODE[c] + "m" + s + "\x1b[0m";
    const strip = s => String(s).replace(/\x1b\[[0-9;]*m/g, "");
    const scroll = () => { wrap.scrollTop = wrap.scrollHeight; };
    function print(s) { vt.flush(); vt.write(String(s) + "\n"); scroll(); }
    const psAnsi = () => col("g", "pengguna@linuxshking") + ":" + col("b", real ? (rcwd || "~") : FS.pretty(cwd)) + "$ ";
    function prompt() { ps.innerHTML = TermVT.html(psAnsi()); }
    const P = p => FS.norm(p, cwd);
    /* lebar/tinggi terminal dalam karakter: dikirim ke program lewat COLUMNS dan LINES */
    function cols() {
      const cw = probe.getBoundingClientRect().width / 20;
      const avail = out.clientWidth || (wrap.clientWidth - 20);
      return Math.max(20, Math.floor(avail / (cw || 8)));
    }
    function rowsN() {
      const lh = parseFloat(getComputedStyle(out).lineHeight) || 19;
      return Math.max(5, Math.floor(wrap.clientHeight / lh));
    }

    function tok(s) {
      const r = []; let c = "", q = null, any = false;
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (q) { if (ch === q) q = null; else c += ch; }
        else if (ch === '"' || ch === "'") { q = ch; any = true; }
        else if (/\s/.test(ch)) { if (c || any) { r.push(c); c = ""; any = false; } }
        else if (ch === ">") { if (c || any) { r.push(c); c = ""; any = false; } if (s[i + 1] === ">") { r.push(">>"); i++; } else r.push(">"); }
        else c += ch;
      }
      if (c || any) r.push(c);
      return r;
    }
    const CMD = {
      help() { return real
        ? "Shell asli: semua perintah berjalan apa adanya (cd, ls, cat, pipa, variabel, dll.).\nDirektori awal: folder aplikasi. Penyimpanan bersama: cd /sdcard atau cd /sdcard/.LinuxSHKing.\nTab melengkapi nama, ^C menghentikan perintah, saat program menunggu masukan ketik lalu Enter.\nPerintah khusus LinuxSHKing: help clear apps open history exit."
        : "Perintah: help clear echo pwd cd ls cat mkdir touch rm mv cp date cal whoami hostname uname uptime free df neofetch history open apps system exit\nGunakan system <perintah> untuk menjalankan utilitas Android tanpa root.\nGunakan > atau >> untuk mengarahkan keluaran ke berkas virtual. Tab melengkapi nama."; },
      clear() { vt.clear(); return ""; },
      echo(a) { return a.join(" "); },
      pwd() { return real ? rcwd : cwd; },
      cd(a) { const p = a[0] ? P(a[0]) : FS.HOME, n = FS.get(p); if (!n) return "cd: " + a[0] + ": Berkas atau direktori tidak ada"; if (n.t !== "d") return "cd: " + a[0] + ": Bukan direktori"; cwd = p; return ""; },
      ls(a) {
        const fl = a.filter(x => x[0] === "-").join(""), tg = a.find(x => x[0] !== "-"), p = tg ? P(tg) : cwd, n = FS.get(p);
        if (!n) return "ls: tidak dapat mengakses '" + tg + "': Berkas atau direktori tidak ada";
        if (n.t === "f") return FS.basename(p);
        let l = FS.list(p);
        if (fl.indexOf("a") < 0) l = l.filter(e => e.name[0] !== ".");
        if (fl.indexOf("l") >= 0) return l.map(e => (e.node.t === "d" ? "drwxr-xr-x" : "-rw-r--r--") + " pengguna " + String(FS.size(e.node)).padStart(8) + " " + (e.node.mt ? e.node.mt.toLocaleDateString("id-ID", {day: "2-digit", month: "short"}) : "") + " " + (e.node.t === "d" ? col("b", e.name) : e.name)).join("\n");
        return l.map(e => e.node.t === "d" ? col("b", e.name) : e.name).join("  ");
      },
      cat(a) { if (!a.length) return ""; return a.map(f => { const n = FS.get(P(f)); if (!n) return "cat: " + f + ": Berkas tidak ada"; if (n.t === "d") return "cat: " + f + ": Adalah sebuah direktori"; return n.d !== undefined ? n.d.replace(/\n$/, "") : "(berkas biner)"; }).join("\n"); },
      mkdir(a) { return a.map(f => FS.mkdir(P(f)) ? "" : "mkdir: tidak dapat membuat direktori '" + f + "'").filter(Boolean).join("\n"); },
      touch(a) { a.forEach(f => { if (!FS.get(P(f))) FS.write(P(f), ""); }); return ""; },
      rm(a) { const rec = a.some(x => x === "-r" || x === "-rf"); return a.filter(x => x[0] !== "-").map(f => { const n = FS.get(P(f)); if (!n) return "rm: tidak dapat menghapus '" + f + "': Berkas tidak ada"; if (n.t === "d" && !rec) return "rm: tidak dapat menghapus '" + f + "': Adalah sebuah direktori"; FS.rm(P(f)); return ""; }).filter(Boolean).join("\n"); },
      mv(a) { return a.length < 2 ? "mv: operand hilang" : FS.mv(P(a[0]), P(a[1])) ? "" : "mv: gagal memindahkan '" + a[0] + "'"; },
      cp(a) { return a.length < 2 ? "cp: operand hilang" : FS.cp(P(a[0]), P(a[1])) ? "" : "cp: gagal menyalin '" + a[0] + "'"; },
      date() { return new Date().toLocaleString("id-ID", {weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit"}); },
      cal() {
        const d = new Date(), y = d.getFullYear(), m = d.getMonth(), first = new Date(y, m, 1).getDay(), dim = new Date(y, m + 1, 0).getDate();
        let s = (Shell.MON[m] + " " + y).padStart(14 + Math.floor((Shell.MON[m] + " " + y).length / 2) - 7) + "\nMg Sn Sl Rb Km Jm Sb\n" + "   ".repeat(first);
        for (let i = 1; i <= dim; i++) { s += (i === d.getDate() ? col("o", String(i).padStart(2)) : String(i).padStart(2)) + ((first + i) % 7 === 0 ? "\n" : " "); }
        return s;
      },
      whoami() { return "pengguna"; },
      hostname() { return "linuxshking"; },
      uname(a) { return a.indexOf("-a") >= 0 ? "Linux linuxshking 6.x-droid #1 SMP WebView " + navigator.platform + " GNU/Linux" : "Linux"; },
      uptime() { const s = Math.floor((Date.now() - started) / 1000); return " naik " + Math.floor(s / 60) + " menit, " + (s % 60) + " detik; 1 pengguna"; },
      free() { const m = performance.memory; return m ? "          total     terpakai\nHeap JS  " + (m.jsHeapSizeLimit / 1048576).toFixed(0).padStart(7) + " MB " + (m.usedJSHeapSize / 1048576).toFixed(1).padStart(7) + " MB" : "free: data memori tidak tersedia"; },
      df() { return "Filesystem  Dipakai  Titik mount\nmemfs       " + FS.fmtSize(FS.size(FS.root)).padStart(8) + "  /"; },
      history() { return hist.map((c, i) => String(i + 1).padStart(4) + "  " + c).join("\n"); },
      open(a) { if (!a[0]) return "open: sebutkan berkas atau aplikasi"; const id = Object.keys(Apps.map).find(k => k === a[0] || Apps.map[k].name.toLowerCase() === a[0].toLowerCase()); if (id) { WM.open(id); return ""; } if (!FS.get(P(a[0]))) return "open: " + a[0] + ": tidak ditemukan"; Shell.openPath(P(a[0])); return ""; },
      apps() { return Apps.order.map(id => id.padEnd(10) + Apps.map[id].name).join("\n"); },
      system(a) { return a.length ? Native.exec(a.join(" ")) : "Gunakan: system <perintah>"; },
      exit() { if (real && sid) Native.shStop(sid); setTimeout(() => w.close(), 0); return ""; },
      sudo() { return "pengguna tidak ada dalam berkas sudoers. Insiden ini akan dilaporkan. (bercanda)"; },
      apt() { return "E: Tidak ada akses jaringan di LinuxSHKing."; },
      neofetch() {
        const art = ["   .-==-.   ", "  /  ()  \\  ", " |  \\__/  | ", "  \\  /\\  /  ", "   '-..-'   "];
        const inf = [col("g", "pengguna") + "@" + col("g", "linuxshking"), "-----------------", col("o", "OS") + ": LinuxSHKing 2.5 (gaya Ubuntu)", col("o", "Host") + ": " + navigator.platform, col("o", "Layar") + ": " + innerWidth + "x" + innerHeight + " @" + devicePixelRatio + "x", col("o", "Shell") + ": dsh 1.0", col("o", "WM") + ": WebView WM", col("o", "Berkas") + ": " + FS.fmtSize(FS.size(FS.root))];
        return inf.map((l, i) => col("o", art[i] || "            ") + "  " + l).join("\n");
      }
    };
    const NAMES = Object.keys(CMD);

    /* Shell asli: tiap jendela Terminal punya satu proses sh (state cd dan variabel tetap).
       Keluaran dikirim langsung dari Java lewat window.__shOut. Perintah dibungkus { ...; } dan diikuti penanda
       berisi kode keluar dan direktori aktif, sehingga prompt selalu sesuai. Penanda ikut dalam SATU kelompok
       perintah supaya program yang membaca stdin (cat, read) tidak memakannya. */
    const SEN = "@@DDEND@@";
    function feed(s) {
      sacc += s;
      for (;;) {
        const i = sacc.indexOf(SEN);
        if (i < 0) {
          /* tahan hanya ekor yang mungkin awal penanda; sisanya langsung ditampilkan */
          let keep = 0;
          for (let k = Math.min(SEN.length - 1, sacc.length); k > 0; k--) { if (sacc.endsWith(SEN.slice(0, k))) { keep = k; break; } }
          const cut = sacc.length - keep;
          if (cut > 0) { vt.write(sacc.slice(0, cut)); sacc = sacc.slice(cut); scroll(); }
          return;
        }
        if (i) vt.write(sacc.slice(0, i));
        const j = sacc.indexOf("@@", i + SEN.length);
        if (j < 0) { sacc = sacc.slice(i); return; }
        const body = sacc.slice(i + SEN.length, j), k = body.indexOf(":");
        sacc = sacc.slice(j + 2);
        const code = +body.slice(0, k);
        rcwd = body.slice(k + 1) || rcwd;
        const done = pend; pend = null;
        vt.flush();
        if (code && done) print("[keluar dengan kode " + code + "]");
        scroll();
        if (done) done(code);
      }
    }
    function shStart(dir) {
      const id = "t" + (++Native.seq) + "_" + Date.now().toString(36);
      sid = id; sacc = ""; shReady = false;
      Native.sinks[id] = {
        out: s => { if (sid === id) feed(s); },
        exit: code => {
          if (sid !== id) return;
          shReady = false;
          if (pend) { const d = pend; pend = null; vt.flush(); print("[shell berhenti, kode " + code + "]"); d(code); }
        }
      };
      shReady = Native.shStart(id, dir || rcwd || dataDir);
      if (shReady) {
        /* ls di terminal asli menampilkan kolom berwarna; di sini pipa, jadi opsinya diminta eksplisit bila shell mendukung */
        Native.shWrite(id, "__LSF=; if ls -C --color=always / >/dev/null 2>&1; then __LSF='-C --color=always'; elif ls -C / >/dev/null 2>&1; then __LSF=-C; fi");
      }
      return shReady;
    }
    /* mulai ulang shell di folder yang sama */
    function shRestart() { const old = sid; if (old) Native.shStop(old); shStart(rcwd || dataDir); }
    function interrupt() {
      vt.flush(); print("^C"); inp.value = "";
      if (real && pend) { const d = pend; pend = null; shRestart(); d(130); }
    }
    /* "ls ..." sederhana (tanpa pipa/pengalihan) dijalankan dengan kolom dan warna seperti terminal asli */
    function expand(t) {
      if (/^ls(\s|$)/.test(t) && !/[|&;<>`$()]/.test(t)) return "ls $__LSF" + t.slice(2);
      return t;
    }
    function runReal(l) {
      const t = l.trim();
      if (!t) return Promise.resolve(0);
      if (!shReady && !shStart(rcwd || dataDir)) { print("Shell Android tidak tersedia."); return Promise.resolve(-1); }
      return new Promise(res => {
        pend = res;
        Native.shWrite(sid, "{ COLUMNS=" + cols() + " LINES=" + rowsN() + "; export COLUMNS LINES; " + expand(t) + "\n}; printf '@@DDEND@@%s:%s@@' \"$?\" \"$PWD\"");
      });
    }
    async function run(l) {
      const first = l.trim().split(/\s+/)[0];
      if (real && VIRT.indexOf(first) < 0) return runReal(l);
      let t = tok(l);
      if (!t.length) return;
      let redir = null, mode = ">";
      const ri = t.findIndex(x => x === ">" || x === ">>");
      if (ri >= 0) { mode = t[ri]; redir = t[ri + 1]; t = t.slice(0, ri); }
      const c = t.shift();
      let res = Object.prototype.hasOwnProperty.call(CMD, c) ? CMD[c](t) : c + ": perintah tidak ditemukan";
      res = await res;
      if (res && typeof res === "object" && Object.prototype.hasOwnProperty.call(res, "output")) {
        res = res.output + (res.code ? "\n[keluar dengan kode " + res.code + "]" : "");
      }
      if (typeof res !== "string") res = "";
      if (redir) {
        const p = P(redir), old = FS.get(p), txt = strip(res) + "\n";
        FS.write(p, (mode === ">>" && old && old.d ? old.d : "") + txt);
        Shell.drawIcons();
      } else if (res !== "" || c === "echo") print(res.replace(/\n$/, ""));
    }
    function histMove(d) {
      if (!hist.length) return;
      hp = clamp(hp + d, 0, hist.length);
      inp.value = hist[hp] || "";
    }

    /* Tab: pada shell asli, nama diminta dari shell itu sendiri (ls dengan glob) */
    const unesc = x => x.replace(/\\(.)/g, "$1");
    const escSh = x => x.replace(/([ '"\\$&;|<>()*?#!`])/g, "\\$1");
    function apply(v, sp, word, cand) {
      if (!cand.length) return;
      if (cand.length === 1) { inp.value = v.slice(0, sp) + escSh(cand[0]) + (cand[0].slice(-1) === "/" ? "" : " "); return; }
      let pre = cand[0];
      cand.forEach(c => { while (c.indexOf(pre) !== 0) pre = pre.slice(0, -1); });
      if (pre.length > unesc(word).length) inp.value = v.slice(0, sp) + escSh(pre);
      else { vt.flush(); vt.write(psAnsi() + v.replace(/[\x00-\x1f]/g, "") + "\n"); print(cand.map(c => c.replace(/\/$/, "/").split("/").filter(Boolean).pop() + (c.slice(-1) === "/" ? "/" : "")).join("  ")); }
    }
    async function completeReal() {
      const v = inp.value, sp = v.search(/\S*$/), word = v.slice(sp), before = v.slice(0, sp);
      const first = /(^|[|;&]\s*)$/.test(before);
      if (first && word.indexOf("/") < 0) {
        if (!bins) {
          const r = await Native.exec("ls /system/bin /system/xbin /vendor/bin 2>/dev/null");
          bins = Array.from(new Set(String(r.output || "").split("\n").map(x => x.trim()).filter(x => x && x.slice(-1) !== ":")));
        }
        apply(v, sp, word, VIRT.concat(bins).filter(n => n.indexOf(word) === 0).filter((n, i, a) => a.indexOf(n) === i).sort());
        return;
      }
      const raw = unesc(word), ds = raw.lastIndexOf("/"), dir = ds >= 0 ? raw.slice(0, ds + 1) : "", base = raw.slice(ds + 1);
      const d0 = dir.indexOf("~") === 0 ? dataDir + dir.slice(1) : dir;
      const r = await Native.exec("cd " + shq(rcwd || dataDir) + " 2>/dev/null; cd " + shq(d0 || ".") + " 2>/dev/null && ls -1dp -- " + shq(base) + "* 2>/dev/null");
      const cand = String(r.output || "").split("\n").filter(Boolean).map(x => dir + x);
      apply(v, sp, word, cand);
    }
    function complete() {
      if (running) return;
      if (real) { completeReal(); return; }
      const v = inp.value, sp = v.lastIndexOf(" "), word = v.slice(sp + 1), first = sp < 0;
      let cand;
      if (first) cand = NAMES.filter(n => n.indexOf(word) === 0);
      else {
        const ds = word.lastIndexOf("/"), dir = ds >= 0 ? word.slice(0, ds + 1) : "", base = word.slice(ds + 1);
        const l = FS.list(P(dir || ".")) || [];
        cand = l.filter(e => e.name.indexOf(base) === 0).map(e => dir + e.name + (e.node.t === "d" ? "/" : ""));
      }
      if (!cand.length) return;
      if (cand.length === 1) { inp.value = v.slice(0, sp + 1) + cand[0] + (cand[0].slice(-1) === "/" ? "" : " "); return; }
      let pre = cand[0];
      cand.forEach(c => { while (c.indexOf(pre) !== 0) pre = pre.slice(0, -1); });
      if (pre.length > word.length) inp.value = v.slice(0, sp + 1) + pre;
      else print(cand.join("  "));
    }

    inp.addEventListener("keydown", async e => {
      if (e.key === "Enter") {
        e.preventDefault();
        const v = inp.value.replace(/[\x00-\x1f\x7f]/g, "");
        inp.value = "";
        if (running) {
          /* program sedang berjalan: teks yang diketik menjadi masukan (stdin), seperti terminal asli */
          if (real && shReady && pend) { vt.write(v + "\n"); Native.shWrite(sid, v); scroll(); }
          return;
        }
        vt.flush();
        vt.write(psAnsi() + v + "\n");
        if (v.trim()) { hist.push(v); hp = hist.length; }
        running = true;
        ps.style.display = "none";
        try { await run(v); } catch (err) { print(String(err)); }
        running = false;
        vt.flush();
        prompt();
        ps.style.display = "";
        inp.focus();
        scroll();
      } else if (e.key === "ArrowUp") { e.preventDefault(); histMove(-1); }
      else if (e.key === "ArrowDown") { e.preventDefault(); histMove(1); }
      else if (e.key === "Tab") { e.preventDefault(); complete(); }
      else if (e.ctrlKey && e.key === "c" && !String(getSelection()).length) { e.preventDefault(); interrupt(); }
      else if (e.ctrlKey && e.key === "l") { e.preventDefault(); vt.clear(); }
      else if (e.ctrlKey && e.key === "u") { e.preventDefault(); inp.value = ""; }
      else if (e.ctrlKey && e.key === "d" && !inp.value && !running) { e.preventDefault(); CMD.exit(); }
    });
    wrap.addEventListener("click", () => { if (!getSelection().toString()) inp.focus(); });
    w.onclose = () => { if (real && sid) Native.shStop(sid); };
    if (real) {
      rcwd = dataDir;
      shStart(dataDir);
      print("LinuxSHKing 2.5 · shell asli. Lokasi awal: " + (dataDir || "$HOME") + ". Ketik " + col("o", "help") + " untuk daftar perintah.");
      if (!Native.storage()) print(col("o", "Catatan") + ": akses penyimpanan belum diberikan. Buka Pengaturan > Penyimpanan & Terminal untuk membaca /sdcard.");
    } else {
      print("LinuxSHKing 2.5 (terminal virtual). Ketik " + col("o", "help") + " untuk daftar perintah.");
    }
    prompt();
    return {focus() {}, resize() { scroll(); }};
  }
});

/* Terminal desktop = terminal LinuxSHKing (aplikasi Android), bukan shell sendiri */
(function () {
  const T = Apps.map && Apps.map.terminal;
  if (!T) return;
  const original = T.mount;
  T.mount = function (w, arg) {
    if (Native.has) {
      Native.openLsk();
      setTimeout(() => { if (w && w.close) w.close(); }, 0);
      return;
    }
    return original.call(this, w, arg);
  };
})();
