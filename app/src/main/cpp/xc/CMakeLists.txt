cmake_minimum_required(VERSION 3.22)
project(xcjni C)

# Bridge xc: mylib bawaan ikut di-compile, dan lib dari Termux bisa dimuat lewat dlopen.
add_library(xcjni SHARED xc_jni.c mylib.c)
target_include_directories(xcjni PRIVATE ${CMAKE_CURRENT_SOURCE_DIR})
target_link_libraries(xcjni dl)
set_target_properties(xcjni PROPERTIES C_STANDARD 11 POSITION_INDEPENDENT_CODE ON)
