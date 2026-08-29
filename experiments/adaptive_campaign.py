import sys
import os
import numpy as np
import pandas as pd
from scipy.optimize import least_squares
import matplotlib.pyplot as plt

sys.path.append("/home/eduzea/projects/pectin-extraction/pectin-acid-hydrolisis-simulator/src")
from pectin.chemistry.kinetics import KineticParameters
from pectin.feedstock.properties import FreshRind
from pectin.feedstock.conditioning import condition_feedstock
from pectin.simulator.solver import simulate
from pectin.calibration.parameterization import pack, unpack, transform, inverse_transform

# --- 1. FIRST-PRINCIPLES PROXY SIGNAL MODEL ---
def compute_proxy_signals(p_sol, p_low, Mw_sol, Mw_low, DE_sol, C_citric, LSR=20.0):
    """
    Map latent variables to proxy signals based on literature/first principles.
    """
    # Mass fraction of pectin in solution
    C_pectin = (p_sol + p_low) / LSR 
    
    # Brix: Soluble solids (sucrose equivalent). ~1 Brix = 1% w/w dissolved solids
    # Including citric acid
    brix = (C_pectin + C_citric) * 100.0
    
    # Viscosity: Based on Mark-Houwink equation for polymers
    # [n] = K * Mw^a. For pectin, a ~ 0.8, K ~ 1e-5
    Mw_avg = np.where(p_sol + p_low > 1e-9, (p_sol * Mw_sol + p_low * Mw_low) / (p_sol + p_low + 1e-12), 1000.0)
    intrinsic_visc = 2e-5 * (Mw_avg ** 0.8)
    C_g_dL = C_pectin * 100.0
    visc_specific = intrinsic_visc * C_g_dL
    # Martin equation approximation
    viscosity = 1.0 + visc_specific + 0.4 * (visc_specific ** 2)
    
    # Conductivity (mS/cm): Total ionic strength
    # Citric acid background
    cond_citric = 25.0 * C_citric 
    # Pectin poly-anion contribution: depends on free carboxyl groups (1 - DE)
    # The lower the DE, the more free acid groups -> higher conductivity
    DE_avg = np.where(p_sol + p_low > 1e-9, DE_sol, 0.745)
    cond_pectin = 150.0 * (1.0 - DE_avg) * C_pectin
    
    conductivity = 1.0 + cond_citric + cond_pectin
    return brix, viscosity, conductivity

# --- 2. VIRTUAL EXPERIMENT GENERATOR ---
def run_virtual_experiment(T_ext, pH, C_citric, time_min, kinetic_params):
    raw_rind = FreshRind(wet_mass=500.0, moisture_fraction=0.85, pectin_content_dry_basis=0.20, 
                         GalA_fraction_of_pectin=0.78, initial_DE=0.745, initial_Mw=654000.0)
    feedstock = condition_feedstock(raw_rind, target_moisture=0.08, d50_um=300.0)
    res = simulate(feedstock, temperature_celsius=T_ext, pH=pH, C_citric=C_citric, 
                   time_min=time_min, kinetic_params=kinetic_params)
    return res, feedstock

def extract_trajectories(res, feedstock):
    t = res.state.time
    p_sol = res.state.soluble_intact_pectin
    p_low = res.state.low_mw_pectin
    
    mask_sol = p_sol > 1e-12
    DE_sol = np.full_like(t, feedstock.DE)
    DE_sol[mask_sol] = res.state.Q_DE_sol[mask_sol] / p_sol[mask_sol]
    
    Mw_sol = np.full_like(t, feedstock.Mw_matrix)
    Mw_sol[mask_sol] = res.state.Q_MW_sol[mask_sol] / p_sol[mask_sol]
    
    # Assume low MW pool has fixed MW ~ 10000.0 Da
    Mw_low = np.full_like(t, 10000.0)
    
    return t, p_sol, p_low, DE_sol, Mw_sol, Mw_low

def generate_experiment_data(cond, params):
    T, pH, C_citric, t_end = cond
    res, feedstock = run_virtual_experiment(T, pH, C_citric, t_end, params)
    t, p_sol, p_low, DE_sol, Mw_sol, Mw_low = extract_trajectories(res, feedstock)
    
    # 1. Continuous sensor sampling (every 1 min): Conductivity only
    sample_times = np.arange(0, t_end + 1e-3, 1.0)
    p_s_i = np.interp(sample_times, t, p_sol)
    p_l_i = np.interp(sample_times, t, p_low)
    DE_s_i = np.interp(sample_times, t, DE_sol)
    Mw_s_i = np.interp(sample_times, t, Mw_sol)
    Mw_l_i = np.interp(sample_times, t, Mw_low)
    
    _, _, cond_true = compute_proxy_signals(p_s_i, p_l_i, Mw_s_i, Mw_l_i, DE_s_i, C_citric)
    cond_noisy = cond_true + np.random.normal(0, 0.05, size=len(sample_times))
    
    # 2. Discrete Multiple aliquots (every 15 mins): Brix, Viscosity, DE, Mw
    aliquot_times = np.arange(15.0, t_end + 1e-3, 15.0)
    aliquots = []
    for at in aliquot_times:
        idx = np.argmin(np.abs(t - at))
        
        # Calculate true proxy signals at the exact aliquot time
        b_true, v_true, _ = compute_proxy_signals(p_sol[idx], p_low[idx], Mw_sol[idx], Mw_low[idx], DE_sol[idx], C_citric)
        
        brix_noisy = b_true + np.random.normal(0, 0.1)
        visc_noisy = v_true + np.random.normal(0, 0.5)
        DE_noisy = DE_sol[idx] + np.random.normal(0, 0.02)
        Mw_noisy = Mw_sol[idx] + np.random.normal(0, 10000.0)
        
        aliquots.append({
            "t": at, 
            "brix": brix_noisy,
            "viscosity": visc_noisy,
            "DE": DE_noisy, 
            "Mw": Mw_noisy
        })
        
    return {
        "condition": cond,
        "times": sample_times,
        "conductivity": cond_noisy,
        "aliquots": aliquots
    }

# --- 3. INFERENCE ---
def residuals(q, history):
    theta = inverse_transform(q)
    params = unpack(theta)
    
    all_res = []
    for obs in history:
        T, pH, C_citric, t_end = obs["condition"]
        try:
            res, feedstock = run_virtual_experiment(T, pH, C_citric, t_end, params)
            t, p_sol, p_low, DE_sol, Mw_sol, Mw_low = extract_trajectories(res, feedstock)
            
            # Continuous streams errors (Conductivity only)
            p_s_i = np.interp(obs["times"], t, p_sol)
            p_l_i = np.interp(obs["times"], t, p_low)
            DE_s_i = np.interp(obs["times"], t, DE_sol)
            Mw_s_i = np.interp(obs["times"], t, Mw_sol)
            Mw_l_i = np.interp(obs["times"], t, Mw_low)
            
            _, _, cond_pred = compute_proxy_signals(p_s_i, p_l_i, Mw_s_i, Mw_l_i, DE_s_i, C_citric)
            all_res.extend((cond_pred - obs["conductivity"]) / 0.05)
            
            # Discrete Aliquot errors (Brix, Viscosity, DE, Mw)
            for al in obs["aliquots"]:
                idx = np.argmin(np.abs(t - al["t"]))
                b_pred, v_pred, _ = compute_proxy_signals(p_sol[idx], p_low[idx], Mw_sol[idx], Mw_low[idx], DE_sol[idx], C_citric)
                
                pred_de = DE_sol[idx]
                pred_mw = Mw_sol[idx]
                
                all_res.append((b_pred - al["brix"]) / 0.1)
                all_res.append((v_pred - al["viscosity"]) / 0.5)
                all_res.append((pred_de - al["DE"]) / 0.02)
                all_res.append((pred_mw - al["Mw"]) / 10000.0)
                
        except Exception:
            all_res.extend([1e6] * (len(obs["times"]) + len(obs["aliquots"])*4))
            
    return np.array(all_res)

def calculate_error(theta_opt, theta_true):
    return np.mean(np.abs((theta_opt - theta_true) / theta_true)) * 100.0

def main():
    truth = KineticParameters(
        k_ref_ext=0.05, Ea_ext=35000.0, alpha=1.0,
        k_ref_hyd=0.03, Ea_hyd=40000.0,
        k_ref_deg=0.01, Ea_deg=50000.0,
        k_ref_de=0.02,  Ea_de=45000.0,
        n_ext=1.0, n_hyd=1.0, n_deg=1.0, n_de=1.0,
        gamma_citric=0.0, beta_mw=1.0
    )
    theta_true = pack(truth)
    
    # Candidate space
    np.random.seed(42)
    candidate_space = []
    for _ in range(20):
        T = np.random.uniform(50.0, 95.0)
        pH = np.random.uniform(1.5, 3.0)
        C = np.random.uniform(0.01, 0.1)
        t_end = 90.0
        candidate_space.append((T, pH, C, t_end))
    
    history = []
    theta_init = theta_true * 1.5 # Start with a bad guess (50% off)
    q_opt = transform(theta_init)
    
    print("--- ADAPTIVE EXPERIMENTAL CAMPAIGN ---")
    print(f"Goal: Stop when Mean Absolute Percentage Error (MAPE) stabilizes.")
    
    errors = []
    for i in range(10): # Max 10 experiments
        # 1. Pick a random new experiment
        cond = candidate_space.pop(0)
        print(f"\n[Run {i+1}] Running Exp: T={cond[0]:.1f}C, pH={cond[1]:.1f}, C_citric={cond[2]:.3f}")
        
        # 2. Collect Data (Sensors + Multi-aliquots)
        obs = generate_experiment_data(cond, unpack(theta_true))
        history.append(obs)
        
        # 3. Fit Parameters
        print(f"         Fitting model to {len(history)} experiments...")
        fit_res = least_squares(residuals, q_opt, args=(history,), method="trf", max_nfev=200)
        q_opt = fit_res.x
        theta_opt = inverse_transform(q_opt)
        
        # 4. Evaluate Learning
        mape = calculate_error(theta_opt, theta_true)
        errors.append(mape)
        print(f"         Current MAPE: {mape:.2f}%")
        
        # Check stopping condition (if improvement is less than 0.5% over last 2 steps)
        if len(errors) > 2:
            improvement = errors[-2] - errors[-1]
            if abs(improvement) < 0.5 and errors[-1] < 15.0:
                print(f"\n[STOP] Learning has slowed down. Convergence reached after {i+1} experiments.")
                break
                
    print("\n--- FINAL PARAMETER RECOVERY ---")
    param_names = ["k_ref_ext", "Ea_ext", "alpha", "k_ref_hyd", "Ea_hyd", "k_ref_deg", "Ea_deg", "k_ref_de", "Ea_de"]
    for i, name in enumerate(param_names):
        print(f"{name:>12}: True = {theta_true[i]:.4g}, Recovered = {theta_opt[i]:.4g} (Error: {abs(theta_opt[i]-theta_true[i])/theta_true[i]*100:.1f}%)")

if __name__ == "__main__":
    main()
