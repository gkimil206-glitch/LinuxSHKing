# Build native LinuxSHKing untuk Android (NDK). Dipanggil dari app/build.gradle.
# Library yang dibangun:
#   libptyjni.so : terminal PTY (dipakai com.linux.se.Pty)
#   libxcjni.so  : bridge mylib / dlopen (dipakai com.linux.se.Xc)
# Sengaja TIDAK memasukkan xc/pty_jni.c: itu API PTY lama dengan nama JNI yang bentrok
# dengan pty/ptyjni.c.
cmake_minimum_required(VERSION 3.22)
project(linuxshking_native C)

set(CMAKE_C_STANDARD 11)

add_library(ptyjni SHARED ${CMAKE_CURRENT_SOURCE_DIR}/../pty/ptyjni.c)
target_compile_options(ptyjni PRIVATE -Wall -Wextra -Wno-unused-parameter)

add_library(xcjni SHARED
  ${CMAKE_CURRENT_SOURCE_DIR}/../xc/xc_jni.c
  ${CMAKE_CURRENT_SOURCE_DIR}/../xc/mylib.c)
target_include_directories(xcjni PRIVATE ${CMAKE_CURRENT_SOURCE_DIR}/../xc)
target_compile_options(xcjni PRIVATE -Wall -Wextra -Wno-unused-parameter)
target_link_libraries(xcjni PRIVATE dl)
