package com.linux.se;

/**
 * Jembatan Java ke C native (libxcjni.so).
 * Bawaan: mylib.c yang ikut di-compile. Lib dari Termux bisa dimuat lewat pkg install.
 */
final class Xc {
    static final boolean LOADED;
    static String loadError = "";

    static {
        boolean ok;
        try {
            System.loadLibrary("xcjni");
            ok = true;
        } catch (Throwable t) {
            ok = false;
            loadError = String.valueOf(t.getMessage());
        }
        LOADED = ok;
    }

    private Xc() {
    }

    static native int add(int a, int b);

    static native String version();

    /** Muat libmylib.so dari path. Mengembalikan true bila simbol mylib_add dan mylib_version ada. */
    static native boolean loadFile(String path);

    /** Pesan error terakhir dari loadFile. */
    static native String lastError();

    /** true bila lib dari luar (hasil pkg) sedang dipakai. */
    static native boolean external();

    /** Muat lib bernama (libbootxn.so, libadbxn.so, libwindxn.so). Lib wajib mengekspor xn_info. */
    static native boolean loadNamed(String name, String path);

    /** Teks info dari lib bernama, atau "" bila belum termuat. */
    static native String info(String name);

    /** Nama lib bernama yang sudah termuat di proses ini. */
    static final java.util.Set<String> NAMED = new java.util.HashSet<>();
}
