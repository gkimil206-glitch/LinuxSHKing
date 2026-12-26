const vm = require('vm'), fs = require('fs'), assert = require('assert');
const ctx = vm.createContext({ console, TextEncoder, crypto: globalThis.crypto, Math, JSON, Set, Array, Object, Error, Number, String, Map, Date, setTimeout, RegExp });
for (const f of ['linuxemu/linuxnet.js', 'linuxemu/pekage.js', 'linuxemu/ubuntu.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
const S = ctx.LinuxShell, P = ctx.LinuxPkg;
let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('PASS', name); } catch (e) { fail++; console.log('FAIL', name, '-', e.message); } }
function session() { return { fs: S.defaultFs(), cwd: S.HOME }; }
function run(se, line) { const r = S.run(se.fs, se.cwd, line); se.cwd = r.cwd; return r; }

t('aplikasi terminal, files, browser terdaftar', () => {
  for (const id of ['terminal', 'files', 'browser']) assert.ok(P.get(id), id);
  assert.equal(P.get('terminal').dom, true);
});
t('filesystem awal berisi Projects seperti contoh', () => {
  const se = session();
  const names = Object.keys(S.getNode(se.fs, S.HOME + '/Projects').children).sort();
  assert.deepEqual(names, ['README.md', 'backup.sh', 'budget.csv', 'hello.py', 'notes', 'scripts', 'wallpaper.png', 'website'].sort());
});
t('pwd di folder awal adalah home', () => { const se = session(); assert.equal(run(se, 'pwd').out, '/home/userland\n'); });
t('cd Projects lalu pwd', () => { const se = session(); run(se, 'cd Projects'); assert.equal(run(se, 'pwd').out, '/home/userland/Projects\n'); });
t('cd .. kembali ke home', () => { const se = session(); run(se, 'cd Projects'); run(se, 'cd ..'); assert.equal(se.cwd, '/home/userland'); });
t('cd ~ dan cd / dengan benar', () => { const se = session(); run(se, 'cd /'); assert.equal(se.cwd, '/'); run(se, 'cd ~'); assert.equal(se.cwd, S.HOME); });
t('cd ke folder tidak ada: pesan seperti bash', () => {
  const se = session(); const r = run(se, 'cd nope');
  assert.ok(r.out.includes('cd: nope: Tidak ada berkas atau folder seperti itu'));
  assert.equal(se.cwd, S.HOME);
});
t('ls di Projects', () => {
  const se = session(); run(se, 'cd Projects');
  assert.equal(run(se, 'ls').out, 'README.md  backup.sh  budget.csv  hello.py  notes  scripts  wallpaper.png  website\n'.replace('README.md  backup.sh  budget.csv  hello.py  notes  scripts  wallpaper.png  website', ['backup.sh','budget.csv','hello.py','notes','README.md','scripts','wallpaper.png','website'].sort((a,b)=>a.localeCompare(b)).join('  ')) );
});
t('tree -L 1 Projects seperti contoh', () => {
  const se = session();
  const out = run(se, 'tree -L 1 Projects').out;
  assert.ok(out.startsWith('Projects\n'));
  assert.ok(out.includes('├── backup.sh'));
  assert.ok(out.includes('└── website'));
  assert.ok(out.includes('3 directories, 5 files'));
});
t('cat membaca isi berkas', () => {
  const se = session(); run(se, 'cd Projects');
  assert.equal(run(se, 'cat README.md').out, '# Projects\nFolder contoh di LinuxEmu.\n');
});
t('cat berkas tidak ada', () => { const se = session(); assert.ok(run(se, 'cat x.txt').out.includes('cat: x.txt: Tidak ada berkas atau folder')); });
t('python3 hello.py menjalankan print', () => {
  const se = session(); run(se, 'cd Projects');
  assert.equal(run(se, 'python3 hello.py').out, 'Hello from Python\nHalo dari LinuxEmu\n');
});
t('python3 berkas tidak ada', () => { const se = session(); assert.ok(run(se, 'python3 nope.py').out.includes("can't open file 'nope.py'")); });
t('apt-get install paket yang dikenal', () => {
  const se = session();
  assert.ok(run(se, 'sudo apt-get install -y figlet tree').out.includes('figlet is already the newest version.'));
});
t('apt-get install paket tidak dikenal', () => {
  const se = session(); assert.ok(run(se, 'apt-get install xyzpaket').out.includes('E: Tidak dapat menemukan paket xyzpaket'));
});
t('perintah tidak dikenal: command not found', () => {
  const se = session(); assert.equal(run(se, 'foo').out, 'bash: foo: command not found\n');
});
t('clear dan exit', () => {
  const se = session(); assert.equal(run(se, 'clear').clear, true); assert.equal(run(se, 'exit').exit, true);
});
t('mkdir, touch, echo > file, cat: alur membuat file', () => {
  const se = session(); run(se, 'cd Projects');
  run(se, 'mkdir baru'); run(se, 'touch baru/a.txt');
  run(se, 'echo halo dunia > baru/a.txt');
  assert.equal(run(se, 'cat baru/a.txt').out, 'halo dunia\n');
  assert.ok(run(se, 'mkdir baru').out.includes('Berkas sudah ada'));
});
t('redirect ke folder tidak ada ditolak', () => {
  const se = session(); assert.ok(run(se, 'echo x > tidak/ada.txt').out.includes('Tidak ada berkas atau folder seperti itu'));
});
t('rm folder tanpa -r ditolak; rm -r menghapus', () => {
  const se = session(); run(se, 'cd Projects');
  run(se, 'mkdir baru2');
  assert.ok(run(se, 'rm baru2').out.includes('pakai rm -r'));
  run(se, 'rm -r baru2');
  assert.equal(S.getNode(se.fs, S.HOME + '/Projects/baru2'), null);
});
t('rm file menghapus berkas', () => {
  const se = session(); run(se, 'cd Projects'); run(se, 'touch tmp.txt'); run(se, 'rm tmp.txt');
  assert.equal(S.getNode(se.fs, S.HOME + '/Projects/tmp.txt'), null);
});
t('folder sistem dan home tidak bisa dihapus', () => {
  const se = session();
  assert.ok(run(se, 'rm -r /').out.includes('tidak boleh menghapus'));
  assert.ok(run(se, 'rm -r ~').out.includes('tidak boleh menghapus'));
  assert.ok(run(se, 'rm -r /home').out.includes('tidak boleh menghapus'));
  assert.ok(S.getNode(se.fs, S.HOME));
});
t('tampilan prompt memakai ~', () => { assert.equal(S.displayPath(S.HOME), '~'); assert.equal(S.displayPath(S.HOME + '/Projects'), '~/Projects'); });
t('filesystem tersimpan dan dimuat ulang', () => {
  const store = {}; const storage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } };
  const se = session(); run(se, 'cd Projects'); run(se, 'mkdir simpan'); S.saveFs(storage, se.fs);
  const loaded = S.loadFs(storage);
  assert.ok(S.getNode(loaded, S.HOME + '/Projects/simpan'));
});

console.log(`\nLulus ${pass}, gagal ${fail}`);
process.exit(fail ? 1 : 0);
