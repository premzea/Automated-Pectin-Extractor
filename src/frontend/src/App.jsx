import React, { useState } from 'react';
import Header from './components/Header';
import MainScreen from './components/MainScreen';
import NewRunScreen from './components/NewRunScreen';
import RunConfigScreen from './components/RunConfigScreen';
import ActiveRunScreen from './components/ActiveRunScreen';
import PastRunsScreen from './components/PastRunsScreen';
import { INITIAL_PAST_RUNS } from './test/mockData';

export default function App() {
  // Navigation State: 'main' | 'new_run_select' | 'run_config' | 'active_run' | 'past_runs'
  const [currentScreen, setCurrentScreen] = useState('main');
  const [screenHistory, setScreenHistory] = useState(['main']);

  // Selected Mode State: 'experiment' | 'optimized'
  const [selectedMode, setSelectedMode] = useState('experiment');

  // Active Run Config State
  const [activeRunConfig, setActiveRunConfig] = useState(null);

  // Past Runs Database State
  const [pastRuns, setPastRuns] = useState(INITIAL_PAST_RUNS);

  // Navigate to a new screen and track navigation history
  const navigateTo = (nextScreen) => {
    setScreenHistory((prev) => [...prev, nextScreen]);
    setCurrentScreen(nextScreen);
  };

  // Back button handler
  const handleBack = () => {
    if (screenHistory.length > 1) {
      const newHistory = [...screenHistory];
      newHistory.pop(); // Remove current screen
      const previousScreen = newHistory[newHistory.length - 1];
      setScreenHistory(newHistory);
      setCurrentScreen(previousScreen);
    } else {
      setCurrentScreen('main');
    }
  };

  // Handle Mode Selection in Screen 2
  const handleSelectMode = (mode) => {
    setSelectedMode(mode);
    navigateTo('run_config');
  };

  // Start active run from Screen 3
  const handleStartActiveRun = (configData) => {
    setActiveRunConfig(configData);
    navigateTo('active_run');
  };

  // Complete Active Run (Stop Run countdown finished)
  const handleFinishActiveRun = () => {
    if (activeRunConfig) {
      const newRunRecord = {
        id: `RUN-${new Date().getFullYear()}-${Math.floor(Math.random() * 900 + 100)}`,
        date: new Date().toISOString().slice(0, 10),
        name: activeRunConfig.runName,
        estimated: {
          peelMass: activeRunConfig.peelMass,
          time: activeRunConfig.time,
          ph: activeRunConfig.ph,
          temp: activeRunConfig.temp,
          lsr: activeRunConfig.lsr,
          ripeness: activeRunConfig.ripeness,
          estYield: activeRunConfig.estYield || 11.5,
          estQuality: activeRunConfig.estQuality || "High Grade (DE > 65%)"
        },
        results: {
          peelMass: activeRunConfig.peelMass,
          pectinMass: Number((activeRunConfig.peelMass * 0.11).toFixed(2)),
          quality: "High Grade (DE 65%)",
          yield: 11.0
        },
        sensorLogs: [
          { timestamp: "12:00:00", ph: activeRunConfig.ph, temp: activeRunConfig.temp, conductimeter: 2.45, turbidity: 18.5 },
          { timestamp: "12:05:00", ph: activeRunConfig.ph + 0.01, temp: activeRunConfig.temp + 0.2, conductimeter: 2.48, turbidity: 18.9 }
        ]
      };

      setPastRuns((prev) => [newRunRecord, ...prev]);
    }

    // Reset back to main screen
    setScreenHistory(['main']);
    setCurrentScreen('main');
  };

  // Update past run details (from editing in PastRunsScreen)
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

        {currentScreen === 'new_run_select' && (
          <NewRunScreen onSelectMode={handleSelectMode} />
        )}

        {currentScreen === 'run_config' && (
          <RunConfigScreen
            mode={selectedMode}
            onStartRun={handleStartActiveRun}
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

        {currentScreen === 'past_runs' && (
          <PastRunsScreen
            pastRuns={pastRuns}
            onUpdatePastRun={handleUpdatePastRun}
          />
        )}
      </main>
    </div>
  );
}
