import asyncio
import websockets
import json
import time
import math
import random

A_ext = 1e8
Ea_ext = 60000
A_hyd = 5e11
Ea_hyd = 85000
A_deg = 1e13
Ea_deg = 100000
R = 8.314

class PectinSimulator:
    def __init__(self, device_id="SIM-1"):
        self.device_id = device_id
        self.run_id = None
        self.t_c = 25.0
        self.ph = 4.0
        self.p_matrix = 1.0
        self.p_sol = 0.0
        self.p_low_mw = 0.0
        self.p_loss = 0.0
        self.heater_q = 0.0
        self.k_thermal = 0.05
        self.target_temp = 85.0
        self.t_amb = 25.0
        self.heat_capacity = 1000.0
        self.noise_t = 0.1
        self.noise_ph = 0.05
        self.bias_t = 0.0
        self.bias_ph = 0.0
        self.is_running = False
        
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
            k_ext = A_ext * math.exp(-Ea_ext / (R * T_k))
            k_hyd = A_hyd * (10**(-self.ph)) * math.exp(-Ea_hyd / (R * T_k))
            k_deg = A_deg * (10**(-self.ph)) * math.exp(-Ea_deg / (R * T_k))
        except OverflowError:
            k_ext = k_hyd = k_deg = 0

        dp_matrix = -k_ext * self.p_matrix
        dp_sol = k_ext * self.p_matrix - k_hyd * self.p_sol
        dp_low_mw = k_hyd * self.p_sol - k_deg * self.p_low_mw
        dp_loss = k_deg * self.p_low_mw
        
        self.p_matrix = max(0, self.p_matrix + dp_matrix * dt)
        self.p_sol = max(0, self.p_sol + dp_sol * dt)
        self.p_low_mw = max(0, self.p_low_mw + dp_low_mw * dt)
        self.p_loss = max(0, self.p_loss + dp_loss * dt)
        
    def get_telemetry(self):
        measured_t = self.t_c + random.gauss(0, self.noise_t) + self.bias_t
        measured_ph = self.ph + random.gauss(0, self.noise_ph) + self.bias_ph
        return {
            "kind": "telemetry",
            "device_id": self.device_id,
            "run_id": self.run_id,
            "is_simulated": True,
            "timestamp_arduino": int(time.time() * 1000),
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
                "p_sol": self.p_sol
            }
        }

async def ws_client(device_id="SIM-1"):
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
                            sim.target_temp = float(data.get("config", {}).get("temp", 85.0))
                        elif cmd == "STOP":
                            sim.is_running = False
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
            
            while True:
                sim.euler_step(dt=0.1)
                telem = sim.get_telemetry()
                await websocket.send(json.dumps(telem))
                await asyncio.sleep(0.1)
                
        except websockets.ConnectionClosed:
            print("WS disconnected, reconnecting...")
            await asyncio.sleep(2)

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--device", default="SIM-1")
    args = parser.parse_args()
    asyncio.run(ws_client(args.device))
