# Perbaikan bug (LinuxSHKing)

1. Terminal bisa macet di status "busy" selamanya.
   Penyebab: thread latar belakang (wget, curl, models Gemini, runTool, dan thread Python)
   hanya menangkap Exception. Jika job melempar Error (misalnya StackOverflowError atau
   NoClassDefFoundError), thread mati sebelum busy direset, dan terminal macet.
   Perbaikan: catch di dalam blok thread diubah menjadi Throwable (7 blok di MainActivity).

2. ChatApi crash saat AI menjalankan list_files di folder kosong pada Android 7.x (API 24-25).
   Penyebab: String.join baru tersedia di API 26, sedangkan minSdk project ini 24.
   Perbaikan: diganti dengan loop StringBuilder biasa.

Diuji ulang: 17 tes AI dan server (agent tool calls, mode teks) lulus.
