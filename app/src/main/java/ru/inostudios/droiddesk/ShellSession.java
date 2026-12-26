package ru.inostudios.droiddesk;

import java.io.File;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.util.Map;

/**
 * Satu proses shell (sh) asli milik satu jendela Terminal. Keluaran dikirim ke JavaScript
 * sesegera mungkin; state shell (cd, variabel, pipa) bertahan selama proses hidup.
 */
final class ShellSession {

    interface Sink {
        void out(String id, String text);
        void exit(String id, int code);
    }

    private final String id;
    private final Sink sink;
    private Process proc;
    private OutputStream stdin;
    private volatile boolean alive;

    ShellSession(String id, Sink sink) {
        this.id = id;
        this.sink = sink;
    }

    synchronized boolean start(String dir, String home, String storeRoot) {
        try {
            File d = new File(dir);
            if (!d.isDirectory()) d = new File("/");
            ProcessBuilder pb = new ProcessBuilder("sh").directory(d).redirectErrorStream(true);
            Map<String, String> env = pb.environment();
            env.put("HOME", home);
            env.put("TERM", "xterm-256color");
            env.put("PS1", "");
            env.put("PS2", "");
            env.put("ENV", "");
            env.put("DROIDDESK_APP", home);
            env.put("DROIDDESK_STORE", storeRoot);
            final Process p = pb.start();
            proc = p;
            stdin = p.getOutputStream();
            alive = true;
            Thread t = new Thread(() -> pump(p), "droiddesk-sh-" + id);
            t.setDaemon(true);
            t.start();
            return true;
        } catch (IOException | RuntimeException e) {
            alive = false;
            return false;
        }
    }

    private void pump(Process p) {
        try (Reader r = new InputStreamReader(p.getInputStream(), StandardCharsets.UTF_8)) {
            char[] b = new char[2048];
            int n;
            while ((n = r.read(b)) != -1) sink.out(id, new String(b, 0, n));
        } catch (IOException ignored) {
            // proses berhenti: ditangani di bawah
        }
        int code = -1;
        try {
            code = p.waitFor();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        alive = false;
        sink.exit(id, code);
    }

    synchronized void write(String line) {
        if (!alive || stdin == null) return;
        try {
            stdin.write((line + "\n").getBytes(StandardCharsets.UTF_8));
            stdin.flush();
        } catch (IOException e) {
            alive = false;
        }
    }

    synchronized void stop() {
        alive = false;
        if (proc != null) proc.destroy();
    }
}
