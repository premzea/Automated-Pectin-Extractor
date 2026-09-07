import React, { useState, useEffect, useRef } from 'react';
import { Timer, Activity, ShieldAlert, Check, AlertTriangle, FastForward, Sliders } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import ColorimeterSoftSensorWidget from './ColorimeterSoftSensorWidget';

export default function ActiveRunScreen({ runConfig, onFinishRun, onCancelRun }) {
  const [elapsedSeconds, setElapsedSeconds] = useState(() => {
    if (runConfig.startTime) {
      const start = new Date(runConfig.startTime);
      const now = new Date();
      return Math.max(0, Math.floor((now - start) / 1000));
    }
    return 0;
  });

  // Simulated reaction time (minutes) — tracks ODE time, reflecting time warp
  const [simElapsedMins, setSimElapsedMins] = useState(0);

  // Real-time chart data
  const [chartData, setChartData] = useState([]);
  const dataBufferRef = useRef([]);
  const totalPointsRef = useRef(0); // To throttle state updates

  // Latest reading for the table
  const [latestReading, setLatestReading] = useState(null);

  const [aliquots, setAliquots] = useState([]);
  const [isBackendConnected, setIsBackendConnected] = useState(false);

  // Digital Twin Sliders
  const [simParams, setSimParams] = useState({
    temperature_noise: 0.1,
    ph_noise: 0.05,
    temperature_bias: 0.0,
    ph_bias: 0.0,
    scenario: 'Perfect Conditions'
  });

  const [showPhRemovalModal, setShowPhRemovalModal] = useState(false);
  const [phRemovedConfirmed, setPhRemovedConfirmed] = useState(false);

  // Format real elapsed seconds as HH:MM:SS
  const formatTime = (totalSecs) => {
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  // Format simulated reaction time (minutes) as HH:MM:SS
  const formatSimTime = (totalMins) => {
    const hrs = Math.floor(totalMins / 60);
    const mins = Math.floor(totalMins % 60);
    const secs = Math.floor((totalMins * 60) % 60);
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const updateSimParams = async (newParams) => {
    setSimParams(newParams);
    try {
      await fetch('http://127.0.0.1:5000/api/sim/parameters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({...newParams, device_id: runConfig.deviceId})
      });
    } catch (e) {
      console.error("Failed to update sim params", e);
    }
  };

  const handleTakeAliquot = async () => {
    try {
      const tAliquotMin = runConfig.isSimulated ? simElapsedMins : elapsedSeconds / 60;
      const response = await fetch('http://127.0.0.1:5000/api/run/aliquot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          run_id: runConfig.runName,
          t_aliquot_min: tAliquotMin,
          is_simulated: runConfig.isSimulated
        })
      });
      if (response.ok) {
        const data = await response.json();
        const timeDisplay = runConfig.isSimulated ? formatSimTime(simElapsedMins) : formatTime(elapsedSeconds);
        setAliquots(prev => [...prev, { ...data, time: timeDisplay }]);
      }
    } catch (error) {
      console.error("Aliquot error", error);
    }
  };

  // Timer
  useEffect(() => {
    const timerInterval = setInterval(() => setElapsedSeconds(prev => prev + 1), 1000);
    return () => clearInterval(timerInterval);
  }, []);

  // Pre-load historical readings when resuming a run so chart isn't blank
  useEffect(() => {
    const loadHistory = async () => {
      try {
        const res = await fetch(`http://127.0.0.1:5000/api/runs/${runConfig.runName}/readings?is_simulated=${runConfig.isSimulated}`);
        if (res.ok) {
          const data = await res.json();
          if (data.length > 0) {
            const startTs = new Date(data[0].timestamp_utc).getTime();
            const mapped = data.map(d => {
              let t_min = (new Date(d.timestamp_utc).getTime() - startTs) / 60000;
              if (runConfig.isSimulated && d.timestamp_arduino !== undefined && d.timestamp_arduino !== null) {
                t_min = d.timestamp_arduino / 60000;
              }
              return {
                time: t_min.toFixed(1) + ' min',
                measured_temp: d.reactor_T_C,
                measured_ph: d.pH,
                true_temp: d.reactor_T_C,
                true_ph: d.pH,
                p_matrix: d.p_matrix ?? null,
                p_sol: d.p_sol ?? null,
                p_low_mw: d.p_low_mw ?? null,
                p_loss: d.p_loss ?? null,
              };
            });
            dataBufferRef.current = mapped;
            setChartData(mapped);
            setLatestReading(mapped[mapped.length - 1]);
            if (runConfig.isSimulated && data[data.length - 1].timestamp_arduino !== undefined) {
              setSimElapsedMins(data[data.length - 1].timestamp_arduino / 60000);
            }
          }
        }
      } catch (e) {
        console.error("Failed to pre-load history", e);
      }
    };
    if (runConfig.runName) loadHistory();
  }, [runConfig.runName]);

  // WebSocket Connection & Throttling
  useEffect(() => {
    const ws = new WebSocket('ws://127.0.0.1:5000/ws/frontend');
    
    ws.onopen = () => setIsBackendConnected(true);
    ws.onclose = () => setIsBackendConnected(false);
    
    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.kind === 'telemetry') {
            // Use simulated reaction time from the ODE (reflects time warp)
            // Falls back to wall-clock for real hardware (no sim_time_min)
            const simMin = data.sim_time_min ?? null;
            const timeLabel = simMin !== null
              ? simMin.toFixed(1) + ' min'
              : (Date.now() - (runConfig.startTime ? new Date(runConfig.startTime).getTime() : Date.now())) / 60000 + ' min';

            if (simMin !== null) setSimElapsedMins(simMin);

            const pt = {
              time: timeLabel,
              measured_temp: data.reactor_T_C,
              measured_ph: data.pH,
              true_temp: data.true?.temperature,
              true_ph: data.true?.pH,
              p_matrix: data.true?.p_matrix,
              p_sol: data.true?.p_sol,
              p_low_mw: data.true?.p_low_mw,
              p_loss: data.true?.p_loss
            };
            dataBufferRef.current.push(pt);
            totalPointsRef.current += 1;
            
            // Keep buffer reasonable (150 points max for smooth SVG DOM performance)
            if (dataBufferRef.current.length > 150) {
              dataBufferRef.current = dataBufferRef.current.slice(-150);
            }
        }
      } catch (e) {}
    };

    // Throttle rendering to 1Hz (1000ms) for smooth browser responsiveness
    const renderInterval = setInterval(() => {
      if (dataBufferRef.current.length > 0) {
        setChartData([...dataBufferRef.current]);
        setLatestReading(dataBufferRef.current[dataBufferRef.current.length - 1]);
      }
    }, 1000); // 1Hz

    return () => {
      ws.close();
      clearInterval(renderInterval);
    };
  }, []);

  
  // Sync initial sim params to backend once connected
  useEffect(() => {
    if (isBackendConnected && runConfig.isSimulated) {
      updateSimParams(simParams);
    }
  }, [isBackendConnected]);

  const targetTimeMin = Number(runConfig.time) || 60;
  const currentElapsedMin = runConfig.isSimulated ? simElapsedMins : elapsedSeconds / 60;
  const progressPercent = Math.min(100, Math.max(0, (currentElapsedMin / targetTimeMin) * 100));
  const isTargetReached = currentElapsedMin >= targetTimeMin;
  const hasAutoStoppedRef = useRef(false);

  // Auto-stop when target time reached (if enabled in run config)
  useEffect(() => {
    if (runConfig.autoStop !== false && isTargetReached && !hasAutoStoppedRef.current) {
      hasAutoStoppedRef.current = true;
      onFinishRun();
    }
  }, [isTargetReached, runConfig.autoStop, onFinishRun]);

  return (
    <div className="flex-1 max-w-7xl w-full mx-auto p-6 space-y-6 flex flex-col relative">
      <div className="glass-card p-4 rounded-2xl border border-slate-800 flex flex-col gap-3 shadow-lg">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-orange-500/10 border border-orange-500/30 text-orange-400 flex items-center justify-center">
              <Timer className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                  {runConfig.isSimulated ? "Reaction Time" : "Elapsed Time"}
                </span>
                <span className="text-[11px] font-mono text-slate-500">
                  / Target {targetTimeMin} min
                </span>
                {isTargetReached && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded font-mono font-bold animate-pulse">
                    <Check className="w-3 h-3" /> Target Reached
                  </span>
                )}
                {runConfig.autoStop !== false && (
                  <span className="text-[10px] text-orange-400/80 bg-orange-500/10 border border-orange-500/20 px-1.5 py-0.5 rounded font-mono">
                    Auto-Stop Active
                  </span>
                )}
              </div>
              <div className="text-2xl font-bold font-mono text-white tracking-wider flex items-baseline gap-2">
                <span>{runConfig.isSimulated ? formatSimTime(simElapsedMins) : formatTime(elapsedSeconds)}</span>
                <span className="text-xs text-slate-400 font-normal font-sans">
                  ({currentElapsedMin.toFixed(1)} / {targetTimeMin.toFixed(0)} min — {progressPercent.toFixed(0)}%)
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 ml-auto">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-mono">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              Active Batch: {runConfig.runName}
            </span>
            <button onClick={handleTakeAliquot} className="px-5 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-600 text-white font-bold text-xs shadow-lg shadow-blue-500/20 cursor-pointer">
              Take Aliquot (OED)
            </button>
            <button onClick={onFinishRun} className="px-5 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white font-bold text-xs shadow-lg shadow-red-500/20 cursor-pointer">
              Stop Run
            </button>
          </div>
        </div>

        {/* Target Time Progress Bar */}
        <div className="w-full bg-slate-900 rounded-full h-1.5 overflow-hidden border border-slate-800">
          <div 
            className={`h-full transition-all duration-500 ${
              isTargetReached 
                ? 'bg-gradient-to-r from-emerald-500 to-teal-400' 
                : 'bg-gradient-to-r from-orange-500 to-amber-400'
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Setpoints Header Pills */}
        <div className="flex items-center gap-2 flex-wrap pt-1 text-xs font-mono">
          <span className="bg-slate-900/80 px-2.5 py-1 rounded-lg border border-slate-800 text-slate-300">
            Target T: <strong className="text-orange-400">{runConfig.temp || 80}°C</strong>
          </span>
          <span className="bg-slate-900/80 px-2.5 py-1 rounded-lg border border-slate-800 text-slate-300">
            Target pH: <strong className="text-purple-400">{runConfig.ph || 2.0}</strong>
          </span>
          <span className="bg-slate-900/80 px-2.5 py-1 rounded-lg border border-slate-800 text-slate-300">
            Particle Size (d50): <strong className="text-blue-400">{runConfig.d50_um || 300} µm</strong>
          </span>
          {runConfig.peakYieldTime && (
            <span className="bg-slate-900/80 px-2.5 py-1 rounded-lg border border-slate-800 text-slate-300">
              Optimal Yield Time: <strong className="text-emerald-400">{runConfig.peakYieldTime} min</strong>
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-12 gap-6">
        {/* Main Charts - 8 Cols */}
        <div className="col-span-12 lg:col-span-8 space-y-6">
          <div className="glass-card p-6 rounded-2xl border border-slate-800 space-y-4">
             <div className="flex items-center gap-3">
              <Activity className="w-5 h-5 text-orange-400 animate-spin-slow" />
              <h3 className="text-lg font-bold text-white">Digital Twin Telemetry</h3>
              <span className="text-xs text-slate-400 ml-auto">{isBackendConnected ? "WS: Connected" : "WS: Disconnected"}</span>
            </div>
            
            <div className="flex items-center gap-2 mt-4">
              <span className="text-xs font-mono text-slate-400 uppercase tracking-wider">Observable Variables (Sensors)</span>
              <div className="h-px bg-slate-800 flex-1"></div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                  <XAxis dataKey="time" stroke="#94a3b8" />
                  <YAxis domain={['auto', 'auto']} stroke="#94a3b8" />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: '8px' }}
                    itemStyle={{ fontFamily: 'monospace' }}
                    formatter={(val) => (typeof val === 'number' ? val.toFixed(4) : val)}
                  />
                  <Legend />
                  <Line type="linear" dataKey="measured_temp" stroke="#f97316" strokeWidth={2} name="Measured T (°C)" dot={false} isAnimationActive={false} />
                  <Line type="linear" dataKey="true_temp" stroke="#22d3ee" strokeDasharray="5 5" strokeWidth={2} name="True T (°C)" dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="h-64 w-full mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                  <XAxis dataKey="time" stroke="#94a3b8" />
                  <YAxis domain={['auto', 'auto']} stroke="#94a3b8" />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: '8px' }}
                    itemStyle={{ fontFamily: 'monospace' }}
                    formatter={(val) => (typeof val === 'number' ? val.toFixed(4) : val)}
                  />
                  <Legend />
                  <Line type="linear" dataKey="measured_ph" stroke="#8b5cf6" strokeWidth={2} name="Measured pH" dot={false} isAnimationActive={false} />
                  <Line type="linear" dataKey="true_ph" stroke="#22d3ee" strokeDasharray="5 5" strokeWidth={2} name="True pH" dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            
            {runConfig.isSimulated && (
              <>
                <div className="flex items-center gap-2 mt-8">
                  <span className="text-xs font-mono text-blue-400 uppercase tracking-wider">Latent Variables (Mechanistic Model)</span>
                  <div className="h-px bg-slate-800 flex-1"></div>
                </div>
                
                <div className="h-64 w-full mt-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                      <XAxis dataKey="time" stroke="#94a3b8" />
                      <YAxis domain={['auto', 'auto']} stroke="#94a3b8" />
                      <Tooltip 
                        contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: '8px' }}
                        itemStyle={{ fontFamily: 'monospace' }}
                        formatter={(val) => (typeof val === 'number' ? val.toFixed(4) : val)}
                      />
                      <Legend />
                      <Line type="linear" dataKey="p_matrix" stroke="#64748b" strokeWidth={2} name="P_matrix" dot={false} isAnimationActive={false} />
                      <Line type="linear" dataKey="p_sol" stroke="#22c55e" strokeWidth={2} name="P_sol (Product)" dot={false} isAnimationActive={false} />
                      <Line type="linear" dataKey="p_low_mw" stroke="#eab308" strokeWidth={2} name="P_lowMW (Degraded)" dot={false} isAnimationActive={false} />
                      <Line type="linear" dataKey="p_loss" stroke="#ef4444" strokeWidth={2} name="P_loss" dot={false} isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}
          </div>

          <div className="glass-card p-6 rounded-2xl border border-slate-800">
             <h3 className="text-lg font-bold text-white mb-4">Aliquots Taken</h3>
             <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800">
                    <th className="py-2 px-4">Sample ID</th>
                    <th className="py-2 px-4">Time</th>
                    <th className="py-2 px-4">pH</th>
                    <th className="py-2 px-4">Temp (°C)</th>
                  </tr>
                </thead>
                <tbody>
                  {aliquots.map((row, idx) => (
                    <tr key={idx} className="text-slate-300">
                      <td className="py-2 px-4 text-blue-400">{row.sample_id}</td>
                      <td className="py-2 px-4">{row.time}</td>
                      <td className="py-2 px-4">{row.pH || row.ph}</td>
                      <td className="py-2 px-4">{row.T || row.temp}</td>
                    </tr>
                  ))}
                </tbody>
             </table>
          </div>

          {/* At-Line Colorimetric Soft-Sensor Widget (Phase 1 Analytical Backbone) */}
          <ColorimeterSoftSensorWidget 
            runId={runConfig.runName} 
            isSimulated={runConfig.isSimulated} 
          />
        </div>

        {/* Sidebar Controls - 4 Cols */}
        <div className="col-span-12 lg:col-span-4 space-y-6">
          
          {runConfig.isSimulated && (
            <div className="glass-card p-6 rounded-2xl border border-blue-500/30 space-y-5 bg-blue-900/10">
              <div className="flex items-center gap-2">
                <Sliders className="w-5 h-5 text-blue-400" />
                <h3 className="text-lg font-bold text-blue-100">Digital Twin Panel</h3>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="text-xs text-slate-400 mb-1 block">Bad Day Scenario</label>
                  <select 
                    className="w-full bg-slate-900 border border-slate-700 text-white rounded-lg p-2 text-sm"
                    value={simParams.scenario}
                    onChange={(e) => updateSimParams({...simParams, scenario: e.target.value})}
                  >
                    <option value="Perfect Conditions">Perfect Conditions</option>
                    <option value="Thermocouple Drift">Thermocouple Drift</option>
                    <option value="Probe Degradation">pH Probe Degradation</option>
                    <option value="Heater Lag">Heater Lag</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs text-slate-400 flex justify-between">
                    <span>Temp Noise (σ)</span>
                    <span className="text-orange-400">{simParams.temperature_noise}</span>
                  </label>
                  <input type="range" min="0" max="5" step="0.1" 
                    value={simParams.temperature_noise} 
                    onChange={(e) => updateSimParams({...simParams, temperature_noise: parseFloat(e.target.value)})}
                    className="w-full accent-orange-500" />
                </div>

                <div>
                  <label className="text-xs text-slate-400 flex justify-between">
                    <span>Temp Bias (°C)</span>
                    <span className="text-orange-400">{simParams.temperature_bias}</span>
                  </label>
                  <input type="range" min="-5" max="5" step="0.1" 
                    value={simParams.temperature_bias} 
                    onChange={(e) => updateSimParams({...simParams, temperature_bias: parseFloat(e.target.value)})}
                    className="w-full accent-orange-500" />
                </div>

                <div>
                  <label className="text-xs text-slate-400 flex justify-between">
                    <span>pH Noise (σ)</span>
                    <span className="text-purple-400">{simParams.ph_noise}</span>
                  </label>
                  <input type="range" min="0" max="0.5" step="0.01" 
                    value={simParams.ph_noise} 
                    onChange={(e) => updateSimParams({...simParams, ph_noise: parseFloat(e.target.value)})}
                    className="w-full accent-purple-500" />
                </div>

                <div>
                  <label className="text-xs text-slate-400 flex justify-between">
                    <span>pH Bias</span>
                    <span className="text-purple-400">{simParams.ph_bias}</span>
                  </label>
                  <input type="range" min="-1.5" max="1.5" step="0.05" 
                    value={simParams.ph_bias} 
                    onChange={(e) => updateSimParams({...simParams, ph_bias: parseFloat(e.target.value)})}
                    className="w-full accent-purple-500" />
                </div>
              </div>
            </div>
          )}

          {latestReading && (
            <div className="glass-card p-6 rounded-2xl border border-slate-800">
               <h3 className="text-sm font-bold text-slate-400 mb-4 uppercase tracking-wider">Latest Measured</h3>
               <div className="space-y-3 font-mono text-xl text-white">
                 <div className="flex justify-between border-b border-slate-800 pb-2">
                   <span>Temp</span>
                   <span className="text-orange-400">{latestReading.measured_temp.toFixed(2)} °C</span>
                 </div>
                 <div className="flex justify-between pb-2">
                   <span>pH</span>
                   <span className="text-purple-400">{latestReading.measured_ph.toFixed(2)}</span>
                 </div>
               </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
