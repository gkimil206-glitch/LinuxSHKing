/* Tes host untuk ptyjni.c: memanggil fungsi JNI langsung dengan JNIEnv tiruan.
 * Menjalankan PTY sungguhan di Linux (posix_openpt, fork, execve). */
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <signal.h>
#include <sys/wait.h>
#include "jni-min/jni.h"

/* representasi array dan string untuk JNIEnv tiruan */
typedef struct { jsize n; void **items; } fake_objarr;
typedef struct { jsize n; jbyte *data; } fake_bytes;

static const char *f_get_utf(JNIEnv *e, jstring s, jboolean *c) { (void)e; if (c) *c = 0; return (const char *)s; }
static void f_rel_utf(JNIEnv *e, jstring s, const char *c) { (void)e; (void)s; (void)c; }
static jstring f_new_utf(JNIEnv *e, const char *u) { (void)e; return (jstring)strdup(u); }
static jsize f_arr_len(JNIEnv *e, jobject a) {
    (void)e; return ((fake_objarr *)a)->n;
}
static jobject f_obj_elem(JNIEnv *e, jobjectArray a, jsize i) {
    (void)e; return ((fake_objarr *)a)->items[i];
}
static void f_get_bytes(JNIEnv *e, jbyteArray a, jsize st, jsize len, jbyte *buf) {
    (void)e; memcpy(buf, ((fake_bytes *)a)->data + st, (size_t)len);
}
static void f_set_bytes(JNIEnv *e, jbyteArray a, jsize st, jsize len, const jbyte *buf) {
    (void)e; memcpy(((fake_bytes *)a)->data + st, buf, (size_t)len);
}

static const struct JNINativeInterface_ FN = {
    f_get_utf, f_rel_utf, f_new_utf, f_arr_len, f_obj_elem, f_get_bytes, f_set_bytes
};

/* deklarasi fungsi JNI dari ptyjni.c */
jint Java_com_linux_se_Pty_spawn(JNIEnv *, jclass, jstring, jobjectArray, jobjectArray, jstring);
jint Java_com_linux_se_Pty_read(JNIEnv *, jclass, jint, jbyteArray);
jint Java_com_linux_se_Pty_write(JNIEnv *, jclass, jint, jbyteArray, jint);
void Java_com_linux_se_Pty_resize(JNIEnv *, jclass, jint, jint, jint);
jint Java_com_linux_se_Pty_wait(JNIEnv *, jclass, jint, jboolean);
void Java_com_linux_se_Pty_signal(JNIEnv *, jclass, jint, jint);
void Java_com_linux_se_Pty_close(JNIEnv *, jclass, jint);

static JNIEnv env = &FN;
static int fails = 0;
static void check(int ok, const char *name) {
    printf("%s %s\n", ok ? "PASS" : "FAIL", name);
    if (!ok) fails++;
}

static fake_objarr make_arr(char **items) {
    fake_objarr a; a.n = 0;
    while (items[a.n]) a.n++;
    a.items = (void **)items;
    return a;
}

/* spawn dengan argv dan env sederhana */
static int spawn(const char *path, char **argv) {
    char *envp[] = {"PATH=/usr/bin:/bin", "TERM=xterm-256color", NULL};
    fake_objarr av = make_arr(argv);
    fake_objarr ev = make_arr(envp);
    return Java_com_linux_se_Pty_spawn(&env, NULL, (jstring)path, (jobjectArray)&av, (jobjectArray)&ev, NULL);
}

/* baca sampai EOF (read <0), kembalikan teks */
static int read_all(int id, char *out, size_t cap) {
    size_t used = 0;
    jbyte buf[256];
    fake_bytes fb = {sizeof buf, buf};
    for (;;) {
        jint n = Java_com_linux_se_Pty_read(&env, NULL, id, (jbyteArray)&fb);
        if (n <= 0) break;
        if (used + (size_t)n >= cap) n = (jint)(cap - used - 1);
        memcpy(out + used, buf, (size_t)n);
        used += (size_t)n;
        if (used >= cap - 1) break;
    }
    out[used] = '\0';
    return (int)used;
}

int main(void) {
    signal(SIGPIPE, SIG_IGN);
    char out[4096];

    /* 1. perintah shell + exit code */
    {
        char *argv[] = {"/bin/sh", "-c", "echo LSKPTY_$((6*7)); exit 5", NULL};
        int id = spawn("/bin/sh", argv);
        check(id >= 0, "spawn /bin/sh berhasil");
        read_all(id, out, sizeof out);
        check(strstr(out, "LSKPTY_42") != NULL, "output shell diterima lewat PTY");
        int code = Java_com_linux_se_Pty_wait(&env, NULL, id, 1);
        check(code == 5, "exit code shell = 5");
        Java_com_linux_se_Pty_close(&env, NULL, id);
    }

    /* 2. input dikirim ke shell interaktif (cat mengembalikan input) */
    {
        char *argv[] = {"/bin/cat", NULL};
        int id = spawn("/bin/cat", argv);
        jbyte msg[] = "halo-pty\n";
        fake_bytes fb = {(jsize)sizeof(msg) - 1, msg};
        jint w = Java_com_linux_se_Pty_write(&env, NULL, id, (jbyteArray)&fb, (jint)sizeof(msg) - 1);
        check(w == (jint)sizeof(msg) - 1, "write ke PTY menulis semua byte");
        usleep(200000);
        jbyte rb[256];
        fake_bytes rf = {sizeof rb, rb};
        jint n = Java_com_linux_se_Pty_read(&env, NULL, id, (jbyteArray)&rf);
        check(n > 0 && memmem(rb, (size_t)n, "halo-pty", 8) != NULL, "input kembali lewat PTY (cat)");
        check(Java_com_linux_se_Pty_wait(&env, NULL, id, 0) == -1, "wait non-blok: proses masih jalan");
        Java_com_linux_se_Pty_signal(&env, NULL, id, 15);
        Java_com_linux_se_Pty_wait(&env, NULL, id, 1);
        Java_com_linux_se_Pty_close(&env, NULL, id);
    }

    /* 3. resize: ukuran yang di-set dibaca shell lewat stty size */
    {
        char *argv[] = {"/bin/sh", "-c", "sleep 0.5; stty size", NULL};
        int id = spawn("/bin/sh", argv);
        Java_com_linux_se_Pty_resize(&env, NULL, id, 120, 40);
        read_all(id, out, sizeof out);
        check(strstr(out, "40 120") != NULL, "resize diteruskan ke PTY (stty size = 40 120)");
        Java_com_linux_se_Pty_close(&env, NULL, id);
    }

    /* 4. binary tidak ada -> exit 127 */
    {
        char *argv[] = {"/no/such/binary", NULL};
        int id = spawn("/no/such/binary", argv);
        read_all(id, out, sizeof out);
        int code = Java_com_linux_se_Pty_wait(&env, NULL, id, 1);
        check(code == 127, "binary tidak ada -> exit 127");
        Java_com_linux_se_Pty_close(&env, NULL, id);
    }

    /* 5. id tidak valid */
    check(Java_com_linux_se_Pty_wait(&env, NULL, 99, 0) == -2, "id tidak valid -> -2");

    printf(fails ? "GAGAL %d\n" : "SEMUA LULUS\n", fails);
    return fails ? 1 : 0;
}
