# Root build: dipakai untuk build & tes di Linux host (CI).
# APK Android dibangun lewat Gradle (app/build.gradle), bukan dari sini.
cmake_minimum_required(VERSION 3.22)
project(LinuxSHKing C)

set(CMAKE_C_STANDARD 11)
option(LSK_BUILD_TESTS "Build tes host" ON)

# Tes host: ptyjni.c dikompilasi dengan jni.h tiruan (tests/host/jni-min) agar bisa dijalankan di Linux.
if(LSK_BUILD_TESTS)
  enable_testing()
  add_executable(pty_host_test
    tests/host/pty_host_test.c
    app/src/main/cpp/pty/ptyjni.c)
  target_include_directories(pty_host_test PRIVATE tests/host tests/host/jni-min)
  target_compile_options(pty_host_test PRIVATE -Wall -Wextra -Wno-unused-parameter)
  add_test(NAME pty_host_test COMMAND pty_host_test)
endif()
