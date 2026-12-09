#!/usr/bin/env python3
"""Copy bytes between this process and a login bash on a real pty."""

import os
import pty
import select
import struct
import sys
import termios
import fcntl


def set_size(fd: int, rows: int, cols: int) -> None:
    if rows < 2 or cols < 2:
        return
    packed = struct.pack("HHHH", rows, cols, 0, 0)
    fcntl.ioctl(fd, termios.TIOCSWINSZ, packed)


def main() -> None:
    pid, fd = pty.fork()
    if pid == 0:
        os.environ["TERM"] = "xterm-256color"
        os.environ["COLORTERM"] = "truecolor"
        # Only C/POSIX UTF-8 locales exist here; force C.UTF-8 to silence bash setlocale warnings.
        for key in ("LANG", "LC_ALL", "LC_CTYPE", "LC_COLLATE"):
            os.environ[key] = "C.UTF-8"
        home = os.environ.get("CURSOR_MOBILE_WORKSPACE") or os.environ.get("CURSOR_PHONE_WORKSPACE") or os.environ.get("HOME") or "/"
        try:
            os.chdir(home)
        except OSError:
            pass
        shell = os.environ.get("SHELL") or "bash"
        os.execvp(shell, [shell, "-l"])

    control = 3
    set_size(fd, 24, 80)
    stdin = sys.stdin.fileno()
    stdout = sys.stdout.buffer
    pending = b""
    watch = [fd, stdin, control]

    while True:
        readable, _, _ = select.select(watch, [], [])
        if fd in readable:
            try:
                data = os.read(fd, 65536)
            except OSError:
                return
            if not data:
                return
            stdout.write(data)
            stdout.flush()
        if stdin in readable:
            try:
                data = os.read(stdin, 65536)
            except OSError:
                return
            if not data:
                return
            os.write(fd, data)
        if control in readable:
            try:
                chunk = os.read(control, 256)
            except OSError:
                watch.remove(control)
                continue
            if not chunk:
                watch.remove(control)
                continue
            pending += chunk
            while b"\n" in pending:
                line, pending = pending.split(b"\n", 1)
                parts = line.split()
                if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
                    set_size(fd, int(parts[0]), int(parts[1]))


if __name__ == "__main__":
    main()
