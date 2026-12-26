package com.linux.se;

/** Jembatan JNI ke CPython yang di-embed di dalam APK (libpython3.11.so + libs lskpy.so). */
public final class PyNative {
    private PyNative() {}

    /** Mengembalikan 0 jika skrip selesai dijalankan, selain itu gagal. */
    public static native int runFile(String home, String script, String out, String args, String cwd);
}
