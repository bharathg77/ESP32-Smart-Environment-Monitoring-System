#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <DHT.h>

#define DHTTYPE DHT11

int DHTPIN = 15;

DHT dht(DHTPIN, DHTTYPE);

int pir = 34;

int trig = 32;
int echo = 33;

unsigned long previousMillis = 0;
const long interval = 2000;

const char* ssid = wifi_name;
const char* password = wifi password;

// ---------- MQTT ----------
const char* mqttServer = "YOUR_HIVEMQ_HOST";
const int mqttPort = 8883;
const char* mqttUser = "YOUR_MQTT_USERNAME";
const char* mqttPassword = "YOUR_MQTT_PASSWORD";

WiFiClientSecure espClient;

PubSubClient client(espClient);

void reConnect() {

  while (!client.connected()) {

    if (client.connect(
          "Smart Environment Monitoring System",
          mqttUser,
          mqttPassword,
          "home/status",
          1,
          true,
          "OFFLINE")) {

      Serial.println("connected!");

      // Tell broker ESP32 is online
      client.publish("home/status", "ONLINE", true);

    } else {

      Serial.print("failed, state = ");
      Serial.println(client.state());

      delay(2000);

      Serial.println("Trying again...");
    }
  }
}

void setup() {

  Serial.begin(115200);

  dht.begin();

  pinMode(pir, INPUT);

  pinMode(trig, OUTPUT);
  pinMode(echo, INPUT);

  WiFi.begin(ssid, password);

  Serial.println("Connecting to WiFi......");

  while (WiFi.status() != WL_CONNECTED) {
    delay(500);

    Serial.print(".");
  }

  Serial.println();

  Serial.println("WiFi connected!");

  Serial.print("WiFi IP address: ");

  Serial.println(WiFi.localIP());

  espClient.setInsecure();

  client.setServer(mqttServer, mqttPort);

  // reconnect mqqt server
  if (!client.connected()) {
    reConnect();
  }
}

void loop() {

  if (!client.connected()) {
    reConnect();
  }

  client.loop();

  if (millis() - previousMillis >= interval) {

    previousMillis = millis();

    float humi = dht.readHumidity();
    float temp = dht.readTemperature();

    if (isnan(humi) || isnan(temp)) {
      Serial.println("DHT11 reading failed!");
    } else {
      Serial.print("Humidity: ");
      Serial.println(humi);

      Serial.print("Temperature: ");
      Serial.println(temp);
    }

    int pir_val = digitalRead(pir);

    if (pir_val == HIGH) {
      Serial.println("Motion detected");
    } else {
      Serial.println("No motion");
    }

    digitalWrite(trig, LOW);
    delayMicroseconds(2);

    digitalWrite(trig, HIGH);
    delayMicroseconds(10);

    digitalWrite(trig, LOW);

    unsigned long duration = pulseIn(echo, HIGH, 30000);

   float cm = -1;

   if (duration == 0) {
      Serial.println("Distance: No echo received");
   } else {
       cm = duration * 0.0343 / 2;
   }

      Serial.print("Distance: ");
      Serial.print(cm);
      Serial.println(" cm");
    }

    Serial.println("-------------------");

    char tempString[10];
    char humiString[10];

    dtostrf(temp, 1, 2, tempString);
    dtostrf(humi, 1, 2, humiString);

    char distanceString[10];

    dtostrf(cm, 1, 2, distanceString);

    String json = "{";
    json += "\"temperature\" :";
    json += tempString;

    json += ",\"humidity\" :";
    json += humiString;

    json += ",\"motion\":\"";
    json += pir_val == HIGH ? "MOTION" : "NO_MOTION";
    json += "\"";

    json += ",\"distance\" :";
    json += distanceString;

    json += "}";

    // publish json
    client.publish("home/sensors", json.c_str(), true);

    // Print JSON
    Serial.println("JSON:");
    Serial.println(json);
  }
}
