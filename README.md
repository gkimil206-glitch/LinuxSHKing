# LinuxSHKing

Aplikasi Android yang menghadirkan terminal Linux (PTY), perintah `linux` (proot + rootfs Ubuntu/Alpine), dan desktop berbasis web.

## Struktur

- `app/src/main/java/com/linux/se/`: aplikasi utama (terminal, login, desktop, dll).
- `app/src/main/cpp/pty/ptyjni.c`: bridge PTY (`libptyjni.so`), dipakai `Pty.java`.
- `app/src/main/cpp/xc/`: bridge `xc_jni.c` dan `mylib.c` (`libxcjni.so`).
- `app/src/main/cpp/native/CMakeLists.txt`: build native Android, dipanggil dari Gradle.
- `app/src/main/cpp/xc/pty_jni.c`: API PTY lama, TIDAK dibangun (nama JNI-nya bentrok dengan `ptyjni.c`).
- `app/src/main/assets/`: UI web (terminal, desktop, linuxemu).
- `tests/host/`: tes PTY di Linux host.
- `CMakeLists.txt`: build dan tes native untuk Linux host.
- `.github/workflows/build.yml`: CI (tes native Linux, APK debug Android, release saat tag `v*`).

## Clone dan build

Build native dan tes di Linux (Ubuntu 24.04):

```
git clone https://github.com/USERNAME/LinuxSHKing.git
cd LinuxSHKing
sudo apt-get install -y cmake gcc make
./scripts/build_host.sh
```

Build APK debug (butuh Android SDK, NDK 26.1.10909125, CMake 3.22.1, JDK 17):

```
./gradlew :app:assembleDebug
```

Gradle wrapper dibuat otomatis oleh CI. Untuk build lokal, jalankan sekali `./scripts/bootstrap_gradle.sh` (butuh Gradle 8.2 terpasang), lalu `./gradlew :app:assembleDebug`.

## Terminal Linux

- Ketik perintah shell biasa di terminal aplikasi.
- Ketik `linux` untuk shell Linux di dalam proot (butuh `libproot.so` dan rootfs, lihat `LINUX-PROOT.md`).
- Ketik `help` untuk daftar perintah.

## Batasan yang jujur

- Build APK dan CI belum dijalankan dari lingkungan ini. Tes host PTY sudah lulus, tapi `ptyjni` di Android belum diuji di perangkat.
- `libproot.so` dan rootfs tidak disertakan (lihat `LINUX-PROOT.md`).
- Chaquopy butuh internet saat build untuk mengunduh Python.
- Login dan akun berbasis Firebase REST di `assets/js/86-login.js` belum diaudit di repo ini.
