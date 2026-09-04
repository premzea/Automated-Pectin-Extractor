import pytest
from mock_arduino import FMUPectinSimulator

def test_init_and_start_run():
    sim = FMUPectinSimulator(device_id="SIM-TEST")
    assert not sim.is_running
    assert sim._fmu_session is None

    sim.on_start_run({
        "run_id": "test-run-123",
        "config": {"temp": 80.0, "ph": 2.0, "C_citric": 0.05}
    })
    assert sim.is_running
    assert sim.run_id == "test-run-123"
    assert sim.target_temp == 80.0
    assert sim.ph == 2.0
    assert sim._fmu_session is not None
    sim.on_stop()
    assert not sim.is_running
    assert sim._fmu_session is None

def test_mass_conservation_and_positivity():
    sim = FMUPectinSimulator(device_id="SIM-TEST")
    sim.on_start_run({
        "run_id": "test-run-mass",
        "config": {"temp": 85.0, "ph": 2.0, "C_citric": 0.05}
    })
    sim.t_c = 85.0 # Pre-heat to test kinetic reaction

    # Advance 60 simulated minutes in 60 steps (1 min each)
    for _ in range(60):
        sim.step(dt_minutes_simulated=1.0)
        telem = sim.get_telemetry()
        p_matrix = telem["true"]["p_matrix"]
        p_sol = telem["true"]["p_sol"]
        p_low_mw = telem["true"]["p_low_mw"]
        p_loss = telem["true"]["p_loss"]

        # Positivity
        assert p_matrix >= 0.0
        assert p_sol >= 0.0
        assert p_low_mw >= 0.0
        assert p_loss >= 0.0

        # Mass conservation: sum = 1.0 (pectin_mass_0 was 1.0)
        total = p_matrix + p_sol + p_low_mw + p_loss
        assert abs(total - 1.0) < 1e-4

    # P_matrix should have depleted
    assert p_matrix < 0.99
    # P_sol should have been generated
    assert p_sol > 0.0

    sim.on_stop()

def test_telemetry_shape():
    sim = FMUPectinSimulator(device_id="SIM-TEST")
    sim.on_start_run({
        "run_id": "test-shape",
        "config": {"temp": 80.0, "ph": 2.0}
    })
    sim.step(dt_minutes_simulated=0.5)
    telem = sim.get_telemetry()

    assert telem["kind"] == "telemetry"
    assert telem["device_id"] == "SIM-TEST"
    assert telem["run_id"] == "test-shape"
    assert telem["is_simulated"] is True
    assert "reactor_T_C" in telem
    assert "pH" in telem
    assert "true" in telem
    for k in ["temperature", "pH", "p_matrix", "p_sol", "p_low_mw", "p_loss"]:
        assert k in telem["true"]

    sim.on_stop()

def test_thermodynamic_bounds():
    sim = FMUPectinSimulator(device_id="SIM-TEST")
    sim.is_running = True
    sim.target_temp = 200.0 # High setpoint

    for _ in range(1000):
        sim._thermal_step(dt_minutes=1.0)

    assert sim.t_c <= 150.0 # Max clamp

    sim.target_temp = -50.0
    sim.is_running = False
    sim.t_amb = -10.0

    for _ in range(1000):
        sim._thermal_step(dt_minutes=1.0)

    assert sim.t_c >= 0.0 # Min clamp
