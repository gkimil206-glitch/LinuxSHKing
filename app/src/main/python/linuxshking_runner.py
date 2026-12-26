import contextlib
import io
import os
import shlex
import sys
import traceback


def run_file(cwd, arg_line):
    """Jalankan file .py dengan folder kerja `cwd`. Output dikembalikan sebagai string."""
    try:
        args = shlex.split(arg_line)
    except ValueError as e:
        return "py: %s\n" % e
    if not args:
        return "usage: py <file.py> [args]\n"

    path = args[0] if os.path.isabs(args[0]) else os.path.join(cwd, args[0])
    if not os.path.isfile(path):
        return "python: can't open file '%s': No such file\n" % args[0]

    buf = io.StringIO()
    old_argv = sys.argv
    old_cwd = os.getcwd()
    sys.argv = [path] + args[1:]
    try:
        os.chdir(cwd)
        with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
            with open(path, encoding="utf-8") as f:
                code = compile(f.read(), path, "exec")
            exec(code, {"__name__": "__main__", "__file__": path})
    except SystemExit as e:
        buf.write("\n[exit %s]\n" % (e.code,))
    except BaseException:
        buf.write(traceback.format_exc())
    finally:
        sys.argv = old_argv
        try:
            os.chdir(old_cwd)
        except OSError:
            pass
    return buf.getvalue()
