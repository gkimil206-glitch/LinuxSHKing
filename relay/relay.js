/* relay.js - server relay WebSocket untuk multiplayer LinuxEmu.
 * Tanpa dependensi npm. Butuh Node.js 18+.
 *
 * Jalankan:   node relay.js            (port 8787, atau: PORT=9000 node relay.js)
 * Klien:      ws://IP-SERVER:8787/?room=lobby1
 * Aturan:     pesan teks JSON diteruskan ke semua pemain lain di room yang sama,
 *             dibungkus {from, data}. Pengirim tidak menerima pesannya sendiri.
 */
const http = require('http');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 8787;
const MAX_PAYLOAD = 64 * 1024;   // byte per frame
const MAX_MSG_PER_SEC = 60;      // batas laju per koneksi
const MAX_ROOM_NAME = 40;
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

const rooms = new Map();         // nama room -> Set<client>

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('LinuxEmu relay OK. Hubungkan lewat WebSocket.\n');
});

server.on('upgrade', (req, sock, head) => {
  const key = req.headers['sec-websocket-key'];
  if (!key || (req.headers.upgrade || '').toLowerCase() !== 'websocket') {
    sock.destroy();
    return;
  }
  const url = new URL(req.url, 'http://x');
  const room = (url.searchParams.get('room') || 'lobby').slice(0, MAX_ROOM_NAME);
  const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');

  sock.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
  sock.setNoDelay(true);

  const client = {
    sock, room, id: crypto.randomBytes(4).toString('hex'),
    buf: head && head.length ? Buffer.from(head) : Buffer.alloc(0),
    msgTimes: [], closed: false
  };
  if (!rooms.has(room)) rooms.set(room, new Set());
  rooms.get(room).add(client);

  sock.on('data', d => {
    client.buf = Buffer.concat([client.buf, d]);
    parse(client);
  });
  const drop = () => leave(client);
  sock.on('close', drop);
  sock.on('error', drop);

  if (client.buf.length) parse(client);
});

function leave(c) {
  if (c.closed) return;
  c.closed = true;
  const set = rooms.get(c.room);
  if (set) {
    set.delete(c);
    if (!set.size) rooms.delete(c.room);
  }
  c.sock.destroy();
}

function kill(c) { leave(c); }

// Frame server -> klien (tidak di-mask)
function frame(op, payload) {
  const n = payload.length;
  let h;
  if (n < 126) {
    h = Buffer.from([0x80 | op, n]);
  } else if (n < 65536) {
    h = Buffer.alloc(4);
    h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(n, 2);
  } else {
    h = Buffer.alloc(10);
    h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2);
  }
  return Buffer.concat([h, payload]);
}

function parse(c) {
  for (;;) {
    const b = c.buf;
    if (b.length < 2) return;
    const fin = (b[0] & 0x80) !== 0;
    const op = b[0] & 0x0f;
    const masked = (b[1] & 0x80) !== 0;
    let len = b[1] & 0x7f;
    let off = 2;

    if (!masked) return kill(c);            // klien wajib mask (RFC 6455)
    if (len === 126) {
      if (b.length < 4) return;
      len = b.readUInt16BE(2); off = 4;
    } else if (len === 127) {
      if (b.length < 10) return;
      if (b.readUInt32BE(2) !== 0) return kill(c);
      len = b.readUInt32BE(6); off = 10;
    }
    if (len > MAX_PAYLOAD) return kill(c);
    if (b.length < off + 4 + len) return;  // tunggu data berikutnya

    const mask = b.subarray(off, off + 4);
    const payload = Buffer.alloc(len);
    for (let i = 0; i < len; i++) payload[i] = b[off + 4 + i] ^ mask[i & 3];
    c.buf = b.subarray(off + 4 + len);

    handle(c, fin, op, payload);
    if (c.closed) return;
  }
}

function handle(c, fin, op, payload) {
  if (op === 0x1) {                          // teks
    if (!fin) return kill(c);                // fragmentasi tidak didukung
    const now = Date.now();
    c.msgTimes = c.msgTimes.filter(t => now - t < 1000);
    if (c.msgTimes.length >= MAX_MSG_PER_SEC) return;   // buang, jangan putus
    c.msgTimes.push(now);

    let parsed;
    try { parsed = JSON.parse(payload.toString('utf8')); } catch (e) { return; }
    const out = frame(0x1, Buffer.from(JSON.stringify({ from: c.id, data: parsed.data !== undefined ? parsed.data : parsed })));
    const set = rooms.get(c.room);
    if (set) for (const other of set) if (other !== c && !other.closed) other.sock.write(out);
  } else if (op === 0x8) {                   // close
    try { c.sock.write(frame(0x8, Buffer.alloc(0))); } catch (e) { /* abaikan */ }
    kill(c);
  } else if (op === 0x9) {                   // ping -> pong
    c.sock.write(frame(0xA, payload));
  } else if (op === 0xA) {                   // pong, abaikan
  } else {
    kill(c);
  }
}

server.listen(PORT, () => console.log(`LinuxEmu relay listen di :${PORT}`));
