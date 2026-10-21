"""Serve the browser demo locally.

Run from the project root with: python scripts/run_demo.py
"""
from __future__ import annotations

import argparse
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DOCS_DIR = PROJECT_ROOT / "docs"


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the FreezyStore browser demo.")
    parser.add_argument("--port", type=int, default=8000, help="Local port to serve on (default: 8000).")
    parser.add_argument("--no-browser", action="store_true", help="Do not open a browser automatically.")
    args = parser.parse_args()

    handler = partial(SimpleHTTPRequestHandler, directory=str(DOCS_DIR))
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        url = f"http://127.0.0.1:{args.port}/"
        print(f"FreezyStore demo running at {url}")
        print("Press Ctrl+C to stop the server.")
        if not args.no_browser:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("\nStopping FreezyStore demo.")


if __name__ == "__main__":
    main()
