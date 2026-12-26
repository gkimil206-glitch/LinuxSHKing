package com.linux.se;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Endpoint /api/health dan /api/chat, versi Java dari server.js (ChatHgm).
 * - Sapaan dijawab langsung tanpa AI.
 * - Dokumen di folder knowledge/ (.md / .txt) dipilih berdasarkan kecocokan kata,
 *   lalu dikirim sebagai konteks ke model Groq.
 * - Kunci GROQ_API_KEY dibaca dari file .env di folder proyek (tidak pernah dikirim ke browser).
 */
final class ChatApi {
    private static final String GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
    private static final String DEFAULT_MODEL = "llama-3.3-70b-versatile";
    private static final String DISCLAIMER = "Jawaban AI adalah alat bantu pemahaman, bukan fatwa atau putusan resmi.";
    private static final Pattern WORD = Pattern.compile("[\\p{L}\\p{N}]{3,}");

    private static final String[][] GREETINGS = {
            {"^\\s*(halo|hallo|hai|hi|hey|hello|helo|p)\\s*[!.?,]*\\s*$", "Halo! Ada yang bisa saya bantu?"},
            {"^\\s*assalamu.?alaikum[\\s!.,]*(wr\\.?\\s*wb\\.?)?\\s*$",
                    "Wa\u2019alaikumussalam warahmatullahi wabarakatuh. Ada yang bisa saya bantu seputar Tarjih hari ini?"},
            {"^\\s*selamat\\s+(pagi|siang|sore|malam)[\\s!.?,]*$", "Selamat datang. Ada yang bisa saya bantu seputar Tarjih?"}
    };

    private static final String SYSTEM_PROMPT =
            "Anda adalah ChatHgm, asisten pembelajaran tentang gerakan, pemikiran, dan khazanah Tarjih Muhammadiyah. Jawab dalam bahasa Indonesia yang jelas, santun, mendalam, dan mudah dipahami. Berikan jawaban cukup lengkap dengan struktur: Ringkasan, Penjelasan, Dasar/Rujukan, Kesimpulan praktis, dan Catatan bila diperlukan. Jangan mengaku sebagai pejabat/lembaga resmi dan jangan menerbitkan fatwa. Bedakan tegas antara isi dokumen yang tersedia, pengetahuan umum, dan analisis. Jangan pernah menciptakan judul dokumen, nomor fatwa, halaman, ayat/hadis, atau kutipan. Jika sumber lokal tidak memuat jawaban, katakan bahwa rujukan primer belum tersedia dan sarankan pemeriksaan ke Majelis Tarjih dan Tajdid. Untuk masalah yang diperselisihkan, jelaskan adanya perbedaan secara netral. Sumber dokumen yang tersedia di bawah ini adalah satu-satunya bahan lokal yang boleh diklaim sebagai rujukan aplikasi:\\n\\n@@SOURCES@@\n";

    static final class Reply {
        final int code;
        final String status;
        final String body;

        Reply(int code, String status, String body) {
            this.code = code;
            this.status = status;
            this.body = body;
        }
    }

    private ChatApi() {
    }

    /** Titik masuk dari LocalWebServer. */
    static Reply handle(String method, String path, byte[] body, File root, File previewDir) {
        try {
            if (path.equals("/api/health")) {
                if (!"GET".equals(method) && !"HEAD".equals(method)) return err(405, "Method Not Allowed", "Gunakan GET.");
                boolean configured = groqKey(root, previewDir) != null;
                return ok("{\"ok\":true,\"aiConfigured\":" + configured + ",\"app\":\"ChatHgm\"}");
            }
            if (path.equals("/api/chat")) {
                if (!"POST".equals(method)) return err(405, "Method Not Allowed", "Gunakan POST.");
                return chat(body, root, previewDir);
            }
            return err(404, "Not Found", "Rute tidak ditemukan.");
        } catch (Throwable t) {
            System.err.println("chat api: " + t);
            return err(500, "Internal Server Error", "Terjadi gangguan pada server. Periksa koneksi lalu coba kembali.");
        }
    }

    static final class GroqResult {
        final int status;
        final Map<?, ?> body;
        final String raw;

        GroqResult(int status, Map<?, ?> body, String raw) {
            this.status = status;
            this.body = body;
            this.raw = raw;
        }
    }

    private static Reply chat(byte[] body, File root, File previewDir) throws IOException {
        Map<String, Object> req = new HashMap<>();
        try {
            Object parsed = Json.parse(new String(body, StandardCharsets.UTF_8));
            if (parsed instanceof Map) {
                @SuppressWarnings("unchecked") Map<String, Object> m = (Map<String, Object>) parsed;
                req = m;
            }
        } catch (RuntimeException e) {
            return err(400, "Bad Request", "Permintaan tidak valid.");
        }
        Object qv = req.get("question");
        String question = qv instanceof String ? ((String) qv).trim() : "";
        if (question.isEmpty()) return err(400, "Bad Request", "Tulis pertanyaan terlebih dahulu.");
        if (question.length() > 4000) return err(413, "Payload Too Large", "Pertanyaan terlalu panjang. Maksimal 4.000 karakter.");

        for (String[] g : GREETINGS) {
            if (Pattern.compile(g[0], Pattern.CASE_INSENSITIVE).matcher(question).find()) {
                return ok("{\"answer\":" + Json.quote(g[1]) + ",\"sources\":[],\"disclaimer\":\"\",\"files\":[]}");
            }
        }

        String key = groqKey(root, previewDir);
        if (key == null) return err(503, "Service Unavailable", "AI belum diaktifkan. Isi GROQ_API_KEY pada file .env di folder ChatHgm.");

        Map<String, String> env = env(root, previewDir);
        boolean plain = "plain".equals(req.get("mode")) || "1".equals(env.get("AI_PLAIN"));
        File home = homeDir(root);

        List<Doc> docs = loadKnowledge(root, previewDir);
        List<Doc> selected = findSources(question, docs);
        StringBuilder ctx = new StringBuilder();
        if (selected.isEmpty()) {
            ctx.append("Belum ditemukan dokumen lokal yang cocok. Jangan mengarang nomor fatwa, halaman, kutipan, atau keputusan Tarjih.");
        } else {
            for (int i = 0; i < selected.size(); i++) {
                Doc d = selected.get(i);
                if (i > 0) ctx.append("\n\n");
                ctx.append("SUMBER LOKAL ").append(i + 1).append(": ").append(d.file).append('\n')
                   .append(d.text.length() > 7000 ? d.text.substring(0, 7000) : d.text);
            }
        }
        String system = SYSTEM_PROMPT.replace("@@SOURCES@@", ctx.toString()) + loadSkills(root, previewDir);
        system += "\n\nALAT: kamu bisa membaca folder home pengguna (list_files, read_file). "
                + "Membuat atau mengubah berkas hanya boleh di projects/ dalam home (write_file). "
                + "Jika pengguna minta dibuatkan file, buat dengan write_file lalu beri tahu path-nya.";
        if (plain) {
            system += "\n\nGAYA JAWABAN: teks biasa untuk pembaca layar. Jangan pakai tabel, emoji, diagram, "
                    + "atau simbol markdown (**, #, backtick). Gunakan kalimat pendek dan daftar bernomor sederhana.";
        }

        List<Object> msgs = new ArrayList<>();
        msgs.add(map("role", "system", "content", system));
        Object hv = req.get("history");
        if (hv instanceof List) {
            List<?> hist = (List<?>) hv;
            int from = Math.max(0, hist.size() - 8);
            for (Object o : hist.subList(from, hist.size())) {
                if (!(o instanceof Map)) continue;
                Map<?, ?> item = (Map<?, ?>) o;
                Object role = item.get("role"), content = item.get("content");
                if (("user".equals(role) || "assistant".equals(role)) && content instanceof String) {
                    String c = (String) content;
                    if (c.length() > 5000) c = c.substring(0, 5000);
                    msgs.add(map("role", role, "content", c));
                }
            }
        }
        msgs.add(map("role", "user", "content", question));

        String model = env.getOrDefault("GROQ_MODEL", DEFAULT_MODEL);
        String url = env.getOrDefault("GROQ_URL", GROQ_URL); // bisa diganti untuk uji lokal
        List<String> written = new ArrayList<>();
        String answer = null;
        for (int step = 0; step < 6 && answer == null; step++) {
            String payload = "{\"model\":" + Json.quote(model) + ",\"messages\":" + Json.toJson(msgs)
                    + ",\"tools\":" + Json.toJson(TOOLS) + ",\"tool_choice\":\"auto\""
                    + ",\"temperature\":0.35,\"max_tokens\":1800}";
            GroqResult res = callGroq(url, key, payload);
            if (res.status >= 400) {
                String msg = "Layanan AI merespons dengan status " + res.status + ".";
                Object e = res.body == null ? null : res.body.get("error");
                if (e instanceof Map && ((Map<?, ?>) e).get("message") instanceof String) {
                    msg = (String) ((Map<?, ?>) e).get("message");
                }
                return err(502, "Bad Gateway", msg);
            }
            Object message = null;
            if (res.body != null && res.body.get("choices") instanceof List) {
                List<?> ch = (List<?>) res.body.get("choices");
                if (!ch.isEmpty() && ch.get(0) instanceof Map) message = ((Map<?, ?>) ch.get(0)).get("message");
            }
            if (!(message instanceof Map)) return err(502, "Bad Gateway", "AI tidak mengirim jawaban. Silakan coba lagi.");
            Map<?, ?> msg = (Map<?, ?>) message;
            Object tcs = msg.get("tool_calls");
            if (tcs instanceof List && !((List<?>) tcs).isEmpty()) {
                msgs.add(assistantWithTools(msg));
                for (Object tco : (List<?>) tcs) {
                    if (!(tco instanceof Map)) continue;
                    Map<?, ?> tc = (Map<?, ?>) tco;
                    String id = tc.get("id") instanceof String ? (String) tc.get("id") : "call";
                    Map<?, ?> fn = tc.get("function") instanceof Map ? (Map<?, ?>) tc.get("function") : new HashMap<>();
                    String name = fn.get("name") instanceof String ? (String) fn.get("name") : "";
                    Map<String, Object> args = new HashMap<>();
                    try {
                        Object pa = fn.get("arguments") instanceof String ? Json.parse((String) fn.get("arguments")) : null;
                        if (pa instanceof Map) {
                            @SuppressWarnings("unchecked") Map<String, Object> pm = (Map<String, Object>) pa;
                            args = pm;
                        }
                    } catch (RuntimeException ignored) {
                    }
                    String result = runTool(name, args, home, written);
                    msgs.add(map("role", "tool", "tool_call_id", id, "content", result));
                }
                continue;
            }
            Object content = msg.get("content");
            if (content instanceof String && !((String) content).trim().isEmpty()) {
                answer = (String) content;
            }
        }
        if (answer == null) return err(502, "Bad Gateway", "AI belum selesai memproses permintaan. Coba lagi dengan pertanyaan yang lebih singkat.");
        if (plain) answer = plainText(answer);

        StringBuilder srcs = new StringBuilder("[");
        for (int i = 0; i < selected.size(); i++) {
            if (i > 0) srcs.append(',');
            srcs.append("{\"title\":").append(Json.quote(selected.get(i).file)).append(",\"type\":\"Dokumen lokal\"}");
        }
        srcs.append(']');
        StringBuilder fs = new StringBuilder("[");
        for (int i = 0; i < written.size(); i++) {
            if (i > 0) fs.append(',');
            fs.append(Json.quote(written.get(i)));
        }
        fs.append(']');
        return ok("{\"answer\":" + Json.quote(answer) + ",\"sources\":" + srcs + ",\"files\":" + fs
                + ",\"disclaimer\":" + Json.quote(DISCLAIMER) + "}");
    }

    private static GroqResult callGroq(String url, String key, String payload) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestMethod("POST");
        c.setConnectTimeout(20000);
        c.setReadTimeout(90000);
        c.setDoOutput(true);
        c.setRequestProperty("Authorization", "Bearer " + key);
        c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
        try (OutputStream os = c.getOutputStream()) {
            os.write(payload.getBytes(StandardCharsets.UTF_8));
        }
        int status = c.getResponseCode();
        String raw = readAll(status >= 400 ? c.getErrorStream() : c.getInputStream());
        Object parsed = null;
        try {
            parsed = Json.parse(raw);
        } catch (RuntimeException ignored) {
        }
        Map<?, ?> body = parsed instanceof Map ? (Map<?, ?>) parsed : null;
        return new GroqResult(status, body, raw);
    }

    private static Map<String, Object> assistantWithTools(Map<?, ?> msg) {
        Map<String, Object> m = new HashMap<>();
        m.put("role", "assistant");
        m.put("content", msg.get("content"));
        m.put("tool_calls", msg.get("tool_calls"));
        return m;
    }

    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new java.util.LinkedHashMap<>();
        for (int i = 0; i + 1 < kv.length; i += 2) m.put(String.valueOf(kv[i]), kv[i + 1]);
        return m;
    }

    /** Home pengguna = folder induk ~/maneh (root server). */
    static File homeDir(File root) {
        try {
            File p = root.getCanonicalFile().getParentFile();
            return p != null ? p : root;
        } catch (IOException e) {
            return root;
        }
    }

    private static final List<Object> TOOLS = Arrays.asList(
            map("type", "function", "function", map(
                    "name", "list_files",
                    "description", "Daftar isi folder di home pengguna. path relatif ke home; kosong berarti home.",
                    "parameters", map("type", "object", "properties", map("path", map("type", "string"))))),
            map("type", "function", "function", map(
                    "name", "read_file",
                    "description", "Baca berkas teks di home pengguna (maksimal 20 KB).",
                    "parameters", map("type", "object",
                            "properties", map("path", map("type", "string")),
                            "required", Arrays.asList("path")))),
            map("type", "function", "function", map(
                    "name", "write_file",
                    "description", "Buat atau timpa berkas teks. path wajib diawali projects/ (relatif ke home).",
                    "parameters", map("type", "object",
                            "properties", map("path", map("type", "string"), "content", map("type", "string")),
                            "required", Arrays.asList("path", "content")))));

    /** Jalankan satu alat. Semua path dikunci di dalam home. */
    static String runTool(String name, Map<String, Object> args, File home, List<String> written) {
        try {
            String homePath = home.getCanonicalPath();
            switch (name) {
                case "list_files": {
                    File d = inside(home, str(args.get("path")));
                    if (d == null) return "error: path di luar home";
                    if (!d.isDirectory()) return "error: bukan folder";
                    File[] kids = d.listFiles();
                    List<String> names = new ArrayList<>();
                    if (kids != null) {
                        for (File k : kids) {
                            if (k.getName().startsWith(".")) continue;
                            names.add(k.getName() + (k.isDirectory() ? "/" : ""));
                        }
                    }
                    Collections.sort(names);
                    if (names.size() > 200) names = names.subList(0, 200);
                    if (names.isEmpty()) return "(kosong)";
                    StringBuilder joined = new StringBuilder();
                    for (int i = 0; i < names.size(); i++) {
                        if (i > 0) joined.append('\n');
                        joined.append(names.get(i));
                    }
                    return joined.toString();
                }
                case "read_file": {
                    File f = inside(home, str(args.get("path")));
                    if (f == null || !f.isFile()) return "error: berkas tidak ada";
                    if (f.length() > 20 * 1024) return "error: berkas terlalu besar (maks 20 KB)";
                    return new String(readBytes(f), StandardCharsets.UTF_8);
                }
                case "write_file": {
                    String rel = str(args.get("path"));
                    String content = args.get("content") instanceof String ? (String) args.get("content") : null;
                    if (rel == null || !rel.startsWith("projects/")) return "error: tulis hanya di projects/";
                    if (content == null) return "error: content kosong";
                    if (content.length() > 200 * 1024) return "error: content terlalu besar";
                    File f = inside(home, rel);
                    if (f == null || f.getCanonicalPath().equals(homePath)) return "error: path tidak valid";
                    File parent = f.getParentFile();
                    if (parent != null) parent.mkdirs();
                    try (OutputStream os = new FileOutputStream(f)) {
                        os.write(content.getBytes(StandardCharsets.UTF_8));
                    }
                    String shown = rel.replace('\\', '/');
                    if (!written.contains(shown)) written.add(shown);
                    return "ok: " + shown + " (" + content.getBytes(StandardCharsets.UTF_8).length + " byte)";
                }
                default:
                    return "error: alat tidak dikenal";
            }
        } catch (Exception e) {
            return "error: " + e.getMessage();
        }
    }

    /** Path relatif di dalam home; null bila keluar dari home. */
    static File inside(File home, String rel) throws IOException {
        String r = rel == null ? "" : rel.trim();
        File base = home.getCanonicalFile();
        File f = r.isEmpty() ? base : new File(base, r).getCanonicalFile();
        String b = base.getPath();
        if (f.getPath().equals(b) || f.getPath().startsWith(b + File.separator)) return f;
        return null;
    }

    private static String str(Object o) {
        return o instanceof String ? (String) o : null;
    }

    /** Ubah jawaban menjadi teks biasa: tanpa emoji, simbol markdown, atau garis tabel. */
    static String plainText(String s) {
        StringBuilder out = new StringBuilder();
        int i = 0;
        while (i < s.length()) {
            int cp = s.codePointAt(i);
            i += Character.charCount(cp);
            if (cp >= 0x1F000 || (cp >= 0x2600 && cp <= 0x27BF)) continue;
            out.appendCodePoint(cp);
        }
        String t = out.toString()
                .replace("**", "").replace("__", "").replace("`", "")
                .replaceAll("(?m)^#{1,6}\\s*", "")
                .replaceAll("(?m)^\\s*\\|?[-:| ]+\\|[-:| ]*$", "")
                .replace("|", " ");
        return t.trim();
    }

    /**
     * Skill = instruksi tambahan untuk AI. Setiap .md di folder skills/ (kecuali README.md)
     * dimasukkan ke instruksi sistem. Dibaca ulang setiap pertanyaan, jadi tidak perlu restart.
     */
    static String loadSkills(File root, File previewDir) {
        StringBuilder sb = new StringBuilder();
        int total = 0;
        for (File p : projectDirs(root, previewDir)) {
            File dir = new File(p, "skills");
            if (!dir.isDirectory()) continue;
            File[] files = dir.listFiles();
            if (files == null) break;
            Arrays.sort(files, Comparator.comparing(File::getName));
            for (File f : files) {
                String n = f.getName().toLowerCase(Locale.ROOT);
                if (!f.isFile() || !n.endsWith(".md") || n.equals("readme.md")) continue;
                try {
                    String t = new String(readBytes(f), StandardCharsets.UTF_8).trim();
                    if (t.isEmpty()) continue;
                    if (t.length() > 6000) t = t.substring(0, 6000);
                    if (total + t.length() > 12000) break;
                    sb.append("\n\n## Skill: ").append(f.getName()).append('\n').append(t);
                    total += t.length();
                } catch (IOException ignored) {
                }
            }
            break; // hanya folder skills pertama yang dipakai
        }
        if (sb.length() == 0) return "";
        return "\n\nINSTRUKSI SKILL DARI PENGGUNA (ikuti sebagai aturan kerja):" + sb;
    }

    // ===== knowledge/ : skill berbentuk berkas .md / .txt =====

    static final class Doc {
        final String file;
        final String text;
        int score;

        Doc(String file, String text) {
            this.file = file;
            this.text = text;
        }
    }

    /** Folder proyek yang berisi knowledge/ dan .env: folder induk preview, folder preview, root, lalu anak root. */
    static List<File> projectDirs(File root, File previewDir) {
        List<File> out = new ArrayList<>();
        if (previewDir != null) {
            if (previewDir.getParentFile() != null) out.add(previewDir.getParentFile());
            out.add(previewDir);
        }
        out.add(root);
        File[] kids = root.listFiles();
        if (kids != null) {
            Arrays.sort(kids, Comparator.comparing(File::getName));
            for (File k : kids) if (k.isDirectory() && !k.getName().startsWith(".")) out.add(k);
        }
        return out;
    }

    static List<Doc> loadKnowledge(File root, File previewDir) {
        List<Doc> docs = new ArrayList<>();
        for (File p : projectDirs(root, previewDir)) {
            File dir = new File(p, "knowledge");
            if (!dir.isDirectory()) continue;
            File[] files = dir.listFiles();
            if (files == null) return docs;
            Arrays.sort(files, Comparator.comparing(File::getName));
            for (File f : files) {
                String n = f.getName().toLowerCase(Locale.ROOT);
                if (!f.isFile() || n.equals("readme.md")) continue;
                if (!(n.endsWith(".md") || n.endsWith(".txt"))) continue;
                try {
                    String t = new String(readBytes(f), StandardCharsets.UTF_8);
                    if (!t.trim().isEmpty()) docs.add(new Doc(f.getName(), t));
                } catch (IOException ignored) {
                }
            }
            return docs;
        }
        return docs;
    }

    static List<Doc> findSources(String question, List<Doc> docs) {
        List<String> words = new ArrayList<>();
        java.util.regex.Matcher m = WORD.matcher(question.toLowerCase(Locale.ROOT));
        while (m.find()) words.add(m.group());
        List<Doc> hits = new ArrayList<>();
        for (Doc d : docs) {
            String body = d.text.toLowerCase(Locale.ROOT);
            int score = 0;
            for (String w : words) if (body.contains(w)) score++;
            if (score > 0) {
                Doc h = new Doc(d.file, d.text);
                h.score = score;
                hits.add(h);
            }
        }
        Collections.sort(hits, (a, b) -> Integer.compare(b.score, a.score));
        return hits.size() > 4 ? new ArrayList<>(hits.subList(0, 4)) : hits;
    }

    // ===== .env =====

    static Map<String, String> env(File root, File previewDir) {
        Map<String, String> out = new HashMap<>();
        for (File p : projectDirs(root, previewDir)) {
            File f = new File(p, ".env");
            if (!f.isFile()) continue;
            try {
                for (String line : new String(readBytes(f), StandardCharsets.UTF_8).split("\\r?\\n")) {
                    String t = line.trim();
                    if (t.isEmpty() || t.startsWith("#")) continue;
                    int eq = t.indexOf('=');
                    if (eq <= 0) continue;
                    String k = t.substring(0, eq).trim();
                    String v = t.substring(eq + 1).trim();
                    if (v.length() >= 2 && (v.startsWith("\"") && v.endsWith("\"") || v.startsWith("'") && v.endsWith("'"))) {
                        v = v.substring(1, v.length() - 1);
                    }
                    if (!out.containsKey(k)) out.put(k, v);
                }
            } catch (IOException ignored) {
            }
            break;
        }
        return out;
    }

    /** Kunci Groq. Di .env.example, nilai kadang tertulis "null gsk_..." sehingga kunci diambil dari token gsk_. */
    static String groqKey(File root, File previewDir) {
        String v = env(root, previewDir).get("GROQ_API_KEY");
        if (v == null) return null;
        for (String tok : v.split("\\s+")) if (tok.startsWith("gsk_")) return tok;
        if (v.isEmpty() || v.equalsIgnoreCase("null")) return null;
        return v;
    }

    // ===== util =====

    private static Reply ok(String json) {
        return new Reply(200, "OK", json);
    }

    private static Reply err(int code, String status, String msg) {
        return new Reply(code, status, "{\"error\":" + Json.quote(msg) + "}");
    }

    private static byte[] readBytes(File f) throws IOException {
        try (InputStream in = new FileInputStream(f)) {
            return readStream(in);
        }
    }

    private static String readAll(InputStream in) throws IOException {
        if (in == null) return "";
        try (InputStream i = in) {
            return new String(readStream(i), StandardCharsets.UTF_8);
        }
    }

    private static byte[] readStream(InputStream in) throws IOException {
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
        return bo.toByteArray();
    }
}
