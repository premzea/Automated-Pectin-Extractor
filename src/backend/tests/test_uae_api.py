"""
Tests for Track B UAE and Colorimetric Soft-Sensor API Endpoints.
"""
import pytest
from fastapi.testclient import TestClient
import sys
import os

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from main import app, init_db

client = TestClient(app)

@pytest.fixture(autouse=True)
def setup_databases():
    init_db(is_simulated=True)
    init_db(is_simulated=False)

def test_colorimeter_calibrations_endpoints():
    # 1. Post calibration
    cal_data = {
        "assay_name": "carbazole_GalA",
        "slope": 0.45,
        "intercept": 0.005,
        "primary_wavelength_nm": 525,
        "r_squared": 0.999,
        "valid_absorbance_min": 0.05,
        "valid_absorbance_max": 1.50
    }
    res = client.post("/api/colorimeter/calibrations?is_simulated=true", json=cal_data)
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "success"
    assert data["assay_name"] == "carbazole_GalA"
    cal_id = data["calibration_id"]

    # 2. List calibrations
    list_res = client.get("/api/colorimeter/calibrations?is_simulated=true")
    assert list_res.status_code == 200
    cals = list_res.json()
    assert any(c["calibration_id"] == cal_id for c in cals)

def test_colorimeter_measure_endpoint():
    measure_payload = {
        "run_id": "test_track_b_run_01",
        "t_min": 15.0,
        "dilution_factor": 5.0,
        "carbazole_absorbance": {
            "410": 0.20, "450": 0.25, "480": 0.40, "515": 0.85,
            "555": 0.70, "590": 0.15, "630": 0.05, "680": 0.03
        },
        "copper_absorbance": {
            "410": 0.18, "450": 0.15, "480": 0.10, "515": 0.06,
            "555": 0.04, "590": 0.20, "630": 0.65, "680": 0.50
        },
        "sample_blank_absorbance": {
            "410": 0.15, "450": 0.12, "480": 0.08, "515": 0.04,
            "555": 0.02, "590": 0.01, "630": 0.01, "680": 0.02
        },
        "is_simulated": True
    }
    res = client.post("/api/colorimeter/measure", json=measure_payload)
    assert res.status_code == 200
    data = res.json()
    assert data["run_id"] == "test_track_b_run_01"
    assert data["C_GalA_g_per_l"] > 0
    assert data["C_pectin_equiv_g_per_l"] > 0
    assert data["is_within_linear_range"] is True
    assert data["measurement_id"] is not None

    # Retrieve logged measurements
    history_res = client.get("/api/colorimeter/measurements/test_track_b_run_01?is_simulated=true")
    assert history_res.status_code == 200
    history = history_res.json()
    assert len(history) >= 1
    assert history[0]["run_id"] == "test_track_b_run_01"

def test_uae_simulate_endpoint():
    sim_req = {
        "wet_mass_g": 500.0,
        "moisture_fraction": 0.84,
        "d50_um": 1000.0,
        "temperature_celsius": 65.0,
        "pH": 2.2,
        "C_citric": 0.05,
        "time_min": 30.0,
        "P_acoustic_w": 80.0,
        "V_slurry_l": 2.0,
        "f_us_khz": 40.0,
        "include_matched_control": True
    }
    res = client.post("/api/uae/simulate", json=sim_req)
    assert res.status_code == 200
    data = res.json()
    assert "uae" in data
    assert "matched_thermal_control" in data
    assert "enhancement" in data
    assert data["enhancement"]["delta_yield_apsp"] > 0
    assert data["enhancement"]["relative_yield_increase_pct"] > 0
    assert data["uae"]["yield_apsp"] > 0

def test_uae_runs_record_and_list():
    run_payload = {
        "run_id": "test_uae_run_100",
        "device_id": "mock_arduino_01",
        "is_control": False,
        "fresh_wet_mass_g": 500.0,
        "moisture_fraction": 0.84,
        "d50_um": 1000.0,
        "c_citric": 0.05,
        "pH": 2.2,
        "temperature_c": 65.0,
        "p_acoustic_w": 80.0,
        "f_us_khz": 40.0,
        "v_slurry_l": 2.0,
        "yield_apsp": 0.155,
        "mw_product": 450000.0,
        "de_product": 0.68,
        "gala_purity": 0.79,
        "config": {"power_pct": 80},
        "is_simulated": True
    }
    res = client.post("/api/uae/runs/record", json=run_payload)
    assert res.status_code == 200
    assert res.json()["status"] == "success"

    list_res = client.get("/api/uae/runs?is_simulated=true")
    assert list_res.status_code == 200
    runs = list_res.json()
    assert any(r["run_id"] == "test_uae_run_100" for r in runs)
