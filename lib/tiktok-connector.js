// Kết nối trực tiếp TikTok LIVE theo username bằng tiktok-live-connector (hỗ trợ v1 và v2).
// Thư viện được nạp khi cần, nên server vẫn chạy (TikFinity + chế độ test) nếu thiếu gói này.

const EVENTS = ['chat', 'gift', 'like', 'follow', 'share', 'social', 'subscribe', 'member'];

export function cleanUsername(username) {
  return String(username || '').trim()
    .replace(/^https?:\/\/(www\.)?tiktok\.com\//i, '').replace(/^@/, '').replace(/\/live.*$/i, '').replace(/[/?#].*$/, '');
}

export class TikTokConnector {
  constructor({ apiKey = '', onEvent = () => false, onStatus = () => {}, retryMs = 15000 }) {
    Object.assign(this, { apiKey, onEvent, onStatus, retryMs });
    this.conn = null; this.retry = null; this.wanted = '';
    this.health = { username: '', state: 'idle', connectedAt: 0, roomId: '', events: 0, lastError: '' };
  }

  snapshot() { return { ...this.health }; }
  setState(patch) { Object.assign(this.health, patch); this.onStatus(this.snapshot()); }

  async connect(username) {
    const name = cleanUsername(username);
    if (!/^[a-zA-Z0-9._]{2,32}$/.test(name)) { this.setState({ state: 'error', lastError: 'Username không hợp lệ' }); return false; }
    this.disconnect(false);
    this.wanted = name;
    let lib;
    try { lib = await import('tiktok-live-connector'); }
    catch { this.setState({ username: name, state: 'error', lastError: 'Chưa cài tiktok-live-connector (chạy npm install)' }); return false; }
    if (this.wanted !== name) return false;
    const Cls = lib.TikTokLiveConnection || lib.WebcastPushConnection || lib.default?.TikTokLiveConnection;
    if (!Cls) { this.setState({ username: name, state: 'error', lastError: 'Phiên bản tiktok-live-connector không hỗ trợ' }); return false; }
    const options = { processInitialData: false, enableExtendedGiftInfo: true };
    if (this.apiKey) { options.apiKey = this.apiKey; options.signApiKey = this.apiKey; }
    const conn = new Cls(name, options);
    this.conn = conn;
    this.setState({ username: name, state: 'connecting', lastError: '', events: 0 });
    for (const ev of EVENTS) {
      conn.on(ev, (data) => {
        if (this.conn !== conn) return;
        this.health.events++;
        try { this.onEvent(ev, data); } catch (e) { console.error('[TikTok] Lỗi xử lý sự kiện', ev, e); }
      });
    }
    conn.on('disconnected', () => { if (this.conn === conn) this.scheduleRetry('Mất kết nối TikTok LIVE'); });
    conn.on('streamEnd', () => { if (this.conn === conn) this.scheduleRetry('Phiên LIVE đã kết thúc', 'ended'); });
    conn.on('error', (err) => { if (this.conn === conn) this.health.lastError = String(err?.message || err?.info || err || '').slice(0, 200); });
    try {
      const state = await conn.connect();
      if (this.conn !== conn) return false;
      this.setState({ state: 'connected', connectedAt: Date.now(), roomId: String(state?.roomId || conn.roomId || ''), lastError: '' });
      console.log(`[TikTok] Đã kết nối LIVE @${name}`);
      return true;
    } catch (err) {
      if (this.conn !== conn) return false;
      const msg = String(err?.message || err || 'Không kết nối được').slice(0, 200);
      console.warn(`[TikTok] Kết nối @${name} thất bại: ${msg}`);
      this.scheduleRetry(msg);
      return false;
    }
  }

  // Chưa LIVE / mất kết nối / LIVE kết thúc: tự thử lại để không phải bấm lại khi bắt đầu phát.
  scheduleRetry(message, state = 'retrying') {
    const name = this.wanted;
    try { this.conn?.disconnect(); } catch { /* đã đóng */ }
    this.conn = null;
    this.setState({ state, lastError: message });
    clearTimeout(this.retry);
    this.retry = setTimeout(() => { if (this.wanted === name) this.connect(name); }, this.retryMs);
    this.retry.unref?.();
  }

  disconnect(notify = true) {
    clearTimeout(this.retry); this.wanted = '';
    const conn = this.conn; this.conn = null;
    try { conn?.disconnect(); } catch { /* đã đóng */ }
    if (notify) this.setState({ state: 'idle', lastError: '', roomId: '' });
  }
}
