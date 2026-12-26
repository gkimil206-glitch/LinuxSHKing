/* linuxapp.js: login, jendela, keyboard, mouse, dan kursor untuk LinuxEmu.
 * Login: lewat server (/api/auth, akun disimpan di home) bila tersedia;
 * jika tidak, memakai penyimpanan browser (localStorage).
 */
(function (root) {
  const KEY_USERS = 'linuxemu.users';
  const KEY_SESSION = 'linuxemu.session';

  // ---------- login lokal (penyimpanan bisa diganti untuk uji) ----------
  function hex(buf) { return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join(''); }
  async function hashPass(salt, pass) {
    const data = new TextEncoder().encode(salt + ':' + pass);
    if (root.crypto && root.crypto.subtle) {
      return hex(await root.crypto.subtle.digest('SHA-256', data));
    }
    let h = 2166136261;
    for (const b of data) { h ^= b; h = Math.imul(h, 16777619) >>> 0; }
    return 'fnv' + h.toString(16);
  }
  function readUsers(store) {
    try { return JSON.parse(store.getItem(KEY_USERS) || '{}'); } catch (e) { return {}; }
  }
  function writeUsers(store, users) { store.setItem(KEY_USERS, JSON.stringify(users)); }

  const auth = {
    async register(store, user, pass) {
      user = (user || '').trim();
      if (!/^[A-Za-z0-9_]{3,20}$/.test(user)) throw new Error('nama pengguna 3-20 huruf, angka, atau garis bawah');
      if ((pass || '').length < 4) throw new Error('kata sandi minimal 4 karakter');
      const users = readUsers(store);
      if (users[user]) throw new Error('nama pengguna sudah dipakai');
      const salt = Math.random().toString(36).slice(2, 12);
      users[user] = { salt, hash: await hashPass(salt, pass) };
      writeUsers(store, users);
      store.setItem(KEY_SESSION, user);
      return user;
    },
    async login(store, user, pass) {
      const users = readUsers(store);
      const u = users[(user || '').trim()];
      if (!u) throw new Error('nama pengguna atau kata sandi salah');
      if ((await hashPass(u.salt, pass || '')) !== u.hash) throw new Error('nama pengguna atau kata sandi salah');
      store.setItem(KEY_SESSION, user.trim());
      return user.trim();
    },
    session(store) { return store.getItem(KEY_SESSION); },
    logout(store) { store.removeItem(KEY_SESSION); }
  };

  // ---------- login lewat server (akun di home, sesi cookie) ----------
  const remote = {
    async call(path, body) {
      const opt = { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', headers: {} };
      if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
      const r = await fetch(path, opt);
      let data = {};
      try { data = await r.json(); } catch (e) { /* kosong */ }
      return { ok: r.ok, status: r.status, data };
    },
    async session() {
      const r = await this.call('/api/auth/session');
      return r.ok ? r.data.user : null;
    },
    async login(user, pass) {
      const r = await this.call('/api/auth/login', { user, pass });
      if (!r.ok) throw new Error(r.data.error || 'gagal masuk');
      return r.data.user;
    },
    async register(user, pass) {
      const r = await this.call('/api/auth/register', { user, pass });
      if (!r.ok) throw new Error(r.data.error || 'gagal mendaftar');
      return r.data.user;
    },
    async logout() { await this.call('/api/auth/logout', {}); }
  };

  // ---------- jendela, input, dan kursor (hanya di browser) ----------
  const hasDom = typeof document !== 'undefined' && document.getElementById;
  const wm = { windows: [], focus: null, z: 10, keys: new Set(), click: null, pointer: {x: 0, y: 0} };

  function $(id) { return document.getElementById(id); }

  function openApp(id) {
    const pkg = root.LinuxPkg.get(id);
    if (!pkg) return;
    const w = document.createElement('div');
    w.className = 'win' + (pkg.dom ? ' win-dom' : '');
    w.style.left = (120 + wm.windows.length * 24) + 'px';
    w.style.top = (40 + wm.windows.length * 24) + 'px';
    w.style.zIndex = ++wm.z;
    w.dataset.app = pkg.id;
    const head = document.createElement('header');
    const title = document.createElement('span');
    title.className = 'title'; title.textContent = pkg.name;
    head.appendChild(title);
    const close = document.createElement('button');
    close.className = 'close'; close.textContent = '×'; close.setAttribute('aria-label', 'Tutup ' + pkg.name);
    head.appendChild(close);
    const body = document.createElement('div'); body.className = 'body';
    w.appendChild(head); w.appendChild(body);
    $('windows').appendChild(w);

    if (pkg.dom) {
      const win = { el: w, pkg, canvas: null, ctx: null, state: pkg.init({}), id: pkg.id };
      wm.windows.push(win);
      focusWin(win);
      win.state.onExit = () => closeWin(win);
      pkg.mount(body, win.state);
      close.addEventListener('click', e => { e.stopPropagation(); closeWin(win); });
      w.addEventListener('mousedown', () => focusWin(win));
      drag(head, w);
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = pkg.width; canvas.height = pkg.height;
    body.appendChild(canvas);
    const win = { el: w, pkg, canvas, ctx: canvas.getContext('2d'), state: pkg.init({}), id: pkg.id };
    wm.windows.push(win);
    focusWin(win);
    close.addEventListener('click', e => { e.stopPropagation(); closeWin(win); });
    canvas.addEventListener('mousedown', e => {
      focusWin(win);
      const r = canvas.getBoundingClientRect();
      wm.click = { x: (e.clientX - r.left) * canvas.width / r.width, y: (e.clientY - r.top) * canvas.height / r.height };
    });
    drag(head, w);
  }

  function focusWin(win) {
    wm.focus = win;
    win.el.style.zIndex = ++wm.z;
    wm.windows.forEach(w => w.el.classList.toggle('focus', w === win));
  }

  function closeWin(win) {
    if (win.state && win.state.net) win.state.net.close();
    if (win.pkg.dom && win.pkg.unmount) win.pkg.unmount(win.state);
    win.el.remove();
    wm.windows = wm.windows.filter(w => w !== win);
    if (wm.focus === win) wm.focus = wm.windows[wm.windows.length - 1] || null;
  }

  function drag(handle, el) {
    let ox = 0, oy = 0, on = false;
    handle.addEventListener('mousedown', e => {
      if (e.target.tagName === 'BUTTON') return;
      on = true; ox = e.clientX - el.offsetLeft; oy = e.clientY - el.offsetTop;
    });
    window.addEventListener('mousemove', e => {
      if (!on) return;
      el.style.left = Math.max(0, e.clientX - ox) + 'px';
      el.style.top = Math.max(0, e.clientY - oy) + 'px';
    });
    window.addEventListener('mouseup', () => { on = false; });
  }

  function step() {
    for (const win of wm.windows) {
      if (!win.canvas) continue;
      const input = { keys: wm.focus === win ? wm.keys : new Set(), click: wm.focus === win ? wm.click : null, pointer: wm.pointer };
      win.pkg.update(win.state, input);
      win.ctx.setTransform(1, 0, 0, 1, 0, 0);
      win.pkg.draw(win.ctx, win.state, win.canvas.width, win.canvas.height);
    }
    wm.click = null;
    requestAnimationFrame(step);
  }

  // ikon desktop: Terminal, Firefox, Files lebih dulu (seperti UserLand), lalu game
  const DESK_ORDER = ['terminal', 'browser', 'files'];
  function renderIcons() {
    const box = $('icons');
    box.innerHTML = '';
    const all = root.LinuxPkg.all();
    const first = DESK_ORDER.map(id => all.find(p => p.id === id)).filter(Boolean);
    const rest = all.filter(p => !DESK_ORDER.includes(p.id));
    for (const p of first.concat(rest)) {
      const b = document.createElement('button');
      b.className = 'desk-icon'; b.setAttribute('aria-label', 'Buka ' + p.name);
      const g = document.createElement('span'); g.className = 'glyph'; g.textContent = p.icon;
      const l = document.createElement('span'); l.className = 'label'; l.textContent = p.name;
      b.appendChild(g); b.appendChild(l);
      b.addEventListener('click', () => openApp(p.id));
      box.appendChild(b);
    }
  }

  function startClock() {
    const c = $('clock');
    const tick = () => {
      const d = new Date();
      c.textContent = d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' }) + '  ' +
        String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    };
    tick(); setInterval(tick, 1000);
  }

  function showScreen(name) {
    $('login').hidden = name !== 'login';
    $('desktop').hidden = name !== 'desktop';
    $('topbar').hidden = name !== 'desktop';
  }

  async function setup() {
    const store = root.localStorage;
    const msg = $('login-msg');
    const who = $('who');
    let serverMode = false;
    try {
      const r = await fetch('/api/auth/session', { credentials: 'same-origin' });
      serverMode = r.status === 200 || r.status === 401;
    } catch (e) { serverMode = false; }

    function enter(user) {
      who.textContent = 'Masuk sebagai ' + user;
      const top = $('who-top'); if (top) top.textContent = user;
      showScreen('desktop');
      renderIcons();
      startClock();
    }
    async function doLogin() {
      const u = $('user').value, p = $('pass').value;
      return serverMode ? remote.login(u, p) : auth.login(store, u, p);
    }
    async function doRegister() {
      const u = $('user').value, p = $('pass').value;
      return serverMode ? remote.register(u, p) : auth.register(store, u, p);
    }
    $('btn-login').addEventListener('click', async () => {
      try { msg.textContent = ''; enter(await doLogin()); } catch (e) { msg.textContent = e.message; }
    });
    $('btn-register').addEventListener('click', async () => {
      try { msg.textContent = ''; enter(await doRegister()); } catch (e) { msg.textContent = e.message; }
    });
    $('btn-logout').addEventListener('click', async () => {
      if (serverMode) await remote.logout(); else auth.logout(store);
      wm.windows.slice().forEach(closeWin);
      showScreen('login');
    });

    // sesi tersimpan: server (cookie) atau browser
    const s = serverMode ? await remote.session() : auth.session(store);
    if (s) enter(s); else showScreen('login');

    // keyboard: ke jendela yang sedang fokus
    const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '];
    window.addEventListener('keydown', e => {
      if (ARROWS.includes(e.key)) e.preventDefault();
      wm.keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    });
    window.addEventListener('keyup', e => wm.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
    window.addEventListener('blur', () => wm.keys.clear());

    // mouse & kursor
    const cur = $('cursor');
    window.addEventListener('mousemove', e => {
      wm.pointer = { x: e.clientX, y: e.clientY };
      cur.hidden = false; cur.style.left = e.clientX + 'px'; cur.style.top = e.clientY + 'px';
    });
    window.addEventListener('mousedown', () => cur.classList.add('press'));
    window.addEventListener('mouseup', () => cur.classList.remove('press'));

    requestAnimationFrame(step);
  }

  const LinuxEmu = { auth, remote, openApp, closeWin, _wm: wm };
  root.LinuxEmu = LinuxEmu;
  if (hasDom) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { setup(); });
    else setup();
  }
})(typeof window !== 'undefined' ? window : globalThis);
