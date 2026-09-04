"""
Pectin Digital Twin FMU Runner
FMI 2.0 Co-Simulation Runner for Bioreactor Studio

Executes the high-fidelity C-compiled digital twin model with zero Julia runtime
dependency on the host system using FMPy.
"""

import os
from pathlib import Path
from typing import Dict, Any, Optional
import fmpy

DEFAULT_FMU_PATH = Path(__file__).parent / "models" / "PectinHydrolysisTwin.fmu"


def simulate_fmu_batch(
    temperature_celsius: float,
    pH: float,
    time_min: float,
    C_citric: float = 0.05,
    dry_matter_mass: float = 1.0,
    pectin_mass_0: float = 0.2333,
    output_interval_s: float = 60.0,
    d50_um: float = 300.0,
    k_ref_ext: float = 0.035,
    Ea_ext: float = 60000.0,
    alpha: float = 1.0,
    k_ref_hyd: float = 0.015,
    Ea_hyd: float = 85000.0,
    k_ref_deg: float = 0.005,
    Ea_deg: float = 100000.0,
    k_ref_de: float = 0.012,
    Ea_de: float = 50000.0,
    Mw_matrix_0: float = 654000.0,
    DE_matrix_0: float = 0.745,
    recovery_eff: float = 0.90,
    fmu_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """
    Executes a complete batch extraction simulation using the compiled FMU digital twin.
    
    Parameters:
        temperature_celsius: Reactor temperature [°C]
        pH: Reactor acidity [-]
        time_min: Extraction duration [minutes]
        C_citric: Citric acid concentration [mol/L]
        dry_matter_mass: Biomass dry matter mass [kg]
        pectin_mass_0: Initial protopectin mass [kg]
        output_interval_s: Sampling interval for time series [seconds]
        d50_um: Particle size d50 [µm]
        k_ref_ext: Base extraction rate constant [1/min]
        Ea_ext: Extraction activation energy [J/mol]
        alpha: Particle size scaling exponent [-]
        k_ref_hyd: Hydrolysis rate constant [1/min]
        Ea_hyd: Hydrolysis activation energy [J/mol]
        k_ref_deg: Degradation rate constant [1/min]
        Ea_deg: Degradation activation energy [J/mol]
        k_ref_de: De-esterification rate constant [1/min]
        Ea_de: De-esterification activation energy [J/mol]
        Mw_matrix_0: Initial matrix molecular weight [Da]
        DE_matrix_0: Initial matrix degree of esterification [-]
        recovery_eff: Separation/purification recovery efficiency [-]
        fmu_path: Custom path to .fmu archive (defaults to internal models/)
        
    Returns:
        Dictionary containing summary scalars and time-series trajectories.
    """
    path = Path(fmu_path or DEFAULT_FMU_PATH)
    if not path.exists():
        raise FileNotFoundError(f"Digital twin FMU not found at: {path}")

    stop_time_s = max(60.0, float(time_min) * 60.0)

    # Particle-size diffusion scaling on the base extraction rate
    phi_d = (300.0 / max(10.0, float(d50_um))) ** float(alpha)
    k_ext_effective = float(k_ref_ext) * phi_d

    # Execute FMI 2.0 Co-Simulation via FMPy
    result = fmpy.simulate_fmu(
        str(path),
        start_time=0.0,
        stop_time=stop_time_s,
        output_interval=output_interval_s,
        start_values={
            "T_reactor": float(temperature_celsius),
            "pH_reactor": float(pH),
            "C_citric": float(C_citric),
            "dry_matter_mass": float(dry_matter_mass),
            "pectin_mass_0": float(pectin_mass_0),
            "k_ref_ext": float(k_ext_effective),
            "Ea_ext": float(Ea_ext),
            "k_ref_hyd": float(k_ref_hyd),
            "Ea_hyd": float(Ea_hyd),
            "k_ref_deg": float(k_ref_deg),
            "Ea_deg": float(Ea_deg),
            "k_ref_de": float(k_ref_de),
            "Ea_de": float(Ea_de),
            "Mw_matrix_0": float(Mw_matrix_0),
            "DE_matrix_0": float(DE_matrix_0),
            "recovery_eff": float(recovery_eff),
        },
    )

    times = [float(t) for t in result["time"]]
    yields = [float(y) for y in result["yield_pct"]]
    p_sols = [float(p) for p in result["P_sol"]]
    p_mats = [float(m) for m in result["P_matrix"]]
    p_lows = [float(l) for l in result["P_lowMW"]]
    p_losses = [float(ls) for ls in result["P_loss"]]
    mw_sols = [float(mw) for mw in result["Mw_sol"]]
    de_sols = [float(de) for de in result["DE_sol"]]

    return {
        "engine": "FMU (FMI 2.0 Co-Simulation C-Binary)",
        "final_yield_pct": yields[-1],
        "final_P_product_kg": float(result["P_product"][-1]),
        "final_P_sol_kg": p_sols[-1],
        "final_P_matrix_kg": p_mats[-1],
        "final_P_lowMW_kg": p_lows[-1],
        "final_P_loss_kg": p_losses[-1],
        "final_Mw_sol_Da": mw_sols[-1],
        "final_DE_sol": de_sols[-1],
        "mass_balance_check_kg": float(result["P_tot"][-1]),
        "time_points_s": times,
        "yield_trajectory": yields,
        "P_sol_trajectory": p_sols,
        "P_matrix_trajectory": p_mats,
        "P_lowMW_trajectory": p_lows,
        "P_loss_trajectory": p_losses,
        "Mw_sol_trajectory": mw_sols,
        "DE_sol_trajectory": de_sols,
    }


class FMUCoSimulationSession:
    """
    Stateful interactive FMI 2.0 Co-Simulation session.
    Allows real-time stepping (do_step) with dynamic online setpoint updates (T, pH).
    """

    # Model variable references from modelDescription.xml
    VR_T_REACTOR = 0
    VR_PH_REACTOR = 1
    VR_C_CITRIC = 2
    VR_DRY_MATTER_MASS = 3
    VR_PECTIN_MASS_0 = 4

    VR_P_MATRIX = 20
    VR_P_SOL = 21
    VR_P_LOW_MW = 22
    VR_P_LOSS = 23
    VR_Q_DE_SOL = 24
    VR_Q_MW_SOL = 25

    VR_YIELD_PCT = 30
    VR_P_PRODUCT = 31
    VR_DE_SOL = 32
    VR_MW_SOL = 33
    VR_P_TOT = 34

    def __init__(
        self,
        fmu_path: Optional[Path] = None,
        initial_temp: float = 25.0,
        initial_ph: float = 2.0,
        initial_c_citric: float = 0.05,
        pectin_mass_0: float = 1.0,
        instance_name: str = "PectinTwinHIL",
    ):
        self.fmu_path = Path(fmu_path or DEFAULT_FMU_PATH)
        if not self.fmu_path.exists():
            raise FileNotFoundError(f"Digital twin FMU not found at: {self.fmu_path}")

        self.instance_name = instance_name
        self.initial_temp = float(initial_temp)
        self.initial_ph = float(initial_ph)
        self.initial_c_citric = float(initial_c_citric)
        self.pectin_mass_0 = float(pectin_mass_0)

        self.unzipdir = None
        self.fmu = None
        self.current_time_s = 0.0
        self.is_initialized = False

        self._initialize()

    def _initialize(self):
        import shutil

        self.model_desc = fmpy.read_model_description(str(self.fmu_path))
        self.unzipdir = fmpy.extract(str(self.fmu_path))

        self.fmu = fmpy.fmi2.FMU2Slave(
            guid=self.model_desc.guid,
            unzipDirectory=self.unzipdir,
            modelIdentifier=self.model_desc.coSimulation.modelIdentifier,
            instanceName=self.instance_name,
        )

        self.fmu.instantiate()
        self.fmu.setupExperiment(startTime=0.0)

        # Set initial parameters
        self.fmu.setReal(
            [
                self.VR_T_REACTOR,
                self.VR_PH_REACTOR,
                self.VR_C_CITRIC,
                self.VR_PECTIN_MASS_0,
            ],
            [
                self.initial_temp,
                self.initial_ph,
                self.initial_c_citric,
                self.pectin_mass_0,
            ],
        )

        self.fmu.enterInitializationMode()
        self.fmu.exitInitializationMode()

        # In case enterInitializationMode reset initial state, enforce initial conditions
        self.fmu.setReal(
            [self.VR_P_MATRIX, self.VR_P_SOL, self.VR_P_LOW_MW, self.VR_P_LOSS],
            [self.pectin_mass_0, 0.0, 0.0, 0.0],
        )

        self.current_time_s = 0.0
        self.is_initialized = True

    def reset(self, temp: float = 25.0, ph: float = 2.0, c_citric: float = 0.05, pectin_mass_0: float = 1.0):
        """Reset the FMU session back to t = 0 with new batch configuration."""
        self.close()
        self.initial_temp = float(temp)
        self.initial_ph = float(ph)
        self.initial_c_citric = float(c_citric)
        self.pectin_mass_0 = float(pectin_mass_0)
        self._initialize()

    def set_reactor_conditions(self, temp_c: Optional[float] = None, ph: Optional[float] = None):
        """Dynamically update reactor temperature and pH online during active run."""
        vrs = []
        vals = []
        if temp_c is not None:
            vrs.append(self.VR_T_REACTOR)
            vals.append(float(temp_c))
        if ph is not None:
            vrs.append(self.VR_PH_REACTOR)
            vals.append(float(ph))
        if vrs:
            self.fmu.setReal(vrs, vals)

    def do_step(self, dt_seconds: float) -> Dict[str, float]:
        """
        Advance the digital twin by dt_seconds using the internal RK4 solver.
        Returns current pool states and observables.
        """
        if dt_seconds <= 0.0:
            return self.get_state()

        self.fmu.doStep(
            currentCommunicationPoint=self.current_time_s,
            communicationStepSize=float(dt_seconds),
        )
        self.current_time_s += float(dt_seconds)
        return self.get_state()

    def get_state(self) -> Dict[str, float]:
        """Read all state variables and observables from the FMU."""
        vrs = [
            self.VR_P_MATRIX,
            self.VR_P_SOL,
            self.VR_P_LOW_MW,
            self.VR_P_LOSS,
            self.VR_YIELD_PCT,
            self.VR_P_PRODUCT,
            self.VR_DE_SOL,
            self.VR_MW_SOL,
            self.VR_P_TOT,
        ]
        vals = self.fmu.getReal(vrs)
        return {
            "p_matrix": float(vals[0]),
            "p_sol": float(vals[1]),
            "p_low_mw": float(vals[2]),
            "p_loss": float(vals[3]),
            "yield_pct": float(vals[4]),
            "p_product": float(vals[5]),
            "de_sol": float(vals[6]),
            "mw_sol": float(vals[7]),
            "p_tot": float(vals[8]),
            "time_s": self.current_time_s,
        }

    def close(self):
        """Terminate FMU slave and clean up temporary unzipped binaries."""
        import shutil

        if self.fmu:
            try:
                self.fmu.terminate()
            except Exception:
                pass
            try:
                self.fmu.freeInstance()
            except Exception:
                pass
            self.fmu = None

        if self.unzipdir and os.path.exists(self.unzipdir):
            try:
                shutil.rmtree(self.unzipdir, ignore_errors=True)
            except Exception:
                pass
            self.unzipdir = None

        self.is_initialized = False

    def __del__(self):
        self.close()

