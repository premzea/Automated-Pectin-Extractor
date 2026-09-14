#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "=========================================="
echo "    Starting Bioreactor Studio System    "
echo "=========================================="

cleanup() {
    echo ""
    echo "[INFO] Shutting down Bioreactor Studio processes..."
    if [ -n "$BACKEND_PID" ] && kill -0 "$BACKEND_PID" 2>/dev/null; then
        echo "[INFO] Stopping backend process (PID $BACKEND_PID)..."
        kill -TERM "$BACKEND_PID" 2>/dev/null || kill -9 "$BACKEND_PID" 2>/dev/null
    fi
    if [ -n "$FRONTEND_PID" ] && kill -0 "$FRONTEND_PID" 2>/dev/null; then
        echo "[INFO] Stopping frontend process (PID $FRONTEND_PID)..."
        kill -TERM "$FRONTEND_PID" 2>/dev/null || kill -9 "$FRONTEND_PID" 2>/dev/null
    fi
    echo "[INFO] Shutdown complete."
}

trap cleanup EXIT INT TERM

# Ensure ports 5000 and 5173 are free before starting
if command -v fuser >/dev/null 2>&1; then
    fuser -k 5000/tcp 5173/tcp >/dev/null 2>&1 || true
fi

# 1. Determine Python command & virtual environment
VENV_PYTHON="$SCRIPT_DIR/src/backend/.venv/bin/python"
if [ -x "$VENV_PYTHON" ]; then
    PYTHON_CMD="$VENV_PYTHON"
elif command -v python3 >/dev/null 2>&1; then
    PYTHON_CMD="python3"
elif command -v python >/dev/null 2>&1; then
    PYTHON_CMD="python"
else
    echo "[ERROR] Python executable not found!"
    exit 1
fi

echo "[INFO] Using Python: $PYTHON_CMD"

# 2. Start Backend Server
echo "[INFO] Launching FastAPI backend on http://127.0.0.1:5000..."
"$PYTHON_CMD" "$SCRIPT_DIR/src/backend/main.py" &
BACKEND_PID=$!
echo "[INFO] Backend started with PID $BACKEND_PID"

# 3. Start Frontend Server
echo "[INFO] Launching Vite frontend dev server..."
if command -v wslpath >/dev/null 2>&1 && command -v cmd.exe >/dev/null 2>&1; then
    WIN_FRONTEND_PATH="$(wslpath -w "$SCRIPT_DIR/src/frontend")"
    cmd.exe /c "pushd $WIN_FRONTEND_PATH && npm run dev" &
    FRONTEND_PID=$!
else
    (cd "$SCRIPT_DIR/src/frontend" && npm run dev) &
    FRONTEND_PID=$!
fi
echo "[INFO] Frontend started with PID $FRONTEND_PID"

sleep 3

echo "=========================================="
echo "  Bioreactor Studio is up and running!    "
echo "  Backend API:  http://127.0.0.1:5000      "
echo "  Frontend UI:  http://localhost:5173     "
echo "  Press CTRL+C to stop all services.     "
echo "=========================================="

wait "$BACKEND_PID" "$FRONTEND_PID"
