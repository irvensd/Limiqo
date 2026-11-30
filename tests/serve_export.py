"""Serve an Expo static export locally with extensionless route URLs."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


class ExpoExportHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        file = Path(self.translate_path(path))
        if not file.exists() and file.with_suffix(".html").is_file():
            self.path = path + ".html"
        super().do_GET()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--port", type=int, default=8082)
    args = parser.parse_args()
    handler = partial(ExpoExportHandler, directory=args.directory.resolve())
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        server.serve_forever()
