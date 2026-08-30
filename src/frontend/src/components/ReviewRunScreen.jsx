import React, { useState, useEffect } from 'react';
import { ArrowLeft, Thermometer, Droplets, Activity, Clock, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, ReferenceLine } from 'recharts';

export default function ReviewRunScreen({ runConfig, onBack }) {
  const [readings, setReadings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  // Fetch historical data
  useEffect(() => {
    const fetchHistory = async () => {
      try {
        const res = await fetch(`http://127.0.0.1:5000/api/runs/${runConfig.runName}/readings?is_simulated=${runConfig.isSimulated}&max_points=250`);
        if (res.ok) {
          const data = await res.json();
          // Transform for Recharts: ensure time is in minutes from start
          if (data.length > 0) {
             const startTs = new Date(data[0].timestamp_utc).getTime();
             const mapped = data.map(d => {
               const currentTs = new Date(d.timestamp_utc).getTime();
               let t_min = (currentTs - startTs) / 60000;
               if (runConfig.isSimulated && d.timestamp_arduino !== undefined && d.timestamp_arduino !== null) {
                 t_min = d.timestamp_arduino / 60000;
               }
               return {
                 time: Number(t_min.toFixed(2)),
                 t_c: d.reactor_T_C,
                 ph: d.pH,
                 p_matrix: d.p_matrix || 0,
                 p_sol: d.p_sol || 0,
                 p_low_mw: d.p_low_mw || 0,
                 p_loss: d.p_loss || 0
               };
             });
             setReadings(mapped);
          }
        }
      } catch (e) {
        console.error("Failed to fetch historical readings", e);
      } finally {
        setIsLoading(false);
      }
    };
    fetchHistory();
  }, [runConfig]);

  const formatTime = (totalSecs) => {
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const elapsedSeconds = readings.length > 0 ? (readings[readings.length - 1].time * 60) : 0;

  return (
    <div className="flex-1 max-w-7xl w-full mx-auto p-6 space-y-6 flex flex-col relative">
      <div className="glass-card p-4 rounded-2xl border border-slate-800 flex items-center justify-between shadow-lg">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-slate-800/80 border border-slate-700 flex items-center justify-center shadow-inner">
            <Activity className="w-6 h-6 text-slate-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-white">{runConfig.runName}</h2>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold tracking-wider bg-slate-800 text-slate-400 border border-slate-700">COMPLETED</span>
              {runConfig.isSimulated && (
                <span className="px-2 py-0.5 rounded text-[10px] font-bold tracking-wider bg-purple-500/10 text-purple-400 border border-purple-500/20">SIMULATED</span>
              )}
            </div>
            <p className="text-slate-400 text-sm mt-0.5 font-mono">Device: {runConfig.deviceId}</p>
          </div>
        </div>

        <div className="flex items-center gap-6 text-sm">
          <div className="flex flex-col items-end">
            <span className="text-slate-500 font-medium">Total Duration</span>
            <span className="text-2xl font-mono font-bold text-white tracking-tight">{formatTime(Math.floor(elapsedSeconds))}</span>
          </div>
          <button onClick={onBack} className="px-5 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-bold text-xs shadow-lg transition-colors">
            Back to Dashboard
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex-1 flex items-center justify-center">
            <div className="text-slate-400 animate-pulse">Loading Historical Data...</div>
        </div>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 flex-1 min-h-0">
        <div className="lg:col-span-1 space-y-6 flex flex-col">
          <div className="glass-card p-6 rounded-2xl border border-slate-800 flex-1">
            <h3 className="text-slate-300 font-bold mb-6 flex items-center gap-2 border-b border-slate-800 pb-3">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              Target Conditions
            </h3>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-slate-900/50 p-4 rounded-xl border border-slate-800/50">
                <div className="text-slate-500 text-xs font-medium mb-1">Temperature</div>
                <div className="text-2xl font-mono text-emerald-400">{runConfig.temp}°C</div>
              </div>
              <div className="bg-slate-900/50 p-4 rounded-xl border border-slate-800/50">
                <div className="text-slate-500 text-xs font-medium mb-1">pH Level</div>
                <div className="text-2xl font-mono text-blue-400">{runConfig.ph}</div>
              </div>
              <div className="bg-slate-900/50 p-4 rounded-xl border border-slate-800/50">
                <div className="text-slate-500 text-xs font-medium mb-1">Citric Acid</div>
                <div className="text-2xl font-mono text-orange-400">{runConfig.C_citric} M</div>
              </div>
              <div className="bg-slate-900/50 p-4 rounded-xl border border-slate-800/50">
                <div className="text-slate-500 text-xs font-medium mb-1">Particle Size</div>
                <div className="text-2xl font-mono text-slate-300">{runConfig.d50_um} µm</div>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 space-y-6 flex flex-col">
          <div className="glass-card p-5 rounded-2xl border border-slate-800 flex-1 min-h-[300px] flex flex-col relative overflow-hidden">
            <h3 className="text-slate-300 font-bold text-sm mb-4 flex items-center gap-2">
              <Thermometer className="w-4 h-4 text-emerald-400" />
              Physical Parameters
            </h3>
            <div className="flex-1 w-full relative z-10">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={readings}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.5} />
                  <XAxis 
                    dataKey="time" 
                    type="number"
                    domain={[0, 'dataMax']}
                    stroke="#94a3b8" 
                    tickFormatter={(val) => (typeof val === 'number' ? val.toFixed(1) : val)}
                    label={{ value: 'Time (min)', position: 'insideBottomRight', fill: '#94a3b8', fontSize: 12 }} 
                  />
                  <YAxis yAxisId="left" stroke="#34d399" domain={[0, 100]} />
                  <YAxis yAxisId="right" orientation="right" stroke="#60a5fa" domain={[0, 14]} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: '8px' }}
                    itemStyle={{ fontFamily: 'monospace' }}
                    labelFormatter={(label) => `t = ${Number(label).toFixed(2)} min`}
                    formatter={(val) => (typeof val === 'number' ? val.toFixed(4) : val)}
                  />
                  <Legend wrapperStyle={{ paddingTop: '20px' }} />
                  <ReferenceLine y={runConfig.temp} yAxisId="left" stroke="#34d399" strokeDasharray="3 3" opacity={0.3} />
                  <ReferenceLine y={runConfig.ph} yAxisId="right" stroke="#60a5fa" strokeDasharray="3 3" opacity={0.3} />
                  
                  <Line yAxisId="left" type="linear" dataKey="t_c" name="Temperature (°C)" stroke="#34d399" strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line yAxisId="right" type="stepAfter" dataKey="ph" name="pH" stroke="#60a5fa" strokeWidth={2} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {runConfig.isSimulated && (
            <div className="glass-card p-5 rounded-2xl border border-purple-500/30 flex-1 min-h-[300px] flex flex-col bg-purple-950/10 relative overflow-hidden">
              <h3 className="text-purple-300 font-bold text-sm mb-4 flex items-center gap-2">
                <Activity className="w-4 h-4 text-purple-400" />
                Latent Chemical Pools (Digital Twin)
              </h3>
              <div className="flex-1 w-full relative z-10">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={readings}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.5} />
                    <XAxis 
                      dataKey="time" 
                      type="number"
                      domain={[0, 'dataMax']}
                      stroke="#94a3b8"
                      tickFormatter={(val) => (typeof val === 'number' ? val.toFixed(1) : val)}
                    />
                    <YAxis stroke="#94a3b8" domain={[0, 1.1]} />
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: '8px' }}
                      itemStyle={{ fontFamily: 'monospace' }}
                      labelFormatter={(label) => `t = ${Number(label).toFixed(2)} min`}
                      formatter={(val) => (typeof val === 'number' ? val.toFixed(4) : val)}
                    />
                    <Legend wrapperStyle={{ paddingTop: '20px' }} />
                    <Line type="linear" dataKey="p_matrix" name="Protopectin" stroke="#94a3b8" strokeWidth={2} dot={false} isAnimationActive={false} />
                    <Line type="linear" dataKey="p_sol" name="Soluble Pectin" stroke="#34d399" strokeWidth={3} dot={false} isAnimationActive={false} />
                    <Line type="linear" dataKey="p_low_mw" name="Degraded (Low MW)" stroke="#fbbf24" strokeWidth={2} dot={false} isAnimationActive={false} />
                    <Line type="linear" dataKey="p_loss" name="Monomers/Loss" stroke="#f87171" strokeWidth={2} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
}
