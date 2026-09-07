import React, { useState, useEffect } from 'react';
import { AlertTriangle, Droplets, CheckCircle, Scale, Tag, Sliders, X, Sparkles, Radio, Zap } from 'lucide-react';
import { getDSDOptimizedValues } from '../test/mockData';

export default function RunConfigScreen({ mode, onStartRun, initialConfig }) {
  // Step 3A & 3B state
  const [track, setTrack] = useState(initialConfig?.track ?? 'TRACK_A'); // TRACK_A (Jacketed Stirred) vs TRACK_B (UAE)
  const [moistureFraction, setMoistureFraction] = useState(initialConfig?.moistureFraction ?? 0.84);
  const [pAcousticW, setPAcousticW] = useState(initialConfig?.pAcousticW ?? 80);
  const [fUsKhz, setFUsKhz] = useState(initialConfig?.fUsKhz ?? 40);
  const [peelMass, setPeelMass] = useState(initialConfig?.peelMass ?? 40);
  const [peelError, setPeelError] = useState('');
  const [runName, setRunName] = useState(
    initialConfig?.runName ?? `Batch-${new Date().toISOString().slice(0, 10)}-${Math.floor(Math.random() * 90 + 10)}`
  );
  const [isSimulated, setIsSimulated] = useState(initialConfig?.isSimulated ?? true);

  // Parameter State
  const [ripeness, setRipeness] = useState(3); // 1-5 scale (3 = Midpoint)
  const [time, setTime] = useState(initialConfig?.time ?? 60);
  const [peakYieldTime, setPeakYieldTime] = useState(initialConfig?.peakYieldTime ?? 52);
  const [ph, setPh] = useState(initialConfig?.ph ?? 2.2);
  const [temp, setTemp] = useState(initialConfig?.temp ?? 85);
  const [lsr, setLsr] = useState(initialConfig?.lsr ?? 15);
  const [d50Um, setD50Um] = useState(initialConfig?.d50_um ?? 300);
  const [estYield, setEstYield] = useState(initialConfig?.estYield ?? 11.5);
  const [estQuality, setEstQuality] = useState(initialConfig?.estQuality ?? 'High Grade (DE 68%)');
  const [autoStop, setAutoStop] = useState(initialConfig?.autoStop ?? true);

  // Dynamic Citric Acid Requirement (Thermodynamic Ka1 equilibrium)
  const calculateCitricRequired = (targetPh, peelMassG, lsrVal) => {
    const phVal = Math.max(1.2, Math.min(6.0, parseFloat(targetPh) || 2.2));
    const hPlus = Math.pow(10, -phVal);
    const ka1 = 7.4e-4;
    const cMolar = hPlus * (1.0 + (hPlus / ka1)); // mol/L
    const cGPerL = cMolar * 192.12; // g/L
    const waterVolL = ((parseFloat(peelMassG) || 40) * (parseFloat(lsrVal) || 15)) / 1000.0;
    const totalAcidG = cGPerL * waterVolL;
    return {
      cMolar: parseFloat(cMolar.toFixed(4)),
      cGPerL: parseFloat(cGPerL.toFixed(2)),
      totalAcidG: parseFloat(totalAcidG.toFixed(2)),
      waterVolMl: Math.round(waterVolL * 1000)
    };
  };

  const currentCitric = calculateCitricRequired(ph, peelMass, lsr);

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [calculatedWater, setCalculatedWater] = useState(0);
  const [calculatedAcid, setCalculatedAcid] = useState(0);

  // Update read-only params if in Optimized mode when ripeness changes
  useEffect(() => {
    if (mode === 'optimized') {
      const opt = getDSDOptimizedValues(ripeness);
      setTime(opt.time);
      setPeakYieldTime(opt.peakYieldTime);
      setPh(opt.ph);
      setTemp(opt.temp);
      setLsr(opt.lsr);
      setEstYield(opt.estYield);
      setEstQuality(opt.estQuality);
    }
  }, [ripeness, mode]);

  // Peel mass validation check
  const handlePeelChange = (val) => {
    const num = parseFloat(val);
    setPeelMass(val);

    if (isNaN(num) || num <= 0) {
      setPeelError('Peel mass must be a positive number.');
    } else if (num > 50) {
      setPeelError('Peel mass cannot be above 50 g.');
    } else {
      setPeelError('');
    }
  };

  // Submit button clicked -> Calculate water & acid trigger modal
  const handleSetAndContinue = () => {
    const numMass = parseFloat(peelMass);
    if (isNaN(numMass) || numMass <= 0 || numMass > 50) {
      setPeelError('Peel mass cannot be above 50 g.');
      return;
    }

    if (!runName.trim()) {
      alert('Please enter a name for your run.');
      return;
    }

    const calc = calculateCitricRequired(ph, numMass, lsr);
    setCalculatedWater(calc.waterVolMl);
    setCalculatedAcid(calc.totalAcidG);
    setShowModal(true);
  };

  const handleConfirmStart = () => {
    const calc = calculateCitricRequired(ph, peelMass, lsr);
    const configData = {
      runName,
      mode,
      track,
      isSimulated,
      peelMass: parseFloat(peelMass),
      moisture_fraction: parseFloat(moistureFraction),
      p_acoustic_w: track === 'TRACK_B' ? parseFloat(pAcousticW) : 0.0,
      f_us_khz: parseFloat(fUsKhz),
      time: Number(time),
      autoStop: Boolean(autoStop),
      peakYieldTime: Number(peakYieldTime || Math.round(Number(time) * 0.85)),
      ph: Number(ph),
      temp: Number(temp),
      lsr: Number(lsr),
      C_citric: calc.cMolar,
      citric_acid_g: calc.totalAcidG,
      citric_g_per_l: calc.cGPerL,
      d50_um: Number(d50Um),
      estYield: Number(estYield),
      estQuality: estQuality,
      ripeness: ripeness === 1 ? 'Unripe (Stage 1)' : ripeness === 2 ? 'Slightly Ripe (Stage 2)' : ripeness === 3 ? 'Ripe (Stage 3)' : ripeness === 4 ? 'Very Ripe (Stage 4)' : 'Overripe (Stage 5)',
      waterAmount: calculatedWater
    };
    setShowModal(false);
    onStartRun(configData);
  };

  return (
    <div className="flex-1 max-w-4xl w-full mx-auto p-6 flex flex-col justify-between">
      <div className="space-y-8">
        
        {/* Title Header */}
        <div className="border-b border-slate-800 pb-4 flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-orange-400">
              {initialConfig?.isFromCampaign ? "Bayesian Optimized Run" : "Manual Setup"}
            </span>
            <h2 className="text-3xl font-bold text-white tracking-tight mt-1">Run Configuration</h2>
          </div>

          <div className="flex flex-col items-end gap-2">
            <div className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs font-mono text-slate-300">
              Mode: <span className="text-orange-400 font-bold capitalize">{initialConfig?.isFromCampaign ? "Campaign Optimized" : "Bayesian Extraction"}</span>
            </div>
            
            {/* Simulation Toggle */}
            <label className="flex items-center gap-2 cursor-pointer group">
              <span className={`text-xs font-bold font-mono transition-colors ${!isSimulated ? 'text-emerald-400' : 'text-slate-500'}`}>Hardware Mode</span>
              <div className="relative">
                <input 
                  type="checkbox" 
                  className="sr-only" 
                  checked={isSimulated}
                  onChange={() => setIsSimulated(!isSimulated)}
                />
                <div className={`block w-10 h-5 rounded-full transition-colors ${isSimulated ? 'bg-orange-500' : 'bg-slate-700'}`}></div>
                <div className={`dot absolute left-1 top-1 bg-white w-3 h-3 rounded-full transition-transform ${isSimulated ? 'transform translate-x-5' : ''}`}></div>
              </div>
              <span className={`text-xs font-bold font-mono transition-colors ${isSimulated ? 'text-orange-400' : 'text-slate-500'}`}>Simulation Mode</span>
            </label>
          </div>
        </div>

        {/* Campaign Optimization Notice Banner */}
        {initialConfig?.isFromCampaign && (
          <div className="bg-purple-950/40 border border-purple-800/60 p-4 rounded-2xl flex items-center justify-between flex-wrap gap-3 shadow-lg shadow-purple-950/30">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-purple-900/50 border border-purple-700/50 text-purple-400">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-purple-200">Pre-loaded from Bayesian MCMC Campaign</h4>
                <p className="text-xs text-slate-300 mt-0.5">{initialConfig.explanation || "Optimal peak-yield recipe loaded directly from parameter posterior distributions."}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono bg-purple-900/60 border border-purple-700/60 px-3 py-1.5 rounded-lg text-purple-300 font-bold">
                Est. Yield: {estYield}% ({estQuality})
              </span>
            </div>
          </div>
        )}

        {/* Common Fresh Feedstock & Extraction Track Selection */}
        <div className="glass-card p-6 rounded-2xl border border-slate-800 space-y-4 bg-slate-900/40">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-3 text-orange-400">
              <Radio className="w-5 h-5" />
              <h3 className="font-semibold text-white">Extraction Track & Fresh Feedstock State</h3>
            </div>
            <span className="text-xs font-mono text-slate-400">Shared Biological Feedstock</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setTrack('TRACK_A')}
              className={`p-4 rounded-xl border text-left transition-all ${
                track === 'TRACK_A'
                  ? 'border-orange-500 bg-orange-950/20 text-white'
                  : 'border-slate-800 bg-slate-950/40 text-slate-400 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-sm text-white">Track A: Jacketed Stirred Reactor</span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-orange-500/20 text-orange-400 font-mono">
                  MECHANISTIC
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Thermal acid hydrolysis with continuous reflux sealing and cohort moments.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setTrack('TRACK_B')}
              className={`p-4 rounded-xl border text-left transition-all ${
                track === 'TRACK_B'
                  ? 'border-cyan-500 bg-cyan-950/20 text-white'
                  : 'border-slate-800 bg-slate-950/40 text-slate-400 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-sm text-white">Track B: UAE & Soft Sensor</span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-400 font-mono">
                  40 kHz CAVITATION
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Ultrasound-assisted acid extraction with at-line 8-channel colorimetric soft sensor.
              </p>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-800/60 text-xs">
            <div>
              <label className="text-slate-400 block mb-1">Fresh Moisture (X_w,0):</label>
              <input
                type="number"
                step="0.01"
                min="0.70"
                max="0.95"
                value={moistureFraction}
                onChange={(e) => setMoistureFraction(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 font-mono text-white"
              />
              <span className="text-[10px] text-slate-500 mt-1 block">Fresh rind batch moisture</span>
            </div>

            {track === 'TRACK_B' && (
              <>
                <div>
                  <label className="text-slate-400 block mb-1">Delivered Acoustic Power (W):</label>
                  <input
                    type="number"
                    step="5"
                    min="0"
                    max="200"
                    value={pAcousticW}
                    onChange={(e) => setPAcousticW(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 font-mono text-cyan-400"
                  />
                  <span className="text-[10px] text-slate-500 mt-1 block">0 W = Matched thermal control</span>
                </div>

                <div>
                  <label className="text-slate-400 block mb-1">US Nominal Frequency (kHz):</label>
                  <input
                    type="number"
                    step="1"
                    min="20"
                    max="100"
                    value={fUsKhz}
                    onChange={(e) => setFUsKhz(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 font-mono text-cyan-400"
                  />
                  <span className="text-[10px] text-slate-500 mt-1 block">Hardware standard: 40 kHz</span>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          
          {/* Step 3A: Peel Mass Input (Strict <= 50g) */}
          <div className="glass-card p-6 rounded-2xl border border-slate-800 space-y-4">
            <div className="flex items-center gap-3 text-orange-400">
              <Scale className="w-5 h-5" />
              <h3 className="font-semibold text-white">1. Peel Mass Input</h3>
            </div>
            
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Enter Raw Peel Mass (Max 50g):
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.1"
                  max="50"
                  min="0.1"
                  value={peelMass}
                  onChange={(e) => handlePeelChange(e.target.value)}
                  className={`w-full bg-slate-900 border rounded-xl px-4 py-3 text-white font-mono text-lg focus:outline-none transition-colors ${
                    peelError ? 'border-red-500 focus:border-red-400' : 'border-slate-700 focus:border-orange-500'
                  }`}
                  placeholder="e.g. 40"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-slate-400 font-semibold">
                  g
                </span>
              </div>
              {peelError && (
                <div className="flex items-center gap-1.5 text-red-400 text-xs mt-2 font-medium">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                  <span>{peelError}</span>
                </div>
              )}
              <p className="text-xs text-slate-500 mt-1">
                Strict limit: Reactor volume accommodates up to 50.0 grams per batch.
              </p>
            </div>
          </div>

          {/* Step 3B: Run Naming */}
          <div className="glass-card p-6 rounded-2xl border border-slate-800 space-y-4">
            <div className="flex items-center gap-3 text-orange-400">
              <Tag className="w-5 h-5" />
              <h3 className="font-semibold text-white">2. Name Your Run</h3>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Run Identifier / Batch Name:
              </label>
              <input
                type="text"
                value={runName}
                onChange={(e) => setRunName(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 focus:border-orange-500 rounded-xl px-4 py-3 text-white text-base focus:outline-none transition-colors"
                placeholder="Name your run..."
              />
              <p className="text-xs text-slate-500 mt-2">
                This name will appear in the Past Runs database log.
              </p>
            </div>
          </div>

        </div>

        {/* Step 3C: Parameter Setup */}
        <div className="glass-card p-6 rounded-2xl border border-slate-800 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-3 text-orange-400">
              <Sliders className="w-5 h-5" />
              <h3 className="font-semibold text-white">3. Process Parameters</h3>
            </div>
            {mode === 'optimized' && (
              <span className="text-xs text-purple-400 bg-purple-500/10 px-2.5 py-1 rounded-full border border-purple-500/20">
                DSD Auto-Calculated
              </span>
            )}
          </div>

          {/* Ripeness Control */}
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <label className="text-xs font-medium text-slate-300">
                Fruit Ripeness Stage:
              </label>
              <span className="text-xs font-semibold text-orange-400 bg-orange-500/10 px-2 py-0.5 rounded border border-orange-500/20">
                Stage {ripeness}: {ripeness === 1 ? 'Unripe' : ripeness === 2 ? 'Slightly Ripe' : ripeness === 3 ? 'Ripe (Midpoint)' : ripeness === 4 ? 'Very Ripe' : 'Overripe'}
              </span>
            </div>
            <input
              type="range"
              min="1"
              max="5"
              step="1"
              value={ripeness}
              onChange={(e) => setRipeness(parseInt(e.target.value))}
              className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-orange-500"
            />
            <div className="flex justify-between text-[10px] text-slate-500 font-mono">
              <span>1 (Unripe)</span>
              <span>3 (Midpoint)</span>
              <span>5 (Overripe)</span>
            </div>
          </div>

          {/* Detailed parameter inputs */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-2">
            
            {/* Time */}
            <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-800">
              <label className="block text-[11px] font-medium text-slate-400 mb-1">Time (min)</label>
              <input
                type="number"
                disabled={mode === 'optimized'}
                value={time}
                onChange={(e) => {
                  setTime(e.target.value);
                  setPeakYieldTime(Math.round(e.target.value * 0.85));
                }}
                className={`w-full bg-slate-950 border rounded-lg px-3 py-2 text-white font-mono text-sm ${
                  mode === 'optimized' ? 'border-slate-800 text-slate-400 cursor-not-allowed' : 'border-slate-700 focus:border-orange-500'
                }`}
              />
            </div>

            {/* pH */}
            <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-800">
              <label className="block text-[11px] font-medium text-slate-400 mb-1">Target pH</label>
              <input
                type="number"
                step="0.05"
                disabled={mode === 'optimized'}
                value={ph}
                onChange={(e) => setPh(e.target.value)}
                className={`w-full bg-slate-950 border rounded-lg px-3 py-2 text-white font-mono text-sm ${
                  mode === 'optimized' ? 'border-slate-800 text-slate-400 cursor-not-allowed' : 'border-slate-700 focus:border-orange-500'
                }`}
              />
            </div>

            {/* Temp */}
            <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-800">
              <label className="block text-[11px] font-medium text-slate-400 mb-1">Temp (°C)</label>
              <input
                type="number"
                disabled={mode === 'optimized'}
                value={temp}
                onChange={(e) => setTemp(e.target.value)}
                className={`w-full bg-slate-950 border rounded-lg px-3 py-2 text-white font-mono text-sm ${
                  mode === 'optimized' ? 'border-slate-800 text-slate-400 cursor-not-allowed' : 'border-slate-700 focus:border-orange-500'
                }`}
              />
            </div>

            {/* LSR (Liquid-to-Solid Ratio) */}
            <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-800">
              <label className="block text-[11px] font-medium text-slate-400 mb-1">LSR (1:X)</label>
              <input
                type="number"
                disabled={mode === 'optimized'}
                value={lsr}
                onChange={(e) => setLsr(e.target.value)}
                className={`w-full bg-slate-950 border rounded-lg px-3 py-2 text-white font-mono text-sm ${
                  mode === 'optimized' ? 'border-slate-800 text-slate-400 cursor-not-allowed' : 'border-slate-700 focus:border-orange-500'
                }`}
              />
            </div>

            {/* Citric Acid Dosage (Auto-calculated from pH) */}
            <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-800">
              <div className="flex justify-between items-center mb-1">
                <label className="block text-[11px] font-medium text-slate-400">Citric Acid (Auto)</label>
                <span className="text-[9px] font-mono text-yellow-400 bg-yellow-500/10 px-1.5 py-0.5 rounded border border-yellow-500/20">
                  for pH {ph}
                </span>
              </div>
              <div className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono text-sm flex justify-between items-center">
                <span className="text-yellow-400 font-bold">{currentCitric.cGPerL} g/L</span>
                <span className="text-xs text-slate-400">({currentCitric.totalAcidG} g)</span>
              </div>
            </div>

            {/* d50_um */}
            <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-800">
              <label className="block text-[11px] font-medium text-slate-400 mb-1">d50 (μm)</label>
              <input
                type="number"
                step="10"
                disabled={mode === 'optimized'}
                value={d50Um}
                onChange={(e) => setD50Um(e.target.value)}
                className={`w-full bg-slate-950 border rounded-lg px-3 py-2 text-white font-mono text-sm ${
                  mode === 'optimized' ? 'border-slate-800 text-slate-400 cursor-not-allowed' : 'border-slate-700 focus:border-orange-500'
                }`}
              />
            </div>

          </div>

          {/* Auto-Stop on Target Duration Toggle */}
          <div className="bg-slate-900/60 p-4 rounded-xl border border-slate-800 flex items-center justify-between mt-4">
            <div className="space-y-0.5">
              <label className="text-xs font-semibold text-white flex items-center gap-2">
                <span>Auto-Stop When Target Time Reached</span>
                {autoStop && (
                  <span className="text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded font-mono">
                    Enabled ({time} min)
                  </span>
                )}
              </label>
              <p className="text-[11px] text-slate-400">
                Automatically finishes the run and saves data when reaction time reaches the recipe duration.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={autoStop}
                onChange={(e) => setAutoStop(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-500"></div>
            </label>
          </div>

        </div>

      </div>

      {/* Step 3D: Confirmation Trigger Button */}
      <div className="pt-6">
        <button
          onClick={handleSetAndContinue}
          disabled={!!peelError || !peelMass}
          className="w-full py-4 rounded-2xl bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 disabled:opacity-50 text-white font-bold text-lg shadow-xl shadow-orange-500/20 border border-orange-400/40 transition-all duration-200 cursor-pointer flex items-center justify-center gap-2"
        >
          <span>Set & Continue</span>
          <Droplets className="w-5 h-5" />
        </button>
      </div>

      {/* Step 3D: Confirmation Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="glass-panel max-w-lg w-full rounded-3xl p-8 border border-slate-700 shadow-2xl space-y-6 relative animate-in fade-in zoom-in-95 duration-200">
            <button
              onClick={() => setShowModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-2 rounded-lg hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-14 h-14 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center">
              <Droplets className="w-7 h-7" />
            </div>

            <div className="space-y-3">
              <h3 className="text-2xl font-bold text-white">Reactor Reagent Load Calculation</h3>
              <div className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/30 text-blue-100 text-sm space-y-3">
                <div>
                  <p className="font-medium text-base">
                    1. Water: <span className="font-bold text-cyan-300 underline text-lg">{calculatedWater} mL</span>
                  </p>
                  <div className="text-xs text-cyan-300/80 font-mono pt-0.5">
                    Peel Mass ({peelMass} g) × LSR (1:{lsr}) = {calculatedWater} mL
                  </div>
                </div>
                <div>
                  <p className="font-medium text-base">
                    2. Citric Acid: <span className="font-bold text-yellow-300 underline text-lg">{calculatedAcid} g</span>
                  </p>
                  <div className="text-xs text-yellow-300/80 font-mono pt-0.5">
                    Target pH {ph} requires {currentCitric.cGPerL} g/L ({calculatedAcid} g total)
                  </div>
                </div>
              </div>
              <p className="text-slate-300 text-sm font-medium pt-2">
                Is the reactor loaded with water, peel, and citric acid?
              </p>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center gap-4 pt-2">
              <button
                onClick={() => setShowModal(false)}
                className="flex-1 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 font-semibold text-sm transition-colors"
              >
                Cancel Run
              </button>
              <button
                onClick={handleConfirmStart}
                className="flex-1 py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-bold text-sm shadow-lg shadow-emerald-500/20 border border-emerald-400/30 transition-all flex items-center justify-center gap-2"
              >
                <CheckCircle className="w-4 h-4" />
                <span>Ready / Start Run</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
