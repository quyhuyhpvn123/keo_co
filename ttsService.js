// Giọng đọc tiếng Việt miễn phí bằng Microsoft Edge TTS (msedge-tts).
//
// Máy chủ Edge có lúc nhận yêu cầu cho giọng vi-VN rồi im lặng ~3 giây và ngắt (mã 1006), trong khi các giọng
// đa ngôn ngữ vẫn chạy. Vì vậy: chưa có tiếng sau hedgeMs thì gửi thêm yêu cầu bằng giọng dự phòng và lấy cái
// xong trước; giọng chính vừa lỗi thì những câu sau gửi cả hai cùng lúc cho đỡ trễ.
// Hết giờ mà vẫn không có thì trả null, trình duyệt sẽ tự đọc bằng Web Speech API.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const escapeXml = (s) => s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
const sleep = (ms) => new Promise((r) => { const t = setTimeout(r, ms); t.unref?.(); });

/** Tên người xem hay có emoji, chữ kiểu và ký hiệu mà giọng đọc sẽ đọc thành câu dài. */
export function speakableName(name, max = 24) {
  const s = String(name ?? '').normalize('NFKC').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  return s.slice(0, max).trim() || 'bạn';
}

export class TtsService {
  constructor(cfg, { cacheDir = '', synth } = {}) {
    this.cfg = cfg;
    this.voice = cfg.voice;
    this.cacheDir = cacheDir;
    this.memory = new Map();
    this.pending = new Map();
    this.warmId = 0;
    this.failedAt = 0;
    this.stats = { ok: 0, cached: 0, google: 0, failed: 0, lastMs: 0, lastVoice: '', lastError: '' };
    this.synth = synth || ((text, voice, signal) => this.edge(text, voice, signal));
  }

  setVoice(v) { if (Object.hasOwn(this.cfg.backup, v)) { this.voice = v; return true; } return false; }

  key(text, voice) {
    return crypto.createHash('sha1').update([voice, this.cfg.rate, this.cfg.pitch, this.cfg.volume, text].join('|')).digest('hex').slice(0, 24);
  }

  /** Giọng chính vừa lỗi trong 3 phút gần đây. */
  get shaky() { return Date.now() - this.failedAt < 180000; }

  async speak(text) {
    const voice = this.voice, key = this.key(text, voice);
    const hit = this.memory.get(key) || this.fromDisk(key);
    if (hit) { this.stats.cached++; this.remember(key, hit); return hit; }
    if (!this.pending.has(key)) this.pending.set(key, this.create(text, voice, key).finally(() => this.pending.delete(key)));
    return this.pending.get(key);
  }

  async create(text, voice, key) {
    const t0 = Date.now();
    const got = await this.hedged(text, voice);
    this.stats.lastMs = Date.now() - t0;
    if (got) {
      this.stats.ok++; this.stats.lastVoice = got.voice;
      this.remember(key, got.buf);
      return got.buf;
    }
    const g = this.cfg.googleFallback ? await this.google(text) : null;
    if (g) this.stats.google++; else this.stats.failed++;
    return g;
  }

  hedged(text, voice) {
    const { hedgeMs = 1200, timeoutMs = 7000 } = this.cfg, backup = this.cfg.backup[voice];
    const plan = [voice, backup, voice, backup].filter(Boolean);
    return new Promise((resolve) => {
      const abort = new AbortController();
      let next = 0, running = 0, done = false, timer = null;
      const finish = (got) => {
        if (done) return;
        done = true;
        clearTimeout(limit); clearTimeout(timer); abort.abort();
        resolve(got);
      };
      const start = () => {
        clearTimeout(timer);
        if (done || next >= plan.length) return;
        const v = plan[next++];
        running++;
        if (next < plan.length && next < 3) timer = setTimeout(start, hedgeMs);
        this.synth(text, v, abort.signal).then((buf) => { if (!buf?.length) throw Error('Không có dữ liệu âm thanh'); return buf; })
          .then((buf) => { if (v === voice) this.failedAt = 0; finish({ buf, voice: v }); }, (e) => {
            running--;
            if (done) return;
            if (v === voice) this.failedAt = Date.now();
            this.stats.lastError = String(e?.message || e).slice(0, 160);
            if (next < plan.length) start(); else if (!running) finish(null);
          });
      };
      const limit = setTimeout(() => finish(null), timeoutMs);
      const both = this.shaky;
      start();
      if (both) start();
    });
  }

  async edge(text, voice, signal) {
    const { MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts');
    const tts = new MsEdgeTTS({ connectionTimeoutMs: 5000, synthesisTimeoutMs: 6000 });
    const close = () => { try { tts.close(); } catch { /* đã đóng */ } };
    try {
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      if (signal.aborted) throw Error('Đã hủy');
      const { rate, pitch, volume } = this.cfg;
      const { audioStream } = tts.toStream(escapeXml(text), { rate, pitch, volume });
      return await new Promise((resolve, reject) => {
        const parts = [];
        audioStream.on('data', (d) => parts.push(d));
        audioStream.on('end', () => resolve(Buffer.concat(parts)));
        audioStream.on('error', reject);
        signal.addEventListener('abort', () => reject(Error('Đã hủy')), { once: true });
      });
    } finally { close(); }
  }

  async google(text) {
    try {
      const url = 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=vi&q=' + encodeURIComponent(text.slice(0, 190));
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) });
      return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
    } catch { return null; }
  }

  /**
   * Tạo sẵn các câu cố định lúc rảnh, để khi LIVE phát được ngay kể cả lúc Edge TTS chập chờn.
   * Chỉ bản đọc bằng giọng chính được lưu ra đĩa. Câu nào phải dùng giọng dự phòng thì giữ tạm trong bộ nhớ,
   * lần gọi sau sẽ thử lại giọng chính. Câu có tên người xem không bao giờ được lưu ra đĩa.
   */
  async warm(lines, gapMs = 700) {
    const id = ++this.warmId, voice = this.voice;
    let main = 0, spare = 0;
    for (const text of new Set(lines)) {
      const key = this.key(text, voice);
      if (this.fromDisk(key)) { main++; continue; }
      let buf = null;
      try { buf = await this.synth(text, voice, AbortSignal.timeout(this.cfg.timeoutMs || 7000)); } catch { this.failedAt = Date.now(); }
      if (id !== this.warmId) return null;          // đã đổi chủ đề hoặc đổi giọng
      if (buf?.length) { main++; this.failedAt = 0; this.remember(key, buf); this.toDisk(key, buf); }
      else if (this.memory.has(key) || await this.speak(text)) spare++;
      if (id !== this.warmId) return null;
      await sleep(gapMs);
    }
    return { main, spare };
  }

  remember(key, buf) {
    this.memory.delete(key); this.memory.set(key, buf);
    if (this.memory.size > 120) this.memory.delete(this.memory.keys().next().value);
  }
  fromDisk(key) {
    if (!this.cacheDir) return null;
    try { const b = fs.readFileSync(path.join(this.cacheDir, key + '.mp3')); return b.length ? b : null; } catch { return null; }
  }
  toDisk(key, buf) {
    if (!this.cacheDir) return;
    try { fs.mkdirSync(this.cacheDir, { recursive: true }); fs.writeFileSync(path.join(this.cacheDir, key + '.mp3'), buf); }
    catch (e) { console.warn('[TTS] Không lưu được bộ nhớ đệm:', e.message); }
  }
}
