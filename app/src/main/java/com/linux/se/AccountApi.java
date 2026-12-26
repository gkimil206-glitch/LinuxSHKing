package com.linux.se;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Login LinuxEmu di sisi server. Data disimpan di home/.linuxemu/ (berawalan titik,
 * jadi tidak pernah disajikan ke browser):
 *   users.json    : nama -> {salt, hash}  (hash = SHA-256(salt + ":" + kata sandi))
 *   sessions.json : token -> nama
 * Sesi dikirim sebagai cookie HttpOnly berumur satu tahun, jadi tetap masuk sampai Keluar.
 */
final class AccountApi {
    static final String COOKIE = "lesid";
    private static final Pattern USER = Pattern.compile("[A-Za-z0-9_]{3,20}");
    private static final SecureRandom RNG = new SecureRandom();

    private AccountApi() {
    }

    static final class Reply {
        final int code;
        final String status;
        final String body;
        final String setCookie; // null bila tidak mengubah cookie

        Reply(int code, String status, String body, String setCookie) {
            this.code = code;
            this.status = status;
            this.body = body;
            this.setCookie = setCookie;
        }
    }

    static Reply handle(String method, String path, byte[] body, String cookieHeader, File home) {
        try {
            File dir = new File(home, ".linuxemu");
            dir.mkdirs();
            synchronized (AccountApi.class) {
                if (path.equals("/api/auth/session") && "GET".equals(method)) {
                    String user = userFor(dir, tokenFrom(cookieHeader));
                    return user == null ? err(401, "Unauthorized", "belum masuk")
                            : ok("{\"user\":" + Json.quote(user) + "}", null);
                }
                if (!"POST".equals(method) && !path.equals("/api/auth/session")) {
                    if (path.equals("/api/auth/register") || path.equals("/api/auth/login") || path.equals("/api/auth/logout")) {
                        return err(405, "Method Not Allowed", "Gunakan POST.");
                    }
                }
                if (path.equals("/api/auth/logout")) {
                    String t = tokenFrom(cookieHeader);
                    if (t != null) {
                        Map<String, String> s = readMap(new File(dir, "sessions.json"));
                        s.remove(t);
                        writeMap(new File(dir, "sessions.json"), s);
                    }
                    return ok("{\"ok\":true}", COOKIE + "=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax");
                }
                if (path.equals("/api/auth/register") || path.equals("/api/auth/login")) {
                    Map<?, ?> req = parseBody(body);
                    if (req == null) return err(400, "Bad Request", "Permintaan tidak valid.");
                    String user = str(req.get("user"));
                    String pass = str(req.get("pass"));
                    if (user == null) user = "";
                    if (pass == null) pass = "";
                    user = user.trim();
                    Map<String, String> users = readMap(new File(dir, "users.json"));
                    if (path.endsWith("/register")) {
                        if (!USER.matcher(user).matches()) return err(400, "Bad Request", "nama pengguna 3-20 huruf, angka, atau garis bawah");
                        if (pass.length() < 4) return err(400, "Bad Request", "kata sandi minimal 4 karakter");
                        if (users.containsKey(user)) return err(409, "Conflict", "nama pengguna sudah dipakai");
                        String salt = hex(randomBytes(16));
                        users.put(user, salt + "$" + hash(salt, pass));
                        writeMap(new File(dir, "users.json"), users);
                    } else {
                        String rec = users.get(user);
                        if (rec == null || !checkRecord(rec, pass)) return err(401, "Unauthorized", "nama pengguna atau kata sandi salah");
                    }
                    String token = hex(randomBytes(32));
                    Map<String, String> sessions = readMap(new File(dir, "sessions.json"));
                    sessions.put(token, user);
                    writeMap(new File(dir, "sessions.json"), sessions);
                    return ok("{\"user\":" + Json.quote(user) + "}",
                            COOKIE + "=" + token + "; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax");
                }
            }
            return err(404, "Not Found", "Rute tidak ditemukan.");
        } catch (Exception e) {
            System.err.println("auth: " + e);
            return err(500, "Internal Server Error", "Terjadi gangguan pada server.");
        }
    }

    /** Nama pengguna untuk token sesi; null bila tidak ada. */
    static String userFor(File dir, String token) throws IOException {
        if (token == null) return null;
        return readMap(new File(dir, "sessions.json")).get(token);
    }

    static String tokenFrom(String cookieHeader) {
        if (cookieHeader == null) return null;
        for (String part : cookieHeader.split(";")) {
            String p = part.trim();
            if (p.startsWith(COOKIE + "=")) {
                String v = p.substring(COOKIE.length() + 1);
                return v.matches("[0-9a-f]{64}") ? v : null;
            }
        }
        return null;
    }

    // ---- kata sandi ----
    static String hash(String salt, String pass) throws IOException {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return hex(md.digest((salt + ":" + pass).getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IOException("SHA-256 tidak tersedia", e);
        }
    }

    static boolean checkRecord(String rec, String pass) throws IOException {
        int d = rec.indexOf('$');
        if (d < 0) return false;
        String salt = rec.substring(0, d);
        return hash(salt, pass).equals(rec.substring(d + 1));
    }

    // ---- penyimpanan JSON ----
    private static Map<String, String> readMap(File f) throws IOException {
        Map<String, String> out = new HashMap<>();
        if (!f.isFile()) return out;
        Object o = Json.parse(new String(readBytes(f), StandardCharsets.UTF_8));
        if (o instanceof Map) {
            for (Map.Entry<?, ?> e : ((Map<?, ?>) o).entrySet()) {
                if (e.getValue() instanceof String) out.put(String.valueOf(e.getKey()), (String) e.getValue());
            }
        }
        return out;
    }

    private static void writeMap(File f, Map<String, String> m) throws IOException {
        File tmp = new File(f.getParentFile(), f.getName() + ".tmp");
        try (OutputStream os = new FileOutputStream(tmp)) {
            os.write(Json.toJson(m).getBytes(StandardCharsets.UTF_8));
        }
        if (f.exists() && !f.delete()) throw new IOException("tidak bisa mengganti " + f);
        if (!tmp.renameTo(f)) throw new IOException("gagal menyimpan " + f);
    }

    private static Map<?, ?> parseBody(byte[] body) {
        try {
            Object o = Json.parse(new String(body, StandardCharsets.UTF_8));
            return o instanceof Map ? (Map<?, ?>) o : null;
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static String str(Object o) {
        return o instanceof String ? (String) o : null;
    }

    private static byte[] randomBytes(int n) {
        byte[] b = new byte[n];
        RNG.nextBytes(b);
        return b;
    }

    static String hex(byte[] b) {
        StringBuilder sb = new StringBuilder();
        for (byte x : b) sb.append(String.format(Locale.ROOT, "%02x", x & 0xFF));
        return sb.toString();
    }

    private static byte[] readBytes(File f) throws IOException {
        try (InputStream in = new FileInputStream(f)) {
            ByteArrayOut bo = new ByteArrayOut();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, n);
            return bo.toByteArray();
        }
    }

    private static final class ByteArrayOut {
        private final java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();

        void write(byte[] b, int n) {
            bo.write(b, 0, n);
        }

        byte[] toByteArray() {
            return bo.toByteArray();
        }
    }

    private static Reply ok(String body, String cookie) {
        return new Reply(200, "OK", body, cookie);
    }

    private static Reply err(int code, String status, String msg) {
        return new Reply(code, status, "{\"error\":" + Json.quote(msg) + "}", null);
    }
}
