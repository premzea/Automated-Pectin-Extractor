/*
  =====================================================================
  Automated Pectin Extractor - Reactor Controller (Bridge/WiFi version)
  =====================================================================

  This is the WiFi-capable version. The MCU (STM32U585) has no WiFi
  radio of its own - only the Uno Q's Linux side (Qualcomm QRB2210) does.
  So this sketch no longer talks over Serial to a tethered PC; instead
  it exposes its data and commands as RPC functions over the internal
  Arduino_RouterBridge link, to be picked up by a Python relay script
  running on the Uno Q's Linux side (see uno_q_bridge_relay.py), which
  forwards everything to your PC over a WebSocket.

  WHAT CHANGED FROM THE SERIAL VERSION:
  - Serial.println("DATA,...") -> a get_readings() RPC function the
    Python relay calls whenever it wants fresh values.
  - Serial.println("STATUS,...") -> pushStatus() appends to a small
    queue; get_status_events() RPC function drains it. (The sketch
    can't push to Python proactively over this link in the simple
    call/response pattern used here, so Python polls both functions
    on a timer instead - see the relay script.)
  - handleSerialCommands() -> five separate RPC functions
    (run/stop/set_temperature/set_ph/ph_meter_removed), each callable
    directly by Python with typed arguments. No more string parsing.
  - Everything else (non-blocking timers, sensor averaging, jacket
    feed gating, DS18B20 driver) is UNCHANGED from the serial version.

  PIN MAP: identical to the serial version - see that file's header
  comment for the full pin table.
  =====================================================================
*/

#include <Wire.h>
#include <BH1750.h>
#include "max6675.h"
#include <OneWire.h>
#include <DallasTemperature.h>
#include "Arduino_RouterBridge.h"

// ---------------------------------------------------------------------
// Non-blocking timing utilities (unchanged from the serial version)
// ---------------------------------------------------------------------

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

  bool isDone() {
    if (active && (millis() - startTime >= duration)) {
      active = false;
      return true;
    }
    return false;
  }

  void cancel() { active = false; }
};

struct SampleAverager {
  int numSamples;
  NonBlockingTimer timer;
  float sum = 0;
  int count = 0;
  float average = 0;
  bool dataReady = false;

  SampleAverager(int n, unsigned long sampleIntervalMs)
    : numSamples(n), timer(sampleIntervalMs) {}

  void update(float rawSample) {
    dataReady = false;
    if (timer.ready()) {
      addSample(rawSample);
    }
  }

  void addSample(float rawSample) {
    sum += rawSample;
    count++;
    if (count >= numSamples) {
      average = sum / numSamples;
      dataReady = true;
      sum = 0;
      count = 0;
    } else {
      dataReady = false;
    }
  }
};

struct DS18B20Reader {
  DallasTemperature* sensor;
  NonBlockingTimer requestTimer;
  unsigned long conversionDelayMs;
  bool waitingForConversion = false;
  unsigned long conversionStart = 0;
  float lastRawReading = NAN;
  bool freshReadingAvailable = false;

  DS18B20Reader(DallasTemperature* s, unsigned long requestIntervalMs, unsigned long conversionMs)
    : sensor(s), requestTimer(requestIntervalMs), conversionDelayMs(conversionMs) {}

  void update() {
    freshReadingAvailable = false;

    if (!waitingForConversion) {
      if (requestTimer.ready()) {
        sensor->requestTemperatures();
        conversionStart = millis();
        waitingForConversion = true;
      }
    } else if (millis() - conversionStart >= conversionDelayMs) {
      float reading = sensor->getTempCByIndex(0);
      if (reading > -100.0) {
        lastRawReading = reading;
        freshReadingAvailable = true;
      }
      waitingForConversion = false;
    }
  }
};

// ---------------------------------------------------------------------
// Reactor / process constants (unchanged)
// ---------------------------------------------------------------------

const float v0Reactor = 333;
const float CPWater = 4.184;
const float CPReactor = CPWater;

const float Ttolerance = 0.5;
const float pHtolerance = 0.1;

const float maxHeaterT = 96.87;
const float jacketV = 1.0; // NOTE: confirm units (L vs mL) - see prior review

const float bigPumpQ = 7.0; //ml/s
const float smallPumpQ = 1.5; //ml/s
const float volumeFalcon = 6.0; //mL

// ---------------------------------------------------------------------
// Pin map (unchanged)
// ---------------------------------------------------------------------

const int mixerRelay = 13;

const int thermoDO = 4;
const int thermoCS = 5;
const int thermoCLK = 6;

#define ONE_WIRE_BUS1 A2
#define ONE_WIRE_BUS2 A3

const int bigPumpIN1 = 7;
const int bigPumpIN2 = 8;

const int lSensorPumpIN1 = 10;
const int lSensorPumpIN2 = 11;

const int acidPumpIN = 12;

const int heater = 9;
const int valvesRele = 2;

const int CondPower = 3;
const int CondReader = A0;
const float refR = 100;
const float calK = 1;

const int pHReader = A1;

// ---------------------------------------------------------------------
// Global objects
// ---------------------------------------------------------------------

BH1750 lightMeter;
MAX6675 thermocouple(thermoCLK, thermoCS, thermoDO);

OneWire oneWire1(ONE_WIRE_BUS1);
OneWire oneWire2(ONE_WIRE_BUS2);

DallasTemperature sensor1(&oneWire1);
DallasTemperature sensor2(&oneWire2);

SampleAverager pHAvg(10, 100);
SampleAverager reactorTAvg(10, 100);
SampleAverager heaterTAvg(10, 100);
SampleAverager coolerTAvg(10, 100);
SampleAverager lightAvg(10, 100);
SampleAverager condAvg(10, 100);

DS18B20Reader heaterDS(&sensor1, 100, 100);
DS18B20Reader coolerDS(&sensor2, 100, 100);

// ---------------------------------------------------------------------
// Process state (unchanged)
// ---------------------------------------------------------------------

enum RunState { STATE_IDLE, STATE_RUN, STATE_POST_RUN };
RunState runState = STATE_IDLE;

float setpH = 4.0;
float setT = 70.0;

bool pHMeterRemoved = false;
bool pHRemovalNoticeSent = false;
float jacketVolIn = 0;
unsigned long tPHRemovedAt = 0;

TimedAction jacketFeedAction;
bool jacketFeedIsHeating = false;

enum LightPumpState { LP_IDLE, LP_FILLING, LP_SETTLING, LP_EMPTYING };
LightPumpState lightPumpState = LP_IDLE;
TimedAction lightPumpAction;
NonBlockingTimer lightCycleTimer(10000);

float lastPH = NAN;
float lastReactorT = NAN;
float lastHeaterT = NAN;
float lastCoolerT = NAN;
float lastLux = NAN;
float lastConductivity = NAN;

// ---------------------------------------------------------------------
// Status event queue - replaces Serial.println("STATUS,...")
// Python polls get_status_events() and drains this on its own schedule,
// since this simple RPC pattern is call/response (Python asks, MCU
// answers) rather than the MCU pushing to Python unprompted.
// ---------------------------------------------------------------------

const int MAX_STATUS_QUEUE = 10;
String statusQueue[MAX_STATUS_QUEUE];
int statusQueueCount = 0;

void pushStatus(const String& msg) {
  if (statusQueueCount < MAX_STATUS_QUEUE) {
    statusQueue[statusQueueCount] = msg;
    statusQueueCount++;
  }
  // if the queue is full we drop new events rather than overwrite old
  // ones - with Python polling ~once/sec this should only fill up if
  // the WiFi link is down for several seconds in a row.
}

String getStatusEvents() {
  if (statusQueueCount == 0) return String("");
  String out = statusQueue[0];
  for (int i = 1; i < statusQueueCount; i++) {
    out += ";" + statusQueue[i];
  }
  statusQueueCount = 0;
  return out;
}

// ---------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------

void setup() {
  Bridge.begin();
  Monitor.begin(115200); // on-board debug output, viewable via App Lab - not the data channel to your PC anymore

  sensor1.begin();
  sensor2.begin();
  sensor1.setWaitForConversion(false);
  sensor2.setWaitForConversion(false);
  sensor1.setResolution(9);
  sensor2.setResolution(9);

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

  // --- Register everything Python can call ---
  Bridge.provide_safe("get_readings", getReadings);
  Bridge.provide_safe("get_status_events", getStatusEvents);
  Bridge.provide_safe("run", startRun);
  Bridge.provide_safe("stop", stopRun);
  Bridge.provide_safe("set_temperature", setTemperature);
  Bridge.provide_safe("set_ph", setPh);
  Bridge.provide_safe("ph_meter_removed", confirmPhRemoved);

  pushStatus("boot_complete");
  Monitor.println("Boot complete, Bridge RPC ready.");
}

// ---------------------------------------------------------------------
// RPC-callable command handlers (replace handleSerialCommands())
// ---------------------------------------------------------------------

bool startRun() {
  runState = STATE_RUN;
  pHMeterRemoved = false;
  pHRemovalNoticeSent = false;
  jacketVolIn = 0;
  pushStatus("run_started");
  return true;
}

bool stopRun() {
  runState = STATE_POST_RUN;
  postRunState_reset();
  pushStatus("run_stopping");
  return true;
}

bool setTemperature(float t) {
  setT = t;
  pushStatus("setT_updated," + String(t));
  return true;
}

bool setPh(float ph) {
  setpH = ph;
  pushStatus("setpH_updated," + String(ph));
  return true;
}

bool confirmPhRemoved() {
  pHMeterRemoved = true;
  pushStatus("run_pHmeterRemoved");
  return true;
}

// One CSV string, same field order as the old DATA line (minus the
// "DATA," tag and the millis() timestamp, which the relay adds itself
// so the timestamp reflects when Python actually received it).
String getReadings() {
  String out = String(millis()) + "," +
               (isnan(lastReactorT) ? "NA" : String(lastReactorT, 2)) + "," +
               (isnan(lastHeaterT) ? "NA" : String(lastHeaterT, 2)) + "," +
               (isnan(lastCoolerT) ? "NA" : String(lastCoolerT, 2)) + "," +
               (isnan(lastPH) ? "NA" : String(lastPH, 3)) + "," +
               (isnan(lastLux) ? "NA" : String(lastLux, 2)) + "," +
               (isnan(lastConductivity) ? "NA" : String(lastConductivity, 4));
  return out;
}

// ---------------------------------------------------------------------
// Sensor read + control functions (unchanged from the serial version)
// ---------------------------------------------------------------------

void readAndControlPH() {
  int raw = analogRead(pHReader);
  pHAvg.update(raw);
  if (!pHAvg.dataReady) return;

  float voltage = pHAvg.average * (5.0 / 1023.0);
  float pHValue = 7.0 + ((2.5 - voltage) / 0.18);
  lastPH = pHValue;

  if (pHValue > setpH + pHtolerance) {
    digitalWrite(acidPumpIN, HIGH);
    pHRemovalNoticeSent = false;
  } else {
    digitalWrite(acidPumpIN, LOW);
    if (!pHMeterRemoved && !pHRemovalNoticeSent) {
      pushStatus("ph_meter_remove_now");
      pHRemovalNoticeSent = true;
    }
  }
}

void readReactorT() {
  reactorTAvg.update(thermocouple.readCelsius());
  if (reactorTAvg.dataReady) {
    lastReactorT = reactorTAvg.average;
  }
}

void readHeaterT() {
  heaterDS.update();
  if (heaterDS.freshReadingAvailable) {
    heaterTAvg.addSample(heaterDS.lastRawReading);
  }
  if (heaterTAvg.dataReady) {
    lastHeaterT = heaterTAvg.average;
  }
}

void readCoolerT() {
  coolerDS.update();
  if (coolerDS.freshReadingAvailable) {
    coolerTAvg.addSample(coolerDS.lastRawReading);
  }
  if (coolerTAvg.dataReady) {
    lastCoolerT = coolerTAvg.average;
  }
}

void controlHeater() {
  if (isnan(lastReactorT) || isnan(lastHeaterT)) return;
  if (setT <= lastReactorT) return;

  float remainingVol = jacketV * 0.8 - jacketVolIn;
  if (remainingVol <= 0.001) return;

  float heaterTreq = ((setT - lastReactorT) * v0Reactor / (remainingVol * 0.3)) + setT;

  if (lastHeaterT < (heaterTreq - 5)) {
    float denom = (maxHeaterT - lastHeaterT);
    if (denom < 1) denom = 1;
    int intensity = (int)(((heaterTreq - lastHeaterT) / denom) * 255);
    intensity = constrain(intensity, 0, 255);
    analogWrite(heater, intensity);
  }
}

// GATE: no new jacket feed can start until the pH probe is confirmed
// removed (via the ph_meter_removed RPC call from Python). This check
// is the first line in the function, before any temperature math.
void controlJacketFeed() {
  if (isnan(lastReactorT)) return;

  if (jacketFeedAction.isRunning()) {
    if (jacketFeedAction.isDone()) {
      digitalWrite(bigPumpIN1, LOW);
      digitalWrite(bigPumpIN2, LOW);
    }
    return;
  }

  if (!pHMeterRemoved) return; // <-- the gate

  bool needsCorrection = ((setT > lastReactorT + Ttolerance) || (setT < lastReactorT - Ttolerance)) &&
                          (jacketVolIn < jacketV * 0.8);
  if (!needsCorrection) return;

  if (setT < lastReactorT - Ttolerance) {
    digitalWrite(valvesRele, HIGH);
    digitalWrite(bigPumpIN1, HIGH);
    digitalWrite(bigPumpIN2, LOW);
    float targetVol = (jacketV * 0.8 - jacketVolIn) * 0.3;
    unsigned long durationMs = (unsigned long)((targetVol / bigPumpQ) * 1000.0);
    jacketFeedAction.start(durationMs);
    jacketVolIn += targetVol;
    jacketFeedIsHeating = true;
  } else if (setT > lastReactorT + Ttolerance) {
    if (isnan(lastCoolerT)) return;
    float denom = (lastCoolerT - setT);
    if (denom >= 0) return;
    float mCooler = ((setT - lastReactorT) / denom) * v0Reactor;
    if (mCooler < 0) mCooler = 0;
    digitalWrite(valvesRele, LOW);
    digitalWrite(bigPumpIN1, HIGH);
    digitalWrite(bigPumpIN2, LOW);
    unsigned long durationMs = (unsigned long)((mCooler / bigPumpQ) * 0.8 * 1000.0);
    jacketFeedAction.start(durationMs);
    jacketVolIn += mCooler * 0.8;
    jacketFeedIsHeating = false;
  }
}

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
        lightPumpAction.start(500);
        lightPumpState = LP_SETTLING;
      }
      break;

    case LP_SETTLING:
      lightAvg.update(lightMeter.readLightLevel());
      if (lightAvg.dataReady) {
        lastLux = lightAvg.average;
      }
      if (lightPumpAction.isDone()) {
        digitalWrite(lSensorPumpIN1, LOW);
        digitalWrite(lSensorPumpIN2, HIGH);
        unsigned long emptyMs = (unsigned long)((volumeFalcon / smallPumpQ) * 1.2 * 1000.0);
        lightPumpAction.start(emptyMs);
        lightPumpState = LP_EMPTYING;
      }
      break;

    case LP_EMPTYING:
      if (lightPumpAction.isDone()) {
        digitalWrite(lSensorPumpIN1, LOW);
        digitalWrite(lSensorPumpIN2, LOW);
        lightPumpState = LP_IDLE;
      }
      break;
  }
}

void readConductivity() {
  condAvg.update(analogRead(CondReader));
  if (condAvg.dataReady) {
    float vAnalog = condAvg.average;
    if (vAnalog >= 1023) vAnalog = 1022;
    lastConductivity = calK * (1.0 / (refR * (vAnalog / (1023.0 - vAnalog))));
  }
}

void controlMixer(bool on) {
  digitalWrite(mixerRelay, on ? HIGH : LOW);
}

// --- Post-run drain/refill sequence (unchanged, just no Serial.println) --
enum PostRunState { PR_START, PR_DRAIN_JACKET, PR_REFILL_COLD, PR_DONE };
PostRunState postRunState = PR_START;
TimedAction postRunAction;

void postRunState_reset() { postRunState = PR_START; }

void runPostRunSequence() {
  switch (postRunState) {
    case PR_START:
      analogWrite(heater, 0);
      digitalWrite(valvesRele, HIGH);
      digitalWrite(bigPumpIN1, LOW);
      digitalWrite(bigPumpIN2, HIGH);
      postRunAction.start((unsigned long)((jacketVolIn / bigPumpQ) * 1.2 * 1000.0));
      postRunState = PR_DRAIN_JACKET;
      break;

    case PR_DRAIN_JACKET:
      if (postRunAction.isDone()) {
        digitalWrite(valvesRele, LOW);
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
        pushStatus("post_run_complete");
      }
      break;

    case PR_DONE:
      break;
  }
}

// ---------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------
void loop() {
  switch (runState) {
    case STATE_IDLE:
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
