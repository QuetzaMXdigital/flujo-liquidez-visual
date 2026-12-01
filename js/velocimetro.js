/**
 * js/velocimetro.js
 * Módulo 2 de Quetza Prism: Velocímetro de Telemetría F1.
 * Mide velocidad de ejecución (TPS), volumen por segundo y aceleración/inercia del flujo.
 */

let smoothedTps = 0;
let slowBaselineTps = 0;
let peakTps = 0;
let peakHoldTimer = 0;
let scaleMultiplier = 1.0; // Permite alternar 1x, 1.5x, 0.6x para sesiones muy calmas o explosivas

// Calibración base de TPS máximos esperados por activo
const TACOMETRO_LIMITS = {
  NEARUSDT: 22,
  ETHUSDT: 40,
  BTCUSDT: 75
};

let ui = {};

function setup() {
  const canvas = createCanvas(windowWidth, windowHeight);
  canvas.parent('canvas-container');
  angleMode(DEGREES);
  textFont('monospace');

  bindUI();

  const initialSymbol = ui.symbolSelect ? ui.symbolSelect.value : 'NEARUSDT';
  MarketStream.connect(initialSymbol);
}

function draw() {
  background(6, 8, 12);

  const data = MarketStream.getState();
  updateTopHUD(data);

  // 1. Calcular velocidad suavizada, línea base lenta (inercia) y pico máximo
  const baseLimit = (TACOMETRO_LIMITS[data.symbol] || 30) * scaleMultiplier;
  const currentTps = data.tradesPerSec || 0;

  smoothedTps = lerp(smoothedTps, currentTps, 0.14);
  slowBaselineTps = lerp(slowBaselineTps, currentTps, 0.03);

  // Actualizar marcador de pico máximo (Peak Hold estilo F1 por 2.5 segundos)
  if (smoothedTps >= peakTps) {
    peakTps = smoothedTps;
    peakHoldTimer = 150; // ~2.5s a 60fps
  } else {
    if (peakHoldTimer > 0) {
      peakHoldTimer--;
    } else {
      peakTps = lerp(peakTps, smoothedTps, 0.05);
    }
  }

  // Ratio normalizado 0.0 a 1.0
  const speedRatio = constrain(smoothedTps / baseLimit, 0, 1);
  const peakRatio = constrain(peakTps / baseLimit, 0, 1);

  // Diferencial de aceleración: positivo = acelerando, negativo = frenando
  const accelDelta = smoothedTps - slowBaselineTps;

  // 2. Coordenadas centrales adaptables a móvil y monitor externo
  const cx = width / 2;
  const cy = height * 0.56;
  const gaugeRadius = min(width * 0.41, height * 0.31, 240);

  drawTelemetryGrid(cx, cy, gaugeRadius);
  drawLedArc(cx, cy, gaugeRadius, speedRatio, peakRatio);
  drawDigitalReadout(cx, cy, gaugeRadius, smoothedTps, accelDelta, data);
  drawPressureBar(cx, cy + gaugeRadius * 0.92, gaugeRadius * 1.45, data.deltaRatio);
}

/* ==========================================================================
   RENDERIZADO DE COMPONENTES DE TELEMETRÍA F1
   ========================================================================== */

function drawTelemetryGrid(cx, cy, r) {
  push();
  translate(cx, cy);

  // Aro exterior sutil de fibra oscura
  noFill();
  stroke(255, 255, 255, 14);
  strokeWeight(1.5);
  arc(0, 0, r * 2.24, r * 2.24, 145, 395);

  // Aro interior de referencia
  stroke(255, 255, 255, 10);
  strokeWeight(1);
  arc(0, 0, r * 1.46, r * 1.46, 145, 395);
  pop();
}

function drawLedArc(cx, cy, r, speedRatio, peakRatio) {
  const startAngle = 145;
  const endAngle = 395; // Barrido total de 250 grados
  const totalSegments = 50;
  const activeSegments = round(speedRatio * totalSegments);
  const peakSegment = round(peakRatio * totalSegments);

  push();
  translate(cx, cy);

  for (let i = 0; i < totalSegments; i++) {
    const segRatio = i / totalSegments;
    const angle = map(i, 0, totalSegments - 1, startAngle, endAngle);

    // Paleta F1: Verde neón (0-45%), Naranja ámbar (45-78%), Rojo crítico (78-100%)
    let segColor;
    if (segRatio < 0.45) {
      segColor = color(0, 255, 102);   // Verde LED brillante
    } else if (segRatio < 0.78) {
      segColor = color(255, 138, 0);   // Naranja F1
    } else {
      segColor = color(255, 30, 56);   // Rojo crítico
    }

    const isLit = i < activeSegments;
    const isPeak = i === peakSegment && peakSegment > 2;

    push();
    rotate(angle);

    if (isLit || isPeak) {
      // Resplandor LED activo
      noStroke();
      fill(red(segColor), green(segColor), blue(segColor), isPeak ? 95 : 55);
      rectMode(CENTER);
      rect(r, 0, 28, 8, 2);

      // Núcleo brillante del segmento LED
      fill(segColor);
      rect(r, 0, 22, 4.5, 1.5);
    } else {
      // Segmento apagado (matriz oscura visible como en monitores reales)
      noStroke();
      fill(255, 255, 255, 14);
      rectMode(CENTER);
      rect(r, 0, 20, 4, 1);
    }

    // Marcas numéricas cada 10 segmentos
    if (i % 10 === 0 || i === totalSegments - 1) {
      fill(148, 163, 184, 160);
      textAlign(CENTER, CENTER);
      textSize(max(10, r * 0.065));
      const pctLabel = Math.round((i / (totalSegments - 1)) * 100);
      push();
      translate(r * 0.78, 0);
      rotate(-angle);
      text(pctLabel, 0, 0);
      pop();
    }

    pop();
  }

  pop();
}

function drawDigitalReadout(cx, cy, r, tps, accelDelta, data) {
  push();
  translate(cx, cy);
  textAlign(CENTER, CENTER);

  // Etiqueta superior del tacómetro
  fill(148, 163, 184);
  textSize(max(11, r * 0.075));
  text('VELOCIDAD DE FLUJO · TPS', 0, -r * 0.34);

  // Número central gigante blanco estilo display LED
  fill(255, 255, 255);
  textStyle(BOLD);
  textSize(max(44, r * 0.36));
  text(tps.toFixed(1), 0, -r * 0.02);

  // Indicador de Aceleración / Inercia (confirma si sigue empujando o se frena)
  let statusText = 'CRUCERO ESTABLE';
  let statusColor = color(148, 163, 184);

  if (tps < 0.8) {
    statusText = 'RALENTÍ / SIN EMPUJE';
    statusColor = color(100, 116, 139);
  } else if (accelDelta > 0.6) {
    statusText = `▲ ACELERANDO (+${accelDelta.toFixed(1)})`;
    statusColor = color(0, 255, 102);
  } else if (accelDelta < -0.6) {
    statusText = `▼ PERDIENDO INERCIA (${accelDelta.toFixed(1)})`;
    statusColor = color(255, 138, 0);
  } else {
    statusText = '● VELOCIDAD SOSTENIDA';
    statusColor = color(56, 189, 248);
  }

  fill(statusColor);
  textSize(max(12, r * 0.082));
  text(statusText, 0, r * 0.25);

  // Volumen en USDT de los últimos 5 segundos como telemetría secundaria
  const vol5s = data.totalVolumeUSDT || 0;
  const volFormatted = vol5s >= 1000
    ? `$${(vol5s / 1000).toFixed(1)}K`
    : `$${vol5s.toFixed(0)}`;

  fill(203, 213, 225, 190);
  textStyle(NORMAL);
  textSize(max(11, r * 0.072));
  text(`VOL 5S: ${volFormatted} USDT`, 0, r * 0.44);

  pop();
}

function drawPressureBar(cx, cy, barWidth, deltaRatio) {
  push();
  translate(cx, cy);

  const barHeight = 10;
  const halfW = barWidth / 2;

  // Etiquetas laterales
  textSize(10);
  textStyle(BOLD);
  fill(255, 30, 56, 210);
  textAlign(LEFT, BOTTOM);
  text('VENTAS', -halfW, -6);

  fill(0, 255, 102, 210);
  textAlign(RIGHT, BOTTOM);
  text('COMPRAS', halfW, -6);

  // Fondo de la barra
  noStroke();
  fill(255, 255, 255, 16);
  rectMode(CENTER);
  rect(0, 0, barWidth, barHeight, 3);

  // Línea central neutra
  stroke(255, 255, 255, 90);
  strokeWeight(1.5);
  line(0, -barHeight * 0.8, 0, barHeight * 0.8);

  // Relleno direccional desde el centro hacia compras (+) o ventas (-)
  noStroke();
  const clampedDelta = constrain(deltaRatio || 0, -1, 1);
  const fillW = clampedDelta * halfW;

  if (fillW >= 0) {
    fill(0, 255, 102, 220);
    rectMode(CORNER);
    rect(0, -barHeight / 2, fillW, barHeight, 2);
  } else {
    fill(255, 30, 56, 220);
    rectMode(CORNER);
    rect(fillW, -barHeight / 2, Math.abs(fillW), barHeight, 2);
  }

  pop();
}

/* ==========================================================================
   ENLACE CON EL HUD Y CONTROLES
   ========================================================================== */

function bindUI() {
  ui = {
    liveDot: document.getElementById('live-dot'),
    pairLabel: document.getElementById('pair-label'),
    priceChange: document.getElementById('price-change'),
    heroPrice: document.getElementById('hero-price'),
    sentimentPill: document.getElementById('sentiment-pill'),
    sentimentLabel: document.getElementById('sentiment-label'),
    symbolSelect: document.getElementById('symbol-selector'),
    scaleBtn: document.getElementById('scale-btn')
  };

  // Poblar selector desde config.js
  if (typeof ACTIVOS_CONFIG !== 'undefined' && ui.symbolSelect) {
    for (const [clave, datos] of Object.entries(ACTIVOS_CONFIG)) {
      const opt = document.createElement('option');
      opt.value = clave;
      opt.textContent = datos.nombre;
      ui.symbolSelect.appendChild(opt);
    }
  }

  ui.symbolSelect.addEventListener('change', (e) => {
    const sym = e.target.value;
    ui.pairLabel.textContent = ACTIVOS_CONFIG[sym] ? ACTIVOS_CONFIG[sym].nombre : sym;
    smoothedTps = 0;
    slowBaselineTps = 0;
    peakTps = 0;
    MarketStream.connect(sym);
  });

  // Botón para ajustar sensibilidad del tacómetro (1x -> 1.5x -> 0.6x)
  const scales = [
    { val: 1.0, label: 'ESCALA 1x' },
    { val: 1.5, label: 'TURBO 1.5x' },
    { val: 0.6, label: 'CALMA 0.6x' }
  ];
  let scaleIdx = 0;

  ui.scaleBtn.addEventListener('click', () => {
    scaleIdx = (scaleIdx + 1) % scales.length;
    scaleMultiplier = scales[scaleIdx].val;
    ui.scaleBtn.textContent = scales[scaleIdx].label;
  });
}

function updateTopHUD(data) {
  if (!ui.heroPrice) return;

  if (data.connected) {
    ui.liveDot.classList.add('online');
  } else {
    ui.liveDot.classList.remove('online');
  }

  if (data.price > 0) {
    const cfg = typeof ACTIVOS_CONFIG !== 'undefined' ? ACTIVOS_CONFIG[data.symbol] : null;
    const decimals = cfg ? cfg.decimales : (data.price >= 1000 ? 2 : 4);

    ui.heroPrice.textContent = `$${data.price.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    })}`;

    const sign = data.priceChangePct >= 0 ? '+' : '';
    ui.priceChange.textContent = `${sign}${data.priceChangePct.toFixed(2)}%`;
    ui.priceChange.style.color = data.priceChangePct >= 0 ? '#00ff66' : '#ff1e38';
  }

  ui.sentimentLabel.textContent = data.sentiment.label;
  ui.sentimentPill.className = `sentiment-pill tone-${data.sentiment.tone}`;
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}