/* JNI bridge: menjalankan Python (CPython yang di-embed di APK) tanpa Chaquopy/Termux. */
#include <jni.h>
#include <Python.h>
#include <stdlib.h>
#include <string.h>

static int py_inited = 0;

/* Skrip runner dijalankan di dalam interpreter. Path diambil dari environment supaya tidak perlu escaping. */
static const char *RUNNER =
    "import os, sys, contextlib, traceback\n"
    "p = os.environ['LSK_SCRIPT']\n"
    "o = os.environ['LSK_OUT']\n"
    "try:\n"
    "    os.chdir(os.environ['LSK_CWD'])\n"
    "except OSError:\n"
    "    pass\n"
    "sys.argv = [p] + os.environ.get('LSK_ARGS', '').split()\n"
    "out = open(o, 'w', encoding='utf-8')\n"
    "with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):\n"
    "    try:\n"
    "        src = open(p, encoding='utf-8').read()\n"
    "        exec(compile(src, p, 'exec'), {'__name__': '__main__', '__file__': p})\n"
    "    except SystemExit as e:\n"
    "        print('[exit %s]' % (e.code,))\n"
    "    except BaseException:\n"
    "        traceback.print_exc()\n"
    "out.close()\n";

JNIEXPORT jint JNICALL
Java_com_linux_se_PyNative_runFile(JNIEnv *env, jclass cls,
                                   jstring jhome, jstring jscript,
                                   jstring jout, jstring jargs, jstring jcwd) {
    (void)cls;
    const char *home = (*env)->GetStringUTFChars(env, jhome, NULL);
    const char *script = (*env)->GetStringUTFChars(env, jscript, NULL);
    const char *out = (*env)->GetStringUTFChars(env, jout, NULL);
    const char *args = (*env)->GetStringUTFChars(env, jargs, NULL);
    const char *cwd = (*env)->GetStringUTFChars(env, jcwd, NULL);
    int rc = -1;

    if (!py_inited) {
        /* PYTHONHOME harus di-set sebelum Py_Initialize. Pointer dibiarkan hidup selamanya. */
        wchar_t *wh = Py_DecodeLocale(home, NULL);
        if (wh) {
            Py_SetPythonHome(wh);
            Py_InitializeEx(0);
            py_inited = 1;
            /* lepas GIL dari thread init supaya thread lain bisa memanggil lewat PyGILState */
            PyEval_SaveThread();
        }
    }

    if (py_inited) {
        setenv("LSK_SCRIPT", script, 1);
        setenv("LSK_OUT", out, 1);
        setenv("LSK_ARGS", args, 1);
        setenv("LSK_CWD", cwd, 1);
        PyGILState_STATE gs = PyGILState_Ensure();
        rc = PyRun_SimpleString(RUNNER);
        PyGILState_Release(gs);
    }

    (*env)->ReleaseStringUTFChars(env, jhome, home);
    (*env)->ReleaseStringUTFChars(env, jscript, script);
    (*env)->ReleaseStringUTFChars(env, jout, out);
    (*env)->ReleaseStringUTFChars(env, jargs, args);
    (*env)->ReleaseStringUTFChars(env, jcwd, cwd);
    return (jint)rc;
}
