const vm = require('vm'), fs = require('fs'), assert = require('assert');
const ctx = vm.createContext({ console, TextEncoder, crypto: globalThis.crypto, Math, JSON, Set, Array, Object, Error, Number, String, Map, setTimeout });
for (const f of ['linuxemu/linuxnet.js', 'linuxemu/pekage.js', 'linuxemu/linuxapp.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
const LinuxPkg = ctx.LinuxPkg, LinuxEmu = ctx.LinuxEmu, auth = LinuxEmu.auth;
let pass = 0, fail = 0;
async function t(name, fn) { try { await fn(); pass++; console.log('PASS', name); } catch (e) { fail++; console.log('FAIL', name, '-', e.message); } }
function store() { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, _m: m }; }
const keys = (...k) => ({ keys: new Set(k), click: null, pointer: {x:0,y:0} });

(async () => {
  // ---- login ----
  await t('daftar lalu sesi tersimpan', async () => {
    const s = store();
    const u = await auth.register(s, 'budi_1', 'rahasia');
    assert.equal(u, 'budi_1'); assert.equal(auth.session(s), 'budi_1');
  });
  await t('sesi tetap ada setelah "reload" (store sama)', async () => {
    const s = store(); await auth.register(s, 'ani', 'pw1234');
    const reloaded = { getItem: k => s.getItem(k) }; // simulasi buka ulang halaman
    assert.equal(auth.session(reloaded), 'ani');
  });
  await t('kata sandi salah ditolak', async () => {
    const s = store(); await auth.register(s, 'cici', 'benar1');
    await assert.rejects(auth.login(s, 'cici', 'salah'), /salah/);
  });
  await t('login benar berhasil', async () => {
    const s = store(); await auth.register(s, 'dedi', 'kunci12');
    auth.logout(s);
    assert.equal(auth.session(s), null);
    assert.equal(await auth.login(s, 'dedi', 'kunci12'), 'dedi');
  });
  await t('keluar menghapus sesi', async () => {
    const s = store(); await auth.register(s, 'eka', 'abcd1'); auth.logout(s); assert.equal(auth.session(s), null);
  });
  await t('kata sandi tidak disimpan polos', async () => {
    const s = store(); await auth.register(s, 'fani', 'rahasia-sekali');
    assert.ok(!s._m['linuxemu.users'].includes('rahasia-sekali'));
  });
  await t('nama pengguna dan kata sandi divalidasi', async () => {
    const s = store();
    await assert.rejects(auth.register(s, 'a', 'pw1234'), /3-20/);
    await assert.rejects(auth.register(s, 'gina', 'ab'), /minimal 4/);
    await auth.register(s, 'hadi', 'pw1234');
    await assert.rejects(auth.register(s, 'hadi', 'pw1234'), /sudah dipakai/);
  });

  // ---- registri paket ----
  await t('registri berisi snake, pong, tictactoe', () => {
    const ids = LinuxPkg.all().map(p => p.id).sort();
    assert.deepEqual(ids, ['pong', 'snake', 'tictactoe', 'tictactoe-online']);
  });
  await t('paket baru bisa ditambah, id ganda ditolak', () => {
    LinuxPkg.add({ id: 'uji', name: 'Uji', icon: 'x', width: 10, height: 10, init: () => ({}), update() {}, draw() {} });
    assert.ok(LinuxPkg.get('uji'));
    assert.throws(() => LinuxPkg.add({ id: 'uji', init: () => ({}) }), /sudah ada/);
    assert.throws(() => LinuxPkg.add({ id: 'rusak' }), /tidak valid/);
  });

  // ---- snake ----
  await t('ular bergerak maju tiap langkah', () => {
    const g = LinuxPkg.get('snake'); const s = g.init(); const h0 = s.snake[0].x;
    for (let i = 0; i < s.speed; i++) g.update(s, keys());
    assert.equal(s.snake[0].x, h0 + 1);
  });
  await t('panah ke atas mengubah arah', () => {
    const g = LinuxPkg.get('snake'); const s = g.init();
    for (let i = 0; i < s.speed; i++) g.update(s, keys('ArrowUp'));
    assert.equal(s.dir.y, -1);
  });
  await t('makan makanan menambah skor dan panjang', () => {
    const g = LinuxPkg.get('snake'); const s = g.init();
    s.food = { x: s.snake[0].x + 1, y: s.snake[0].y };
    const len = s.snake.length;
    for (let i = 0; i < s.speed; i++) g.update(s, keys());
    assert.equal(s.score, 1); assert.equal(s.snake.length, len + 1);
  });
  await t('menabrak dinding membuat kalah', () => {
    const g = LinuxPkg.get('snake'); const s = g.init();
    s.snake = [{x: 15, y: 8}, {x: 14, y: 8}]; s.dir = {x: 1, y: 0}; s.next = s.dir;
    for (let i = 0; i < s.speed; i++) g.update(s, keys());
    assert.equal(s.over, true);
  });
  await t('tombol R mengulang setelah kalah', () => {
    const g = LinuxPkg.get('snake'); const s = g.init(); s.over = true;
    g.update(s, keys('r')); assert.equal(s.over, false); assert.equal(s.score, 0);
  });

  // ---- pong ----
  await t('bola memantul dari bingkai atas', () => {
    const g = LinuxPkg.get('pong'); const s = g.init(); s.by = 1; s.vy = -2; s.vx = 0.1;
    g.update(s, keys()); assert.ok(s.vy > 0);
  });
  await t('pemain 1 (W) menggerakkan bat kiri', () => {
    const g = LinuxPkg.get('pong'); const s = g.init(); const y0 = s.p1;
    g.update(s, keys('w')); assert.ok(s.p1 < y0);
  });
  await t('pemain 2 (panah bawah) menggerakkan bat kanan', () => {
    const g = LinuxPkg.get('pong'); const s = g.init(); const y0 = s.p2;
    g.update(s, keys('ArrowDown')); assert.ok(s.p2 > y0);
  });
  await t('bola lewat sisi kanan: pemain 1 dapat skor', () => {
    const g = LinuxPkg.get('pong'); const s = g.init(); s.bx = s.w + 1; s.by = 0; s.vx = 1; s.vy = 0;
    g.update(s, keys()); assert.equal(s.s1, 1);
  });

  // ---- tic-tac-toe ----
  await t('klik sel memberi tanda bergantian X dan O', () => {
    const g = LinuxPkg.get('tictactoe'); const s = g.init();
    g.update(s, { keys: new Set(), click: { x: 10, y: 10 }, pointer: {x:0,y:0} });
    g.update(s, { keys: new Set(), click: { x: 150, y: 10 }, pointer: {x:0,y:0} });
    assert.equal(s.board[0], 'X'); assert.equal(s.board[1], 'O');
  });
  await t('sel terisi tidak bisa diklik lagi', () => {
    const g = LinuxPkg.get('tictactoe'); const s = g.init();
    g.update(s, { keys: new Set(), click: { x: 10, y: 10 }, pointer: {x:0,y:0} });
    g.update(s, { keys: new Set(), click: { x: 10, y: 10 }, pointer: {x:0,y:0} });
    assert.equal(s.board[0], 'X'); assert.equal(s.turn, 'O');
  });
  await t('tiga berjajar menentukan pemenang', () => {
    const g = LinuxPkg.get('tictactoe'); const s = g.init();
    const clicks = [[10,10],[10,100],[150,10],[150,100],[290,10]]; // X di 0,1,2
    for (const [x, y] of clicks) g.update(s, { keys: new Set(), click: { x, y }, pointer: {x:0,y:0} });
    assert.equal(s.winner, 'X');
  });
  await t('papan penuh tanpa pemenang = seri', () => {
    assert.equal(LinuxPkg.ticWinner(['X','O','X','X','O','O','O','X','X']), null);
    const g = LinuxPkg.get('tictactoe'); const s = g.init();
    s.board = ['X','O','X','X','O','O','O','X',''];
    g.update(s, { keys: new Set(), click: { x: 290, y: 290 }, pointer: {x:0,y:0} });
    assert.equal(s.draw, true);
  });
  await t('garis diagonal dihitung menang', () => {
    assert.equal(LinuxPkg.ticWinner(['O','X','X','X','O','','X','','O']), 'O');
  });

  // ---- game jaringan: bus pesan palsu meniru server room (maks 2 pemain per room) ----
  let roomSeq = 0;
  function makeBus() {
    const rooms = {}; const queue = [];
    return {
      join(room, onMessage) {
        const c = { room, onMessage };
        rooms[room] = rooms[room] || [];
        if (rooms[room].length >= 2) throw new Error('ruang penuh');
        rooms[room].push(c);
        return { send(obj) { for (const o of rooms[room]) if (o !== c) queue.push([o, obj]); },
                 close() { rooms[room] = rooms[room].filter(x => x !== c); } };
      },
      flush() {
        let n = 0;
        while (queue.length) {
          if (++n > 500) throw new Error('pesan berputar tanpa henti');
          const [c, m] = queue.shift(); c.onMessage(JSON.parse(JSON.stringify(m)));
        }
        return n;
      }
    };
  }
  const bus = makeBus();
  ctx.LinuxNet = bus;
  const G = () => LinuxPkg.get('tictactoe-online');
  const click = i => ({ keys: new Set(), click: { x: (i % 3) * 100 + 50, y: Math.floor(i / 3) * 100 + 50 }, pointer: {x:0,y:0} });
  const noKey = k => ({ keys: new Set([k]), click: null, pointer: {x:0,y:0} });
  function pair(idA, idB) {
    const room = 'uji-' + (++roomSeq);
    const a = G().init(), b = G().init();
    a.room = b.room = room; a.id = idA; b.id = idB;
    G().update(a, click(0)); G().update(b, click(0));
    bus.flush();
    return { a, b };
  }

  await t('tic-tac-toe online: dua pemain saling terhubung dan dapat peran', () => {
    const { a, b } = pair('aaa', 'bbb');
    assert.equal(a.role, 'X'); assert.equal(b.role, 'O');
    assert.equal(a.peerId, 'bbb'); assert.equal(b.peerId, 'aaa');
  });
  await t('langkah X tampil di layar lawan dan giliran berganti', () => {
    const { a, b } = pair('p1', 'p2');
    G().update(a, click(0)); bus.flush();
    assert.equal(b.board[0], 'X'); assert.equal(b.turn, 'O');
  });
  await t('pemain di luar gilirannya tidak bisa melangkah', () => {
    const { a, b } = pair('q1', 'q2');
    G().update(a, click(0)); bus.flush();
    G().update(a, click(2)); bus.flush(); // giliran O, X tidak boleh
    assert.equal(a.board[2], ''); assert.equal(b.board[2], '');
  });
  await t('X menang dan pemenang tampil di kedua layar', () => {
    const { a, b } = pair('r1', 'r2');
    for (const [pl, i] of [[a,0],[b,3],[a,1],[b,4],[a,2]]) { G().update(pl, click(i)); bus.flush(); }
    assert.equal(a.winner, 'X'); assert.equal(b.winner, 'X');
  });
  await t('R mengulang dan dikirim ke lawan setelah selesai', () => {
    const { a, b } = pair('s1', 's2');
    for (const [pl, i] of [[a,0],[b,3],[a,1],[b,4],[a,2]]) { G().update(pl, click(i)); bus.flush(); }
    G().update(a, noKey('r')); bus.flush();
    assert.equal(a.winner, null); assert.equal(b.winner, null);
    assert.deepEqual(b.board, Array(9).fill(''));
  });
  await t('pesan dari orang luar (bukan lawan) diabaikan', () => {
    const { a, b } = pair('t1', 't2');
    G().update(a, click(0)); bus.flush();
    LinuxPkg.tttOnNet(b, { t: 'move', i: 8, from: 'orang-lain' });
    assert.equal(b.board[8], '');
  });
  await t('hello berulang tidak memicu balasan tanpa henti', () => {
    const { a, b } = pair('u1', 'u2');
    LinuxPkg.tttOnNet(a, { t: 'hello', id: 'u2' });
    LinuxPkg.tttOnNet(a, { t: 'hello', id: 'u2' });
    assert.ok(bus.flush() < 10);
    assert.equal(a.role, 'X');
  });

  console.log(`\nLulus ${pass}, gagal ${fail}`);
  process.exit(fail ? 1 : 0);
})();
