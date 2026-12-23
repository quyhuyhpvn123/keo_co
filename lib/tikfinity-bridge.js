// Kết nối TikFinity Desktop Event API (ws://127.0.0.1:21213).
// Chỉ cho phép địa chỉ trên máy này; lần thử lại đầu tiên nhanh (400ms) rồi giãn ra 3 giây.
import WS from 'ws';

const WebSocketImpl = globalThis.WebSocket || WS;

export function decodePacket(raw) {
  let packet = raw;
  if (raw instanceof ArrayBuffer) packet = Buffer.from(raw).toString('utf8');
  else if (ArrayBuffer.isView(raw)) packet = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength).toString('utf8');
  if (typeof packet === 'string') packet = JSON.parse(packet.replace(/^\uFEFF/, ''));
  if (!packet || typeof packet !== 'object' || Array.isArray(packet)) throw Error('Gói sự kiện không hợp lệ');
  const event = String(packet.event ?? packet.type ?? '').trim().toLowerCase();
  let data = packet.data;
  if (typeof data === 'string') data = JSON.parse(data);
  return { event, data };
}

export class TikfinityBridge {
  constructor({ url, onEvent = () => false, onStatus = () => {}, retryMs = 3000, fastRetryMs = 400, timeoutMs = 7000 }) {
    const endpoint = new URL(url);
    if (endpoint.protocol !== 'ws:' || !['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname))
      throw Error('TikFinity Event API phải chạy trên máy này');
    Object.assign(this, { url, onEvent, onStatus, retryMs, fastRetryMs, timeoutMs });
    this.socket = null; this.failures = 0; this.retry = null; this.deadline = null; this.stopped = true;
    this.health = { connected: false, connectedAt: 0, packets: 0, handled: 0, invalid: 0, lastPacketAt: 0, lastEventType: '', lastError: '' };
  }

  snapshot() { return { ...this.health }; }

  start() { if (!this.stopped) return; this.stopped = false; this.connect(); }

  connect() {
    if (this.stopped) return;
    clearTimeout(this.retry);
    let socket;
    try { socket = new WebSocketImpl(this.url); socket.binaryType = 'arraybuffer'; this.socket = socket; }
    catch { this.fail(null, 'Không mở được kết nối TikFinity'); return; }
    this.deadline = setTimeout(() => this.fail(socket, 'TikFinity không phản hồi kết nối'), this.timeoutMs);
    this.deadline.unref?.();
    socket.addEventListener('open', () => {
      if (this.socket !== socket) return;
      clearTimeout(this.deadline); this.failures = 0;
      Object.assign(this.health, { connected: true, connectedAt: Date.now(), lastError: '' });
      console.log('[TikFinity] Đã kết nối Event API');
      this.onStatus(this.snapshot());
    });
    socket.addEventListener('message', (e) => { if (this.socket === socket) this.receive(e.data); });
    socket.addEventListener('error', () => this.fail(socket, 'Chưa nối được TikFinity Desktop ở cổng 21213'));
    socket.addEventListener('close', () => this.fail(socket, 'Kết nối TikFinity đã đóng'));
  }

  receive(raw) {
    this.health.packets++; this.health.lastPacketAt = Date.now();
    try {
      const { event, data } = decodePacket(raw);
      this.health.lastEventType = event.slice(0, 40);
      if (this.onEvent(event, data)) this.health.handled++;
    } catch { this.health.invalid++; }
  }

  fail(socket, message) {
    if (this.stopped || socket !== this.socket) return;
    clearTimeout(this.deadline); this.socket = null;
    const wasConnected = this.health.connected;
    this.health.connected = false; this.health.lastError = message;
    try { socket?.close(); } catch { /* đã đóng */ }
    const delay = this.failures++ === 0 ? Math.min(this.fastRetryMs, this.retryMs) : this.retryMs;
    clearTimeout(this.retry); this.retry = setTimeout(() => this.connect(), delay); this.retry.unref?.();
    if (wasConnected || this.failures <= 1) this.onStatus(this.snapshot());
  }

  reconnect() { this.stop(); this.failures = 0; this.start(); }

  stop() {
    this.stopped = true; clearTimeout(this.retry); clearTimeout(this.deadline);
    const socket = this.socket; this.socket = null; this.health.connected = false;
    try { socket?.close(); } catch { /* đã đóng */ }
  }
}
