const ACTIVOS_CONFIG = {
  NEARUSDT: {
    nombre: "NEAR / USDT",
    stream: "nearusdt@trade",
    decimales: 4,
    volMin: 1,       // Orden mínima notable (en NEAR)
    volMax: 500,     // Orden grande para impulsar ondas (en NEAR)
    hueCompra: 168,  // Cian / Esmeralda
    hueVenta: 335    // Magenta / Coral
  },
  BTCUSDT: {
    nombre: "BTC / USDT",
    stream: "btcusdt@trade",
    decimales: 2,
    volMin: 0.005,   // Orden mínima notable (en BTC)
    volMax: 2.0,     // Orden grande (en BTC)
    hueCompra: 190,  // Azul eléctrico
    hueVenta: 25     // Ámbar / Naranja intenso
  },
  ETHUSDT: {
    nombre: "ETH / USDT",
    stream: "ethusdt@trade",
    decimales: 2,
    volMin: 0.05,
    volMax: 15.0,
    hueCompra: 150,
    hueVenta: 310
  }
};