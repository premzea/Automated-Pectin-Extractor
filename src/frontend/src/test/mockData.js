// Mock Data & Helper Functions for PassionFruit Pectin Extractor (Test Directory)

export const INITIAL_PAST_RUNS = [
  {
    id: "RUN-2026-089",
    date: "2026-07-28",
    name: "Standard Batch 14",
    estimated: {
      peelMass: 45.0, // g (Must be 1st column)
      time: 60, // min
      peakYieldTime: 52, // min (Column after time)
      ph: 2.2,
      temp: 85, // °C
      lsr: 15, // LSR (Liquid-to-Solid Ratio 1:15)
      ripeness: "Medium (Stage 3)",
      estYield: 11.5, // %
      estQuality: "High Grade (DE 68%)"
    },
    results: {
      peelMass: 45.0, // Read-only
      pectinMass: 4.85, // Editable
      quality: "High Grade (DE 68%)", // Editable
      yield: 10.78 // Auto-calculated (pectinMass / peelMass * 100)
    },
    sensorLogs: [
      { timestamp: "10:00:00", ph: 2.19, temp: 84.8, conductimeter: 2.41, turbidity: 17.8 },
      { timestamp: "10:05:00", ph: 2.20, temp: 85.1, conductimeter: 2.45, turbidity: 18.2 },
      { timestamp: "10:10:00", ph: 2.21, temp: 85.0, conductimeter: 2.48, turbidity: 18.9 },
      { timestamp: "10:15:00", ph: 2.20, temp: 84.9, conductimeter: 2.50, turbidity: 19.4 },
      { timestamp: "10:20:00", ph: 2.22, temp: 85.2, conductimeter: 2.53, turbidity: 19.8 }
    ]
  },
  {
    id: "RUN-2026-088",
    date: "2026-07-25",
    name: "DSD Optimized Trial 03",
    estimated: {
      peelMass: 38.5,
      time: 45,
      peakYieldTime: 38,
      ph: 2.0,
      temp: 90,
      lsr: 20,
      ripeness: "Ripe (Stage 4)",
      estYield: 12.5,
      estQuality: "Ultra Pure (DE 72%)"
    },
    results: {
      peelMass: 38.5,
      pectinMass: 4.62,
      quality: "Ultra Pure (DE 72%)",
      yield: 12.0
    },
    sensorLogs: [
      { timestamp: "14:15:00", ph: 2.01, temp: 89.9, conductimeter: 2.80, turbidity: 22.1 },
      { timestamp: "14:20:00", ph: 2.00, temp: 90.1, conductimeter: 2.85, turbidity: 22.9 },
      { timestamp: "14:25:00", ph: 1.99, temp: 90.0, conductimeter: 2.91, turbidity: 23.4 },
      { timestamp: "14:30:00", ph: 2.00, temp: 90.2, conductimeter: 2.95, turbidity: 24.0 }
    ]
  },
  {
    id: "RUN-2026-087",
    date: "2026-06-14",
    name: "Low Temp Acid Hydrolysis",
    estimated: {
      peelMass: 50.0,
      time: 90,
      peakYieldTime: 78,
      ph: 1.8,
      temp: 75,
      lsr: 12,
      ripeness: "Unripe (Stage 1)",
      estYield: 8.5,
      estQuality: "Medium Grade (DE 54%)"
    },
    results: {
      peelMass: 50.0,
      pectinMass: 3.90,
      quality: "Medium Grade (DE 54%)",
      yield: 7.8
    },
    sensorLogs: [
      { timestamp: "09:00:00", ph: 1.81, temp: 74.9, conductimeter: 1.95, turbidity: 12.4 },
      { timestamp: "09:15:00", ph: 1.80, temp: 75.2, conductimeter: 1.98, turbidity: 13.1 },
      { timestamp: "09:30:00", ph: 1.79, temp: 75.0, conductimeter: 2.02, turbidity: 13.8 }
    ]
  }
];

// Formula calculation matching response surface model
export const calculateResponseSurfaceYield = (pH, T, ET, LSR) => {
  const phVal = Number(pH) || 3.0;
  const tVal = Number(T) || 70.0;
  const etVal = Number(ET) || 60.0;
  const lsrVal = Number(LSR) || 20.0;

  const yieldPct = (
    47.40
    - 13.71 * phVal
    + 7.06 * tVal
    + 3.80 * etVal
    - 8.66 * (tVal ** 2)
    + 6.91 * (etVal ** 2)
    - 3.28 * (tVal * etVal)
    - 2.245 * lsrVal
    + 0.008 * (lsrVal ** 2)
    + 0.235 * (tVal * lsrVal)
    - 0.0001 * (etVal * lsrVal)
  );

  return Number(yieldPct.toFixed(2));
};

// Mock DSD Optimization Algorithm predictor based on Ripeness (1 to 5)
export const getDSDOptimizedValues = (ripenessLevel) => {
  const level = Number(ripenessLevel) || 3;
  
  const time = Math.round(40 + level * 6);
  const peakYieldTime = Math.round(time * 0.85);
  const ph = Number((1.8 + (5 - level) * 0.12).toFixed(2));
  const temp = Math.round(92 - level * 2.5);
  const lsr = Math.round(10 + level * 2);
  const estYield = calculateResponseSurfaceYield(ph, temp, time, lsr);
  const estQuality = level >= 4 ? "Ultra Pure (DE > 70%)" : level >= 3 ? "High Grade (DE 65-70%)" : "Standard Grade (DE 55-65%)";
  
  return { time, peakYieldTime, ph, temp, lsr, estYield, estQuality };
};

// Generates next sensor snapshot for streaming table
export const generateNextSensorReading = (targetParams, baseTimeInSeconds) => {
  const mins = Math.floor(baseTimeInSeconds / 60);
  const secs = baseTimeInSeconds % 60;
  const timeStr = `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const tempJitter = (Math.random() * 0.4 - 0.2).toFixed(1);
  const phJitter = (Math.random() * 0.04 - 0.02).toFixed(2);
  const condJitter = (Math.random() * 0.08 - 0.04).toFixed(2);
  const turbJitter = (Math.random() * 0.6 - 0.3).toFixed(1);

  return {
    time: timeStr,
    ph: Number((targetParams.ph + parseFloat(phJitter)).toFixed(2)),
    temp: Number((targetParams.temp + parseFloat(tempJitter)).toFixed(1)),
    conductimeter: Number((2.45 + parseFloat(condJitter)).toFixed(2)),
    turbidity: Number((18.5 + parseFloat(turbJitter)).toFixed(1))
  };
};
