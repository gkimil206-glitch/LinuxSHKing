"use strict";
/* ===== Sistem berkas virtual (hanya di memori) =====
   node: {t:"d", c:{nama:node}} atau {t:"f", d:"teks" | b:Blob, m:mime, mt:Date} */
const FS = (function () {
  const HOME = "/home/pengguna";
  const TRASH = HOME + "/.local/share/Trash";
  const root = {t: "d", c: {}, mt: new Date()};
  const now = () => new Date();
  const EXT = {
    txt: "text/plain", md: "text/markdown", json: "application/json", js: "text/javascript", html: "text/html", css: "text/css", csv: "text/csv", log: "text/plain", xml: "text/xml", sh: "text/x-shellscript", py: "text/x-python", c: "text/x-c", java: "text/x-java", ini: "text/plain", conf: "text/plain",
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", svg: "image/svg+xml", avif: "image/avif",
    mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", m4a: "audio/mp4", flac: "audio/flac", aac: "audio/aac", opus: "audio/ogg",
    mp4: "video/mp4", webm: "video/webm", mkv: "video/x-matroska", "3gp": "video/3gpp", mov: "video/quicktime"
  };

  function split(p) { return p.split("/").filter(Boolean); }
  function norm(p, cwd) {
    if (p === "~" || p.indexOf("~/") === 0) p = HOME + p.slice(1);
    if (p[0] !== "/") p = (cwd || HOME) + "/" + p;
    const out = [];
    split(p).forEach(s => { if (s === "..") out.pop(); else if (s !== ".") out.push(s); });
    return "/" + out.join("/");
  }
  function get(p) {
    let n = root;
    const parts = split(p);
    for (let i = 0; i < parts.length; i++) {
      if (n.t !== "d" || !Object.prototype.hasOwnProperty.call(n.c, parts[i])) return null;
      n = n.c[parts[i]];
    }
    return n;
  }
  const dirname = p => "/" + split(p).slice(0, -1).join("/");
  const basename = p => split(p).pop() || "/";
  function mkdir(p, deep) {
    let n = root;
    const parts = split(p);
    for (let i = 0; i < parts.length; i++) {
      const s = parts[i];
      if (!Object.prototype.hasOwnProperty.call(n.c, s)) {
        if (!deep && i < parts.length - 1) return false;
        n.c[s] = {t: "d", c: {}, mt: now()};
      } else if (n.c[s].t !== "d") return false;
      else if (i === parts.length - 1 && !deep) return false;
      n = n.c[s];
    }
    return true;
  }
  function mimeOf(name) {
    const e = name.split(".").pop().toLowerCase();
    return EXT[e] || "application/octet-stream";
  }
  function kind(name, mime) {
    const m = mime || mimeOf(name);
    if (m.indexOf("image/") === 0) return "image";
    if (m.indexOf("audio/") === 0) return "audio";
    if (m.indexOf("video/") === 0) return "video";
    if (m.indexOf("text/") === 0 || m === "application/json") return "text";
    return "file";
  }
  function write(p, data, mime) {
    const d = get(dirname(p));
    if (!d || d.t !== "d") return false;
    const name = basename(p);
    const old = d.c[name];
    if (old && old.t === "d") return false;
    const n = {t: "f", m: mime || mimeOf(name), mt: now()};
    if (typeof data === "string") n.d = data; else n.b = data;
    d.c[name] = n;
    return true;
  }
  function list(p) {
    const n = get(p);
    if (!n || n.t !== "d") return null;
    return Object.keys(n.c).sort((a, b) => {
      const x = n.c[a], y = n.c[b];
      if (x.t !== y.t) return x.t === "d" ? -1 : 1;
      return a.localeCompare(b, "id", {sensitivity: "base"});
    }).map(k => ({name: k, path: (p === "/" ? "" : p) + "/" + k, node: n.c[k]}));
  }
  function uniq(dirPath, name) {
    const d = get(dirPath);
    if (!d.c[name]) return name;
    const m = name.match(/^(.*?)(\.[^.]*)?$/);
    for (let i = 2; ; i++) { const c = m[1] + " (" + i + ")" + (m[2] || ""); if (!d.c[c]) return c; }
  }
  function rm(p) {
    const d = get(dirname(p));
    if (!d || !d.c[basename(p)]) return false;
    delete d.c[basename(p)];
    return true;
  }
  function mv(a, b) {
    const n = get(a);
    if (!n) return false;
    if (get(b) && get(b).t === "d") b = b + "/" + basename(a);
    const d = get(dirname(b));
    if (!d || d.t !== "d" || (n.t === "d" && (b + "/").indexOf(a + "/") === 0)) return false;
    d.c[basename(b)] = n;
    delete get(dirname(a)).c[basename(a)];
    return true;
  }
  function clone(n) {
    if (n.t === "f") return Object.assign({}, n, {mt: now()});
    const c = {t: "d", c: {}, mt: now()};
    Object.keys(n.c).forEach(k => { c.c[k] = clone(n.c[k]); });
    return c;
  }
  function cp(a, b) {
    const n = get(a);
    if (!n) return false;
    if (get(b) && get(b).t === "d") b = b + "/" + basename(a);
    const d = get(dirname(b));
    if (!d || d.t !== "d") return false;
    d.c[basename(b)] = clone(n);
    return true;
  }
  function trash(p) {
    const n = get(p);
    if (!n) return false;
    const name = uniq(TRASH, basename(p));
    get(TRASH).c[name] = n;
    n.from = dirname(p) + "/" + basename(p);
    rm(p);
    return true;
  }
  function restore(name) {
    const t = get(TRASH), n = t.c[name];
    if (!n) return false;
    let dir = dirname(n.from || HOME + "/" + name);
    if (!get(dir)) dir = HOME;
    const nm = uniq(dir, name);
    get(dir).c[nm] = n;
    delete n.from;
    delete t.c[name];
    return true;
  }
  function size(n) {
    if (n.t === "d") return Object.keys(n.c).length;
    return n.b ? n.b.size : new Blob([n.d || ""]).size;
  }
  function fmtSize(n) {
    if (n < 1024) return n + " B";
    if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
    if (n < 1073741824) return (n / 1048576).toFixed(1) + " MB";
    return (n / 1073741824).toFixed(1) + " GB";
  }
  function readText(n) { return n.b ? n.b.text() : Promise.resolve(n.d || ""); }
  function url(n) { if (!n.u) n.u = URL.createObjectURL(n.b || new Blob([n.d || ""], {type: n.m})); return n.u; }
  function walk(p, fn) {
    const l = list(p) || [];
    l.forEach(e => { fn(e); if (e.node.t === "d" && e.path !== TRASH) walk(e.path, fn); });
  }
  function find(q, max) {
    q = q.toLowerCase();
    const out = [];
    walk(HOME, e => { if (out.length < (max || 12) && e.name.toLowerCase().indexOf(q) >= 0 && e.path.indexOf(TRASH) !== 0) out.push(e); });
    return out;
  }
  function pretty(p) { return p === HOME ? "~" : p.indexOf(HOME + "/") === 0 ? "~" + p.slice(HOME.length) : p; }

  /* pohon awal */
  ["Desktop", "Dokumen", "Unduhan", "Musik", "Gambar", "Video"].forEach(d => mkdir(HOME + "/" + d, true));
  mkdir(TRASH, true);
  mkdir("/tmp", true);
  write(HOME + "/Dokumen/Selamat datang.txt", "Selamat datang di LinuxSHKing 2.\n\nBerkas di sini hanya ada di memori.\nTidak ada cache atau data yang disimpan ke penyimpanan.\n\nCoba:\n- Berkas > Impor dari Perangkat untuk membawa foto, musik, atau video.\n- Pengaturan > Latar Belakang untuk memilih wallpaper dari perangkat.\n- Terminal: ketik help.\n");

  return {HOME, TRASH, root, norm, get, dirname, basename, mkdir, write, list, rm, mv, cp, trash, restore, uniq, size, fmtSize, readText, url, find, pretty, kind, mimeOf};
})();
