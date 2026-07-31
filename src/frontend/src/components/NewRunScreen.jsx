import React, { useState } from 'react';
import { Sliders, Wand2, ArrowRight } from 'lucide-react';

export default function NewRunScreen({ onSelectMode }) {
  const [hoveredCard, setHoveredCard] = useState(null); // 'experiment' | 'optimized' | null

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 relative">
      <div className="max-w-4xl w-full text-center space-y-8">
        <div>
          <h2 className="text-3xl font-bold text-white tracking-tight">Select Extraction Mode</h2>
          <p className="text-slate-400 text-sm mt-2">
            Choose whether to manually configure parameters or utilize automated DSD optimization.
          </p>
        </div>

        {/* Side-by-side mode cards container */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-4 items-stretch">
          
          {/* Card 1: Experiment Mode */}
          <div
            onMouseEnter={() => setHoveredCard('experiment')}
            onMouseLeave={() => setHoveredCard(null)}
            onClick={() => onSelectMode('experiment')}
            className={`cursor-pointer rounded-3xl p-8 transition-all duration-300 transform flex flex-col justify-between border ${
              hoveredCard === 'experiment'
                ? 'scale-105 bg-slate-800/90 border-orange-500 shadow-2xl shadow-orange-500/20 ring-2 ring-orange-500/40'
                : hoveredCard === 'optimized'
                ? 'scale-95 opacity-60 bg-slate-900/60 border-slate-800'
                : 'bg-slate-850/80 border-slate-800 hover:border-slate-700 shadow-lg'
            }`}
          >
            <div className="space-y-6 text-left">
              <div className="w-14 h-14 rounded-2xl bg-orange-500/10 border border-orange-500/20 text-orange-400 flex items-center justify-center">
                <Sliders className="w-7 h-7" />
              </div>

              <div>
                <h3 className="text-2xl font-bold text-white group-hover:text-orange-400 transition-colors">
                  Experiment
                </h3>
                <p className="text-slate-400 text-sm mt-1">Manual Parameter Tuning</p>
              </div>

              {/* Hover Description Text (Crucial Spec Requirement) */}
              <div
                className={`transition-all duration-300 overflow-hidden ${
                  hoveredCard === 'experiment' ? 'max-h-24 opacity-100 mt-4' : 'max-h-0 opacity-0'
                }`}
              >
                <div className="p-3 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-200 text-xs leading-relaxed">
                  Manually customize temperature, pH, time, solid:liquid ratio, and ripeness.
                </div>
              </div>
            </div>

            <div className="mt-8 flex items-center justify-between pt-4 border-t border-slate-700/50">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Custom Run</span>
              <div className="flex items-center gap-1 text-sm font-semibold text-orange-400">
                <span>Configure</span>
                <ArrowRight className="w-4 h-4" />
              </div>
            </div>
          </div>

          {/* Card 2: Optimized Extraction Mode */}
          <div
            onMouseEnter={() => setHoveredCard('optimized')}
            onMouseLeave={() => setHoveredCard(null)}
            onClick={() => onSelectMode('optimized')}
            className={`cursor-pointer rounded-3xl p-8 transition-all duration-300 transform flex flex-col justify-between border ${
              hoveredCard === 'optimized'
                ? 'scale-105 bg-slate-800/90 border-purple-500 shadow-2xl shadow-purple-500/20 ring-2 ring-purple-500/40'
                : hoveredCard === 'experiment'
                ? 'scale-95 opacity-60 bg-slate-900/60 border-slate-800'
                : 'bg-slate-850/80 border-slate-800 hover:border-slate-700 shadow-lg'
            }`}
          >
            <div className="space-y-6 text-left">
              <div className="w-14 h-14 rounded-2xl bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center">
                <Wand2 className="w-7 h-7" />
              </div>

              <div>
                <h3 className="text-2xl font-bold text-white group-hover:text-purple-400 transition-colors">
                  Optimized Extraction
                </h3>
                <p className="text-slate-400 text-sm mt-1">DSD Algorithmic Tuning</p>
              </div>

              {/* Hover Description Text (Crucial Spec Requirement) */}
              <div
                className={`transition-all duration-300 overflow-hidden ${
                  hoveredCard === 'optimized' ? 'max-h-24 opacity-100 mt-4' : 'max-h-0 opacity-0'
                }`}
              >
                <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-200 text-xs leading-relaxed">
                  Select ripeness and let the DSD algorithm automatically set ideal extraction conditions.
                </div>
              </div>
            </div>

            <div className="mt-8 flex items-center justify-between pt-4 border-t border-slate-700/50">
              <span className="text-xs font-semibold uppercase tracking-wider text-purple-400">Automated</span>
              <div className="flex items-center gap-1 text-sm font-semibold text-purple-400">
                <span>Auto-Calculate</span>
                <ArrowRight className="w-4 h-4" />
              </div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
