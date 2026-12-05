import functools
import http.server
import os
import pathlib
import shutil
import subprocess
import sys
import threading
import webbrowser

PORT = 3847
ROOT = str(pathlib.Path(__file__).resolve().parent)


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".svg": "image/svg+xml",
        ".webmanifest": "application/manifest+json; charset=utf-8",
    }

    def send_head(self):
        rel = self.path.split("?", 1)[0].split("#", 1)[0]
        parts = [p for p in rel.split("/") if p]
        if any(p.startswith(".") or p == "__pycache__" for p in parts):
            self.send_error(404, "Not found")
            return None
        return super().send_head()

    def log_message(self, format, *args):
        pass


def open_browser(url: str, app_mode: bool):
    if app_mode:
        candidates = [
            "google-chrome", "chromium", "chromium-browser", "brave-browser", "microsoft-edge",
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        ]
        for c in candidates:
            exe = shutil.which(c) or (c if os.path.exists(c) else None)
            if exe:
                subprocess.Popen([exe, f"--app={url}"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                return
    webbrowser.open(url)


if __name__ == "__main__":
    app_mode = "--app" in sys.argv[1:]
    bound_handler = functools.partial(Handler, directory=ROOT)
    with http.server.ThreadingHTTPServer(("127.0.0.1", PORT), bound_handler) as httpd:
        url = f"http://127.0.0.1:{PORT}/"
        print(f"VersoDesk running at {url} (Ctrl+C to stop)")
        threading.Timer(0.15, lambda: open_browser(url, app_mode)).start()
        httpd.serve_forever()
