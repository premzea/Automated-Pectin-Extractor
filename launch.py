#!/usr/bin/env python3
"""
Bioreactor Studio Launcher Script
Launches both the FastAPI backend and Vite frontend processes concurrently and handles graceful shutdown.
"""

import os
import sys
import time
import subprocess
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
BACKEND_DIR = ROOT_DIR / "src" / "backend"
FRONTEND_DIR = ROOT_DIR / "src" / "frontend"

def find_python():
    venv_python = BACKEND_DIR / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if venv_python.exists():
        return str(venv_python)
    return sys.executable

def kill_port_processes():
    """Kills processes on ports 5000 and 5173 if running under Linux/WSL."""
    if os.name != "nt":
        try:
            subprocess.run(["fuser", "-k", "5000/tcp", "5173/tcp"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except Exception:
            pass

def main():
    kill_port_processes()
    python_cmd = find_python()

    print("==========================================", flush=True)
    print("    Starting Bioreactor Studio System    ", flush=True)
    print("==========================================", flush=True)
    print(f"[INFO] Using Python: {python_cmd}", flush=True)

    processes = []

    try:
        # Start backend
        print("[INFO] Launching FastAPI Backend on http://127.0.0.1:5000...", flush=True)
        backend_proc = subprocess.Popen(
            [python_cmd, str(BACKEND_DIR / "main.py")],
            cwd=str(BACKEND_DIR)
        )
        processes.append(("Backend", backend_proc))

        # Start frontend
        print("[INFO] Launching Vite Frontend on http://localhost:5173...", flush=True)
        if os.name == "nt":
            frontend_cmd = ["npm.cmd", "run", "dev"]
        else:
            wslpath_res = subprocess.run(["which", "wslpath"], capture_output=True, text=True)
            cmd_res = subprocess.run(["which", "cmd.exe"], capture_output=True, text=True)
            if wslpath_res.returncode == 0 and cmd_res.returncode == 0:
                win_path = subprocess.run(["wslpath", "-w", str(FRONTEND_DIR)], capture_output=True, text=True).stdout.strip()
                frontend_cmd = ["cmd.exe", "/c", f"pushd {win_path} && npm run dev"]
            else:
                frontend_cmd = ["npm", "run", "dev"]

        frontend_proc = subprocess.Popen(
            frontend_cmd,
            cwd=str(FRONTEND_DIR)
        )
        processes.append(("Frontend", frontend_proc))

        print("==========================================", flush=True)
        print("  Bioreactor Studio is up and running!    ")
        print("  Backend API:  http://127.0.0.1:5000      ")
        print("  Frontend UI:  http://localhost:5173     ")
        print("  Press CTRL+C to stop all services.     ")
        print("==========================================", flush=True)

        # Monitor processes
        while True:
            for name, proc in processes:
                poll = proc.poll()
                if poll is not None:
                    print(f"[WARNING] {name} process exited with code {poll}", flush=True)
                    sys.exit(poll)
            time.sleep(1)

    except KeyboardInterrupt:
        print("\n[INFO] Shutdown requested by user (Ctrl+C). Terminating processes...", flush=True)
    finally:
        for name, proc in processes:
            if proc.poll() is None:
                print(f"[INFO] Terminating {name} (PID {proc.pid})...", flush=True)
                proc.terminate()
                try:
                    proc.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    proc.kill()
        print("[INFO] All services stopped.", flush=True)

if __name__ == "__main__":
    main()
