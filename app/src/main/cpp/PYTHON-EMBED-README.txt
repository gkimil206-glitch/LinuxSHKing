PYTHON ASLI DI DALAM APK (tanpa Termux, tanpa Chaquopy)

Yang harus Anda taruh sendiri (ambil dari build Python untuk Android, misalnya
release Android dari python.org, versi 3.11):

1. Library native (arm64 HP modern):
     app/src/main/jniLibs/arm64-v8a/libpython3.11.so

2. Header Python:
     app/src/main/cpp/python/include/python3.11/   (isi folder include/python3.11 dari build)

3. Standard library Python (folder lib/python3.11 dari build), disalin ke:
     app/src/main/assets/pyhome/lib/python3.11/

   Hasil akhirnya harus ada file:
     app/src/main/assets/pyhome/lib/python3.11/os.py

Kalau versi Python bukan 3.11, ganti nama "python3.11" di:
  - cpp/CMakeLists.txt
  - cpp/python/include/python3.11 (nama folder)
  - MainActivity.java (cek "lib/python3.11/os.py" dan System.loadLibrary("python3.11"))

Build: Gradle akan mengompilasi cpp/lskpy.c menjadi libskpy.so dan memasukkannya ke APK.
