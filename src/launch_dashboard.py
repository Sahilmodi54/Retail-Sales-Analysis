"""Start the local dashboard API and open the browser."""

import sys
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path
from threading import Thread

import uvicorn


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DASHBOARD_URL = "http://127.0.0.1:8000"


def _wait_for_api(timeout_seconds: int = 20) -> bool:
    deadline = time.monotonic() + timeout_seconds
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(f"{DASHBOARD_URL}/api/health", timeout=1) as response:
                if response.status == 200:
                    return True
        except (OSError, urllib.error.URLError):
            time.sleep(0.25)
    return False


def main() -> None:
    import os

    os.chdir(PROJECT_ROOT)
    if not (PROJECT_ROOT / "web" / "dist" / "index.html").is_file():
        raise RuntimeError(
            "The web app has not been built yet. Follow the README setup steps and run "
            "`npm run export:web` from the web folder."
        )

    sys.path.insert(0, str(PROJECT_ROOT))
    from src.dashboard_api import app

    server = Thread(
        target=uvicorn.run,
        kwargs={
            "app": app,
            "host": "127.0.0.1",
            "port": 8000,
            "access_log": False,
            "log_level": "warning",
        },
        daemon=True,
    )
    server.start()
    if not _wait_for_api():
        raise RuntimeError(
            "The local dashboard did not start. Check whether port 8000 is already in use."
        )

    webbrowser.open(DASHBOARD_URL)
    print(f"Retail Insights is open at {DASHBOARD_URL}. Press Ctrl+C here to stop it.")
    try:
        while server.is_alive():
            server.join(timeout=1)
    except KeyboardInterrupt:
        print("\nStopping the local dashboard.")


if __name__ == "__main__":
    main()
