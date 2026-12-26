/* JNI bridge untuk com.linux.se.Xc.
 * - Versi bawaan: mylib.c yang ikut di-compile.
 * - Lib dari luar (.so hasil build Termux): dimuat lewat dlopen, lalu dipakai menggantikan bawaan.
 */
#include <stddef.h>
#include <stdlib.h>
#include <string.h>
#include <dlfcn.h>
#include <jni.h>
#include "mylib.h"

static void *ext_handle = NULL;
static int (*ext_add)(int, int) = NULL;
static const char *(*ext_version)(void) = NULL;
static char last_error[512] = "";

JNIEXPORT jboolean JNICALL
Java_com_linux_se_Xc_loadFile(JNIEnv *env, jclass cls, jstring jpath) {
    (void)cls;
    const char *path = (*env)->GetStringUTFChars(env, jpath, NULL);
    int ok = 0;
    if (path == NULL) return JNI_FALSE;
    void *h = dlopen(path, RTLD_NOW | RTLD_LOCAL);
    if (!h) {
        const char *err = dlerror(); /* dlerror() hanya boleh dibaca sekali */
        strncpy(last_error, err ? err : "dlopen gagal", sizeof(last_error) - 1);
        last_error[sizeof(last_error) - 1] = '\0';
    } else {
        void *a = dlsym(h, "mylib_add");
        void *v = dlsym(h, "mylib_version");
        if (a && v) {
            ext_handle = h;
            ext_add = (int (*)(int, int))a;
            ext_version = (const char *(*)(void))v;
            last_error[0] = '\0';
            ok = 1;
        } else {
            strncpy(last_error, "simbol mylib_add / mylib_version tidak ada di library", sizeof(last_error) - 1);
            last_error[sizeof(last_error) - 1] = '\0';
            dlclose(h);
        }
    }
    (*env)->ReleaseStringUTFChars(env, jpath, path);
    return ok ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jstring JNICALL
Java_com_linux_se_Xc_lastError(JNIEnv *env, jclass cls) {
    (void)cls;
    return (*env)->NewStringUTF(env, last_error);
}

JNIEXPORT jboolean JNICALL
Java_com_linux_se_Xc_external(JNIEnv *env, jclass cls) {
    (void)env;
    (void)cls;
    return ext_add ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jint JNICALL
Java_com_linux_se_Xc_add(JNIEnv *env, jclass cls, jint a, jint b) {
    (void)env;
    (void)cls;
    if (ext_add) return (jint)ext_add((int)a, (int)b);
    return (jint)mylib_add((int)a, (int)b);
}

JNIEXPORT jstring JNICALL
Java_com_linux_se_Xc_version(JNIEnv *env, jclass cls) {
    (void)cls;
    const char *v = ext_version ? ext_version() : mylib_version();
    return (*env)->NewStringUTF(env, v);
}

/* ===== lib bernama (pkg install, hanya untuk com.linux.se) =====
 * Setiap lib wajib mengekspor: const char *xn_info(void)
 */
#define XN_MAX 3
typedef struct {
    char name[32];
    void *h;
    const char *(*info)(void);
} xn_slot;
static xn_slot xn_slots[XN_MAX];

static xn_slot *xn_find(const char *name) {
    for (int i = 0; i < XN_MAX; i++) {
        if (xn_slots[i].h && strcmp(xn_slots[i].name, name) == 0) return &xn_slots[i];
    }
    return NULL;
}

JNIEXPORT jboolean JNICALL
Java_com_linux_se_Xc_loadNamed(JNIEnv *env, jclass cls, jstring jname, jstring jpath) {
    (void)cls;
    const char *name = (*env)->GetStringUTFChars(env, jname, NULL);
    const char *path = (*env)->GetStringUTFChars(env, jpath, NULL);
    int ok = 0;
    if (name && path) {
        void *h = dlopen(path, RTLD_NOW | RTLD_LOCAL);
        if (!h) {
            const char *e = dlerror(); /* hanya boleh dibaca sekali */
            strncpy(last_error, e ? e : "dlopen gagal", sizeof(last_error) - 1);
            last_error[sizeof(last_error) - 1] = '\0';
        } else {
            void *f = dlsym(h, "xn_info");
            if (!f) {
                strncpy(last_error, "simbol xn_info tidak ada di library", sizeof(last_error) - 1);
                last_error[sizeof(last_error) - 1] = '\0';
                dlclose(h);
            } else {
                xn_slot *slot = xn_find(name);
                if (!slot) {
                    for (int i = 0; i < XN_MAX && !slot; i++) {
                        if (!xn_slots[i].h) slot = &xn_slots[i];
                    }
                }
                if (!slot) {
                    strncpy(last_error, "slot library penuh", sizeof(last_error) - 1);
                    last_error[sizeof(last_error) - 1] = '\0';
                    dlclose(h);
                } else {
                    if (slot->h) dlclose(slot->h);
                    strncpy(slot->name, name, sizeof(slot->name) - 1);
                    slot->name[sizeof(slot->name) - 1] = '\0';
                    slot->h = h;
                    slot->info = (const char *(*)(void))f;
                    last_error[0] = '\0';
                    ok = 1;
                }
            }
        }
    }
    if (name) (*env)->ReleaseStringUTFChars(env, jname, name);
    if (path) (*env)->ReleaseStringUTFChars(env, jpath, path);
    return ok ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jstring JNICALL
Java_com_linux_se_Xc_info(JNIEnv *env, jclass cls, jstring jname) {
    (void)cls;
    const char *name = (*env)->GetStringUTFChars(env, jname, NULL);
    const char *out = "";
    if (name) {
        xn_slot *s = xn_find(name);
        if (s && s->info) out = s->info();
        (*env)->ReleaseStringUTFChars(env, jname, name);
    }
    return (*env)->NewStringUTF(env, out ? out : "");
}
