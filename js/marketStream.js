class MarketStream {
  constructor() {
    this.ws = null;
    this.activoActual = null;
    this.precio = 0;
    this.impulso = 0;
    this.sesgo = 1; // +1 compra, -1 venta
    this.conectado = false;
  }

  conectar(claveActivo) {
    if (this.ws) {
      this.ws.onclose = null; // Evitar reconexión fantasma del par anterior
      this.ws.close();
    }

    this.activoActual = ACTIVOS_CONFIG[claveActivo];
    this.precio = 0;
    this.impulso = 0;
    this.conectado = false;

    const url = `wss://stream.binance.com:9443/ws/${this.activoActual.stream}`;
    this.ws = new WebSocket(url);

    this.ws.onopen = () => {
      this.conectado = true;
    };

    this.ws.onmessage = (evento) => {
      const datos = JSON.parse(evento.data);
      this.precio = parseFloat(datos.p);
      const volumen = parseFloat(datos.q);
      const esVenta = datos.m;

      // Escalar fuerza según la calibración del activo en config.js
      const volAcotado = Math.min(Math.max(volumen, this.activoActual.volMin), this.activoActual.volMax);
      const fuerza = ((volAcotado - this.activoActual.volMin) / (this.activoActual.volMax - this.activoActual.volMin)) * 4.2 + 0.3;

      this.impulso = Math.min(this.impulso + fuerza, 8);
      this.sesgo = esVenta ? -1 : 1;
    };

    this.ws.onclose = () => {
      this.conectado = false;
      setTimeout(() => this.conectar(claveActivo), 3000);
    };
  }

  amortiguar() {
    this.impulso *= 0.94;
  }
}