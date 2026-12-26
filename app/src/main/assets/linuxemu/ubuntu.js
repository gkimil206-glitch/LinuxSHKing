/* ubuntu.js: tampilan gaya UserLand/Ubuntu untuk LinuxEmu.
 * Ini SIMULASI shell dan filesystem di browser. Bukan Linux sungguhan:
 * perintah yang dikenal dijalankan oleh kode ini, selain itu dijawab "command not found".
 * Untuk Linux sungguhan di HP gunakan perintah `linux` di LinuxSHKing.
 */
(function (root) {
  const KEY_FS = 'linuxemu.fs';
  const HOME = '/home/userland';

  function dir(children) { return { type: 'dir', children: children || {} }; }
  function file(content) { return { type: 'file', content }; }

  function defaultFs() {
    return {
      type: 'dir', children: {
        home: dir({
          userland: dir({
            Projects: dir({
              notes: dir({ 'ideas.txt': file('Ide: aplikasi catatan offline.\n') }),
              scripts: dir({ 'deploy.sh': file('#!/bin/sh\necho deploy\n') }),
              website: dir({ 'index.html': file('<h1>Halo dari Projects/website</h1>\n') }),
              'backup.sh': file('#!/bin/sh\necho backup selesai\n'),
              'budget.csv': file('bulan,pengeluaran\njan,1200000\nfeb,980000\n'),
              'hello.py': file('print("Hello from Python")\nprint("Halo dari LinuxEmu")\n'),
              'README.md': file('# Projects\nFolder contoh di LinuxEmu.\n'),
              'wallpaper.png': file('(gambar)')
            }),
            Desktop: dir({}),
            Documents: dir({}),
            Downloads: dir({})
          })
        }),
        etc: dir({ 'os-release': file('NAME="Ubuntu"\nVERSION="26.04.1 LTS (Resolute Raccoon)"\n') })
      }
    };
  }

  // ---- filesystem ----
  function loadFs(store) {
    try {
      const raw = store && store.getItem(KEY_FS);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* abaikan */ }
    return defaultFs();
  }
  function saveFs(store, fs) {
    try { if (store) store.setItem(KEY_FS, JSON.stringify(fs)); } catch (e) { /* penuh */ }
  }

  function normalize(parts) {
    const out = [];
    for (const p of parts) {
      if (p === '' || p === '.') continue;
      if (p === '..') out.pop(); else out.push(p);
    }
    return '/' + out.join('/');
  }
  function resolvePath(cwd, p) {
    if (p === undefined || p === '' || p === '~') return HOME;
    if (p.startsWith('~/')) return normalize((HOME + '/' + p.slice(2)).split('/'));
    if (p.startsWith('/')) return normalize(p.split('/'));
    return normalize((cwd + '/' + p).split('/'));
  }
  function getNode(fs, abs) {
    let n = fs;
    for (const part of abs.split('/').filter(Boolean)) {
      if (!n || n.type !== 'dir' || !Object.prototype.hasOwnProperty.call(n.children, part)) return null;
      n = n.children[part];
    }
    return n;
  }
  function parentOf(abs) {
    const parts = abs.split('/').filter(Boolean);
    const name = parts.pop();
    return { parent: '/' + parts.join('/'), name };
  }
  function displayPath(cwd) {
    if (cwd === HOME) return '~';
    if (cwd.startsWith(HOME + '/')) return '~' + cwd.slice(HOME.length);
    return cwd;
  }

  const KNOWN_PKG = ['figlet', 'tree', 'git', 'curl', 'wget', 'nano', 'python3', 'htop'];

  // ---- shell: menjalankan satu baris, mengembalikan {out, cwd, clear, exit} ----
  function run(fs, cwd, line) {
    const res = { out: '', cwd, clear: false, exit: false };
    const raw = (line || '').trim();
    if (!raw) return res;
    const redir = raw.match(/^(.*?)\s*>\s*(\S+)\s*$/);
    if (redir && redir[1].trim()) {
      const inner = run(fs, cwd, redir[1]);
      const abs = resolvePath(cwd, redir[2]);
      const { parent, name } = parentOf(abs);
      const pn = getNode(fs, parent);
      if (!pn || pn.type !== 'dir') { res.out = 'bash: ' + redir[2] + ': Tidak ada berkas atau folder seperti itu\n'; return res; }
      if (pn.children[name] && pn.children[name].type === 'dir') { res.out = 'bash: ' + redir[2] + ': Ini folder\n'; return res; }
      pn.children[name] = file(inner.out);
      return { out: '', cwd: inner.cwd, clear: false, exit: false };
    }
    const tokens = raw.split(/\s+/);
    let cmd = tokens[0];
    let args = tokens.slice(1);
    if (cmd === 'sudo') { cmd = args.shift() || ''; }
    const flags = args.filter(a => a.startsWith('-'));
    const skipVal = new Set();
    args.forEach((a, i) => { if (a === '-L' || a === '-d') skipVal.add(i + 1); });
    const paths = args.filter((a, i) => !a.startsWith('-') && !skipVal.has(i));
    const err = msg => { res.out += msg + '\n'; return res; };

    switch (cmd) {
      case '': return res;
      case 'neofetch': res.banner = true; return res;
      case 'help':
        res.out = 'Perintah: ls, cd, pwd, cat, tree, echo, clear, whoami, hostname, uname, date, neofetch,\n'
          + 'python3 <file.py>, apt-get install <paket>, exit\n';
        return res;
      case 'clear': res.clear = true; return res;
      case 'exit': res.exit = true; return res;
      case 'pwd': res.out = cwd + '\n'; return res;
      case 'whoami': res.out = 'userland\n'; return res;
      case 'hostname': res.out = 'localhost\n'; return res;
      case 'uname': res.out = 'Linux localhost 6.8.0-userland #1 SMP aarch64 GNU/Linux\n'; return res;
      case 'date': res.out = new Date().toString() + '\n'; return res;
      case 'echo': res.out = args.join(' ') + '\n'; return res;
      case 'cd': {
        const target = resolvePath(cwd, paths[0]);
        const n = getNode(fs, target);
        if (!n) return err('bash: cd: ' + (paths[0] || '~') + ': Tidak ada berkas atau folder seperti itu');
        if (n.type !== 'dir') return err('bash: cd: ' + (paths[0] || '') + ': Bukan folder');
        res.cwd = target; return res;
      }
      case 'ls': {
        const target = paths[0] ? resolvePath(cwd, paths[0]) : cwd;
        const n = getNode(fs, target);
        if (!n) return err('ls: tidak bisa mengakses \'' + (paths[0] || '') + '\': Tidak ada berkas atau folder seperti itu');
        if (n.type === 'file') { res.out = paths[0] + '\n'; return res; }
        const names = Object.keys(n.children).sort((a, b) => a.localeCompare(b));
        if (flags.some(f => f.includes('l'))) {
          res.out = names.map(k => (n.children[k].type === 'dir' ? 'drwxr-xr-x ' : '-rw-r--r-- ') + k).join('\n') + (names.length ? '\n' : '');
        } else {
          res.out = names.join('  ') + (names.length ? '\n' : '');
        }
        return res;
      }
      case 'tree': {
        const target = paths[0] ? resolvePath(cwd, paths[0]) : cwd;
        const n = getNode(fs, target);
        if (!n) return err('tree: \'' + (paths[0] || '') + '\': Tidak ada berkas atau folder');
        if (n.type !== 'dir') return err('tree: bukan folder');
        const deep = flags.includes('-L') ? 1 : Infinity;
        const names = Object.keys(n.children).sort((a, b) => a.localeCompare(b));
        let dirs = 0, files = 0;
        const lines = [paths[0] || displayPath(cwd)];
        names.forEach((k, i) => {
          const last = i === names.length - 1;
          const child = n.children[k];
          lines.push((last ? '└── ' : '├── ') + k);
          if (child.type === 'dir') { dirs++; if (deep > 1) { /* L 1: tanpa turunan */ } }
          else files++;
        });
        res.out = lines.join('\n') + '\n\n' + dirs + ' directories, ' + files + ' files\n';
        return res;
      }
      case 'cat': {
        if (!paths.length) return err('cat: tidak ada berkas');
        let out = '';
        for (const p of paths) {
          const n = getNode(fs, resolvePath(cwd, p));
          if (!n) { res.out += 'cat: ' + p + ': Tidak ada berkas atau folder\n'; continue; }
          if (n.type === 'dir') { res.out += 'cat: ' + p + ': Ini folder\n'; continue; }
          out += n.content;
        }
        res.out += out;
        return res;
      }
      case 'python3':
      case 'python': {
        const p = paths[0];
        if (!p) return err('python3: tidak ada berkas');
        const n = getNode(fs, resolvePath(cwd, p));
        if (!n || n.type !== 'file') return err('python3: can\'t open file \'' + p + '\': [Errno 2] No such file or directory');
        // simulasi: hanya print("...") atau print('...') dengan teks literal
        const outLines = [];
        for (const ln of n.content.split('\n')) {
          const m = ln.match(/^\s*print\((["'])(.*)\1\)\s*$/);
          if (m) outLines.push(m[2]);
        }
        res.out = outLines.join('\n') + (outLines.length ? '\n' : '');
        return res;
      }
      case 'apt-get':
      case 'apt': {
        if (args[0] !== 'install') return err('apt: hanya \'install\' yang didukung di simulasi ini');
        const names = args.slice(1).filter(a => !a.startsWith('-'));
        if (!names.length) return err('E: Tidak ada paket yang diminta');
        for (const nm of names) {
          if (KNOWN_PKG.includes(nm)) res.out += nm + ' is already the newest version.\n';
          else res.out += 'E: Tidak dapat menemukan paket ' + nm + '\n';
        }
        return res;
      }
      case 'mkdir': {
        if (!paths.length) return err('mkdir: operand kurang');
        for (const p of paths) {
          const abs = resolvePath(cwd, p);
          if (abs === '/') { err('mkdir: \'/\': Berkas sudah ada'); continue; }
          const { parent, name } = parentOf(abs);
          const pn = getNode(fs, parent);
          if (!pn || pn.type !== 'dir') { err('mkdir: tidak bisa membuat \'' + p + '\': Tidak ada berkas atau folder seperti itu'); continue; }
          if (pn.children[name]) { err('mkdir: tidak bisa membuat \'' + p + '\': Berkas sudah ada'); continue; }
          pn.children[name] = dir({});
        }
        return res;
      }
      case 'touch': {
        if (!paths.length) return err('touch: operand kurang');
        for (const p of paths) {
          const abs = resolvePath(cwd, p);
          if (abs === '/') continue;
          const { parent, name } = parentOf(abs);
          const pn = getNode(fs, parent);
          if (!pn || pn.type !== 'dir') { err('touch: tidak bisa menyentuh \'' + p + '\': Tidak ada berkas atau folder seperti itu'); continue; }
          if (!pn.children[name]) pn.children[name] = file('');
        }
        return res;
      }
      case 'rm': {
        const recursive = flags.some(f => /[rR]/.test(f));
        if (!paths.length) return err('rm: operand kurang');
        for (const p of paths) {
          const abs = resolvePath(cwd, p);
          if (abs === '/' || abs === HOME || HOME.startsWith(abs + '/')) { err('rm: tidak boleh menghapus \'' + p + '\''); continue; }
          const { parent, name } = parentOf(abs);
          const pn = getNode(fs, parent);
          const child = pn && pn.type === 'dir' ? pn.children[name] : null;
          if (!child) { err('rm: tidak bisa menghapus \'' + p + '\': Tidak ada berkas atau folder seperti itu'); continue; }
          if (child.type === 'dir' && !recursive) { err('rm: tidak bisa menghapus \'' + p + '\': Ini folder (pakai rm -r)'); continue; }
          delete pn.children[name];
        }
        return res;
      }
      default:
        return err('bash: ' + cmd + ': command not found');
    }
  }

  const Shell = { run, resolvePath, getNode, parentOf, normalize, displayPath, defaultFs, loadFs, saveFs, HOME, KEY_FS };

  // ---- aplikasi DOM: Terminal, Files, Browser ----
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  const ctxFs = { fs: null, store: null };
  function ensureFs() {
    if (!ctxFs.fs) ctxFs.fs = loadFs(root.localStorage);
    return ctxFs.fs;
  }
  function persist() { saveFs(root.localStorage, ctxFs.fs); }

  const NEO_ART = [
    '          ..;,;  .,;,.',
    '       .,lool:  .ooooo,',
    '      ;oo::     .coool.',
    '  ....           \'\'\' ,l;',
    ' :oooo,              \'oo.',
    ' loooo c              :oo\'',
    " ':::'               ,oo:",
    '  ,.,.             .... co,',
    '   lo:;.          :oooo; .',
    "     ':ooo;     cooooc",
    "        '"
  ];
  const NEO_INFO = [
    ['user', 'userland@localhost'], ['', '-----------------'],
    ['OS', 'Ubuntu 26.04.1 LTS (Resolute Raccoon)'], ['Packages', '442 (dpkg)'],
    ['Shell', 'bash 5.3.9'], ['WM', 'Openbox'], ['Terminal', 'xterm'],
    ['CPU', '9 cores'], ['Memory', '5.98 GiB / 7.40 GiB']
  ];
  const PAL = ['#2e3436','#cc0000','#4e9a06','#c4a000','#3465a4','#75507b','#06989a','#d3d7cf',
               '#555753','#ef2929','#8ae234','#fce94f','#729fcf','#ad7fa8','#34e2e2','#eeeeec'];

  function neofetchNode() {
    const wrap = el('div', 'neo');
    wrap.appendChild(el('pre', 'neo-art', NEO_ART.join('\n')));
    const info = el('div', 'neo-info');
    NEO_INFO.forEach(([k, v]) => {
      const line = el('div', '');
      if (k === 'user') { line.appendChild(el('span', 'c-red c-bold', 'userland')); line.appendChild(document.createTextNode('@')); line.appendChild(el('span', 'c-red c-bold', 'localhost')); }
      else if (k === '') line.textContent = v;
      else { line.appendChild(el('span', 'c-red', k)); line.appendChild(document.createTextNode(': ' + v)); }
      info.appendChild(line);
    });
    const pal = el('div', 'neo-pal');
    PAL.forEach(c => { const sp = el('span', ''); sp.style.background = c; pal.appendChild(sp); });
    info.appendChild(pal);
    wrap.appendChild(info);
    return wrap;
  }

  function mountTerminal(container, state) {
    const fs = ensureFs();
    const out = el('pre', 'term-out');
    const row = el('div', 'term-row');
    const prompt = el('span', 'term-prompt');
    const input = el('input', 'term-input');
    input.setAttribute('aria-label', 'Perintah terminal');
    input.autocomplete = 'off';
    row.appendChild(prompt); row.appendChild(input);
    container.appendChild(out); container.appendChild(row);
    let cwd = state.cwd || HOME;
    const hist = []; let hi = 0;
    function setPrompt() { prompt.textContent = 'userland@localhost:' + displayPath(cwd) + '$ '; }
    function print(s) { out.appendChild(document.createTextNode(s)); out.scrollTop = out.scrollHeight; }
    function printNode(n) { out.appendChild(n); out.scrollTop = out.scrollHeight; }
    printNode(neofetchNode());
    print('\n');
    setPrompt();
    input.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'ArrowUp') { if (hi > 0) { hi--; input.value = hist[hi]; } e.preventDefault(); return; }
      if (e.key === 'ArrowDown') { hi = Math.min(hist.length, hi + 1); input.value = hist[hi] || ''; e.preventDefault(); return; }
      if (e.key !== 'Enter') return;
      const line = input.value;
      input.value = '';
      print(prompt.textContent + line + '\n');
      if (line.trim()) { hist.push(line); hi = hist.length; }
      const r = run(fs, cwd, line);
      saveFs(root.localStorage, fs);
      if (r.clear) out.textContent = '';
      else if (r.banner) printNode(neofetchNode());
      else print(r.out);
      cwd = r.cwd;
      state.cwd = cwd;
      setPrompt();
      if (r.exit && state.onExit) state.onExit();
    });
    setTimeout(() => input.focus(), 0);
  }

  // Menu bar + toolbar + sidebar + status bar gaya GTK (file manager)
  function mountFiles(container, state) {
    const fs = ensureFs();
    let cwd = state.cwd || (HOME + '/Projects');
    const menu = el('div', 'files-menu');
    ['File', 'Edit', 'View', 'Bookmarks', 'Go', 'Tools', 'Help'].forEach(m => menu.appendChild(el('span', '', m)));
    const tool = el('div', 'files-tool');
    const up = el('button', 'btn', '↑');
    up.setAttribute('aria-label', 'Naik ke folder induk');
    const pathEl = el('div', 'files-path');
    tool.appendChild(up); tool.appendChild(pathEl);
    const main = el('div', 'files-main');
    const side = el('div', 'files-side');
    const home = el('div', '', 'Home'); const desk = el('div', '', 'Desktop');
    side.appendChild(el('div', 'on', 'Places')); side.appendChild(home); side.appendChild(desk);
    const grid = el('div', 'files-grid');
    main.appendChild(side); main.appendChild(grid);
    const status = el('div', 'files-status');
    container.appendChild(menu); container.appendChild(tool); container.appendChild(main); container.appendChild(status);
    function go(p) { cwd = p; state.cwd = cwd; render(); }
    function render() {
      grid.innerHTML = '';
      pathEl.textContent = cwd;
      const n = getNode(fs, cwd);
      const names = n && n.type === 'dir' ? Object.keys(n.children).sort((a, b) => a.localeCompare(b)) : [];
      for (const k of names) {
        const child = n.children[k];
        const item = el('button', 'files-item');
        item.appendChild(el('span', 'files-ico', child.type === 'dir' ? '📁' : fileIcon(k)));
        item.appendChild(el('span', 'files-name', k));
        item.setAttribute('aria-label', (child.type === 'dir' ? 'Folder ' : 'Berkas ') + k);
        const target = (cwd === '/' ? '' : cwd) + '/' + k;
        if (child.type === 'dir') {
          item.addEventListener('dblclick', () => go(target));
          item.addEventListener('click', () => go(target));
        }
        grid.appendChild(item);
      }
      status.textContent = names.length + (names.length === 1 ? ' item' : ' items');
    }
    up.addEventListener('click', () => { if (cwd !== '/') go(parentOf(cwd).parent || '/'); });
    home.addEventListener('click', () => go(HOME));
    desk.addEventListener('click', () => go(HOME + '/Desktop'));
    render();
  }

  function fileIcon(name) {
    if (/\.(png|jpg|gif)$/i.test(name)) return '🖼️';
    if (/\.(py|sh|js)$/i.test(name)) return '📜';
    if (/\.csv$/i.test(name)) return '📊';
    if (/\.(md|txt)$/i.test(name)) return '📄';
    return '📄';
  }

  function mountBrowser(container, state) {
    const tabs = el('div', 'ff-tabs');
    tabs.appendChild(el('div', 'ff-tab', 'LinuxEmu: halaman lokal'));
    const nav = el('div', 'ff-nav');
    const back = el('button', '', '←'), fwd = el('button', '', '→'), rel = el('button', '', '⟳');
    const addr = el('input', 'browser-addr');
    addr.value = state.url || 'about:home';
    addr.setAttribute('aria-label', 'Alamat');
    const go = el('button', '', 'Buka');
    nav.appendChild(back); nav.appendChild(fwd); nav.appendChild(rel); nav.appendChild(addr); nav.appendChild(go);
    const view = el('div', 'browser-view');
    container.appendChild(tabs); container.appendChild(nav); container.appendChild(view);
    function show(url) {
      view.innerHTML = '';
      if (url === 'about:home' || url === '') {
        view.appendChild(el('h2', '', 'LinuxEmu Browser'));
        view.appendChild(el('p', '', 'Browser ini hanya menampilkan halaman lokal. Halaman dari internet tidak bisa dibuka dari dalam LinuxEmu.'));
        view.appendChild(el('p', '', 'Buka website kamu dengan alamat http://localhost:8080/ dari Chrome.'));
        return;
      }
      view.appendChild(el('p', '', 'Tidak bisa membuka ' + url + ' di dalam LinuxEmu. Gunakan Chrome.'));
    }
    go.addEventListener('click', () => { state.url = addr.value.trim(); show(state.url); });
    rel.addEventListener('click', () => show(state.url || 'about:home'));
    addr.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') go.click(); });
    show(addr.value);
  }

  function registerApps() {
    const P = root.LinuxPkg;
    if (!P) return;
    const mk = (id, name, icon, mount) => {
      if (P.get(id)) return;
      P.add({ id, name, icon, width: 0, height: 0, dom: true,
        init() { return {}; }, mount, unmount() {} });
    };
    mk('terminal', 'Terminal', '🖥️', mountTerminal);
    mk('files', 'Files', '🗂️', mountFiles);
    mk('browser', 'Firefox', '🦊', mountBrowser);
  }

  root.LinuxShell = Shell;
  if (root.LinuxPkg) registerApps();
  else root.__linuxEmuPendingApps = registerApps;
})(typeof window !== 'undefined' ? window : globalThis);
