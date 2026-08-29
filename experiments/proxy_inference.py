import sys
import os
import numpy as np
import pandas as pd
from scipy.optimize import least_squares

# Add simulator to path
sys.path.append("/home/eduzea/projects/pectin-extraction/pectin-acid-hydrolisis-simulator/src")
from pectin.chemistry.kinetics import KineticParameters
from pectin.feedstock.properties import FreshRind
from pectin.feedstock.conditioning import condition_feedstock
from pectin.simulator.solver import simulate
from pectin.calibration.parameterization import pack, unpack, transform, inverse_transform

# --- 1. PROXY SIGNAL MODEL ---
def compute_proxy_signals(p_sol, p_low, C_citric):
    """
    Map latent mass fractions to measurable proxy signals.
    - Brix (Soluble Solids %): Proportional to extracted pectin and acid.
    - Viscosity (mPa.s): Dominated by high MW intact soluble pectin.
    - Conductivity (mS/cm): Dominated by acid concentration, slightly modified by pectin.
    """
    brix = (p_sol + p_low + C_citric) * 100.0 * 0.15 # Scaled for realistic Brix (~5-15)
    viscosity = 1.0 + 300.0 * (p_sol ** 1.8) + 10.0 * p_low
    conductivity = 2.0 + 80.0 * C_citric + 5.0 * (p_sol + p_low)
    return brix, viscosity, conductivity

# --- 2. FORWARD EXPERIMENT SIMULATOR ---
def run_virtual_experiment(T_ext, pH, C_citric, time_min, kinetic_params):
    # Standard Feedstock
    raw_rind = FreshRind(wet_mass=500.0, moisture_fraction=0.85, pectin_content_dry_basis=0.20, 
                         GalA_fraction_of_pectin=0.78, initial_DE=0.745, initial_Mw=654000.0)
    feedstock = condition_feedstock(raw_rind, target_moisture=0.08, d50_um=300.0)
    
    # Run ODE solver
    res = simulate(feedstock, temperature_celsius=T_ext, pH=pH, C_citric=C_citric, 
                   time_min=time_min, kinetic_params=kinetic_params)
    
    return res

# --- 3. GENERATE NOISY SENSOR DATA ---
def generate_dataset(theta, conditions):
    params = unpack(theta)
    data = []
    
    for cond in conditions:
        T, pH, C_citric, t_end = cond
        res = run_virtual_experiment(T, pH, C_citric, t_end, params)
        
        # Sample points every 5 minutes to simulate continuous sensor logging
        sample_times = np.arange(0, t_end + 1e-3, 5.0)
        
        # Interpolate state variables
        p_sol_interp = np.interp(sample_times, res.state.time, res.state.soluble_intact_pectin)
        p_low_interp = np.interp(sample_times, res.state.time, res.state.low_mw_pectin)
        
        # Compute pure proxy signals
        brix_true, visc_true, cond_true = compute_proxy_signals(p_sol_interp, p_low_interp, C_citric)
        
        # Add instrument noise
        brix_noisy = brix_true + np.random.normal(0, 0.2, size=len(sample_times))
        visc_noisy = visc_true + np.random.normal(0, 0.5, size=len(sample_times))
        cond_noisy = cond_true + np.random.normal(0, 0.1, size=len(sample_times))
        
        # Simulated discrete Aliquot at the end of the run
        final_DE_true = res.final_DE_sol
        final_Mw_true = res.final_Mw_sol
        
        final_DE_noisy = final_DE_true + np.random.normal(0, 2.0)
        final_Mw_noisy = final_Mw_true + np.random.normal(0, 15000.0)
        
        data.append({
            "condition": cond,
            "times": sample_times,
            "brix": brix_noisy,
            "viscosity": visc_noisy,
            "conductivity": cond_noisy,
            "aliquot_DE": final_DE_noisy,
            "aliquot_Mw": final_Mw_noisy
        })
    return data

# --- 4. BAYESIAN / LEAST SQUARES LEARNING LOOP ---
def residuals(q, conditions, obs_data):
    """
    Computes weighted residuals for all continuous proxy sensor streams 
    and the discrete aliquots across all experimental runs.
    """
    theta = inverse_transform(q)
    params = unpack(theta)
    
    all_residuals = []
    
    for i, cond in enumerate(conditions):
        T, pH, C_citric, t_end = cond
        obs = obs_data[i]
        
        try:
            res = run_virtual_experiment(T, pH, C_citric, t_end, params)
            
            # Predict continuous proxy streams
            p_sol_interp = np.interp(obs["times"], res.state.time, res.state.soluble_intact_pectin)
            p_low_interp = np.interp(obs["times"], res.state.time, res.state.low_mw_pectin)
            brix_pred, visc_pred, cond_pred = compute_proxy_signals(p_sol_interp, p_low_interp, C_citric)
            
            # Continuous residuals (weighted by inverse noise std)
            res_brix = (brix_pred - obs["brix"]) / 0.2
            res_visc = (visc_pred - obs["viscosity"]) / 0.5
            res_cond = (cond_pred - obs["conductivity"]) / 0.1
            
            # Discrete Aliquot residuals
            res_de = (res.final_DE_sol - obs["aliquot_DE"]) / 2.0
            res_mw = (res.final_Mw_sol - obs["aliquot_Mw"]) / 15000.0
            
            all_residuals.extend(res_brix)
            all_residuals.extend(res_visc)
            all_residuals.extend(res_cond)
            all_residuals.append(res_de)
            all_residuals.append(res_mw)
        except Exception:
            # Penalize heavily if ODE fails
            all_residuals.extend([1e6] * (len(obs["times"])*3 + 2))
            
    return np.array(all_residuals)

def main():
    # True Parameters
    truth = KineticParameters(
        k_ref_ext=0.05, Ea_ext=35000.0, alpha=1.0,
        k_ref_hyd=0.03, Ea_hyd=40000.0,
        k_ref_deg=0.01, Ea_deg=50000.0,
        k_ref_de=0.02,  Ea_de=45000.0,
        n_ext=1.0, n_hyd=1.0, n_deg=1.0, n_de=1.0,
        gamma_citric=0.0, beta_mw=1.0
    )
    theta_true = pack(truth)
    
    # 3 Experimental conditions (T, pH, C_citric, time_min)
    conditions = [
        (85.0, 2.0, 0.05, 60.0),
        (65.0, 1.5, 0.10, 120.0),
        (95.0, 2.5, 0.02, 45.0)
    ]
    
    print("1. Generating synthetic real-world pipeline data (Sensor streams + Aliquots)...")
    np.random.seed(42)
    obs_data = generate_dataset(theta_true, conditions)
    
    print("2. Starting Inference Loop (Least Squares MAP estimation)...")
    # Perturb initial guess by +20%
    theta_init = theta_true * 1.2 
    q0 = transform(theta_init)
    
    fit_res = least_squares(residuals, q0, args=(conditions, obs_data), method="trf", max_nfev=150)
    
    theta_opt = inverse_transform(fit_res.x)
    
    print("\n--- PARAMETER RECOVERY RESULTS FROM SENSOR DATA ---")
    param_names = ["k_ref_ext", "Ea_ext", "alpha", "k_ref_hyd", "Ea_hyd", "k_ref_deg", "Ea_deg", "k_ref_de", "Ea_de"]
    for i, name in enumerate(param_names):
        print(f"{name:>12}: True = {theta_true[i]:.4g}, Recovered = {theta_opt[i]:.4g} (Error: {abs(theta_opt[i]-theta_true[i])/theta_true[i]*100:.1f}%)")

if __name__ == "__main__":
    main()
