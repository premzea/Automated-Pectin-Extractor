import React, { useState, useEffect } from 'react';
import { Calendar, Database, Eye, Edit3, Save, X, Activity, Play, StopCircle, Trash2, Sliders, CheckCircle2, History } from 'lucide-react';

export default function PastRunsScreen({ 
  pastRuns = [], 
  onUpdatePastRun,
  onResumeRun,
  onReviewRun,
  onDeleteRun,
  onDeactivateRun
}) {
  // Database runs state
  const [dbRuns, setDbRuns] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  // Search & Filtering state
  const [searchId, setSearchId] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'COMPLETED'
  
  // Date filter popup state
  const [showDateFilter, setShowDateFilter] = useState(false);
  const [filterYear, setFilterYear] = useState('');
  const [filterMonth, setFilterMonth] = useState('');
  const [filterDay, setFilterDay] = useState('');

  // Selected Run Modal state
  const [selectedRun, setSelectedRun] = useState(null);
  const [runToDelete, setRunToDelete] = useState(null);
  const [showSensorLogModal, setShowSensorLogModal] = useState(false);
  const [sensorLogsData, setSensorLogsData] = useState([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  
  // Editing state inside Run Details modal
  const [isEditing, setIsEditing] = useState(false);
  const [editPectinMass, setEditPectinMass] = useState(0);
  const [editQuality, setEditQuality] = useState('');

  // Fetch sensor readings for the selected run from backend database
  const handleOpenSensorLogs = async (run = selectedRun) => {
    if (!run) return;
    setShowSensorLogModal(true);
    setIsLoadingLogs(true);
    try {
      const res = await fetch(`http://127.0.0.1:5000/api/runs/${run.id}/readings?is_simulated=${run.is_simulated}&max_points=100`);
      if (res.ok) {
        const data = await res.json();
        if (data.length > 0) {
          const startTs = new Date(data[0].timestamp_utc).getTime();
          const mapped = data.map((d) => {
            let t_min = (new Date(d.timestamp_utc).getTime() - startTs) / 60000;
            if (run.is_simulated && d.timestamp_arduino !== undefined && d.timestamp_arduino !== null) {
              t_min = d.timestamp_arduino / 60000;
            }
            return {
              time: `${t_min.toFixed(2)} min`,
              timestamp: d.timestamp_utc ? d.timestamp_utc.slice(11, 19) : '--',
              temp: d.reactor_T_C !== undefined && d.reactor_T_C !== null ? Number(d.reactor_T_C).toFixed(2) : '--',
              ph: d.pH !== undefined && d.pH !== null ? Number(d.pH).toFixed(2) : '--',
              conductivity: d.conductivity !== undefined && d.conductivity !== null ? Number(d.conductivity).toFixed(1) : '--',
              lux: d.lux !== undefined && d.lux !== null ? Number(d.lux).toFixed(1) : '--',
              p_sol: d.p_sol !== undefined && d.p_sol !== null ? `${(Number(d.p_sol) * 100).toFixed(2)}%` : null
            };
          });
          setSensorLogsData(mapped);
        } else if (run.sensorLogs && run.sensorLogs.length > 0) {
          setSensorLogsData(run.sensorLogs);
        } else {
          setSensorLogsData([]);
        }
      }
    } catch (e) {
      console.error("Failed to load sensor readings", e);
      setSensorLogsData(run.sensorLogs || []);
    } finally {
      setIsLoadingLogs(false);
    }
  };

  // Fetch runs from backend database
  const fetchRuns = async () => {
    try {
      const res = await fetch("http://127.0.0.1:5000/api/runs/recent?limit=100");
      if (res.ok) {
        const data = await res.json();
        setDbRuns(data);
      }
    } catch (e) {
      console.error("Failed to fetch database runs", e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRuns();
    const interval = setInterval(fetchRuns, 4000);
    return () => clearInterval(interval);
  }, []);

  // Format runs: unify backend dbRuns and passed pastRuns
  const allRuns = React.useMemo(() => {
    // Map dbRuns to standard format
    const formattedDbRuns = dbRuns.map(r => {
      const config = JSON.parse(r.config_json || "{}");
      const dateStr = r.start_time ? r.start_time.slice(0, 10) : new Date().toISOString().slice(0, 10);
      return {
        id: r.run_id,
        run_id: r.run_id,
        name: r.run_id,
        date: dateStr,
        device_id: r.device_id,
        status: r.status || "COMPLETED",
        is_simulated: r.is_simulated || false,
        rawRun: r,
        estimated: {
          peelMass: config.peelMass,
          time: config.time,
          peakYieldTime: config.peakYieldTime || config.peakTime,
          ph: config.ph,
          temp: config.temp,
          lsr: config.lsr,
          ripeness: config.ripeness,
          C_citric: config.C_citric,
          d50_um: config.d50_um,
          estYield: config.estYield || config.pectinYield,
          estQuality: config.estQuality
        },
        results: {
          peelMass: config.peelMass || 40,
          pectinMass: 0,
          quality: "Pending Analysis",
          yield: 0
        }
      };
    });

    // Merge in any custom in-memory pastRuns not already in dbRuns
    const existingIds = new Set(formattedDbRuns.map(r => r.id));
    const extraRuns = pastRuns.filter(r => !existingIds.has(r.id));

    return [...formattedDbRuns, ...extraRuns];
  }, [dbRuns, pastRuns]);

  // Filter runs logic
  const filteredRuns = allRuns.filter((run) => {
    // Status filter
    if (statusFilter === 'ACTIVE' && run.status !== 'RUNNING') return false;
    if (statusFilter === 'COMPLETED' && run.status === 'RUNNING') return false;

    // ID / Name filter
    if (searchId && !run.id.toLowerCase().includes(searchId.toLowerCase())) {
      return false;
    }

    // Date filter (Year, Month, Day)
    if (filterYear || filterMonth || filterDay) {
      const [y, m, d] = (run.date || '').split('-');
      if (filterYear && y !== filterYear) return false;
      if (filterMonth && m !== filterMonth.padStart(2, '0')) return false;
      if (filterDay && d !== filterDay.padStart(2, '0')) return false;
    }
    return true;
  });

  const hasActiveFilter = Boolean(searchId || filterYear || filterMonth || filterDay || statusFilter !== 'ALL');

  // Open Run Details
  const handleOpenRun = (run) => {
    setSelectedRun(run);
    setEditPectinMass(run.results?.pectinMass || 0);
    setEditQuality(run.results?.quality || 'Pending Analysis');
    setIsEditing(false);
  };

  // Double-click "Edit" or click "Edit" label
  const handleStartEdit = () => {
    setIsEditing(true);
  };

  // Save changes & auto-recalculate Yield
  const handleSaveEdit = () => {
    if (!selectedRun) return;

    const newPectin = parseFloat(editPectinMass) || 0;
    const peel = selectedRun.results?.peelMass || selectedRun.estimated?.peelMass || 1;
    const newYield = peel > 0 ? Number(((newPectin / peel) * 100).toFixed(2)) : 0;

    const updatedRun = {
      ...selectedRun,
      results: {
        ...selectedRun.results,
        pectinMass: newPectin,
        quality: editQuality,
        yield: newYield
      }
    };

    if (onUpdatePastRun) onUpdatePastRun(updatedRun);
    setSelectedRun(updatedRun);
    setIsEditing(false);
  };

  return (
    <div className="flex-1 max-w-7xl w-full mx-auto p-6 space-y-6 flex flex-col justify-between">
      <div className="space-y-6">
        
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-800 pb-4 gap-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-orange-400">Archive & Execution History</span>
            <h2 className="text-3xl font-bold text-white tracking-tight mt-1">Past Runs Database</h2>
          </div>

          <div className="flex items-center gap-3">
            {/* Status Filter Tabs */}
            <div className="flex bg-slate-900 p-1 rounded-xl border border-slate-800 text-xs font-medium">
              <button
                onClick={() => setStatusFilter('ALL')}
                className={`px-3 py-1.5 rounded-lg transition-colors ${statusFilter === 'ALL' ? 'bg-orange-500 text-white font-bold' : 'text-slate-400 hover:text-white'}`}
              >
                All ({allRuns.length})
              </button>
              <button
                onClick={() => setStatusFilter('ACTIVE')}
                className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${statusFilter === 'ACTIVE' ? 'bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/40' : 'text-slate-400 hover:text-white'}`}
              >
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Active ({allRuns.filter(r => r.status === 'RUNNING').length})
              </button>
              <button
                onClick={() => setStatusFilter('COMPLETED')}
                className={`px-3 py-1.5 rounded-lg transition-colors ${statusFilter === 'COMPLETED' ? 'bg-slate-800 text-white font-bold' : 'text-slate-400 hover:text-white'}`}
              >
                Completed ({allRuns.filter(r => r.status !== 'RUNNING').length})
              </button>
            </div>
          </div>
        </div>

        {/* Filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <input
              type="text"
              value={searchId}
              onChange={(e) => setSearchId(e.target.value)}
              placeholder="Search by Run ID..."
              className="w-full bg-slate-900 border border-slate-800 focus:border-orange-500 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none font-mono"
            />
          </div>

          <div className="flex items-center gap-3">
            {hasActiveFilter && (
              <button
                onClick={() => {
                  setSearchId('');
                  setStatusFilter('ALL');
                  setFilterYear('');
                  setFilterMonth('');
                  setFilterDay('');
                }}
                className="text-xs text-orange-400 hover:text-orange-300 underline font-medium"
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>

        {/* Runs List Table */}
        <div className="glass-card rounded-2xl border border-slate-800 overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-slate-900/90 text-slate-300 border-b border-slate-800">
                  
                  {/* Date Header with Filter Dropdown */}
                  <th className="py-3.5 px-6 font-semibold relative">
                    <div className="flex items-center justify-between gap-2">
                      <span>Date</span>
                      <button
                        onClick={() => setShowDateFilter(!showDateFilter)}
                        className={`p-1.5 rounded-lg border transition-colors ${
                          filterYear || filterMonth || filterDay
                            ? 'bg-orange-500/20 text-orange-400 border-orange-500/40'
                            : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
                        }`}
                        title="Filter by Date"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Date Filter Dropdown */}
                    {showDateFilter && (
                      <div className="absolute top-12 left-6 z-30 bg-slate-900 border border-slate-700 rounded-xl p-3 shadow-2xl space-y-2 text-xs font-mono min-w-[200px]">
                        <div className="flex items-center justify-between pb-1 border-b border-slate-800">
                          <span className="font-bold text-white">Filter Date</span>
                          <button onClick={() => setShowDateFilter(false)} className="text-slate-400 hover:text-white">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="space-y-2">
                          <div>
                            <label className="block text-slate-400 text-[10px] mb-0.5">Year</label>
                            <input
                              type="text"
                              value={filterYear}
                              onChange={(e) => setFilterYear(e.target.value)}
                              placeholder="2026"
                              className="w-full bg-slate-950 border border-slate-800 rounded px-2 py-1 text-white"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-slate-400 text-[10px] mb-0.5">Month</label>
                              <input
                                type="text"
                                value={filterMonth}
                                onChange={(e) => setFilterMonth(e.target.value)}
                                placeholder="08"
                                className="w-full bg-slate-950 border border-slate-800 rounded px-2 py-1 text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-slate-400 text-[10px] mb-0.5">Day</label>
                              <input
                                type="text"
                                value={filterDay}
                                onChange={(e) => setFilterDay(e.target.value)}
                                placeholder="29"
                                className="w-full bg-slate-950 border border-slate-800 rounded px-2 py-1 text-white"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="pt-1 flex justify-end gap-2">
                          <button
                            onClick={() => {
                              setFilterYear('');
                              setFilterMonth('');
                              setFilterDay('');
                            }}
                            className="px-2 py-1 bg-slate-800 text-slate-400 hover:text-white rounded"
                          >
                            Reset
                          </button>
                        </div>
                      </div>
                    )}
                  </th>

                  <th className="py-3.5 px-6 font-semibold">Run ID</th>
                  <th className="py-3.5 px-6 font-semibold">Status</th>
                  <th className="py-3.5 px-6 font-semibold">Target Conditions</th>
                  <th className="py-3.5 px-6 text-right font-semibold">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-800">
                {filteredRuns.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500 font-mono">
                      No runs found in database. Start a new run to log data.
                    </td>
                  </tr>
                ) : (
                  filteredRuns.map((run) => {
                    const isRunning = run.status === 'RUNNING';
                    const est = run.estimated || {};
                    return (
                      <tr
                        key={run.id}
                        className="hover:bg-slate-800/40 transition-colors group"
                      >
                        <td className="py-4 px-6 text-slate-300 font-mono text-xs">{run.date}</td>
                        
                        <td className="py-4 px-6 font-mono font-bold text-orange-400">
                          <div className="flex items-center gap-2">
                            <span>{run.id}</span>
                            {run.is_simulated && (
                              <span className="text-[10px] text-purple-300 border border-purple-500/30 bg-purple-500/10 px-1.5 py-0.5 rounded font-sans">
                                SIM
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-500 font-normal block font-sans mt-0.5">
                            Device: {run.device_id || 'SIM-1'}
                          </span>
                        </td>

                        <td className="py-4 px-6">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono ${
                            isRunning 
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 font-bold' 
                              : 'bg-slate-800 text-slate-400 border border-slate-700'
                          }`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${isRunning ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`} />
                            {isRunning ? 'ACTIVE' : 'COMPLETED'}
                          </span>
                        </td>

                        <td className="py-4 px-6">
                          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                            {est.temp !== undefined && (
                              <span className="bg-slate-900 px-2 py-0.5 rounded border border-slate-800 text-slate-300">
                                {est.temp}°C
                              </span>
                            )}
                            {est.ph !== undefined && (
                              <span className="bg-slate-900 px-2 py-0.5 rounded border border-slate-800 text-slate-300">
                                pH {est.ph}
                              </span>
                            )}
                            {est.peelMass !== undefined && (
                              <span className="bg-slate-900 px-2 py-0.5 rounded border border-slate-800 text-slate-300">
                                {est.peelMass}g
                              </span>
                            )}
                            {est.ripeness && (
                              <span className="bg-slate-900 px-2 py-0.5 rounded border border-slate-800 text-slate-400 truncate max-w-[120px]">
                                {est.ripeness}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-4 px-6 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {/* Delete button */}
                            <button
                              onClick={() => setRunToDelete(run.rawRun || { run_id: run.id, is_simulated: run.is_simulated, device_id: run.device_id })}
                              className="p-2 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                              title="Delete Run from Database"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>

                            {/* If Running: Monitor & Stop */}
                            {isRunning ? (
                              <>
                                <button
                                  onClick={() => onDeactivateRun && onDeactivateRun(run.rawRun || { run_id: run.id, is_simulated: run.is_simulated, device_id: run.device_id })}
                                  className="p-2 bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 rounded-lg transition-colors"
                                  title="Stop Active Run"
                                >
                                  <StopCircle className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => onResumeRun && onResumeRun(run.rawRun || { run_id: run.id, is_simulated: run.is_simulated, device_id: run.device_id, start_time: run.date })}
                                  className="px-3.5 py-1.5 bg-emerald-500/20 hover:bg-emerald-500/40 text-emerald-300 font-bold rounded-lg text-xs transition-colors flex items-center gap-1.5"
                                >
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                  <span>Monitor</span>
                                </button>
                              </>
                            ) : (
                              <>
                                {/* Details Modal Button */}
                                <button
                                  onClick={() => handleOpenRun(run)}
                                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold transition-colors flex items-center gap-1.5"
                                  title="Target Conditions & Lab Results"
                                >
                                  <Sliders className="w-3.5 h-3.5" />
                                  <span>Target & Results</span>
                                </button>

                                {/* Telemetry Review Button */}
                                <button
                                  onClick={() => onReviewRun && onReviewRun(run.rawRun || { run_id: run.id, is_simulated: run.is_simulated, device_id: run.device_id, start_time: run.date })}
                                  className="px-3 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600/40 text-purple-300 border border-purple-500/30 text-xs font-semibold transition-colors flex items-center gap-1.5"
                                  title="View Telemetry Curves"
                                >
                                  <Activity className="w-3.5 h-3.5" />
                                  <span>Telemetry</span>
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

      </div>

      {/* Run Details Modal / View */}
      {selectedRun && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="glass-panel max-w-4xl w-full rounded-3xl p-6 border border-slate-700 shadow-2xl space-y-6 relative max-h-[90vh] overflow-y-auto animate-in zoom-in-95">
            
            <button
              onClick={() => setSelectedRun(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-2 rounded-lg hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Modal Header */}
            <div className="border-b border-slate-800 pb-3">
              <span className="text-xs font-mono text-orange-400 font-bold">{selectedRun.id}</span>
              <h3 className="text-2xl font-bold text-white">{selectedRun.name}</h3>
              <p className="text-xs text-slate-400 font-mono mt-0.5">Execution Date: {selectedRun.date}</p>
            </div>

            {/* 1. Target Conditions (Estimated Parameters) Card */}
            <div className="glass-card p-4 rounded-2xl border border-slate-800 space-y-2">
              <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Target Conditions & Model Estimates</h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className="text-orange-400 border-b border-slate-800">
                      <th className="py-2 px-3 bg-orange-500/10 rounded-l-lg font-bold">Peel Mass</th>
                      <th className="py-2 px-3">Time</th>
                      <th className="py-2 px-3">pH</th>
                      <th className="py-2 px-3">Temp</th>
                      <th className="py-2 px-3">LSR</th>
                      <th className="py-2 px-3">Ripeness</th>
                      <th className="py-2 px-3">Citric Acid</th>
                      <th className="py-2 px-3">Particle Size</th>
                      <th className="py-2 px-3 text-purple-300 bg-purple-500/10">Peak Yield Time</th>
                      <th className="py-2 px-3 text-purple-300 bg-purple-500/10">Estimated Pectin Yield</th>
                      <th className="py-2 px-3 rounded-r-lg text-purple-300 bg-purple-500/10">Estimated Quality</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="text-white">
                      <td className="py-3 px-3 text-white">
                        {selectedRun.estimated?.peelMass !== undefined ? `${selectedRun.estimated.peelMass} g` : (selectedRun.results?.peelMass !== undefined ? `${selectedRun.results.peelMass} g` : '--')}
                      </td>
                      <td className="py-3 px-3 text-slate-300">
                        {selectedRun.estimated?.time !== undefined ? `${selectedRun.estimated.time} min` : '--'}
                      </td>
                      <td className="py-3 px-3 text-slate-300">
                        {selectedRun.estimated?.ph ?? '--'}
                      </td>
                      <td className="py-3 px-3 text-slate-300">
                        {selectedRun.estimated?.temp !== undefined ? `${selectedRun.estimated.temp} °C` : '--'}
                      </td>
                      <td className="py-3 px-3 text-slate-300">
                        {selectedRun.estimated?.lsr !== undefined ? `${selectedRun.estimated.lsr} L/kg` : '--'}
                      </td>
                      <td className="py-3 px-3 text-slate-300">
                        {selectedRun.estimated?.ripeness ?? '--'}
                      </td>
                      <td className="py-3 px-3 text-slate-300">
                        {selectedRun.estimated?.C_citric !== undefined ? `${selectedRun.estimated.C_citric} M` : '0.05 M'}
                      </td>
                      <td className="py-3 px-3 text-slate-300">
                        {selectedRun.estimated?.d50_um !== undefined ? `${selectedRun.estimated.d50_um} μm` : '300 μm'}
                      </td>
                      <td className="py-3 px-3 text-purple-200 font-bold bg-purple-500/5">
                        {selectedRun.estimated?.peakYieldTime !== undefined 
                          ? `${selectedRun.estimated.peakYieldTime} min` 
                          : (selectedRun.estimated?.peakTime !== undefined 
                              ? `${selectedRun.estimated.peakTime} min` 
                              : '--')}
                      </td>
                      <td className="py-3 px-3 text-purple-200 font-bold bg-purple-500/5">
                        {selectedRun.estimated?.estYield !== undefined 
                          ? `${selectedRun.estimated.estYield}%` 
                          : (selectedRun.estimated?.pectinYield !== undefined 
                              ? `${selectedRun.estimated.pectinYield}%` 
                              : '--')}
                      </td>
                      <td className="py-3 px-3 text-purple-300 bg-purple-500/5">
                        {selectedRun.estimated?.estQuality || selectedRun.estimated?.quality || '--'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* 2. Run Results Table (Double-Click Editable) */}
            <div className="glass-card p-5 rounded-2xl border border-slate-800 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <h4 className="text-sm font-bold text-white">Run Results</h4>
                
                {/* "Edit" Label with double-click interaction indicator */}
                <button
                  onDoubleClick={handleStartEdit}
                  onClick={handleStartEdit}
                  className="flex items-center gap-1.5 text-xs text-orange-400 hover:text-orange-300 bg-orange-500/10 px-3 py-1 rounded-lg border border-orange-500/30 font-medium cursor-pointer transition-colors"
                  title="Double-click to edit Pectin Mass and Quality"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit (Double-Click)</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className="text-slate-400 border-b border-slate-800 bg-slate-900/50">
                      <th className="py-2.5 px-3">Peel Mass (Read-only)</th>
                      <th className="py-2.5 px-3">Pectin Mass (g)</th>
                      <th className="py-2.5 px-3">Quality</th>
                      <th className="py-2.5 px-3 font-bold text-orange-400">Yield (%) (Auto-Calculated)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="text-white">
                      {/* Peel Mass (Read-only) */}
                      <td className="py-3 px-3 text-slate-300">{selectedRun.results.peelMass} g</td>

                      {/* Pectin Mass (Editable) */}
                      <td className="py-3 px-3">
                        {isEditing ? (
                          <input
                            type="number"
                            step="0.01"
                            value={editPectinMass}
                            onChange={(e) => setEditPectinMass(e.target.value)}
                            className="bg-slate-950 border border-orange-500 rounded px-2 py-1 text-white font-mono text-xs w-24 focus:outline-none"
                          />
                        ) : (
                          <span>{selectedRun.results.pectinMass} g</span>
                        )}
                      </td>

                      {/* Quality (Editable) */}
                      <td className="py-3 px-3">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editQuality}
                            onChange={(e) => setEditQuality(e.target.value)}
                            className="bg-slate-950 border border-orange-500 rounded px-2 py-1 text-white font-mono text-xs w-48 focus:outline-none"
                          />
                        ) : (
                          <span>{selectedRun.results.quality}</span>
                        )}
                      </td>

                      {/* Yield (Read-only; auto-calculated) */}
                      <td className="py-3 px-3 font-bold text-emerald-400 text-sm">
                        {isEditing ? (
                          <span>
                            {selectedRun.results.peelMass > 0
                              ? ((parseFloat(editPectinMass || 0) / selectedRun.results.peelMass) * 100).toFixed(2)
                              : 0}%
                          </span>
                        ) : (
                          <span>{selectedRun.results.yield}%</span>
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Edit Save / Cancel controls at bottom right */}
              {isEditing && (
                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    onClick={() => setIsEditing(false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSaveEdit}
                    className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-xs shadow-lg shadow-emerald-500/20"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Results</span>
                  </button>
                </div>
              )}
            </div>

            {/* 3. View Sensor Readings & Full Telemetry Actions */}
            <div className="pt-2 flex flex-col sm:flex-row gap-3">
              <button
                onClick={() => handleOpenSensorLogs(selectedRun)}
                className="flex-1 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white font-semibold text-xs border border-slate-700 flex items-center justify-center gap-2 transition-colors"
              >
                <Activity className="w-4 h-4 text-orange-400" />
                <span>View Raw Sensor Log Table</span>
              </button>

              <button
                onClick={() => {
                  setSelectedRun(null);
                  if (onReviewRun) onReviewRun(selectedRun.rawRun || selectedRun);
                }}
                className="flex-1 py-3 rounded-xl bg-purple-600/20 hover:bg-purple-600/40 text-purple-300 border border-purple-500/30 font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
              >
                <Activity className="w-4 h-4 text-purple-400" />
                <span>Open Full Interactive Telemetry</span>
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Historic Sensor Log Modal Popup */}
      {showSensorLogModal && selectedRun && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="glass-panel max-w-3xl w-full rounded-3xl p-6 border border-slate-700 shadow-2xl space-y-4 relative animate-in zoom-in-95 max-h-[85vh] flex flex-col">
            <button
              onClick={() => setShowSensorLogModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-2 rounded-lg hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-3 text-orange-400">
                <Activity className="w-5 h-5" />
                <div>
                  <h3 className="font-bold text-white text-base">Recorded Sensor Log</h3>
                  <p className="text-xs text-slate-400 font-mono">Run: {selectedRun.id} {selectedRun.is_simulated ? '(Simulated)' : '(Hardware)'}</p>
                </div>
              </div>

              <div className="text-xs text-slate-400 font-mono mr-8">
                {isLoadingLogs ? "Loading..." : `${sensorLogsData.length} records`}
              </div>
            </div>

            <div className="overflow-x-auto flex-1 min-h-0 overflow-y-auto">
              {isLoadingLogs ? (
                <div className="py-12 text-center text-slate-400 animate-pulse font-mono text-xs">
                  Loading sensor readings from database...
                </div>
              ) : sensorLogsData.length === 0 ? (
                <div className="py-12 text-center text-slate-500 font-mono text-xs">
                  No readings found in database for this run.
                </div>
              ) : (
                <table className="w-full text-left text-xs font-mono">
                  <thead className="sticky top-0 bg-slate-900 z-10">
                    <tr className="text-slate-400 border-b border-slate-800">
                      <th className="py-2.5 px-3">Reaction Time</th>
                      <th className="py-2.5 px-3">UTC Time</th>
                      <th className="py-2.5 px-3">Temp (°C)</th>
                      <th className="py-2.5 px-3">pH</th>
                      <th className="py-2.5 px-3">Conductivity (mS/cm)</th>
                      <th className="py-2.5 px-3">Turbidity / Lux</th>
                      {selectedRun.is_simulated && <th className="py-2.5 px-3 text-emerald-400">P_sol Yield</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {sensorLogsData.map((log, idx) => (
                      <tr key={idx} className="text-slate-300 hover:bg-slate-800/40">
                        <td className="py-2 px-3 text-orange-400 font-bold">{log.time || log.timestamp}</td>
                        <td className="py-2 px-3 text-slate-400">{log.timestamp}</td>
                        <td className="py-2 px-3 text-emerald-400">{log.temp}°C</td>
                        <td className="py-2 px-3 text-blue-400">{log.ph}</td>
                        <td className="py-2 px-3">{log.conductivity}</td>
                        <td className="py-2 px-3">{log.lux}</td>
                        {selectedRun.is_simulated && (
                          <td className="py-2 px-3 text-emerald-300 font-bold">
                            {log.p_sol || '--'}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-800">
              <button
                onClick={() => {
                  setShowSensorLogModal(false);
                  setSelectedRun(null);
                  if (onReviewRun) onReviewRun(selectedRun.rawRun || selectedRun);
                }}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs transition-colors flex items-center gap-2 shadow-lg shadow-purple-600/20"
              >
                <Activity className="w-3.5 h-3.5" />
                <span>Open Full Telemetry Dashboard</span>
              </button>

              <button
                onClick={() => setShowSensorLogModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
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
                  if (onDeleteRun) onDeleteRun(runToDelete);
                  setRunToDelete(null);
                  fetchRuns();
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
