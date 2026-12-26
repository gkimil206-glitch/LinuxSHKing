# Linux sungguhan lewat proot (opsi 3)

Yang kamu perlu siapkan (aplikasi tidak menyertakan ini):

1. Binari proot untuk Android arm64, dinamai libproot.so.
   Taruh di: app/src/main/jniLibs/arm64-v8a/libproot.so
   (Opsional, untuk HP yang butuh loader: taruh juga libloader.so di folder yang sama.)
   Harus dibuild ulang APK-nya setelah file ini ditambahkan.

2. Rootfs Alpine minimal untuk arm64 (aarch64), format .tar.gz.
   Ambil dari alpinelinux.org (bagian "minirootfs"). Simpan sebagai linux-rootfs.tar.gz.
   Salin ke folder home aplikasi: di terminal, cp /sdcard/Download/linux-rootfs.tar.gz ~/

Pemakaian di terminal:
    linux status            cek proot, rootfs, dan arsip
    linux setup             pasang rootfs dari ~/linux-rootfs.tar.gz
    linux cat /etc/os-release
    linux apk update
    linux apk add nano
    linux python3 --version  (setelah apk add python3)

Catatan:
- Ini hanya satu perintah per panggilan. Sesi interaktif (seperti Termux) belum didukung.
- Ctrl+C menghentikan perintah yang sedang jalan.
- Pasang ulang rootfs: rm -r ~/.linux-rootfs lalu linux setup.
- Diuji di Linux hanya untuk pembuatan perintah dan pengecekan kode. Belum diuji dengan proot di HP.

## Git, Node, npm, pip, gcc, dll (lewat Linux)
Setelah `linux setup` berhasil, cukup:
    pkg install git        -> otomatis: linux apk update && linux apk add git
    pkg install node       -> nodejs
    pkg install pip        -> py3-pip
    pkg install gcc        -> gcc
    pkg list               -> daftar lengkap (termasuk yang lewat Linux)

Catatan:
- Perintah npm asli ada di dalam Linux: ketik `linux npm install` (npm bawaan terminal tetap server website).
- Pemasangan butuh internet. Hasilnya tersimpan di dalam rootfs, jadi tidak perlu dipasang ulang.
- Ctrl+C menghentikan pemasangan yang sedang berjalan.
