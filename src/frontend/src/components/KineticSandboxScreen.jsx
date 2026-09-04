import React, { useState, useEffect, useRef } from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend, ReferenceLine
} from 'recharts';
import {
  Sliders, Activity, ArrowRight, RotateCcw, Sparkles,
  Layers, FlaskConical, Scale, Zap, Info, Flame, ChevronRight, Loader2, Cpu
} from 'lucide-react';
import {
  DEFAULT_KINETIC_PARAMS,
  PRESET_SCENARIOS
} from '../utils/kineticSolver';

export default function KineticSandboxScreen({ onTransferToRun, onBack }) {
  // Operating Conditions State
  const [conditions, setConditions] = useState({
    temp_c: 65.0,
    ph: 2.2,
    d50_um: 300.0,
    c_citric: 0.05,
    time_min: 90.0,
    n_recovery: 0.9
  });

  // Kinetic Parameters State
  const [params, setParams] = useState({ ...DEFAULT_KINETIC_PARAMS });

  // Feedstock State
  const [feedstock, setFeedstock] = useState({
    P_mat_0: 1.0,
    initial_DE: 74.5,
    initial_Mw: 654000
  });

  // Active Control Tab: 'process' | 'kinetics' | 'feedstock'
  const [activeTab, setActiveTab] = useState('process');
  const [selectedPresetKey, setSelectedPresetKey] = useState('kliemann_2009');
  const [showFormulas, setShowFormulas] = useState(true);

  // High-fidelity FMU Digital Twin simulation state
  const [simResult, setSimResult] = useState({
    trajectory: [],
    rates: { k_ext: 0.035, k_hyd: 0.015, k_deg: 0.005, k_de: 0.012 },
    analytics: { t_peak: 40.0, p_sol_max: 0.5, selectivity: 2.33 },
    finalState: { de_pct: 70.0, mw_kda: 450.0 }
  });
  const [isSimulating, setIsSimulating] = useState(false);
  const debounceRef = useRef(null);

  useEffect(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    debounceRef.current = setTimeout(async () => {
      setIsSimulating(true);
      try {
        const res = await fetch('http://127.0.0.1:5000/api/sim/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            temp_c: conditions.temp_c,
            ph: conditions.ph,
            c_citric: conditions.c_citric,
            time_min: conditions.time_min,
            d50_um: conditions.d50_um,
            n_recovery: conditions.n_recovery ?? 0.90,
            num_points: 60,
            params,
            feedstock,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          setSimResult(data);
        }
      } catch (err) {
        console.error("FMU preview error:", err);
      } finally {
        setIsSimulating(false);
      }
    }, 150);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [conditions, params, feedstock]);

  const { trajectory = [], rates = { k_ext: 0.035, k_hyd: 0.015 }, analytics = { t_peak: 40, p_sol_max: 0.5 }, finalState = { de_pct: 70, mw_kda: 450 } } = simResult;

  // Handle Preset Switching
  const handleSelectPreset = (key) => {
    setSelectedPresetKey(key);
    const preset = PRESET_SCENARIOS[key];
    if (preset) {
      setConditions(prev => ({
        ...prev,
        ...preset.conditions,
        n_recovery: preset.conditions?.n_recovery ?? prev?.n_recovery ?? 0.95
      }));
      setParams({ ...preset.params });
      setFeedstock({ ...preset.feedstock });
    }
  };

  // Reset to default baseline
  const handleReset = () => {
    handleSelectPreset('kliemann_2009');
  };

  // Transfer current sandbox scenario to New Run
  const handleTransferToRun = () => {
    if (onTransferToRun) {
      onTransferToRun({
        isFromCampaign: true,
        temp: conditions.temp_c,
        ph: conditions.ph,
        d50_um: conditions.d50_um,
        C_citric: conditions.c_citric,
        time: parseFloat(analytics.t_peak.toFixed(1)),
        peakYieldTime: parseFloat(analytics.t_peak.toFixed(1)),
        estYield: parseFloat((analytics.p_sol_max * 100).toFixed(1)),
        estQuality: `High Grade (DE ${finalState.de_pct}%)`,
        autoStop: true,
        explanation: `Custom sandbox simulation at T=${conditions.temp_c}°C, pH=${conditions.ph}, d50=${conditions.d50_um} µm. Predicted peak yield of ${(analytics.p_sol_max * 100).toFixed(1)}% at t=${analytics.t_peak.toFixed(1)} min.`
      });
    }
  };

  return (
    <div className="flex-1 p-6 md:p-8 max-w-7xl mx-auto w-full flex flex-col gap-6 overflow-y-auto">
      {/* Top Header & Preset Bar */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-cyan-400">
            <FlaskConical className="w-4 h-4" />
            <span>Interactive Simulator & Calculator</span>
            <span className="flex items-center gap-1 ml-2 px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-700/50 text-emerald-400 text-[10px]">
              <Cpu className="w-3 h-3" />
              <span>FMU Co-Simulation Twin</span>
            </span>
            {isSimulating && (
              <span className="flex items-center gap-1 text-cyan-400 text-[10px] animate-pulse">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Simulating...</span>
              </span>
            )}
          </div>
          <h2 className="text-3xl font-extrabold text-white mt-1">Kinetic Sandbox</h2>
          <p className="text-slate-400 text-sm mt-1">
            Real-time didactic simulation powered by compiled FMI 2.0 Co-Simulation Digital Twin.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <button
            onClick={handleReset}
            className="px-4 py-2.5 rounded-xl border border-slate-700 bg-slate-800/80 hover:bg-slate-700 text-slate-300 font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer"
            title="Reset to default baseline"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset</span>
          </button>

          <button
            onClick={handleTransferToRun}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white font-bold text-xs shadow-lg shadow-orange-500/20 flex items-center gap-2 transition-all cursor-pointer"
          >
            <span>Transfer to Run Setup</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Preset Scenario Selector Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2">
        <span className="text-xs font-mono text-slate-500 uppercase tracking-wider shrink-0 mr-1">Presets:</span>
        {Object.entries(PRESET_SCENARIOS).map(([key, p]) => (
          <button
            key={key}
            onClick={() => handleSelectPreset(key)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-medium border whitespace-nowrap transition-all cursor-pointer ${
              selectedPresetKey === key
                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 shadow-sm shadow-cyan-500/20'
                : 'bg-slate-900/60 text-slate-400 border-slate-800 hover:border-slate-700 hover:text-slate-200'
            }`}
          >
            {p.name}
          </button>
        ))}
      </div>

      {/* Main Sandbox Grid: Left Console (40%) vs Right Visuals (60%) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Left Column: Parameter Console */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          
          {/* Tab Navigation */}
          <div className="flex bg-slate-900 p-1 rounded-xl border border-slate-800">
            <button
              onClick={() => setActiveTab('process')}
              className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === 'process' ? 'bg-cyan-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Process Conditions</span>
            </button>
            <button
              onClick={() => setActiveTab('kinetics')}
              className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === 'kinetics' ? 'bg-purple-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Kinetic Parameters</span>
            </button>
            <button
              onClick={() => setActiveTab('feedstock')}
              className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === 'feedstock' ? 'bg-emerald-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Feedstock</span>
            </button>
          </div>

          {/* Tab 1: Process Conditions Sliders */}
          {activeTab === 'process' && (
            <div className="glass-card p-5 rounded-2xl border border-slate-800 space-y-5 animate-in fade-in duration-200">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <span className="text-xs font-bold text-slate-300">Reactor Operating Conditions</span>
                <span className="text-[10px] font-mono text-cyan-400 bg-cyan-950/40 px-2 py-0.5 rounded border border-cyan-800/40">Real-Time ODE</span>
              </div>

              {/* Temperature */}
              <div className="space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-medium text-slate-300">Temperature ($T$):</span>
                  <span className="font-mono font-bold text-orange-400 bg-orange-500/10 px-2 py-0.5 rounded border border-orange-500/20">
                    {conditions.temp_c.toFixed(1)} °C
                  </span>
                </div>
                <input
                  type="range"
                  min="40"
                  max="110"
                  step="0.5"
                  value={conditions.temp_c}
                  onChange={(e) => setConditions({ ...conditions, temp_c: parseFloat(e.target.value) })}
                  className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-orange-500"
                />
                <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                  <span>40°C (Cold)</span>
                  <span>75°C</span>
                  <span>110°C (Pressurized)</span>
                </div>
              </div>

              {/* pH */}
              <div className="space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-medium text-slate-300">Acidity (pH):</span>
                  <span className="font-mono font-bold text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded border border-purple-500/20">
                    {conditions.ph.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min="1.0"
                  max="4.0"
                  step="0.05"
                  value={conditions.ph}
                  onChange={(e) => setConditions({ ...conditions, ph: parseFloat(e.target.value) })}
                  className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-purple-500"
                />
                <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                  <span>1.0 (Strong Acid)</span>
                  <span>2.5</span>
                  <span>4.0 (Mild)</span>
                </div>
                <div className="flex justify-between items-center text-[10px] text-slate-400 font-mono bg-slate-900/60 px-2.5 py-1.5 rounded-lg border border-slate-800/80">
                  <span className="text-slate-400">Est. Citric Acid:</span>
                  <span className="text-yellow-400 font-bold">
                    {((Math.pow(10, -conditions.ph) * (1.0 + (Math.pow(10, -conditions.ph) / 7.4e-4))) * 192.12).toFixed(1)} g/L
                  </span>
                </div>
              </div>

              {/* Particle Size d50 */}
              <div className="space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-medium text-slate-300">Particle Size (d50):</span>
                  <span className="font-mono font-bold text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">
                    {conditions.d50_um.toFixed(0)} µm
                  </span>
                </div>
                <input
                  type="range"
                  min="100"
                  max="800"
                  step="25"
                  value={conditions.d50_um}
                  onChange={(e) => setConditions({ ...conditions, d50_um: parseFloat(e.target.value) })}
                  className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-500"
                />
                <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                  <span>100 µm (Fine Powder)</span>
                  <span>300 µm (Standard)</span>
                  <span>800 µm (Coarse)</span>
                </div>
              </div>

              {/* Reaction Duration */}
              <div className="space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-medium text-slate-300">Batch Duration (t_max):</span>
                  <span className="font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                    {conditions.time_min.toFixed(0)} min
                  </span>
                </div>
                <input
                  type="range"
                  min="20"
                  max="180"
                  step="5"
                  value={conditions.time_min}
                  onChange={(e) => setConditions({ ...conditions, time_min: parseFloat(e.target.value) })}
                  className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                />
                <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                  <span>20 min</span>
                  <span>90 min</span>
                  <span>180 min</span>
                </div>
              </div>

              {/* Purification Recovery */}
              <div className="space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-medium text-slate-300">Purification Recovery (η):</span>
                  <span className="font-mono font-bold text-green-400 bg-green-500/10 px-2 py-0.5 rounded border border-green-500/20">
                    {(((conditions.n_recovery ?? 0.95)) * 100).toFixed(0)} %
                  </span>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="1.0"
                  step="0.01"
                  value={conditions.n_recovery ?? 0.95}
                  onChange={(e) => setConditions({ ...conditions, n_recovery: parseFloat(e.target.value) })}
                  className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-green-500"
                />
                <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                  <span>50%</span>
                  <span>95%</span>
                  <span>100%</span>
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: Kinetic Parameters Sliders */}
          {activeTab === 'kinetics' && (
            <div className="glass-card p-5 rounded-2xl border border-slate-800 space-y-4 animate-in fade-in duration-200">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <span className="text-xs font-bold text-slate-300">Arrhenius & Mechanistic Parameters</span>
                <span className="text-[10px] font-mono text-purple-400 bg-purple-950/40 px-2 py-0.5 rounded border border-purple-800/40">Physical Constants</span>
              </div>

              {/* k_ref_ext */}
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">k_ref,ext (Solubilization Rate):</span>
                  <span className="font-mono text-cyan-400">{params.k_ref_ext.toFixed(3)} min⁻¹</span>
                </div>
                <input
                  type="range" min="0.005" max="0.2" step="0.005"
                  value={params.k_ref_ext}
                  onChange={(e) => setParams({ ...params, k_ref_ext: parseFloat(e.target.value) })}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none accent-cyan-500 cursor-pointer"
                />
              </div>

              {/* Ea_ext */}
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Ea,ext (Extraction Barrier):</span>
                  <span className="font-mono text-cyan-400">{(params.Ea_ext / 1000).toFixed(1)} kJ/mol</span>
                </div>
                <input
                  type="range" min="15000" max="75000" step="1000"
                  value={params.Ea_ext}
                  onChange={(e) => setParams({ ...params, Ea_ext: parseFloat(e.target.value) })}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none accent-cyan-500 cursor-pointer"
                />
              </div>

              {/* k_ref_hyd */}
              <div className="space-y-1 pt-2 border-t border-slate-800/60">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">k_ref,hyd (Chain Hydrolysis Rate):</span>
                  <span className="font-mono text-rose-400">{params.k_ref_hyd.toFixed(3)} min⁻¹</span>
                </div>
                <input
                  type="range" min="0.002" max="0.1" step="0.002"
                  value={params.k_ref_hyd}
                  onChange={(e) => setParams({ ...params, k_ref_hyd: parseFloat(e.target.value) })}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none accent-rose-500 cursor-pointer"
                />
              </div>

              {/* Ea_hyd */}
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Ea,hyd (Hydrolysis Barrier):</span>
                  <span className="font-mono text-rose-400">{(params.Ea_hyd / 1000).toFixed(1)} kJ/mol</span>
                </div>
                <input
                  type="range" min="20000" max="90000" step="1000"
                  value={params.Ea_hyd}
                  onChange={(e) => setParams({ ...params, Ea_hyd: parseFloat(e.target.value) })}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none accent-rose-500 cursor-pointer"
                />
              </div>

              {/* alpha */}
              <div className="space-y-1 pt-2 border-t border-slate-800/60">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">α (Proton Catalysis / Mass Transfer Exponent):</span>
                  <span className="font-mono text-purple-400">{params.alpha.toFixed(2)}</span>
                </div>
                <input
                  type="range" min="0.2" max="2.2" step="0.05"
                  value={params.alpha}
                  onChange={(e) => setParams({ ...params, alpha: parseFloat(e.target.value) })}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none accent-purple-500 cursor-pointer"
                />
              </div>
            </div>
          )}

          {/* Tab 3: Feedstock Sliders */}
          {activeTab === 'feedstock' && (
            <div className="glass-card p-5 rounded-2xl border border-slate-800 space-y-4 animate-in fade-in duration-200">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <span className="text-xs font-bold text-slate-300">Feedstock Properties</span>
                <span className="text-[10px] font-mono text-emerald-400 bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-800/40">Raw Biomass</span>
              </div>

              {/* Initial DE */}
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Native Esterification (DE_0):</span>
                  <span className="font-mono text-emerald-400">{feedstock.initial_DE.toFixed(1)} %</span>
                </div>
                <input
                  type="range" min="50" max="85" step="0.5"
                  value={feedstock.initial_DE}
                  onChange={(e) => setFeedstock({ ...feedstock, initial_DE: parseFloat(e.target.value) })}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none accent-emerald-500 cursor-pointer"
                />
              </div>

              {/* Initial Mw */}
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Native Molecular Weight (Mw_0):</span>
                  <span className="font-mono text-emerald-400">{(feedstock.initial_Mw / 1000).toFixed(0)} kDa</span>
                </div>
                <input
                  type="range" min="300000" max="900000" step="10000"
                  value={feedstock.initial_Mw}
                  onChange={(e) => setFeedstock({ ...feedstock, initial_Mw: parseFloat(e.target.value) })}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none accent-emerald-500 cursor-pointer"
                />
              </div>
            </div>
          )}

          {/* Didactic Kinetic Rates & Selectivity Ratio Card */}
          <div className="glass-card p-4 rounded-xl border border-slate-800 bg-slate-900/60 space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-cyan-400" />
                <span>Calculated Effective Rates</span>
              </span>
              <span className="text-[10px] font-mono text-slate-400">Arrhenius @ {conditions.temp_c}°C, pH {conditions.ph}</span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs font-mono">
              <div className="bg-slate-950/60 p-2 rounded-lg border border-slate-800/80">
                <span className="text-slate-400 text-[10px]">k_ext (solubilization):</span>
                <div className="text-cyan-400 font-bold text-sm mt-0.5">{rates.k_ext.toFixed(4)} min⁻¹</div>
              </div>
              <div className="bg-slate-950/60 p-2 rounded-lg border border-slate-800/80">
                <span className="text-slate-400 text-[10px]">k_hyd (hydrolysis):</span>
                <div className="text-rose-400 font-bold text-sm mt-0.5">{rates.k_hyd.toFixed(4)} min⁻¹</div>
              </div>
            </div>

            {/* Selectivity Ratio */}
            <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 font-mono">Selectivity Ratio (k_ext / k_hyd):</span>
                <p className="text-[10px] text-slate-500">Higher ratio = higher peak pectin yield.</p>
              </div>
              <span className={`text-base font-bold font-mono ${rates.k_ext / rates.k_hyd >= 2.0 ? 'text-emerald-400' : 'text-amber-400'}`}>
                {(rates.k_ext / Math.max(1e-6, rates.k_hyd)).toFixed(2)}x
              </span>
            </div>
          </div>

        </div>

        {/* Right Column: Live Telemetry & Dynamics Visualizations */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          
          {/* Main 4-Pool Concentration Dynamics Chart */}
          <div className="glass-card p-6 rounded-2xl border border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-white text-lg flex items-center gap-2">
                  <Layers className="w-5 h-5 text-cyan-400" />
                  <span>4-Pool Mass Cascade Trajectories</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Visualizing unextracted protopectin conversion to soluble polymer and degradation loss over time.
                </p>
              </div>

              {/* Peak KPI Badge */}
              <div className="flex items-center gap-2 self-start sm:self-auto">
                {isSimulating && <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />}
                <div className="text-right">
                  <span className="text-[10px] font-mono text-slate-400 uppercase">FMU Peak Yield:</span>
                  <div className="text-sm font-bold font-mono text-emerald-400">
                    {analytics.p_sol_max ? (analytics.p_sol_max * 100).toFixed(1) : 0}% @ {analytics.t_peak ? analytics.t_peak.toFixed(1) : 0} min
                  </div>
                </div>
              </div>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trajectory}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.5} />
                  <XAxis 
                    dataKey="time" 
                    stroke="#94a3b8" 
                    unit="m" 
                    tick={{ fontSize: 11 }}
                  />
                  <YAxis 
                    stroke="#94a3b8" 
                    unit="%" 
                    domain={[0, 100]}
                    tick={{ fontSize: 11 }}
                  />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: '8px' }}
                    itemStyle={{ fontFamily: 'monospace', fontSize: '12px' }}
                    formatter={(val) => `${val}%`}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                  
                  {/* P_matrix */}
                  <Line type="monotone" dataKey="p_matrix" stroke="#64748b" strokeWidth={2} name="P_matrix (Insoluble)" dot={false} isAnimationActive={false} />
                  
                  {/* P_sol (Highlight in Green) */}
                  <Line type="monotone" dataKey="p_sol" stroke="#10b981" strokeWidth={3} name="P_sol (Soluble Pectin)" dot={false} isAnimationActive={false} />
                  
                  {/* P_low_mw */}
                  <Line type="monotone" dataKey="p_low_mw" stroke="#f59e0b" strokeWidth={2} name="P_low_mw (Degraded)" dot={false} isAnimationActive={false} />
                  
                  {/* P_loss */}
                  <Line type="monotone" dataKey="p_loss" stroke="#ef4444" strokeWidth={1.5} strokeDasharray="3 3" name="P_loss (Monomer Loss)" dot={false} isAnimationActive={false} />
                  
                  {/* Vertical Peak Yield Milestone Indicator */}
                  {analytics.t_peak <= conditions.time_min && (
                    <ReferenceLine 
                      x={parseFloat(analytics.t_peak.toFixed(1))} 
                      stroke="#10b981" 
                      strokeDasharray="4 4" 
                      strokeWidth={2}
                      label={{ value: `Peak Yield: ${(analytics.p_sol_max * 100).toFixed(1)}%`, fill: '#10b981', fontSize: 11, position: 'top' }}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Quality Degradation Dynamics (DE & Mw) */}
          <div className="glass-card p-5 rounded-2xl border border-slate-800 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="text-xs font-bold text-slate-300 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-purple-400" />
                <span>Polymer Quality Dynamics (DE% & Molecular Weight)</span>
              </span>
              <span className="text-[10px] font-mono text-purple-400">Final DE: {finalState.de_pct}% ({finalState.mw_kda} kDa)</span>
            </div>

            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trajectory}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
                  <XAxis dataKey="time" stroke="#94a3b8" unit="m" tick={{ fontSize: 10 }} />
                  <YAxis yAxisId="de" stroke="#8b5cf6" domain={[40, 90]} unit="%" tick={{ fontSize: 10 }} />
                  <YAxis yAxisId="mw" orientation="right" stroke="#38bdf8" unit="k" tick={{ fontSize: 10 }} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: '8px' }}
                    itemStyle={{ fontFamily: 'monospace', fontSize: '11px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Line yAxisId="de" type="monotone" dataKey="de_pct" stroke="#8b5cf6" strokeWidth={2} name="DE (Esterification %)" dot={false} isAnimationActive={false} />
                  <Line yAxisId="mw" type="monotone" dataKey="mw_kda" stroke="#38bdf8" strokeWidth={2} strokeDasharray="4 4" name="Mw (kDa)" dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Live Mathematical Formula Callouts */}
          <div className="glass-card p-5 rounded-2xl border border-slate-800 bg-slate-900/40 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <Info className="w-4 h-4 text-cyan-400" />
                <span>Live Mechanistic Analytical Equations</span>
              </h4>
              <button 
                onClick={() => setShowFormulas(!showFormulas)}
                className="text-[10px] text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                {showFormulas ? "Hide Details" : "Show Details"}
              </button>
            </div>

            {showFormulas && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs font-mono pt-1">
                <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800/80 space-y-1">
                  <span className="text-slate-500 text-[10px]">Optimal Peak Extraction Time:</span>
                  <div className="text-slate-300">
                    t_peak = ln(k_ext / k_hyd) / (k_ext - k_hyd)
                  </div>
                  <div className="text-emerald-400 font-bold text-sm pt-1">
                    = {analytics.t_peak.toFixed(2)} min
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800/80 space-y-1">
                  <span className="text-slate-500 text-[10px]">Max Extracted Yield:</span>
                  <div className="text-slate-300">
                    Y_max = (k_hyd / k_ext)^(k_hyd / (k_ext - k_hyd))
                  </div>
                  <div className="text-emerald-400 font-bold text-sm pt-1">
                    = {(analytics.p_sol_max * 100).toFixed(1)} %
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800/80 space-y-1">
                  <span className="text-slate-500 text-[10px]">Purified Yield:</span>
                  <div className="text-slate-300">
                    Y_purified = Y_max * η_recovery
                  </div>
                  <div className="text-emerald-400 font-bold text-sm pt-1">
                    = {(analytics.p_sol_max * (conditions.n_recovery ?? 0.95) * 100).toFixed(1)} %
                  </div>
                </div>
              </div>
            )}
          </div>

        </div>

      </div>
    </div>
  );
}
