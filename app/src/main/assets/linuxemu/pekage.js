/* pekage.js: daftar aplikasi dan game. Tambah game dengan LinuxPkg.add({...}).
 * Setiap game punya:
 *   id, name, icon (emoji), width, height
 *   init(state)            -> membuat keadaan awal
 *   update(state, input)   -> satu langkah (dipanggil ~60x per detik)
 *   draw(ctx, state)       -> menggambar ke canvas
 * input: { keys: Set berisi nama tombol, click: {x,y}|null, pointer: {x,y} }
 */
(function (root) {
  const list = [];
  const LinuxPkg = {
    add(pkg) {
      if (!pkg || !pkg.id || typeof pkg.init !== 'function') throw new Error('paket tidak valid');
      if (list.some(p => p.id === pkg.id)) throw new Error('id sudah ada: ' + pkg.id);
      list.push(pkg);
      return pkg;
    },
    all() { return list.slice(); },
    get(id) { return list.find(p => p.id === id) || null; }
  };

  // ---- Snake (satu pemain: panah atau WASD) ----
  LinuxPkg.add({
    id: 'snake', name: 'Ular', icon: '🐍', width: 320, height: 260,
    init() {
      return { cells: 16, grid: 16, snake: [{x: 6, y: 8}, {x: 5, y: 8}, {x: 4, y: 8}], dir: {x: 1, y: 0},
               next: {x: 1, y: 0}, food: {x: 11, y: 8}, score: 0, over: false, timer: 0, speed: 8 };
    },
    update(s, input) {
      const k = input.keys;
      if (k.has('ArrowUp') || k.has('w')) { if (s.dir.y === 0) s.next = {x: 0, y: -1}; }
      if (k.has('ArrowDown') || k.has('s')) { if (s.dir.y === 0) s.next = {x: 0, y: 1}; }
      if (k.has('ArrowLeft') || k.has('a')) { if (s.dir.x === 0) s.next = {x: -1, y: 0}; }
      if (k.has('ArrowRight') || k.has('d')) { if (s.dir.x === 0) s.next = {x: 1, y: 0}; }
      if (k.has('r') && s.over) Object.assign(s, LinuxPkg.get('snake').init());
      if (s.over) return;
      s.timer++;
      if (s.timer < s.speed) return;
      s.timer = 0;
      s.dir = s.next;
      const head = {x: s.snake[0].x + s.dir.x, y: s.snake[0].y + s.dir.y};
      const hitWall = head.x < 0 || head.y < 0 || head.x >= s.grid || head.y >= s.grid;
      const hitSelf = s.snake.some(p => p.x === head.x && p.y === head.y);
      if (hitWall || hitSelf) { s.over = true; return; }
      s.snake.unshift(head);
      if (head.x === s.food.x && head.y === s.food.y) {
        s.score++;
        s.food = snakeFood(s);
      } else {
        s.snake.pop();
      }
    },
    draw(ctx, s, size) {
      const c = size / s.grid;
      ctx.fillStyle = '#050914'; ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#ffd166'; ctx.fillRect(s.food.x * c + 2, s.food.y * c + 2, c - 4, c - 4);
      ctx.fillStyle = '#06d6a0';
      s.snake.forEach(p => ctx.fillRect(p.x * c + 1, p.y * c + 1, c - 2, c - 2));
      ctx.fillStyle = '#e7ecff'; ctx.font = '14px system-ui';
      ctx.fillText('Skor: ' + s.score, 6, 16);
      if (s.over) ctx.fillText('Kalah. Tekan R untuk main lagi', 6, size / 2);
    }
  });

  // Makanan di tempat yang tidak tertutup ular
  function snakeFood(s) {
    for (let i = 0; i < 500; i++) {
      const p = {x: Math.floor(Math.random() * s.grid), y: Math.floor(Math.random() * s.grid)};
      if (!s.snake.some(q => q.x === p.x && q.y === p.y)) return p;
    }
    return {x: 0, y: 0};
  }
  LinuxPkg.snakeFood = snakeFood;

  // ---- Pong (dua pemain di satu keyboard: W/S dan Panah atas/bawah) ----
  LinuxPkg.add({
    id: 'pong', name: 'Pong 2 Pemain', icon: '🏓', width: 320, height: 200,
    init() {
      return { w: 320, h: 200, p1: 80, p2: 80, bx: 160, by: 100, vx: 2.5, vy: 1.5, s1: 0, s2: 0 };
    },
    update(s, input) {
      const k = input.keys, step = 4, H = 40;
      if (k.has('w')) s.p1 -= step;
      if (k.has('s')) s.p1 += step;
      if (k.has('ArrowUp')) s.p2 -= step;
      if (k.has('ArrowDown')) s.p2 += step;
      s.p1 = Math.max(0, Math.min(s.h - H, s.p1));
      s.p2 = Math.max(0, Math.min(s.h - H, s.p2));
      s.bx += s.vx; s.by += s.vy;
      if (s.by < 0 || s.by > s.h) s.vy = -s.vy;
      if (s.bx < 12 && s.by > s.p1 && s.by < s.p1 + H && s.vx < 0) s.vx = -s.vx;
      if (s.bx > s.w - 12 && s.by > s.p2 && s.by < s.p2 + H && s.vx > 0) s.vx = -s.vx;
      if (s.bx < 0) { s.s2++; reset(s, 1); }
      if (s.bx > s.w) { s.s1++; reset(s, -1); }
    },
    draw(ctx, s) {
      ctx.fillStyle = '#050914'; ctx.fillRect(0, 0, s.w, s.h);
      ctx.fillStyle = '#e7ecff';
      ctx.fillRect(4, s.p1, 6, 40); ctx.fillRect(s.w - 10, s.p2, 6, 40);
      ctx.fillRect(s.bx - 4, s.by - 4, 8, 8);
      ctx.font = '16px system-ui';
      ctx.fillText(String(s.s1), 60, 22); ctx.fillText(String(s.s2), s.w - 80, 22);
      ctx.font = '11px system-ui';
      ctx.fillText('W/S  |  Panah atas/bawah', 90, s.h - 8);
    }
  });
  function reset(s, dir) { s.bx = s.w / 2; s.by = s.h / 2; s.vx = 2.5 * dir; s.vy = 1.5; }
  LinuxPkg.pongReset = reset;

  // ---- Tic-Tac-Toe (dua pemain bergiliran dengan mouse; cursor di sel) ----
  LinuxPkg.add({
    id: 'tictactoe', name: 'Tic-Tac-Toe', icon: '❌', width: 300, height: 300,
    init() { return { board: Array(9).fill(''), turn: 'X', winner: null, draw: false }; },
    update(s, input) {
      if (input.keys.has('r')) Object.assign(s, LinuxPkg.get('tictactoe').init());
      if (!input.click || s.winner || s.draw) return;
      const i = ticCell(input.click.x, input.click.y);
      if (i < 0 || s.board[i]) return;
      s.board[i] = s.turn;
      const w = ticWinner(s.board);
      if (w) s.winner = w;
      else if (s.board.every(Boolean)) s.draw = true;
      else s.turn = s.turn === 'X' ? 'O' : 'X';
    },
    draw(ctx, s, size) {
      const c = size / 3;
      ctx.fillStyle = '#050914'; ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = '#2a3558';
      for (let i = 1; i < 3; i++) {
        ctx.beginPath(); ctx.moveTo(i * c, 0); ctx.lineTo(i * c, size); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i * c); ctx.lineTo(size, i * c); ctx.stroke();
      }
      ctx.font = Math.floor(c * 0.6) + 'px system-ui'; ctx.fillStyle = '#e7ecff'; ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      s.board.forEach((v, i) => {
        if (v) ctx.fillText(v, (i % 3) * c + c / 2, Math.floor(i / 3) * c + c / 2);
      });
      ctx.textAlign = 'left';
      ctx.font = '13px system-ui';
      const msg = s.winner ? 'Pemenang: ' + s.winner : s.draw ? 'Seri' : 'Giliran: ' + s.turn;
      ctx.fillText(msg + '  (R = ulang)', 6, size - 6);
    }
  });
  function ticCell(x, y) {
    const c = 300 / 3;
    if (x < 0 || y < 0 || x >= 300 || y >= 300) return -1;
    return Math.floor(y / c) * 3 + Math.floor(x / c);
  }
  function ticWinner(b) {
    const L = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
    for (const [a, c, d] of L) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
    return null;
  }
  LinuxPkg.ticCell = ticCell;
  LinuxPkg.ticWinner = ticWinner;

  // ---- Tic-Tac-Toe Online (dua pemain lewat jaringan, room dari ?room=) ----
  // Aturan: pemain dengan id lebih kecil memegang X. Langkah dikirim lewat LinuxNet.
  function tttApply(s, i) {
    if (i < 0 || i > 8 || s.board[i] || s.winner || s.draw) return false;
    s.board[i] = s.turn;
    const w = ticWinner(s.board);
    if (w) s.winner = w;
    else if (s.board.every(Boolean)) s.draw = true;
    else s.turn = s.turn === 'X' ? 'O' : 'X';
    return true;
  }
  function tttReset(s) { s.board = Array(9).fill(''); s.turn = 'X'; s.winner = null; s.draw = false; }
  function tttOnNet(s, msg) {
    if (!msg || typeof msg.t !== 'string' || !msg.from && msg.t !== 'hello') return;
    if (msg.t === 'hello') {
      // hanya satu lawan; hello dari orang lain atau hello ulang diabaikan (tidak ada balasan berulang)
      if (!msg.id || msg.id === s.id || s.peerId) return;
      s.peerId = msg.id;
      s.role = s.id < msg.id ? 'X' : 'O';
      s.status = 'lawan ditemukan. Kamu: ' + s.role;
      if (s.net) s.net.send({ t: 'hello', id: s.id });
    } else if (msg.t === 'move' && msg.from === s.peerId && s.role && s.turn !== s.role) {
      tttApply(s, msg.i);
    } else if (msg.t === 'reset' && msg.from === s.peerId) {
      tttReset(s);
    }
  }
  LinuxPkg.tttApply = tttApply;
  LinuxPkg.tttOnNet = tttOnNet;
  LinuxPkg.add({
    id: 'tictactoe-online', name: 'Tic-Tac-Toe Online', icon: '🌐', width: 300, height: 330,
    init() {
      const room = (typeof location !== 'undefined' && new URLSearchParams(location.search).get('room')) || 'meja1';
      return { board: Array(9).fill(''), turn: 'X', winner: null, draw: false, room,
               id: Math.random().toString(36).slice(2, 10), net: null, role: null, peerId: null,
               status: 'menghubungkan...' };
    },
    update(s, input) {
      if (!s.net && root.LinuxNet) {
        s.net = root.LinuxNet.join(s.room, msg => tttOnNet(s, msg), st => { s.status = st; });
        s.net.send({ t: 'hello', id: s.id });
      }
      if (input.keys.has('r') && (s.winner || s.draw)) {
        tttReset(s);
        if (s.net) s.net.send({ t: 'reset', from: s.id });
      }
      if (!input.click || s.winner || s.draw) return;
      if (!s.role) return;
      if (s.turn !== s.role) return;
      const i = ticCell(input.click.x, input.click.y);
      if (tttApply(s, i) && s.net) s.net.send({ t: 'move', i, from: s.id });
    },
    draw(ctx, s, size) {
      const c = size / 3;
      ctx.fillStyle = '#050914'; ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = '#2a3558';
      for (let i = 1; i < 3; i++) {
        ctx.beginPath(); ctx.moveTo(i * c, 0); ctx.lineTo(i * c, size); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i * c); ctx.lineTo(size, i * c); ctx.stroke();
      }
      ctx.font = Math.floor(c * 0.6) + 'px system-ui'; ctx.fillStyle = '#e7ecff';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      s.board.forEach((v, i) => { if (v) ctx.fillText(v, (i % 3) * c + c / 2, Math.floor(i / 3) * c + c / 2); });
      ctx.textAlign = 'left'; ctx.font = '12px system-ui';
      const msg = s.winner ? 'Pemenang: ' + s.winner : s.draw ? 'Seri' : (s.role ? 'Giliran: ' + s.turn : s.status);
      ctx.fillText(msg, 6, size - 20);
      ctx.fillText('Ruang: ' + s.room + '  (R = ulang)', 6, size - 6);
    }
  });

  root.LinuxPkg = LinuxPkg;
})(typeof window !== 'undefined' ? window : globalThis);
