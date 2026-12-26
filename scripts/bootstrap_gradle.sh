#!/usr/bin/env bash
# Membuat gradlew dan gradle-wrapper.jar secara otomatis (butuh Gradle terpasang sekali).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
if [ ! -f gradlew ]; then
  gradle wrapper --gradle-version 8.2
fi
chmod +x gradlew
echo "gradlew siap. Jalankan: ./gradlew :app:assembleDebug"
