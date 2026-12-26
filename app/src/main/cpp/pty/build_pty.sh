#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
# Build libptyjni.so di Termux. Butuh jni.h (pkg install openjdk-21).
if ! find "$PREFIX" -name jni.h 2>/dev/null | grep -q .; then
  pkg install -y openjdk-21
fi
JNI_H=$(find "$PREFIX" -name jni.h 2>/dev/null | head -1)
JNI_DIR=$(dirname "$JNI_H")
mkdir -p build
clang -shared -fPIC -O2 -Wall -I"$JNI_DIR" -I"$JNI_DIR/linux" \
  -o build/libptyjni.so ptyjni.c
termux-elf-cleaner build/libptyjni.so
file build/libptyjni.so
nm -D build/libptyjni.so | grep Java_com_linux_se_Pty
echo "OK: build/libptyjni.so"
