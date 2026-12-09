# PTY locale

Bash -l warned `setlocale: en_US.UTF-8: No such file` because `ptyUtf8Env` defaulted LANG/LC_ALL to en_US.UTF-8 while proot only has C / C.utf8 / POSIX (`locale -a`). Fixed to force C.UTF-8 in `web/lib/pty-hub.ts` and `web/pty-host.py`.
