#include <Wire.h>
#include <BH1750.h>
#include "max6675.h"

// Initial Reactor Conditions
int v0Reactor = 333 //mL -> v0 Reactor = Mass Reactor Assuming Ideal Density for a Mixture (AAAAH!!) (Es una mezcla liquido-solido)
int CPWater = 4.184 // J/g*c
//int CPReactor (defined by my brick).

//light sensor set up
BH1750 lightMeter;

int lightPin = 13;

//Thermocouples  set up

int thermoDO = 4;
int thermoCS = 5;
int thermoCLK = 6;

MAX6675 thermocouple(thermoCLK, thermoCS, thermoDO);

float Ttolerance = 0.5; // degrees celsius


int coolerTempSensor = A2;
int heaterTempSensor = A2;

// Pumps Set Ups
//    H - Bridges

int bigPumpIN1 = 7;
int bigPumpIN2 = 8;

const float bigPumpQ = 7; //mL/s

int lSensorPumpIN1 = 10;
int lSensorPumpIN2 = 11;

const float smallPumpQ = 1.5; //mL/s

//    Rele Set Up
int acidPumpIN = 12;

// Reactor Jacket Set Up
//   Heat Resistant Set Up
int heater = 9;
const int maxHeaterT = 96.87; //Despues de esto el agua se empieza a evaporar y no calienta mas. La T la escogi segun la presion mas baja de jamundi
const int jacketVol0 = 1; // aqui ponemos el volumen que le cabe dentro de la chaqueta para ajustar el codigo
int jacketVolIn = 0;

//   Valve Set Up
//     NO: Hot Water, NC: Cold Water
int valvesRele = 2;

// Conductimeter Set up

int CondPower = 3;
int CondReader = A0;

const float refR = 100; //ohm
const float calK = 1; //for now, first have to calibrate

// pH Sensor Set up

int pHReader = A1;
float pHtolerance = 0.1; //pH units

// Mixer Set up

int mixer = A2;


void setup() {
  // aqui set up el modo de cada pin. Pero, raro, yo puedo 
  Serial.begin(9600); 
  Wire.begin();       
  lightMeter.begin();
  pinMode(lightPin, OUTPUT);
  pinMode(valvesRele, OUTPUT);
  pinMode(CondPower, OUTPUT);
  pinMode(acidPumpIN, OUTPUT);
  pinMode(lSensorPumpIN1, OUTPUT);
  pinMode(lSensorPumpIN2, OUTPUT);
  pinMode(bigPumpIN1, OUTPUT);
  pinMode(bigPumpIN2, OUTPUT);


  digitalWrite(bigPumpIN1, LOW);
  digitalWrite(bigPumpIN2, LOW);
  
  pinMode(heater, OUTPUT);
  pinMode(CondReader, INPUT);
  pinMode(pHReader, INPUT);
  pinMode(mixer, OUTPUT);
  pinMode(heaterTempSensor,INPUT);
  pinMode(coolerTempSensor, INPUT);
  //ahora perfecciono con gemini. Lo mas importante es la logica del codigo y como se guardan las variables. 
}

void controlpH(float setpH, ){
  // pH Meter Reading Code
      unsigned long int avgValuepH = 0;
      int samples = 10;
      // Take 10 samples to smooth out electrical noise
      
      boolean runpH = true;
      unsigned long t0pH = millis();
      int ipH = 0;




}

void readpH(){}

void controlT(float setT){
    float heaterT = digitalRead(heaterTempSensor); //-> va a cambiar segun la lectura? deberia tambin ponerle lo de los 10 samples para que sea mas preciso? 
    //Solo que eso solo me deja medir una T por segundo. Vale la pena?
    float coolerT = digitalRead(coolerTempSensor);

}

void myDelay(int delayTime){
    unsigned long t0 = millis(); 
    while(i < 10){
    if(run){
    avgValuepH += analogRead(phReader);
    ipH += 1;
    run = false;
    }

    if(millis() - t0 >= delayTime){    
    t0 = millis();
    runpH = true;
    }

    return 

}

void lightSensor(){

}

void conductimeter(){

}

void loop() {
  // This part of the code dosen't differiantiate between modes. It always just receives a set pH and a set Temperature, and that's it.
  boolean onRun = false;
  boolean postRun = false;
  //python code when removed will change this variable

  if (onRun){
    float setpH = 1; // pH set by the python code
    float setT = 100; // T set by the python code
    int mosfetIntensity = 0;
    // then python code changes this variables
    boolean pHMeterRemoved = false;
    digitalWrite(mixer, HIGH);
    int t0 = millis();
    int tT = millis();

    

    }
        

    
      // Calculate average raw ADC value (0 - 1023)
      float rawAveragepH = (float)avgValuepH / samples;
    
      // Step 1: Convert raw ADC value to Voltage (0V - 5V)
      float voltage = rawAveragepH * (5.0 / 1023.0);
    
      // Step 2: Convert Voltage to pH value
      // Assumes a calibrated midpoint where 2.5V = pH 7.0
      float pHValue = 7.0 + ((2.5 - voltage) / 0.18);


    if((pHValue - pHtolerance) > setpH){
      digitalWrite(acidPumpIN, HIGH);
    } else {
      digitalWrite(acidPumpIN, LOW);
      int tpH = millis();
      int vReactor = v0Reactor + smallPumpQ*(tpH - t0);
      //command so python app shows it's time to remove pHmeter and changes variable pHMeterRemoved to TRUE
    }

    // temp Reading Code -> Have to consider if worth it or nah
      unsigned long int avgValueT = 0;
      
      // Take 10 samples to smooth out electrical noise
      for (int i = 0; i < samples; i++) {
        avgValueT += thermocouple.readCelsius();
        delay(10); //-> asi me va a dar 10 lecturas cada segundo ya que 10x10 = 100 no 1000 
      }
      
      float rawAverageT = (float)avgValueT / samples;


// we only turn on the heater if the reactor is at a lower temperature than the set one. This is the preheating of the heater in case 
    if(setT > rawAverageT){
      if((!pHMeterRemoved) && (jacketVolin < jacketVol0*0.8*0.5)){
        //Assumption: reactor solution Cp = Water Cp
        int heaterTreq = (((setT - rawAverageT) * v0Reactor/(0.5*0.8*jacketVol0)) + setT); //for now, very simple assumption, later on add UNIFAC consideration for citric acid. Peel Powder in lower proportion. 

        //Heater Control Configuration
        // here our Ttolerance is greater (5) considering that the ceramic will most likely remain hot after turning it off. 
        if(heaterT < (heaterTreq - 5)){
          int deltaMosfetIntensity = ((heaterTreq - heaterT)/(maxHeaterT - heaterT)) * 255; // es una interpolacion teniendo en cuenta la temperatura.
          //definiendolo como delta, ya cuando sea negativo no va a pasar nada
          mosfetIntensity += deltaMosfetIntensity; 
          analogWrite(heater, mosfetIntensity);
        }       
      } else if ((pHMeterRemoved) && ((jacketVolin > jacketVol0*0.8*0.5))){
        int heaterTreq = (((setT - rawAverageT) * v0Reactor/((jacketVol0 - jacketVolIn)*0.3)) + setT);
        if(heaterT < (heaterTreq - 5)){
          int deltaMosfetIntensity = ((heaterTreq - heaterT)/(maxHeaterT - heaterT)) * 255; // es una interpolacion teniendo en cuenta la temperatura.
          //definiendolo como delta, ya cuando sea negativo no va a pasar nada
          int mosfetIntensity += deltaMosfetIntensity; 
          analogWrite(heater, mosfetIntensity);
        }         
      }
    }


    if ((pHMeterRemoved) && ((setT > rawAverageT + Ttolerance) || (setT < rawAverageT - Ttolerance)) && (jacketVolin < jacketVol0*0.8)){
      int tmax = ((jacketVol0*0.8 - jacketVolin)/bigPumpQ)*0.8;
      if((setT < rawAverageT - Ttolerance)){
        // the T of the heater is being adjusted to correct the T of reactor with 0.3 of the remaining volume in the 0.8*jacket. So we would feed that. 
        digitalWrite(valvesRele, HIGH);
        digitalWrite(bigPumpIN1, HIGH);
        digitalWrite(bigPumpIN2, LOW);
        int tprePump = millis();
        delay(((jacketVol0*0.8 - jacketVolIn)/bigPumpQ)*0.8);
        digitalWrite(bigPumpIN1, LOW);
        digitalWrite(bigPumpIN2, LOW);
        int tpostPump = millis();
        jacketVolIn += bigPumpQ*(tpostPump - tprePump);    
      }
      
      if((setT > rawAverageT + Ttolerance)){
        int mcooler = ((setT - rawAverageT)/(Tcooler - Tset))*v0Reactor; // confiemos por ahora que no va a causar que se desborde la chaqueta. 
        digitalWrite(valvesRele, LOW);
        digitalWrite(bigPumpIN1, HIGH);
        digitalWrite(bigPumpIN2, LOW);
        int tprePump = millis();
        delay((mcooler/bigPumpQ)*0.8);
        digitalWrite(bigPumpIN1, LOW);
        digitalWrite(bigPumpIN2, LOW);
        int tpostPump = millis();
        jacketVolIN += bigPumpQ*(tpostPump - tprePump);
      }
    } else {
      tT = millis();
    } // por ahora voy a asumir que la chaqueta no se va a sobrebordar. O podria como ponerle una tapa a la chaqueta con un tubo, para que si se desborda, el desborda salga por ese tubo. 
    //Y en un mundo ideal se recirculara de alguna manera. 

    
    // Light Sensor
    int lux0 = 0;
    int volumeFalcon = 6; // mL * the desired volume I want to fill my 15 mL Falcon

    lux0 = lightMeter.readLightLevel();
    digitalWrite(lSensorPumpIN1, HIGH);
    digitalWrite(lSensorPumpIN2, LOW);
    delay((volumeFalcon/smallPumpQ) * 0.8); // 3.2 (luego lo acomodamos (0.8) segun cuanto se demora en responder)
    digitalWrite(lSensorPumpIN1, LOW);
    digitalWrite(lSensorPumpIN2, LOW);
    //light reading code
    unsigned long int avgValueLight = 0;
    // Take 10 samples to smooth out electrical noise
    for (int i = 0; i < samples; i++) {
      avgValueLight += lightMeter.readLightLevel();
      delay(10); //-> asi me va a dar 10 lecturas cada segundo ya que 10x10 = 100 no 1000 
    }
    float lux = (float)avgValueLight / samples; //la idea es que este valor se guarde en el python ** (creo que imprimiendolo probablemente se puede cuadrar)
    delay(500); // por si acas
    digitalWrite(lSensorPumpIN1, LOW);
    digitalWrite(lSensorPumpIN2, HIGH);
    delay((volumeFalcon/smallPumpQ) * 1.2); //Para asegurarnos de que si vacee el Falcon
    digitalWrite(lSensorPumpIN1, LOW);
    digitalWrite(lSensorPumpIN2, LOW);
    delay(500);

    //Conductimeter
    int vAnalog = analogRead(CondReader);
    int conductivity = calK*(1/(rRef*(vAnalog/(1023 - vAnalog)))); // y se va guardando. That's the idea. 
    
  } else if (postRun){
    digitalWrite(heater, 0);
    digitalWrite(valvesRele, HIGH);
    digitalWrite(bigPumpIN1, LOW);
    digitalWrite(bigPumpIN2, HIGH); //se llena el calentador con el agua de la chaqueta
    delay((jacketVolIn/bigPumpQ)*1.2);
    digitalWrite(valvesRele, LOW);
    digitalWrite(bigPumpIN1, HIGH);
    digitalWrite(bigPumpIN2, LOW); //se llena la chaqueta con el agua del cooler
    delay(jacketVol0*0.8/bigPumpQ);
    digitalWrite(bigPumpIN1, LOW);
    digitalWrite(bigPumpIN1, LOW);
  }
  
}
