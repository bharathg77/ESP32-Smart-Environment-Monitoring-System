const socket = io();

const ui = {
  temperature: document.getElementById('temperature-value'),
  humidity: document.getElementById('humidity-value'),
  distance: document.getElementById('distance-value'),
  motion: document.getElementById('motion-value'),
  motionCard: document.getElementById('motion-card'),
  motionFoot: document.getElementById('motion-foot'),
  lastUpdated: document.getElementById('last-updated'),
  brokerChip: document.getElementById('broker-chip'),
  brokerDot: document.getElementById('broker-dot'),
  brokerLabel: document.getElementById('broker-label'),
  deviceChip: document.getElementById('device-chip'),
  deviceLabel: document.getElementById('device-label'),
  brokerStatusText: document.getElementById('broker-status-text'),
  deviceStatusText: document.getElementById('device-status-text'),
  payload: document.getElementById('latest-payload')
};

let historyData = [];

function displayNumber(value, digits = 1) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '--';
}

function formatTime(isoDate) {
  if (!isoDate) return 'Waiting for data';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return 'Just received';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function setConnectionState(state = {}) {
  const brokerOnline = Boolean(state.brokerConnected);
  const device = state.deviceStatus || 'UNKNOWN';

  ui.brokerChip.classList.toggle('is-online', brokerOnline);
  ui.brokerChip.classList.toggle('is-offline', !brokerOnline);
  ui.brokerLabel.textContent = brokerOnline ? 'BROKER CONNECTED' : 'BROKER OFFLINE';
  ui.brokerStatusText.textContent = brokerOnline ? 'Connected' : 'Disconnected';

  ui.deviceChip.classList.toggle('is-online', device === 'ONLINE');
  ui.deviceChip.classList.toggle('is-offline', device === 'OFFLINE');
  ui.deviceLabel.textContent = `ESP32 ${device}`;
  ui.deviceStatusText.textContent = device[0] + device.slice(1).toLowerCase();
}

function renderReading(reading) {
  if (!reading) return;

  ui.temperature.textContent = displayNumber(reading.temperature);
  ui.humidity.textContent = displayNumber(reading.humidity);
  ui.distance.textContent = reading.distance !== null && reading.distance >= 0
    ? displayNumber(reading.distance)
    : '--';

  const motion = reading.motion || 'UNKNOWN';
  ui.motion.textContent = motion === 'NO_MOTION' ? 'CLEAR' : motion;
  ui.motion.classList.toggle('detected', motion === 'MOTION');
  ui.motionFoot.textContent = motion === 'MOTION'
    ? 'Movement detected by PIR sensor'
    : motion === 'NO_MOTION'
      ? 'No movement detected'
      : 'PIR sensor · GPIO 34';

  ui.lastUpdated.textContent = formatTime(reading.receivedAt);
  ui.payload.textContent = JSON.stringify({
    temperature: reading.temperature,
    humidity: reading.humidity,
    motion: reading.motion,
    distance: reading.distance
  }, null, 2);
}

function drawLineChart(canvasId, key, lineColor, unit) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;

  const rect = canvas.getBoundingClientRect();
  const width = Math.max(260, rect.width);
  const height = 205;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);

  const context = canvas.getContext('2d');
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);

  const left = 37;
  const right = width - 12;
  const top = 12;
  const bottom = height - 27;
  const values = historyData
    .map((item) => item[key])
    .filter((value) => typeof value === 'number' && Number.isFinite(value));

  context.font = '10px DM Mono, monospace';
  context.textBaseline = 'middle';
  context.strokeStyle = 'rgba(159, 180, 220, 0.12)';
  context.fillStyle = '#71809b';
  context.lineWidth = 1;

  for (let i = 0; i < 4; i += 1) {
    const y = top + ((bottom - top) / 3) * i;
    context.beginPath();
    context.moveTo(left, y);
    context.lineTo(right, y);
    context.stroke();
  }

  if (values.length === 0) {
    context.fillStyle = '#71809b';
    context.textAlign = 'center';
    context.fillText('Waiting for sensor readings...', width / 2, height / 2);
    return;
  }

  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const padding = (max - min) * 0.18;
  min -= padding;
  max += padding;

  for (let i = 0; i < 4; i += 1) {
    const value = max - ((max - min) / 3) * i;
    const y = top + ((bottom - top) / 3) * i;
    context.textAlign = 'right';
    context.fillText(`${value.toFixed(1)}${unit}`, left - 8, y);
  }

  const plotted = historyData
    .map((item) => item[key])
    .filter((value) => typeof value === 'number' && Number.isFinite(value));
  const points = plotted.map((value, index) => ({
    x: plotted.length === 1 ? (left + right) / 2 : left + ((right - left) * index) / (plotted.length - 1),
    y: bottom - ((value - min) / (max - min)) * (bottom - top)
  }));

  if (points.length > 1) {
    context.beginPath();
    points.forEach((point, index) => {
      if (index === 0) context.moveTo(point.x, point.y);
      else context.lineTo(point.x, point.y);
    });
    context.strokeStyle = lineColor;
    context.lineWidth = 2.5;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.stroke();
  }

  points.forEach((point) => {
    context.beginPath();
    context.arc(point.x, point.y, 3.2, 0, Math.PI * 2);
    context.fillStyle = lineColor;
    context.fill();
  });

  context.textAlign = 'left';
  context.fillStyle = '#71809b';
  context.fillText(`${points.length} points`, left, height - 9);
}

function renderCharts() {
  drawLineChart('temperature-chart', 'temperature', '#f4c56a', '°');
  drawLineChart('humidity-chart', 'humidity', '#59d9e8', '%');
}

socket.on('connect', () => {
  // The server will send the current broker/device state in dashboard-init.
});

socket.on('dashboard-init', (data) => {
  historyData = Array.isArray(data.history) ? data.history.slice(-30) : [];
  setConnectionState(data);
  if (data.latestReading) renderReading(data.latestReading);
  renderCharts();
});

socket.on('connection-state', setConnectionState);

socket.on('sensor-reading', (reading) => {
  historyData.push(reading);
  if (historyData.length > 30) historyData.shift();
  renderReading(reading);
  renderCharts();
});

socket.on('sensor-error', (message) => {
  ui.payload.textContent = `Sensor message error: ${message}`;
});

window.addEventListener('resize', renderCharts);
renderCharts();
