package com.linux.se;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

// Perintah tambahan gaya Termux: mv, touch, head, tail, grep, wc, find, unzip, tar, gzip
final class Tools {

    private Tools() {}

    // ---------- berkas ----------
    static String mv(File src, File dst) throws IOException {
        if (!src.exists()) throw new IOException("tidak ada file atau folder");
        if (dst.isDirectory()) dst = new File(dst, src.getName());
        if (src.renameTo(dst)) return "";
        copyTree(src, dst);
        deleteTree(src);
        return "";
    }

    static String touch(File f) throws IOException {
        if (!f.exists()) {
            File p = f.getParentFile();
            if (p != null) p.mkdirs();
            new FileOutputStream(f).close();
        } else {
            f.setLastModified(System.currentTimeMillis());
        }
        return "";
    }

    static void copyTree(File s, File d) throws IOException {
        if (s.isDirectory()) {
            d.mkdirs();
            File[] ch = s.listFiles();
            if (ch != null) for (File c : ch) copyTree(c, new File(d, c.getName()));
        } else {
            File p = d.getParentFile();
            if (p != null) p.mkdirs();
            try (InputStream in = new FileInputStream(s);
                 OutputStream out = new FileOutputStream(d)) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            }
        }
    }

    static void deleteTree(File f) {
        if (f.isDirectory()) {
            File[] ch = f.listFiles();
            if (ch != null) for (File c : ch) deleteTree(c);
        }
        f.delete();
    }

    // ---------- teks ----------
    static String head(File f, int n, boolean fromEnd) throws IOException {
        if (!f.isFile()) throw new IOException("tidak ada file: " + f.getName());
        List<String> lines = readLines(f);
        int from = fromEnd ? Math.max(0, lines.size() - n) : 0;
        int to = fromEnd ? lines.size() : Math.min(n, lines.size());
        StringBuilder sb = new StringBuilder();
        for (int i = from; i < to; i++) sb.append(lines.get(i)).append('\n');
        return sb.toString();
    }

    static String grep(String pattern, boolean ignoreCase, boolean invert, List<File> files) throws IOException {
        Pattern p = Pattern.compile(pattern, ignoreCase ? Pattern.CASE_INSENSITIVE : 0);
        boolean multi = files.size() > 1;
        StringBuilder sb = new StringBuilder();
        for (File f : files) {
            if (!f.isFile()) {
                sb.append("grep: ").append(f.getName()).append(": tidak ada file\n");
                continue;
            }
            List<String> lines = readLines(f);
            for (String line : lines) {
                boolean hit = p.matcher(line).find();
                if (hit != invert) {
                    if (multi) sb.append(f.getName()).append(':');
                    sb.append(line).append('\n');
                }
            }
        }
        return sb.toString();
    }

    static String wc(File f, boolean linesOnly) throws IOException {
        if (!f.isFile()) throw new IOException("tidak ada file: " + f.getName());
        long lines = 0, words = 0;
        boolean inWord = false;
        try (InputStream in = new BufferedInputStream(new FileInputStream(f))) {
            int c;
            while ((c = in.read()) != -1) {
                if (c == '\n') lines++;
                boolean ws = c == ' ' || c == '\n' || c == '\t' || c == '\r';
                if (!ws && !inWord) { words++; inWord = true; }
                if (ws) inWord = false;
            }
        }
        if (linesOnly) return lines + " " + f.getName() + "\n";
        return String.format("%d %d %d %s\n", lines, words, f.length(), f.getName());
    }

    static String find(File dir, String namePattern) throws IOException {
        if (!dir.exists()) throw new IOException("tidak ada folder: " + dir.getName());
        Pattern p = namePattern == null ? null : Pattern.compile(globToRegex(namePattern));
        StringBuilder sb = new StringBuilder();
        findRec(dir, dir.getPath(), p, sb, 0);
        return sb.toString();
    }

    private static void findRec(File f, String path, Pattern p, StringBuilder sb, int depth) {
        if (depth > 40) return;
        if (p == null || p.matcher(f.getName()).matches()) sb.append(path).append('\n');
        if (f.isDirectory()) {
            File[] ch = f.listFiles();
            if (ch == null) return;
            for (File c : ch) findRec(c, path + "/" + c.getName(), p, sb, depth + 1);
        }
    }

    private static String globToRegex(String g) {
        StringBuilder r = new StringBuilder();
        for (char c : g.toCharArray()) {
            if (c == '*') r.append(".*");
            else if (c == '?') r.append('.');
            else r.append(Pattern.quote(String.valueOf(c)));
        }
        return r.toString();
    }

    static String echoTo(String text, File target) throws IOException {
        try (OutputStream out = new FileOutputStream(target)) {
            out.write((text + "\n").getBytes(StandardCharsets.UTF_8));
        }
        return "";
    }

    private static List<String> readLines(File f) throws IOException {
        List<String> out = new ArrayList<>();
        try (BufferedReader br = new BufferedReader(
                new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) out.add(line);
        }
        return out;
    }

    // ---------- zip / gzip ----------
    static String unzip(File zip, File dest) throws IOException {
        if (!zip.isFile()) throw new IOException("tidak ada file: " + zip.getName());
        String root = dest.getCanonicalPath() + File.separator;
        int count = 0;
        try (ZipInputStream zin = new ZipInputStream(new BufferedInputStream(new FileInputStream(zip)))) {
            ZipEntry e;
            while ((e = zin.getNextEntry()) != null) {
                File out = new File(dest, e.getName());
                if (!out.getCanonicalPath().startsWith(root)) continue; // cegah path berbahaya
                if (e.isDirectory()) {
                    out.mkdirs();
                } else {
                    File p = out.getParentFile();
                    if (p != null) p.mkdirs();
                    try (OutputStream os = new FileOutputStream(out)) {
                        byte[] buf = new byte[8192];
                        int n;
                        while ((n = zin.read(buf)) != -1) os.write(buf, 0, n);
                    }
                    count++;
                }
            }
        }
        return "unzip: " + count + " file diekstrak ke " + dest.getPath() + "\n";
    }

    static String gzip(File f) throws IOException {
        if (!f.isFile()) throw new IOException("tidak ada file: " + f.getName());
        File out = new File(f.getPath() + ".gz");
        try (InputStream in = new FileInputStream(f);
             OutputStream os = new GZIPOutputStream(new FileOutputStream(out))) {
            copyStream(in, os);
        }
        f.delete();
        return "gzip: " + out.getPath() + "\n";
    }

    static String gunzip(File f) throws IOException {
        if (!f.isFile()) throw new IOException("tidak ada file: " + f.getName());
        if (!f.getName().endsWith(".gz")) throw new IOException("nama harus berakhiran .gz");
        File out = new File(f.getPath().substring(0, f.getPath().length() - 3));
        try (InputStream in = new GZIPInputStream(new FileInputStream(f));
             OutputStream os = new FileOutputStream(out)) {
            copyStream(in, os);
        }
        f.delete();
        return "gunzip: " + out.getPath() + "\n";
    }

    private static void copyStream(InputStream in, OutputStream out) throws IOException {
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
    }

    // ---------- tar (format ustar, opsional gzip) ----------
    static String tarCreate(File archive, List<File> inputs, List<String> names, boolean gz) throws IOException {
        int count = 0;
        try (OutputStream raw = new FileOutputStream(archive);
             OutputStream os = new BufferedOutputStream(gz ? new GZIPOutputStream(raw) : raw)) {
            for (int i = 0; i < inputs.size(); i++) {
                count += tarAdd(os, inputs.get(i), names.get(i));
            }
            os.write(new byte[1024]); // dua blok nol penutup
        }
        return "tar: " + count + " entri ke " + archive.getPath() + "\n";
    }

    private static int tarAdd(OutputStream os, File f, String name) throws IOException {
        if (!f.exists()) throw new IOException("tidak ada file: " + name);
        int count = 0;
        if (f.isDirectory()) {
            writeHeader(os, name + "/", 0, (byte) '5', f.lastModified());
            count++;
            File[] ch = f.listFiles();
            if (ch != null) for (File c : ch) count += tarAdd(os, c, name + "/" + c.getName());
        } else {
            writeHeader(os, name, f.length(), (byte) '0', f.lastModified());
            try (InputStream in = new FileInputStream(f)) {
                copyStream(in, os);
            }
            int pad = (int) ((512 - (f.length() % 512)) % 512);
            os.write(new byte[pad]);
            count++;
        }
        return count;
    }

    private static void writeHeader(OutputStream os, String name, long size, byte type, long mtime) throws IOException {
        byte[] h = new byte[512];
        putStr(h, 0, 100, name);
        putOct(h, 100, 8, type == '5' ? 0755 : 0644);
        putOct(h, 108, 8, 0);
        putOct(h, 116, 8, 0);
        putOct(h, 124, 12, size);
        putOct(h, 136, 12, mtime / 1000);
        for (int i = 148; i < 156; i++) h[i] = ' ';
        h[156] = type;
        putStr(h, 257, 6, "ustar");
        h[263] = '0';
        h[264] = '0';
        long sum = 0;
        for (byte b : h) sum += b & 0xFF;
        putOct(h, 148, 7, sum);
        h[155] = ' ';
        os.write(h);
    }

    private static void putStr(byte[] h, int off, int len, String s) {
        byte[] b = s.getBytes(StandardCharsets.UTF_8);
        System.arraycopy(b, 0, h, off, Math.min(len, b.length));
    }

    private static void putOct(byte[] h, int off, int len, long v) {
        String s = Long.toOctalString(v);
        while (s.length() < len - 1) s = "0" + s;
        byte[] b = s.getBytes(StandardCharsets.US_ASCII);
        System.arraycopy(b, 0, h, off, Math.min(b.length, len - 1));
        h[off + len - 1] = 0;
    }

    static String tarExtract(File archive, File dest) throws IOException {
        if (!archive.isFile()) throw new IOException("tidak ada file: " + archive.getName());
        String root = dest.getCanonicalPath() + File.separator;
        int count = 0;
        try (BufferedInputStream bin = new BufferedInputStream(new FileInputStream(archive))) {
            bin.mark(2);
            int b1 = bin.read(), b2 = bin.read();
            bin.reset();
            InputStream in = (b1 == 0x1f && b2 == 0x8b) ? new GZIPInputStream(bin) : bin;
            byte[] h = new byte[512];
            while (readFully(in, h)) {
                boolean empty = true;
                for (byte x : h) if (x != 0) { empty = false; break; }
                if (empty) break;
                String name = octStr(h, 0, 100);
                String prefix = octStr(h, 345, 155);
                if (!prefix.isEmpty()) name = prefix + "/" + name;
                long size = parseOct(h, 124, 12);
                byte type = h[156];
                File out = new File(dest, name);
                boolean safe = out.getCanonicalPath().startsWith(root);
                if (type == '5') {
                    if (safe) out.mkdirs();
                } else if (type == '0' || type == 0) {
                    if (safe) {
                        File p = out.getParentFile();
                        if (p != null) p.mkdirs();
                        try (OutputStream os = new FileOutputStream(out)) {
                            copyN(in, os, size);
                        }
                        count++;
                    } else {
                        skipN(in, size);
                    }
                } else {
                    skipN(in, size);
                }
                long pad = (512 - (size % 512)) % 512;
                skipN(in, pad);
            }
        }
        return "tar: " + count + " file diekstrak ke " + dest.getPath() + "\n";
    }

    private static boolean readFully(InputStream in, byte[] b) throws IOException {
        int off = 0;
        while (off < b.length) {
            int n = in.read(b, off, b.length - off);
            if (n < 0) return off == b.length;
            off += n;
        }
        return true;
    }

    private static void copyN(InputStream in, OutputStream os, long n) throws IOException {
        byte[] buf = new byte[8192];
        long left = n;
        while (left > 0) {
            int r = in.read(buf, 0, (int) Math.min(buf.length, left));
            if (r < 0) break;
            os.write(buf, 0, r);
            left -= r;
        }
    }

    private static void skipN(InputStream in, long n) throws IOException {
        long left = n;
        byte[] buf = new byte[8192];
        while (left > 0) {
            int r = in.read(buf, 0, (int) Math.min(buf.length, left));
            if (r < 0) break;
            left -= r;
        }
    }

    private static String octStr(byte[] h, int off, int len) {
        int end = off;
        while (end < off + len && h[end] != 0) end++;
        return new String(h, off, end - off, StandardCharsets.UTF_8);
    }

    private static long parseOct(byte[] h, int off, int len) {
        String s = octStr(h, off, len).trim();
        if (s.isEmpty()) return 0;
        try {
            return Long.parseLong(s, 8);
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    /** Hapus daftar berkas/folder. Folder tanpa -r ditolak; symlink tidak diikuti (hanya tautannya yang dihapus). */
    static String removeAll(java.util.List<File> files, boolean recursive) throws IOException {
        StringBuilder sb = new StringBuilder();
        for (File f : files) {
            boolean ok;
            if (f.isDirectory()) {
                if (!recursive) {
                    sb.append("rm: ").append(f.getName()).append(": ini folder, pakai rm -r\n");
                    continue;
                }
                ok = deleteRec(f);
            } else {
                ok = f.delete();
            }
            sb.append(ok ? "rm: dihapus " : "rm: gagal menghapus ").append(f.getName())
              .append(f.isDirectory() ? "/" : "").append("\n");
        }
        return sb.toString();
    }

    private static boolean deleteRec(File f) throws IOException {
        boolean ok = true;
        File[] kids = f.listFiles();
        if (kids != null) {
            String fc = f.getCanonicalPath() + File.separator;
            for (File k : kids) {
                boolean inside = k.getCanonicalPath().startsWith(fc);
                if (k.isDirectory() && inside) ok = deleteRec(k) && ok;
                else ok = k.delete() && ok;
            }
        }
        return f.delete() && ok;
    }
}
