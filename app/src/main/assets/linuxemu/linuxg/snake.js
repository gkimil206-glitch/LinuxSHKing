/* linuxg/snake.js - contoh game multiplayer (Snake).
 * Multiplayer lewat BroadcastChannel: pemain di tab/jendela browser yang sama
 * pada satu perangkat bisa main bareng. Untuk online antar HP, perlu server WebSocket.
 */
window.LXGAMES = window.LXGAMES || {};
window.LXGAMES.snake = {
  title: 'Snake Multiplayer',
  start(g) {
    const N = 20;
    const CELL = g.W / N;
    const ROWS = Math.floor(g.H / CELL);
    const COLORS = ['#4ade80', '#60a5fa', '#f472b6', '#facc15', '#c084fc', '#fb923c'];
    const color = COLORS[parseInt(g.id, 36) % COLORS.length];
    const KEYS = {
      ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1],
      ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0]
    };
    const STEP = 120, SEND = 100;

    const me = {
      body: [{ x: 3 + (parseInt(g.id, 36) % 10), y: 3 }],
      dir: { x: 1, y: 0 }, alive: true, dead: 0
    };
    const others = {};
    let food = { x: 10, y: 7 };
    let acc = 0, sendAcc = 0;

    const turn = (dx, dy) => {
      if (dx === 0 && dy === 0) return;
      if (dx === -me.dir.x && dy === -me.dir.y) return; // tidak boleh putar balik
      me.dir = { x: dx, y: dy };
    };

    g.on('key', (k, type) => {
      if (type !== 'down') return;
      const d = KEYS[k] || KEYS[k.toLowerCase()];
      if (d) turn(d[0], d[1]);
    });

    g.on('pointer', (x, y, type) => {
      if (type !== 'click' || !me.alive) return;
      const hx = me.body[0].x * CELL + CELL / 2;
      const hy = me.body[0].y * CELL + CELL / 2;
      const dx = x - hx, dy = y - hy;
      if (Math.abs(dx) > Math.abs(dy)) turn(Math.sign(dx), 0);
      else turn(0, Math.sign(dy));
    });

    g.on('net', (m, from) => {
      if (m && m.t === 's') others[from] = { body: m.body, color: m.c, alive: m.a, at: performance.now() };
    });

    const placeFood = () => {
      food = { x: Math.floor(Math.random() * N), y: Math.floor(Math.random() * ROWS) };
    };
    const respawn = () => {
      me.body = [{ x: Math.floor(Math.random() * N), y: Math.floor(Math.random() * ROWS) }];
      me.dir = { x: 1, y: 0 };
      me.alive = true;
    };
    const occupied = (x, y) => Object.values(others).some(o =>
      o && o.alive && o.body.some(b => b.x === x && b.y === y));

    const stepGame = () => {
      if (!me.alive) {
        if (++me.dead > 20) { me.dead = 0; respawn(); }
        return;
      }
      const h = { x: me.body[0].x + me.dir.x, y: me.body[0].y + me.dir.y };
      const hitWall = h.x < 0 || h.y < 0 || h.x >= N || h.y >= ROWS;
      const hitSelf = me.body.some(b => b.x === h.x && b.y === h.y);
      if (hitWall || hitSelf || occupied(h.x, h.y)) { me.alive = false; return; }
      me.body.unshift(h);
      if (h.x === food.x && h.y === food.y) placeFood();
      else me.body.pop();
    };

    const drawSnake = (c, body, col) => {
      c.fillStyle = col;
      body.forEach(b => c.fillRect(b.x * CELL + 2, b.y * CELL + 2, CELL - 4, CELL - 4));
    };

    const draw = () => {
      const c = g.g2d;
      c.fillStyle = '#0b1020';
      c.fillRect(0, 0, g.W, g.H);
      c.fillStyle = '#ef4444';
      c.fillRect(food.x * CELL + 6, food.y * CELL + 6, CELL - 12, CELL - 12);
      Object.values(others).forEach(o => { if (o && o.alive) drawSnake(c, o.body, o.color); });
      if (me.alive) drawSnake(c, me.body, color);
      c.fillStyle = '#e5e7eb';
      c.font = '14px monospace';
      c.fillText(`panjang ${me.body.length} · pemain ${Object.keys(others).length + 1}`, 8, 18);
      if (!me.alive) { c.fillStyle = '#fca5a5'; c.fillText('mati, respawn...', 8, 36); }
    };

    return {
      tick(dt) {
        acc += dt; sendAcc += dt;
        const now = performance.now();
        for (const k of Object.keys(others)) if (now - others[k].at > 3000) delete others[k];
        if (acc >= STEP) { acc = 0; stepGame(); }
        if (sendAcc >= SEND) {
          sendAcc = 0;
          g.send({ t: 's', body: me.body, c: color, a: me.alive });
        }
        draw();
      }
    };
  }
};
