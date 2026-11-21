/**
 * js/marketStream.js
 * Cerebro central de datos en tiempo real para Quetza Prism.
 * Conecta con Binance WebSocket (@aggTrade) y procesa métricas para el HUD y los 3 modos visuales.
 */

const MarketStream = (() => {
  let ws = null;
  let reconnectTimer = null;

  // Estado público que leerán el HUD y p5.js (sketch.js)
  const state = {
    symbol: 'NEARUSDT',
    connected: false,
    price: 0,
    prevPrice: 0,
    priceChangePct: 0,
    sessionOpenPrice: 0,

    // Métricas de ventana corta (últimos 5 segundos)
    buyVolumeUSDT: 0,
    sellVolumeUSDT: 0,
    totalVolumeUSDT: 0,
    netDeltaUSDT: 0,      // Positivo = más compras a mercado; Negativo = más ventas
    deltaRatio: 0,        // Rango de -1 (100% ventas) a +1 (100% compras)
    volatility: 0,        // Intensidad de movimiento reciente
    tradesPerSec: 0,

    // Sentimiento calculado para mostrar en la UI
    sentiment: {
      label: 'Conectando...',
      description: 'Esperando flujo de órdenes en vivo',
      tone: 'neutral' // 'bullish' | 'bearish' | 'absorption' | 'neutral'
    },

    // Cola circular de trades recientes para el Modo Mosaico y Modo Pulso
    recentTrades: []
  };

  // Almacén interno para cálculos de ventana de tiempo (5 segundos)
  let rollingWindow = [];
  const WINDOW_MS = 5000;
  const MAX_RECENT_TRADES = 80;

  /**
   * Inicia o cambia la conexión WebSocket al par indicado (ej. 'BTCUSDT', 'NEARUSDT')
   */
  function connect(symbol = 'NEARUSDT') {
    const cleanSymbol = symbol.toUpperCase().trim();
    state.symbol = cleanSymbol;

    // Limpiar conexión previa si existe
    if (ws) {
      ws.onclose = null;
      ws.close();
    }
    clearTimeout(reconnectTimer);

    // Reiniciar métricas del par
    rollingWindow = [];
    state.recentTrades = [];
    state.price = 0;
    state.prevPrice = 0;
    state.sessionOpenPrice = 0;
    state.connected = false;
    state.sentiment = {
      label: 'Sincronizando...',
      description: `Conectando flujo ${cleanSymbol}`,
      tone: 'neutral'
    };

    const endpoint = `wss://stream.binance.com:9443/ws/${cleanSymbol.toLowerCase()}@aggTrade`;
    ws = new WebSocket(endpoint);

    ws.onopen = () => {
      state.connected = true;
      state.sentiment = {
        label: 'Flujo Activo',
        description: 'Analizando presión de liquidez...',
        tone: 'neutral'
      };
    };

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      processTrade(data);
    };

    ws.onerror = () => {
      state.connected = false;
    };

    ws.onclose = () => {
      state.connected = false;
      state.sentiment = {
        label: 'Reconectando...',
        description: 'Restableciendo enlace con Binance',
        tone: 'neutral'
      };
      reconnectTimer = setTimeout(() => connect(state.symbol), 3000);
    };
  }

  /**
   * Procesa cada trade agregado (@aggTrade) que llega por el socket
   */
  function processTrade(data) {
    const now = Date.now();
    const price = parseFloat(data.p);
    const qty = parseFloat(data.q);
    const amountUSDT = price * qty;
    // En Binance @aggTrade: m === true significa que el comprador fue maker (es decir, fue una VENTA a mercado)
    const isBuy = !data.m;

    if (state.sessionOpenPrice === 0) {
      state.sessionOpenPrice = price;
    }

    state.prevPrice = state.price || price;
    state.price = price;
    state.priceChangePct = ((price - state.sessionOpenPrice) / state.sessionOpenPrice) * 100;

    const tradeObj = {
      id: data.a,
      price,
      qty,
      amountUSDT,
      isBuy,
      timestamp: now
    };

    // 1. Agregar a la ventana móvil de 5 segundos
    rollingWindow.push(tradeObj);

    // 2. Agregar a la cola visual para el Modo Mosaico / Pulso
    state.recentTrades.push(tradeObj);
    if (state.recentTrades.length > MAX_RECENT_TRADES) {
      state.recentTrades.shift();
    }

    recalculateMetrics(now);
  }

  /**
   * Recalcula balance comprador/vendedor, volatilidad y sentimiento
   */
  function recalculateMetrics(now) {
    // Purgar trades más viejos que WINDOW_MS (5 seg)
    while (rollingWindow.length > 0 && now - rollingWindow[0].timestamp > WINDOW_MS) {
      rollingWindow.shift();
    }

    let buyVol = 0;
    let sellVol = 0;
    let minP = Infinity;
    let maxP = -Infinity;

    for (let i = 0; i < rollingWindow.length; i++) {
      const t = rollingWindow[i];
      if (t.isBuy) buyVol += t.amountUSDT;
      else sellVol += t.amountUSDT;

      if (t.price < minP) minP = t.price;
      if (t.price > maxP) maxP = t.price;
    }

    const totalVol = buyVol + sellVol;
    const netDelta = buyVol - sellVol;
    const deltaRatio = totalVol > 0 ? netDelta / totalVol : 0; // -1 a +1
    const spreadPct = minP < Infinity && minP > 0 ? ((maxP - minP) / minP) * 100 : 0;

    state.buyVolumeUSDT = buyVol;
    state.sellVolumeUSDT = sellVol;
    state.totalVolumeUSDT = totalVol;
    state.netDeltaUSDT = netDelta;
    state.deltaRatio = deltaRatio;
    state.volatility = spreadPct;
    state.tradesPerSec = rollingWindow.length / (WINDOW_MS / 1000);

    // Actualizar etiqueta de sentimiento
    state.sentiment = classifySentiment(deltaRatio, totalVol, spreadPct);
  }

  /**
   * Traduce los números fríos a lectura de acción del precio / liquidez
   */
  function classifySentiment(deltaRatio, totalVol, spreadPct) {
    // Umbral mínimo de actividad según el activo
    const minActivity = state.symbol === 'BTCUSDT' ? 15000 : 1500;

    if (totalVol < minActivity) {
      return {
        label: 'Calma / Baja Liquidez',
        description: 'Flujo pausado sin agresividad institucional',
        tone: 'neutral'
      };
    }

    // Mucho volumen y delta cargado a un lado, pero el precio casi no se mueve -> Absorción
    if (Math.abs(deltaRatio) > 0.35 && spreadPct < 0.015) {
      if (deltaRatio > 0) {
        return {
          label: 'Absorción en Techo',
          description: 'Compras agresivas frenadas por liquidez pasiva',
          tone: 'absorption'
        };
      } else {
        return {
          label: 'Absorción en Piso',
          description: 'Ventas agresivas siendo absorbidas sin caer',
          tone: 'absorption'
        };
      }
    }

    // Tendencia direccional limpia
    if (deltaRatio >= 0.25) {
      return {
        label: 'Impulso Comprador',
        description: 'Demanda agresiva empujando el flujo al alza',
        tone: 'bullish'
      };
    }

    if (deltaRatio <= -0.25) {
      return {
        label: 'Presión Vendedora',
        description: 'Oferta agresiva dominando la ejecución',
        tone: 'bearish'
      };
    }

    return {
      label: 'Disputa de Liquidez',
      description: 'Equilibrio tenso entre compradores y vendedores',
      tone: 'neutral'
    };
  }

  // API pública del módulo
  return {
    connect,
    getState: () => state
  };
})();