# Folder ~/maneh + server localhost + auto-ekstrak (LinuxSHKing)

## File baru
- app/src/main/java/com/linux/se/LocalWebServer.java : server HTTP statis (127.0.0.1:8080, fallback 8081-8085), MIME type benar untuk js/css/img/font, dan tidak bisa keluar dari folder.
- app/src/main/java/com/linux/se/ManehHost.java : membuat ~/maneh, mengekstrak ZIP otomatis (cek tiap 3 detik), dan menulis perintah `npm` di usr/bin.

## Perubahan di MainActivity.java (sudah diterapkan)
- field: `private ManehHost maneh;`
- onCreate, setelah `cwd = homeDir;`: `new Thread(maneh::start, "maneh-init").start();`
- onDestroy: `if (maneh != null) maneh.stop();`

## Cara pakai di terminal
    cd ~/maneh
    ls
    npm start          -> Server jalan: http://localhost:8080/
Buka http://localhost:8080 di Chrome HP. Setelah ubah file, cukup refresh.

## Aturan
- ZIP dijatuhkan ke ~/maneh -> diekstrak ke folder bernama sama (mis. ~/maneh/ChatHgm-Website-UIUX/).
- ZIP yang isinya satu folder atas akan dilepas otomatis (tidak dobel).
- Root ~/maneh: jika ada index.html, itu yang tampil. Jika ada tepat satu situs (folder ber-index.html), otomatis dialihkan ke situ. Jika tidak, tampil daftar isi.
- Server hidup selama aplikasi LinuxSHKing terbuka.

## Catatan
- Folder home = getFilesDir()/home (data/user/0/com.linux.se/files/home). Kalau pakai varian desktop (com.linux.se.desktop), HOME-nya dataDir; ganti `new ManehHost(homeDir, usrBin)` sesuai home yang dipakai shell.
- Shebang npm memakai /system/bin/sh (ada di Android).
- Sudah diuji di Linux: ekstraksi, zip-slip ditolak, MIME, redirect, listing, path traversal, dan perintah npm. Belum diuji di build APK (tidak ada Android SDK di sini), jadi build dan jalankan sekali di HP.
