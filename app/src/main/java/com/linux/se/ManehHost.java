package com.linux.se;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.List;
import java.util.Locale;
import java.util.Properties;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * Folder ~/maneh di folder home LinuxSHKing:
 *  - membuat folder dan README sekali saja
 *  - mengekstrak otomatis ZIP di dalam ~/maneh (dicek berkala)
 *  - server localhost untuk isi folder (npm start / npm stop)
 *  - ZIP di folder lain diekstrak saat folder itu dimasuki (extractZipsIn)
 */
final class ManehHost {
    static final String FOLDER = "maneh";
    private static final String RECORD = ".maneh-extracted";
    private static final String PORT_FILE = ".maneh-port";
    private static final long SCAN_MS = 3000;
    private static final Object LOCK = new Object();
    private static final String README =
            "Folder ~/maneh (LinuxSHKing)\n\n"
          + "- Taruh website di sini. index.html dipakai sebagai halaman utama (preview).\n"
          + "- Taruh ZIP di sini: otomatis diekstrak ke folder dengan nama yang sama.\n"
          + "- npm start  : jalankan server, lalu buka link localhost yang tampil.\n"
          + "- npm stop   : hentikan server.\n"
          + "- CSS dan JS otomatis masuk ke HTML saat preview. Setelah edit, refresh browser.\n";

    private final File site;
    private final File usrBin;
    private final LocalWebServer web;
    private volatile boolean running;
    private Thread watcher;

    ManehHost(File home, File usrBin) {
        this.site = new File(home, FOLDER);
        this.usrBin = usrBin;
        this.web = new LocalWebServer(site);
    }

    synchronized void start() {
        if (running) return;
        site.mkdirs();
        writeReadmeOnce();
        ensureSkillFolder();
        extractNew();
        if (web.start()) writeText(new File(site, PORT_FILE), String.valueOf(web.port()));
        running = true;
        watcher = new Thread(() -> {
            while (running) {
                try {
                    Thread.sleep(SCAN_MS);
                    extractNew();
                } catch (InterruptedException e) {
                    return;
                } catch (Throwable e) {
                    System.err.println("maneh: " + e);
                }
            }
        }, "maneh-watch");
        watcher.setDaemon(true);
        watcher.start();
    }

    synchronized void stop() {
        running = false;
        if (watcher != null) {
            watcher.interrupt();
            watcher = null;
        }
        web.stop();
        new File(site, PORT_FILE).delete();
    }

    int port() {
        return web.port();
    }

    File siteDir() {
        return site;
    }

    /** Ekstrak ZIP baru atau yang berubah di ~/maneh. Yang gagal tidak diulang sampai berkasnya berubah. */
    void extractNew() {
        synchronized (LOCK) {
            File[] zips = site.listFiles((d, n) -> n.toLowerCase(Locale.ROOT).endsWith(".zip")
                    && new File(d, n).isFile());
            if (zips == null || zips.length == 0) return;
            Properties rec = readRecord();
            boolean changed = false;
            for (File z : zips) {
                String sig = z.length() + ":" + z.lastModified();
                String prev = rec.getProperty(z.getName());
                if (sig.equals(prev) || ("gagal:" + sig).equals(prev)) continue;
                try {
                    extract(z, new File(site, baseName(z.getName())));
                    rec.setProperty(z.getName(), sig);
                } catch (Throwable e) {
                    System.err.println("maneh: gagal ekstrak " + z.getName() + ": " + e);
                    rec.setProperty(z.getName(), "gagal:" + sig);
                }
                changed = true;
            }
            if (changed) writeRecord(rec);
        }
    }

    /**
     * Ekstrak semua ZIP di sebuah folder ke folder bernama sama (di tempat yang sama).
     * ZIP yang sudah punya folder hasil ekstraksinya dilewati. Mengembalikan daftar yang diekstrak.
     */
    static List<String> extractZipsIn(File dir) {
        List<String> done = new ArrayList<>();
        synchronized (LOCK) {
            File[] zips = dir.listFiles((d, n) -> n.toLowerCase(Locale.ROOT).endsWith(".zip")
                    && new File(d, n).isFile());
            if (zips == null) return done;
            for (File z : zips) {
                File target = new File(dir, baseName(z.getName()));
                if (target.exists()) continue;
                try {
                    extract(z, target);
                    done.add(z.getName() + " -> " + target.getName() + "/");
                } catch (Throwable e) {
                    System.err.println("ekstrak gagal " + z.getName() + ": " + e);
                }
            }
        }
        return done;
    }

    /** Ekstrak ZIP. Jika semua isi berada di satu folder atas, folder itu dilepas agar tidak dobel. */
    static void extract(File zip, File dest) throws IOException {
        dest.mkdirs();
        String destPath = dest.getCanonicalPath() + File.separator;
        try (ZipFile zf = new ZipFile(zip)) {
            List<ZipEntry> list = new ArrayList<>();
            String prefix = null;
            boolean single = true;
            Enumeration<? extends ZipEntry> en = zf.entries();
            while (en.hasMoreElements()) {
                ZipEntry e = en.nextElement();
                String n = e.getName();
                if (n.startsWith("__MACOSX/")) continue;
                list.add(e);
                int slash = n.indexOf('/');
                String top = slash > 0 ? n.substring(0, slash + 1) : null;
                if (top == null) single = false;
                else if (prefix == null) prefix = top;
                else if (!prefix.equals(top)) single = false;
            }
            boolean strip = single && prefix != null;
            byte[] buf = new byte[65536];
            for (ZipEntry e : list) {
                String n = e.getName();
                if (strip) {
                    if (n.equals(prefix)) continue;
                    n = n.substring(prefix.length());
                }
                if (n.isEmpty()) continue;
                File out = new File(dest, n);
                if (!out.getCanonicalPath().startsWith(destPath)) {
                    throw new IOException("entri zip tidak aman: " + e.getName());
                }
                if (e.isDirectory()) {
                    out.mkdirs();
                    continue;
                }
                File parent = out.getParentFile();
                if (parent != null) parent.mkdirs();
                try (InputStream in = zf.getInputStream(e); OutputStream os = new FileOutputStream(out)) {
                    int r;
                    while ((r = in.read(buf)) > 0) os.write(buf, 0, r);
                }
            }
        }
    }

    private static String baseName(String name) {
        int dot = name.lastIndexOf('.');
        return dot > 0 ? name.substring(0, dot) : name;
    }

    /** Folder skill AI dibuat otomatis: cukup nano ~/maneh/ChatHgm/skills/nama.md */
    private void ensureSkillFolder() {
        File skills = new File(site, "ChatHgm" + File.separator + "skills");
        if (!skills.isDirectory()) skills.mkdirs();
        File readme = new File(skills, "README.txt");
        if (!readme.exists()) {
            writeText(readme, "Skill AI (instruksi tambahan untuk AI ChatHgm)\n\n"
                    + "Buat file .md di folder ini, dengan nama bebas, misalnya:\n"
                    + "    nano ~/maneh/ChatHgm/skills/perencana.md\n"
                    + "Isi file seperti sistem prompt. Berlaku pada pertanyaan berikutnya, tanpa restart.\n"
                    + "Hanya file .md yang dibaca.\n");
        }
    }

    private void writeReadmeOnce() {
        File r = new File(site, "README.txt");
        String[] kids = site.list();
        if (r.exists() || (kids != null && kids.length > 0)) return;
        writeText(r, README);
    }

    private Properties readRecord() {
        Properties p = new Properties();
        File f = new File(site, RECORD);
        if (f.isFile()) {
            try (InputStream in = new FileInputStream(f)) {
                p.load(in);
            } catch (IOException ignored) {
            }
        }
        return p;
    }

    private void writeRecord(Properties p) {
        try (OutputStream os = new FileOutputStream(new File(site, RECORD))) {
            p.store(os, "ZIP yang sudah diekstrak");
        } catch (IOException e) {
            System.err.println("maneh: gagal menyimpan catatan: " + e);
        }
    }

    private static void writeText(File f, String s) {
        try (OutputStream os = new FileOutputStream(f)) {
            os.write(s.getBytes(StandardCharsets.UTF_8));
        } catch (IOException e) {
            System.err.println("maneh: gagal menulis " + f + ": " + e);
        }
    }
}
