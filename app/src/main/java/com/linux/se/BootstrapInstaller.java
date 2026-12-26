package com.linux.se;

import android.system.Os;

import java.io.BufferedInputStream;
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
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Installer bootstrap gaya Termux:
 *  1. unduh (opsional) atau pakai zip lokal
 *  2. ekstrak ke folder sementara
 *  3. buat symlink dari SYMLINKS.txt (format: target←link)
 *  4. beri izin eksekusi untuk bin/, libexec/, lib/apt/methods/
 *  5. ganti prefix lama (com.termux) dengan prefix aplikasi ini di file teks
 *  6. pindahkan ke usr/ sebagai hasil akhir
 *
 * Catatan: binari yang berisi path com.termux di dalamnya tidak bisa diperbaiki di sini.
 */
final class BootstrapInstaller {
    static final String OLD_PREFIX = "/data/data/com.termux/files/usr";
    private static final String MARK_SH = "bin/sh";

    private BootstrapInstaller() {
    }

    /** Folder usr/ aplikasi ini, misalnya /data/data/com.linux.se/files/usr. */
    static File prefixDir(File filesDir) {
        return new File(filesDir, "usr");
    }

    static boolean isInstalled(File prefix) {
        File sh = new File(prefix, MARK_SH);
        return sh.exists() || isSymlink(sh);
    }

    /** Unduh ke dest. Mengikuti redirect (GitHub memakai redirect). */
    static void download(String url, File dest) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setInstanceFollowRedirects(true);
        c.setConnectTimeout(20000);
        c.setReadTimeout(60000);
        int code = c.getResponseCode();
        if (code != HttpURLConnection.HTTP_OK) {
            throw new IOException("unduhan gagal, HTTP " + code);
        }
        try (InputStream in = new BufferedInputStream(c.getInputStream());
             OutputStream os = new FileOutputStream(dest)) {
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
        } finally {
            c.disconnect();
        }
    }

    /**
     * Pasang bootstrap dari zip ke prefix. Mengembalikan log singkat.
     * Prefix lama diganti seluruhnya.
     */
    static String install(File zip, File prefix, String newPrefixPath) throws IOException {
        File parent = prefix.getParentFile();
        File staging = new File(parent, prefix.getName() + ".new");
        deleteTree(staging);
        if (!staging.mkdirs()) throw new IOException("tidak bisa membuat " + staging);
        boolean done = false;
        try {
            String log = installInto(zip, prefix, staging, newPrefixPath);
            done = true;
            return log;
        } finally {
            if (!done) deleteTree(staging); // prefix lama tetap utuh bila gagal
        }
    }

    private static String installInto(File zip, File prefix, File staging, String newPrefixPath) throws IOException {
        StringBuilder log = new StringBuilder();

        String symlinkList = null;
        List<File> executables = new ArrayList<>();
        int files = 0;
        String stagingPath = staging.getCanonicalPath() + File.separator;

        try (ZipInputStream zin = new ZipInputStream(new BufferedInputStream(new FileInputStream(zip)))) {
            ZipEntry e;
            byte[] buf = new byte[65536];
            while ((e = zin.getNextEntry()) != null) {
                String name = e.getName();
                if (name.startsWith("/") || name.contains("..")) {
                    throw new IOException("entri zip tidak aman: " + name);
                }
                if (name.equals("SYMLINKS.txt")) {
                    symlinkList = readAll(zin);
                    zin.closeEntry();
                    continue;
                }
                File out = new File(staging, name);
                if (!out.getCanonicalPath().startsWith(stagingPath)) {
                    throw new IOException("entri zip di luar folder: " + name);
                }
                if (e.isDirectory()) {
                    out.mkdirs();
                    zin.closeEntry();
                    continue;
                }
                File p = out.getParentFile();
                if (p != null) p.mkdirs();
                try (OutputStream os = new FileOutputStream(out)) {
                    int r;
                    while ((r = zin.read(buf)) > 0) os.write(buf, 0, r);
                }
                zin.closeEntry();
                files++;
                if (isExecutableDir(name)) executables.add(out);
            }
        }
        log.append("ekstrak: ").append(files).append(" berkas\n");

        // izin eksekusi: zip tidak menyimpan mode unix di Java
        int exec = 0;
        for (File f : executables) {
            if (f.isFile() && f.setExecutable(true, false)) exec++;
        }
        log.append("izin eksekusi: ").append(exec).append(" berkas\n");

        // symlink
        int links = 0;
        if (symlinkList != null) {
            for (String line : symlinkList.split("\n")) {
                String t = line.trim();
                if (t.isEmpty()) continue;
                int sep = t.indexOf('\u2190');
                if (sep <= 0) continue;
                String target = t.substring(0, sep);
                String link = t.substring(sep + 1);
                File lf = new File(staging, link);
                lf.getParentFile().mkdirs();
                if (lf.exists() || isSymlink(lf)) lf.delete();
                try {
                    Os.symlink(target, lf.getPath());
                    links++;
                } catch (Exception ex) {
                    throw new IOException("symlink gagal: " + link + " -> " + target + " (" + ex.getMessage() + ")");
                }
            }
        }
        log.append("symlink: ").append(links).append("\n");

        // path lama -> path aplikasi ini, hanya di berkas teks
        int fixed = rewritePrefix(staging, OLD_PREFIX, newPrefixPath);
        log.append("path diperbaiki di: ").append(fixed).append(" berkas teks\n");

        if (!new File(staging, MARK_SH).exists() && !isSymlink(new File(staging, MARK_SH))) {
            throw new IOException("bootstrap tidak punya bin/sh, mungkin zip salah");
        }

        deleteTree(prefix);
        if (!staging.renameTo(prefix)) throw new IOException("gagal memindahkan ke " + prefix);
        log.append("terpasang di ").append(newPrefixPath).append("\n");
        return log.toString();
    }

    private static boolean isExecutableDir(String name) {
        return name.startsWith("bin/") || name.startsWith("libexec/") || name.startsWith("lib/apt/methods/");
    }

    /** Ganti prefix lama di berkas teks kecil (shebang, konfigurasi). Mengembalikan jumlah berkas yang diubah. */
    static int rewritePrefix(File root, String oldPath, String newPath) throws IOException {
        int changed = 0;
        List<File> stack = new ArrayList<>();
        stack.add(root);
        while (!stack.isEmpty()) {
            File d = stack.remove(stack.size() - 1);
            File[] kids = d.listFiles();
            if (kids == null) continue;
            for (File k : kids) {
                if (isSymlink(k)) continue;
                if (k.isDirectory()) {
                    stack.add(k);
                    continue;
                }
                if (!k.isFile() || k.length() > 2 * 1024 * 1024) continue;
                byte[] data = readBytes(k);
                if (!isText(data)) continue;
                String s = new String(data, StandardCharsets.UTF_8);
                if (!s.contains(oldPath)) continue;
                String fixed = s.replace(oldPath, newPath);
                try (OutputStream os = new FileOutputStream(k)) {
                    os.write(fixed.getBytes(StandardCharsets.UTF_8));
                }
                changed++;
            }
        }
        return changed;
    }

    /** Cek symlink lewat lstat (java.nio.file.Files belum ada di API 24/25). */
    static boolean isSymlink(File f) {
        try {
            int mode = Os.lstat(f.getPath()).st_mode;
            return (mode & 0170000) == 0120000; // S_IFLNK
        } catch (Exception e) {
            return false;
        }
    }

    private static boolean isText(byte[] data) {
        int n = Math.min(data.length, 512);
        for (int i = 0; i < n; i++) if (data[i] == 0) return false;
        return true;
    }

    static void deleteTree(File f) {
        if (!f.exists() && !isSymlink(f)) return;
        if (f.isDirectory() && !isSymlink(f)) {
            File[] kids = f.listFiles();
            if (kids != null) for (File k : kids) deleteTree(k);
        }
        f.delete();
    }

    private static String readAll(InputStream in) throws IOException {
        return new String(readStream(in), StandardCharsets.UTF_8);
    }

    private static byte[] readBytes(File f) throws IOException {
        try (InputStream in = new FileInputStream(f)) {
            return readStream(in);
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
