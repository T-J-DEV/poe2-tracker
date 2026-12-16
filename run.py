#!/usr/bin/env python3
"""Install the web UI and run the tracker or its Angular development server."""

import argparse
import hashlib
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"
INSTALL_MARKER = WEB / "node_modules" / ".poe2-lock.sha256"


def npm_command():
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    if not npm:
        raise RuntimeError("npm was not found. Install Node.js with npm and reopen your terminal.")
    return npm


def ensure_web_dependencies(npm):
    lock = WEB / "package-lock.json"
    package = WEB / "package.json"
    digest = hashlib.sha256(lock.read_bytes() + package.read_bytes()).hexdigest()
    if INSTALL_MARKER.is_file() and INSTALL_MARKER.read_text().strip() == digest:
        return
    print("Installing Angular dependencies (npm ci)...", flush=True)
    subprocess.run([npm, "ci"], cwd=WEB, check=True)
    INSTALL_MARKER.write_text(digest + "\n")


def build_web(npm):
    print("Building Angular UI...", flush=True)
    subprocess.run([npm, "run", "build"], cwd=WEB, check=True)
    if not (WEB / "dist" / "web" / "browser" / "index.html").is_file():
        raise RuntimeError("Angular build finished without web/dist/web/browser/index.html")


def start_process(command, cwd, env=None):
    if os.name == "nt":
        return subprocess.Popen(command, cwd=cwd, env=env,
                                creationflags=subprocess.CREATE_NEW_PROCESS_GROUP)
    return subprocess.Popen(command, cwd=cwd, env=env, start_new_session=True)


def stop_process(process):
    if process.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
    else:
        os.killpg(process.pid, signal.SIGTERM)
    try:
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        if os.name == "nt":
            process.kill()
        else:
            os.killpg(process.pid, signal.SIGKILL)
        process.wait()


def run_dev(npm):
    print("Starting Python API and Angular dev server...", flush=True)
    backend = start_process([sys.executable, "server.py"], ROOT,
                            env={**os.environ, "POE2_DEV": "1"})
    frontend = None
    try:
        # The backend must be present for Angular's /api and /auth proxy.
        time.sleep(0.3)
        if backend.poll() is not None:
            raise RuntimeError("Python server failed to start. Check that ports 8090 and 8080 are free.")
        frontend = start_process([npm, "run", "start"], WEB)
        print("Open http://127.0.0.1:4200/ for hot reload and Angular DevTools.", flush=True)
        print("Press Ctrl+C to stop both servers.", flush=True)
        while True:
            for name, process in (("Python server", backend), ("Angular dev server", frontend)):
                code = process.poll()
                if code is not None:
                    raise RuntimeError(f"{name} stopped (exit {code}).")
            time.sleep(0.5)
    finally:
        if frontend:
            stop_process(frontend)
        stop_process(backend)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Run the PoE2 tracker from a fresh clone")
    parser.add_argument("mode", nargs="?", default="run", choices=("run", "dev"),
                        help="run: build and serve on 8090; dev: Angular hot reload on 4200")
    args = parser.parse_args(argv)
    try:
        npm = npm_command()
        ensure_web_dependencies(npm)
        if args.mode == "dev":
            run_dev(npm)
        else:
            build_web(npm)
            from server import main as serve
            serve()
    except KeyboardInterrupt:
        print("\nStopped.", flush=True)
    except (OSError, RuntimeError, subprocess.CalledProcessError) as exc:
        print(f"Startup failed: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
