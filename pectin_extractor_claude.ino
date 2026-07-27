/*
  =====================================================================
  Automated Pectin Extractor - Reactor Controller
  =====================================================================

  PIN MAP (rewritten to remove conflicts from the original draft):
  --------------------------------------------------------------------
  Digital:
    2  - valvesRele      (relay: HIGH = hot/heater valve open, LOW = cold/cooler valve open)
    3  - CondPower       (conductimeter excitation)
    4  - thermoDO        (MAX6675, reactor thermocouple)
    5  - thermoCS        (MAX6675, reactor thermocouple)
    6  - thermoCLK       (MAX6675, reactor thermocouple)
    7  - bigPumpIN1      (H-bridge, jacket feed pump)
    8  - bigPumpIN2      (H-bridge, jacket feed pump)
    9  - heater          (PWM, ceramic/cartridge heater via MOSFET)
    10 - lSensorPumpIN1  (H-bridge, reactor -> turbidity chamber pump)
    11 - lSensorPumpIN2  (H-bridge, reactor -> turbidity chamber pump)
    12 - acidPumpIN      (relay, acid dosing pump)
    13 - mixerRelay      (relay, stirrer/mixer) -- moved off A2

  Analog:
    A0 - CondReader        (conductimeter signal)
    A1 - pHReader          (pH probe signal)
    A2 - heaterTempSensor  (jacket heater-side thermistor)
    A3 - coolerTempSensor  (jacket cooler-side thermistor)
    A4/A5 - reserved for I2C (SDA/SCL) used by the BH1750 light sensor


  DESIGN NOTES:
  - Nothing in loop() calls delay(). All waiting is done by comparing
    millis() against a stored timestamp (see NonBlockingTimer / TimedAction
    below), so every subsystem keeps running concurrently.
  - Each sensor has its own averaging struct (SampleAverager) that takes
    one reading every `sampleInterval` ms and produces a fresh average
    every N samples, without blocking. This replaces the repeated
    "for (10 samples) { read(); delay(10); }" pattern.
  - Each physical subsystem (pH, reactor T, heater T/control, cooler T,
    jacket feed, light sensor + sampling pump, conductimeter, mixer) has
    its own function, called every loop() pass. Each function decides
    internally whether it's time to act.
  =====================================================================
*/

#include <Wire.h>
#include <BH1750.h>
#include "max6675.h"
#include <OneWire.h>
#include <DallasTemperature.h>


// ---------------------------------------------------------------------
// Non-blocking timing utilities
// ---------------------------------------------------------------------

// Fires "ready()" once every `interval` ms, forever, without blocking.
// Use for anything periodic: taking a sample, printing a log line, etc.

struct NonBlockingTimer {
  unsigned long lastTime = 0;
  unsigned long interval;

  NonBlockingTimer(unsigned long intervalMs) : interval(intervalMs) {}

  bool ready() {
    unsigned long now = millis();
    if (now - lastTime >= interval) {
      lastTime = now;
      return true;
    }
    return false;
  }

  void reset() { lastTime = millis(); }
};

// One-shot non-blocking "run this action for X ms, then stop".
// start() begins the countdown; isDone() returns true exactly once,
// the moment the duration elapses. Use this anywhere the old code
// used delay(pumpTime) to run a pump for a calculated duration.
struct TimedAction {
  bool active = false;
  unsigned long startTime = 0;
  unsigned long duration = 0;

  void start(unsigned long durationMs) {
    active = true;
    startTime = millis();
    duration = durationMs;
  }

  bool isRunning() {
    return active;
  }

  // Call every loop(). Returns true exactly once, when time is up.
  bool isDone() {
    if (active && (millis() - startTime >= duration)) {
      active = false;
      return true;
    }
    return false;
  }

  void cancel() { active = false; }
};

// Takes one sample every `sampleInterval` ms, averages the last
// `numSamples` of them, and exposes the result in `average`.
// `dataReady` is true for one loop() pass right when a fresh
// average is produced (mirrors the old "10 samples per second" idea,
// but without freezing the MCU while it collects them).
struct SampleAverager {
  int numSamples;
  NonBlockingTimer timer;
  float sum = 0;
  int count = 0;
  float average = 0;
  bool dataReady = false;

  SampleAverager(int n, unsigned long sampleIntervalMs)
    : numSamples(n), timer(sampleIntervalMs) {}

  // Pass it the raw sensor reading every loop(); it decides on its own
  // whether it's actually time to take a sample.
  void update(float rawSample) {
    dataReady = false;
    if (timer.ready()) {
      sum += rawSample;
      count++;
      if (count >= numSamples) {
        average = sum / numSamples;
        dataReady = true;
        sum = 0;
        count = 0;
      }
    }
  }
};

// ---------------------------------------------------------------------
// Reactor / process constants
// ---------------------------------------------------------------------

const float v0Reactor = 333;      // mL, initial reactor volume (liquid+solid mix, ideal density assumption)
const float CPWater = 4.184;      // J/g*C, used as a stand-in for the reactor mixture Cp
const float CPReactor = CPWater;  // For now. I will calculate a more accurate CP for the reactor. 

const float Ttolerance = 0.5;     // deg C, reactor temperature deadband
const float pHtolerance = 0.1;    // pH units, deadband

const float maxHeaterT = 96.87;   // deg C, above this the jacket water starts evaporating instead of heating further
                                   // (chosen for the lowest atmospheric pressure expected at the operating site)
const float jacketV = 1.0;        // mL, jacket internal volume

const float bigPumpQ = 7.0;       // mL/s, jacket feed pump flow rate
const float smallPumpQ = 1.5;     // mL/s, acid pump / sampling pump flow rate
const float volumeFalcon = 6.0;   // mL, target volume delivered to the turbidity read chamber

// ---------------------------------------------------------------------
// Pin map
// ---------------------------------------------------------------------

const int mixerRelay = 13;

const int thermoDO = 4;
const int thermoCS = 5;
const int thermoCLK = 6;

const int heaterTempSensor = A2;
const int coolerTempSensor = A3;

const int bigPumpIN1 = 7;
const int bigPumpIN2 = 8;

const int lSensorPumpIN1 = 10;
const int lSensorPumpIN2 = 11;

const int acidPumpIN = 12;

const int heater = 9;
const int valvesRele = 2;

const int CondPower = 3;
const int CondReader = A0;
const float refR = 100;   // ohm
const float calK = 1;     // conductimeter calibration constant, TODO: calibrate

const int pHReader = A1;

// ---------------------------------------------------------------------
// Global objects
// ---------------------------------------------------------------------

BH1750 lightMeter;
MAX6675 thermocouple(thermoCLK, thermoCS, thermoDO);

// One averager per sensor. (numSamples, ms per sample) -> ~1 fresh
// average per second when numSamples*msPerSample ~= 1000, same cadence
// as the original design, but non-blocking.
SampleAverager pHAvg(10, 100);
SampleAverager reactorTAvg(10, 100);
SampleAverager heaterTAvg(10, 100);
SampleAverager coolerTAvg(10, 100);
SampleAverager lightAvg(10, 100);
SampleAverager condAvg(10, 100);

#define ONE_WIRE_BUS1 A2
#define ONE_WIRE_BUS2 A3

OneWire oneWire1(ONE_WIRE_BUS1);
OneWire oneWire2(ONE_WIRE_BUS2);
DallasTemperature sensor1(&oneWire1);
DallasTemperature sensor2(&oneWire2);


// ---------------------------------------------------------------------
// Process state
// ---------------------------------------------------------------------

enum RunState { STATE_IDLE, STATE_RUN, STATE_POST_RUN };
RunState runState = STATE_IDLE; // TODO: drive this from the Python side (serial command) instead of hardcoding

float setpH = 4.0;   // overwritten by host/Python command
float setT = 70.0;   // overwritten by host/Python command

bool pHMeterRemoved = false;
float jacketVolIn = 0;         // mL currently held in the jacket
unsigned long tPHRemovedAt = 0;

// Jacket feed pump state machine (replaces delay()-based pump timing)
TimedAction jacketFeedAction;
bool jacketFeedIsHeating = false; // which direction the current TimedAction is for

// Turbidity-chamber sampling pump state machine
enum LightPumpState { LP_IDLE, LP_FILLING, LP_SETTLING, LP_EMPTYING };
LightPumpState lightPumpState = LP_IDLE;
TimedAction lightPumpAction;
NonBlockingTimer lightCycleTimer(10000); // kick off a new sample every 10 s

// Latest known values (updated whenever their averager produces a fresh reading)
float lastPH = NAN;
float lastReactorT = NAN;
float lastHeaterT = NAN;
float lastCoolerT = NAN;
float lastLux = NAN;
float lastConductivity = NAN;

// Serial log cadence
NonBlockingTimer logTimer(1000);

// ---------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------

void setup() {
  Serial.begin(9600);
  Wire.begin();
  lightMeter.begin();

  pinMode(mixerRelay, OUTPUT);
  pinMode(valvesRele, OUTPUT);
  pinMode(CondPower, OUTPUT);
  pinMode(acidPumpIN, OUTPUT);
  pinMode(lSensorPumpIN1, OUTPUT);
  pinMode(lSensorPumpIN2, OUTPUT);
  pinMode(bigPumpIN1, OUTPUT);
  pinMode(bigPumpIN2, OUTPUT);
  pinMode(heater, OUTPUT);

  pinMode(CondReader, INPUT);
  pinMode(pHReader, INPUT);

  digitalWrite(bigPumpIN1, LOW);
  digitalWrite(bigPumpIN2, LOW);
  digitalWrite(lSensorPumpIN1, LOW);
  digitalWrite(lSensorPumpIN2, LOW);
  digitalWrite(acidPumpIN, LOW);
  digitalWrite(mixerRelay, LOW);

  Serial.println("STATUS,boot_complete");
}

// ---------------------------------------------------------------------
// Sensor read + control functions (one per subsystem)
// ---------------------------------------------------------------------
// --- pH -----------------------------------------------------------------
void readAndControlPH() {
  int raw = analogRead(pHReader);
  pHAvg.update(raw);

  if (!pHAvg.dataReady) return;

  float voltage = pHAvg.average * (5.0 / 1023.0);
  float pHValue = 7.0 + ((2.5 - voltage) / 0.18); // calibrated so 2.5V = pH 7.0
  lastPH = pHValue;

  // Consideration #1: pH must be locked in before the reactor temperature
  // changes significantly, to protect the probe. So we only run this
  // control loop, and only remove the probe, while we're still close to
  // the starting/ambient temperature - the temperature control functions
  // check pHMeterRemoved before making big jacket moves (see below).
  if (pHValue > setpH + pHtolerance) {
    digitalWrite(acidPumpIN, HIGH);
  } else {
    digitalWrite(acidPumpIN, LOW);
    if (!pHMeterRemoved) { // no veo la necesidad de este if ********
      tPHRemovedAt = millis();
      Serial.println("STATUS,ph_meter_remove_now");
    }
  }
}

// --- Reactor temperature (read only; control lives in jacket feed) ------
void readReactorT() {
  reactorTAvg.update(thermocouple.readCelsius());
  if (reactorTAvg.dataReady) {
    lastReactorT = reactorTAvg.average;
  }
}



// --- Heater-side jacket temperature + heater PWM control ----------------
void readHeaterT() { // el DS18B20 es un sensor digital, pero esta conectado a un pin Analogo. TO DO: define analog pin as digital **************************************************
  sensor1.requestTemperatures();
  heaterTAvg.update(sensor1.getTempCByIndex(0)); 
  if (heaterTAvg.dataReady) {
    // TODO: replace with your thermistor's actual Steinhart-Hart / linear
    // calibration. Placeholder linear mapping assuming a 0-1023 -> 0-100C sensor.
    lastHeaterT = heaterTAvg.average;
  }
}

void readCoolerT() { // el DS18B20 es un sensor digital, pero esta conectado a un pin Analogo. TO DO: define analog pin as digital **************************************************
  sensor2.requestTemperatures();
  coolerTAvg.update((sensor2.getTempCByIndex(0)));
  if (coolerTAvg.dataReady) {
    lastCoolerT = (coolerTAvg.average / 1023.0) * 100.0; // TODO: calibrate
  }
}

void controlHeater() {
  if (isnan(lastReactorT) || isnan(lastHeaterT)) return; // solo sera nan en la primera decima de segundo, no? ****************************************
  if (setT <= lastReactorT) return; // reactor already at/above target, no preheating needed
  float remainingVol = jacketV*0.8 - jacketVolIn;

  float heaterTreq;
  heaterTreq = ((setT - lastReactorT) * v0Reactor / (remainingVol * 0.3)) + setT;

  if (lastHeaterT < (heaterTreq - 5)) {
    float denom = (maxHeaterT - lastHeaterT);
    if (denom < 0.1) denom = 0.1; // guard against divide-by-zero near max heater temp
    int intensity = (int)(((heaterTreq - lastHeaterT) / denom) * 255);
    intensity = constrain(intensity, 0, 255);
    analogWrite(heater, intensity);
  }
}

// --- Jacket feed (valve + big pump), non-blocking ------------------------
// Replaces the old delay()-based "turn pump on for computed duration" logic
// with a TimedAction: start it once, then just check isDone() every loop().
void controlJacketFeed() {
  if (isnan(lastReactorT)) return;
  // Finish any in-progress feed action first.
  if (jacketFeedAction.isRunning()) {
    if (jacketFeedAction.isDone()) {
      digitalWrite(bigPumpIN1, LOW);
      digitalWrite(bigPumpIN2, LOW);
      // jacketVolIn was already updated as an estimate when the action started;
    }
    return; // don't start a new feed while one is already running
  }

  bool needsCorrection = pHMeterRemoved &&
                          ((setT > lastReactorT + Ttolerance) || (setT < lastReactorT - Ttolerance)) &&
                          (jacketVolIn < jacketV * 0.8);
  if (!needsCorrection) return;

  if (setT < lastReactorT - Ttolerance) {
    // Need to heat: feed hot water from the heater side.
    digitalWrite(valvesRele, HIGH); // hot valve open, cold valve closed
    digitalWrite(bigPumpIN1, HIGH);
    digitalWrite(bigPumpIN2, LOW);
    float targetVol = (jacketV * 0.8 - jacketVolIn) * 0.3;
    unsigned long durationMs = (unsigned long)((targetVol / bigPumpQ) * 1000.0);
    jacketFeedAction.start(durationMs);
    jacketVolIn += targetVol; // open-loop estimate
    jacketFeedIsHeating = true;
  } else if (setT > lastReactorT + Ttolerance) {
    // Need to cool: feed cold water.
    if (isnan(lastCoolerT)) return; else {
        
      float denom = (lastCoolerT - setT);
      if (denom < 0.1) denom = 0.1; // guard against divide-by-zero near max heater temp
      float mCooler = ((setT - lastReactorT) / (lastCoolerT - setT)) * v0Reactor;
      if (mCooler < 0) mCooler = 0;
      digitalWrite(valvesRele, LOW); // cold valve open, hot valve closed
      digitalWrite(bigPumpIN1, HIGH);
      digitalWrite(bigPumpIN2, LOW);
      unsigned long durationMs = (unsigned long)((mCooler / bigPumpQ) * 0.8 * 1000.0);
      jacketFeedAction.start(durationMs);
      jacketVolIn += mCooler * 0.8;
      jacketFeedIsHeating = false;
    }
  }
}

// --- Light sensor + sampling pump, non-blocking state machine -----------
// Sequence every lightCycleTimer interval: pump reactor fluid into the
// turbidity chamber -> settle/read -> pump it back out.
void controlLightSensorAndPump() {
  switch (lightPumpState) {
    case LP_IDLE:
      if (lightCycleTimer.ready()) {
        digitalWrite(lSensorPumpIN1, HIGH);
        digitalWrite(lSensorPumpIN2, LOW);
        unsigned long fillMs = (unsigned long)((volumeFalcon / smallPumpQ) * 0.8 * 1000.0);
        lightPumpAction.start(fillMs);
        lightPumpState = LP_FILLING;
      }
      break;

    case LP_FILLING:
      if (lightPumpAction.isDone()) {
        digitalWrite(lSensorPumpIN1, LOW);
        digitalWrite(lSensorPumpIN2, LOW);
        lightPumpAction.start(500); // brief settle time before reading
        lightPumpState = LP_SETTLING;
      }
      break;

    case LP_SETTLING:
      // Take averaged readings while the sample settles.
      lightAvg.update(lightMeter.readLightLevel());
      if (lightAvg.dataReady) {
        lastLux = lightAvg.average;
      }
      if (lightPumpAction.isDone()) {
        digitalWrite(lSensorPumpIN1, LOW);
        digitalWrite(lSensorPumpIN2, HIGH); // reverse polarity to empty the chamber
        unsigned long emptyMs = (unsigned long)((volumeFalcon / smallPumpQ) * 1.2 * 1000.0);
        lightPumpAction.start(emptyMs);
        lightPumpState = LP_EMPTYING;
      }
      break;

    case LP_EMPTYING:
      if (lightPumpAction.isDone()) {
        digitalWrite(lSensorPumpIN1, LOW);
        digitalWrite(lSensorPumpIN2, LOW);
        lightPumpState = LP_IDLE; // waits for lightCycleTimer to fire again
      }
      break;
  }
}

// --- Conductimeter --------------------------------------------------------
void readConductivity() {
  condAvg.update(analogRead(CondReader));
  if (condAvg.dataReady) {
    float vAnalog = condAvg.average;
    if (vAnalog >= 1023) vAnalog = 1022; // guard divide-by-zero
    lastConductivity = calK * (1.0 / (refR * (vAnalog / (1023.0 - vAnalog))));
  }
}

// --- Mixer ------------------------------------------------------------
void controlMixer(bool on) {
  digitalWrite(mixerRelay, on ? HIGH : LOW);
}

// --- Serial logging, keyword-tagged for the Python side ------------------
// One CSV line per cycle: DATA,<millis>,<reactorT>,<heaterT>,<coolerT>,<pH>,<lux>,<conductivity>
// Any field not yet available is sent as "NA" so the Python parser can
// still align columns.
void logData() {
  if (!logTimer.ready()) return;

  Serial.print("DATA,");
  Serial.print(millis());
  Serial.print(",");
  Serial.print(isnan(lastReactorT) ? "NA" : String(lastReactorT, 2));
  Serial.print(",");
  Serial.print(isnan(lastHeaterT) ? "NA" : String(lastHeaterT, 2));
  Serial.print(",");
  Serial.print(isnan(lastCoolerT) ? "NA" : String(lastCoolerT, 2));
  Serial.print(",");
  Serial.print(isnan(lastPH) ? "NA" : String(lastPH, 3));
  Serial.print(",");
  Serial.print(isnan(lastLux) ? "NA" : String(lastLux, 2));
  Serial.print(",");
  Serial.println(isnan(lastConductivity) ? "NA" : String(lastConductivity, 4));
}

// --- Post-run drain/refill sequence, non-blocking -------------------------
enum PostRunState { PR_START, PR_DRAIN_JACKET, PR_REFILL_COLD, PR_DONE };
PostRunState postRunState = PR_START;
TimedAction postRunAction;

void runPostRunSequence() {
  switch (postRunState) {
    case PR_START:
      analogWrite(heater, 0);
      digitalWrite(valvesRele, HIGH); // hot valve open, cold closed
      digitalWrite(bigPumpIN1, LOW);
      digitalWrite(bigPumpIN2, HIGH); // reverse: drain jacket back to heater reservoir
      postRunAction.start((unsigned long)((jacketVolIn / bigPumpQ) * 1.2 * 1000.0));
      postRunState = PR_DRAIN_JACKET;
      break;

    case PR_DRAIN_JACKET:
      if (postRunAction.isDone()) {
        digitalWrite(valvesRele, LOW); // cold valve open, hot closed
        digitalWrite(bigPumpIN1, HIGH);
        digitalWrite(bigPumpIN2, LOW);
        postRunAction.start((unsigned long)((jacketV * 0.8 / bigPumpQ) * 1000.0));
        postRunState = PR_REFILL_COLD;
      }
      break;

    case PR_REFILL_COLD:
      if (postRunAction.isDone()) {
        digitalWrite(bigPumpIN1, LOW);
        digitalWrite(bigPumpIN2, LOW);
        jacketVolIn = jacketV * 0.8;
        postRunState = PR_DONE;
        Serial.println("STATUS,post_run_complete");
      }
      break;

    case PR_DONE:
      // nothing to do, sits here until runState changes again
      break;
  }
}

// ---------------------------------------------------------------------
// Serial command handling (host/Python sets mode, setT, setpH)
// Expected line formats:
//   RUN                -> starts extraction
//   STOP               -> moves to post-run drain/cool sequence
//   SET,T,<value>      -> updates setT
//   SET,PH,<value>     -> updates setpH
// ---------------------------------------------------------------------
void handleSerialCommands() {
  if (!Serial.available()) return;
  String line = Serial.readStringUntil('\n');
  line.trim();

  if (line == "RUN") {
    runState = STATE_RUN;
    pHMeterRemoved = false;
    jacketVolIn = 0;
    Serial.println("STATUS,run_started");
  } else if (line == "pHMeterRemoved") {
    runState = STATE_RUN;
    pHMeterRemoved = true;
    jacketVolIn = 0;
    lastPH = NAN;
    Serial.println("STATUS,run_pHmeterRemoved");
  } else if (line == "STOP") {
    runState = STATE_POST_RUN;
    postRunState = PR_START;
    Serial.println("STATUS,run_stopping");
  } else if (line.startsWith("SET,T,")) {
    setT = line.substring(6).toFloat();
    Serial.print("STATUS,setT_updated,"); Serial.println(setT);
  } else if (line.startsWith("SET,PH,")) {
    setpH = line.substring(7).toFloat();
    Serial.print("STATUS,setpH_updated,"); Serial.println(setpH);
  }
}

// ---------------------------------------------------------------------
// Main loop - non-blocking, every subsystem gets a turn every pass
// ---------------------------------------------------------------------
void loop() {
  handleSerialCommands();

  switch (runState) {
    case STATE_IDLE:
      // waiting for a RUN command
      break;

    case STATE_RUN:
      controlMixer(true);
      readReactorT();
      readHeaterT();
      readCoolerT();
      readAndControlPH();
      controlHeater();
      controlJacketFeed();
      controlLightSensorAndPump();
      readConductivity();
      logData();
      break;

    case STATE_POST_RUN:
      controlMixer(false);
      runPostRunSequence();
      if (postRunState == PR_DONE) {
        runState = STATE_IDLE;
      }
      break;
  }
}
