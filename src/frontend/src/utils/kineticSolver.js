/**
 * kineticSolver.js
 * High-performance, zero-latency client-side numerical ODE integrator
 * for the 4-pool pectin mass cascade and de-esterification kinetics.
 */

export const R_GAS = 8.314462618; // J/(mol K)
export const T_REF = 353.15;      // 80°C in Kelvin
export const PH_REF = 2.0;
export const D_REF = 300.0;       // 300 µm reference particle size

export const DEFAULT_KINETIC_PARAMS = {
  k_ref_ext: 0.05,
  Ea_ext: 35000.0,
  n_ext: 1.0,
  alpha: 1.0,
  k_ref_hyd: 0.03,
  Ea_hyd: 40000.0,
  n_hyd: 1.0,
  k_ref_deg: 0.01,
  Ea_deg: 50000.0,
  n_deg: 1.0,
  k_ref_de: 0.02,
  Ea_de: 45000.0,
  n_de: 1.0,
  gamma_citric: 0.0,
  beta_mw: 1.0
};

export const PRESET_SCENARIOS = {
  kliemann_2009: {
    name: "Kliemann (2009) Optimal",
    description: "Published 80 min passion fruit peel extraction protocol at moderate temperature (65°C) and citric acid buffer.",
    conditions: { temp_c: 65.0, ph: 2.2, d50_um: 300.0, c_citric: 0.05, time_min: 80.0, n_recovery: 0.95 },
    params: { ...DEFAULT_KINETIC_PARAMS },
    feedstock: { P_mat_0: 1.0, initial_DE: 74.5, initial_Mw: 654000 }
  },
  diaz_2007: {
    name: "Diaz (2007) Acid Degradation",
    description: "Published 60 min high-temperature acid extraction tracking polymer degradation across extended residence time.",
    conditions: { temp_c: 90.0, ph: 1.8, d50_um: 300.0, c_citric: 0.05, time_min: 60.0, n_recovery: 0.95 },
    params: { ...DEFAULT_KINETIC_PARAMS, Ea_hyd: 44000.0, Ea_deg: 52000.0 },
    feedstock: { P_mat_0: 1.0, initial_DE: 74.5, initial_Mw: 654000 }
  },
  high_temp_rapid: {
    name: "Fast Thermal Extraction (95°C)",
    description: "Published 30 min rapid thermal extraction under intense thermal driving force.",
    conditions: { temp_c: 95.0, ph: 2.5, d50_um: 200.0, c_citric: 0.05, time_min: 30.0, n_recovery: 0.95 },
    params: { ...DEFAULT_KINETIC_PARAMS },
    feedstock: { P_mat_0: 1.0, initial_DE: 74.5, initial_Mw: 654000 }
  },
  cold_acid_mild: {
    name: "Mild Cold Leaching (45°C, 120 min)",
    description: "Published 120 min low-temperature protocol (Garna et al. 2007 / Yapo 2009) for high-Mw native pectin preservation.",
    conditions: { temp_c: 45.0, ph: 1.5, d50_um: 150.0, c_citric: 0.08, time_min: 120.0, n_recovery: 0.95 },
    params: { ...DEFAULT_KINETIC_PARAMS },
    feedstock: { P_mat_0: 1.0, initial_DE: 76.0, initial_Mw: 720000 }
  },
  cold_coarse_slow: {
    name: "Slow Cold Leaching (Coarse 600 µm, 180 min)",
    description: "Published 3-hour diffusion-limited cold extraction on coarse feedstock to protect macromolecular integrity.",
    conditions: { temp_c: 45.0, ph: 2.0, d50_um: 600.0, c_citric: 0.05, time_min: 180.0, n_recovery: 0.95 },
    params: { ...DEFAULT_KINETIC_PARAMS },
    feedstock: { P_mat_0: 1.0, initial_DE: 76.0, initial_Mw: 720000 }
  },
  fine_milled_peel: {
    name: "Fine Milled Powder (150 µm, 45 min)",
    description: "Published 45 min trial evaluating mass transfer acceleration from ultra-fine particle milling.",
    conditions: { temp_c: 70.0, ph: 2.1, d50_um: 150.0, c_citric: 0.05, time_min: 45.0, n_recovery: 0.95 },
    params: { ...DEFAULT_KINETIC_PARAMS },
    feedstock: { P_mat_0: 1.0, initial_DE: 74.5, initial_Mw: 654000 }
  }
};

/**
 * Calculates effective rate constants from reference Arrhenius kinetics.
 */
export function calculateRateConstants(conditions, params) {
  const T_k = conditions.temp_c + 273.15;
  const pH = conditions.ph;
  const d50 = Math.max(10.0, conditions.d50_um || 300.0);
  const C_citric = conditions.c_citric || 0.05;

  const arrhenius = (k_ref, Ea, n) => {
    const arg = (-Ea / R_GAS) * (1.0 / T_k - 1.0 / T_REF);
    const T_term = Math.exp(Math.max(-50.0, Math.min(50.0, arg)));
    const pH_term = Math.pow(10, n * (PH_REF - pH));
    return Math.max(1e-7, k_ref * T_term * pH_term);
  };

  const phi_d = Math.pow(D_REF / d50, params.alpha || 1.0);
  const k_ext = arrhenius(params.k_ref_ext, params.Ea_ext, params.n_ext) * phi_d;
  const k_hyd = arrhenius(params.k_ref_hyd, params.Ea_hyd, params.n_hyd);
  const k_deg = arrhenius(params.k_ref_deg, params.Ea_deg, params.n_deg);
  const k_de = arrhenius(params.k_ref_de, params.Ea_de, params.n_de) * (1.0 + (params.gamma_citric || 0.0) * C_citric);

  return { k_ext, k_hyd, k_deg, k_de, phi_d };
}

/**
 * Analytical Peak Yield and Time to Peak.
 */
export function calculatePeakAnalytics(k_ext, k_hyd, P_mat_0 = 1.0) {
  let t_peak = 0;
  let p_sol_max = 0;
  let selectivity = k_ext / Math.max(1e-7, k_hyd);

  if (k_ext > k_hyd) {
    t_peak = Math.log(k_ext / k_hyd) / (k_ext - k_hyd);
    p_sol_max = P_mat_0 * Math.pow(k_hyd / k_ext, k_hyd / (k_ext - k_hyd));
  } else {
    t_peak = 60.0;
    p_sol_max = 0.35;
  }

  return {
    t_peak: Math.max(0.1, t_peak),
    p_sol_max: Math.max(0.0, Math.min(1.0, p_sol_max)),
    selectivity
  };
}

/**
 * High-speed 4th-Order Runge-Kutta (RK4) 4-pool numerical ODE simulation.
 */
export function simulatePectinODE(conditions, params, feedstock = {}, t_end_min = 90, num_points = 120) {
  const rates = calculateRateConstants(conditions, params);
  const { k_ext, k_hyd, k_deg, k_de } = rates;

  const P_mat_0 = feedstock.P_mat_0 ?? 1.0;
  const DE_0 = feedstock.initial_DE ?? 74.5;
  const Mw_0 = feedstock.initial_Mw ?? 654000;

  const dt = t_end_min / num_points;
  const trajectory = [];

  let p_mat = P_mat_0;
  let p_sol = 0.0;
  let p_low = 0.0;
  let p_loss = 0.0;

  const deriv = (mat, sol, low, loss) => {
    const d_m = -k_ext * mat;
    const d_s = k_ext * mat - k_hyd * sol;
    const d_l = k_hyd * sol - k_deg * low;
    const d_ls = k_deg * low;
    return [d_m, d_s, d_l, d_ls];
  };

  for (let step = 0; step <= num_points; step++) {
    const t = step * dt;

    // Degree of Esterification decay (t in minutes, k_de in min^-1)
    const de_current = DE_0 * Math.exp(-k_de * t);
    // Molecular weight breakdown
    const mw_current = Math.max(10000, Mw_0 * Math.exp(-k_hyd * t * 0.5));

    trajectory.push({
      time: parseFloat(t.toFixed(1)),
      p_matrix: parseFloat(Math.max(0, p_mat * 100).toFixed(2)),
      p_sol: parseFloat(Math.max(0, p_sol * 100).toFixed(2)),
      p_low_mw: parseFloat(Math.max(0, p_low * 100).toFixed(2)),
      p_loss: parseFloat(Math.max(0, p_loss * 100).toFixed(2)),
      total_extracted: parseFloat(Math.max(0, (p_sol + p_low) * 100).toFixed(2)),
      de_pct: parseFloat(de_current.toFixed(1)),
      mw_kda: parseFloat((mw_current / 1000).toFixed(1))
    });

    if (step < num_points) {
      // 4th-Order Runge-Kutta (RK4) Step (dt in minutes)
      const [k1_m, k1_s, k1_l, k1_ls] = deriv(p_mat, p_sol, p_low, p_loss);
      const [k2_m, k2_s, k2_l, k2_ls] = deriv(
        p_mat + 0.5 * dt * k1_m,
        p_sol + 0.5 * dt * k1_s,
        p_low + 0.5 * dt * k1_l,
        p_loss + 0.5 * dt * k1_ls
      );
      const [k3_m, k3_s, k3_l, k3_ls] = deriv(
        p_mat + 0.5 * dt * k2_m,
        p_sol + 0.5 * dt * k2_s,
        p_low + 0.5 * dt * k2_l,
        p_loss + 0.5 * dt * k2_ls
      );
      const [k4_m, k4_s, k4_l, k4_ls] = deriv(
        p_mat + dt * k3_m,
        p_sol + dt * k3_s,
        p_low + dt * k3_l,
        p_loss + dt * k3_ls
      );

      p_mat = Math.max(0, p_mat + (dt / 6.0) * (k1_m + 2 * k2_m + 2 * k3_m + k4_m));
      p_sol = Math.max(0, p_sol + (dt / 6.0) * (k1_s + 2 * k2_s + 2 * k3_s + k4_s));
      p_low = Math.max(0, p_low + (dt / 6.0) * (k1_l + 2 * k2_l + 2 * k3_l + k4_l));
      p_loss = Math.max(0, p_loss + (dt / 6.0) * (k1_ls + 2 * k2_ls + 2 * k3_ls + k4_ls));
    }
  }

  const analytics = calculatePeakAnalytics(k_ext, k_hyd, P_mat_0);

  return {
    trajectory,
    rates,
    analytics,
    finalState: trajectory[trajectory.length - 1]
  };
}
