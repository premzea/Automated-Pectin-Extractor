import React, { useState } from 'react';
import { Activity, Droplet, AlertTriangle, CheckCircle2, RefreshCw, ChevronDown, Sparkles } from 'lucide-react';

const CHANNELS = [410, 450, 480, 515, 555, 590, 630, 680];

export default function ColorimeterSoftSensorWidget({ runId, isSimulated = true }) {
  const [dilutionFactor, setDilutionFactor] = useState(5.0);
  const [carbazoleAbs, setCarbazoleAbs] = useState({
    410: 0.20, 450: 0.25, 480: 0.40, 515: 0.85,
    555: 0.70, 590: 0.15, 630: 0.05, 680: 0.03
  });
  const [copperAbs, setCopperAbs] = useState({
    410: 0.18, 450: 0.15, 480: 0.10, 515: 0.06,
    555: 0.04, 590: 0.20, 630: 0.65, 680: 0.50
  });
  const [blankAbs, setBlankAbs] = useState({
    410: 0.15, 450: 0.12, 480: 0.08, 515: 0.04,
    555: 0.02, 590: 0.01, 630: 0.01, 680: 0.02
  });

  const [activeTab, setActiveTab] = useState('carbazole');
  const [evaluating, setEvaluating] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const handleEvaluate = async () => {
    setEvaluating(true);
    setError('');
    try {
      const response = await fetch('http://127.0.0.1:5000/api/colorimeter/measure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          run_id: runId || 'ACTIVE_RUN',
          t_min: 15.0,
          dilution_factor: parseFloat(dilutionFactor) || 1.0,
          carbazole_absorbance: carbazoleAbs,
          copper_absorbance: copperAbs,
          sample_blank_absorbance: blankAbs,
          is_simulated: isSimulated
        })
      });
      if (!response.ok) {
        throw new Error(`Evaluation failed with status ${response.status}`);
      }
      const data = await response.json();
      setResult(data);
    } catch (err) {
      setError(err.message || 'Error evaluating colorimeter soft sensor');
    } finally {
      setEvaluating(false);
    }
  };

  const handleChannelChange = (spectrum, wave, val) => {
    const num = parseFloat(val) || 0.0;
    if (spectrum === 'carbazole') setCarbazoleAbs(prev => ({ ...prev, [wave]: num }));
    else if (spectrum === 'copper') setCopperAbs(prev => ({ ...prev, [wave]: num }));
    else if (spectrum === 'blank') setBlankAbs(prev => ({ ...prev, [wave]: num }));
  };

  const getCurrentSpectrum = () => {
    if (activeTab === 'carbazole') return carbazoleAbs;
    if (activeTab === 'copper') return copperAbs;
    return blankAbs;
  };

  return (
    <div className="glass-card p-6 rounded-2xl border border-cyan-500/30 bg-slate-900/60 shadow-xl space-y-6">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
              At-Line Colorimetric Soft Sensor
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-mono font-medium">
                IO RODEO 8-CH
              </span>
            </h3>
            <p className="text-xs text-slate-400">
              Matrix-corrected GalA & copper-chelate pectin assays with Beer-Lambert validation
            </p>
          </div>
        </div>

        <button
          onClick={handleEvaluate}
          disabled={evaluating}
          className="px-4 py-2 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-semibold rounded-xl shadow-lg transition-all flex items-center gap-2 disabled:opacity-50"
        >
          {evaluating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          Invert Assay Spectra
        </button>
      </div>

      {/* Tabs for developed assays vs unreacted blank */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-medium">
            <button
              onClick={() => setActiveTab('carbazole')}
              className={`px-3 py-1.5 rounded-lg transition-all ${activeTab === 'carbazole' ? 'bg-purple-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'}`}
            >
              GalA Carbazole (525nm)
            </button>
            <button
              onClick={() => setActiveTab('copper')}
              className={`px-3 py-1.5 rounded-lg transition-all ${activeTab === 'copper' ? 'bg-cyan-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'}`}
            >
              Copper-Chelate (630nm)
            </button>
            <button
              onClick={() => setActiveTab('blank')}
              className={`px-3 py-1.5 rounded-lg transition-all ${activeTab === 'blank' ? 'bg-amber-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'}`}
            >
              Unreacted Blank (Matrix)
            </button>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-400">Dilution Factor:</label>
            <input
              type="number"
              min="1"
              max="50"
              step="1"
              value={dilutionFactor}
              onChange={(e) => setDilutionFactor(e.target.value)}
              className="w-16 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-right font-mono text-cyan-300"
            />
          </div>
        </div>

        {/* 8-channel absorbance input grid */}
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
          {CHANNELS.map((nm) => (
            <div key={nm} className="bg-slate-950/80 p-2 rounded-lg border border-slate-800 text-center">
              <span className="text-[10px] font-mono text-slate-400 block mb-1">{nm} nm</span>
              <input
                type="number"
                step="0.01"
                min="0"
                max="3.0"
                value={getCurrentSpectrum()[nm] ?? 0.0}
                onChange={(e) => handleChannelChange(activeTab, nm, e.target.value)}
                className="w-full bg-slate-900 border border-slate-700/60 rounded px-1 py-0.5 text-xs text-center font-mono text-slate-100"
              />
            </div>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-900/30 border border-red-500/40 rounded-xl text-red-200 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Results panel */}
      {result && (
        <div className="space-y-4 pt-2 border-t border-slate-800">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-slate-950/60 p-4 rounded-xl border border-purple-500/20">
              <span className="text-xs text-slate-400 block mb-1">GalA Concentration (C_GalA)</span>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold font-mono text-purple-300">
                  {result.C_GalA_g_per_l}
                </span>
                <span className="text-xs font-mono text-slate-500">g/L</span>
              </div>
              <span className="text-[10px] text-slate-500 mt-1 block">
                A_net(515/555): {result.A_net_515} / {result.A_net_555} AU
              </span>
            </div>

            <div className="bg-slate-950/60 p-4 rounded-xl border border-cyan-500/20">
              <span className="text-xs text-slate-400 block mb-1">Pectin Equivalent (C_pectin)</span>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold font-mono text-cyan-300">
                  {result.C_pectin_equiv_g_per_l}
                </span>
                <span className="text-xs font-mono text-slate-500">g/L</span>
              </div>
              <span className="text-[10px] text-slate-500 mt-1 block">
                A_net(630): {result.A_net_630} AU | Turbidity(680): {result.turbidity_680}
              </span>
            </div>

            <div className="bg-slate-950/60 p-4 rounded-xl border border-emerald-500/20">
              <span className="text-xs text-slate-400 block mb-1">GalA Purity Ratio</span>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold font-mono text-emerald-300">
                  {(result.GalA_purity_index * 100).toFixed(1)}%
                </span>
                <span className="text-xs font-mono text-slate-500">GalA / Pectin</span>
              </div>
              <span className="text-[10px] text-slate-500 mt-1 block">
                {result.is_within_linear_range ? 'Linear Beer-Lambert Mode' : 'Clipping Detected'}
              </span>
            </div>
          </div>

          {/* Advisory & Warnings */}
          {result.dilution_advisory && (
            <div className="p-3 bg-amber-900/30 border border-amber-500/40 rounded-xl text-amber-200 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 text-amber-400" />
              <span>{result.dilution_advisory}</span>
            </div>
          )}

          {result.is_within_linear_range && !result.dilution_advisory && (
            <div className="p-3 bg-emerald-950/40 border border-emerald-500/30 rounded-xl text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-400" />
              <span>Spectrum quantitation within validated dynamic range (0.05 - 1.50 AU). Matrix blank corrected.</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
