import asyncio
import websockets
import json
import random
from fmu_runner import FMUCoSimulationSession

# ---------------------------------------------------------------------------
# FMU-backed Pectin Simulator
# ---------------------------------------------------------------------------

class FMUPectinSimulator:
    """
    Hardware-in-the-Loop simulator that delegates pectin chemistry to the
    compiled FMU digital twin (FMI 2.0 Co-Simulation) and keeps a pure-Python
    bang-bang thermal model for the reactor heat/cool dynamics.

    The FMU integrates the ODEs internally (RK4), so no Euler stepping is done
    here for the chemistry states.
    """

    def __init__(self, device_id: str = "SIM-1"):
        self.device_id = device_id
        self.run_id = None
        self.is_running = False

        # --- Thermal model state (Python, not in FMU) ---
        self.t_c = 25.0          # current reactor temperature [°C]
        self.target_temp = 80.0  # thermostat setpoint [°C]
        self.t_amb = 25.0        # ambient temperature [°C]
        self.heater_q = 0.0      # heater power [W]
        self.k_thermal = 0.05    # heat-loss coefficient [W/°C]
        self.heat_capacity = 1000.0  # effective heat capacity [J/°C]

        # --- Sensor noise / bias ---
        self.noise_t = 0.1
        self.noise_ph = 0.05
        self.bias_t = 0.0
        self.bias_ph = 0.0

        # --- Setpoints that the chemistry model uses ---
        self.ph = 2.0
        self.c_citric = 0.05

        # --- FMU session (created fresh on each START_RUN) ---
        self._fmu_session: FMUCoSimulationSession | None = None

        # Cumulative simulated reaction time [minutes]
        self.sim_time_min = 0.0

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------

    def _thermal_step(self, dt_minutes: float):
        """Advance bang-bang thermal model by dt_minutes (simulated)."""
        dt = dt_minutes  # variable names mirror the old code

        if not self.is_running:
            self.heater_q = 0.0
        else:
            self.heater_q = 5000.0 if self.t_c < self.target_temp else 0.0

        dt_t = (self.heater_q - self.k_thermal * (self.t_c - self.t_amb)) / self.heat_capacity
        self.t_c += dt_t * dt
        self.t_c = max(0.0, min(self.t_c, 150.0))

    def _start_fmu_session(self):
        """Terminate any existing FMU session and start a fresh one."""
        if self._fmu_session is not None:
            try:
                self._fmu_session.close()
            except Exception:
                pass
            self._fmu_session = None

        self._fmu_session = FMUCoSimulationSession(
            initial_temp=self.t_c,
            initial_ph=self.ph,
            initial_c_citric=self.c_citric,
            pectin_mass_0=1.0,  # normalised mass (legacy compatible)
        )

    def _stop_fmu_session(self):
        if self._fmu_session is not None:
            try:
                self._fmu_session.close()
            except Exception:
                pass
            self._fmu_session = None

    # ------------------------------------------------------------------
    # Public API called from the async loop
    # ------------------------------------------------------------------

    def step(self, dt_minutes_simulated: float):
        """
        Advance one tick of the simulation.

        Args:
            dt_minutes_simulated: Simulated elapsed time in minutes for this
                                  tick (real_dt_s * time_warp / 60).
        """
        # Always advance the thermal model (even when not running — for cooling)
        self._thermal_step(dt_minutes_simulated)

        if not self.is_running or self._fmu_session is None:
            return

        # Push current thermal state into FMU so chemistry sees correct T
        self._fmu_session.set_reactor_conditions(temp_c=self.t_c, ph=self.ph)

        # Advance FMU chemistry (convert simulated minutes → seconds)
        dt_seconds_simulated = dt_minutes_simulated * 60.0
        self._fmu_session.do_step(dt_seconds_simulated)

        # Accumulate sim time
        self.sim_time_min += dt_minutes_simulated

    def get_telemetry(self) -> dict:
        measured_t = self.t_c + random.gauss(0, self.noise_t) + self.bias_t
        measured_ph = self.ph + random.gauss(0, self.noise_ph) + self.bias_ph

        # Pull chemistry state from the FMU (or zeros when idle)
        if self._fmu_session is not None:
            state = self._fmu_session.get_state()
            p_matrix  = state["p_matrix"]
            p_sol     = state["p_sol"]
            p_low_mw  = state["p_low_mw"]
            p_loss    = state["p_loss"]
        else:
            p_matrix, p_sol, p_low_mw, p_loss = 1.0, 0.0, 0.0, 0.0

        return {
            "kind": "telemetry",
            "device_id": self.device_id,
            "run_id": self.run_id if self.is_running else None,
            "is_simulated": True,
            "timestamp_arduino": int(self.sim_time_min * 60 * 1000),
            "sim_time_min": self.sim_time_min,
            "reactor_T_C": measured_t,
            "heater_T_C": measured_t + 5,
            "cooler_T_C": measured_t - 2,
            "pH": measured_ph,
            "lux": 100.0,
            "conductivity": 150.0,
            "true": {
                "temperature": self.t_c,
                "pH": self.ph,
                "p_matrix": p_matrix,
                "p_sol": p_sol,
                "p_low_mw": p_low_mw,
                "p_loss": p_loss,
            },
        }

    # ------------------------------------------------------------------
    # Command handlers
    # ------------------------------------------------------------------

    def on_start_run(self, data: dict):
        """Handle START_RUN command."""
        print(f"[MOCK-FMU] Received START_RUN: {data}")
        config = data.get("config", {})

        self.run_id = data.get("run_id")
        self.t_c = 25.0
        self.sim_time_min = 0.0
        self.heater_q = 0.0

        self.target_temp = float(config.get("temp", 80.0))
        self.ph = float(config.get("ph", 2.0))
        self.c_citric = float(config.get("C_citric", 0.05))

        self._start_fmu_session()
        self.is_running = True

    def on_stop(self):
        """Handle STOP command."""
        self.is_running = False
        self.run_id = None
        self.heater_q = 0.0
        self._stop_fmu_session()

    def on_update_sim_params(self, data: dict):
        """Handle UPDATE_SIM_PARAMS command."""
        print(f"[MOCK-FMU] Applying params: {data}")
        self.noise_t = float(data.get("temperature_noise", self.noise_t))
        self.noise_ph = float(data.get("ph_noise", self.noise_ph))
        self.bias_t = float(data.get("temperature_bias", self.bias_t))
        self.bias_ph = float(data.get("ph_bias", self.bias_ph))

        scenario = data.get("scenario", "perfect")
        if scenario == "Thermocouple Drift":
            self.bias_t += 5.0
        elif scenario == "Probe Degradation":
            self.noise_ph = 0.3
        elif scenario == "Heater Lag":
            self.k_thermal = 0.01
        else:
            self.k_thermal = 0.05

    def on_set_temperature(self, data: dict):
        """Handle SET_TEMPERATURE command."""
        target = data.get("value", self.target_temp)
        self.target_temp = float(target)
        # Bang-bang will kick in on next step; also push to FMU immediately
        if self._fmu_session is not None:
            self._fmu_session.set_reactor_conditions(temp_c=self.t_c)

    def on_set_ph(self, data: dict):
        """Handle SET_PH command."""
        self.ph = float(data.get("value", self.ph))
        if self._fmu_session is not None:
            self._fmu_session.set_reactor_conditions(ph=self.ph)


# ---------------------------------------------------------------------------
# WebSocket client loop
# ---------------------------------------------------------------------------

async def ws_client(device_id: str = "SIM-1", time_warp: float = 10.0):
    uri = f"ws://127.0.0.1:5000/ws/arduino/{device_id}"
    sim = FMUPectinSimulator(device_id)

    async for websocket in websockets.connect(uri):
        try:
            print(f"[MOCK-FMU] Connected to backend WS ({uri})")

            async def receive_loop():
                async for message in websocket:
                    try:
                        data = json.loads(message)
                        cmd = data.get("command")
                        if cmd == "UPDATE_SIM_PARAMS":
                            sim.on_update_sim_params(data)
                        elif cmd == "START_RUN":
                            sim.on_start_run(data)
                        elif cmd == "STOP":
                            sim.on_stop()
                        elif cmd == "SET_TEMPERATURE":
                            sim.on_set_temperature(data)
                        elif cmd == "SET_PH":
                            sim.on_set_ph(data)
                    except Exception as e:
                        print(f"[MOCK-FMU] Error parsing message: {e}")

            asyncio.create_task(receive_loop())

            # Loop cadence: 0.1 real seconds per tick.
            # Simulated time per tick = (0.1 s / 60) min * TIME_WARP
            REAL_TIME_DT_SECONDS = 0.1
            MODEL_DT_MINUTES = (REAL_TIME_DT_SECONDS / 60.0) * time_warp

            while True:
                sim.step(dt_minutes_simulated=MODEL_DT_MINUTES)
                telem = sim.get_telemetry()
                await websocket.send(json.dumps(telem))
                await asyncio.sleep(REAL_TIME_DT_SECONDS)

        except websockets.ConnectionClosed:
            print("[MOCK-FMU] WS disconnected, reconnecting…")
            await asyncio.sleep(2)
        finally:
            sim._stop_fmu_session()


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="FMU-backed Pectin Mock Arduino")
    parser.add_argument("--device", default="SIM-1")
    parser.add_argument(
        "--time-warp",
        type=float,
        default=10.0,
        help=(
            "Simulation speed multiplier. "
            "10 = 1 simulated hour per 6 real minutes (default, good for demos). "
            "60 = 1 simulated hour per 1 real minute (fast UI testing). "
            "1 = true real-time (90-min experiment takes 90 real minutes)."
        ),
    )
    args = parser.parse_args()
    asyncio.run(ws_client(args.device, time_warp=args.time_warp))
