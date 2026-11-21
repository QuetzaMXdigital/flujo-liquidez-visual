/**
 * js/sketch.js
 * Motor visual principal de Quetza Prism con 3 modos intercambiables:
 * 1. 'flow'   -> Flujo de Liquidez (Partículas Perlin Noise)
 * 2. 'mosaic' -> Mosaico de Impacto (Bloques proporcionales al volumen)
 * 3. 'pulse'  -> Radar de Pulso (Anillo sísmico de volatilidad)
 */

let currentMode = 'flow';
let particles = [];
const NUM_PARTICLES = 420;
let zOff = 0;

// Variables para el Modo Pulso
let pulseHistory = [];
const MAX_PULSE_POINTS = 180;
let smoothedEnergy = 0;

// Referencias a elementos del DOM (HUD)
let ui = {};

function setup() {
  const canvas = createCanvas(windowWidth, windowHeight);
  canvas.parent('canvas-container');
  colorMode(RGB, 255, 255, 255, 255);
  background(9, 11, 16);

  // Inicializar partículas para Modo Flujo
  initParticles();

  // Inicializar historial para Modo Pulso
  for (let i = 0; i < MAX_PULSE_POINTS; i++) {
    pulseHistory.push(0);
  }

  // Enlazar controles de interfaz
  bindUI();

  // Iniciar conexión WebSocket con el par seleccionado por defecto
  const initialSymbol = ui.symbolSelect ? ui.symbolSelect.value : 'NEARUSDT';
  MarketStream.connect(initialSymbol);
}

function draw() {
  const data = MarketStream.getState();

  // 1. Actualizar textos y métricas superiores (HUD)
  updateHUD(data);

  // 2. Renderizar el modo visual activo
  if (currentMode === 'flow') {
    drawFlowMode(data);
  } else if (currentMode === 'mosaic') {
    drawMosaicMode(data);
  } else if (currentMode === 'pulse') {
    drawPulseMode(data);
  }
}

/* ==========================================================================
   MODO 1: FLUJO DE LIQUIDEZ (FLOW FIELD)
   ========================================================================== */
function initParticles() {
  particles = [];
  for (let i = 0; i < NUM_PARTICLES; i++) {
    particles.push({
      pos: createVector(random(width), random(height)),
      prevPos: null,
      vel: createVector(0, 0),
      maxSpeed: random(1.8, 3.8)
    });
  }
}

function drawFlowMode(data) {
  // Estela oscura translúcida para efecto de trazo continuo
  noStroke();
  fill(9, 11, 16, 22);
  rect(0, 0, width, height);

  // Velocidad y turbulencia según actividad del mercado
  const activityFactor = constrain(map(data.tradesPerSec, 0, 25, 0.6, 3.2), 0.6, 3.5);
  const noiseScale = map(data.volatility, 0, 0.08, 0.0025, 0.007, true);
  zOff += 0.002 * activityFactor;

  // Color según balance comprador vs vendedor (deltaRatio: -1 a +1)
  const strokeCol = getSentimentColor(data.deltaRatio, 130);
  stroke(strokeCol);
  strokeWeight(1.4);

  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    p.prevPos = p.pos.copy();

    // Ángulo guiado por ruido Perlin + leve sesgo direccional según deltaRatio
    const angle = noise(p.pos.x * noiseScale, p.pos.y * noiseScale, zOff) * TWO_PI * 2;
    const force = p5.Vector.fromAngle(angle);

    // Empuje vertical sutil: sube si hay compras netas, baja si hay ventas netas
    force.y -= data.deltaRatio * 0.45;
    force.mult(0.4 * activityFactor);

    p.vel.add(force);
    p.vel.limit(p.maxSpeed * activityFactor);
    p.pos.add(p.vel);

    // Envolver bordes sin dibujar línea cruzada
    let wrapped = false;
    if (p.pos.x < 0) { p.pos.x = width; wrapped = true; }
    if (p.pos.x > width) { p.pos.x = 0; wrapped = true; }
    if (p.pos.y < 0) { p.pos.y = height; wrapped = true; }
    if (p.pos.y > height) { p.pos.y = 0; wrapped = true; }

    if (!wrapped) {
      line(p.prevPos.x, p.prevPos.y, p.pos.x, p.pos.y);
    }
  }
}

/* ==========================================================================
   MODO 2: MOSAICO DE IMPACTO (BLOQUES ESTILO MONOSPACE)
   ========================================================================== */
function drawMosaicMode(data) {
  background(9, 11, 16);

  const trades = data.recentTrades;
  if (!trades || trades.length === 0) return;

  // Área segura central para no chocar con el HUD superior ni el dock inferior
  const marginX = width * 0.08;
  const topY = height * 0.24;
  const bottomY = height * 0.84;
  const usableW = width - marginX * 2;
  const usableH = bottomY - topY;

  // Distribuir en una cuadrícula adaptativa de 10 columnas x 8 filas (80 celdas)
  const cols = width < 640 ? 6 : 10;
  const rows = width < 640 ? 10 : 8;
  const cellW = usableW / cols;
  const cellH = usableH / rows;

  // Umbral visual según activo para escalar el tamaño del bloque
  const refVolume = data.symbol === 'BTCUSDT' ? 25000 : 1200;
  const now = Date.now();

  rectMode(CENTER);
  noStroke();

  for (let i = 0; i < trades.length; i++) {
    const t = trades[trades.length - 1 - i]; // Más recientes primero
    const col = i % cols;
    const row = Math.floor(i / cols);
    if (row >= rows) break;

    const cx = marginX + col * cellW + cellW / 2;
    const cy = topY + row * cellH + cellH / 2;

    // Tamaño proporcional al monto en USDT (mínimo 22%, máximo 92% de la celda)
    const sizeNorm = constrain(Math.sqrt(t.amountUSDT / refVolume), 0.22, 0.92);
    const w = cellW * sizeNorm;
    const h = cellH * sizeNorm;

    // Desvanecimiento suave según antigüedad (hasta 25 segundos)
    const age = now - t.timestamp;
    const alpha = constrain(map(age, 0, 25000, 235, 35), 35, 235);

    if (t.isBuy) {
      fill(16, 185, 129, alpha); // Esmeralda (Compra a mercado)
    } else {
      fill(244, 63, 94, alpha);  // Coral (Venta a mercado)
    }

    rect(cx, cy, w, h, 4);
  }

  rectMode(CORNER);
}

/* ==========================================================================
   MODO 3: RADAR DE PULSO (ONDA SÍSMICA CIRCULAR)
   ========================================================================== */
function drawPulseMode(data) {
  // Estela fantasma para ver la resonancia de los últimos segundos
  noStroke();
  fill(9, 11, 16, 30);
  rect(0, 0, width, height);

  // Calcular energía instantánea combinando volumen y volatilidad
  const refVol = data.symbol === 'BTCUSDT' ? 80000 : 6000;
  const rawEnergy = constrain(data.totalVolumeUSDT / refVol, 0, 1.5);
  smoothedEnergy = lerp(smoothedEnergy, rawEnergy, 0.15);

  // Registrar nuevo punto en el historial circular
  const waveKick = smoothedEnergy * (sin(frameCount * 0.35) * 0.6 + 0.4);
  pulseHistory.push(waveKick);
  if (pulseHistory.length > MAX_PULSE_POINTS) {
    pulseHistory.shift();
  }

  const cx = width / 2;
  const cy = height * 0.53;
  const baseRadius = min(width, height) * 0.22;
  const maxSpike = min(width, height) * 0.16;

  // Anillo base de referencia
  noFill();
  stroke(255, 255, 255, 18);
  strokeWeight(1);
  circle(cx, cy, baseRadius * 2);

  // Onda sísmica cerrada
  const ringColor = getSentimentColor(data.deltaRatio, 210);
  stroke(ringColor);
  strokeWeight(2.2);

  beginShape();
  for (let i = 0; i < pulseHistory.length; i++) {
    const angle = map(i, 0, pulseHistory.length, -HALF_PI, TWO_PI - HALF_PI);
    const offset = pulseHistory[i] * maxSpike;
    const r = baseRadius + offset;
    const x = cx + cos(angle) * r;
    const y = cy + sin(angle) * r;
    vertex(x, y);
  }
  endShape(CLOSE);
}

/* ==========================================================================
   UTILIDADES DE COLOR Y ACTUALIZACIÓN DE INTERFAZ (HUD)
   ========================================================================== */
function getSentimentColor(deltaRatio, alpha = 200) {
  const cNeutral = color(56, 189, 248, alpha);  // Cian
  const cBull = color(16, 185, 129, alpha);     // Esmeralda
  const cBear = color(244, 63, 94, alpha);      // Coral

  if (deltaRatio >= 0) {
    return lerpColor(cNeutral, cBull, constrain(deltaRatio * 1.6, 0, 1));
  } else {
    return lerpColor(cNeutral, cBear, constrain(Math.abs(deltaRatio) * 1.6, 0, 1));
  }
}

function bindUI() {
  ui = {
    hudLayer: document.getElementById('hud-layer'),
    liveDot: document.getElementById('live-dot'),
    pairLabel: document.getElementById('pair-label'),
    priceChange: document.getElementById('price-change'),
    heroPrice: document.getElementById('hero-price'),
    sentimentBadge: document.getElementById('sentiment-badge'),
    sentimentLabel: document.getElementById('sentiment-label'),
    sentimentDesc: document.getElementById('sentiment-desc'),
    deltaBarFill: document.getElementById('delta-bar-fill'),
    symbolSelect: document.getElementById('symbol-selector'),
    modeBtns: document.querySelectorAll('.mode-btn'),
    toggleHudBtn: document.getElementById('toggle-hud-btn')
  };

  // Cambio de par (NEARUSDT, BTCUSDT, etc.)
  ui.symbolSelect.addEventListener('change', (e) => {
    const newSymbol = e.target.value;
    ui.pairLabel.textContent = newSymbol.replace('USDT', ' / USDT');
    background(9, 11, 16);
    MarketStream.connect(newSymbol);
  });

  // Cambio entre los 3 modos visuales
  ui.modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.modeBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      currentMode = btn.dataset.mode;
      background(9, 11, 16); // Limpiar lienzo al cambiar de modo
    });
  });

  // Botón Modo Galería (ocultar/mostrar HUD)
  ui.toggleHudBtn.addEventListener('click', () => {
    ui.hudLayer.classList.toggle('hidden');
  });
}

function updateHUD(data) {
  if (!ui.heroPrice) return;

  // Indicador de conexión viva
  if (data.connected) {
    ui.liveDot.classList.add('online');
  } else {
    ui.liveDot.classList.remove('online');
  }

  // Formateo inteligente de decimales según el precio del activo
  if (data.price > 0) {
    const decimals = data.price >= 1000 ? 2 : data.price >= 1 ? 3 : 4;
    ui.heroPrice.textContent = `$${data.price.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    })}`;

    const sign = data.priceChangePct >= 0 ? '+' : '';
    ui.priceChange.textContent = `${sign}${data.priceChangePct.toFixed(2)}%`;
    ui.priceChange.style.color = data.priceChangePct >= 0 ? '#10b981' : '#f43f5e';
  }

  // Etiqueta y tono de sentimiento
  ui.sentimentLabel.textContent = data.sentiment.label;
  ui.sentimentDesc.textContent = data.sentiment.description;
  ui.sentimentBadge.className = `sentiment-badge tone-${data.sentiment.tone}`;

  // Barra visual de balance Compras vs Ventas (50% = neutro)
  const buyPct = constrain(((data.deltaRatio + 1) / 2) * 100, 5, 95);
  ui.deltaBarFill.style.width = `${buyPct}%`;
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  background(9, 11, 16);
}