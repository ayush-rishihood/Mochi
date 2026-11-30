/**
 * Lightweight Supabase Realtime Broadcast WebSocket client (zero extra dependencies).
 * Used in production on Vercel so private and community messages are delivered in real time
 * across serverless instances without storing any chat history in the cloud database.
 */

export function connectSupabaseRealtime({ url, anonKey, userId, onEvent }) {
  if (!url || !anonKey || !userId || typeof WebSocket === 'undefined') {
    return () => {};
  }

  const wsBase = url.replace(/^http/i, 'ws').replace(/\/+$/, '');
  const wsUrl = `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(anonKey)}&vsn=1.0.0`;

  let ws = null;
  let hbTimer = null;
  let reconnectTimer = null;
  let closedByCaller = false;
  let refCounter = 1;
  let attempt = 0;

  const send = (msg) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  };

  const scheduleReconnect = () => {
    if (closedByCaller || reconnectTimer) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const base = Math.min(30_000, 3000 * Math.pow(2, attempt));
    const jitter = Math.floor(Math.random() * 1000);
    attempt = Math.min(attempt + 1, 5);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, base + jitter);
  };

  const connect = () => {
    if (closedByCaller) return;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      attempt = 0;
      send({
        topic: `realtime:user:${userId}`,
        event: 'phx_join',
        payload: { config: { broadcast: { self: false } } },
        ref: String(refCounter++),
      });
      send({
        topic: 'realtime:community:global',
        event: 'phx_join',
        payload: { config: { broadcast: { self: false } } },
        ref: String(refCounter++),
      });
      hbTimer = setInterval(() => {
        send({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(refCounter++) });
      }, 25000);
    };

    ws.onmessage = (evt) => {
      try {
        const frame = JSON.parse(evt.data);
        if (frame.event === 'broadcast' && frame.payload?.event) {
          onEvent?.(frame.payload.event, frame.payload.payload);
        }
      } catch {}
    };

    ws.onerror = () => {
      try {
        ws?.close();
      } catch {}
    };

    ws.onclose = () => {
      if (hbTimer) clearInterval(hbTimer);
      hbTimer = null;
      scheduleReconnect();
    };
  };

  const handleOnline = () => {
    attempt = 0;
    if (!ws || ws.readyState === WebSocket.CLOSED) connect();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline);
  }

  connect();

  return () => {
    closedByCaller = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', handleOnline);
    }
    if (hbTimer) clearInterval(hbTimer);
    if (reconnectTimer) clearTimeout(reconnectTimer);
    try {
      ws?.close();
    } catch {}
  };
}
