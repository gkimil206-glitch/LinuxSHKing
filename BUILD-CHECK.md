# Hasil pemeriksaan sebelum build

Pemeriksaan ini dijalankan tanpa Android SDK, NDK, atau Gradle. Build APK sebenarnya dilakukan oleh GitHub Actions.

## Sudah diperiksa

- Sintaks: 30 file Java lolos parser javac (0 error).
- Native method: 15 dari 15 method `native` di Pty.java dan Xc.java punya implementasi JNI.
- Nama library: Java memuat `ptyjni` dan `xcjni`, CMake menghasilkan keduanya.
- API Java: tidak ada API Java 9+ (sourceCompatibility 1.8 aman).
- Native: `ptyjni.c`, `xc_jni.c`, dan `mylib.c` dikompilasi dengan gcc (header JNI tiruan). Tes PTY di Linux lulus 9/9.
- Manifest: semua activity yang dideklarasikan ada di source.
- Gradle: settings.gradle punya repo Chaquopy, ndkVersion dikunci, Gradle wrapper 8.2 dibuat otomatis di CI.

## Belum diperiksa (hanya bisa di GitHub Actions)

- Kompilasi Java penuh dengan android.jar (butuh Android SDK).
- Kompilasi native dengan NDK 26 (butuh jni.h asli dan toolchain NDK).
- Resolusi dependency Gradle dan Chaquopy (butuh internet).
- Perilaku di perangkat (PTY, proot, WebView).
