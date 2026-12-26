package ru.inostudios.droiddesk;

import android.content.ContentResolver;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;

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

    /** Folder utama: /sdcard/.LinuxSHKing bila bisa ditulis, selain itu folder privat aplikasi. */
    File root() {
        File shared = new File(SHARED_ROOT);
        if (dirsOk(shared)) return shared;
        File priv = new File(ctx.getFilesDir(), "LinuxSHKing");
        dirsOk(priv);
        return priv;
    }

    boolean isShared() {
        return dirsOk(new File(SHARED_ROOT));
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
