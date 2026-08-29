import React, { useState } from 'react';
import { Calendar, Database, Eye, Edit3, Save, X, Activity } from 'lucide-react';

export default function PastRunsScreen({ pastRuns, onUpdatePastRun }) {
  // Search & Filtering state
  const [searchId, setSearchId] = useState('');
  const [searchName, setSearchName] = useState('');
  
  // Date filter popup state
  const [showDateFilter, setShowDateFilter] = useState(false);
  const [filterYear, setFilterYear] = useState('');
  const [filterMonth, setFilterMonth] = useState('');
  const [filterDay, setFilterDay] = useState('');

  // Selected Run Modal state
  const [selectedRun, setSelectedRun] = useState(null);
  
  // Editing state inside Run Details modal
  const [isEditing, setIsEditing] = useState(false);
  const [editPectinMass, setEditPectinMass] = useState(0);
  const [editQuality, setEditQuality] = useState('');

  // Sensor Log Modal state
  const [showSensorLogModal, setShowSensorLogModal] = useState(false);

  // Filter runs logic
  const filteredRuns = pastRuns.filter((run) => {
    // ID filter
    if (searchId && !run.id.toLowerCase().includes(searchId.toLowerCase())) {
      return false;
    }
    // Name filter
    if (searchName && !run.name.toLowerCase().includes(searchName.toLowerCase())) {
      return false;
    }
    // Date filter (Year, Month, Day)
    if (filterYear || filterMonth || filterDay) {
      const [y, m, d] = run.date.split('-');
      if (filterYear && y !== filterYear) return false;
      if (filterMonth && m !== filterMonth.padStart(2, '0')) return false;
      if (filterDay && d !== filterDay.padStart(2, '0')) return false;
    }
    return true;
  });

  const hasActiveFilter = Boolean(searchId || searchName || filterYear || filterMonth || filterDay);

  // Open Run Details
  const handleOpenRun = (run) => {
    setSelectedRun(run);
    setEditPectinMass(run.results.pectinMass);
    setEditQuality(run.results.quality);
    setIsEditing(false);
  };

  // Double-click "Edit" or click "Edit" label
  const handleStartEdit = () => {
    setIsEditing(true);
  };

  // Save changes & auto-recalculate Yield
  const handleSaveEdit = () => {
    if (!selectedRun) return;

    const newPectin = parseFloat(editPectinMass);
    const peel = selectedRun.results.peelMass;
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

    onUpdatePastRun(updatedRun);
    setSelectedRun(updatedRun);
    setIsEditing(false);
  };

  return (
    <div className="flex-1 max-w-6xl w-full mx-auto p-6 space-y-6 flex flex-col justify-between">
      <div className="space-y-6">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-orange-400">Database Archive</span>
            <h2 className="text-3xl font-bold text-white tracking-tight mt-1">Past Runs History</h2>
          </div>

          <div className="text-xs text-slate-400 font-mono">
            Total Logged Runs: <span className="text-orange-400 font-bold">{pastRuns.length}</span>
          </div>
        </div>

        {/* No Runs Found Banner */}
        {filteredRuns.length === 0 && hasActiveFilter && (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-sm flex items-center justify-between animate-in fade-in">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-amber-400" />
              <span className="font-semibold">No runs found matching your search query.</span>
            </div>
            <button
              onClick={() => {
                setSearchId('');
                setSearchName('');
                setFilterYear('');
                setFilterMonth('');
                setFilterDay('');
              }}
              className="text-xs text-amber-400 hover:text-amber-300 underline font-medium"
            >
              Clear Filters
            </button>
          </div>
        )}

        {/* Run History Table */}
        <div className="glass-card rounded-2xl border border-slate-800 overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-slate-900/90 text-slate-300 border-b border-slate-800">
                  
                  {/* Date Column Header with Filter Dropdown */}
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

                    {/* Date Search Popup / Dropdown */}
                    {showDateFilter && (
                      <div className="absolute top-12 left-6 z-30 bg-slate-900 border border-slate-700 rounded-xl p-4 shadow-2xl space-y-3 w-64 text-xs font-normal">
                        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                          <span className="font-bold text-white">Filter Date</span>
                          <button onClick={() => setShowDateFilter(false)} className="text-slate-400 hover:text-white">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="space-y-2">
                          <div>
                            <label className="block text-slate-400 text-[10px] mb-0.5">Year (e.g. 2026)</label>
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
                              <label className="block text-slate-400 text-[10px] mb-0.5">Month (1-12)</label>
                              <input
                                type="text"
                                value={filterMonth}
                                onChange={(e) => setFilterMonth(e.target.value)}
                                placeholder="07"
                                className="w-full bg-slate-950 border border-slate-800 rounded px-2 py-1 text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-slate-400 text-[10px] mb-0.5">Day (1-31)</label>
                              <input
                                type="text"
                                value={filterDay}
                                onChange={(e) => setFilterDay(e.target.value)}
                                placeholder="28"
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

                  {/* Run ID Column Header with Inline Search */}
                  <th className="py-3.5 px-6 font-semibold">
                    <div className="space-y-1">
                      <span>Run ID</span>
                      <div className="relative">
                        <input
                          type="text"
                          value={searchId}
                          onChange={(e) => setSearchId(e.target.value)}
                          placeholder="Filter ID..."
                          className="w-full bg-slate-950 border border-slate-800 focus:border-orange-500 rounded-lg px-2.5 py-1 text-xs text-white placeholder-slate-500 focus:outline-none font-mono"
                        />
                      </div>
                    </div>
                  </th>

                  {/* Run Name Column Header with Inline Search */}
                  <th className="py-3.5 px-6 font-semibold">
                    <div className="space-y-1">
                      <span>Run Name</span>
                      <div className="relative">
                        <input
                          type="text"
                          value={searchName}
                          onChange={(e) => setSearchName(e.target.value)}
                          placeholder="Filter Name..."
                          className="w-full bg-slate-950 border border-slate-800 focus:border-orange-500 rounded-lg px-2.5 py-1 text-xs text-white placeholder-slate-500 focus:outline-none font-sans"
                        />
                      </div>
                    </div>
                  </th>

                  {/* Action Column */}
                  <th className="py-3.5 px-6 text-right font-semibold">Action</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-800">
                {filteredRuns.map((run) => (
                  <tr
                    key={run.id}
                    onClick={() => handleOpenRun(run)}
                    className="hover:bg-slate-800/50 transition-colors cursor-pointer group"
                  >
                    <td className="py-4 px-6 text-slate-300 font-mono text-xs">{run.date}</td>
                    <td className="py-4 px-6 font-mono font-bold text-orange-400 group-hover:text-orange-300">
                      {run.id}
                    </td>
                    <td className="py-4 px-6 text-white font-medium">{run.name}</td>
                    <td className="py-4 px-6 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenRun(run);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 group-hover:bg-orange-500 text-slate-300 group-hover:text-white text-xs font-semibold transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View Details</span>
                      </button>
                    </td>
                  </tr>
                ))}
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
                  {selectedRun.sensorLogs.map((log, idx) => (
                    <tr key={idx} className="text-slate-300">
                      <td className="py-2 px-3 text-orange-400">{log.timestamp}</td>
                      <td className="py-2 px-3">{log.ph}</td>
                      <td className="py-2 px-3">{log.temp} °C</td>
                      <td className="py-2 px-3">{log.conductimeter || 2.45} mS/cm</td>
                      <td className="py-2 px-3">{log.turbidity || 18.5} NTU</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
