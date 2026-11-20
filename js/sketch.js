let stream;
let particulas = [];
const NUM_PARTICULAS = 1200;
let colorActual, colorObjetivo;
let tiempoZ = 0;

function setup() {
  createCanvas(windowWidth, windowHeight);
  colorMode(HSB, 360, 100, 100, 100);
  background(225, 45, 7);

  stream = new MarketStream();
  inicializarUI();

  // Arrancar con el primer activo definido en config.js
  const claveInicial = Object.keys(ACTIVOS_CONFIG)[0];
  stream.conectar(claveInicial);

  colorActual = color(168, 85, 92, 22);
  colorObjetivo = color(168, 85, 92, 22);

  for (let i = 0; i < NUM_PARTICULAS; i++) {
    particulas.push(new Particula());
  }
}

function inicializarUI() {
  const selector = document.getElementById('selector-activo');
  for (const [clave, datos] of Object.entries(ACTIVOS_CONFIG)) {
    const opcion = document.createElement('option');
    opcion.value = clave;
    opcion.textContent = datos.nombre;
    selector.appendChild(opcion);
  }

  selector.addEventListener('change', (e) => {
    background(225, 45, 7);
    stream.conectar(e.target.value);
  });

  document.getElementById('btn-limpiar').addEventListener('click', () => {
    background(225, 45, 7);
  });
}

function draw() {
  noStroke();
  fill(225, 45, 7, 6);
  rect(0, 0, width, height);

  const cfg = stream.activoActual;
  const hueDestino = stream.sesgo === 1 ? cfg.hueCompra : cfg.hueVenta;
  colorObjetivo = color(hueDestino, 85, 94, 24);
  colorActual = lerpColor(colorActual, colorObjetivo, 0.06);

  for (let p of particulas) {
    p.seguirFlujo();
    p.mover();
    p.bordes();
    p.mostrar();
  }

  stream.amortiguar();
  tiempoZ += 0.002 + (stream.impulso * 0.0012);

  dibujarHUD();
}

class Particula {
  constructor() {
    this.pos = createVector(random(width), random(height));
    this.vel = createVector(0, 0);
    this.posAnterior = this.pos.copy();
    this.velocidadBase = random(0.8, 2.2);
  }

  seguirFlujo() {
    const escala = 0.0025;
    let angulo = noise(this.pos.x * escala, this.pos.y * escala, tiempoZ) * TWO_PI * 2.5;
    angulo += stream.sesgo * 0.35;

    const fuerza = p5.Vector.fromAngle(angulo);
    fuerza.setMag(this.velocidadBase + stream.impulso * 0.65);
    this.vel.lerp(fuerza, 0.15);
  }

  mover() {
    this.posAnterior = this.pos.copy();
    this.pos.add(this.vel);
  }

  bordes() {
    if (this.pos.x > width)  { this.pos.x = 0; this.posAnterior = this.pos.copy(); }
    if (this.pos.x < 0)      { this.pos.x = width; this.posAnterior = this.pos.copy(); }
    if (this.pos.y > height) { this.pos.y = 0; this.posAnterior = this.pos.copy(); }
    if (this.pos.y < 0)      { this.pos.y = height; this.posAnterior = this.pos.copy(); }
  }

  mostrar() {
    stroke(colorActual);
    strokeWeight(1.2 + stream.impulso * 0.25);
    line(this.posAnterior.x, this.posAnterior.y, this.pos.x, this.pos.y);
  }
}

function dibujarHUD() {
  const cfg = stream.activoActual;
  fill(225, 45, 7, 85);
  noStroke();
  rect(16, height - 46, 270, 30, 6);

  fill(0, 0, 92);
  textFont('monospace');
  textSize(13);
  const textoPrecio = stream.precio > 0 ? `$${stream.precio.toFixed(cfg.decimales)}` : 'Conectando...';
  text(`${cfg.nombre}  ${textoPrecio}`, 28, height - 27);
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  background(225, 45, 7);
}