"use strict";
/* ===== Login & daftar (Firebase Realtime Database via REST, tanpa library) =====
   Data akun: /users/{username} = {salt, hash, created}. Password tidak pernah disimpan
   sebagai teks biasa: disimpan sebagai SHA-256 (salt + password, diulang 1000 kali). */
const Login = (function () {
  const DB = "https://app-vortex-default-rtdb.asia-southeast1.firebasedatabase.app";
  const TX = {
    id: {title: "Selamat datang di LinuxSHKing", sub: "Masuk dengan akun Anda, atau daftar akun baru. Nama pengguna 3–20 karakter (huruf kecil, angka, _).", login: "Masuk", reg: "Daftar",
         user: "Nama pengguna (3–20 karakter)", pass: "Kata sandi (min. 6 karakter)",
         go_login: "Masuk", go_reg: "Buat akun", switch_reg: "Belum punya akun? Daftar", switch_login: "Sudah punya akun? Masuk",
         e_user: "Nama pengguna tidak valid.", e_pass: "Kata sandi minimal 6 karakter.", e_nf: "Akun tidak ditemukan.",
         e_exist: "Nama pengguna sudah dipakai.", e_wrong: "Kata sandi salah.", e_net: "Gagal terhubung ke database. Cek koneksi internet."},
    en: {title: "Welcome to LinuxSHKing", sub: "Sign in with your account, or create a new one. Username 3–20 characters (lowercase, digits, _).", login: "Sign in", reg: "Sign up",
         user: "Username (3–20 characters)", pass: "Password (min. 6 characters)",
         go_login: "Sign in", go_reg: "Create account", switch_reg: "No account? Sign up", switch_login: "Already have an account? Sign in",
         e_user: "Invalid username.", e_pass: "Password must be at least 6 characters.", e_nf: "Account not found.",
         e_exist: "Username is already taken.", e_wrong: "Wrong password.", e_net: "Could not reach the database. Check your internet connection."},
    fr: {title: "Bienvenue sur LinuxSHKing", sub: "Connectez-vous à votre compte ou créez-en un nouveau. Nom d'utilisateur de 3 à 20 caractères (minuscules, chiffres, _).", login: "Connexion", reg: "Inscription",
         user: "Nom d'utilisateur (3–20 car.)", pass: "Mot de passe (6 car. min.)",
         go_login: "Se connecter", go_reg: "Créer le compte", switch_reg: "Pas de compte ? Inscrivez-vous", switch_login: "Déjà un compte ? Connectez-vous",
         e_user: "Nom d'utilisateur invalide.", e_pass: "Le mot de passe doit contenir au moins 6 caractères.", e_nf: "Compte introuvable.",
         e_exist: "Ce nom d'utilisateur est déjà pris.", e_wrong: "Mot de passe incorrect.", e_net: "Impossible de joindre la base de données. Vérifiez votre connexion."}
  };
  /* sesi login: SharedPreferences lewat bridge Android bila ada, kalau tidak localStorage (tetap tersimpan) */
  const SESSION_KEY = "lsk_user";
  function sessionGet() {
    try { if (window.Android && typeof Android.spGet === "function") return Android.spGet(SESSION_KEY) || ""; } catch (e) {}
    try { return localStorage.getItem(SESSION_KEY) || ""; } catch (e) { return ""; }
  }
  function sessionSet(v) {
    try { if (window.Android && typeof Android.spSet === "function") Android.spSet(SESSION_KEY, v); } catch (e) {}
    try { localStorage.setItem(SESSION_KEY, v); } catch (e) {}
  }
  function logout() { sessionSet(""); }

  function tx(k) {
    const l = S.lang === "en" ? "en" : S.lang === "fr" ? "fr" : "id";
    return TX[l][k] || TX.id[k] || k;
  }

  /* SHA-256 murni JavaScript (crypto.subtle tidak tersedia dari file:// di WebView) */
  function sha256(msg) {
    const primes = [];
    for (let n = 2; primes.length < 64; n++) if (primes.every(p => n % p)) primes.push(n);
    const K = primes.map(p => Math.floor((Math.cbrt(p) % 1) * 4294967296) >>> 0);
    const H = primes.slice(0, 8).map(p => Math.floor((Math.sqrt(p) % 1) * 4294967296) >>> 0);
    const s = unescape(encodeURIComponent(msg));
    const bytes = [];
    for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i) & 255);
    const bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    bytes.push(0, 0, 0, 0, (bitLen >>> 24) & 255, (bitLen >>> 16) & 255, (bitLen >>> 8) & 255, bitLen & 255);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let off = 0; off < bytes.length; off += 64) {
      const w = new Array(64);
      for (let i = 0; i < 16; i++) {
        w[i] = (bytes[off + 4 * i] << 24) | (bytes[off + 4 * i + 1] << 16) | (bytes[off + 4 * i + 2] << 8) | bytes[off + 4 * i + 3];
      }
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const mj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + mj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    return H.map(x => (x >>> 0).toString(16).padStart(8, "0")).join("");
  }
  function hashPass(salt, pass) {
    let h = salt + ":" + pass;
    for (let i = 0; i < 1000; i++) h = sha256(h + salt);
    return h;
  }
  function randomSalt() {
    let s = "";
    for (let i = 0; i < 16; i++) s += Math.floor(Math.random() * 256).toString(16).padStart(2, "0");
    return s;
  }
  function db(method, path, body) {
    return fetch(DB + "/" + path + ".json", {
      method, headers: {"Content-Type": "application/json"},
      body: body === undefined ? undefined : JSON.stringify(body)
    }).then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
  }

  function login(user, pass) {
    return db("GET", "users/" + user).then(rec => {
      if (!rec) throw new Error("e_nf");
      if (hashPass(rec.salt, pass) !== rec.hash) throw new Error("e_wrong");
      return user;
    });
  }
  function register(user, pass) {
    return db("GET", "users/" + user).then(rec => {
      if (rec) throw new Error("e_exist");
      const salt = randomSalt();
      return db("PUT", "users/" + user, {salt, hash: hashPass(salt, pass), created: Date.now()});
    }).then(() => user);
  }

  /* layar masuk/daftar: menampilkan sampai akun berhasil masuk */
  function gate() {
    const saved = sessionGet();
    if (saved) { S.user.name = saved; return Promise.resolve(saved); }
    return new Promise(resolve => {
      let mode = "login";
      const root = h("div", {cls: "lg-wrap"});
      const card = h("div", {cls: "lg-card"});
      const dots = h("div", {cls: "lg-dots"});
      for (let i = 0; i < 5; i++) dots.appendChild(h("span", {cls: i === 0 ? "on" : ""}));
      const logo = h("img", {cls: "lg-logo", src: "img/penguin.png", alt: ""});
      const title = h("h2", {cls: "lg-title"});
      const sub = h("p", {cls: "lg-sub"});
      const userIn = h("input", {cls: "lg-in", autocomplete: "username", maxlength: "20", autocapitalize: "off", spellcheck: "false"});
      const passIn = h("input", {cls: "lg-in", type: "password", autocomplete: "current-password"});
      const err = h("div", {cls: "lg-err"});
      const go = h("button", {cls: "lg-go", type: "button"});
      const sw = h("button", {cls: "lg-sw", type: "button"});
      card.append(dots, logo, title, sub, userIn, passIn, err, go, sw);
      root.appendChild(card);
      document.body.appendChild(root);
      function paint() {
        title.textContent = tx("title");
        sub.textContent = tx("sub");
        userIn.placeholder = tx("user");
        passIn.placeholder = tx("pass");
        go.textContent = mode === "login" ? tx("go_login") : tx("go_reg");
        sw.textContent = mode === "login" ? tx("switch_reg") : tx("switch_login");
        err.textContent = "";
      }
      function submit() {
        const u = userIn.value.trim().toLowerCase();
        const pw = passIn.value;
        err.textContent = "";
        if (!/^[a-z0-9_]{3,20}$/.test(u)) { err.textContent = tx("e_user"); return; }
        if (pw.length < 6) { err.textContent = tx("e_pass"); return; }
        go.disabled = true;
        (mode === "login" ? login(u, pw) : register(u, pw))
          .then(name => {
            sessionSet(name);
            S.user.name = name;
            root.remove();
            resolve(name);
          })
          .catch(e => {
            const key = e && e.message && e.message.indexOf("e_") === 0 ? e.message : "e_net";
            err.textContent = tx(key);
          })
          .finally(() => { go.disabled = false; });
      }
      go.addEventListener("click", submit);
      passIn.addEventListener("keydown", ev => { if (ev.key === "Enter") submit(); });
      sw.addEventListener("click", () => { mode = mode === "login" ? "reg" : "login"; paint(); });
      paint();
      setTimeout(() => userIn.focus(), 50);
    });
  }
  return {gate, sha256, hashPass, logout};
})();
