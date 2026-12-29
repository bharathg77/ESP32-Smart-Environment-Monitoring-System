require('dotenv').config();

const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const mqtt = require('mqtt');

const app = express();
const httpServer = http.createServer(app);
const io = new Server(httpServer);

const PORT = Number(process.env.PORT) || 3000;
const MQTT_URL = process.env.MQTT_URL;
const MQTT_USERNAME = process.env.MQTT_USERNAME;
const MQTT_PASSWORD = process.env.MQTT_PASSWORD;
const SENSOR_TOPIC = process.env.MQTT_TOPIC || 'home/sensors';
const STATUS_TOPIC = process.env.STATUS_TOPIC || 'home/status';

app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    brokerConnected: Boolean(mqttClient && mqttClient.connected),
    deviceStatus,
    sensorTopic: SENSOR_TOPIC
  });
});

let mqttClient = null;
let brokerConnected = false;
let deviceStatus = 'UNKNOWN';
let latestReading = null;
const readingHistory = [];
const MAX_HISTORY = 30;

function emitConnectionState() {
  io.emit('connection-state', {
    brokerConnected,
    deviceStatus
  });
}

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function handleSensorMessage(messageBuffer) {
  let payload;

  try {
    payload = JSON.parse(messageBuffer.toString());
  } catch (error) {
    console.error('Received invalid JSON on sensor topic:', error.message);
    io.emit('sensor-error', 'Received a message that is not valid JSON.');
    return;
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    io.emit('sensor-error', 'Sensor payload must be a JSON object.');
    return;
  }

  const motionText = String(payload.motion ?? 'UNKNOWN').trim().toUpperCase();
  const reading = {
    temperature: toNumberOrNull(payload.temperature),
    humidity: toNumberOrNull(payload.humidity),
    distance: toNumberOrNull(payload.distance),
    motion: ['MOTION', 'NO_MOTION'].includes(motionText) ? motionText : 'UNKNOWN',
    receivedAt: new Date().toISOString()
  };

  // Reject messages that contain no usable sensor values.
  if (
    reading.temperature === null &&
    reading.humidity === null &&
    reading.distance === null &&
    reading.motion === 'UNKNOWN'
  ) {
    io.emit('sensor-error', 'The MQTT message did not contain recognized sensor fields.');
    return;
  }

  latestReading = reading;
  readingHistory.push(reading);
  if (readingHistory.length > MAX_HISTORY) readingHistory.shift();

  io.emit('sensor-reading', reading);
  console.log('Sensor update:', reading);
}

function connectToMqtt() {
  if (!MQTT_URL || !MQTT_USERNAME || !MQTT_PASSWORD) {
    console.error('MQTT is not configured. Copy .env.example to .env and enter your HiveMQ details.');
    return;
  }

  mqttClient = mqtt.connect(MQTT_URL, {
    username: MQTT_USERNAME,
    password: MQTT_PASSWORD,
    clientId: `environment-dashboard-${Math.random().toString(16).slice(2, 10)}`,
    clean: true,
    connectTimeout: 10000,
    reconnectPeriod: 3000,
    protocolVersion: 4
  });

  mqttClient.on('connect', () => {
    brokerConnected = true;
    console.log('Connected to HiveMQ Cloud.');
    emitConnectionState();

    mqttClient.subscribe([SENSOR_TOPIC, STATUS_TOPIC], { qos: 0 }, (error) => {
      if (error) {
        console.error('MQTT subscription failed:', error.message);
      } else {
        console.log(`Subscribed to ${SENSOR_TOPIC} and ${STATUS_TOPIC}`);
      }
    });
  });

  mqttClient.on('reconnect', () => {
    console.log('Reconnecting to HiveMQ Cloud...');
  });

  mqttClient.on('offline', () => {
    brokerConnected = false;
    emitConnectionState();
    console.log('MQTT client is offline.');
  });

  mqttClient.on('close', () => {
    brokerConnected = false;
    emitConnectionState();
  });

  mqttClient.on('error', (error) => {
    console.error('MQTT connection error:', error.message);
  });

  mqttClient.on('message', (topic, message) => {
    if (topic === SENSOR_TOPIC) {
      handleSensorMessage(message);
      return;
    }

    if (topic === STATUS_TOPIC) {
      const status = message.toString().trim().toUpperCase();
      deviceStatus = status === 'ONLINE' ? 'ONLINE' : status === 'OFFLINE' ? 'OFFLINE' : 'UNKNOWN';
      emitConnectionState();
      console.log(`ESP32 status: ${deviceStatus}`);
    }
  });
}

io.on('connection', (socket) => {
  socket.emit('dashboard-init', {
    brokerConnected,
    deviceStatus,
    latestReading,
    history: readingHistory
  });
});

httpServer.listen(PORT, () => {
  console.log(`Dashboard running at http://localhost:${PORT}`);
  connectToMqtt();
});

function shutDown() {
  console.log('Shutting down dashboard...');
  if (mqttClient) mqttClient.end(true);
  httpServer.close(() => process.exit(0));
}

process.on('SIGINT', shutDown);
process.on('SIGTERM', shutDown);
