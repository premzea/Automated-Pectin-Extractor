import pytest
from fastapi.testclient import TestClient
import sys
import os

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from main import app

client = TestClient(app)

def test_reactor_data_yield_prediction():
    payload = {
        "pH": 2.2,
        "T": 85.0,
        "ET": 120.0,
        "LSR": 15.0,
        "C_citric": 0.05,
        "d50_um": 300.0
    }
    
    response = client.post("/api/reactor-data", json=payload)
    assert response.status_code == 200
    
    data = response.json()
    assert "predicted_yield" in data
    assert 0.0 <= data["predicted_yield"] <= 100.0


def test_fmu_simulation_endpoint():
    payload = {
        "temperature_celsius": 80.0,
        "pH": 2.0,
        "time_min": 120.0,
        "C_citric": 0.05
    }
    
    response = client.post("/api/simulation/fmu", json=payload)
    assert response.status_code == 200
    
    data = response.json()
    assert data["engine"] == "FMU (FMI 2.0 Co-Simulation C-Binary)"
    assert data["final_yield_pct"] > 50.0
    assert data["final_P_sol_kg"] > 0.0
    assert len(data["time_points_s"]) > 10


def test_sim_preview_endpoint():
    payload = {
        "temp_c": 80.0,
        "ph": 2.0,
        "c_citric": 0.05,
        "time_min": 90.0,
        "d50_um": 300.0,
        "num_points": 30
    }
    response = client.post("/api/sim/preview", json=payload)
    assert response.status_code == 200

    data = response.json()
    assert data["engine"] == "FMU (FMI 2.0 Co-Simulation C-Binary)"
    assert "trajectory" in data
    assert "analytics" in data
    assert "rates" in data
    assert len(data["trajectory"]) > 0
    assert data["analytics"]["t_peak"] > 0
    assert 0.0 <= data["analytics"]["p_sol_max"] <= 1.0


def test_optimize_recipe_endpoint():
    payload = {
        "model_id": "v1.3-full",
        "posterior_means": {},
        "target_de_min": 0.65,
        "max_time_min": 90.0,
        "objective": "yield"
    }
    response = client.post("/api/campaign/optimize-recipe", json=payload)
    assert response.status_code == 200

    data = response.json()
    assert "optimal_temp" in data
    assert "optimal_ph" in data
    assert "est_yield" in data
    assert "FMU Digital Twin optimal" in data["explanation"]


