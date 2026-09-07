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
from typing import Optional, List, Union, Dict, Any

import random
import numpy as np
import pandas as pd
from pydantic import BaseModel

try:
    from pectin.economics import CostAssumptions, MarketPricing, EconomicsEngine, DownstreamFlowsheet, Route
except ImportError:
    CostAssumptions = MarketPricing = EconomicsEngine = DownstreamFlowsheet = Route = None

try:
    from pectin.feedstock.mechanical import comminute_fresh_rind, ShreddedRind
    from pectin.chemistry.kinetics import KineticParameters
    from pectin.chemistry.uae_kinetics import AcousticKineticsParameters
    from pectin.sensors.colorimeter import (
        ColorimetricSoftSensor,
        ColorimeterMeasurement,
        ChannelCalibration,
        COLORIMETER_CHANNELS
    )
    from pectin.simulator.uae_simulator import (
        simulate_uae_run,
        simulate_paired_uae_comparison
    )
except ImportError:
    comminute_fresh_rind = ShreddedRind = None
    KineticParameters = AcousticKineticsParameters = None
    ColorimetricSoftSensor = ColorimeterMeasurement = ChannelCalibration = COLORIMETER_CHANNELS = None
    simulate_uae_run = simulate_paired_uae_comparison = None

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
SIM_DB_PATH = BASE_DIR / "pectin_extractor_sim.db"
FRONTEND_DIR = BASE_DIR.parent / "frontend"


def get_db(is_simulated: bool = False) -> sqlite3.Connection:
    path = SIM_DB_PATH if is_simulated else DB_PATH
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    return conn


def init_db(is_simulated: bool = False) -> None:
    conn = get_db(is_simulated)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS runs (
            run_id TEXT PRIMARY KEY,
            device_id TEXT NOT NULL,
            status TEXT NOT NULL,
            config_json TEXT,
            model_version TEXT,
            c_citric REAL,
            d50_um REAL,
            start_time TEXT NOT NULL,
            end_time TEXT,
            economic_contribution REAL
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS cost_assumptions (
            run_id TEXT PRIMARY KEY,
            feedstock_usd_per_kg REAL,
            citric_acid_usd_per_kg REAL,
            water_usd_per_l REAL,
            electricity_usd_per_kwh REAL,
            thermal_energy_usd_per_mj REAL,
            drying_usd_per_kg_water REAL,
            separation_usd_per_l REAL,
            purification_usd_per_kg_pectin REAL,
            preset_name TEXT,
            custom_price_usd_per_kg REAL
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS readings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            run_id TEXT,
            device_id TEXT NOT NULL,
            timestamp_utc TEXT NOT NULL,
            timestamp_arduino INTEGER,
            reactor_T_C REAL, heater_T_C REAL, cooler_T_C REAL,
            pH REAL, lux REAL, conductivity REAL,
            p_matrix REAL, p_sol REAL, p_low_mw REAL, p_loss REAL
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
        CREATE TABLE IF NOT EXISTS aliquots (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            run_id TEXT NOT NULL,
            sample_id TEXT NOT NULL,
            timestamp_utc TEXT NOT NULL,
            t_aliquot_min REAL,
            reactor_T_C REAL,
            pH REAL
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
    conn.execute("""
        CREATE TABLE IF NOT EXISTS campaigns (
            campaign_id TEXT PRIMARY KEY,
            timestamp_utc TEXT NOT NULL,
            model_id TEXT NOT NULL,
            final_mape REAL,
            state_json TEXT,
            economic_contribution REAL
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS uae_runs (
            run_id TEXT PRIMARY KEY,
            device_id TEXT NOT NULL,
            track TEXT DEFAULT 'TRACK_B',
            is_control INTEGER DEFAULT 0,
            status TEXT NOT NULL,
            fresh_wet_mass_g REAL,
            moisture_fraction REAL,
            d50_um REAL,
            c_citric REAL,
            pH REAL,
            temperature_c REAL,
            p_acoustic_w REAL,
            f_us_khz REAL,
            v_slurry_l REAL,
            start_time TEXT NOT NULL,
            end_time TEXT,
            yield_apsp REAL,
            mw_product REAL,
            de_product REAL,
            gala_purity REAL,
            config_json TEXT
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS colorimeter_calibrations (
            calibration_id TEXT PRIMARY KEY,
            assay_name TEXT NOT NULL,
            slope REAL NOT NULL,
            intercept REAL NOT NULL,
            primary_wavelength_nm INTEGER NOT NULL,
            r_squared REAL NOT NULL,
            valid_absorbance_min REAL DEFAULT 0.05,
            valid_absorbance_max REAL DEFAULT 1.50,
            created_at TEXT NOT NULL
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS colorimeter_measurements (
            measurement_id TEXT PRIMARY KEY,
            run_id TEXT NOT NULL,
            aliquot_id TEXT,
            t_min REAL,
            carbazole_abs_json TEXT NOT NULL,
            copper_abs_json TEXT NOT NULL,
            blank_abs_json TEXT,
            dilution_factor REAL DEFAULT 1.0,
            c_gala_g_l REAL,
            c_pectin_equiv_g_l REAL,
            purity_index REAL,
            a_net_515 REAL,
            a_net_555 REAL,
            a_net_630 REAL,
            a_net_680 REAL,
            is_linear INTEGER,
            advisory TEXT,
            timestamp_utc TEXT NOT NULL
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS ftir_calibrations (
            calibration_id TEXT PRIMARY KEY,
            peak_ester_cm1 REAL DEFAULT 1740.0,
            peak_carboxyl_cm1 REAL DEFAULT 1630.0,
            slope REAL NOT NULL,
            intercept REAL NOT NULL,
            r_squared REAL,
            created_at TEXT NOT NULL
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS viscometer_calibrations (
            calibration_id TEXT PRIMARY KEY,
            mark_houwink_k REAL DEFAULT 0.0001,
            mark_houwink_a REAL DEFAULT 0.75,
            created_at TEXT NOT NULL
        )
    """)
    # Add columns for existing DBs
    try:
        conn.execute("ALTER TABLE runs ADD COLUMN economic_contribution REAL")
    except sqlite3.OperationalError:
        pass
    try:
        conn.execute("ALTER TABLE campaigns ADD COLUMN economic_contribution REAL")
    except sqlite3.OperationalError:
        pass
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

    def optimize(self, bounds: dict[str, tuple], fixed: Optional[dict] = None, 
                 objective_type: str = "yield", market_pricing: Optional[dict] = None, cost_assumptions: Optional[dict] = None):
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
            pred_yield = self.predict(fv)
            
            if objective_type == "contribution" and EconomicsEngine:
                costs = CostAssumptions(**(cost_assumptions or {}))
                market = MarketPricing(**(market_pricing or {}))
                engine = EconomicsEngine(costs=costs, market=market)
                
                T = fv.get('T_C', 85.0)
                c_citric = fv.get('c_citric', 0.05)
                
                batch_res = engine.evaluate_batch(
                    batch_kg=100.0,
                    yield_kg_per_kg_peel=(pred_yield / 100.0),
                    route=Route.HYBRID,
                    c_citric_wt_fraction=c_citric,
                    temp_c=T
                )
                
                return -batch_res.economic_contribution_usd # maximize contribution
                
            return -pred_yield  # maximize yield == minimize negative yield

        result = minimize(objective, x0=x0, method="L-BFGS-B", bounds=opt_bounds)
        optimal_factors = dict(zip(self.factor_columns, result.x))
        if objective_type == "contribution":
            predicted_yield = self.predict(optimal_factors)
        else:
            predicted_yield = -result.fun
        return optimal_factors, predicted_yield, bool(result.success)


# ---------------------------------------------------------------------
# WebSocket connection manager
# ---------------------------------------------------------------------

class ConnectionManager:
    def __init__(self):
        self.frontend_clients: set[WebSocket] = set()
        self.arduino_clients = {}

    async def connect_frontend(self, websocket: WebSocket):
        await websocket.accept()
        self.frontend_clients.add(websocket)

    def disconnect_frontend(self, websocket: WebSocket):
        self.frontend_clients.discard(websocket)

    async def connect_arduino(self, websocket: WebSocket, device_id: str):
        await websocket.accept()
        self.arduino_clients[device_id] = websocket
        
        # Restore state if there's an active run for this device
        try:
            conn = get_db(is_simulated=True)
            active_sim = conn.execute("SELECT * FROM runs WHERE device_id = ? AND status = 'RUNNING'", (device_id,)).fetchone()
            conn.close()
            
            conn = get_db(is_simulated=False)
            active_real = conn.execute("SELECT * FROM runs WHERE device_id = ? AND status = 'RUNNING'", (device_id,)).fetchone()
            conn.close()
            
            active = active_sim or active_real
            if active:
                run = dict(active)
                config = json.loads(run.get("config_json", "{}"))
                await self.send_command_to_arduino(device_id, {
                    "command": "START_RUN",
                    "run_id": run["run_id"],
                    "config": config
                })
        except Exception as e:
            print(f"[ERROR] Syncing state to arduino: {e}")

    def disconnect_arduino(self, device_id: str):
        if device_id in self.arduino_clients:
            del self.arduino_clients[device_id]

    async def broadcast_to_frontend(self, message: dict):
        dead = []
        for ws in self.frontend_clients:
            try:
                await ws.send_text(json.dumps(message))
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.frontend_clients.discard(ws)

    async def send_command_to_arduino(self, device_id: str, command: dict) -> bool:
        ws = self.arduino_clients.get(device_id)
        if ws:
            try:
                await ws.send_text(json.dumps(command))
                return True
            except Exception:
                return False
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


try:
    from fmu_runner import simulate_fmu_batch
except ImportError:
    simulate_fmu_batch = None


class FMUSimulationRequest(BaseModel):
    temperature_celsius: float = 80.0
    pH: float = 2.0
    time_min: float = 120.0
    C_citric: float = 0.05
    dry_matter_mass: float = 1.0
    pectin_mass_0: float = 0.2333


class SimPreviewRequest(BaseModel):
    temp_c: float = 80.0
    ph: float = 2.0
    c_citric: float = 0.05
    time_min: float = 90.0
    d50_um: float = 300.0
    n_recovery: float = 0.90
    num_points: int = 60
    params: Optional[Dict[str, float]] = None
    feedstock: Optional[Dict[str, float]] = None


def calculate_yield(pH: float, T: float, ET: float, LSR: float, C_citric: float = 0.05, d50_um: float = 300.0, use_fmu: bool = True) -> float:
    """Uses the compiled FMU digital twin to predict yield."""
    if use_fmu and simulate_fmu_batch is not None:
        try:
            fmu_res = simulate_fmu_batch(
                temperature_celsius=float(T),
                pH=float(pH),
                time_min=max(0.1, float(ET)),
                C_citric=float(C_citric),
                d50_um=float(d50_um),
            )
            return round(max(0.0, min(100.0, fmu_res["final_yield_pct"])), 2)
        except Exception as e:
            print(f"FMU evaluation warning: {e}")
            return 0.0

    print("Warning: FMU digital twin is not available.")
    return 0.0


@app.post("/api/simulation/fmu")
async def run_fmu_simulation_endpoint(req: FMUSimulationRequest):
    """API endpoint to execute the compiled FMI 2.0 Co-Simulation Digital Twin."""
    if simulate_fmu_batch is None:
        raise HTTPException(status_code=503, detail="FMU digital twin runner not available")
    try:
        res = simulate_fmu_batch(
            temperature_celsius=req.temperature_celsius,
            pH=req.pH,
            time_min=req.time_min,
            C_citric=req.C_citric,
            dry_matter_mass=req.dry_matter_mass,
            pectin_mass_0=req.pectin_mass_0,
        )
        return res
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"FMU simulation error: {str(e)}")


@app.post("/api/sim/preview")
async def sim_preview_endpoint(req: SimPreviewRequest):
    """API endpoint for high-fidelity FMU simulation in Kinetic Sandbox."""
    if simulate_fmu_batch is None:
        raise HTTPException(status_code=503, detail="FMU digital twin runner not available")
    try:
        t_end_min = max(1.0, float(req.time_min))
        num_pts = max(10, req.num_points)
        output_interval_s = max(1.0, (t_end_min * 60.0) / num_pts)

        p = req.params or {}
        fs = req.feedstock or {}

        k_ref_ext = float(p.get("k_ref_ext", 0.035))
        Ea_ext = float(p.get("Ea_ext", 60000.0))
        alpha = float(p.get("alpha", 1.0))
        k_ref_hyd = float(p.get("k_ref_hyd", 0.015))
        Ea_hyd = float(p.get("Ea_hyd", 85000.0))
        k_ref_deg = float(p.get("k_ref_deg", 0.005))
        Ea_deg = float(p.get("Ea_deg", 100000.0))
        k_ref_de = float(p.get("k_ref_de", 0.012))
        Ea_de = float(p.get("Ea_de", 50000.0))

        raw_de = float(fs.get("initial_DE", 74.5))
        DE_matrix_0 = raw_de / 100.0 if raw_de > 1.0 else raw_de
        Mw_matrix_0 = float(fs.get("initial_Mw", 654000.0))
        rec_eff = float(req.n_recovery)

        fmu_res = simulate_fmu_batch(
            temperature_celsius=req.temp_c,
            pH=req.ph,
            time_min=t_end_min,
            C_citric=req.c_citric,
            output_interval_s=output_interval_s,
            pectin_mass_0=1.0,
            d50_um=req.d50_um,
            k_ref_ext=k_ref_ext,
            Ea_ext=Ea_ext,
            alpha=alpha,
            k_ref_hyd=k_ref_hyd,
            Ea_hyd=Ea_hyd,
            k_ref_deg=k_ref_deg,
            Ea_deg=Ea_deg,
            k_ref_de=k_ref_de,
            Ea_de=Ea_de,
            Mw_matrix_0=Mw_matrix_0,
            DE_matrix_0=DE_matrix_0,
            recovery_eff=rec_eff,
        )

        times_s = fmu_res["time_points_s"]
        p_mats = fmu_res["P_matrix_trajectory"]
        p_sols = fmu_res["P_sol_trajectory"]
        p_lows = fmu_res["P_lowMW_trajectory"]
        p_losses = fmu_res["P_loss_trajectory"]
        de_sols = fmu_res["DE_sol_trajectory"]
        mw_sols = fmu_res["Mw_sol_trajectory"]

        trajectory = []
        max_p_sol = 0.0
        t_peak_min = 10.0

        for i in range(len(times_s)):
            t_min = round(times_s[i] / 60.0, 1)
            pm = round(max(0.0, p_mats[i] * 100.0), 2)
            ps = round(max(0.0, p_sols[i] * 100.0), 2)
            pl = round(max(0.0, p_lows[i] * 100.0), 2)
            pls = round(max(0.0, p_losses[i] * 100.0), 2)
            tot_ext = round(ps + pl, 2)
            de_val = round(de_sols[i] * 100.0, 1)
            mw_val = round(mw_sols[i] / 1000.0, 1)

            if ps > max_p_sol:
                max_p_sol = ps
                t_peak_min = t_min

            trajectory.append({
                "time": t_min,
                "p_matrix": pm,
                "p_sol": ps,
                "p_low_mw": pl,
                "p_loss": pls,
                "total_extracted": tot_ext,
                "de_pct": de_val,
                "mw_kda": mw_val,
            })

        R = 8.314462
        T_k = req.temp_c + 273.15
        T_ref = 353.15
        pH_ref = 2.0
        d_ref = 300.0
        d50 = max(10.0, req.d50_um)
        phi_d = (d_ref / d50) ** alpha

        def arrh(k_ref, Ea, n=1.0):
            arg = (-Ea / R) * (1.0 / T_k - 1.0 / T_ref)
            arg = max(-50.0, min(50.0, arg))
            return max(1e-7, k_ref * np.exp(arg) * (10.0 ** (n * (pH_ref - req.ph))))

        k_ext = float(arrh(k_ref_ext, Ea_ext) * phi_d)
        k_hyd = float(arrh(k_ref_hyd, Ea_hyd))
        k_deg = float(arrh(k_ref_deg, Ea_deg))
        k_de = float(arrh(k_ref_de, Ea_de))

        p_sol_max_fraction = max_p_sol / 100.0
        analytics = {
            "t_peak": max(0.1, t_peak_min),
            "p_sol_max": max(0.0, min(1.0, p_sol_max_fraction)),
            "selectivity": k_ext / max(1e-7, k_hyd),
            "final_yield_pct": fmu_res["final_yield_pct"],
            "final_de_pct": round(fmu_res["final_DE_sol"] * 100.0, 1),
            "final_mw_kda": round(fmu_res["final_Mw_sol_Da"] / 1000.0, 1),
        }

        final_state = trajectory[-1] if trajectory else {}

        return {
            "engine": "FMU (FMI 2.0 Co-Simulation C-Binary)",
            "trajectory": trajectory,
            "analytics": analytics,
            "rates": {
                "k_ext": k_ext,
                "k_hyd": k_hyd,
                "k_deg": k_deg,
                "k_de": k_de,
                "phi_d": phi_d,
            },
            "finalState": final_state,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"FMU preview simulation error: {str(e)}")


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
    c_citric_in = data.get('C_citric', 0.05)
    d50_um_in = data.get('d50_um', 300.0)

    # Calculate projected yield using the canonical mechanistic model (in a thread to prevent blocking the event loop)
    import asyncio
    predicted_yield = await asyncio.to_thread(
        calculate_yield, pH_in, T_in, ET_in, LSR_in, c_citric_in, d50_um_in
    )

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
    init_db(is_simulated=False)
    init_db(is_simulated=True)


# ---------------------------------------------------------------------
# WebSocket endpoints
# ---------------------------------------------------------------------

@app.websocket("/ws/arduino/{device_id}")
async def ws_arduino(websocket: WebSocket, device_id: str):
    await manager.connect_arduino(websocket, device_id)
    try:
        while True:
            raw = await websocket.receive_text()
            try:
                data = json.loads(raw)
                data["device_id"] = device_id
            except json.JSONDecodeError:
                continue
            try:
                await handle_arduino_message(data)
            except Exception as e:
                print(f"[ERROR] Error handling arduino message: {e}")
    except WebSocketDisconnect:
        manager.disconnect_arduino(device_id)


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
    is_sim = data.get("is_simulated", False)

    if kind == "telemetry":
        run_id = data.get("run_id")
        if run_id:
            conn = get_db(is_simulated=is_sim)
            true_data = data.get("true", {})
            conn.execute(
                """INSERT INTO readings
                   (run_id, device_id, timestamp_utc, timestamp_arduino, reactor_T_C, heater_T_C, cooler_T_C, pH, lux, conductivity, p_matrix, p_sol, p_low_mw, p_loss)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (run_id, data.get("device_id"), ts, data.get("timestamp_arduino"), data.get("reactor_T_C"), data.get("heater_T_C"),
                 data.get("cooler_T_C"), data.get("pH"), data.get("lux"), data.get("conductivity"),
                 true_data.get("p_matrix"), true_data.get("p_sol"), true_data.get("p_low_mw"), true_data.get("p_loss")),
            )
            conn.commit()
            conn.close()
        await manager.broadcast_to_frontend({"kind": "telemetry", **data})

    elif kind == "status":
        conn = get_db(is_simulated=is_sim)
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
    objective: str = "yield"              # "yield" or "contribution"
    market_pricing: Optional[dict] = None
    cost_assumptions: Optional[dict] = None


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
    optimal_factors, predicted_yield, converged = analyzer.optimize(
        bounds=req.bounds, 
        fixed=req.fixed_factors,
        objective_type=req.objective,
        market_pricing=req.market_pricing,
        cost_assumptions=req.cost_assumptions
    )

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
async def recent_readings(limit: int = 100, is_simulated: bool = False):
    conn = get_db(is_simulated=is_simulated)
    rows = conn.execute(
        "SELECT * FROM readings ORDER BY id DESC LIMIT ?", (limit,)
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows][::-1]


# ---------------------------------------------------------------------
# REST endpoints - Pedagogical Simulation Campaign
# ---------------------------------------------------------------------

try:
    from pectin.inference.campaign_manager import CampaignManager
except ImportError:
    CampaignManager = None

active_campaign = None

class CampaignStartRequest(BaseModel):
    model_id: str = "v1.3-full"

@app.get("/api/campaign/models")
async def get_models():
    try:
        from pectin.inference.model_registry import MODELS
        return [{"id": m.id, "name": m.name, "description": m.description, "params": m.param_names} for m in MODELS.values()]
    except Exception as e:
        raise HTTPException(500, f"Failed to load models: {str(e)}")

@app.post("/api/campaign/start")
async def start_campaign(req: CampaignStartRequest = None):
    global active_campaign
    if not CampaignManager:
        raise HTTPException(500, "CampaignManager not available")
    
    model_id = req.model_id if req else "v1.3-full"
    active_campaign = CampaignManager(model_id=model_id, fmu_runner=simulate_fmu_batch)
    return active_campaign.get_status()


@app.post("/api/campaign/step")
async def step_campaign():
    global active_campaign
    if not active_campaign:
        raise HTTPException(400, "No active campaign. Call /api/campaign/start first.")
    result = active_campaign.step()
    if "error" in result:
        return result
    return result

@app.post("/api/campaign/analyze")
async def analyze_campaign():
    global active_campaign
    if not active_campaign:
        raise HTTPException(400, "No active campaign.")
    try:
        fig, top_pairs = active_campaign.analyze_identifiability()
        
        # Web formatting logic moved to client app!
        import io
        import base64
        import matplotlib.pyplot as plt
        
        buf = io.BytesIO()
        fig.savefig(buf, format='png', dpi=100)
        buf.seek(0)
        img_b64 = base64.b64encode(buf.read()).decode('utf-8')
        plt.close(fig)
        
        return {
            "image_b64": img_b64,
            "top_pairs": top_pairs
        }
    except Exception as e:
        raise HTTPException(500, f"Analysis failed: {str(e)}")


# ---------------------------------------------------------------------
# Recipe Optimization from Campaign Posteriors
# ---------------------------------------------------------------------

class RecipeOptimizationRequest(BaseModel):
    model_id: str
    posterior_means: dict[str, float]
    target_de_min: float = 0.65
    max_time_min: float = 90.0
    target_d50_um: Optional[float] = None
    objective: str = "yield"
    downstream_flowsheet: Optional[str] = "hybrid"
    route: Optional[str] = None # backward compatibility
    market_pricing: Optional[dict] = None
    cost_assumptions: Optional[dict] = None

@app.post("/api/campaign/optimize-recipe")
async def optimize_recipe(req: RecipeOptimizationRequest):
    if simulate_fmu_batch is None:
        raise HTTPException(503, "FMU digital twin runner not available")
    try:
        from pectin.inference.model_registry import MODELS

        schema = MODELS.get(req.model_id)
        if not schema:
            schema = MODELS["v2.0-reduced"]

        best_score = -1e9
        best_recipe = None

        T_grid = np.linspace(65.0, 95.0, 11)
        pH_grid = np.linspace(1.8, 3.0, 9)
        d50_grid = [float(req.target_d50_um)] if req.target_d50_um else [200.0, 300.0, 500.0]

        raw_fs = req.downstream_flowsheet or req.route or "hybrid"
        if raw_fs in ["conventional", "conventional_evaporative"]:
            target_fs = DownstreamFlowsheet.CONVENTIONAL_EVAPORATIVE
        elif raw_fs in ["direct_drying", "zero_solvent_direct_drying", "direct_spray_drying"]:
            target_fs = DownstreamFlowsheet.ZERO_SOLVENT_DIRECT_DRYING
        else:
            target_fs = DownstreamFlowsheet.HYBRID_MEMBRANE_SOLVENT

        for T in T_grid:
            for pH in pH_grid:
                fmu_res = simulate_fmu_batch(
                    temperature_celsius=float(T),
                    pH=float(pH),
                    time_min=float(req.max_time_min),
                    C_citric=0.05,
                    pectin_mass_0=1.0,
                    output_interval_s=60.0,
                )
                p_sols = fmu_res["P_sol_trajectory"]
                times_s = fmu_res["time_points_s"]
                idx_peak = int(np.argmax(p_sols))
                t_peak = max(10.0, min(float(times_s[idx_peak] / 60.0), float(req.max_time_min)))
                p_sol_max = float(p_sols[idx_peak])
                est_yield_pct = float(fmu_res["final_yield_pct"])
                est_de = float(fmu_res["final_DE_sol"])

                for d50 in d50_grid:
                    if req.objective == "contribution" and EconomicsEngine:
                        costs = CostAssumptions(**(req.cost_assumptions or {}))
                        market = MarketPricing(**(req.market_pricing or {}))
                        engine = EconomicsEngine(costs=costs, market=market)

                        batch_res = engine.evaluate_batch(
                            batch_kg=100.0,
                            yield_kg_per_kg_peel=p_sol_max,
                            flowsheet=target_fs,
                            target_ph=float(pH),
                            temp_c=float(T),
                        )
                        score = batch_res.economic_contribution_usd

                        if est_de < req.target_de_min:
                            score -= (req.target_de_min - est_de) * 500.0  # Big penalty for missing DE spec

                    else:
                        # Multi-objective score
                        score = est_yield_pct
                        if est_de < req.target_de_min:
                            score -= (req.target_de_min - est_de) * 150.0
                        score -= 0.04 * (T - 65.0)  # Thermal energy penalty
                        score -= 0.003 * (300.0 / d50)  # Milling energy & filtration penalty

                    if score > best_score:
                        best_score = score
                        if target_fs == DownstreamFlowsheet.CONVENTIONAL_EVAPORATIVE:
                            flowsheet_label = "Conventional Evaporative Train (80% Evap + 2:1 EtOH)"
                        elif target_fs == DownstreamFlowsheet.ZERO_SOLVENT_DIRECT_DRYING:
                            flowsheet_label = "Zero-Solvent Direct Drying Train (UF/DF Diafiltration)"
                        else:
                            flowsheet_label = "Hybrid Membrane–Solvent Train (UF/DF + 1:1 EtOH)"

                        explanation = (
                            f"FMU Digital Twin optimal: Net economic contribution (${best_score:.2f}/100kg batch) via {flowsheet_label} at T={round(float(T), 1)}°C, pH={round(float(pH), 2)} while preserving DE >= {round(float(req.target_de_min * 100.0), 1)}%."
                            if req.objective == "contribution"
                            else f"FMU Digital Twin optimal: Peak soluble yield ({round(float(est_yield_pct), 1)}%) at t={round(float(t_peak), 1)} min with d50={round(float(d50), 0)} µm while preserving DE >= {round(float(req.target_de_min * 100.0), 1)}%."
                        )
                        best_recipe = {
                            "optimal_temp": round(float(T), 1),
                            "optimal_ph": round(float(pH), 2),
                            "optimal_d50_um": round(float(d50), 0),
                            "optimal_time": round(float(t_peak), 1),
                            "est_yield": round(float(est_yield_pct), 1),
                            "est_de": round(float(est_de * 100.0), 1),
                            "est_quality": f"High Grade (DE {round(float(est_de * 100.0), 1)}%)",
                            "downstream_flowsheet": target_fs.value,
                            "route": target_fs.value,
                            "explanation": explanation,
                        }

        return best_recipe or {
            "optimal_temp": 82.0,
            "optimal_ph": 2.15,
            "optimal_d50_um": 300.0,
            "optimal_time": 36.0,
            "est_yield": 50.4,
            "est_de": 67.5,
            "est_quality": "High Grade (DE 67.5%)",
            "explanation": "Default optimized sweet spot for high-yield pectin."
        }
    except Exception as e:
        raise HTTPException(500, f"Recipe optimization failed: {str(e)}")


# ---------------------------------------------------------------------
# Campaign persistence endpoints
# ---------------------------------------------------------------------

class CampaignSaveRequest(BaseModel):
    campaign_id: Optional[str] = None
    model_id: str
    final_mape: float
    state_json: str

@app.post("/api/campaign/save")
async def save_campaign(req: CampaignSaveRequest):
    campaign_id = req.campaign_id or f"CAMP-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}"
    conn = get_db()
    existing = conn.execute("SELECT timestamp_utc FROM campaigns WHERE campaign_id = ?", (campaign_id,)).fetchone()
    ts = existing[0] if existing else datetime.now(timezone.utc).isoformat()
    conn.execute(
        "INSERT OR REPLACE INTO campaigns (campaign_id, timestamp_utc, model_id, final_mape, state_json) VALUES (?, ?, ?, ?, ?)",
        (campaign_id, ts, req.model_id, req.final_mape, req.state_json)
    )
    conn.commit()
    conn.close()
    return {"campaign_id": campaign_id}

@app.get("/api/campaign/list")
async def list_campaigns():
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT campaign_id, timestamp_utc, model_id, final_mape FROM campaigns ORDER BY timestamp_utc DESC")
    rows = c.fetchall()
    conn.close()
    return [{"campaign_id": r[0], "timestamp_utc": r[1], "model_id": r[2], "final_mape": r[3]} for r in rows]

@app.get("/api/campaign/{campaign_id}")
async def get_campaign(campaign_id: str):
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT state_json FROM campaigns WHERE campaign_id = ?", (campaign_id,))
    row = c.fetchone()
    conn.close()
    if not row:
        raise HTTPException(404, "Campaign not found")
    return json.loads(row[0])

# ---------------------------------------------------------------------
# REST endpoints - Economics
# ---------------------------------------------------------------------

class EconomicsEvaluateRequest(BaseModel):
    cost_assumptions: dict
    market_pricing: dict
    yield_kg_per_kg_peel: float
    batch_kg: float = 1000.0 # 1 tonne by default
    downstream_flowsheet: Optional[str] = None
    route: Optional[Union[Route, str]] = None # alias
    target_ph: float = 2.2
    liquid_ratio: float = 15.0

@app.post("/api/economics/evaluate")
async def evaluate_economics(req: EconomicsEvaluateRequest):
    if not EconomicsEngine:
        raise HTTPException(501, "Economics engine not available. Install pectin.economics.")
        
    costs = CostAssumptions(**req.cost_assumptions)
    market = MarketPricing(**req.market_pricing)
    engine = EconomicsEngine(costs=costs, market=market)
    
    target_fs = req.downstream_flowsheet or req.route or "hybrid"
    batch_res = engine.evaluate_batch(
        batch_kg=req.batch_kg,
        yield_kg_per_kg_peel=req.yield_kg_per_kg_peel,
        flowsheet=target_fs,
        liquid_ratio=req.liquid_ratio,
        target_ph=req.target_ph
    )
    
    return {
        "kg_finished_pectin": batch_res.kg_finished_pectin,
        "total_process_cost_usd": batch_res.total_process_cost_usd,
        "upstream_cost_usd": batch_res.upstream_cost_usd,
        "downstream_cost_usd": batch_res.downstream_cost_usd,
        "revenue_usd": batch_res.revenue_usd,
        "economic_contribution_usd": batch_res.economic_contribution_usd,
        "break_even_max_process_cost_usd": batch_res.break_even_max_process_cost_usd,
        "price_used_usd": batch_res.price_used_usd,
        "citric_acid_used_kg": batch_res.citric_acid_used_kg,
        "water_used_l": batch_res.water_used_l,
        "downstream_breakdown": {
            "flowsheet": batch_res.separation_physics.flowsheet.value,
            "route": batch_res.separation_physics.route.value,
            "ethanol_consumed_l": batch_res.separation_physics.ethanol_consumed_l,
            "membrane_area_m2": batch_res.separation_physics.membrane_area_m2,
            "evaporation_water_kg": batch_res.separation_physics.evaporation_water_kg,
            "drying_water_kg": batch_res.separation_physics.drying_water_kg,
            "downstream_cost_usd": batch_res.downstream_costs.total_downstream_cost_usd
        }
    }

# ---------------------------------------------------------------------
# Serve the frontend SPA
# ---------------------------------------------------------------------

if FRONTEND_DIR.exists():
    app.mount("/app", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")





class SimParametersRequest(BaseModel):
    device_id: str
    temperature_noise: float
    ph_noise: float
    temperature_bias: float
    ph_bias: float
    scenario: str = "perfect"

@app.post("/api/sim/parameters")
async def set_sim_parameters(req: SimParametersRequest):
    ok = await manager.send_command_to_arduino(req.device_id, {
        "command": "UPDATE_SIM_PARAMS",
        "temperature_noise": req.temperature_noise,
        "ph_noise": req.ph_noise,
        "temperature_bias": req.temperature_bias,
        "ph_bias": req.ph_bias,
        "scenario": req.scenario
    })
    if not ok:
        raise HTTPException(503, "Simulation engine (mock_arduino) is not connected via WebSocket")
    return {"status": "sent"}


# ---------------------------------------------------------------------
# REST endpoints - Runs Management
# ---------------------------------------------------------------------
class StartRunRequest(BaseModel):
    device_id: str
    run_id: str
    is_simulated: bool = False
    config: dict = {}

@app.post("/api/runs/start")
async def start_run(req: StartRunRequest):
    conn = get_db(is_simulated=req.is_simulated)
    # create run
    c_citric = float(req.config.get("C_citric", 0.05))
    d50_um = float(req.config.get("d50_um", 300.0))
    model_version = "v1.3_canonical"

    conn.execute(
        "INSERT INTO runs (run_id, device_id, status, config_json, model_version, c_citric, d50_um, start_time) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (req.run_id, req.device_id, "RUNNING", json.dumps(req.config), model_version, c_citric, d50_um, datetime.now(timezone.utc).isoformat())
    )
    conn.commit()
    conn.close()
    
    # notify hardware/sim
    ok = await manager.send_command_to_arduino(req.device_id, {
        "command": "START_RUN",
        "run_id": req.run_id,
        "config": req.config
    })
    
    return {"status": "success", "run_id": req.run_id, "device_connected": ok}

@app.post("/api/runs/{run_id}/stop")
async def stop_run(run_id: str, is_simulated: bool = False, device_id: str = ""):
    conn = get_db(is_simulated=is_simulated)
    conn.execute(
        "UPDATE runs SET status = 'COMPLETED', end_time = ? WHERE run_id = ?",
        (datetime.now(timezone.utc).isoformat(), run_id)
    )
    conn.commit()
    conn.close()
    
    # notify hardware/sim
    if device_id:
        await manager.send_command_to_arduino(device_id, {
            "command": "STOP"
        })
    
    return {"status": "success", "run_id": run_id}


@app.post("/api/runs/{run_id}/delete")
async def delete_run(run_id: str, is_simulated: bool = False, device_id: str = ""):
    conn = get_db(is_simulated=is_simulated)
    conn.execute("DELETE FROM runs WHERE run_id = ?", (run_id,))
    conn.execute("DELETE FROM readings WHERE run_id = ?", (run_id,))
    conn.commit()
    conn.close()
    
    if device_id:
        await manager.send_command_to_arduino(device_id, {
            "command": "STOP"
        })
    return {"status": "success", "run_id": run_id}

@app.get("/api/runs/active")
async def get_active_runs():
    # we return active runs from both DBs
    active = []
    for is_sim in [False, True]:
        conn = get_db(is_simulated=is_sim)
        rows = conn.execute("SELECT * FROM runs WHERE status = 'RUNNING'").fetchall()
        conn.close()
        for r in rows:
            d = dict(r)
            d["is_simulated"] = is_sim
            active.append(d)
    return active

@app.get("/api/runs/recent")
async def get_recent_runs(limit: int = 100):
    recent = []
    for is_sim in [False, True]:
        conn = get_db(is_simulated=is_sim)
        rows = conn.execute("SELECT * FROM runs ORDER BY start_time DESC LIMIT ?", (limit,)).fetchall()
        conn.close()
        for r in rows:
            d = dict(r)
            d["is_simulated"] = is_sim
            recent.append(d)
    # Sort combined results by start_time descending
    recent.sort(key=lambda x: x.get("start_time", ""), reverse=True)
    return recent[:limit]

@app.get("/api/runs/{run_id}/readings")
async def get_run_readings(run_id: str, is_simulated: bool = False, max_points: int = 250):
    conn = get_db(is_simulated=is_simulated)
    rows = conn.execute("SELECT * FROM readings WHERE run_id = ? ORDER BY id ASC", (run_id,)).fetchall()
    conn.close()

    # Filter out consecutive duplicate timestamps (e.g. from standby state)
    clean_rows = []
    last_arduino_ts = None
    for r in rows:
        ard_ts = r["timestamp_arduino"]
        if ard_ts is not None:
            if ard_ts == last_arduino_ts and len(clean_rows) > 0:
                continue
            last_arduino_ts = ard_ts
        clean_rows.append(r)

    rows = clean_rows
    total = len(rows)
    if max_points and total > max_points:
        step = max(1, total // max_points)
        sampled = [dict(rows[i]) for i in range(0, total, step)]
        if total > 0 and (not sampled or dict(rows[-1]) != sampled[-1]):
            sampled.append(dict(rows[-1]))
        return sampled
    return [dict(r) for r in rows]


class AliquotRequest(BaseModel):
    run_id: str
    t_aliquot_min: float
    is_simulated: bool = False

@app.post("/api/run/aliquot")
async def take_aliquot(req: AliquotRequest):
    conn = get_db(is_simulated=req.is_simulated)
    # get latest telemetry
    latest = conn.execute("SELECT reactor_T_C, pH FROM readings WHERE run_id = ? ORDER BY id DESC LIMIT 1", (req.run_id,)).fetchone()
    t_c = latest[0] if latest else 25.0
    ph = latest[1] if latest else 4.0
    
    import uuid
    sample_id = str(uuid.uuid4())[:8]
    conn.execute(
        "INSERT INTO aliquots (run_id, sample_id, timestamp_utc, t_aliquot_min, reactor_T_C, pH) VALUES (?, ?, ?, ?, ?, ?)",
        (req.run_id, sample_id, datetime.now(timezone.utc).isoformat(), req.t_aliquot_min, t_c, ph)
    )
    conn.commit()
    conn.close()
    return {"status": "recorded", "sample_id": sample_id, "t_aliquot_min": req.t_aliquot_min, "T": round(t_c, 2), "pH": round(ph, 2)}


# ---------------------------------------------------------------------
# Track B: UAE & Colorimetric Soft-Sensor Endpoints
# ---------------------------------------------------------------------

class ColorimeterCalibrationRequest(BaseModel):
    assay_name: str
    slope: float
    intercept: float = 0.0
    primary_wavelength_nm: int = 525
    r_squared: float = 0.998
    valid_absorbance_min: float = 0.05
    valid_absorbance_max: float = 1.50

@app.post("/api/colorimeter/calibrations")
async def save_colorimeter_calibration(req: ColorimeterCalibrationRequest, is_simulated: bool = False):
    conn = get_db(is_simulated=is_simulated)
    cal_id = str(uuid.uuid4())
    ts = datetime.now(timezone.utc).isoformat()
    conn.execute(
        """INSERT INTO colorimeter_calibrations
           (calibration_id, assay_name, slope, intercept, primary_wavelength_nm, r_squared, valid_absorbance_min, valid_absorbance_max, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (cal_id, req.assay_name, req.slope, req.intercept, req.primary_wavelength_nm, req.r_squared, req.valid_absorbance_min, req.valid_absorbance_max, ts)
    )
    conn.commit()
    conn.close()
    return {"status": "success", "calibration_id": cal_id, "assay_name": req.assay_name}

@app.get("/api/colorimeter/calibrations")
async def get_colorimeter_calibrations(is_simulated: bool = False):
    conn = get_db(is_simulated=is_simulated)
    rows = conn.execute("SELECT * FROM colorimeter_calibrations ORDER BY created_at DESC").fetchall()
    conn.close()
    return [dict(r) for r in rows]

class ColorimeterMeasureRequest(BaseModel):
    run_id: str
    aliquot_id: Optional[str] = None
    t_min: float = 0.0
    carbazole_absorbance: Dict[int, float]
    copper_absorbance: Dict[int, float]
    sample_blank_absorbance: Optional[Dict[int, float]] = None
    dilution_factor: float = 1.0
    is_simulated: bool = False

@app.post("/api/colorimeter/measure")
async def evaluate_colorimeter_measurement(req: ColorimeterMeasureRequest):
    if not ColorimetricSoftSensor:
        raise HTTPException(501, "Colorimetric soft sensor engine not available.")

    # Load latest active calibrations from DB if available
    conn = get_db(is_simulated=req.is_simulated)
    carb_cal_row = conn.execute(
        "SELECT * FROM colorimeter_calibrations WHERE assay_name = 'carbazole_GalA' ORDER BY created_at DESC LIMIT 1"
    ).fetchone()
    copper_cal_row = conn.execute(
        "SELECT * FROM colorimeter_calibrations WHERE assay_name = 'copper_chelate_pectin' ORDER BY created_at DESC LIMIT 1"
    ).fetchone()

    carb_cal = None
    if carb_cal_row:
        carb_cal = ChannelCalibration(
            assay_name=carb_cal_row["assay_name"],
            slope=carb_cal_row["slope"],
            intercept=carb_cal_row["intercept"],
            primary_wavelength_nm=carb_cal_row["primary_wavelength_nm"],
            r_squared=carb_cal_row["r_squared"],
            valid_absorbance_min=carb_cal_row["valid_absorbance_min"],
            valid_absorbance_max=carb_cal_row["valid_absorbance_max"]
        )

    copper_cal = None
    if copper_cal_row:
        copper_cal = ChannelCalibration(
            assay_name=copper_cal_row["assay_name"],
            slope=copper_cal_row["slope"],
            intercept=copper_cal_row["intercept"],
            primary_wavelength_nm=copper_cal_row["primary_wavelength_nm"],
            r_squared=copper_cal_row["r_squared"],
            valid_absorbance_min=copper_cal_row["valid_absorbance_min"],
            valid_absorbance_max=copper_cal_row["valid_absorbance_max"]
        )

    sensor = ColorimetricSoftSensor(gala_calibration=carb_cal, pectin_calibration=copper_cal)
    
    # Construct measurements
    carb_meas = ColorimeterMeasurement(
        channel_absorbance={int(k): float(v) for k, v in req.carbazole_absorbance.items()},
        dilution_factor=req.dilution_factor
    )
    copper_meas = ColorimeterMeasurement(
        channel_absorbance={int(k): float(v) for k, v in req.copper_absorbance.items()},
        dilution_factor=req.dilution_factor
    )
    blank_meas = None
    if req.sample_blank_absorbance:
        blank_meas = ColorimeterMeasurement(
            channel_absorbance={int(k): float(v) for k, v in req.sample_blank_absorbance.items()},
            dilution_factor=1.0
        )

    res = sensor.evaluate(
        carbazole_developed=carb_meas,
        copper_developed=copper_meas,
        sample_blank=blank_meas
    )

    meas_id = str(uuid.uuid4())
    ts = datetime.now(timezone.utc).isoformat()
    conn.execute(
        """INSERT INTO colorimeter_measurements
           (measurement_id, run_id, aliquot_id, t_min, carbazole_abs_json, copper_abs_json, blank_abs_json,
            dilution_factor, c_gala_g_l, c_pectin_equiv_g_l, purity_index, a_net_515, a_net_555, a_net_630, a_net_680,
            is_linear, advisory, timestamp_utc)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (meas_id, req.run_id, req.aliquot_id, req.t_min, json.dumps(req.carbazole_absorbance),
         json.dumps(req.copper_absorbance), json.dumps(req.sample_blank_absorbance or {}),
         req.dilution_factor, res.C_GalA_g_per_l, res.C_pectin_equiv_g_per_l, res.GalA_purity_index,
         res.A_net_515, res.A_net_555, res.A_net_630, res.A_net_680,
         1 if res.is_within_linear_range else 0, res.dilution_advisory, ts)
    )
    conn.commit()
    conn.close()

    return {
        "measurement_id": meas_id,
        "run_id": req.run_id,
        "C_GalA_g_per_l": round(res.C_GalA_g_per_l, 4),
        "C_pectin_equiv_g_per_l": round(res.C_pectin_equiv_g_per_l, 4),
        "GalA_purity_index": round(res.GalA_purity_index, 4),
        "A_net_515": round(res.A_net_515, 4),
        "A_net_555": round(res.A_net_555, 4),
        "A_net_630": round(res.A_net_630, 4),
        "A_net_680": round(res.A_net_680, 4),
        "turbidity_680": round(res.turbidity_680, 4),
        "is_within_linear_range": res.is_within_linear_range,
        "dilution_advisory": res.dilution_advisory,
        "suggested_dilution_factor": res.suggested_dilution_factor,
        "warnings": res.warnings
    }

@app.get("/api/colorimeter/measurements/{run_id}")
async def get_run_colorimeter_measurements(run_id: str, is_simulated: bool = False):
    conn = get_db(is_simulated=is_simulated)
    rows = conn.execute(
        "SELECT * FROM colorimeter_measurements WHERE run_id = ? ORDER BY t_min ASC, timestamp_utc ASC",
        (run_id,)
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]

class UAESimulateRequest(BaseModel):
    wet_mass_g: float = 500.0
    moisture_fraction: float = 0.84
    d50_um: float = 1000.0
    temperature_celsius: float = 65.0
    pH: float = 2.2
    C_citric: float = 0.05
    time_min: float = 30.0
    P_acoustic_w: float = 80.0
    V_slurry_l: float = 2.0
    f_us_khz: float = 40.0
    include_matched_control: bool = True

@app.post("/api/uae/simulate")
async def simulate_uae_endpoint(req: UAESimulateRequest):
    if not simulate_uae_run or not comminute_fresh_rind:
        raise HTTPException(501, "UAE simulation modules not available.")

    shredded = comminute_fresh_rind(
        wet_mass_g=req.wet_mass_g,
        moisture_fraction=req.moisture_fraction,
        d50_um=req.d50_um
    )

    base = KineticParameters(
        k_ref_ext=0.04, Ea_ext=40000, n_ext=1.0, alpha=1.0,
        k_ref_hyd=0.015, Ea_hyd=45000, n_hyd=1.0,
        k_ref_deg=0.005, Ea_deg=55000, n_deg=1.0,
        k_ref_de=0.02, Ea_de=42000, n_de=1.0, gamma_citric=0.0,
        beta_mw=1.0
    )
    ac_params = AcousticKineticsParameters(base_params=base, f_nominal_khz=req.f_us_khz)

    if req.include_matched_control:
        comp = simulate_paired_uae_comparison(
            shredded_rind=shredded,
            temperature_celsius=req.temperature_celsius,
            pH=req.pH,
            C_citric=req.C_citric,
            time_min=req.time_min,
            P_acoustic_w=req.P_acoustic_w,
            V_slurry_l=req.V_slurry_l,
            acoustic_params=ac_params,
            f_us_khz=req.f_us_khz
        )
        return {
            "uae": {
                "yield_apsp": round(comp.uae_result.Y_p, 4),
                "Mw_product_da": round(comp.uae_result.final_Mw_product, 1),
                "DE_product": round(comp.uae_result.final_DE_product, 4),
                "Y_GalA_product": round(comp.uae_result.Y_GalA_product, 4),
                "Purity_GalA": round(comp.uae_result.Purity_GalA, 4),
                "rates": {
                    "k_ext": round(comp.uae_result.rates.k_ext, 5),
                    "k_hyd": round(comp.uae_result.rates.k_hyd, 5)
                }
            },
            "matched_thermal_control": {
                "yield_apsp": round(comp.control_result.Y_p, 4),
                "Mw_product_da": round(comp.control_result.final_Mw_product, 1),
                "DE_product": round(comp.control_result.final_DE_product, 4),
                "Y_GalA_product": round(comp.control_result.Y_GalA_product, 4)
            },
            "enhancement": {
                "delta_yield_apsp": round(comp.delta_yield_apsp, 4),
                "relative_yield_increase_pct": round(comp.relative_yield_increase, 2),
                "delta_Mw_da": round(comp.delta_Mw, 1),
                "Mw_retention_ratio": round(comp.Mw_retention_ratio, 4),
                "power_density_w_per_l": round(comp.acoustic_density_w_per_l, 2)
            }
        }
    else:
        res = simulate_uae_run(
            shredded_rind=shredded,
            temperature_celsius=req.temperature_celsius,
            pH=req.pH,
            C_citric=req.C_citric,
            time_min=req.time_min,
            P_acoustic_w=req.P_acoustic_w,
            V_slurry_l=req.V_slurry_l,
            acoustic_params=ac_params,
            f_us_khz=req.f_us_khz
        )
        return {
            "yield_apsp": round(res.Y_p, 4),
            "Mw_product_da": round(res.final_Mw_product, 1),
            "DE_product": round(res.final_DE_product, 4),
            "Y_GalA_product": round(res.Y_GalA_product, 4),
            "Purity_GalA": round(res.Purity_GalA, 4)
        }

class UAERunRecordRequest(BaseModel):
    run_id: str
    device_id: str
    is_control: bool = False
    fresh_wet_mass_g: float
    moisture_fraction: float
    d50_um: float = 1000.0
    c_citric: float = 0.05
    pH: float = 2.2
    temperature_c: float = 65.0
    p_acoustic_w: float = 0.0
    f_us_khz: float = 40.0
    v_slurry_l: float = 2.0
    yield_apsp: Optional[float] = None
    mw_product: Optional[float] = None
    de_product: Optional[float] = None
    gala_purity: Optional[float] = None
    config: dict = {}
    is_simulated: bool = False

@app.post("/api/uae/runs/record")
async def record_uae_run(req: UAERunRecordRequest):
    conn = get_db(is_simulated=req.is_simulated)
    ts = datetime.now(timezone.utc).isoformat()
    conn.execute(
        """INSERT OR REPLACE INTO uae_runs
           (run_id, device_id, track, is_control, status, fresh_wet_mass_g, moisture_fraction, d50_um,
            c_citric, pH, temperature_c, p_acoustic_w, f_us_khz, v_slurry_l, start_time,
            yield_apsp, mw_product, de_product, gala_purity, config_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (req.run_id, req.device_id, "TRACK_B", 1 if req.is_control else 0, "COMPLETED",
         req.fresh_wet_mass_g, req.moisture_fraction, req.d50_um, req.c_citric, req.pH,
         req.temperature_c, req.p_acoustic_w, req.f_us_khz, req.v_slurry_l, ts,
         req.yield_apsp, req.mw_product, req.de_product, req.gala_purity, json.dumps(req.config))
    )
    conn.commit()
    conn.close()
    return {"status": "success", "run_id": req.run_id, "track": "TRACK_B", "is_control": req.is_control}

@app.get("/api/uae/runs")
async def list_uae_runs(is_simulated: bool = False):
    conn = get_db(is_simulated=is_simulated)
    rows = conn.execute("SELECT * FROM uae_runs ORDER BY start_time DESC").fetchall()
    conn.close()
    return [dict(r) for r in rows]

if __name__ == "__main__":
    import uvicorn
    print("[INFO] Starting PassionFruit Pectin Extractor API Server on http://127.0.0.1:5000...")
    uvicorn.run("main:app", host="127.0.0.1", port=5000, reload=True)