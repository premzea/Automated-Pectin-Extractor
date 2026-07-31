"""
backend/main.py
MAIN BACKEND - runs on your PC/server.

Combines everything the plan describes as "backend": the WebSocket
Connection Manager (arduino <-> frontend), the REST command endpoints,
and the DSD AI optimization engine (statsmodels + scipy), all in one
FastAPI app, plus SQLite persistence. Also serves the frontend SPA as
static files so you don't need a separate web server.

Run with:
    uvicorn main:app --host 0.0.0.0 --port 8000 --reload

Requires:
    pip install fastapi "uvicorn[standard]" pydantic pandas numpy \
        statsmodels scipy --break-system-packages
"""

import itertools
import json
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

import random
import numpy as np
import pandas as pd
import statsmodels.api as sm
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from scipy.optimize import minimize

# ---------------------------------------------------------------------
# Paths / DB setup
# ---------------------------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "pectin_extractor.db"
FRONTEND_DIR = BASE_DIR.parent / "frontend"


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    conn = get_db()
    conn.execute("""
        CREATE TABLE IF NOT EXISTS readings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp_utc TEXT NOT NULL,
            timestamp_arduino INTEGER,
            reactor_T_C REAL, heater_T_C REAL, cooler_T_C REAL,
            pH REAL, lux REAL, conductivity REAL
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS status_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp_utc TEXT NOT NULL,
            message TEXT, value TEXT
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS optimization_runs (
            run_id TEXT PRIMARY KEY,
            timestamp_utc TEXT NOT NULL,
            active_factors TEXT,
            final_terms TEXT,
            optimal_factors TEXT,
            predicted_yield REAL,
            converged INTEGER,
            model_summary TEXT
        )
    """)
    conn.commit()
    conn.close()


# ---------------------------------------------------------------------
# DSD statistical engine (Phase 2)
# ---------------------------------------------------------------------

class DSDAnalyzer:
    """Stepwise-heredity OLS screening + constrained yield optimization
    for Definitive Screening Design data.

    NOTE: this is a functional implementation of the pipeline described
    in the plan (t-distribution-based OLS inference via statsmodels'
    default fit(), p<0.05 main-effect screening, heredity-respecting
    quadratic/interaction expansion, backward elimination, L-BFGS-B
    optimization) - not a substitute for validated DOE software. For
    decisions that matter, cross-check results against JMP/Minitab or
    a statistician before acting on them, especially with the very
    small sample sizes DSDs typically produce.
    """

    def __init__(self, data: pd.DataFrame, factor_columns: list[str], response_column: str = "yield"):
        self.data = data.copy()
        self.factor_columns = factor_columns
        self.response_column = response_column
        self.active_factors: list[str] = []
        self.final_terms: list[str] = []
        self.final_model = None

    def _fit_ols(self, X: pd.DataFrame, y: pd.Series):
        X_const = sm.add_constant(X, has_constant="add")
        # statsmodels' OLS().fit() computes p-values from the t-distribution
        # with (n - k) degrees of freedom by default - exactly the "robust
        # inference for small samples" behavior the plan calls for, no
        # extra configuration needed.
        return sm.OLS(y, X_const).fit()

    def screen_main_effects(self, alpha: float = 0.05):
        X = self.data[self.factor_columns]
        y = self.data[self.response_column]
        model = self._fit_ols(X, y)
        pvals = model.pvalues.drop("const", errors="ignore")
        self.active_factors = pvals[pvals < alpha].index.tolist()
        return model, pvals

    def _build_expanded_matrix(self) -> pd.DataFrame:
        X = self.data[self.active_factors].copy()
        for f in self.active_factors:
            X[f"{f}^2"] = self.data[f] ** 2
        for f1, f2 in itertools.combinations(self.active_factors, 2):
            X[f"{f1}*{f2}"] = self.data[f1] * self.data[f2]
        return X

    def _can_drop(self, term: str, remaining_terms: list[str]) -> bool:
        # Heredity: a main effect can't be dropped while its own quadratic
        # or an interaction it participates in is still in the model.
        if "^2" in term or "*" in term:
            return True
        for t in remaining_terms:
            if t == term:
                continue
            if t == f"{term}^2" or t.startswith(f"{term}*") or t.endswith(f"*{term}"):
                return False
        return True

    def fit_final_model(self, alpha: float = 0.05):
        if not self.active_factors:
            raise ValueError(f"No significant main effects found at alpha={alpha}")

        X = self._build_expanded_matrix()
        y = self.data[self.response_column]
        terms = list(X.columns)

        while True:
            model = self._fit_ols(X[terms], y)
            pvals = model.pvalues.drop("const", errors="ignore")
            if pvals.empty or pvals.max() < alpha:
                self.final_model = model
                self.final_terms = terms
                return model

            candidates = pvals.sort_values(ascending=False).index.tolist()
            dropped = False
            for cand in candidates:
                if self._can_drop(cand, terms):
                    terms.remove(cand)
                    dropped = True
                    break
            if not dropped:
                # nothing left that can legally be dropped without
                # violating heredity - stop here even if some terms
                # are still non-significant.
                self.final_model = model
                self.final_terms = terms
                return model

    def predict(self, factor_values: dict) -> float:
        row = {"const": 1.0}
        for term in self.final_terms:
            if "^2" in term:
                base = term.replace("^2", "")
                row[term] = factor_values[base] ** 2
            elif "*" in term:
                f1, f2 = term.split("*")
                row[term] = factor_values[f1] * factor_values[f2]
            else:
                row[term] = factor_values[term]
        x = pd.Series(row).reindex(self.final_model.params.index)
        return float(np.dot(self.final_model.params.values, x.values))

    def optimize(self, bounds: dict[str, tuple], fixed: Optional[dict] = None):
        fixed = fixed or {}
        x0, opt_bounds = [], []

        for f in self.factor_columns:
            if f in fixed:
                val = float(fixed[f])
                x0.append(val)
                opt_bounds.append((val, val))
            elif f in self.active_factors:
                lo, hi = bounds.get(f, (self.data[f].min(), self.data[f].max()))
                x0.append((lo + hi) / 2)
                opt_bounds.append((lo, hi))
            else:
                # Non-significant factor: neutralize to its center point
                # rather than letting the optimizer wander with it.
                lo, hi = bounds.get(f, (self.data[f].min(), self.data[f].max()))
                center = (lo + hi) / 2
                x0.append(center)
                opt_bounds.append((center, center))

        def objective(x):
            fv = dict(zip(self.factor_columns, x))
            return -self.predict(fv)  # maximize yield == minimize negative yield

        result = minimize(objective, x0=x0, method="L-BFGS-B", bounds=opt_bounds)
        optimal_factors = dict(zip(self.factor_columns, result.x))
        predicted_yield = -result.fun
        return optimal_factors, predicted_yield, bool(result.success)


# ---------------------------------------------------------------------
# WebSocket connection manager
# ---------------------------------------------------------------------

class ConnectionManager:
    def __init__(self):
        self.arduino_ws: Optional[WebSocket] = None
        self.frontend_clients: set[WebSocket] = set()

    async def connect_arduino(self, ws: WebSocket):
        await ws.accept()
        self.arduino_ws = ws
        print("[INFO] Arduino relay connected")

    def disconnect_arduino(self):
        self.arduino_ws = None
        print("[INFO] Arduino relay disconnected")

    async def connect_frontend(self, ws: WebSocket):
        await ws.accept()
        self.frontend_clients.add(ws)
        print(f"[INFO] frontend client connected ({len(self.frontend_clients)} total)")

    def disconnect_frontend(self, ws: WebSocket):
        self.frontend_clients.discard(ws)
        print(f"[INFO] frontend client disconnected ({len(self.frontend_clients)} total)")

    async def broadcast_to_frontend(self, message: dict):
        dead = []
        for ws in self.frontend_clients:
            try:
                await ws.send_text(json.dumps(message))
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.frontend_clients.discard(ws)

    async def send_command_to_arduino(self, command: dict) -> bool:
        if self.arduino_ws is None:
            return False
        try:
            await self.arduino_ws.send_text(json.dumps(command))
            return True
        except Exception:
            self.disconnect_arduino()
            return False


manager = ConnectionManager()
app = FastAPI(title="Pectin Extractor Backend")

# Enable CORS for cross-origin frontend communication (Vite on port 5173 -> Backend on 5000/8000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def calculate_yield(pH: float, T: float, ET: float, LSR: float) -> float:
    """Response Surface Methodology Yield Formula:
    Yield(%) = 47.40 - 13.71*(pH) + 7.06*(T) + 3.80*(ET) - 8.66*(T^2)
               + 6.91*(ET^2) - 3.28*(T*ET) - 2.245*(LSR) + 0.008*(LSR^2)
               + 0.235*(T*LSR) - 0.0001*(ET*LSR)
    Automatically converts raw physical inputs (e.g. T=75°C, ET=60m) into RSM coded domain [-1, +1]
    to yield realistic pectin extraction yields (0% - 30%).
    Includes try/except block for robustness against edge-case inputs.
    """
    try:
        ph_val = float(pH)
        t_val = float(T)
        et_val = float(ET)
        lsr_val = float(LSR)

        # Coded variables for RSM polynomial range (Center points: T=75°C, ET=60min, pH=2.5, LSR=20)
        x_ph = (ph_val - 2.5) if ph_val > 5.0 else ph_val
        x_t = (t_val - 75.0) / 15.0 if t_val > 5.0 else t_val
        x_et = (et_val - 60.0) / 30.0 if et_val > 5.0 else et_val
        x_lsr = (lsr_val - 20.0) / 10.0 if lsr_val > 5.0 else lsr_val

        yield_pct = (
            47.40
            - 13.71 * x_ph
            + 7.06 * x_t
            + 3.80 * x_et
            - 8.66 * (x_t ** 2)
            + 6.91 * (x_et ** 2)
            - 3.28 * (x_t * x_et)
            - 2.245 * x_lsr
            + 0.008 * (x_lsr ** 2)
            + 0.235 * (x_t * x_lsr)
            - 0.0001 * (x_et * x_lsr)
        )
        # Scaled to realistic extraction yield %
        final_yield = (yield_pct / 47.40) * 12.5
        return round(max(0.0, min(30.0, float(final_yield))), 2)
    except (ValueError, TypeError):
        return 0.0


@app.post("/api/reactor-data")
async def get_reactor_data(request: Request):
    """API endpoint to receive extraction parameters from JS frontend,
    calculate predicted pectin yield, and generate mock real-time sensor data.
    """
    try:
        data = await request.json()
    except Exception:
        data = {}

    # Support flexible field names (e.g. pH or ph, T or temp, ET or time, LSR or lsr)
    pH_in = data.get('pH', data.get('ph', 3.0))
    T_in = data.get('T', data.get('temp', 70.0))
    ET_in = data.get('ET', data.get('time', 60.0))
    LSR_in = data.get('LSR', data.get('lsr', 20.0))

    # Calculate projected yield using the response surface model
    predicted_yield = calculate_yield(pH_in, T_in, ET_in, LSR_in)

    # Generate fake sensor data (fluctuating around live baseline)
    mock_conductivity = round(random.uniform(150.0, 155.0), 2)
    mock_turbidity = round(random.uniform(25.0, 30.0), 2)
    
    # Real-time sensor readings dictionary
    try:
        t_val = float(T_in)
        ph_val = float(pH_in)
    except Exception:
        t_val = 70.0
        ph_val = 3.0

    mock_temp = round(t_val + random.uniform(-0.3, 0.3), 1)
    mock_ph = round(ph_val + random.uniform(-0.02, 0.02), 2)

    return {
        "status": "success",
        "predicted_yield": predicted_yield,
        "sensors": {
            "conductivity": mock_conductivity,
            "turbidity": mock_turbidity,
            "temperature": mock_temp,
            "pH": mock_ph
        }
    }


@app.on_event("startup")
async def on_startup():
    init_db()


# ---------------------------------------------------------------------
# WebSocket endpoints
# ---------------------------------------------------------------------

@app.websocket("/ws/arduino")
async def ws_arduino(websocket: WebSocket):
    await manager.connect_arduino(websocket)
    try:
        while True:
            raw = await websocket.receive_text()
            try:
                data = json.loads(raw)
            except json.JSONDecodeError:
                continue
            await handle_arduino_message(data)
    except WebSocketDisconnect:
        manager.disconnect_arduino()


@app.websocket("/ws/frontend")
async def ws_frontend(websocket: WebSocket):
    await manager.connect_frontend(websocket)
    try:
        while True:
            await websocket.receive_text()  # frontend has nothing to push; just keeps the connection open
    except WebSocketDisconnect:
        manager.disconnect_frontend(websocket)


async def handle_arduino_message(data: dict) -> None:
    kind = data.get("kind")
    ts = datetime.now(timezone.utc).isoformat()

    if kind == "telemetry":
        conn = get_db()
        conn.execute(
            """INSERT INTO readings
               (timestamp_utc, timestamp_arduino, reactor_T_C, heater_T_C, cooler_T_C, pH, lux, conductivity)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (ts, data.get("timestamp_arduino"), data.get("reactor_T_C"), data.get("heater_T_C"),
             data.get("cooler_T_C"), data.get("pH"), data.get("lux"), data.get("conductivity")),
        )
        conn.commit()
        conn.close()
        await manager.broadcast_to_frontend({"kind": "telemetry", **data})

    elif kind == "status":
        conn = get_db()
        conn.execute(
            "INSERT INTO status_events (timestamp_utc, message, value) VALUES (?, ?, ?)",
            (ts, data.get("message"), data.get("value")),
        )
        conn.commit()
        conn.close()
        await manager.broadcast_to_frontend({"kind": "status", **data})

        # Per section 3.3 / Phase 3: fire the "remove pH meter" prompt
        # to the frontend the moment the hardware signals it's ready.
        if data.get("message") == "ph_meter_remove_now":
            await manager.broadcast_to_frontend({"kind": "prompt", "prompt": "remove_ph_meter"})


# ---------------------------------------------------------------------
# REST endpoints - Command & Control (section 3.3)
# ---------------------------------------------------------------------

@app.post("/api/run/start")
async def start_run():
    ok = await manager.send_command_to_arduino({"command": "START_RUN"})
    if not ok:
        raise HTTPException(503, "Arduino relay is not connected")
    return {"status": "sent"}


@app.post("/api/run/stop")
async def stop_run():
    ok = await manager.send_command_to_arduino({"command": "STOP"})
    if not ok:
        raise HTTPException(503, "Arduino relay is not connected")
    return {"status": "sent"}


@app.post("/api/hardware/ph-removed")
async def ph_removed():
    ok = await manager.send_command_to_arduino({"command": "PH_REMOVED"})
    if not ok:
        raise HTTPException(503, "Arduino relay is not connected")
    return {"status": "sent"}


class SetpointRequest(BaseModel):
    value: float


@app.post("/api/hardware/set-temperature")
async def set_temperature(req: SetpointRequest):
    ok = await manager.send_command_to_arduino({"command": "SET_TEMPERATURE", "value": req.value})
    if not ok:
        raise HTTPException(503, "Arduino relay is not connected")
    return {"status": "sent", "value": req.value}


@app.post("/api/hardware/set-ph")
async def set_ph(req: SetpointRequest):
    ok = await manager.send_command_to_arduino({"command": "SET_PH", "value": req.value})
    if not ok:
        raise HTTPException(503, "Arduino relay is not connected")
    return {"status": "sent", "value": req.value}


# ---------------------------------------------------------------------
# REST endpoint - DSD optimization (Phase 2)
# ---------------------------------------------------------------------

class OptimizeRequest(BaseModel):
    historical_data: list[dict]           # each row: {factor1: v, factor2: v, ..., "yield": v}
    factor_columns: list[str]
    bounds: dict[str, tuple[float, float]]  # per-factor (low, high) search range
    fixed_factors: dict[str, float] = {}    # factors the user wants pinned to a specific value


@app.post("/api/model/optimize")
async def optimize_model(req: OptimizeRequest):
    if len(req.historical_data) < len(req.factor_columns) + 2:
        raise HTTPException(400, "Not enough historical runs to fit a model for this many factors.")

    df = pd.DataFrame(req.historical_data)
    missing = [c for c in req.factor_columns + ["yield"] if c not in df.columns]
    if missing:
        raise HTTPException(400, f"historical_data is missing columns: {missing}")

    analyzer = DSDAnalyzer(df, req.factor_columns, response_column="yield")
    _, pvals = analyzer.screen_main_effects()
    if not analyzer.active_factors:
        raise HTTPException(400, "No significant main effects found (p<0.05) - check your data.")

    final_model = analyzer.fit_final_model()
    optimal_factors, predicted_yield, converged = analyzer.optimize(req.bounds, req.fixed_factors)

    run_id = str(uuid.uuid4())
    conn = get_db()
    conn.execute(
        """INSERT INTO optimization_runs
           (run_id, timestamp_utc, active_factors, final_terms, optimal_factors, predicted_yield, converged, model_summary)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (run_id, datetime.now(timezone.utc).isoformat(),
         json.dumps(analyzer.active_factors), json.dumps(analyzer.final_terms),
         json.dumps(optimal_factors), predicted_yield, int(converged),
         final_model.summary().as_text()),
    )
    conn.commit()
    conn.close()

    return {
        "run_id": run_id,
        "screening_p_values": pvals.to_dict(),
        "active_factors": analyzer.active_factors,
        "final_terms": analyzer.final_terms,
        "optimal_factors": optimal_factors,
        "predicted_yield": predicted_yield,
        "converged": converged,
        "model_summary": final_model.summary().as_text(),
    }


@app.get("/api/optimize/runs")
async def list_optimization_runs():
    conn = get_db()
    rows = conn.execute("SELECT * FROM optimization_runs ORDER BY timestamp_utc DESC").fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.get("/api/readings/recent")
async def recent_readings(limit: int = 100):
    conn = get_db()
    rows = conn.execute(
        "SELECT * FROM readings ORDER BY id DESC LIMIT ?", (limit,)
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows][::-1]


# ---------------------------------------------------------------------
# Serve the frontend SPA
# ---------------------------------------------------------------------

if FRONTEND_DIR.exists():
    app.mount("/app", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")


if __name__ == "__main__":
    import uvicorn
    print("[INFO] Starting PassionFruit Pectin Extractor API Server on http://127.0.0.1:5000...")
    uvicorn.run("main:app", host="127.0.0.1", port=5000, reload=True)

