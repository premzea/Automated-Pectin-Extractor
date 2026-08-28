import pytest
from mock_arduino import PectinSimulator

def test_mass_conservation_and_positivity():
    sim = PectinSimulator()
    sim.is_running = True
    sim.heater_q = 5000.0 # Heat it up to start reactions
    
    # Run simulation for 2 simulated hours (7200 seconds)
    # 10Hz = 0.1 dt
    steps = 7200 * 10
    
    for _ in range(steps):
        sim.euler_step(dt=0.1)
        
        # Positivity check
        assert sim.p_matrix >= 0
        assert sim.p_sol >= 0
        assert sim.p_low_mw >= 0
        assert sim.p_loss >= 0
        
        # Mass conservation check (sum should be 1.0)
        total_mass = sim.p_matrix + sim.p_sol + sim.p_low_mw + sim.p_loss
        assert abs(total_mass - 1.0) < 1e-4

def test_thermodynamic_bounds():
    sim = PectinSimulator()
    sim.is_running = True
    sim.heater_q = 1e6 # Extreme heat
    
    for _ in range(100):
        sim.euler_step(dt=0.1)
        
    assert sim.t_c <= 150 # Max bound
    
    sim.heater_q = 0 # Turn off
    sim.k_thermal = 100 # High cooling
    
    for _ in range(100):
        sim.euler_step(dt=0.1)
        
    assert sim.t_c >= 0 # Min bound
