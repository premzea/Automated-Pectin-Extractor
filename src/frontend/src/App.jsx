import React, { useState } from 'react';
import Header from './components/Header';
import MainScreen from './components/MainScreen';
import RunConfigScreen from './components/RunConfigScreen';
import ActiveRunScreen from './components/ActiveRunScreen';
import ReviewRunScreen from './components/ReviewRunScreen';
import PastRunsScreen from './components/PastRunsScreen';
import SimulationCampaignScreen from './components/SimulationCampaignScreen';
import PastCampaignsScreen from './components/PastCampaignsScreen';
import KineticSandboxScreen from './components/KineticSandboxScreen';
import EconomicsScreen from './components/EconomicsScreen';

export default function App() {
  // Navigation State: 'main' | 'new_run_select' | 'run_config' | 'active_run' | 'past_runs' | 'simulation_campaign'
  const [currentScreen, setCurrentScreen] = useState('main');
  const [screenHistory, setScreenHistory] = useState(['main']);

  // Selected Mode State: 'experiment' | 'optimized'
  const [selectedMode, setSelectedMode] = useState('experiment');

  // Active Run Config State
  const [activeRunConfig, setActiveRunConfig] = useState(null);

  // Past Runs Database State
  const [pastRuns, setPastRuns] = useState([]);
  
  // Active Runs from Backend
  const [recentRuns, setRecentRuns] = useState([]);

  // Campaign Review State
  const [reviewCampaignState, setReviewCampaignState] = useState(null);

  // Pre-filled Run Configuration (e.g. from Campaign Optimizer)
  const [prefilledRunConfig, setPrefilledRunConfig] = useState(null);

  React.useEffect(() => {
    const fetchRecentRuns = async () => {
      try {
        const res = await fetch("http://127.0.0.1:5000/api/runs/recent");
        if (res.ok) {
          const runs = await res.json();
          setRecentRuns(runs);
        }
      } catch (e) {
        console.error("Failed to fetch recent runs", e);
      }
    };
    fetchRecentRuns();
    // Poll every 5s on main screen
    const interval = setInterval(fetchRecentRuns, 5000);
    return () => clearInterval(interval);
  }, []);


  // Navigate to a new screen and track navigation history
  const navigateTo = (nextScreen) => {
    if (nextScreen === 'main') {
      setReviewCampaignState(null);
      setPrefilledRunConfig(null);
    }
    setScreenHistory((prev) => [...prev, nextScreen]);
    setCurrentScreen(nextScreen);
  };

  // Back button handler
  const handleBack = () => {
    if (screenHistory.length > 1) {
      const newHistory = [...screenHistory];
      newHistory.pop(); // Remove current screen
      const previousScreen = newHistory[newHistory.length - 1];
      if (previousScreen === 'main' || previousScreen === 'past_campaigns') {
        setReviewCampaignState(null);
      }
      setScreenHistory(newHistory);
      setCurrentScreen(previousScreen);
    } else {
      setReviewCampaignState(null);
      setCurrentScreen('main');
    }
  };

  // Handle Mode Selection in Screen 2
  const handleSelectMode = (mode) => {
    setSelectedMode(mode);
    navigateTo('run_config');
  };

  // Start active run from Screen 3
  const handleStartActiveRun = async (configData) => {
    // Generate run id
    const runId = `RUN-${new Date().getFullYear()}-${Math.floor(Math.random() * 900 + 100)}`;
    const deviceId = configData.isSimulated ? "SIM-1" : "ESP32-1";
    
    // Call backend
    try {
        await fetch("http://127.0.0.1:5000/api/runs/start", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                device_id: deviceId,
                run_id: runId,
                is_simulated: configData.isSimulated,
                config: configData
            })
        });
    } catch (e) {
        console.error(e);
    }
    
    setActiveRunConfig({ ...configData, runName: runId, deviceId: deviceId });
    navigateTo('active_run');
  };

  // Complete Active Run (Stop Run countdown finished)
  const handleFinishActiveRun = async () => {
    if (activeRunConfig) {
      try {
        await fetch(`http://127.0.0.1:5000/api/runs/${activeRunConfig.runName}/stop?is_simulated=${activeRunConfig.isSimulated}&device_id=${activeRunConfig.deviceId}`, {
          method: "POST"
        });
        
        // Immediately remove from recentRuns list so it doesn't linger until next poll
        setRecentRuns(prev => prev.filter(r => r.run_id !== activeRunConfig.runName));
      } catch (e) {
        console.error(e);
      }
      const newRunRecord = {
        id: activeRunConfig.runName,
        date: new Date().toISOString().slice(0, 10),
        name: activeRunConfig.runName,
        estimated: {
          peelMass: activeRunConfig.peelMass,
          time: activeRunConfig.time,
          peakYieldTime: activeRunConfig.peakYieldTime || activeRunConfig.peakTime || (activeRunConfig.time ? Math.round(activeRunConfig.time * 0.85) : null),
          ph: activeRunConfig.ph,
          temp: activeRunConfig.temp,
          lsr: activeRunConfig.lsr,
          ripeness: activeRunConfig.ripeness,
          C_citric: activeRunConfig.C_citric || 0.05,
          d50_um: activeRunConfig.d50_um || 300,
          estYield: activeRunConfig.estYield || activeRunConfig.pectinYield || null,
          estQuality: activeRunConfig.estQuality || null
        },
        results: {
          peelMass: activeRunConfig.peelMass,
          pectinMass: 0,
          quality: "Pending Analysis",
          yield: 0
        },
        sensorLogs: []
      };

      setPastRuns((prev) => [newRunRecord, ...prev]);
    }

    // Reset back to main screen
    setScreenHistory(['main']);
    setCurrentScreen('main');
  };

  // Update past run details (from editing in PastRunsScreen)

  const handleDeactivateRun = async (run) => {
    try {
      await fetch(`http://127.0.0.1:5000/api/runs/${run.run_id}/stop?is_simulated=${run.is_simulated}&device_id=${run.device_id}`, { method: "POST" });
      const res = await fetch("http://127.0.0.1:5000/api/runs/recent");
      if (res.ok) {
          const runs = await res.json();
          setRecentRuns(runs);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleDeleteRun = async (run) => {
    try {
      await fetch(`http://127.0.0.1:5000/api/runs/${run.run_id}/delete?is_simulated=${run.is_simulated}&device_id=${run.device_id}`, { method: "POST" });
      const res = await fetch("http://127.0.0.1:5000/api/runs/recent");
      if (res.ok) {
          const runs = await res.json();
          setRecentRuns(runs);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleUpdatePastRun = (updatedRun) => {
    setPastRuns((prev) =>
      prev.map((run) => (run.id === updatedRun.id ? updatedRun : run))
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 font-sans">
      {/* Global Header */}
      <Header
        currentScreen={currentScreen}
        onBack={handleBack}
        onNavigate={navigateTo}
      />

      {/* Screen Views Controller */}
      <main className="flex-1 flex flex-col justify-center">
        {currentScreen === 'main' && (
          <MainScreen onNavigate={navigateTo} />
        )}

        {currentScreen === 'run_config' && (
          <RunConfigScreen
            mode={selectedMode}
            onStartRun={handleStartActiveRun}
            initialConfig={prefilledRunConfig}
          />
        )}

        {currentScreen === 'active_run' && activeRunConfig && (
          <ActiveRunScreen
            runConfig={activeRunConfig}
            onFinishRun={handleFinishActiveRun}
            onCancelRun={() => {
              setScreenHistory(['main']);
              setCurrentScreen('main');
            }}
          />
        )}

        {currentScreen === 'review_run' && activeRunConfig && (
          <ReviewRunScreen
            runConfig={activeRunConfig}
            onBack={() => {
              setScreenHistory(['main']);
              setCurrentScreen('main');
            }}
          />
        )}

        {currentScreen === 'past_runs' && (
          <PastRunsScreen
            pastRuns={pastRuns}
            onUpdatePastRun={handleUpdatePastRun}
            onDeactivateRun={handleDeactivateRun}
            onDeleteRun={handleDeleteRun}
            onResumeRun={(run) => {
              const config = typeof run.config_json === 'string' ? JSON.parse(run.config_json || "{}") : (run.config || {});
              setActiveRunConfig({
                ...config,
                runName: run.run_id || run.id,
                isSimulated: run.is_simulated,
                deviceId: run.device_id,
                startTime: run.start_time || run.date
              });
              navigateTo('active_run');
            }}
            onReviewRun={(run) => {
              const config = typeof run.config_json === 'string' ? JSON.parse(run.config_json || "{}") : (run.config || {});
              setActiveRunConfig({
                ...config,
                runName: run.run_id || run.id,
                isSimulated: run.is_simulated,
                deviceId: run.device_id,
                startTime: run.start_time || run.date
              });
              navigateTo('review_run');
            }}
          />
        )}
        
        {currentScreen === 'simulation_campaign' && (
          <SimulationCampaignScreen 
            initialState={reviewCampaignState} 
            onLaunchOptimizedRun={(recipe) => {
              setPrefilledRunConfig(recipe);
              navigateTo('run_config');
            }}
          />
        )}
        
        {currentScreen === 'past_campaigns' && (
          <PastCampaignsScreen 
             onReviewCampaign={async (id) => {
                try {
                    const res = await fetch(`http://127.0.0.1:5000/api/campaign/${id}`);
                    if (res.ok) {
                        const stateData = await res.json();
                        setReviewCampaignState(stateData);
                        navigateTo('simulation_campaign');
                    }
                } catch (e) { console.error(e); }
             }}
          />
        )}

        {currentScreen === 'kinetic_sandbox' && (
          <KineticSandboxScreen
            onTransferToRun={(scenario) => {
              setPrefilledRunConfig(scenario);
              navigateTo('run_config');
            }}
            onBack={() => {
              setScreenHistory(['main']);
              setCurrentScreen('main');
            }}
          />
        )}
        {currentScreen === 'economics' && (
          <EconomicsScreen />
        )}
      </main>
    </div>
  );
}
