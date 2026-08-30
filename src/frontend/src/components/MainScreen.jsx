import React from 'react';
import { Play, Cpu, Database, History, FlaskConical, LineChart } from 'lucide-react';

export default function MainScreen({ onNavigate }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 relative overflow-hidden">
      {/* Background ambient lighting */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-orange-500/10 blur-3xl rounded-full pointer-events-none" />
      <div className="absolute bottom-10 right-10 w-72 h-72 bg-purple-500/10 blur-3xl rounded-full pointer-events-none" />

      <div className="max-w-5xl w-full text-center space-y-10 z-10">
        {/* Workstation Header */}
        <div className="space-y-3">
          <h2 className="text-4xl sm:text-5xl font-extrabold text-white tracking-tight leading-tight">
            Pectin Extraction Workstation
          </h2>
          
          <p className="text-slate-400 text-base max-w-xl mx-auto leading-relaxed">
            Batch execution, Bayesian active learning, and mechanistic kinetic simulation for passion fruit peel valorization.
          </p>
        </div>

        {/* Primary Action Modules Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 pt-2">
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

          <button
            onClick={() => onNavigate('economics')}
            className="group relative p-5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-base border border-slate-700 hover:border-green-500/50 hover:scale-105 active:scale-95 transition-all duration-300 flex flex-col items-center gap-3 cursor-pointer text-center"
          >
            <div className="w-12 h-12 rounded-xl bg-green-500/20 text-green-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <LineChart className="w-6 h-6" />
            </div>
            <div>
              <span className="block text-base sm:text-lg">Economics</span>
              <span className="text-xs text-slate-400 font-normal">Techno-Economic Analysis</span>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
