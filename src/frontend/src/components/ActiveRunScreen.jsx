import React, { useState, useEffect } from 'react';
import { Timer, AlertOctagon, Activity, ShieldAlert, Check, AlertTriangle, FastForward, Server } from 'lucide-react';
import { generateNextSensorReading } from '../test/mockData';

export default function ActiveRunScreen({ runConfig, onFinishRun, onCancelRun }) {
  // Timer state
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  
  // Sensor stream table state (holds latest 5 readings)
  const [sensorReadings, setSensorReadings] = useState([]);
  const [liveYield, setLiveYield] = useState(runConfig.estYield || 11.5);
  const [isBackendConnected, setIsBackendConnected] = useState(false);

  // Intercept Modal States
  const [showPhRemovalModal, setShowPhRemovalModal] = useState(false);
  const [phRemovedConfirmed, setPhRemovedConfirmed] = useState(false);
  
  // Stop Run Countdown State
  const [isStoppingRun, setIsStoppingRun] = useState(false);
  const [stopCountdown, setStopCountdown] = useState(120); // 2 minutes (120 seconds)

  // Format seconds to HH:MM:SS
  const formatTime = (totalSecs) => {
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  // Main run timer & sensor streaming loop
  useEffect(() => {
    if (isStoppingRun) return;

    const timerInterval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    const fetchSensorSnapshot = async () => {
      const mins = Math.floor(elapsedSeconds / 60);
      const secs = elapsedSeconds % 60;
      const timeStr = `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

      let snapshot = null;

      try {
        const response = await fetch('http://127.0.0.1:5000/api/reactor-data', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pH: runConfig.ph,
            T: runConfig.temp,
            ET: runConfig.time,
            LSR: runConfig.lsr
          })
        });

        if (response.ok) {
          const data = await response.json();
          if (data && data.sensors) {
            setIsBackendConnected(true);
            if (data.predicted_yield !== undefined) {
              setLiveYield(data.predicted_yield);
            }
            snapshot = {
              time: timeStr,
              ph: data.sensors.pH ?? runConfig.ph,
              temp: data.sensors.temperature ?? runConfig.temp,
              conductimeter: data.sensors.conductivity,
              turbidity: data.sensors.turbidity
            };
          }
        }
      } catch (error) {
        setIsBackendConnected(false);
      }

      if (!snapshot) {
        snapshot = generateNextSensorReading(runConfig, elapsedSeconds);
      }

      setSensorReadings((prev) => [snapshot, ...prev].slice(0, 5));
    };

    fetchSensorSnapshot();
    const sensorInterval = setInterval(fetchSensorSnapshot, 2000);

    return () => {
      clearInterval(timerInterval);
      clearInterval(sensorInterval);
    };
  }, [elapsedSeconds, isStoppingRun, runConfig]);

  // Mock trigger for pH meter removal alert after 4 seconds
  useEffect(() => {
    if (!phRemovedConfirmed && elapsedSeconds === 4) {
      setShowPhRemovalModal(true);
    }
  }, [elapsedSeconds, phRemovedConfirmed]);

  // Stop run 2-minute countdown timer logic
  useEffect(() => {
    if (!isStoppingRun) return;

    if (stopCountdown <= 0) {
      onFinishRun(); // Redirect to main screen upon timer completion
      return;
    }

    const countdownInterval = setInterval(() => {
      setStopCountdown((prev) => prev - 1);
    }, 1000);

    return () => clearInterval(countdownInterval);
  }, [isStoppingRun, stopCountdown, onFinishRun]);

  const handleStopRunClick = () => {
    setIsStoppingRun(true);
  };

  return (
    <div className="flex-1 max-w-6xl w-full mx-auto p-6 space-y-6 flex flex-col justify-between relative">
      
      {/* Top Header Controls: Active Timer (Top Left) & Stop Run (Top Right) */}
      <div className="glass-card p-4 rounded-2xl border border-slate-800 flex items-center justify-between shadow-lg">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-500/10 border border-orange-500/30 text-orange-400 flex items-center justify-center">
            <Timer className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Elapsed Time</span>
            <div className="text-2xl font-bold font-mono text-white tracking-wider">
              {formatTime(elapsedSeconds)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-mono">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            Active Batch: {runConfig.runName}
          </span>

          <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono border ${
            isBackendConnected 
              ? 'bg-blue-500/10 border-blue-500/30 text-blue-400'
              : 'bg-slate-800 border-slate-700 text-slate-400'
          }`}>
            <Server className="w-3.5 h-3.5" />
            <span>{isBackendConnected ? 'Python API Connected' : 'Local Standalone Mode'}</span>
          </span>
        </div>

        {/* Top Right Stop Run Button */}
        <button
          onClick={handleStopRunClick}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600/90 hover:bg-red-600 text-white font-bold text-sm border border-red-500 shadow-lg shadow-red-600/20 hover:scale-102 active:scale-95 transition-all cursor-pointer"
        >
          <AlertOctagon className="w-4 h-4" />
          <span>Stop Run</span>
        </button>
      </div>

      {/* Row 1: Estimated Values Summary Card (Peel Mass in 1st Column) */}
      <div className="glass-card p-5 rounded-2xl border border-slate-800 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <h3 className="text-sm font-semibold text-slate-300">Target Parameters (Estimated Values)</h3>
          <span className="text-xs text-purple-300 font-mono">
            Projected Yield: <strong className="text-purple-400 text-sm">{liveYield}%</strong> | LSR = 1:{runConfig.lsr}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead>
              <tr className="text-orange-400 border-b border-slate-800">
                <th className="py-2 px-3 font-bold bg-orange-500/10 rounded-l-lg">Peel Mass</th>
                <th className="py-2 px-3">Extraction Time</th>
                <th className="py-2 px-3 text-purple-300">Peak Yield Time</th>
                <th className="py-2 px-3">Target pH</th>
                <th className="py-2 px-3">Temperature</th>
                <th className="py-2 px-3">LSR</th>
                <th className="py-2 px-3">Fruit Ripeness</th>
                <th className="py-2 px-3 bg-slate-900/50 rounded-r-lg">Water Load</th>
              </tr>
            </thead>
            <tbody>
              <tr className="text-white border-b border-slate-800/40">
                <td className="py-3 px-3 font-bold text-orange-300 text-sm bg-orange-500/5">
                  {runConfig.peelMass} g
                </td>
                <td className="py-3 px-3">{runConfig.time} min</td>
                <td className="py-3 px-3 text-purple-300 font-bold">{runConfig.peakYieldTime || Math.round(runConfig.time * 0.85)} min</td>
                <td className="py-3 px-3">{runConfig.ph}</td>
                <td className="py-3 px-3">{runConfig.temp} °C</td>
                <td className="py-3 px-3">1:{runConfig.lsr}</td>
                <td className="py-3 px-3">{runConfig.ripeness}</td>
                <td className="py-3 px-3 text-blue-300 font-bold bg-slate-900/50">{runConfig.waterAmount} mL</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Row 2: Live Sensor Readings Title & Streaming Table */}
      <div className="glass-card p-6 rounded-2xl border border-slate-800 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Activity className="w-5 h-5 text-orange-400 animate-spin-slow" />
            <h3 className="text-lg font-bold text-white tracking-tight">Sensor Readings</h3>
          </div>
          <span className="text-xs text-slate-400 font-mono bg-slate-900 px-3 py-1 rounded-full border border-slate-800">
            {isBackendConnected ? 'Live Python 2s Telemetry Stream' : 'Streaming Simulated Telemetry (Latest 5)'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead>
              <tr className="text-slate-400 border-b border-slate-800 bg-slate-900/60">
                <th className="py-2.5 px-4 rounded-l-lg">Time</th>
                <th className="py-2.5 px-4">pH</th>
                <th className="py-2.5 px-4">Temperature (°C)</th>
                <th className="py-2.5 px-4">Conductimeter (µS/cm)</th>
                <th className="py-2.5 px-4 rounded-r-lg">Turbidity (NTU)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {sensorReadings.length === 0 ? (
                <tr>
                  <td colSpan="5" className="py-6 text-center text-slate-500">
                    Initializing sensor connection...
                  </td>
                </tr>
              ) : (
                sensorReadings.map((row, idx) => (
                  <tr
                    key={idx}
                    className={`transition-colors ${
                      idx === 0 ? 'bg-orange-500/10 text-white font-bold' : 'text-slate-300'
                    }`}
                  >
                    <td className="py-3 px-4 font-semibold text-orange-400">{row.time}</td>
                    <td className="py-3 px-4">{row.ph}</td>
                    <td className="py-3 px-4">{row.temp} °C</td>
                    <td className="py-3 px-4">{row.conductimeter} µS/cm</td>
                    <td className="py-3 px-4">{row.turbidity} NTU</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* pH Meter Removal Intercept Modal */}
      {showPhRemovalModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="glass-panel max-w-md w-full rounded-3xl p-6 border border-amber-500/40 shadow-2xl space-y-6 animate-in zoom-in-95">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="space-y-2">
              <h3 className="text-xl font-bold text-white">pH Meter Removal Required</h3>
              <p className="text-amber-200 text-sm p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                Please remove the pH meter from the reactor to avoid acid degradation.
              </p>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={onCancelRun}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
              >
                Cancel Run
              </button>
              <button
                onClick={() => {
                  setShowPhRemovalModal(false);
                  setPhRemovedConfirmed(true);
                }}
                className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-amber-500/20"
              >
                <Check className="w-4 h-4" />
                <span>pH Meter Removed</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stop Run Sequence Full-Screen Notification State */}
      {isStoppingRun && (
        <div className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-xl flex items-center justify-center p-6 text-center">
          <div className="max-w-md w-full space-y-8 animate-in fade-in">
            <div className="w-20 h-20 mx-auto rounded-3xl bg-red-500/10 border border-red-500/30 text-red-500 flex items-center justify-center">
              <ShieldAlert className="w-10 h-10 animate-bounce" />
            </div>

            <div className="space-y-3">
              <h2 className="text-3xl font-extrabold text-white">Stopping Run... Please wait.</h2>
              <p className="text-slate-400 text-sm">
                Cooling system down and preparing batch safe shutdown sequence.
              </p>
            </div>

            {/* 2-minute Countdown Display */}
            <div className="p-6 rounded-3xl bg-slate-900 border border-slate-800 space-y-2">
              <span className="text-xs uppercase font-mono text-slate-400">Cooldown Remaining</span>
              <div className="text-5xl font-mono font-extrabold text-red-400">
                {formatTime(stopCountdown)}
              </div>
            </div>

            {/* Testing skip button convenience */}
            <button
              onClick={() => onFinishRun()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white text-xs font-mono transition-colors"
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>Skip Countdown (Test Mode)</span>
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
