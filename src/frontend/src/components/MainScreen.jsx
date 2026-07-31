import React from 'react';
import { Play, Activity, ShieldCheck, Cpu } from 'lucide-react';

export default function MainScreen({ onNavigate }) {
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
            Standardized hydro-thermal peel processing with real-time sensor monitoring and DSD mathematical yield optimization algorithms.
          </p>
        </div>

        {/* Primary Action Button ("New Run" ONLY - Past Runs button removed from center per request) */}
        <div className="flex items-center justify-center pt-4">
          <button
            onClick={() => onNavigate('new_run_select')}
            className="group relative px-12 py-5 rounded-2xl bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white font-bold text-xl shadow-xl shadow-orange-500/25 border border-orange-400/40 hover:scale-105 active:scale-95 transition-all duration-300 flex items-center gap-4 cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Play className="w-6 h-6 text-white fill-white" />
            </div>
            <span>New Run</span>
          </button>
        </div>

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
            <h3 className="text-slate-200 font-semibold text-sm">DSD Optimization</h3>
            <p className="text-slate-400 text-xs mt-1">Automated parameter sizing based on fruit ripeness level.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
