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
  
  // Editing state inside Run Details modal
  const [isEditing, setIsEditing] = useState(false);
  const [editPectinMass, setEditPectinMass] = useState(0);
  const [editQuality, setEditQuality] = useState('');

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

            {/* 3. View Sensor Readings Button */}
            <div className="pt-2">
              <button
                onClick={() => setShowSensorLogModal(true)}
                className="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white font-semibold text-xs border border-slate-700 flex items-center justify-center gap-2 transition-colors"
              >
                <Activity className="w-4 h-4 text-orange-400" />
                <span>View Sensor Readings</span>
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Historic Sensor Log Modal Popup */}
      {showSensorLogModal && selectedRun && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="glass-panel max-w-2xl w-full rounded-3xl p-6 border border-slate-700 shadow-2xl space-y-4 relative animate-in zoom-in-95">
            <button
              onClick={() => setShowSensorLogModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-2 rounded-lg hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 text-orange-400 border-b border-slate-800 pb-3">
              <Activity className="w-5 h-5" />
              <div>
                <h3 className="font-bold text-white text-base">Historic Time-Series Sensor Log</h3>
                <p className="text-xs text-slate-400 font-mono">Run: {selectedRun.id}</p>
              </div>
            </div>

            <div className="overflow-x-auto max-h-60">
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="text-slate-400 bg-slate-900">
                    <th className="py-2 px-3">Timestamp</th>
                    <th className="py-2 px-3">pH</th>
                    <th className="py-2 px-3">Temperature (°C)</th>
                    <th className="py-2 px-3">Conductimeter (mS/cm)</th>
                    <th className="py-2 px-3">Turbidity (NTU)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {(selectedRun.sensorLogs || []).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-slate-500">
                        No local sensor logs cached for this run. View Telemetry curve for complete DAQ stream.
                      </td>
                    </tr>
                  ) : (
                    (selectedRun.sensorLogs || []).map((log, idx) => (
                      <tr key={idx} className="text-slate-300">
                        <td className="py-2 px-3 text-orange-400">{log.timestamp}</td>
                        <td className="py-2 px-3">{log.ph}</td>
                        <td className="py-2 px-3">{log.temp} °C</td>
                        <td className="py-2 px-3">{log.conductimeter || 2.45} mS/cm</td>
                        <td className="py-2 px-3">{log.turbidity || 18.5} NTU</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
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
