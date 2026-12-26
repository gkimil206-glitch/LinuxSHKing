/* Bridge PTY untuk com.linux.se.Pty.
 * Membuka pseudo-terminal (posix_openpt), menjalankan program di dalamnya, lalu
 * menyediakan read/write/resize/wait/close ke Java. Tanpa libutil (forkpty).
 */
#define _GNU_SOURCE
#include <stddef.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <unistd.h>
#include <sys/ioctl.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <termios.h>
#include <jni.h>

#define PTY_MAX 8

typedef struct {
    int used;
    int fd;
    pid_t pid;
} pty_slot;

static pty_slot slots[PTY_MAX];
static char last_error[256] = "";

static void set_error(const char *msg) {
    strncpy(last_error, msg, sizeof(last_error) - 1);
    last_error[sizeof(last_error) - 1] = '\0';
}

/* Ambil string Java menjadi C string milik sendiri (harus di-free). */
static char *jstr_dup(JNIEnv *env, jstring js) {
    if (!js) return NULL;
    const char *c = (*env)->GetStringUTFChars(env, js, NULL);
    if (!c) return NULL;
    char *d = strdup(c);
    (*env)->ReleaseStringUTFChars(env, js, c);
    return d;
}

/* Ubah String[] menjadi char** NULL-terminated. */
static char **jarr_dup(JNIEnv *env, jobjectArray arr) {
    if (!arr) {
        char **none = malloc(sizeof(char *));
        if (none) none[0] = NULL;
        return none;
    }
    jsize n = (*env)->GetArrayLength(env, arr);
    char **out = calloc((size_t)n + 1, sizeof(char *));
    if (!out) return NULL;
    for (jsize i = 0; i < n; i++) {
        jstring s = (jstring)(*env)->GetObjectArrayElement(env, arr, i);
        out[i] = jstr_dup(env, s);
    }
    out[n] = NULL;
    return out;
}

static void free_arr(char **a) {
    if (!a) return;
    for (char **p = a; *p; p++) free(*p);
    free(a);
}

static pty_slot *get_slot(int id) {
    if (id < 0 || id >= PTY_MAX || !slots[id].used) return NULL;
    return &slots[id];
}

JNIEXPORT jint JNICALL
Java_com_linux_se_Pty_spawn(JNIEnv *env, jclass cls, jstring jpath, jobjectArray jargv,
                            jobjectArray jenv, jstring jcwd) {
    (void)cls;
    int id = -1;
    for (int i = 0; i < PTY_MAX; i++) {
        if (!slots[i].used) { id = i; break; }
    }
    if (id < 0) { set_error("slot PTY penuh"); return -1; }

    char *path = jstr_dup(env, jpath);
    char *cwd = jstr_dup(env, jcwd);
    char **argv = jarr_dup(env, jargv);
    char **envp = jarr_dup(env, jenv);
    if (!path || !argv || !envp) {
        free(path); free(cwd); free_arr(argv); free_arr(envp);
        set_error("memori habis");
        return -1;
    }

    signal(SIGPIPE, SIG_IGN);
    int master = posix_openpt(O_RDWR | O_NOCTTY | O_CLOEXEC);
    if (master < 0) { set_error(strerror(errno)); goto fail; }
    if (grantpt(master) != 0 || unlockpt(master) != 0) { set_error(strerror(errno)); close(master); goto fail; }
    const char *slave_name = ptsname(master);
    if (!slave_name) { set_error("ptsname gagal"); close(master); goto fail; }
    char *slave_copy = strdup(slave_name);

    pid_t pid = fork();
    if (pid < 0) {
        set_error(strerror(errno));
        free(slave_copy);
        close(master);
        goto fail;
    }
    if (pid == 0) {
        /* proses anak: hanya panggilan yang aman setelah fork */
        setsid();
        int slave = open(slave_copy, O_RDWR);
        if (slave < 0) _exit(126);
        ioctl(slave, TIOCSCTTY, 0);
        dup2(slave, 0);
        dup2(slave, 1);
        dup2(slave, 2);
        if (slave > 2) close(slave);
        if (cwd && chdir(cwd) != 0) chdir("/");
        execve(path, argv, envp);
        _exit(127);
    }
    free(slave_copy);
    slots[id].used = 1;
    slots[id].fd = master;
    slots[id].pid = pid;
    free(path); free(cwd); free_arr(argv); free_arr(envp);
    last_error[0] = '\0';
    return id;

fail:
    free(path); free(cwd); free_arr(argv); free_arr(envp);
    return -1;
}

JNIEXPORT jint JNICALL
Java_com_linux_se_Pty_read(JNIEnv *env, jclass cls, jint id, jbyteArray buf) {
    (void)cls;
    pty_slot *s = get_slot(id);
    if (!s) return -1;
    jsize len = (*env)->GetArrayLength(env, buf);
    if (len <= 0) return 0;
    char *tmp = malloc((size_t)len);
    if (!tmp) return -1;
    ssize_t n;
    do {
        n = read(s->fd, tmp, (size_t)len);
    } while (n < 0 && errno == EINTR);
    if (n > 0) (*env)->SetByteArrayRegion(env, buf, 0, (jsize)n, (const jbyte *)tmp);
    free(tmp);
    if (n < 0) return -1; /* EIO berarti proses anak sudah selesai */
    return (jint)n;
}

JNIEXPORT jint JNICALL
Java_com_linux_se_Pty_write(JNIEnv *env, jclass cls, jint id, jbyteArray data, jint len) {
    (void)cls;
    pty_slot *s = get_slot(id);
    if (!s || len <= 0) return len <= 0 ? 0 : -1;
    char *tmp = malloc((size_t)len);
    if (!tmp) return -1;
    (*env)->GetByteArrayRegion(env, data, 0, len, (jbyte *)tmp);
    jint done = 0;
    while (done < len) {
        ssize_t n = write(s->fd, tmp + done, (size_t)(len - done));
        if (n < 0) {
            if (errno == EINTR) continue;
            free(tmp);
            return -1;
        }
        done += (jint)n;
    }
    free(tmp);
    return done;
}

JNIEXPORT void JNICALL
Java_com_linux_se_Pty_resize(JNIEnv *env, jclass cls, jint id, jint cols, jint rows) {
    (void)env;
    (void)cls;
    pty_slot *s = get_slot(id);
    if (!s) return;
    struct winsize ws;
    memset(&ws, 0, sizeof(ws));
    ws.ws_col = (unsigned short)cols;
    ws.ws_row = (unsigned short)rows;
    ioctl(s->fd, TIOCSWINSZ, &ws);
}

/* Kode keluar proses; -1 bila masih jalan (jika block=false), -2 bila id tidak valid. */
JNIEXPORT jint JNICALL
Java_com_linux_se_Pty_wait(JNIEnv *env, jclass cls, jint id, jboolean block) {
    (void)env;
    (void)cls;
    pty_slot *s = get_slot(id);
    if (!s) return -2;
    int status = 0;
    pid_t r;
    do {
        r = waitpid(s->pid, &status, block ? 0 : WNOHANG);
    } while (r < 0 && errno == EINTR);
    if (r == 0) return -1;
    if (r < 0) return -2;
    if (WIFEXITED(status)) return WEXITSTATUS(status);
    if (WIFSIGNALED(status)) return 128 + WTERMSIG(status);
    return -1;
}

JNIEXPORT void JNICALL
Java_com_linux_se_Pty_signal(JNIEnv *env, jclass cls, jint id, jint sig) {
    (void)env;
    (void)cls;
    pty_slot *s = get_slot(id);
    if (s) kill(s->pid, sig);
}

JNIEXPORT void JNICALL
Java_com_linux_se_Pty_close(JNIEnv *env, jclass cls, jint id) {
    (void)env;
    (void)cls;
    pty_slot *s = get_slot(id);
    if (!s) return;
    close(s->fd);
    s->used = 0;
    s->fd = -1;
    s->pid = 0;
}

JNIEXPORT jstring JNICALL
Java_com_linux_se_Pty_lastError(JNIEnv *env, jclass cls) {
    (void)cls;
    return (*env)->NewStringUTF(env, last_error);
}
