# Pasang WebView di APK LinuxSHKing

## 1. Salin file
Salin ke project:
    app/src/main/java/com/linux/se/WebViewActivity.java

## 2. Tambah Activity di AndroidManifest.xml
Letakkan di dalam <application>, misalnya setelah blok ScriptActivity:

    <activity
        android:name=".WebViewActivity"
        android:exported="false"
        android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|keyboardHidden|keyboard"
        android:windowSoftInputMode="adjustResize"
        android:theme="@android:style/Theme.Material.NoActionBar" />

## 3. Panggil dari perintah `web`
Di tempat perintah shell diproses (cari handler command di MainActivity / ShellSession),
tambahkan cabang untuk `web`:

    if (args.length >= 2 && args[0].equals("web")) {
        String url = args[1];
        if (!url.matches("(?i)^https?://.*")) url = "https://" + url;
        WebViewActivity.open(this, url);
        return;
    }

Atau langsung dari kode Java apa pun:

    WebViewActivity.open(context, "https://www.youtube.com");

## 4. Build
Build APK seperti biasa di AndroidIDE.

## Yang perlu kamu tahu (jujur)
- Ini belum saya compile. Sintaksnya belum dicek oleh javac (tidak ada di lingkungan ini).
  Kalau build gagal, kirim pesan errornya dan saya perbaiki.
- Kebanyakan situs jalan di WebView. Tapi tidak ada jaminan 100%:
  - Login Google bisa ditolak ("browser tidak aman"), karena Google memblokir login di WebView.
  - Beberapa video DRM (Netflix, sebagian layanan streaming) tidak akan main di WebView.
  - Upload file dari situs belum ditangani (perlu onShowFileChooser, bisa ditambah).
- Mode WebView tidak mengubah User-Agent jadi Chrome sepenuhnya. Itu hanya menghapus penanda "wv".
