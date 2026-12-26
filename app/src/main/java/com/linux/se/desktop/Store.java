package com.linux.se.desktop;

import android.content.ContentResolver;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Penyimpanan permanen LinuxSHKing:
 *   /sdcard/.LinuxSHKing/config/desktop.cfg   pengaturan (JSON)
 *   /sdcard/.LinuxSHKing/background/<nama>    wallpaper (berkas asli, nama dipertahankan)
 * Jika izin penyimpanan belum diberikan, data disimpan sementara di folder privat aplikasi.
 */
final class Store {

    static final String SHARED_ROOT = "/sdcard/.LinuxSHKing";
    private static final long MAX_IMAGE = 40L * 1024 * 1024;

    private final Context ctx;

    Store(Context c) {
        ctx = c;
    }

    /** Folder utama: folder privat aplikasi (/data/data/com.linux.se/files/LinuxSHKing). */
    File root() {
        File priv = new File(ctx.getFilesDir(), "LinuxSHKing");
        dirsOk(priv);
        return priv;
    }

    boolean isShared() {
        return false;
    }

    private static boolean dirsOk(File r) {
        try {
            File cfg = new File(r, "config");
            File bg = new File(r, "background");
            cfg.mkdirs();
            bg.mkdirs();
            return cfg.isDirectory() && bg.isDirectory() && cfg.canWrite() && bg.canWrite();
        } catch (SecurityException e) {
            return false;
        }
    }

    String rootPath() {
        return root().getAbsolutePath();
    }

    File configFile() {
        return new File(root(), "config/desktop.cfg");
    }

    String configPath() {
        return configFile().getAbsolutePath()
                + (isShared() ? "" : " (privat aplikasi: beri izin penyimpanan untuk /sdcard)");
    }

    /** Setelah izin penyimpanan aktif: salin config dan wallpaper dari folder privat ke /sdcard (tanpa menimpa). */
    void migrateFromPrivate() {
        if (!isShared()) return;
        File priv = new File(ctx.getFilesDir(), "LinuxSHKing");
        try {
            File pc = new File(priv, "config/desktop.cfg");
            if (pc.isFile() && !configFile().exists()) copyFile(pc, configFile());
            File[] fs = new File(priv, "background").listFiles();
            if (fs != null) {
                File sb = new File(root(), "background");
                sb.mkdirs();
                for (File f : fs) {
                    File t = new File(sb, f.getName());
                    if (f.isFile() && !t.exists()) copyFile(f, t);
                }
            }
        } catch (IOException ignored) {
            // gagal menyalin: data tetap ada di folder privat
        }
    }

    private static void copyFile(File a, File b) throws IOException {
        try (FileInputStream in = new FileInputStream(a); FileOutputStream out = new FileOutputStream(b)) {
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
        }
    }

    String readConfig() {
        File f = configFile();
        if (!f.isFile()) return "";
        try {
            return new String(readAll(f), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return "";
        }
    }

    /** Tulis ke berkas sementara lalu ganti, agar pengaturan tidak rusak bila aplikasi tertutup mendadak. */
    boolean writeConfig(String json) {
        File dir = configFile().getParentFile();
        dir.mkdirs();
        File tmp = new File(dir, "desktop.cfg.tmp");
        File dst = configFile();
        try (FileOutputStream o = new FileOutputStream(tmp)) {
            o.write(json.getBytes(StandardCharsets.UTF_8));
            o.flush();
            o.getFD().sync();
        } catch (IOException e) {
            return false;
        }
        if (dst.exists() && !dst.delete()) return false;
        return tmp.renameTo(dst);
    }

    /** Salin wallpaper ke /sdcard/.LinuxSHKing/background dengan nama asli. */
    String saveWallpaper(Uri uri) {
        return saveCopy(uri, "background", null);
    }

    /** Salin berkas ke folder {@code dirName}. Jika {@code fixedBase} diisi, nama menjadi fixedBase + ekstensi asli. */
    String saveCopy(Uri uri, String dirName, String fixedBase) {
        File dir = new File(root(), dirName);
        dir.mkdirs();
        String nm = safeName(displayName(uri));
        if (fixedBase != null) nm = fixedBase + nm.substring(nm.lastIndexOf('.'));
        File dst = new File(dir, nm);
        ContentResolver cr = ctx.getContentResolver();
        try (InputStream in = cr.openInputStream(uri)) {
            if (in == null) return "";
            try (OutputStream out = new FileOutputStream(dst)) {
                byte[] b = new byte[64 * 1024];
                long total = 0;
                int n;
                while ((n = in.read(b)) != -1) {
                    total += n;
                    if (total > MAX_IMAGE) {
                        out.close();
                        dst.delete();
                        return "";
                    }
                    out.write(b, 0, n);
                }
            }
        } catch (IOException | SecurityException e) {
            dst.delete();
            return "";
        }
        return dst.getAbsolutePath();
    }

    String displayName(Uri uri) {
        String n = null;
        try (Cursor c = ctx.getContentResolver().query(uri,
                new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) n = c.getString(0);
        } catch (RuntimeException ignored) {
            // gagal membaca nama: pakai segmen terakhir URI
        }
        if (n == null) n = uri.getLastPathSegment();
        return n == null ? "wallpaper.jpg" : n;
    }

    static String safeName(String n) {
        String s = n.replaceAll("[^A-Za-z0-9._-]", "_");
        while (s.startsWith(".")) s = s.substring(1);
        if (s.isEmpty()) s = "wallpaper";
        if (s.indexOf('.') < 0) s += ".jpg";
        return s;
    }

    /** Baca wallpaper dari folder LinuxSHKing sebagai data URL (hanya path di dalam folder LinuxSHKing). */
    String readImage(String path) {
        if (path == null || path.isEmpty()) return "";
        try {
            File f = new File(path).getCanonicalFile();
            if (!f.isFile() || f.length() > MAX_IMAGE || !inside(f)) return "";
            return "data:" + mimeOf(f.getName()) + ";base64,"
                    + Base64.encodeToString(readAll(f), Base64.NO_WRAP);
        } catch (IOException | SecurityException e) {
            return "";
        }
    }

    private boolean inside(File f) throws IOException {
        String p = f.getCanonicalPath();
        String a = new File(SHARED_ROOT).getCanonicalPath() + File.separator;
        String b = new File(ctx.getFilesDir(), "LinuxSHKing").getCanonicalPath() + File.separator;
        return p.startsWith(a) || p.startsWith(b);
    }


    /* ---------- berkas pilihan pengguna (pemilih native) ---------- */
    private final java.util.concurrent.ConcurrentHashMap<String, String> pickedMime = new java.util.concurrent.ConcurrentHashMap<>();

    private File pickedDir() {
        File d = new File(ctx.getCacheDir(), "picked");
        d.mkdirs();
        return d;
    }

    /** Hapus sisa berkas pilihan sebelumnya. */
    void clearPicked() {
        File[] fs = pickedDir().listFiles();
        if (fs != null) for (File f : fs) f.delete();
        pickedMime.clear();
    }

    void dropPicked(String id) {
        if (id == null || !id.matches("[A-Za-z0-9_]+")) return;
        new File(pickedDir(), id).delete();
        pickedMime.remove(id);
    }

    /** Salin berkas pilihan ke cache sementara. Hasil: {id,name,mime,size} atau null. */
    org.json.JSONObject savePicked(Uri uri, String id) {
        File dst = new File(pickedDir(), id);
        try (InputStream in = ctx.getContentResolver().openInputStream(uri)) {
            if (in == null) return null;
            try (OutputStream out = new FileOutputStream(dst)) {
                byte[] b = new byte[128 * 1024];
                int n;
                while ((n = in.read(b)) != -1) out.write(b, 0, n);
            }
        } catch (IOException | SecurityException e) {
            dst.delete();
            return null;
        }
        String name = displayName(uri);
        String mime = ctx.getContentResolver().getType(uri);
        if (mime == null || mime.isEmpty()) mime = mimeOf(name);
        pickedMime.put(id, mime);
        try {
            org.json.JSONObject o = new org.json.JSONObject();
            o.put("id", id);
            o.put("name", name);
            o.put("mime", mime);
            o.put("size", dst.length());
            return o;
        } catch (org.json.JSONException e) {
            return null;
        }
    }

    /** Jawaban untuk fetch("https://linuxshking.pick/ID") dari desktop: isi berkas pilihan. */
    WebResourceResponse pickedResponse(String id) {
        if (id == null || !id.matches("[A-Za-z0-9_]+")) return null;
        File f = new File(pickedDir(), id);
        if (!f.isFile()) return null;
        try {
            String mime = pickedMime.get(id);
            WebResourceResponse r = new WebResourceResponse(mime == null ? "application/octet-stream" : mime, null, new FileInputStream(f));
            java.util.Map<String, String> h = new java.util.HashMap<>();
            h.put("Access-Control-Allow-Origin", "*");
            r.setResponseHeaders(h);
            return r;
        } catch (IOException e) {
            return null;
        }
    }

    String listDir(String path) {
        try {
            File root = android.os.Environment.getExternalStorageDirectory().getCanonicalFile();
            File d = (path == null || path.isEmpty()) ? root : new File(path).getCanonicalFile();
            String rp = root.getPath(), dp = d.getPath();
            if (!d.isDirectory() || !(dp.equals(rp) || dp.startsWith(rp + "/"))) return "[]";
            File[] fs = d.listFiles();
            if (fs == null) return "[]";
            java.util.Arrays.sort(fs, (a, b) -> {
                if (a.isDirectory() != b.isDirectory()) return a.isDirectory() ? -1 : 1;
                return a.getName().compareToIgnoreCase(b.getName());
            });
            org.json.JSONArray arr = new org.json.JSONArray();
            for (File f : fs) {
                org.json.JSONObject o = new org.json.JSONObject();
                o.put("n", f.getName());
                o.put("d", f.isDirectory());
                o.put("s", f.isFile() ? f.length() : 0L);
                o.put("t", f.lastModified());
                o.put("p", f.getPath());
                arr.put(o);
            }
            return arr.toString();
        } catch (Exception e) {
            return "[]";
        }
    }

    /** Path di bawah /sdcard saja. Akar penyimpanan itu sendiri tidak boleh diubah. */
    private static File sharedFile(String path) throws IOException {
        File root = android.os.Environment.getExternalStorageDirectory().getCanonicalFile();
        File f = new File(path).getCanonicalFile();
        String rp = root.getPath(), fp = f.getPath();
        if (fp.equals(rp)) throw new IOException("akar penyimpanan");
        if (!fp.startsWith(rp + "/")) throw new IOException("di luar penyimpanan bersama");
        return f;
    }

    /**
     * Operasi berkas di penyimpanan bersama: mkdir, touch, rename, move, copy, delete.
     * Hasil "" bila berhasil; selain itu pesan galat yang bisa ditampilkan ke pengguna.
     */
    String fsOp(String op, String a, String b) {
        try {
            File src = sharedFile(a);
            switch (op) {
                case "mkdir":
                    if (src.exists()) return "Nama sudah dipakai";
                    return src.mkdirs() ? "" : "Tidak dapat membuat folder";
                case "touch":
                    if (src.exists()) return "Nama sudah dipakai";
                    return src.createNewFile() ? "" : "Tidak dapat membuat berkas";
                case "rename":
                case "move": {
                    if (!src.exists()) return "Berkas tidak ditemukan";
                    File dst = sharedFile(b);
                    if (dst.exists()) return "Nama sudah dipakai";
                    if (dst.getPath().startsWith(src.getPath() + "/")) return "Tujuan ada di dalam folder itu sendiri";
                    return src.renameTo(dst) ? "" : "Tidak dapat memindahkan";
                }
                case "copy": {
                    if (!src.exists()) return "Berkas tidak ditemukan";
                    File dst = sharedFile(b);
                    if (dst.exists()) return "Nama sudah dipakai";
                    if (dst.getPath().startsWith(src.getPath() + "/")) return "Tujuan ada di dalam folder itu sendiri";
                    copyTree(src, dst);
                    return "";
                }
                case "delete":
                    if (!src.exists()) return "Berkas tidak ditemukan";
                    deleteTree(src);
                    return src.exists() ? "Tidak dapat menghapus semua isi" : "";
                default:
                    return "Operasi tidak dikenal";
            }
        } catch (IOException | SecurityException e) {
            return "Akses ditolak atau nama tidak valid";
        }
    }

    /** Isi berkas di penyimpanan bersama dalam base64 (maks 32 MB). Kosong bila gagal. */
    String readSharedBase64(String path) {
        try {
            File f = sharedFile(path);
            if (!f.isFile() || f.length() > 32L * 1024 * 1024) return "";
            return Base64.encodeToString(readAll(f), Base64.NO_WRAP);
        } catch (IOException | SecurityException e) {
            return "";
        }
    }

    private static void copyTree(File a, File b) throws IOException {
        if (a.isDirectory()) {
            if (!b.mkdirs() && !b.isDirectory()) throw new IOException("mkdir");
            File[] fs = a.listFiles();
            if (fs != null) for (File f : fs) copyTree(f, new File(b, f.getName()));
        } else {
            copyFile(a, b);
        }
    }

    private static void deleteTree(File f) {
        if (f.isDirectory()) {
            File[] fs = f.listFiles();
            if (fs != null) for (File c : fs) deleteTree(c);
        }
        f.delete();
    }

    private static String mimeOf(String name) {
        String n = name.toLowerCase();
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".gif")) return "image/gif";
        if (n.endsWith(".webp")) return "image/webp";
        if (n.endsWith(".bmp")) return "image/bmp";
        return "image/jpeg";
    }

    private static byte[] readAll(File f) throws IOException {
        try (FileInputStream in = new FileInputStream(f)) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] b = new byte[64 * 1024];
            int n;
            while ((n = in.read(b)) != -1) bo.write(b, 0, n);
            return bo.toByteArray();
        }
    }
}
