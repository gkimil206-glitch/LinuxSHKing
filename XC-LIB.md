# LinuxSHKing: project AndroidIDE (satu file)

Buka folder LinuxSHKing di AndroidIDE, lalu Build APK.

Lib libmylib.so (ARM64) sudah ada di app/src/main/jniLibs/arm64-v8a/ dan ikut di dalam APK.
Bridge libxcjni.so dibuild otomatis dari app/src/main/cpp/xc (CMake, perlu NDK dan CMake di AndroidIDE).

Di terminal:
    xc status      -> lib: APK
    xc add 2 3     -> 5
    xc version     -> mylib 1.0.0 (lewat JNI, sumber: APK)

Prioritas lib: hasil pkg install (xclib) > lib di APK > mylib bawaan bridge.

Catatan:
- Diuji di Linux: bridge JNI dan pemuatan lib lewat dlopen. Lib ARM64 dicek dengan file dan nm. Belum diuji di HP.
- Project memakai plugin Chaquopy (Python). Di AndroidIDE, plugin ini mungkin tidak bisa dimuat. Kalau build gagal di bagian itu, kirim pesan errornya.
- Folder cpp/lskpy.c (Python) tidak dibuild oleh project ini.

## Pembaruan: bridge tidak lagi dibuild oleh CMake
externalNativeBuild dihapus dari app/build.gradle. Bridge libxcjni.so dibuild di Termux
(lihat File.zip > mylib > build_bridge.sh), lalu ditaruh di:
    app/src/main/jniLibs/arm64-v8a/libxcjni.so

## Lib tambahan (pkg install, hanya com.linux.se)
Hanya tiga nama yang diterima: libbootxn.so, libadbxn.so, libwindxn.so (lihat File.zip > xnlibs).
Disimpan di folder privat aplikasi. Perintah: xn status, xn info <bootxn|adbxn|windxn>.
Saat ini hanya kerangka. Fungsinya belum diisi.

## Terminal interaktif (PTY)
Perintah: shell (shell Android), linux (shell Linux di proot).
Native PTY ada di libxcjni.so (cpp/xc/pty_jni.c). Bridge dibuild di Termux (File.zip > mylib > build_bridge.sh).
Keterbatasan: belum ada emulator layar penuh. Program seperti nano atau vim tidak tampil rapi, dan tombol panah belum dikirim ke sesi.
