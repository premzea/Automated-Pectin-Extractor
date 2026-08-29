import React from 'react';
import { Play, Activity, ShieldCheck, Cpu, Database, History, FlaskConical } from 'lucide-react';

export default function MainScreen({ onNavigate }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 relative overflow-hidden">
      {/* Background ambient lighting */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-orange-500/10 blur-3xl rounded-full pointer-events-none" />
      <div className="absolute bottom-10 right-10 w-72 h-72 bg-purple-500/10 blur-3xl rounded-full pointer-events-none" />

      <div className="max-w-5xl w-full text-center space-y-10 z-10">
        {/* Hero Section Header */}
        <div className="space-y-4">
          <h2 className="text-4xl sm:text-5xl font-extrabold text-white tracking-tight leading-tight">
            High-Yield Pectin Extractor System
          </h2>
          
          <p className="text-slate-400 text-base max-w-xl mx-auto leading-relaxed">
            Standardized hydro-thermal peel processing with real-time sensor monitoring and rigorous DAQ for Bayesian digital twin optimization.
          </p>
        </div>

        {/* Primary Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 pt-4">
          <button
            onClick={() => onNavigate('run_config')}
            className="group relative p-5 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white font-bold text-base shadow-xl shadow-orange-500/20 border border-orange-400/40 hover:scale-105 active:scale-95 transition-all duration-300 flex flex-col items-center gap-3 cursor-pointer text-center"
          >
            <div className="w-12 h-12 rounded-xl bg-white/20 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Play className="w-6 h-6 text-white fill-white" />
            </div>
            <div>
              <span className="block text-base sm:text-lg">New Run</span>
              <span className="text-xs text-orange-100/80 font-normal">Physical or Digital Twin batch</span>
            </div>
          </button>
          
          <button
            onClick={() => onNavigate('past_runs')}
            className="group relative p-5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-base border border-slate-700 hover:border-orange-500/50 hover:scale-105 active:scale-95 transition-all duration-300 flex flex-col items-center gap-3 cursor-pointer text-center"
          >
            <div className="w-12 h-12 rounded-xl bg-slate-800 flex items-center justify-center group-hover:scale-110 transition-transform">
              <History className="w-6 h-6 text-orange-400" />
            </div>
            <div>
              <span className="block text-base sm:text-lg">Past Runs</span>
              <span className="text-xs text-slate-400 font-normal">Monitor active & review past runs</span>
            </div>
          </button>

          <button
            onClick={() => onNavigate('simulation_campaign')}
            className="group relative p-5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-base border border-slate-700 hover:border-purple-500/50 hover:scale-105 active:scale-95 transition-all duration-300 flex flex-col items-center gap-3 cursor-pointer text-center"
          >
            <div className="w-12 h-12 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Cpu className="w-6 h-6" />
            </div>
            <div>
              <span className="block text-base sm:text-lg">Campaign</span>
              <span className="text-xs text-slate-400 font-normal">Bayesian active learning</span>
            </div>
          </button>
          
          <button
            onClick={() => onNavigate('past_campaigns')}
            className="group relative p-5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-base border border-slate-700 hover:border-purple-500/50 hover:scale-105 active:scale-95 transition-all duration-300 flex flex-col items-center gap-3 cursor-pointer text-center"
          >
            <div className="w-12 h-12 rounded-xl bg-slate-800 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Database className="w-6 h-6 text-purple-400" />
            </div>
            <div>
              <span className="block text-base sm:text-lg">Past Campaigns</span>
              <span className="text-xs text-slate-400 font-normal">Review MCMC posteriors</span>
            </div>
          </button>

          <button
            onClick={() => onNavigate('kinetic_sandbox')}
            className="group relative p-5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-base border border-slate-700 hover:border-cyan-500/50 hover:scale-105 active:scale-95 transition-all duration-300 flex flex-col items-center gap-3 cursor-pointer text-center"
          >
            <div className="w-12 h-12 rounded-xl bg-cyan-500/20 text-cyan-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <FlaskConical className="w-6 h-6" />
            </div>
            <div>
              <span className="block text-base sm:text-lg">Sandbox</span>
              <span className="text-xs text-slate-400 font-normal">Simulator & ODE calculator</span>
            </div>
          </button>
        </div>

        {/* System Highlights Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-8 text-left">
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
    </div>
  );
}
