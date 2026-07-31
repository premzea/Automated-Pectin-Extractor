"""
uno_q_bridge_relay.py
RELAY TIER - runs ON the Arduino Uno Q's Linux side (App Lab Python
component, or standalone over SSH).

Per the Unified Development Plan (section 1 + 3.2):
  - Polls the MCU's get_readings()/get_status_events() RPC functions
    every POLL_INTERVAL_SEC over the arduino-router Unix socket.
  - Parses the CSV into the JSON telemetry shape specified in the plan
    and pushes it as a WebSocket CLIENT to the Main Backend
    (ws://<MAIN_SERVER_IP>:8000/ws/arduino) - NOTE: this is the
    opposite direction from the earlier prototype, where the relay was
    a WebSocket server the PC connected to. In this architecture the
    FastAPI backend is the server; the relay always connects out to it.
  - Receives commands pushed down the same WebSocket connection by the
    backend and translates them into Bridge RPC calls on the MCU.
  - Automatically reconnects if the backend is unreachable or restarts
    (Phase 1 "connection resilience" requirement), instead of crashing.

Message envelope used on the WebSocket (a small addition on top of the
plan's raw telemetry JSON, needed because both telemetry and status
events share one connection): every message has a "kind" field
("telemetry" or "status"); all fields from the plan's contract are
still present unmodified alongside it.

Commands accepted FROM the backend (JSON):
    {"command": "START_RUN"}
    {"command": "STOP"}
    {"command": "PH_REMOVED"}
    {"command": "SET_TEMPERATURE", "value": <float>}
    {"command": "SET_PH", "value": <float>}

Requires:
    pip install msgpack websockets --break-system-packages
"""

import asyncio
import json
import socket

import msgpack
import websockets

# Verify this path against the current docs for your OS image -
# https://docs.arduino.cc/tutorials/uno-q/routerbridge-multilanguage
ROUTER_SOCKET_PATH = "/var/run/arduino-router.sock"

# Point this at your FastAPI backend (the PC/server running backend/main.py).
BACKEND_WS_URL = "ws://192.168.1.50:8000/ws/arduino"  # <-- change to your backend's IP

POLL_INTERVAL_SEC = 2.0     # per Phase 1: poll get_readings every 2 seconds
RECONNECT_DELAY_SEC = 3.0   # how long to wait before retrying a dropped/failed connection


class RouterBridgeClient:
    """Minimal synchronous MessagePack-RPC client for arduino-router.

    Protocol (per Arduino's documentation):
        REQUEST:  [0, msgid, method_name, params_array]
        RESPONSE: [1, msgid, error, result]
    """

    def __init__(self, socket_path: str = ROUTER_SOCKET_PATH):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.connect(socket_path)
        self.unpacker = msgpack.Unpacker(raw=False)
        self._next_msgid = 0

    def _read_one_message(self):
        for unpacked in self.unpacker:
            return unpacked
        while True:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise ConnectionError("arduino-router socket closed unexpectedly")
            self.unpacker.feed(chunk)
            for unpacked in self.unpacker:
                return unpacked

    def call(self, method: str, *params, timeout: float = 5.0):
        msgid = self._next_msgid
        self._next_msgid += 1
        request = [0, msgid, method, list(params)]
        self.sock.sendall(msgpack.packb(request, use_bin_type=True))

        self.sock.settimeout(timeout)
        while True:
            msg = self._read_one_message()
            if isinstance(msg, list) and len(msg) == 4 and msg[0] == 1 and msg[1] == msgid:
                _, _, error, result = msg
                if error is not None:
                    raise RuntimeError(f"RPC error calling '{method}': {error}")
                return result

    def close(self):
        self.sock.close()


def parse_readings_csv(csv_line: str) -> dict:
    """Turns 'millis,reactorT,heaterT,coolerT,pH,lux,conductivity' into the
    JSON telemetry shape from section 3.2 of the plan. 'NA' fields become
    null rather than being dropped, so the schema stays consistent."""
    parts = csv_line.split(",")
    if len(parts) != 7:
        raise ValueError(f"unexpected get_readings() format: {csv_line!r}")

    def f(v):
        return None if v == "NA" else float(v)

    return {
        "kind": "telemetry",
        "timestamp_arduino": int(float(parts[0])),
        "reactor_T_C": f(parts[1]),
        "heater_T_C": f(parts[2]),
        "cooler_T_C": f(parts[3]),
        "pH": f(parts[4]),
        "lux": f(parts[5]),
        "conductivity": f(parts[6]),
    }


def handle_backend_command(bridge: RouterBridgeClient, data: dict) -> None:
    command = data.get("command")
    try:
        if command == "START_RUN":
            bridge.call("run")
        elif command == "STOP":
            bridge.call("stop")
        elif command == "PH_REMOVED":
            bridge.call("ph_meter_removed")
        elif command == "SET_TEMPERATURE":
            bridge.call("set_temperature", float(data["value"]))
        elif command == "SET_PH":
            bridge.call("set_ph", float(data["value"]))
        else:
            print(f"[WARN] unknown command from backend: {data}")
    except Exception as e:
        print(f"[ERROR] failed to relay command {data}: {e}")


async def listen_for_commands(ws, bridge: RouterBridgeClient) -> None:
    async for raw in ws:
        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            print(f"[WARN] non-JSON message from backend: {raw!r}")
            continue
        handle_backend_command(bridge, data)


async def poll_and_send(ws, bridge: RouterBridgeClient) -> None:
    while True:
        try:
            readings_csv = bridge.call("get_readings")
            telemetry = parse_readings_csv(readings_csv)
            await ws.send(json.dumps(telemetry))

            events = bridge.call("get_status_events")
            if events:
                for event in events.split(";"):
                    parts = event.split(",", 1)
                    message = parts[0]
                    value = parts[1] if len(parts) > 1 else None
                    await ws.send(json.dumps({"kind": "status", "message": message, "value": value}))
        except Exception as e:
            print(f"[ERROR] bridge poll failed: {e}")

        await asyncio.sleep(POLL_INTERVAL_SEC)


async def run_once(bridge: RouterBridgeClient) -> None:
    """One connection lifecycle: connect, run both loops until either
    fails or the connection drops, then return so the caller can retry."""
    async with websockets.connect(BACKEND_WS_URL) as ws:
        print(f"[INFO] connected to backend at {BACKEND_WS_URL}")
        poll_task = asyncio.create_task(poll_and_send(ws, bridge))
        listen_task = asyncio.create_task(listen_for_commands(ws, bridge))
        done, pending = await asyncio.wait(
            [poll_task, listen_task], return_when=asyncio.FIRST_COMPLETED
        )
        for task in pending:
            task.cancel()
        for task in done:
            exc = task.exception()
            if exc:
                raise exc


async def main() -> None:
    bridge = RouterBridgeClient()
    print(f"[INFO] connected to arduino-router at {ROUTER_SOCKET_PATH}")

    # Phase 1 resilience requirement: keep retrying the backend
    # connection indefinitely instead of crashing if it's unreachable
    # or restarts.
    while True:
        try:
            await run_once(bridge)
        except (websockets.exceptions.ConnectionClosed, OSError, ConnectionError) as e:
            print(f"[WARN] backend connection lost ({e}); retrying in {RECONNECT_DELAY_SEC}s")
        except Exception as e:
            print(f"[ERROR] unexpected error ({e}); retrying in {RECONNECT_DELAY_SEC}s")
        await asyncio.sleep(RECONNECT_DELAY_SEC)


if __name__ == "__main__":
    asyncio.run(main())
