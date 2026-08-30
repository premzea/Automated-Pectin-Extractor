import React, { useState, useEffect, useRef } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area, ReferenceLine, ScatterChart, Scatter } from 'recharts';
import { Play, Loader2, CheckCircle2, BrainCircuit, Target, BookOpen, FastForward, Pause, Sparkles, ArrowRight, X } from 'lucide-react';

export default function SimulationCampaignScreen({ initialState, onLaunchOptimizedRun }) {
  // If initialState is provided, we are in review mode (read-only from DB). Otherwise, active mode.
  const isReviewMode = !!initialState;
  
  const [status, setStatus] = useState(initialState?.status || null);
  const [initialStatus, setInitialStatus] = useState(initialState?.initialStatus || null);
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState(initialState?.history || []);
  const [campaignComplete, setCampaignComplete] = useState(isReviewMode ? true : false);
  const [analysisStatus, setAnalysisStatus] = useState(initialState?.analysisStatus || 'idle');
  const [analysisData, setAnalysisData] = useState(initialState?.analysisData || null);
  const [models, setModels] = useState(initialState?.models || []);
  const [selectedModel, setSelectedModel] = useState(initialState?.selectedModel || "v1.3-full");
  const [setupLoading, setSetupLoading] = useState(isReviewMode ? false : true);
  const [campaignDbId, setCampaignDbId] = useState(initialState?.campaignDbId || null);

  // Auto-run full campaign state
  const [isAutoRunning, setIsAutoRunning] = useState(false);
  const stopAutoRunRef = useRef(false);

  // Recipe Optimization from Posteriors state
  const [optRecipeLoading, setOptRecipeLoading] = useState(false);
  const [optRecipeData, setOptRecipeData] = useState(initialState?.optRecipeData || null);
  const [showRecipeModal, setShowRecipeModal] = useState(false);
  const [optimizationObjective, setOptimizationObjective] = useState(initialState?.optRecipeData?.objective || "yield"); // 'yield' | 'contribution'
  const [optimizationRoute, setOptimizationRoute] = useState(initialState?.optRecipeData?.route || "hybrid"); // 'hybrid' | 'direct_drying' | 'conventional'

  const handleOptimizeRecipe = async (forceRecompute = false, objOverride = null, routeOverride = null) => {
    const targetObj = objOverride || optimizationObjective;
    const targetRoute = routeOverride || optimizationRoute;
    // If recipe is already cached for this campaign, open modal instantly with 0ms latency
    if (optRecipeData && !forceRecompute && optRecipeData.objective === targetObj && (targetObj !== "contribution" || optRecipeData.route === targetRoute)) {
      setShowRecipeModal(true);
      return;
    }

    if (!status?.posterior_means) return;
    setOptRecipeLoading(true);
    setOptimizationObjective(targetObj);
    setOptimizationRoute(targetRoute);
    try {
      const res = await fetch('http://127.0.0.1:5000/api/campaign/optimize-recipe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model_id: selectedModel,
          posterior_means: status.posterior_means,
          target_de_min: 0.65,
          objective: targetObj,
          route: targetRoute
        })
      });
      if (res.ok) {
        const recipe = await res.json();
        recipe.objective = targetObj;
        recipe.route = targetRoute;
        setOptRecipeData(recipe);
        setShowRecipeModal(true);

        // Persist cached recipe in DB if campaign record exists
        if (campaignDbId) {
          const finalState = {
            status, initialStatus, history, campaignComplete,
            analysisStatus, analysisData,
            models, selectedModel, setupLoading: false,
            optRecipeData: recipe
          };
          fetch('http://127.0.0.1:5000/api/campaign/save', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
              campaign_id: campaignDbId,
              model_id: selectedModel,
              final_mape: status?.mape || 0,
              state_json: JSON.stringify(finalState)
            })
          }).catch(console.error);
        }
      }
    } catch (e) {
      console.error("Failed to optimize recipe", e);
    } finally {
      setOptRecipeLoading(false);
    }
  };

  useEffect(() => {
    if (models.length > 0) return;
    const fetchModels = async () => {
      try {
        const res = await fetch('http://127.0.0.1:5000/api/campaign/models');
        const data = await res.json();
        setModels(data);
        if (data.length > 0) setSelectedModel(data[0].id);
      } catch (e) {
        console.error(e);
      } finally {
        setSetupLoading(false);
      }
    };
    fetchModels();
  }, [models.length]);

  const handleStartCampaign = async () => {
    setSetupLoading(true);
    setHistory([]);
    setCampaignComplete(false);
    setAnalysisStatus('idle');
    setAnalysisData(null);
    setCampaignDbId(null);
    setIsAutoRunning(false);
    stopAutoRunRef.current = false;
    try {
      const res = await fetch('http://127.0.0.1:5000/api/campaign/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_id: selectedModel })
      });
      const data = await res.json();
      setStatus(data);
      setInitialStatus(data);
    } catch (e) {
      console.error(e);
    } finally {
      setSetupLoading(false);
    }
  };

  const executeExperimentStep = async (currHistory, currStatus, dbId) => {
    const res = await fetch('http://127.0.0.1:5000/api/campaign/step', { method: 'POST' });
    const data = await res.json();
    
    let isFinished = data.error || data.status.runs_remaining === 0;
    let newHistory = currHistory;

    if (!data.error) {
      setStatus(data.status);
      newHistory = [...currHistory, {
        run: currHistory.length + 1,
        mape: data.status.mape,
        temp: data.experiment.T,
        ph: data.experiment.pH,
        means: data.status.posterior_means,
        stds: data.status.posterior_stds
      }];
      setHistory(newHistory);
      
      if (currHistory.length > 0) {
        const lastMape = currHistory[currHistory.length - 1].mape;
        if (lastMape - data.status.mape < 0.5 && data.status.mape < 15) {
          isFinished = true;
        }
      }
    }

    if (isFinished) {
      setCampaignComplete(true);
      
      // Auto-run identifiability analysis upon completion to store in DB
      let autoAnalysisData = null;
      try {
        const analysisRes = await fetch('http://127.0.0.1:5000/api/campaign/analyze', { method: 'POST' });
        if (analysisRes.ok) {
          autoAnalysisData = await analysisRes.json();
          setAnalysisData(autoAnalysisData);
          setAnalysisStatus('complete');
        }
      } catch (err) {
        console.warn("Auto-analysis failed", err);
      }

      const finalState = {
        status: data.status,
        initialStatus,
        history: newHistory,
        campaignComplete: true,
        analysisStatus: autoAnalysisData ? 'complete' : 'idle',
        analysisData: autoAnalysisData,
        models,
        selectedModel,
        setupLoading: false
      };

      const saveRes = await fetch('http://127.0.0.1:5000/api/campaign/save', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          campaign_id: dbId,
          model_id: selectedModel,
          final_mape: data.status?.mape || 0,
          state_json: JSON.stringify(finalState)
        })
      });
      if (saveRes.ok) {
        const saveJson = await saveRes.json();
        if (saveJson.campaign_id) setCampaignDbId(saveJson.campaign_id);
      }
    }

    return { isFinished, newHistory, newStatus: data.status };
  };

  const handleNextExperiment = async () => {
    if (loading || campaignComplete || isAutoRunning) return;
    setLoading(true);
    try {
      await executeExperimentStep(history, status, campaignDbId);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleRunFullCampaign = async () => {
    if (isAutoRunning) {
      stopAutoRunRef.current = true;
      setIsAutoRunning(false);
      return;
    }

    if (campaignComplete || loading) return;

    stopAutoRunRef.current = false;
    setIsAutoRunning(true);
    setLoading(true);

    let currHistory = history;
    let currStatus = status;
    let currDbId = campaignDbId;

    try {
      while (!stopAutoRunRef.current) {
        const result = await executeExperimentStep(currHistory, currStatus, currDbId);
        currHistory = result.newHistory;
        currStatus = result.newStatus;
        if (result.isFinished) {
          break;
        }
        // Small delay between experiments to show animated convergence
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
    } catch (e) {
      console.error("Auto-run campaign failed", e);
    } finally {
      setIsAutoRunning(false);
      setLoading(false);
    }
  };

  const handleRunAnalysis = async () => {
    if (analysisStatus === 'loading') return;
    setAnalysisStatus('loading');
    try {
      const res = await fetch('http://127.0.0.1:5000/api/campaign/analyze', { method: 'POST' });
      const data = await res.json();
      setAnalysisData(data);
      setAnalysisStatus('complete');
      
      // Update DB record with the new analysis plot
      const finalState = {
            status, initialStatus, history, campaignComplete,
            analysisStatus: 'complete',
            analysisData: data,
            models, selectedModel, setupLoading: false
      };
      const saveRes = await fetch('http://127.0.0.1:5000/api/campaign/save', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                campaign_id: campaignDbId,
                model_id: selectedModel,
                final_mape: status?.mape || 0,
                state_json: JSON.stringify(finalState)
            })
      });
      if (saveRes.ok) {
        const saveJson = await saveRes.json();
        if (saveJson.campaign_id) setCampaignDbId(saveJson.campaign_id);
      }
    } catch (e) {
      console.error(e);
      setAnalysisStatus('error');
    }
  };

  if (!status || !initialStatus) {
    return (
      <div className="flex flex-col h-screen bg-slate-950 text-slate-200 overflow-hidden font-sans items-center justify-center p-8">
        <div className="glass-card p-8 rounded-2xl border border-slate-800 bg-slate-900/50 max-w-2xl w-full">
          <div className="flex items-center gap-4 mb-6">
            <div className="p-3 bg-purple-900/30 rounded-xl">
              <BrainCircuit className="w-8 h-8 text-purple-400" />
            </div>
            <div>
              <h1 className="text-3xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-blue-400">
                Model Validation Engine
              </h1>
              <p className="text-slate-400 mt-1">Select a Kinetic Model schema to begin Bayesian OED.</p>
            </div>
          </div>
          
          {setupLoading ? (
            <div className="flex justify-center p-8">
              <Loader2 className="w-8 h-8 animate-spin text-purple-400" />
            </div>
          ) : (
            <div className="space-y-6">
              <div className="space-y-4">
                {models.map(m => (
                  <div 
                    key={m.id}
                    onClick={() => setSelectedModel(m.id)}
                    className={`p-4 rounded-xl border cursor-pointer transition-all ${
                      selectedModel === m.id 
                        ? 'border-purple-500 bg-purple-900/20' 
                        : 'border-slate-700 bg-slate-800/50 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex justify-between items-start mb-2">
                      <h3 className="font-bold text-lg text-slate-200">{m.name}</h3>
                      <span className="text-xs font-mono bg-slate-950 px-2 py-1 rounded text-slate-400">{m.id}</span>
                    </div>
                    <p className="text-sm text-slate-400 mb-3">{m.description}</p>
                    <div className="flex flex-wrap gap-2">
                      {m.params.map(p => (
                        <span key={p} className="text-xs bg-slate-900 border border-slate-700 px-2 py-1 rounded text-slate-300">
                          {p}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <button
                onClick={handleStartCampaign}
                className="w-full py-4 rounded-xl font-bold bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white shadow-lg shadow-purple-900/50 flex items-center justify-center gap-2"
              >
                <Play className="w-5 h-5 fill-current" />
                Launch Campaign
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const gaussian = (x, mean, std) => {
    if (!std || std < 1e-10) return 0;
    return (1 / (std * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * Math.pow((x - mean) / std, 2));
  };

  // Generate distribution data for sparklines across time (Prior + All Runs)
  const generateMultiGaussianData = (key) => {
    const trueVal = initialStatus.true_params[key];
    const priorMean = initialStatus.posterior_means[key];
    const priorStd = initialStatus.posterior_stds[key];
    const currentMean = status.posterior_means[key];
    
    // Consider current state + up to 2 previous runs for the X-axis bounds
    const recentStates = [];
    if (history.length >= 2) recentStates.push(history[history.length - 2]);
    if (history.length >= 1) recentStates.push(history[history.length - 1]);
    recentStates.push({ means: status.posterior_means, stds: status.posterior_stds });

    let minX = currentMean;
    let maxX = currentMean;

    recentStates.forEach(state => {
      const m = state.means[key];
      const s = state.stds[key];
      if (s > 1e-10) {
        minX = Math.min(minX, m - 3 * s);
        maxX = Math.max(maxX, m + 3 * s);
      }
    });

    // Ensure true value is visible with a slight padding margin
    if (trueVal < minX) minX = trueVal - Math.abs(maxX - trueVal) * 0.05;
    if (trueVal > maxX) maxX = trueVal + Math.abs(trueVal - minX) * 0.05;

    // Safety fallback for zero variance
    if (maxX === minX) {
      minX -= 1;
      maxX += 1;
    }

    const step = (maxX - minX) / 80; // 80 points for smooth rendering
    
    const data = [];
    for (let x = minX; x <= maxX; x += step) {
      const point = { x };
      point.y_prior = gaussian(x, priorMean, priorStd);
      
      history.forEach((h, idx) => {
        point[`y_run${idx}`] = gaussian(x, h.means[key], h.stds[key]);
      });
      
      data.push(point);
    }
    return data;
  };

  return (
    <div className="flex-1 p-6 md:p-8 max-w-7xl mx-auto w-full flex flex-col gap-6 overflow-y-auto">
      <div className="mb-4">
        <h2 className="text-3xl font-extrabold text-white">Bayesian Inference Engine</h2>
        <p className="text-slate-400 mt-2">
          Demonstrating true autonomous scientific discovery via MCMC parameter recovery and Active Learning.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Column: Ground Truth */}
        <div className="lg:col-span-1 flex flex-col gap-6">
          
          <div className="glass-card p-6 rounded-2xl border border-slate-800 bg-slate-900/50">
            <h3 className="text-xl font-bold text-white mb-4 text-emerald-400 border-b border-emerald-900/50 pb-2 flex items-center gap-2">
              <BookOpen className="w-5 h-5" />
              Hidden Ground Truth
            </h3>
            <p className="text-xs text-slate-400 mb-4 leading-relaxed">
              These are the "true" kinetic parameters running in the physical ODE simulator. The Bayesian Engine has no direct access to these.
            </p>
            <div className="grid grid-cols-2 gap-y-3 gap-x-4 text-sm mb-4">
              {['k_ref_ext', 'Ea_ext', 'alpha', 'k_ref_hyd', 'Ea_hyd', 'k_ref_deg', 'Ea_deg', 'k_ref_de', 'Ea_de'].map((key) => (
                <div key={key} className="flex flex-col">
                  <span className="text-slate-500 font-mono text-xs truncate" title={key}>{key}</span>
                  <span className="text-emerald-300 font-medium">{status.true_params[key] ? status.true_params[key].toExponential(2) : 'N/A'}</span>
                </div>
              ))}
            </div>
            
            <div className="mt-4 pt-4 border-t border-slate-700/50">
              <h4 className="text-xs font-bold text-slate-400 mb-2">Literature Context</h4>
              <ul className="text-[10px] text-slate-500 space-y-2">
                <li>[1] Kliemann et al. (2009). <i className="text-slate-400">"Kinetics of pectin extraction from passion fruit peel"</i>. (Basis for {"$k_{ext}$"} and {"$E_{a,ext}$"})</li>
                <li>[2] Diaz et al. (2007). <i className="text-slate-400">"Kinetics of pectin hydrolysis and depolymerization"</i>. (Basis for acid-catalyzed {"$k_{hyd}$"}, {"$k_{deg}$"})</li>
              </ul>
            </div>
          </div>
          
        </div>

        {/* Right Column: Progress & Chart */}
        <div className="lg:col-span-2 flex flex-col gap-6">

          {/* Action Bar */}
          <div className="glass-card p-6 rounded-2xl border border-slate-800 bg-slate-900/50 flex items-center justify-between">
            <div>
              <p className="text-white font-medium">Experiments Executed: <span className="text-purple-400 font-bold">{status.runs_completed}</span></p>
              <p className="text-slate-500 text-sm">Remaining capacity: {status.runs_remaining}</p>
            </div>
            
            <div className="flex gap-3 items-center">
              {campaignComplete && !isReviewMode && (
                <button
                  onClick={() => {
                    setStatus(null);
                    setInitialStatus(null);
                    setHistory([]);
                    setCampaignComplete(false);
                    setAnalysisStatus('idle');
                    setAnalysisData(null);
                    setCampaignDbId(null);
                  }}
                  className="px-6 py-4 rounded-xl font-bold text-sm bg-slate-800 hover:bg-slate-700 text-white transition-colors border border-slate-700 h-[60px]"
                >
                  Start New Campaign
                </button>
              )}

              {!isReviewMode && !campaignComplete && (
                <>
                  {/* Run Full Campaign Button */}
                  <button
                    onClick={handleRunFullCampaign}
                    className={`px-6 py-4 rounded-xl font-bold text-base flex items-center gap-2.5 transition-all h-[60px] cursor-pointer ${
                      isAutoRunning
                        ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 shadow-[0_0_20px_rgba(245,158,11,0.2)]'
                        : 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white shadow-[0_0_20px_rgba(147,51,234,0.3)]'
                    }`}
                    title={isAutoRunning ? "Click to pause auto-running campaign" : "Automatically run remaining experiments until convergence"}
                  >
                    {isAutoRunning ? (
                      <>
                        <Pause className="w-5 h-5 fill-current animate-pulse" />
                        <span>Pause Auto-Run</span>
                      </>
                    ) : (
                      <>
                        <FastForward className="w-5 h-5 fill-current" />
                        <span>Run Full Campaign</span>
                      </>
                    )}
                  </button>

                  {/* Step 1 Experiment Button */}
                  <button
                    onClick={handleNextExperiment}
                    disabled={loading || isAutoRunning}
                    className="px-5 py-4 rounded-xl font-bold text-sm flex items-center gap-2 transition-all h-[60px] bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    title="Execute next single optimal experiment"
                  >
                    {loading && !isAutoRunning ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-purple-400" />
                        <span>Sampling MCMC...</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 fill-current text-purple-400" />
                        <span>Step 1 Exp</span>
                      </>
                    )}
                  </button>
                </>
              )}

              {campaignComplete && (
                <>
                  <button
                    onClick={() => handleOptimizeRecipe(false)}
                    disabled={optRecipeLoading}
                    className="px-6 py-4 rounded-xl font-bold text-base bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white shadow-[0_0_20px_rgba(16,185,129,0.3)] transition-all flex items-center gap-2.5 h-[60px] cursor-pointer"
                    title={optRecipeData ? "View previously computed optimal reactor recipe" : "Compute optimal reactor recipe from posterior parameters"}
                  >
                    {optRecipeLoading ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span>Optimizing...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-5 h-5 fill-current" />
                        <span>{optRecipeData ? "View Optimal Recipe" : "Optimize Recipe & Start Batch"}</span>
                      </>
                    )}
                  </button>
                  <div className="px-5 py-4 rounded-xl font-bold text-sm flex items-center gap-2 h-[60px] bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Complete</span>
                  </div>
                </>
              )}
            </div>
          </div>
          
          {/* Active Learning Banner */}
          <div className="glass-card p-4 rounded-xl border border-blue-900/50 bg-blue-950/20 flex gap-4 items-start">
            <div className="p-2 bg-blue-900/30 rounded-lg shrink-0">
                <Target className="w-6 h-6 text-blue-400" />
            </div>
            <div>
                <h4 className="text-blue-400 font-bold text-sm mb-1">Optimal Experimental Design (OED)</h4>
                <p className="text-slate-300 text-sm">
                    {status.acquisition_rationale}
                </p>
            </div>
          </div>

          <div className="glass-card p-6 rounded-2xl border border-slate-800 bg-slate-900/50 h-[300px] flex flex-col">
            <div className="flex justify-between items-end mb-4 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-xl font-bold text-white">Mean Parameter Error</h3>
                <p className="text-slate-400 text-sm mt-1">Convergence across all dimensions (MAPE)</p>
              </div>
              <div className="text-right">
                <span className="text-3xl font-extrabold text-emerald-400">
                  {status.mape > 100 ? '>100' : status.mape.toFixed(1)}%
                </span>
                <span className="text-slate-500 text-sm block">Current Global Error</span>
              </div>
            </div>
            
            <div className="flex-1 w-full min-h-0">
              {history.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={history} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                    <XAxis dataKey="run" stroke="#475569" tick={{ fill: '#64748b', fontSize: 12 }} />
                    <YAxis stroke="#475569" tick={{ fill: '#64748b', fontSize: 12 }} domain={[0, 'auto']} />
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px' }}
                      itemStyle={{ color: '#e2e8f0', fontFamily: 'monospace' }}
                      formatter={(val) => (typeof val === 'number' ? `${val.toFixed(4)}%` : val)}
                      labelFormatter={(label) => `Run #${label}`}
                    />
                    <Line 
                      type="monotone" 
                      dataKey="mape" 
                      stroke="#34d399" 
                      strokeWidth={3} 
                      dot={{ r: 5, fill: '#10b981', strokeWidth: 0 }} 
                      activeDot={{ r: 7 }}
                      animationDuration={500}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-slate-500 border border-dashed border-slate-700 rounded-xl">
                  Run experiments to collapse uncertainty
                </div>
              )}
            </div>
          </div>

        </div>
      </div>

      {/* Bottom Section: Posterior Distributions (2x2 Grid) */}
      <div className="glass-card p-6 rounded-2xl border border-slate-800 bg-slate-900/50 mt-2">
        <h3 className="text-xl font-bold text-white mb-4 text-purple-400 border-b border-purple-900/50 pb-2 flex items-center gap-2">
          <BrainCircuit className="w-5 h-5" />
          Posterior Distributions
        </h3>
        <p className="text-sm text-slate-400 mb-6">
          MCMC Sampler tracking parameter variance. The red dashed line marks the hidden truth. Watch the distributions narrow and shift towards the truth with each experiment.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {Object.keys(status.posterior_means).map(key => {
            const mean = status.posterior_means[key];
            const std = status.posterior_stds[key];
            const trueVal = status.true_params[key];
            const distData = generateMultiGaussianData(key);
            
            return (
              <div key={key} className="bg-slate-800/40 rounded-xl p-5 border border-slate-700/50 flex flex-col">
                <div className="flex justify-between items-start mb-4">
                    <span className="text-slate-200 font-mono text-lg font-bold">{key}</span>
                    <span className="text-sm text-slate-500 text-right bg-slate-900/50 px-3 py-1 rounded-lg border border-slate-800">
                      <span className="text-slate-400 font-semibold">μ = </span>{mean.toExponential(2)}<br/>
                      <span className="text-slate-400 font-semibold">σ = </span>{std.toExponential(2)}
                    </span>
                </div>
                <div className="h-48 w-full mt-2">
                    <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={distData}>
                            <XAxis dataKey="x" type="number" domain={['dataMin', 'dataMax']} hide />
                            
                            {/* Prior (Wide, faint) */}
                            <Area type="monotone" dataKey="y_prior" stroke="#475569" fill="#475569" fillOpacity={0.1} strokeDasharray="3 3" isAnimationActive={false} />
                            
                            {/* Overlaid History Runs */}
                            {history.map((_, idx) => {
                              const isLast = idx === history.length - 1;
                              const opacity = isLast ? 0.5 : 0.05 + (0.15 * (idx / history.length));
                              return (
                                <Area 
                                  key={idx} 
                                  type="monotone" 
                                  dataKey={`y_run${idx}`} 
                                  stroke={isLast ? "#10b981" : "#8b5cf6"} 
                                  fill={isLast ? "#10b981" : "#8b5cf6"} 
                                  fillOpacity={opacity} 
                                  strokeWidth={isLast ? 2 : 1}
                                  isAnimationActive={isLast} // Only animate the newest one
                                />
                              );
                            })}
                            
                            {/* True Value Target */}
                            <ReferenceLine x={trueVal} stroke="#ef4444" strokeWidth={1.5} strokeDasharray="4 4" />
                            <Tooltip content={() => null} />
                        </AreaChart>
                    </ResponsiveContainer>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      
      {/* Structural Identifiability Analysis Section */}
      {campaignComplete && (
        <div className="glass-card p-6 rounded-2xl border border-rose-900/50 bg-rose-950/10 mt-6">
          <div className="flex items-center justify-between mb-4 border-b border-rose-900/50 pb-4">
            <div>
              <h3 className="text-xl font-bold text-rose-400">Structural Identifiability Analysis</h3>
              <p className="text-sm text-slate-400 mt-1">
                Run a high-density offline MCMC chain to automatically discover and plot correlation ridges.
              </p>
            </div>
            {!isReviewMode && (
              <button
                onClick={handleRunAnalysis}
                disabled={analysisStatus === 'loading'}
                className={`px-6 py-3 rounded-lg font-bold flex items-center gap-2 transition-all shadow-lg ${
                  analysisStatus === 'loading'
                    ? 'bg-rose-900/50 text-rose-300 cursor-not-allowed'
                    : 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-900/50 hover:shadow-rose-500/50'
                }`}
              >
                {analysisStatus === 'loading' ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Generating KDE Plot (10s)...</span>
                  </>
                ) : analysisStatus === 'complete' ? (
                  <>
                    <CheckCircle2 className="w-5 h-5" />
                    <span>Analysis Complete</span>
                  </>
                ) : (
                  <>
                    <Play className="w-5 h-5 fill-current" />
                    <span>Run Identifiability Analysis</span>
                  </>
                )}
              </button>
            )}
          </div>

          {analysisData ? (
            <div className="mt-6 flex flex-col items-center animate-in fade-in slide-in-from-bottom-4 duration-700">
              <div className="flex gap-4 mb-6">
                {analysisData.top_pairs.map((pair, idx) => (
                  <div key={idx} className="bg-slate-900/50 border border-rose-900/50 px-4 py-2 rounded-lg text-sm font-medium">
                    <span className="text-slate-300">{pair.param1} vs {pair.param2}: </span>
                    <span className="text-rose-400">r = {pair.r.toFixed(3)}</span>
                  </div>
                ))}
              </div>
              <div className="w-full bg-white/5 rounded-xl p-4 border border-slate-700/50 flex justify-center">
                <img 
                  src={`data:image/png;base64,${analysisData.image_b64}`} 
                  alt="Corner Plot" 
                  className="rounded-lg max-w-full h-auto shadow-2xl"
                />
              </div>
            </div>
          ) : isReviewMode ? (
            <div className="text-center py-8 text-slate-500">
              <p className="text-sm">Identifiability analysis was not run before this campaign was saved.</p>
              <p className="text-xs mt-1 text-slate-600">Complete a new campaign and run the analysis step to save it with the plot.</p>
            </div>
          ) : null}
        </div>
      )}

      {/* Recipe Optimization Modal */}
      {showRecipeModal && optRecipeData && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="glass-panel max-w-xl w-full rounded-3xl p-8 border border-emerald-900/60 shadow-2xl space-y-6 relative animate-in fade-in zoom-in-95 duration-200">
            <button
              onClick={() => setShowRecipeModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-2 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-4 border-b border-slate-800 pb-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
                <Sparkles className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-2xl font-extrabold text-white">Optimal Reactor Recipe</h3>
                <p className="text-xs text-slate-400">Derived from Bayesian posterior parameters ({selectedModel})</p>
              </div>
            </div>

            <p className="text-sm text-slate-300 leading-relaxed bg-slate-900/60 p-4 rounded-xl border border-slate-800">
              {optRecipeData.explanation}
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-slate-900/80 p-3.5 rounded-xl border border-slate-800 text-center">
                <span className="text-[10px] font-mono text-slate-400 uppercase">Target Temp</span>
                <div className="text-xl font-bold font-mono text-orange-400 mt-0.5">{optRecipeData.optimal_temp}°C</div>
              </div>
              <div className="bg-slate-900/80 p-3.5 rounded-xl border border-slate-800 text-center">
                <span className="text-[10px] font-mono text-slate-400 uppercase">Target pH</span>
                <div className="text-xl font-bold font-mono text-purple-400 mt-0.5">{optRecipeData.optimal_ph}</div>
              </div>
              <div className="bg-slate-900/80 p-3.5 rounded-xl border border-slate-800 text-center">
                <span className="text-[10px] font-mono text-slate-400 uppercase">Particle Size</span>
                <div className="text-xl font-bold font-mono text-blue-400 mt-0.5">{optRecipeData.optimal_d50_um || 300} µm</div>
              </div>
              <div className="bg-slate-900/80 p-3.5 rounded-xl border border-slate-800 text-center">
                <span className="text-[10px] font-mono text-slate-400 uppercase">Auto-Stop</span>
                <div className="text-xl font-bold font-mono text-emerald-400 mt-0.5">{optRecipeData.optimal_time} min</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="bg-emerald-950/20 border border-emerald-800/40 p-4 rounded-xl flex items-center justify-between">
                <span className="text-xs text-slate-300 font-medium">Est. Pectin Yield:</span>
                <span className="text-base font-bold font-mono text-emerald-400">{optRecipeData.est_yield}%</span>
              </div>
              <div className="bg-purple-950/20 border border-purple-800/40 p-4 rounded-xl flex items-center justify-between">
                <span className="text-xs text-slate-300 font-medium">Est. Quality (DE):</span>
                <span className="text-base font-bold font-mono text-purple-400">{optRecipeData.est_quality}</span>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                onClick={() => setShowRecipeModal(false)}
                className="px-5 py-3.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm transition-colors cursor-pointer"
              >
                Close
              </button>
              <div className="flex items-center gap-3 mr-auto flex-wrap">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-slate-400">Target:</span>
                  <select
                    className="bg-slate-800 text-xs border border-slate-700 rounded px-2 py-1 outline-none text-emerald-400 font-medium"
                    value={optimizationObjective}
                    onChange={(e) => handleOptimizeRecipe(true, e.target.value, optimizationRoute)}
                  >
                    <option value="yield">Max Soluble Yield</option>
                    <option value="contribution">Max Economic Contribution</option>
                  </select>
                </div>
                {optimizationObjective === "contribution" && (
                  <div className="flex items-center gap-1.5 animate-in fade-in duration-200">
                    <span className="text-xs text-slate-400">Downstream Train:</span>
                    <select
                      className="bg-slate-800 text-xs border border-slate-700 rounded px-2 py-1 outline-none text-cyan-400 font-medium"
                      value={optimizationRoute}
                      onChange={(e) => handleOptimizeRecipe(true, optimizationObjective, e.target.value)}
                    >
                      <option value="hybrid">Hybrid Membrane–Solvent (UF/DF + 1:1 EtOH)</option>
                      <option value="direct_drying">Zero-Solvent Direct Spray Drying</option>
                      <option value="conventional">Conventional Evaporative (2:1 EtOH)</option>
                      <option value="liquid_concentrate">Liquid Concentrate Formulation (Zero Drying)</option>
                    </select>
                  </div>
                )}
              </div>
              <button
                onClick={() => handleOptimizeRecipe(true)}
                disabled={optRecipeLoading}
                className="px-4 py-3.5 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 font-medium text-xs transition-colors cursor-pointer flex items-center gap-1.5"
                title="Force re-running the 3D optimization calculation"
              >
                {optRecipeLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" /> : <Sparkles className="w-3.5 h-3.5 text-emerald-400" />}
                <span>Re-calculate</span>
              </button>
              <button
                onClick={() => {
                  setShowRecipeModal(false);
                  if (onLaunchOptimizedRun) {
                    onLaunchOptimizedRun({
                      isFromCampaign: true,
                      temp: optRecipeData.optimal_temp,
                      ph: optRecipeData.optimal_ph,
                      d50_um: optRecipeData.optimal_d50_um || 300,
                      time: optRecipeData.optimal_time,
                      peakYieldTime: optRecipeData.optimal_time,
                      estYield: optRecipeData.est_yield,
                      estQuality: optRecipeData.est_quality,
                      autoStop: true,
                      explanation: optRecipeData.explanation
                    });
                  }
                }}
                className="flex-1 py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-bold text-sm shadow-lg shadow-emerald-900/50 flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Transfer & Launch Batch</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
