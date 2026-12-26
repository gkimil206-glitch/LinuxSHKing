#define _XOPEN_SOURCE 600
/* PTY untuk terminal gaya Termux: satu sesi shell interaktif.
 * Child hanya memanggil fungsi aman setelah fork; argv dan envp disiapkan di parent.
 */
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <termios.h>
#include <unistd.h>
#include <jni.h>

static int pty_master = -1;
static pid_t pty_child = -1;

static void pty_stop_impl(void) {
    if (pty_child > 0) {
        kill(pty_child, SIGKILL);
        waitpid(pty_child, NULL, 0);
    }
    if (pty_master >= 0) close(pty_master);
    pty_master = -1;
    pty_child = -1;
}

JNIEXPORT jboolean JNICALL
Java_com_linux_se_Pty_start(JNIEnv *env, jclass cls, jstring jshell, jstring jline,
                            jstring jcwd, jstring jhome, jstring jpath) {
    (void)cls;
    if (pty_master >= 0) pty_stop_impl();
    if (!jshell || !jline || !jcwd || !jhome || !jpath) return JNI_FALSE;

    const char *shell = (*env)->GetStringUTFChars(env, jshell, NULL);
    const char *line = (*env)->GetStringUTFChars(env, jline, NULL);
    const char *cwd = (*env)->GetStringUTFChars(env, jcwd, NULL);
    const char *home = (*env)->GetStringUTFChars(env, jhome, NULL);
    const char *path = (*env)->GetStringUTFChars(env, jpath, NULL);
    int ok = 0;

    /* argv dan envp disiapkan sebelum fork */
    static char home_env[1024], path_env[2048];
    snprintf(home_env, sizeof(home_env), "HOME=%s", home);
    snprintf(path_env, sizeof(path_env), "PATH=%s", path);
    char *envp[] = {
        home_env,
        path_env,
        "TERM=xterm-256color",
        "LANG=C.UTF-8",
        "ANDROID_ROOT=/system",
        "ANDROID_DATA=/data",
        NULL
    };
    char *argv[] = { (char *)shell, "-c", (char *)line, NULL };

    int m = posix_openpt(O_RDWR | O_NOCTTY);
    if (m >= 0 && grantpt(m) == 0 && unlockpt(m) == 0) {
        char slave_name[256];
        char *slave = ptsname(m);
        if (slave) {
            strncpy(slave_name, slave, sizeof(slave_name) - 1);
            slave_name[sizeof(slave_name) - 1] = '\0';
            struct winsize ws = { 40, 80, 0, 0 };
            ioctl(m, TIOCSWINSZ, &ws);
            pid_t pid = fork();
            if (pid == 0) {
                /* child: hanya syscall aman */
                setsid();
                int s = open(slave_name, O_RDWR);
                if (s >= 0) {
                    ioctl(s, TIOCSCTTY, 0);
                    dup2(s, 0);
                    dup2(s, 1);
                    dup2(s, 2);
                    if (s > 2) close(s);
                }
                close(m);
                if (cwd[0]) chdir(cwd);
                execve(shell, argv, envp);
                _exit(127);
            } else if (pid > 0) {
                pty_master = m;
                pty_child = pid;
                ok = 1;
                m = -1;
            }
        }
    }
    if (m >= 0) close(m);

    (*env)->ReleaseStringUTFChars(env, jshell, shell);
    (*env)->ReleaseStringUTFChars(env, jline, line);
    (*env)->ReleaseStringUTFChars(env, jcwd, cwd);
    (*env)->ReleaseStringUTFChars(env, jhome, home);
    (*env)->ReleaseStringUTFChars(env, jpath, path);
    return ok ? JNI_TRUE : JNI_FALSE;
}

/* Ubah byte keluaran menjadi UTF-8 yang aman untuk Java (ganti byte rusak dengan '?'). */
static size_t sanitize(const unsigned char *in, size_t n, char *out) {
    size_t o = 0;
    for (size_t i = 0; i < n; ) {
        unsigned char c = in[i];
        if (c == 0) { i++; continue; }
        if (c < 0x80) { out[o++] = (char)c; i++; continue; }
        if (c >= 0xC2 && c <= 0xDF && i + 1 < n && (in[i+1] & 0xC0) == 0x80) {
            out[o++] = (char)c; out[o++] = (char)in[i+1]; i += 2; continue;
        }
        if (c >= 0xE0 && c <= 0xEF && i + 2 < n && (in[i+1] & 0xC0) == 0x80 && (in[i+2] & 0xC0) == 0x80) {
            if (c == 0xED && in[i+1] >= 0xA0) { out[o++] = '?'; i++; continue; } /* surrogat */
            out[o++] = (char)c; out[o++] = (char)in[i+1]; out[o++] = (char)in[i+2]; i += 3; continue;
        }
        out[o++] = '?';
        i++;
    }
    out[o] = '\0';
    return o;
}

JNIEXPORT jstring JNICALL
Java_com_linux_se_Pty_read(JNIEnv *env, jclass cls) {
    (void)cls;
    if (pty_master < 0) return NULL;
    unsigned char buf[4096];
    static char out[4097];
    ssize_t n;
    do {
        n = read(pty_master, buf, sizeof(buf));
    } while (n < 0 && errno == EINTR);
    if (n <= 0) {
        /* sesi selesai (EIO / EOF) */
        pty_stop_impl();
        return NULL;
    }
    sanitize(buf, (size_t)n, out);
    return (*env)->NewStringUTF(env, out);
}

JNIEXPORT void JNICALL
Java_com_linux_se_Pty_write(JNIEnv *env, jclass cls, jstring js) {
    (void)cls;
    if (pty_master < 0 || !js) return;
    const char *s = (*env)->GetStringUTFChars(env, js, NULL);
    if (!s) return;
    size_t len = strlen(s), off = 0;
    while (off < len) {
        ssize_t w = write(pty_master, s + off, len - off);
        if (w < 0) {
            if (errno == EINTR) continue;
            break;
        }
        off += (size_t)w;
    }
    (*env)->ReleaseStringUTFChars(env, js, s);
}

JNIEXPORT void JNICALL
Java_com_linux_se_Pty_stop(JNIEnv *env, jclass cls) {
    (void)env;
    (void)cls;
    pty_stop_impl();
}
