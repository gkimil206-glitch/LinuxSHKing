package com.linux.se;

import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Server HTTP statis untuk localhost (127.0.0.1), tanpa dependensi luar.
 * - Halaman utama "/" langsung menampilkan index.html (dicari di root, lalu di subfolder).
 * - Saat HTML dibuka, CSS dan JS lokal otomatis dimasukkan ke dalam HTML (preview langsung jadi).
 * - Gambar dan aset lain dilayani dari folder asalnya, dengan <base> agar path relatifnya benar.
 */
final class LocalWebServer {
    private static final int[] PORTS = {8080, 8081, 8082, 8083, 8084, 8085};
    private static final Pattern LINK_TAG = Pattern.compile("<link\\b[^>]*>", Pattern.CASE_INSENSITIVE);
    private static final Pattern SCRIPT_TAG = Pattern.compile(
            "<script\\b([^>]*)>\\s*</script\\s*>", Pattern.CASE_INSENSITIVE);
    private static final Pattern SCRIPT_SKIP = Pattern.compile(
            "\\basync\\b|\\bdefer\\b|type\\s*=\\s*[\"']?module", Pattern.CASE_INSENSITIVE);
    private static final Pattern REMOTE = Pattern.compile(
            "^(https?:|//|data:|blob:|mailto:|javascript:|#).*", Pattern.CASE_INSENSITIVE);

    private final File root;
    private volatile ServerSocket server;
    private volatile int port = -1;
    private ExecutorService pool;

    LocalWebServer(File root) {
        this.root = root;
    }

    int port() {
        return port;
    }

    synchronized boolean start() {
        if (server != null) return true;
        for (int p : PORTS) {
            try {
                ServerSocket ss = new ServerSocket();
                ss.setReuseAddress(true);
                ss.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), p));
                server = ss;
                port = p;
                break;
            } catch (IOException ignored) {
                // port dipakai, coba berikutnya
            }
        }
        if (server == null) return false;
        // cached: koneksi WebSocket bertahan lama, jangan sampai menghabiskan thread
        pool = Executors.newCachedThreadPool();
        final ServerSocket ss = server;
        Thread t = new Thread(() -> acceptLoop(ss), "maneh-http");
        t.setDaemon(true);
        t.start();
        return true;
    }

    private void acceptLoop(ServerSocket ss) {
        while (!ss.isClosed()) {
            try {
                final Socket s = ss.accept();
                pool.execute(() -> handle(s));
            } catch (IOException e) {
                if (ss.isClosed()) break;
            } catch (RuntimeException e) {
                break; // pool sudah ditutup
            }
        }
    }

    synchronized void stop() {
        ServerSocket ss = server;
        server = null;
        port = -1;
        try {
            if (ss != null) ss.close();
        } catch (IOException ignored) {
        }
        if (pool != null) pool.shutdownNow();
        pool = null;
    }

    private void handle(Socket s) {
        try (Socket sock = s) {
            sock.setSoTimeout(15000);
            InputStream in = new BufferedInputStream(sock.getInputStream());
            OutputStream out = sock.getOutputStream();
            String line = readLine(in);
            if (line == null) return;
            java.util.Map<String, String> hdrs = new java.util.HashMap<>();
            String h;
            while ((h = readLine(in)) != null && !h.isEmpty()) {
                int c = h.indexOf(':');
                if (c > 0) hdrs.put(h.substring(0, c).trim().toLowerCase(Locale.ROOT), h.substring(c + 1).trim());
            }
            String[] parts = line.split(" ");
            if (parts.length < 2) {
                reply(out, 400, "Bad Request", "text/plain; charset=utf-8", "400 Bad Request", false);
                return;
            }
            String method = parts[0];
            boolean head = "HEAD".equals(method);
            String target = parts[1];
            int cut = target.indexOf('?');
            if (cut >= 0) target = target.substring(0, cut);
            cut = target.indexOf('#');
            if (cut >= 0) target = target.substring(0, cut);
            String path = decode(target);
            if (path.isEmpty() || path.charAt(0) != '/') path = "/" + path;

            // WebSocket multiplayer: /ws?room=NAMA
            if (path.equals("/ws") && WebSocketHub.isUpgrade(hdrs)) {
                String room = queryParam(parts[1], "room");
                if (room == null || room.isEmpty()) room = "default";
                WebSocketHub.serve(in, out, room, hdrs.get("sec-websocket-key"));
                return;
            }
            // Endpoint AI (/api/...): body dibaca sesuai Content-Length
            if (path.startsWith("/api/auth/")) {
                byte[] body = readBody(in, hdrs);
                File home = ChatApi.homeDir(root);
                AccountApi.Reply r = AccountApi.handle(method, path, body, hdrs.get("cookie"), home);
                String extra = r.setCookie == null ? "" : "Set-Cookie: " + r.setCookie + "\r\n";
                replyExtra(out, r.code, r.status, "application/json; charset=utf-8", r.body, head, extra);
                return;
            }
            if (path.startsWith("/api/")) {
                byte[] body = new byte[0];
                String cl = hdrs.get("content-length");
                if (cl != null) {
                    int len = Math.min(Integer.parseInt(cl.trim()), 64 * 1024);
                    body = new byte[len];
                    int got = 0;
                    while (got < len) {
                        int n = in.read(body, got, len - got);
                        if (n < 0) break;
                        got += n;
                    }
                }
                ChatApi.Reply r = ChatApi.handle(method, path, body, root, previewDir());
                reply(out, r.code, r.status, "application/json; charset=utf-8", r.body, head);
                return;
            }
            if (!"GET".equals(method) && !head) {
                reply(out, 405, "Method Not Allowed", "text/plain; charset=utf-8", "405", false);
                return;
            }
            if (hidden(path)) {
                reply(out, 404, "Not Found", "text/plain; charset=utf-8", "404 Not Found", head);
                return;
            }
            // Halaman utama: index.html root, atau index.html pertama di subfolder (preview langsung)
            if ("/".equals(path)) {
                File pd = previewDir();
                if (pd != null) {
                    sendPage(out, new File(pd, "index.html"), head);
                    return;
                }
            }
            File f = resolveAny(path);
            if (f == null) {
                reply(out, 404, "Not Found", "text/plain; charset=utf-8", "404 Not Found", head);
                return;
            }
            if (f.isDirectory()) {
                if (!path.endsWith("/")) {
                    redirect(out, path + "/");
                    return;
                }
                File idx = new File(f, "index.html");
                if (idx.isFile()) {
                    sendPage(out, idx, head);
                } else {
                    listing(out, path, f, head);
                }
                return;
            }
            if (!f.isFile()) {
                reply(out, 404, "Not Found", "text/plain; charset=utf-8", "404 Not Found", head);
                return;
            }
            sendPage(out, f, head);
        } catch (IOException | RuntimeException ignored) {
            // koneksi putus atau request rusak, abaikan
        }
    }

    /** Baca body sesuai Content-Length (maks 64 KB). */
    private static byte[] readBody(InputStream in, java.util.Map<String, String> hdrs) throws IOException {
        String cl = hdrs.get("content-length");
        if (cl == null) return new byte[0];
        int len = Math.min(Integer.parseInt(cl.trim()), 64 * 1024);
        byte[] body = new byte[len];
        int got = 0;
        while (got < len) {
            int n = in.read(body, got, len - got);
            if (n < 0) break;
            got += n;
        }
        return body;
    }

    private void replyExtra(OutputStream out, int code, String status, String type, String body, boolean head,
                            String extraHeaders) throws IOException {
        byte[] b = body.getBytes(StandardCharsets.UTF_8);
        String hdr = "HTTP/1.1 " + code + " " + status + "\r\n"
                + "Content-Type: " + type + "\r\n"
                + "Content-Length: " + b.length + "\r\n"
                + "Cache-Control: no-store\r\n"
                + extraHeaders
                + "Connection: close\r\n\r\n";
        out.write(hdr.getBytes(StandardCharsets.ISO_8859_1));
        if (!head) out.write(b);
        out.flush();
    }

    /** Ambil nilai query (?a=1&b=2) dari target mentah. */
    static String queryParam(String rawTarget, String name) {
        int q = rawTarget.indexOf('?');
        if (q < 0) return null;
        for (String kv : rawTarget.substring(q + 1).split("&")) {
            int eq = kv.indexOf('=');
            String k = eq < 0 ? kv : kv.substring(0, eq);
            if (k.equals(name)) return eq < 0 ? "" : decode(kv.substring(eq + 1));
        }
        return null;
    }

    /** Baca satu baris header (byte demi byte) agar body tidak ikut terbaca. */
    private static String readLine(InputStream in) throws IOException {
        StringBuilder sb = new StringBuilder();
        int c;
        while ((c = in.read()) != -1) {
            if (c == '\n') break;
            if (c != '\r') sb.append((char) c);
        }
        if (c == -1 && sb.length() == 0) return null;
        return sb.toString();
    }

    /** Cari index.html di subfolder (paling dangkal dulu, sampai 3 tingkat). Hasil: "Nama/" atau null. */
    private String findEntry() {
        List<String> level = Collections.singletonList("");
        for (int depth = 0; depth < 3 && !level.isEmpty(); depth++) {
            List<String> next = new ArrayList<>();
            for (String rel : level) {
                File d = rel.isEmpty() ? root : new File(root, rel);
                File[] kids = d.listFiles();
                if (kids == null) continue;
                Arrays.sort(kids, (a, b) -> a.getName().compareToIgnoreCase(b.getName()));
                for (File k : kids) {
                    if (!k.isDirectory() || k.getName().startsWith(".")) continue;
                    String r = rel + k.getName() + "/";
                    if (new File(k, "index.html").isFile()) return r;
                    next.add(r);
                }
            }
            level = next;
        }
        return null;
    }

    /** Folder website yang dipreview: null jika root punya index.html sendiri atau tidak ada website. */
    private File previewDir() {
        if (new File(root, "index.html").isFile()) return null;
        String e = findEntry();
        return e == null ? null : new File(root, e);
    }

    /** Cari berkas untuk path: utamakan folder preview, lalu root. */
    private File resolveAny(String path) throws IOException {
        File pd = previewDir();
        if (pd != null) {
            File f = resolveIn(pd, path, root);
            if (f != null && (f.isFile() || (f.isDirectory() && new File(f, "index.html").isFile()))) return f;
        }
        return resolveIn(root, path, root);
    }

    /** Gabung base + path, pastikan hasilnya tetap di dalam limit (anti path traversal). */
    private static File resolveIn(File base, String path, File limit) throws IOException {
        File f = new File(base, path);
        String l = limit.getCanonicalPath();
        String c = f.getCanonicalPath();
        if (c.equals(l) || c.startsWith(l + File.separator)) return new File(c);
        return null;
    }

    /** Kirim halaman. HTML diproses (CSS/JS disisipkan, <base> ditambahkan bila perlu). */
    private void sendPage(OutputStream out, File file, boolean head) throws IOException {
        String n = file.getName().toLowerCase(Locale.ROOT);
        if (!n.endsWith(".html") && !n.endsWith(".htm")) {
            sendFile(out, file, head);
            return;
        }
        String html = new String(readAll(file), StandardCharsets.UTF_8);
        html = inlineAssets(html, file.getParentFile());
        byte[] b = html.getBytes(StandardCharsets.UTF_8);
        String hdr = "HTTP/1.1 200 OK\r\n"
                + "Content-Type: text/html; charset=utf-8\r\n"
                + "Content-Length: " + b.length + "\r\n"
                + "Cache-Control: no-cache\r\n"
                + "Connection: close\r\n\r\n";
        out.write(hdr.getBytes(StandardCharsets.ISO_8859_1));
        if (!head) out.write(b);
        out.flush();
    }

    private String inlineAssets(String html, File dir) {
        // 1. <link rel="stylesheet" href="..."> lokal -> <style>
        Matcher m = LINK_TAG.matcher(html);
        StringBuffer sb = new StringBuffer();
        while (m.find()) {
            String tag = m.group();
            String rep = tag;
            String rel = attr(tag, "rel");
            String href = attr(tag, "href");
            if (rel != null && rel.toLowerCase(Locale.ROOT).contains("stylesheet") && isLocal(href)) {
                String css = readLocal(dir, href);
                if (css != null) rep = "<style>" + css.replace("</style", "<\\/style") + "</style>";
            }
            m.appendReplacement(sb, Matcher.quoteReplacement(rep));
        }
        m.appendTail(sb);
        html = sb.toString();

        // 2. <script src="..."></script> lokal (klasik) -> <script>isi</script>
        m = SCRIPT_TAG.matcher(html);
        sb = new StringBuffer();
        while (m.find()) {
            String attrs = m.group(1);
            String rep = m.group();
            String src = attr(attrs, "src");
            if (src != null && isLocal(src) && !SCRIPT_SKIP.matcher(attrs).find()) {
                String js = readLocal(dir, src);
                if (js != null) rep = "<script>" + js.replace("</script", "<\\/script") + "</script>";
            }
            m.appendReplacement(sb, Matcher.quoteReplacement(rep));
        }
        m.appendTail(sb);
        return sb.toString();
    }

    /** Ambil nilai atribut, misalnya rel / href / src. */
    private static String attr(String tag, String name) {
        Matcher m = Pattern.compile("\\b" + name + "\\s*=\\s*[\"']?([^\"'\\s>]+)", Pattern.CASE_INSENSITIVE)
                .matcher(tag);
        return m.find() ? m.group(1) : null;
    }

    private static boolean isLocal(String href) {
        return href != null && !href.isEmpty() && !REMOTE.matcher(href).find();
    }

    /** Baca berkas lokal yang diacu HTML. Path absolut dicari di folder preview lalu root. */
    private String readLocal(File dir, String href) {
        try {
            String p = href;
            int cut = p.indexOf('?');
            if (cut >= 0) p = p.substring(0, cut);
            cut = p.indexOf('#');
            if (cut >= 0) p = p.substring(0, cut);
            p = decode(p);
            if (hidden(p)) return null;
            File f = null;
            if (p.startsWith("/")) {
                File pd = previewDir();
                if (pd != null) f = resolveIn(pd, p, root);
                if (f == null || !f.isFile()) f = resolveIn(root, p, root);
            } else {
                f = resolveIn(dir, p, root);
            }
            if (f == null || !f.isFile()) return null;
            return new String(readAll(f), StandardCharsets.UTF_8);
        } catch (IOException | RuntimeException e) {
            return null;
        }
    }

    private static byte[] readAll(File f) throws IOException {
        try (InputStream in = new BufferedInputStream(new FileInputStream(f))) {
            java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[32768];
            int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            return bo.toByteArray();
        }
    }

    private void sendFile(OutputStream out, File f, boolean head) throws IOException {
        String hdr = "HTTP/1.1 200 OK\r\n"
                + "Content-Type: " + mime(f.getName()) + "\r\n"
                + "Content-Length: " + f.length() + "\r\n"
                + "Cache-Control: no-cache\r\n"
                + "X-Content-Type-Options: nosniff\r\n"
                + "Connection: close\r\n\r\n";
        out.write(hdr.getBytes(StandardCharsets.ISO_8859_1));
        if (!head) {
            try (InputStream in = new BufferedInputStream(new FileInputStream(f))) {
                byte[] buf = new byte[32768];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            }
        }
        out.flush();
    }

    private void reply(OutputStream out, int code, String status, String type, String body, boolean head)
            throws IOException {
        byte[] b = body.getBytes(StandardCharsets.UTF_8);
        String hdr = "HTTP/1.1 " + code + " " + status + "\r\n"
                + "Content-Type: " + type + "\r\n"
                + "Content-Length: " + b.length + "\r\n"
                + "Connection: close\r\n\r\n";
        out.write(hdr.getBytes(StandardCharsets.ISO_8859_1));
        if (!head) out.write(b);
        out.flush();
    }

    private void redirect(OutputStream out, String location) throws IOException {
        String hdr = "HTTP/1.1 301 Moved Permanently\r\n"
                + "Location: " + encodePath(location) + "\r\n"
                + "Content-Length: 0\r\n"
                + "Connection: close\r\n\r\n";
        out.write(hdr.getBytes(StandardCharsets.ISO_8859_1));
        out.flush();
    }

    private void listing(OutputStream out, String path, File dir, boolean head) throws IOException {
        File[] kids = dir.listFiles();
        List<File> list = new ArrayList<>();
        if (kids != null) {
            for (File k : kids) if (!k.getName().startsWith(".")) list.add(k);
        }
        list.sort((a, b) -> {
            if (a.isDirectory() != b.isDirectory()) return a.isDirectory() ? -1 : 1;
            return a.getName().compareToIgnoreCase(b.getName());
        });
        StringBuilder sb = new StringBuilder();
        sb.append("<!doctype html><meta charset=utf-8>")
          .append("<meta name=viewport content='width=device-width,initial-scale=1'>")
          .append("<title>Index of ").append(esc(path)).append("</title>")
          .append("<style>body{font-family:system-ui,sans-serif;margin:16px}a{display:block;padding:6px 0}</style>")
          .append("<h3>Index of ").append(esc(path)).append("</h3>");
        if (!"/".equals(path)) sb.append("<a href='../'>../</a>");
        for (File k : list) {
            String name = k.getName() + (k.isDirectory() ? "/" : "");
            sb.append("<a href='").append(encodePath(path + name)).append("'>")
              .append(esc(name)).append("</a>");
        }
        if (list.isEmpty()) sb.append("<p>Folder kosong.</p>");
        reply(out, 200, "OK", "text/html; charset=utf-8", sb.toString(), head);
    }

    static String mime(String name) {
        String n = name.toLowerCase(Locale.ROOT);
        int dot = n.lastIndexOf('.');
        String ext = dot < 0 ? "" : n.substring(dot + 1);
        switch (ext) {
            case "html": case "htm": return "text/html; charset=utf-8";
            case "css": return "text/css; charset=utf-8";
            case "js": case "mjs": return "text/javascript; charset=utf-8";
            case "json": case "map": return "application/json; charset=utf-8";
            case "txt": case "md": return "text/plain; charset=utf-8";
            case "xml": return "application/xml; charset=utf-8";
            case "svg": return "image/svg+xml";
            case "png": return "image/png";
            case "jpg": case "jpeg": return "image/jpeg";
            case "gif": return "image/gif";
            case "webp": return "image/webp";
            case "avif": return "image/avif";
            case "ico": return "image/x-icon";
            case "mp4": return "video/mp4";
            case "webm": return "video/webm";
            case "mp3": return "audio/mpeg";
            case "wav": return "audio/wav";
            case "ogg": return "audio/ogg";
            case "woff": return "font/woff";
            case "woff2": return "font/woff2";
            case "ttf": return "font/ttf";
            case "otf": return "font/otf";
            case "pdf": return "application/pdf";
            case "wasm": return "application/wasm";
            default: return "application/octet-stream";
        }
    }

    private static boolean hidden(String path) {
        return Arrays.stream(path.split("/")).anyMatch(seg -> seg.startsWith("."));
    }

    private static String decode(String s) {
        try {
            return URLDecoder.decode(s.replace("+", "%2B"), "UTF-8");
        } catch (Exception e) {
            return s;
        }
    }

    static String encodePath(String p) {
        String[] segs = p.split("/", -1);
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < segs.length; i++) {
            if (i > 0) sb.append('/');
            try {
                sb.append(URLEncoder.encode(segs[i], "UTF-8").replace("+", "%20"));
            } catch (Exception e) {
                sb.append(segs[i]);
            }
        }
        return sb.toString();
    }

    private static String esc(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                .replace("\"", "&quot;").replace("'", "&#39;");
    }
}
