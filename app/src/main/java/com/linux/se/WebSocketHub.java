package com.linux.se;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * WebSocket (RFC 6455) sederhana untuk multiplayer lokal jaringan.
 * Pesan teks dari satu klien diteruskan ke semua klien lain dalam room yang sama.
 * Tanpa dependensi luar; base64 dan SHA-1 memakai java.security (API 24 aman).
 */
final class WebSocketHub {
    private static final String GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
    private static final int MAX_PAYLOAD = 64 * 1024;
    /** Satu ruang = dua pemain (permainan dua orang). Pemain ketiga ditolak dengan 409. */
    static final int ROOM_MAX = 2;
    private static final Map<String, List<Conn>> rooms = new HashMap<>();

    private WebSocketHub() {
    }

    static final class Conn {
        final OutputStream out;
        final String room;

        Conn(OutputStream out, String room) {
            this.out = out;
            this.room = room;
        }
    }

    static boolean isUpgrade(Map<String, String> hdrs) {
        return "websocket".equalsIgnoreCase(hdrs.get("upgrade")) && hdrs.get("sec-websocket-key") != null;
    }

    /** Kunci Sec-WebSocket-Accept dari Sec-WebSocket-Key. */
    static String acceptKey(String key) throws IOException {
        try {
            MessageDigest sha1 = MessageDigest.getInstance("SHA-1");
            byte[] d = sha1.digest((key.trim() + GUID).getBytes(StandardCharsets.ISO_8859_1));
            return base64(d);
        } catch (Exception e) {
            throw new IOException("SHA-1 tidak tersedia", e);
        }
    }

    /** Layani satu koneksi sampai tertutup. Dipanggil dari thread koneksi. */
    static void serve(InputStream in, OutputStream out, String room, String key) throws IOException {
        if (count(room) >= ROOM_MAX) {
            byte[] body = "{\"error\":\"ruang penuh\"}".getBytes(StandardCharsets.UTF_8);
            String head = "HTTP/1.1 409 Conflict\r\nContent-Type: application/json\r\nContent-Length: " + body.length
                    + "\r\nConnection: close\r\n\r\n";
            out.write(head.getBytes(StandardCharsets.ISO_8859_1));
            out.write(body);
            out.flush();
            return;
        }
        String handshake = "HTTP/1.1 101 Switching Protocols\r\n"
                + "Upgrade: websocket\r\n"
                + "Connection: Upgrade\r\n"
                + "Sec-WebSocket-Accept: " + acceptKey(key) + "\r\n\r\n";
        out.write(handshake.getBytes(StandardCharsets.ISO_8859_1));
        out.flush();

        Conn me = new Conn(out, room);
        join(me);
        try {
            while (true) {
                int b0 = in.read();
                if (b0 < 0) break;
                int b1 = in.read();
                if (b1 < 0) break;
                int opcode = b0 & 0x0F;
                boolean masked = (b1 & 0x80) != 0;
                long len = b1 & 0x7F;
                if (len == 126) len = readN(in, 2);
                else if (len == 127) len = readN(in, 8);
                if (len < 0 || len > MAX_PAYLOAD) break;
                byte[] mask = new byte[4];
                if (masked) readFully(in, mask);
                byte[] payload = new byte[(int) len];
                readFully(in, payload);
                if (masked) for (int i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];

                if (opcode == 0x8) { // close
                    sendFrame(me, 0x8, new byte[0]);
                    break;
                }
                if (opcode == 0x9) { // ping -> pong
                    sendFrame(me, 0xA, payload);
                    continue;
                }
                if (opcode == 0x1) { // teks
                    broadcast(me, payload);
                }
            }
        } finally {
            leave(me);
        }
    }

    private static synchronized void join(Conn c) {
        rooms.computeIfAbsent(c.room, k -> new ArrayList<>()).add(c);
    }

    private static synchronized void leave(Conn c) {
        List<Conn> list = rooms.get(c.room);
        if (list != null) {
            list.remove(c);
            if (list.isEmpty()) rooms.remove(c.room);
        }
    }

    /** Jumlah klien di room (untuk uji dan status). */
    static synchronized int count(String room) {
        List<Conn> list = rooms.get(room);
        return list == null ? 0 : list.size();
    }

    private static void broadcast(Conn from, byte[] payload) {
        List<Conn> targets;
        synchronized (WebSocketHub.class) {
            targets = new ArrayList<>(rooms.getOrDefault(from.room, new ArrayList<>()));
        }
        for (Conn c : targets) {
            if (c == from) continue;
            try {
                sendFrame(c, 0x1, payload);
            } catch (IOException ignored) {
                // klien ini putus; biarkan loop-nya membersihkan diri
            }
        }
    }

    /** Kirim satu frame dari server (tanpa mask). */
    static void sendFrame(Conn c, int opcode, byte[] payload) throws IOException {
        ByteArrayBuilder b = new ByteArrayBuilder();
        b.add(0x80 | opcode);
        int n = payload.length;
        if (n < 126) {
            b.add(n);
        } else if (n <= 0xFFFF) {
            b.add(126);
            b.add(n >> 8);
            b.add(n & 0xFF);
        } else {
            b.add(127);
            for (int s = 56; s >= 0; s -= 8) b.add((int) ((long) n >> s) & 0xFF);
        }
        byte[] head = b.toArray();
        synchronized (c.out) {
            c.out.write(head);
            c.out.write(payload);
            c.out.flush();
        }
    }

    /** Kirim teks ke semua klien dalam room (dipakai server untuk pengumuman). */
    static void sendToRoom(String room, String text) {
        List<Conn> targets;
        synchronized (WebSocketHub.class) {
            targets = new ArrayList<>(rooms.getOrDefault(room, new ArrayList<>()));
        }
        byte[] data = text.getBytes(StandardCharsets.UTF_8);
        for (Conn c : targets) {
            try {
                sendFrame(c, 0x1, data);
            } catch (IOException ignored) {
            }
        }
    }

    private static long readN(InputStream in, int n) throws IOException {
        long v = 0;
        for (int i = 0; i < n; i++) {
            int b = in.read();
            if (b < 0) throw new IOException("koneksi putus");
            v = (v << 8) | b;
        }
        return v;
    }

    private static void readFully(InputStream in, byte[] buf) throws IOException {
        int off = 0;
        while (off < buf.length) {
            int r = in.read(buf, off, buf.length - off);
            if (r < 0) throw new IOException("koneksi putus");
            off += r;
        }
    }

    private static final class ByteArrayBuilder {
        private byte[] buf = new byte[16];
        private int n = 0;

        void add(int v) {
            if (n == buf.length) {
                byte[] nb = new byte[buf.length * 2];
                System.arraycopy(buf, 0, nb, 0, n);
                buf = nb;
            }
            buf[n++] = (byte) v;
        }

        byte[] toArray() {
            byte[] out = new byte[n];
            System.arraycopy(buf, 0, out, 0, n);
            return out;
        }
    }

    private static final char[] B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".toCharArray();

    static String base64(byte[] data) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < data.length; i += 3) {
            int b0 = data[i] & 0xFF;
            int b1 = i + 1 < data.length ? data[i + 1] & 0xFF : 0;
            int b2 = i + 2 < data.length ? data[i + 2] & 0xFF : 0;
            sb.append(B64[b0 >> 2]);
            sb.append(B64[((b0 & 3) << 4) | (b1 >> 4)]);
            sb.append(i + 1 < data.length ? B64[((b1 & 15) << 2) | (b2 >> 6)] : '=');
            sb.append(i + 2 < data.length ? B64[b2 & 63] : '=');
        }
        return sb.toString();
    }
}
