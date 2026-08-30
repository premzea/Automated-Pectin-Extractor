import asyncio
import websockets
import json
import time
import math
import random
from pectin.chemistry.kinetics import calculate_rate_constants, KineticParameters

R = 8.314

class PectinSimulator:
    def __init__(self, device_id="SIM-1"):
        self.device_id = device_id
        self.run_id = None
        self.t_c = 25.0
        self.ph = 2.0                 # Realistic acid-hydrolysis pH
        self.p_matrix = 1.0
        self.p_sol = 0.0
        self.p_low_mw = 0.0
        self.p_loss = 0.0
        self.heater_q = 0.0
        self.k_thermal = 0.05
        self.target_temp = 80.0       # T_ref in the Arrhenius formulation (80°C)
        self.t_amb = 25.0
        self.heat_capacity = 1000.0
        self.noise_t = 0.1
        self.noise_ph = 0.05
        self.bias_t = 0.0
        self.bias_ph = 0.0
        self.is_running = False
        
        self.c_citric = 0.05
        self.d50_um = 300.0
        # Literature-grounded kinetic parameters (same as CampaignManager hidden truth).
        # Sources:
        #   k_ref_ext / Ea_ext : Kliemann et al. (2009) - Kinetics of pectin extraction
        #   k_ref_hyd / Ea_hyd : Diaz et al. (2007) - Hydrolysis kinetics
        #   k_ref_deg / Ea_deg : Diaz et al. (2007) - Depolymerisation kinetics
        #   k_ref_de  / Ea_de  : estimated de-esterification rate, similar to deg
        # All k_ref are at T_ref = 80°C (353.15 K), pH_ref = 2.0, d50_ref = 300 µm.
        self.kinetic_params = KineticParameters(
            k_ref_ext=0.05, Ea_ext=35000.0, n_ext=1.0, alpha=1.0,
            k_ref_hyd=0.03, Ea_hyd=40000.0, n_hyd=1.0,
            k_ref_deg=0.01, Ea_deg=50000.0, n_deg=1.0,
            k_ref_de=0.02,  Ea_de=45000.0,  n_de=1.0,
            gamma_citric=0.0, beta_mw=1.0
        )
        self.sim_time_min = 0.0   # cumulative simulated reaction time (minutes)
        
    def euler_step(self, dt=0.1):
        if not self.is_running:
            self.heater_q = 0.0
            dt_t = (-self.k_thermal * (self.t_c - self.t_amb)) / self.heat_capacity
            self.t_c += dt_t * dt
            return

        # Basic bang-bang thermostat
        if self.t_c < self.target_temp:
            self.heater_q = 5000.0
        else:
            self.heater_q = 0.0

        dt_t = (self.heater_q - self.k_thermal * (self.t_c - self.t_amb)) / self.heat_capacity
        self.t_c += dt_t * dt
        self.t_c = max(0, min(self.t_c, 150))
        
        T_k = self.t_c + 273.15
        
        try:
            rates = calculate_rate_constants(
                T_kelvin=T_k, 
                pH=self.ph, 
                C_citric=self.c_citric, 
                d50_um=self.d50_um, 
                params=self.kinetic_params
            )
            k_ext = rates.k_ext
            k_hyd = rates.k_hyd
            k_deg = rates.k_deg
        except Exception:
            k_ext = k_hyd = k_deg = 0

        dp_matrix = -k_ext * self.p_matrix
        dp_sol = k_ext * self.p_matrix - k_hyd * self.p_sol
        dp_low_mw = k_hyd * self.p_sol - k_deg * self.p_low_mw
        dp_loss = k_deg * self.p_low_mw
        
        self.p_matrix = max(0, self.p_matrix + dp_matrix * dt)
        self.p_sol = max(0, self.p_sol + dp_sol * dt)
        self.p_low_mw = max(0, self.p_low_mw + dp_low_mw * dt)
        self.p_loss = max(0, self.p_loss + dp_loss * dt)
        
        # Accumulate simulated reaction time
        self.sim_time_min += dt
        
    def get_telemetry(self):
        measured_t = self.t_c + random.gauss(0, self.noise_t) + self.bias_t
        measured_ph = self.ph + random.gauss(0, self.noise_ph) + self.bias_ph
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
                "p_matrix": self.p_matrix,
                "p_sol": self.p_sol,
                "p_low_mw": self.p_low_mw,
                "p_loss": self.p_loss
            }
        }

async def ws_client(device_id="SIM-1", time_warp=10.0):
    uri = f"ws://127.0.0.1:5000/ws/arduino/{device_id}"
    sim = PectinSimulator(device_id)
    
    async for websocket in websockets.connect(uri):
        try:
            print("Connected to backend WS")
            
            async def receive_loop():
                async for message in websocket:
                    try:
                        data = json.loads(message)
                        cmd = data.get("command")
                        if cmd == "UPDATE_SIM_PARAMS":
                            print(f"[MOCK] Applying params: {data}")
                            sim.noise_t = float(data.get("temperature_noise", 0.0))
                            sim.noise_ph = float(data.get("ph_noise", 0.0))
                            sim.bias_t = float(data.get("temperature_bias", 0.0))
                            sim.bias_ph = float(data.get("ph_bias", 0.0))
                            scenario = data.get("scenario", "perfect")
                            
                            if scenario == "Thermocouple Drift":
                                sim.bias_t += 5.0
                            elif scenario == "Probe Degradation":
                                sim.noise_ph = 0.3
                            elif scenario == "Heater Lag":
                                sim.k_thermal = 0.01
                            else:
                                sim.k_thermal = 0.05
                                
                        elif cmd == "START_RUN":
                            print(f"[MOCK] Received START_RUN: {data}")
                            sim.run_id = data.get("run_id")
                            sim.is_running = True
                            sim.sim_time_min = 0.0
                            sim.p_matrix = 1.0
                            sim.p_sol = 0.0
                            sim.p_low_mw = 0.0
                            sim.p_loss = 0.0
                            sim.t_c = 25.0
                            config = data.get("config", {})
                            sim.target_temp = float(config.get("temp", 80.0))
                            sim.ph = float(config.get("ph", 2.0))
                            sim.c_citric = float(config.get("C_citric", 0.05))
                            sim.d50_um = float(config.get("d50_um", 300.0))
                        elif cmd == "STOP":
                            sim.is_running = False
                            sim.run_id = None
                            sim.heater_q = 0.0
                        elif cmd == "SET_TEMPERATURE":
                            target = data.get("value", 25.0)
                            if target > sim.t_c:
                                sim.heater_q = 5000.0
                            else:
                                sim.heater_q = 0.0
                        elif cmd == "SET_PH":
                            sim.ph = data.get("value", sim.ph)
                    except Exception as e:
                        print("Error parsing msg:", e)
            
            asyncio.create_task(receive_loop())
            
            # Loop runs every 0.1 real seconds. 
            # We want to simulate in real-time, but the model ODEs expect dt in minutes!
            # So 0.1 seconds = 0.1 / 60 minutes.
            REAL_TIME_DT_SECONDS = 0.1
            MODEL_DT_MINUTES = REAL_TIME_DT_SECONDS / 60.0
            
            # TIME_WARP: how many simulated minutes pass per real second.
            # 10 = 1 simulated hour per 6 real minutes (default, good for demos).
            # 60 = 1 simulated hour per 1 real minute (fast UI testing).
            # 1  = true real-time (90-min experiment takes 90 real minutes).
            TIME_WARP = time_warp
            
            while True:
                sim.euler_step(dt=MODEL_DT_MINUTES * TIME_WARP)
                telem = sim.get_telemetry()
                await websocket.send(json.dumps(telem))
                await asyncio.sleep(REAL_TIME_DT_SECONDS)
                
        except websockets.ConnectionClosed:
            print("WS disconnected, reconnecting...")
            await asyncio.sleep(2)

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--device", default="SIM-1")
    parser.add_argument(
        "--time-warp", type=float, default=10.0,
        help=(
            "Simulation speed multiplier. "
            "10 = 1 simulated hour per 6 real minutes (default, good for demos). "
            "60 = 1 simulated hour per 1 real minute (fast UI testing). "
            "1 = true real-time (90-min experiment takes 90 real minutes)."
        )
    )
    args = parser.parse_args()
    asyncio.run(ws_client(args.device, time_warp=args.time_warp))
