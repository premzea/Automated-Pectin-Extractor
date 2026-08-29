import React, { useState } from 'react';
import { Play, Activity, ShieldCheck, Cpu, Database } from 'lucide-react';

import { Trash2, StopCircle } from 'lucide-react';

export default function MainScreen({ onNavigate, recentRuns = [], onResumeRun, onReviewRun, onDeleteRun, onDeactivateRun }) {
  const [runToDelete, setRunToDelete] = useState(null);

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 relative overflow-hidden">
      {/* Background ambient lighting */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-orange-500/10 blur-3xl rounded-full pointer-events-none" />
      <div className="absolute bottom-10 right-10 w-72 h-72 bg-purple-500/10 blur-3xl rounded-full pointer-events-none" />

      <div className="max-w-3xl w-full text-center space-y-10 z-10">
        {/* Hero Section Header (Removed tacky slogan per request) */}
        <div className="space-y-4">
          <h2 className="text-4xl sm:text-5xl font-extrabold text-white tracking-tight leading-tight">
            High-Yield Pectin Extractor System
          </h2>
          
          <p className="text-slate-400 text-base max-w-xl mx-auto leading-relaxed">
            Standardized hydro-thermal peel processing with real-time sensor monitoring and rigorous DAQ for Bayesian digital twin optimization.
          </p>
        </div>

        {/* Primary Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
          <button
            onClick={() => onNavigate('run_config')}
            className="group relative px-10 py-4 rounded-2xl bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white font-bold text-lg shadow-xl shadow-orange-500/25 border border-orange-400/40 hover:scale-105 active:scale-95 transition-all duration-300 flex items-center gap-4 cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Play className="w-6 h-6 text-white fill-white" />
            </div>
            <span>New Run</span>
          </button>
          
          <button
            onClick={() => onNavigate('simulation_campaign')}
            className="group relative px-10 py-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-lg border border-slate-600 hover:scale-105 active:scale-95 transition-all duration-300 flex items-center gap-4 cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Cpu className="w-6 h-6" />
            </div>
            <span>Simulate Campaign</span>
          </button>
          
          <button
            onClick={() => onNavigate('past_campaigns')}
            className="group relative px-10 py-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-lg border border-slate-700 hover:scale-105 active:scale-95 transition-all duration-300 flex items-center gap-4 cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Database className="w-6 h-6 text-slate-400" />
            </div>
            <span>Past Campaigns</span>
          </button>
        </div>

        {/* Recent Runs List */}
        {recentRuns.length > 0 && (
          <div className="text-left w-full max-w-xl mx-auto space-y-3 pt-6">
            <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider pl-1">
              Recent Runs
            </h3>
            {recentRuns.map(run => {
              const config = JSON.parse(run.config_json || "{}");
              const isRunning = run.status === "RUNNING";
              return (
              <div key={run.run_id} className="glass-card p-4 rounded-2xl border border-slate-800 bg-slate-900/50 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`w-2 h-2 rounded-full ${isRunning ? 'bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.5)]' : 'bg-slate-500'}`} />
                    <span className="font-mono font-bold text-orange-400 text-sm">
                      {run.run_id}
                    </span>
                    <span className="text-xs text-slate-500 font-mono">
                      {run.device_id}
                    </span>
                    <span className="text-xs text-slate-400 bg-slate-800 px-2 py-0.5 rounded-md">
                      {isRunning ? 'ACTIVE' : 'COMPLETED'}
                    </span>
                    {run.is_simulated && (
                      <span className="text-[10px] text-purple-300 border border-purple-500/30 bg-purple-500/10 px-1.5 py-0.5 rounded">
                        SIM
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button onClick={() => setRunToDelete(run)} className="p-2 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors" title="Delete Run">
                      <Trash2 className="w-4 h-4" />
                    </button>
                    {isRunning && (
                      <button onClick={() => onDeactivateRun(run)} className="p-2 bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 rounded-lg transition-colors" title="Stop Run">
                        <StopCircle className="w-4 h-4" />
                      </button>
                    )}
                    {isRunning ? (
                      <button 
                        onClick={() => onResumeRun(run)}
                        className="px-4 py-2 bg-emerald-500/20 hover:bg-emerald-500/40 text-emerald-300 font-bold rounded-lg text-sm transition-colors"
                      >
                        Monitor
                      </button>
                    ) : (
                      <button 
                        onClick={() => onReviewRun(run)}
                        className="px-4 py-2 bg-slate-700/50 hover:bg-slate-600 text-slate-300 font-bold rounded-lg text-sm transition-colors"
                      >
                        Review
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-3 text-xs border-t border-emerald-500/20 pt-3">
                  <div className="flex flex-col">
                    <span className="text-slate-500">Target Temp</span>
                    <span className="text-slate-300 font-mono">{config.temp || '--'} °C</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-slate-500">Target pH</span>
                    <span className="text-slate-300 font-mono">{config.ph || '--'}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-slate-500">Peel Mass</span>
                    <span className="text-slate-300 font-mono">{config.peelMass || '--'} g</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-slate-500">Ripeness</span>
                    <span className="text-slate-300 truncate">{config.ripeness || '--'}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-slate-500">Citric Acid</span>
                    <span className="text-slate-300 font-mono">{config.C_citric || '0.05'} M</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-slate-500">Particle Size</span>
                    <span className="text-slate-300 font-mono">{config.d50_um || '300'} μm</span>
                  </div>
                </div>
              </div>
            )})}
          </div>
        )}

        {/* System Highlights Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-12 text-left">
          <div className="glass-card p-5 rounded-2xl border border-slate-800/80 hover:border-slate-700 transition-colors">
            <div className="w-9 h-9 rounded-lg bg-orange-500/10 text-orange-400 flex items-center justify-center mb-3">
              <Activity className="w-5 h-5" />
            </div>
            <h3 className="text-slate-200 font-semibold text-sm">Real-time Telemetry</h3>
            <p className="text-slate-400 text-xs mt-1">Temperature, Conductivity and Turbidity live sensing.</p>
          </div>

          <div className="glass-card p-5 rounded-2xl border border-slate-800/80 hover:border-slate-700 transition-colors">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center mb-3">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h3 className="text-slate-200 font-semibold text-sm">Safety Controls</h3>
            <p className="text-slate-400 text-xs mt-1">Automated pH probe removal reminders and system shutdown.</p>
          </div>

          <div className="glass-card p-5 rounded-2xl border border-slate-800/80 hover:border-slate-700 transition-colors">
            <div className="w-9 h-9 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center mb-3">
              <Cpu className="w-5 h-5" />
            </div>
            <h3 className="text-slate-200 font-semibold text-sm">Bayesian Inference</h3>
            <p className="text-slate-400 text-xs mt-1">Hierarchical time-series extraction tracking.</p>
          </div>
        </div>
      </div>

      {/* Delete Run Confirmation Modal */}
      {runToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 max-w-sm w-full shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-red-500" />
            <h3 className="text-lg font-bold text-white mb-2">Delete Run?</h3>
            <p className="text-slate-400 text-sm mb-6 leading-relaxed">
              Are you sure you want to permanently delete run <span className="font-mono text-orange-400">{runToDelete.run_id}</span>? All historical telemetry and data will be lost.
            </p>
            <div className="flex gap-3">
              <button 
                onClick={() => setRunToDelete(null)}
                className="flex-1 py-2.5 rounded-xl font-bold text-sm bg-slate-800 hover:bg-slate-700 text-white transition-colors"
              >
                Cancel
              </button>
              <button 
                onClick={() => {
                  onDeleteRun(runToDelete);
                  setRunToDelete(null);
                }}
                className="flex-1 py-2.5 rounded-xl font-bold text-sm bg-red-500 hover:bg-red-600 text-white transition-colors shadow-lg shadow-red-500/20"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
