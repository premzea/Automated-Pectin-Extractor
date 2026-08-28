
## Simulation Mode Digital Twin (Deferred)

- **Hardware-in-the-Loop Emulation (Virtual Serial Port)**: 
  - *Why*: Currently `mock_arduino.py` skips the C++ Arduino code entirely by speaking WebSocket to the backend. HIL would let the actual `pectin_extractor_ws.ino` code run against simulated physics. 
  - *Context*: Requires setting up a virtual serial port (`pty` on Linux) that the python backend talks to, while the C++ code reads/writes from it.

- **Historical Trace Replay**: 
  - *Why*: Allows loading a past physical run and feeding its actuator commands into the digital twin to see what the physics model *predicts* should have happened vs what actually happened (Ultimate validation of Framework 2.0).
  - *Context*: Requires syncing historical DB timestamps with the simulator clock and a UI to select past runs.

- **Custom Physics Formula Editor in UI**: 
  - *Why*: Let researchers type custom ODEs directly into the React UI instead of hardcoding the Arrhenius equation in python.
  - *Context*: Requires parsing math strings into Python safely (e.g., using `sympy`).
EOF
