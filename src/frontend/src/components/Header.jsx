import React from 'react';
import { ArrowLeft, Database, Citrus } from 'lucide-react';

export default function Header({ currentScreen, onBack, onNavigate }) {
  const isMainScreen = currentScreen === 'main';

  return (
    <header className="w-full bg-slate-900/80 backdrop-blur-md border-b border-slate-800 sticky top-0 z-40 px-6 py-4">
      <div className="max-w-7xl mx-auto flex items-center justify-between relative">
        {/* Left Section: Back Button */}
        <div className="w-1/4 flex items-center justify-start">
          {!isMainScreen && (
            <button
              onClick={onBack}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700/60 transition-all duration-200 shadow-sm active:scale-95 group font-medium text-sm"
              title="Return to previous screen"
            >
              <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-1 text-orange-400" />
              <span>Back</span>
            </button>
          )}
        </div>

        {/* Center Section: App Title (NO SUBTITLE per user request) */}
        <div className="flex items-center gap-3 justify-center text-center">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-amber-600 flex items-center justify-center shadow-lg shadow-orange-500/20 ring-1 ring-orange-400/30">
            <Citrus className="w-6 h-6 text-white animate-pulse" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight bg-gradient-to-r from-white via-slate-100 to-orange-200 bg-clip-text text-transparent">
              PassionFruit Pectin Extractor
            </h1>
          </div>
        </div>

        {/* Right Section: Past Runs or Status */}
        <div className="w-1/4 flex items-center justify-end">
          {isMainScreen ? (
            <button
              onClick={() => onNavigate('past_runs')}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-orange-600/20 text-slate-200 hover:text-orange-300 border border-slate-700 hover:border-orange-500/50 transition-all duration-200 text-sm font-medium shadow-sm group cursor-pointer"
            >
              <Database className="w-4 h-4 text-orange-400 group-hover:scale-110 transition-transform" />
              <span>Past Runs</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-800/50 border border-slate-700/50 text-xs text-slate-400 font-mono">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>System Online</span>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
