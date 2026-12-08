"""Route Python webbrowser.open (Serena dashboard, etc.) to Cursor Mobile."""

from __future__ import annotations

import json
import os
from urllib.error import URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen


def _loopback(host: str | None) -> str:
    name = (host or "").lower()
    if name in {"localhost", "127.0.0.1", "::1", "0.0.0.0"}:
        return "127.0.0.1"
    return name


def _port(parsed) -> int:
    if parsed.port:
        return parsed.port
    return 443 if parsed.scheme == "https" else 80


def _same_origin(url: str, api: str) -> bool:
    try:
        target = urlparse(url)
        self = urlparse(api)
        return _loopback(target.hostname) == _loopback(self.hostname) and _port(target) == _port(self)
    except Exception:
        return False


def _mobile_open(url: object) -> bool:
    text = str(url or "").strip()
    if not text.lower().startswith(("http://", "https://")):
        return False
    api = (
        os.environ.get("CURSOR_MOBILE_API")
        or os.environ.get("CURSOR_PHONE_API")
        or "http://127.0.0.1:3000"
    ).rstrip("/")
    if _same_origin(text, api):
        return True
    body = json.dumps({"url": text, "reveal": True}).encode("utf-8")
    request = Request(
        f"{api}/api/browser",
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urlopen(request, timeout=3) as response:
            response.read()
        return True
    except (URLError, OSError, TimeoutError, ValueError):
        return False


try:
    import webbrowser

    class MobileBrowser(webbrowser.BaseBrowser):
        name = "cursor-mobile"

        def open(self, url: str, new: int = 0, autoraise: bool = True) -> bool:
            text = str(url or "").strip()
            if text.lower().startswith(("http://", "https://")):
                _mobile_open(text)
                # Never fall through to the OS browser while Mobile is the shell.
                return True
            return False

    webbrowser.register("cursor-mobile", None, MobileBrowser(), preferred=True)
    webbrowser.register("cursor-phone", None, MobileBrowser(), preferred=False)

    def open(url: str, new: int = 0, autoraise: bool = True) -> bool:
        text = str(url or "").strip()
        if text.lower().startswith(("http://", "https://")):
            _mobile_open(text)
            return True
        return False

    webbrowser.open = open  # type: ignore[method-assign]
    webbrowser.open_new = open  # type: ignore[method-assign]
    webbrowser.open_new_tab = open  # type: ignore[method-assign]
except Exception:
    pass
