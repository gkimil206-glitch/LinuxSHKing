#include "mylib.h"

#define MYLIB_VERSION "1.0.0"

int mylib_add(int a, int b) {
    return a + b;
}

const char *mylib_version(void) {
    return MYLIB_VERSION;
}
