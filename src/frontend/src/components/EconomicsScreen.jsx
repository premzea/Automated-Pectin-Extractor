import React, { useState, useEffect } from 'react';

const MARKET_PRESETS = [
  { name: "Downside / Commodity", price: 10.0 },
  { name: "Base / Colombian Industrial", price: 14.0 },
  { name: "Premium / Differentiated", price: 18.0 }
];

const DEFAULT_COSTS = {
  feedstock_usd_per_kg: 0.0,
  citric_acid_usd_per_kg: 1.20,
  water_usd_per_l: 0.002,
  electricity_usd_per_kwh: 0.15,
  thermal_energy_usd_per_mj: 0.02,
  drying_usd_per_kg_water: 0.05,
  separation_usd_per_l: 0.01,
  ethanol_usd_per_l: 3.25,
  membrane_usd_per_m2: 50.0,
  uf_electricity_usd_per_kwh: 0.15,
  purification_usd_per_kg_pectin: 2.00,
};

const FLOWSHEETS = [
  { 
    id: 'hybrid', 
    name: 'Hybrid Membrane–Solvent Precipitation Train', 
    shortName: 'Hybrid (UF/DF + 1:1 EtOH)',
    tag: 'Recommended Commercial', 
    desc: 'Microfiltration clarification followed by 10× UF/DF volume reduction and 1:1 ethanol precipitation. Drastically minimizes distillation footprint.' 
  },
  { 
    id: 'direct_drying', 
    name: 'Zero-Solvent Direct Spray Drying Train', 
    shortName: 'Zero-Solvent Direct Drying',
    tag: 'Zero Solvent / Lowest OPEX', 
    desc: 'Ultrafiltration & diafiltration purification directly followed by thermal spray drying. Completely eliminates flammable solvent infrastructure.' 
  },
  { 
    id: 'conventional', 
    name: 'Conventional Evaporative–Precipitation Train', 
    shortName: 'Conventional (2:1 EtOH)',
    tag: 'Industrial Benchmark / High OPEX', 
    desc: '80% thermal water evaporation followed by 2:1 bulk ethanol precipitation. High energy and distillation recovery load.' 
  },
  { 
    id: 'liquid_concentrate', 
    name: 'Liquid Concentrate Formulation Train', 
    shortName: 'Liquid Concentrate (Zero Drying)',
    tag: 'Nutraceutical / Lowest Energy', 
    desc: 'Ultrafiltration isolation to a liquid concentrate. Bypasses final thermal drying entirely, drastically cutting energy costs.' 
  },
];

const ROUTES = FLOWSHEETS; // Alias for backward compatibility

export default function EconomicsScreen() {
  const [costs, setCosts] = useState(DEFAULT_COSTS);
  const [marketPricing, setMarketPricing] = useState({ preset_name: "Base / Colombian Industrial", custom_price_usd_per_kg: null });
  const [yieldKg, setYieldKg] = useState(0.18); // 18% realistic passion fruit peel yield
  const [targetPh, setTargetPh] = useState(2.2);
  const [liquidRatio, setLiquidRatio] = useState(15.0);
  const [route, setRoute] = useState('hybrid');
  const [results, setResults] = useState(null);

  const calculateEconomics = async () => {
    try {
      const res = await fetch("http://127.0.0.1:5000/api/economics/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cost_assumptions: costs,
          market_pricing: marketPricing,
          yield_kg_per_kg_peel: yieldKg,
          batch_kg: 1000.0,
          route: route,
          target_ph: targetPh,
          liquid_ratio: liquidRatio
        })
      });
      const data = await res.json();
      setResults(data);
    } catch (err) {
      console.error("Failed to evaluate economics", err);
    }
  };

  useEffect(() => {
    calculateEconomics();
  }, [costs, marketPricing, yieldKg, route, targetPh, liquidRatio]);

  const handleCostChange = (key, val) => {
    setCosts({ ...costs, [key]: parseFloat(val) || 0 });
  };

  const handleMarketChange = (val) => {
    if (val === 'custom') {
      setMarketPricing({ preset_name: null, custom_price_usd_per_kg: 14.0 });
    } else {
      setMarketPricing({ preset_name: val, custom_price_usd_per_kg: null });
    }
  };

  return (
    <div className="flex-1 p-6 md:p-8 max-w-7xl mx-auto w-full flex flex-col gap-6 overflow-y-auto">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-extrabold text-white mt-1">Techno-Economic Analysis</h1>
          <p className="text-slate-400 text-sm mt-1">
            Define market scenarios and unit costs to determine process break-even and optimization targets.
          </p>
        </div>
      </div>
      
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-6">
          <div className="glass-card p-5 rounded-2xl border border-slate-800 space-y-3">
            <h2 className="text-xs font-bold text-slate-300 border-b border-slate-800/80 pb-2">Market Pricing</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Scenario Preset</label>
                <select 
                  className="w-full border border-slate-700 bg-slate-900 text-slate-200 rounded p-2 mt-1"
                  value={marketPricing.preset_name || 'custom'}
                  onChange={(e) => handleMarketChange(e.target.value)}
                >
                  {MARKET_PRESETS.map(p => (
                    <option key={p.name} value={p.name}>{p.name} (${p.price}/kg)</option>
                  ))}
                  <option value="custom">Custom...</option>
                </select>
              </div>
              
              {marketPricing.preset_name === null && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Custom Price (USD/kg)</label>
                  <input 
                    type="number" step="0.5" 
                    className="w-full border border-slate-700 bg-slate-900 text-slate-200 rounded p-2 mt-1"
                    value={marketPricing.custom_price_usd_per_kg || 14}
                    onChange={(e) => setMarketPricing({ ...marketPricing, custom_price_usd_per_kg: parseFloat(e.target.value) })}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="glass-card p-5 rounded-2xl border border-slate-800 space-y-3">
            <h2 className="text-xs font-bold text-slate-300 border-b border-slate-800/80 pb-2">Process & Yield Assumptions</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Purified Yield (%)</label>
                <input 
                  type="number" step="0.5" min="0" max="100"
                  className="w-full border border-slate-700 bg-slate-900 text-slate-200 rounded p-2 text-sm"
                  value={yieldKg * 100}
                  onChange={(e) => setYieldKg(parseFloat(e.target.value) / 100.0)}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Target pH</label>
                <input 
                  type="number" step="0.05" min="1.5" max="4.0"
                  className="w-full border border-slate-700 bg-slate-900 text-slate-200 rounded p-2 text-sm"
                  value={targetPh}
                  onChange={(e) => setTargetPh(parseFloat(e.target.value) || 2.2)}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Liquid Ratio (L:kg)</label>
                <input 
                  type="number" step="1" min="5" max="40"
                  className="w-full border border-slate-700 bg-slate-900 text-slate-200 rounded p-2 text-sm"
                  value={liquidRatio}
                  onChange={(e) => setLiquidRatio(parseFloat(e.target.value) || 15.0)}
                />
              </div>
            </div>
            <p className="text-[10px] text-slate-500 mt-1">
              Simulates a 1,000 kg batch of dry peel. Acid consumption scales thermodynamically with target pH.
            </p>
          </div>
        </div>

        <div className="space-y-6">
          <div className="glass-card p-5 rounded-2xl border border-slate-800 space-y-3">
            <h2 className="text-xs font-bold text-slate-300 border-b border-slate-800/80 pb-2">Unit Cost Assumptions</h2>
            <div className="grid grid-cols-2 gap-4">
              {Object.entries(costs).map(([key, val]) => (
                <div key={key}>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    {key.replace(/_/g, ' ')}
                  </label>
                  <input 
                    type="number" step="0.01"
                    className="w-full border border-slate-700 bg-slate-900 text-slate-200 rounded p-1.5 text-sm"
                    value={val}
                    onChange={(e) => handleCostChange(key, e.target.value)}
                    disabled={key === 'feedstock_usd_per_kg'}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Downstream Process Train Selection (Positioned directly above the cost metrics it impacts) */}
      <div className="glass-card p-6 rounded-2xl border border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-slate-800/80 pb-3">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <span>Downstream Process Train (DSP Flowsheet)</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Select a separation flowsheet to immediately evaluate its mass balance, solvent loss, and net margin below.
            </p>
          </div>
          <span className="text-xs font-mono text-cyan-400 bg-cyan-950/40 px-2.5 py-1 rounded border border-cyan-800/40 self-start sm:self-auto">
            Active: {FLOWSHEETS.find(r => r.id === route)?.shortName}
          </span>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 pt-1">
          {FLOWSHEETS.map((r) => {
            const isSelected = route === r.id;
            return (
              <div
                key={r.id}
                onClick={() => setRoute(r.id)}
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? 'bg-blue-600/15 border-blue-500 shadow-lg shadow-blue-950/40 ring-1 ring-blue-500/50'
                    : 'bg-slate-900/60 border-slate-800 hover:border-slate-700 hover:bg-slate-800/40'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className={`text-sm font-bold ${isSelected ? 'text-white' : 'text-slate-200'}`}>
                      {r.shortName}
                    </span>
                    <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold border ${
                      isSelected
                        ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}>
                      {r.tag}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed mb-3">
                    {r.desc}
                  </p>
                </div>
                
                <div className="pt-2.5 border-t border-slate-800/70 flex items-center gap-2.5">
                  <input 
                    type="radio" 
                    id={`route-${r.id}`}
                    name="separation_route" 
                    checked={isSelected} 
                    onChange={() => setRoute(r.id)}
                    className="accent-blue-500 cursor-pointer w-4 h-4"
                  />
                  <label 
                    htmlFor={`route-${r.id}`}
                    className={`text-xs font-semibold cursor-pointer ${isSelected ? 'text-blue-400' : 'text-slate-400'}`}
                  >
                    {isSelected ? 'Active Selection' : 'Select Flowsheet'}
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {results && (
        <div className="glass-card p-6 rounded-2xl border border-slate-800">
          <h2 className="text-lg font-bold text-slate-200 mb-4">Batch Economics (1 Tonne Scale)</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-800">
              <div className="text-[10px] text-slate-500">Finished Pectin</div>
              <div className="text-2xl font-bold text-slate-200">{results.kg_finished_pectin.toFixed(1)} kg</div>
            </div>
            <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-800">
              <div className="text-[10px] text-slate-500">Revenue</div>
              <div className="text-2xl font-bold text-emerald-400">${results.revenue_usd.toFixed(2)}</div>
            </div>
            <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-800">
              <div className="text-[10px] text-slate-500">Total Process Cost</div>
              <div className="text-2xl font-bold text-red-400">${results.total_process_cost_usd.toFixed(2)}</div>
              <div className="text-[10px] text-slate-400 mt-1 flex justify-between">
                <span>Upstream: ${results.upstream_cost_usd?.toFixed(0) || '0'}</span>
                <span>Downstream: ${results.downstream_cost_usd?.toFixed(0) || '0'}</span>
              </div>
            </div>
            <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-800">
              <div className="text-[10px] text-slate-500">Economic Contribution</div>
              <div className={`text-2xl font-bold ${results.economic_contribution_usd >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                ${results.economic_contribution_usd.toFixed(2)}
              </div>
            </div>
          </div>
          
          <div className="mt-6 p-4 bg-cyan-950/40 text-cyan-200 rounded-xl border border-cyan-800/40 flex items-center gap-2">
            <span className="text-xl">⚖️</span>
            <span><strong>Break-Even Cost Limit:</strong> The maximum allowable processing cost per tonne to break even at this yield is <strong>${results.break_even_max_process_cost_usd.toFixed(2)}</strong>.</span>
          </div>

          {/* Upstream & Downstream Physical Flow Breakdown */}
          <div className="mt-6 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-2">Upstream Reactor Consumption</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="bg-slate-900/40 p-3 rounded-lg border border-slate-800/50">
                  <div className="text-[10px] text-slate-500 uppercase">Extraction Water</div>
                  <div className="font-mono text-sm text-cyan-400">{(results.water_used_l || 15000).toLocaleString()} L</div>
                </div>
                <div className="bg-slate-900/40 p-3 rounded-lg border border-slate-800/50">
                  <div className="text-[10px] text-slate-500 uppercase">Citric Acid Needed (at pH {targetPh})</div>
                  <div className="font-mono text-sm text-yellow-400">{(results.citric_acid_used_kg || 0).toFixed(1)} kg</div>
                </div>
                <div className="bg-slate-900/40 p-3 rounded-lg border border-slate-800/50">
                  <div className="text-[10px] text-slate-500 uppercase">Acid Reagent Cost</div>
                  <div className="font-mono text-sm text-slate-300">${((results.citric_acid_used_kg || 0) * costs.citric_acid_usd_per_kg).toFixed(2)}</div>
                </div>
                <div className="bg-slate-900/40 p-3 rounded-lg border border-slate-800/50">
                  <div className="text-[10px] text-slate-500 uppercase">Upstream Reactor OPEX</div>
                  <div className="font-mono text-sm text-red-400">${(results.upstream_cost_usd || 0).toFixed(2)}</div>
                </div>
              </div>
            </div>

            {results.downstream_breakdown && (
              <div>
                <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-2">Downstream Flowsheet Mass & Energy Balance</h3>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  <div className="bg-slate-900/40 p-3 rounded-lg border border-slate-800/50">
                    <div className="text-[10px] text-slate-500 uppercase">Ethanol Lost</div>
                    <div className="font-mono text-sm text-slate-300">{results.downstream_breakdown.ethanol_consumed_l.toFixed(0)} L</div>
                  </div>
                  <div className="bg-slate-900/40 p-3 rounded-lg border border-slate-800/50">
                    <div className="text-[10px] text-slate-500 uppercase">Membrane Area</div>
                    <div className="font-mono text-sm text-slate-300">{results.downstream_breakdown.membrane_area_m2.toFixed(1)} m²</div>
                  </div>
                  <div className="bg-slate-900/40 p-3 rounded-lg border border-slate-800/50">
                    <div className="text-[10px] text-slate-500 uppercase">Evaporated H2O</div>
                    <div className="font-mono text-sm text-slate-300">{results.downstream_breakdown.evaporation_water_kg.toFixed(0)} kg</div>
                  </div>
                  <div className="bg-slate-900/40 p-3 rounded-lg border border-slate-800/50">
                    <div className="text-[10px] text-slate-500 uppercase">Drying Load</div>
                    <div className="font-mono text-sm text-slate-300">{results.downstream_breakdown.drying_water_kg.toFixed(0)} kg</div>
                  </div>
                  <div className="bg-slate-900/40 p-3 rounded-lg border border-slate-800/50">
                    <div className="text-[10px] text-slate-500 uppercase">Downstream OPEX</div>
                    <div className="font-mono text-sm text-red-400">${results.downstream_breakdown.downstream_cost_usd.toFixed(2)}</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
