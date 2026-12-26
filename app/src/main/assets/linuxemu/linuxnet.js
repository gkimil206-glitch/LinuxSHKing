/* linuxnet.js: klien WebSocket untuk multiplayer lewat server LinuxSHKing (/ws?room=NAMA). */
(function (root) {
  function join(room, onMessage, onStatus, baseUrl) {
    let base = baseUrl;
    if (!base && root.location) {
      const proto = root.location.protocol === 'https:' ? 'wss:' : 'ws:';
      base = proto + '//' + root.location.host;
    }
    const ws = new root.WebSocket(base + '/ws?room=' + encodeURIComponent(room));
    const pending = []; // pesan yang dikirim sebelum koneksi terbuka disimpan dulu
    ws.onopen = () => {
      onStatus && onStatus('terhubung');
      while (pending.length) ws.send(pending.shift());
    };
    ws.onmessage = e => {
      let msg = null;
      try { msg = JSON.parse(e.data); } catch (err) { return; }
      onMessage(msg);
    };
    ws.onclose = () => onStatus && onStatus('putus');
    return {
      send(obj) {
        const data = JSON.stringify(obj);
        if (ws.readyState === 1) ws.send(data);
        else if (ws.readyState === 0) pending.push(data);
      },
      close() { ws.close(); },
      socket: ws
    };
  }
  root.LinuxNet = { join };
})(typeof window !== 'undefined' ? window : globalThis);
