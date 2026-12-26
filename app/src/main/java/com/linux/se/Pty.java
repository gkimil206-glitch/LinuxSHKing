package com.linux.se;

import java.nio.charset.StandardCharsets;

/**
 * Terminal sungguhan (PTY) lewat libptyjni.so.
 * Dua lapis:
 *  - native (id sesi): spawn, read, write, resize, wait, signal, close. Nama JNI tetap Java_com_linux_se_Pty_*.
 *  - facade (satu sesi aktif): start, read(), write(String), stop(), dipakai MainActivity.
 */
final class Pty {
    static final boolean LOADED;
    static String loadError = "";

    static {
        boolean ok;
        try {
            System.loadLibrary("ptyjni");
            ok = true;
        } catch (Throwable t) {
            ok = false;
            loadError = String.valueOf(t.getMessage());
        }
        LOADED = ok;
    }

    private static int sid = -1;
    private static String carry = "";

    private Pty() {
    }

    // ===== native =====
    static native int spawn(String path, String[] argv, String[] env, String cwd);

    static native int read(int id, byte[] buf);

    static native int write(int id, byte[] data, int len);

    static native void resize(int id, int cols, int rows);

    static native int wait(int id, boolean block);

    static native void signal(int id, int sig);

    static native void close(int id);

    static native String lastError();

    // ===== facade: satu sesi aktif =====

    /**
     * Mulai sesi. line: "/system/bin/sh -i" dijalankan langsung; baris lain dijalankan lewat "shell -c".
     * Mengembalikan false bila gagal.
     */
    static synchronized boolean start(String shell, String line, String cwd, String home, String path) {
        if (!LOADED) return false;
        stop();
        String l = line == null ? "" : line.trim();
        String[] argv;
        if (l.isEmpty()) {
            argv = new String[]{shell};
        } else if (l.startsWith(shell + " ") || l.equals(shell)) {
            String rest = l.substring(shell.length()).trim();
            argv = rest.isEmpty() ? new String[]{shell} : concat(shell, rest.split("\\s+"));
        } else {
            argv = new String[]{shell, "-c", l};
        }
        String[] env = {
                "HOME=" + home,
                "PATH=" + path,
                "TERM=xterm-256color",
                "LANG=C.UTF-8",
                "SHELL=" + shell,
                "TMPDIR=" + home
        };
        sid = spawn(shell, argv, env, cwd);
        carry = "";
        return sid >= 0;
    }

    /** Baca keluaran berikutnya (blok). Mengembalikan null bila sesi sudah berakhir. */
    static String read() {
        int id = sid;
        if (id < 0) return null;
        byte[] buf = new byte[4096];
        int n = read(id, buf);
        if (n < 0) return null;
        if (n == 0) return "";
        String s = carry + new String(buf, 0, n, StandardCharsets.UTF_8);
        carry = "";
        String[] parts = holdPartial(s);
        carry = parts[1];
        return parts[0];
    }

    /** Kirim teks ke shell. */
    static void write(String s) {
        int id = sid;
        if (id < 0 || s == null) return;
        byte[] b = s.getBytes(StandardCharsets.UTF_8);
        write(id, b, b.length);
    }

    /** Hentikan sesi aktif. */
    static synchronized void stop() {
        int id = sid;
        if (id < 0) return;
        sid = -1;
        signal(id, 15);
        close(id);
    }

    static boolean active() {
        return sid >= 0;
    }

    /**
     * Pisahkan urutan escape ANSI yang belum lengkap di ujung teks, supaya tidak tampil rusak.
     * Mengembalikan {bagian_lengkap, sisa_untuk_nanti}.
     */
    static String[] holdPartial(String s) {
        int esc = s.lastIndexOf('\u001B');
        if (esc < 0) return new String[]{s, ""};
        String tail = s.substring(esc);
        if (isCompleteEscape(tail)) return new String[]{s, ""};
        return new String[]{s.substring(0, esc), tail};
    }

    private static boolean isCompleteEscape(String t) {
        if (t.length() < 2) return false;
        char k = t.charAt(1);
        if (k == '[') {
            for (int i = 2; i < t.length(); i++) {
                char c = t.charAt(i);
                if (c >= '@' && c <= '~') return true;
            }
            return false;
        }
        if (k == ']') {
            return t.indexOf('\u0007') >= 0 || t.contains("\u001B\\");
        }
        return true; // ESC + satu karakter
    }

    private static String[] concat(String first, String[] rest) {
        String[] out = new String[rest.length + 1];
        out[0] = first;
        System.arraycopy(rest, 0, out, 1, rest.length);
        return out;
    }
}
