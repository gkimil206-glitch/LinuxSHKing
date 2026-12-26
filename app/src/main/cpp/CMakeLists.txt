cmake_minimum_required(VERSION 3.22)
project(lskpy C)

# Header Python untuk Android diletakkan di: src/main/cpp/python/include/python3.11/
set(PY_INCLUDE "${CMAKE_CURRENT_SOURCE_DIR}/python/include/python3.11")
# libpython3.11.so diletakkan di: src/main/jniLibs/<abi>/libpython3.11.so
set(PY_LIB "${CMAKE_CURRENT_SOURCE_DIR}/../jniLibs/${ANDROID_ABI}/libpython3.11.so")

add_library(python3.11 SHARED IMPORTED)
set_target_properties(python3.11 PROPERTIES IMPORTED_LOCATION "${PY_LIB}")

add_library(lskpy SHARED lskpy.c)
target_include_directories(lskpy PRIVATE "${PY_INCLUDE}")
target_link_libraries(lskpy python3.11 log)
