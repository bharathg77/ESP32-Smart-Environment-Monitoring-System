# ESP32 Smart Environment Monitoring Dashboard

A live web dashboard for an ESP32 project publishing JSON sensor data to HiveMQ Cloud.

## Features

- Temperature and humidity from DHT11
- Motion state from PIR
- Distance from HC-SR04
- ESP32 online/offline status from `home/status` (retained Last Will / online message)
- Live updates through Socket.IO
- Last 30 temperature and humidity readings
- Latest JSON payload view

## Expected MQTT messages

Sensor topic: `home/sensors`

```json
{
  "temperature": 27.5,
  "humidity": 61.0,
  "motion": "NO_MOTION",
  "distance": 42.8
}
```

Device status topic: `home/status`

```text
ONLINE
```

or

```text
OFFLINE
```

## Requirements

- Node.js 18 or newer
- A HiveMQ Cloud cluster and MQTT credentials
- ESP32 publishing the topics above

## Setup

1. Open a terminal in this dashboard folder.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Create your local environment file:

   ```bash
   cp .env.example .env
   ```

4. Edit `.env` and enter your HiveMQ cluster hostname, MQTT username, and MQTT password. Keep `.env` private; do not commit it.

   Example format (replace every placeholder):

   ```env
   MQTT_URL=mqtts://YOUR_CLUSTER_HOST:8883
   MQTT_USERNAME=YOUR_MQTT_USERNAME
   MQTT_PASSWORD=YOUR_MQTT_PASSWORD
   MQTT_TOPIC=home/sensors
   STATUS_TOPIC=home/status
   PORT=3000
   ```

5. Start the server:

   ```bash
   npm start
   ```

6. Open this address in your browser:

   `http://localhost:3000`

The Node.js server connects to HiveMQ using MQTT over TLS. The browser receives readings from the local Socket.IO server; broker credentials are not sent to the browser.

## Important firmware checks

Your ESP32 firmware must publish valid JSON with the exact field names `temperature`, `humidity`, `motion`, and `distance` on `home/sensors`.

Also make sure:

- `cm` is declared outside the ultrasonic `if/else` block before it is used to build JSON.
- Use `pir_val` when building the motion field; `motion` is not declared in the firmware shown earlier.
- Do not publish `NaN` values. JSON does not support `NaN`; skip or handle a failed DHT11 reading before publishing.
- Publish `ONLINE` to `home/status` after connecting, and configure the MQTT Last Will message as retained `OFFLINE` if you want the device status indicator to work.

## Git safety

The included `.gitignore` excludes `.env` and `node_modules`. Commit `.env.example`, not `.env`.
