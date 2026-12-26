/* Header JNI minimal UNTUK TEST HOST SAJA (bukan untuk build Android).
 * Hanya fungsi JNIEnv yang dipakai app/src/main/cpp/pty/ptyjni.c.
 * Build Android/CI memakai jni.h asli dari NDK / JDK. */
#ifndef LSK_TEST_JNI_MIN_H
#define LSK_TEST_JNI_MIN_H
#include <stdint.h>
typedef int32_t jint;
typedef uint8_t jboolean;
typedef int8_t jbyte;
typedef int32_t jsize;
typedef void *jobject;
typedef jobject jclass;
typedef jobject jstring;
typedef jobject jobjectArray;
typedef jobject jbyteArray;
#define JNI_FALSE 0
#define JNI_TRUE 1
#define JNIEXPORT
#define JNICALL
struct JNINativeInterface_;
typedef const struct JNINativeInterface_ *JNIEnv;
struct JNINativeInterface_ {
    const char *(*GetStringUTFChars)(JNIEnv *env, jstring str, jboolean *isCopy);
    void (*ReleaseStringUTFChars)(JNIEnv *env, jstring str, const char *chars);
    jstring (*NewStringUTF)(JNIEnv *env, const char *utf);
    jsize (*GetArrayLength)(JNIEnv *env, jobject array);
    jobject (*GetObjectArrayElement)(JNIEnv *env, jobjectArray array, jsize index);
    void (*GetByteArrayRegion)(JNIEnv *env, jbyteArray array, jsize start, jsize len, jbyte *buf);
    void (*SetByteArrayRegion)(JNIEnv *env, jbyteArray array, jsize start, jsize len, const jbyte *buf);
};
#endif
