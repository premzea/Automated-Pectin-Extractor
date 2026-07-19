void setup() {
  // initialize digital pin LED_BUILTIN as an output.
  Serial.begin(9600);
}


void delay(float delayTime, bool run){
  unsigned long t0 = millis();
  int i = 0;
  if(millis() - t0 >= 1000){    
    t0 = millis();
    run = true;
  }

}

void loop() {
  boolean run = true;
  unsigned long t0 = millis();
  int i = 0;

  while(i < 10){
    if(run){
    Serial.println("Mine");
    i += 1;
    run = false;
    }

  if(millis() - t0 >= 1000){    
    t0 = millis();
    run = true;
  }
  }

  
}
