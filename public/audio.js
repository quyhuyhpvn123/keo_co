// Âm thanh: nhạc nền (bgm_action.mp3 hoặc nhạc tự tạo), hiệu ứng tổng hợp bằng Web Audio, giọng đọc AI.
import { VoiceQueue } from './voice-queue.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const midi = (n) => 440 * 2 ** ((n - 69) / 12);

export class GameAudio {
  constructor(cfg) {
    this.cfg = cfg; this.ctx = null; this.on = true; this.music = cfg.music; this.last = {}; this.tune = '';
    this.voice = new VoiceQueue({ play: (it) => this.playVoice(it), onChange: (it) => this.duck(!!it) });
    this.lastVoice = null;
  }

  /** Trình duyệt chỉ cho phát tiếng sau một cú bấm; OBS và LIVE Studio cho phát ngay. */
  start() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const c = (this.ctx = new AC());
      const out = c.createDynamicsCompressor();
      out.threshold.value = -10; out.ratio.value = 6;
      this.master = c.createGain(); this.master.gain.value = this.on ? 1 : 0;
      this.master.connect(out).connect(c.destination);
      const bus = (v) => { const g = c.createGain(); g.gain.value = v; g.connect(this.master); return g; };
      this.bgmDuck = bus(1);
      this.bgm = c.createGain(); this.bgm.gain.value = this.music ? this.cfg.musicVolume : 0; this.bgm.connect(this.bgmDuck);
      this.sfx = bus(this.cfg.sfxVolume);
      this.say = bus(this.cfg.voiceVolume);
      const n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noise = n;
      if (this.tune) this.loadMusic(this.tune);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }
  get running() { return this.ctx?.state === 'running'; }
  ramp(p, v, t = 0.15) { const n = this.ctx.currentTime; p.cancelScheduledValues(n); p.setValueAtTime(p.value, n); p.linearRampToValueAtTime(v, n + t); }

  setOn(on) { this.on = on; if (this.ctx) this.ramp(this.master.gain, on ? 1 : 0); }
  setMusic(on) { this.music = on; if (this.ctx) this.ramp(this.bgm.gain, on ? this.cfg.musicVolume : 0, 0.4); }
  duck(on) { if (this.ctx) this.ramp(this.bgmDuck.gain, on ? this.cfg.duck : 1, on ? 0.12 : 0.6); }

  // -------------------------------------------------------------- nhạc nền
  async loadMusic(tune) {
    this.tune = tune;
    if (!this.ctx || this.playing === (this.cfg.bgm ? 'file' : tune)) return;
    const want = this.cfg.bgm ? 'file' : tune;
    this.playing = want;
    let buf = null;
    if (this.cfg.bgm) {
      try { buf = await this.ctx.decodeAudioData(await (await fetch('assets/audio/bgm_action.mp3')).arrayBuffer()); }
      catch { console.warn('Không đọc được bgm_action.mp3, dùng nhạc tự tạo'); }
    }
    buf ||= await renderTune(tune, this.ctx.sampleRate);
    if (this.playing !== want) return;
    try { this.bgmSrc?.stop(); } catch { /* đã dừng */ }
    const s = (this.bgmSrc = this.ctx.createBufferSource());
    s.buffer = buf; s.loop = true; s.connect(this.bgm); s.start();
  }

  // -------------------------------------------------------------- hiệu ứng
  /** Giới hạn mật độ để phòng đông không thành tiếng ồn. */
  gate(name, ms) { const n = performance.now(); if (!this.running || n - (this.last[name] || -1e9) < ms) return false; this.last[name] = n; return true; }
  env(vol, a, d, t = 0) {
    const g = this.ctx.createGain(), n = this.ctx.currentTime + t;
    g.gain.setValueAtTime(0.0001, n); g.gain.exponentialRampToValueAtTime(vol, n + a); g.gain.exponentialRampToValueAtTime(0.0001, n + a + d);
    g.connect(this.sfx); return g;
  }
  osc(type, f0, f1, vol, d, t = 0, a = 0.005) {
    const o = this.ctx.createOscillator(), n = this.ctx.currentTime + t;
    o.type = type; o.frequency.setValueAtTime(f0, n); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), n + d);
    o.connect(this.env(vol, a, d, t)); o.start(n); o.stop(n + a + d + 0.05); return o;
  }
  hiss(type, f0, f1, q, vol, d, t = 0, a = 0.004) {
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), n = this.ctx.currentTime + t;
    s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, n); f.frequency.exponentialRampToValueAtTime(f1, n + d);
    s.connect(f).connect(this.env(vol, a, d, t)); s.start(n, Math.random()); s.stop(n + a + d + 0.05);
  }

  tug(force = 5, bot = false) {          // dây căng cót két
    if (!this.gate('tug', bot ? 420 : 110)) return;
    const v = (bot ? 0.06 : 0.16) * clamp(0.7 + force / 40, 0.7, 1.6), f = 150 + Math.random() * 90;
    this.osc('sawtooth', f, f * 1.7, v * 0.5, 0.16);
    this.hiss('bandpass', 700, 1500, 7, v, 0.18);
  }
  join() { if (this.gate('join', 90)) { this.osc('sine', 420, 980, 0.12, 0.12); this.osc('triangle', 840, 1500, 0.05, 0.1, 0.05); } }
  like() { if (this.gate('like', 160)) this.osc('sine', 900, 1300, 0.06, 0.09); }
  small() {
    if (!this.gate('small', 120)) return;
    this.hiss('highpass', 5000, 1800, 1, 0.22, 0.28);
    [880, 1320, 1760].forEach((f, i) => this.osc('square', f, f * 1.02, 0.05, 0.12, i * 0.05));
    this.osc('sine', 160, 60, 0.4, 0.25);
  }
  medium() {
    if (!this.gate('medium', 250)) return;
    this.hiss('bandpass', 300, 5000, 1.2, 0.3, 0.35, 0, 0.2);            // hút năng lượng
    this.osc('sine', 120, 38, 0.9, 0.7, 0.3); this.hiss('lowpass', 3500, 200, 1, 0.55, 0.6, 0.3);
    for (let i = 0; i < 5; i++) this.hiss('highpass', 7000, 2500, 2, 0.2, 0.05, 0.32 + i * 0.07);
  }
  big() {
    if (!this.gate('big', 400)) return;
    this.osc('sawtooth', 80, 900, 0.18, 0.4, 0, 0.1);
    this.osc('sine', 150, 28, 1, 1.4, 0.35); this.osc('triangle', 90, 30, 0.7, 1.1, 0.35);
    this.hiss('lowpass', 6000, 90, 0.8, 0.9, 1.5, 0.35);
    [523, 659, 784, 1047].forEach((f, i) => { this.osc('square', f, f, 0.09, 0.4, 0.55 + i * 0.09); this.osc('sawtooth', f / 2, f / 2, 0.06, 0.5, 0.55 + i * 0.09); });
  }
  whistle(long = true) {
    if (!this.gate('whistle', 500)) return;
    const c = this.ctx, blow = (t, d) => {
      for (const f of [2350, 2480]) {
        const o = c.createOscillator(), l = c.createOscillator(), lg = c.createGain(), n = c.currentTime + t;
        o.type = 'square'; o.frequency.value = f; l.frequency.value = 38; lg.gain.value = 130; l.connect(lg).connect(o.frequency);
        const g = c.createGain(); g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(0.075, n + 0.02); g.gain.setValueAtTime(0.075, n + d - 0.04); g.gain.linearRampToValueAtTime(0, n + d);
        o.connect(g).connect(this.sfx); for (const x of [o, l]) { x.start(n); x.stop(n + d + 0.02); }
      }
    };
    if (long) { blow(0, 0.22); blow(0.3, 0.22); blow(0.6, 0.8); } else blow(0, 0.4);
  }
  firework(t = 0) {
    if (!this.running) return;
    this.osc('sine', 500, 1700, 0.05, 0.45, t);
    this.osc('sine', 130, 40, 0.5, 0.5, t + 0.45); this.hiss('lowpass', 4000, 300, 0.7, 0.4, 0.7, t + 0.45);
    for (let i = 0; i < 9; i++) this.hiss('highpass', 6000, 4000, 3, 0.09, 0.04, t + 0.6 + Math.random() * 0.7);
  }
  /** Đếm ngược 10 giây cuối, 3 giây chót cao hơn. */
  tick(n) { if (this.gate('tick', 400)) { const f = n <= 3 ? 1175 : 784; this.osc('square', f, f, 0.1, 0.11); this.osc('sine', f, f, 0.24, 0.2); } }
  bell() { if (this.gate('bell', 800)) [988, 1319, 988, 1319].forEach((f, i) => this.osc('triangle', f, f, 0.3, 0.32, i * 0.17)); }
  heart() { if (this.gate('heart', 520)) { this.osc('sine', 78, 45, 0.55, 0.14); this.osc('sine', 70, 40, 0.4, 0.14, 0.17); } }

  // -------------------------------------------------------------- giọng đọc
  playVoice(item) {
    this.lastVoice = { text: item.text, mode: 'none' };
    if (item.audio && this.running) return this.playMp3(item);
    return this.speakLocal(item);
  }

  playMp3(item) {
    let src = null, stopped = false, end;
    const done = new Promise((r) => { end = r; });
    const guard = setTimeout(() => end(), 20000);
    const bytes = Uint8Array.from(atob(item.audio), (c) => c.charCodeAt(0));
    this.ctx.decodeAudioData(bytes.buffer).then((buf) => {
      if (stopped) return;
      this.lastVoice = { text: item.text, mode: 'mp3', sec: buf.duration };
      src = this.ctx.createBufferSource(); src.buffer = buf; src.connect(this.say); src.onended = () => end(); src.start();
    }).catch(() => end());
    return { done: done.finally(() => clearTimeout(guard)), stop: () => { stopped = true; try { src?.stop(); } catch { /* đã dừng */ } end(); } };
  }

  /** Dự phòng khi server không lấy được tiếng: giọng tiếng Việt có sẵn trong trình duyệt. */
  speakLocal(item) {
    const synth = window.speechSynthesis;
    const voices = synth?.getVoices() || [];
    const vi = voices.find((v) => /^vi/i.test(v.lang));
    if (!synth || !vi || !this.on || !this.running) return { done: Promise.resolve(), stop() {} };
    this.lastVoice = { text: item.text, mode: 'web-speech' };
    const u = new SpeechSynthesisUtterance(item.text);
    u.voice = vi; u.lang = 'vi-VN'; u.rate = 1.1;
    let end;
    const done = new Promise((r) => { end = r; });
    const guard = setTimeout(() => { synth.cancel(); end(); }, 15000);
    u.onend = u.onerror = () => end();
    synth.cancel(); synth.speak(u);
    return { done: done.finally(() => clearTimeout(guard)), stop: () => { synth.cancel(); end(); } };
  }
}

// ---------------------------------------------------------------- nhạc tự tạo
// Mỗi bài 16 ô nhịp 4/4, dựng sẵn một lần thành vòng lặp nên lúc chơi không tốn CPU.
// noel: điệp khúc "Jingle Bells" (1857, đã hết bản quyền). tet, action: giai điệu ngũ cung viết riêng.
const T = {
  noel: {
    bpm: 164, chords: 'C C C C F C G G C C C C F C G C', minor: false,
    mel: '76 76 76 - 76 76 76 - 76 79 72 74 76 - - - 77 77 77 77 77 76 76 76 76 74 74 76 74 - 79 - 76 76 76 - 76 76 76 - 76 79 72 74 76 - - - 77 77 77 77 77 76 76 76 79 79 77 74 72 - - -',
  },
  tet: {
    bpm: 148, chords: 'C C Am Am F F G G C C Am Am F G C C', minor: false,
    mel: '72 74 76 79 81 79 76 - 81 84 81 79 76 - 74 - 77 81 84 81 79 77 74 - 79 81 79 76 74 - 67 - 72 74 76 79 81 79 76 - 84 86 84 81 79 - 81 - 77 79 81 84 83 81 79 74 72 - 76 - 72 - - -',
  },
  action: {
    bpm: 156, chords: 'Am Am F F C C G G Am Am F F G G Am Am', minor: true,
    mel: '69 - 72 69 76 - 74 72 77 - 76 72 69 - 72 - 76 - 79 76 72 - 74 76 74 - 71 67 71 - 74 - 81 - 79 76 81 - 84 81 77 - 81 77 84 - 81 - 83 81 79 74 79 - 83 - 81 - - 76 69 - - -',
  },
};
const ROOT = { C: 48, F: 53, G: 55, Am: 57 };

async function renderTune(name, rate) {
  const song = T[name] || T.action;
  const beat = 60 / song.bpm, len = beat * 64;
  const c = new OfflineAudioContext(2, Math.ceil(len * rate), rate);
  const mix = c.createDynamicsCompressor(); mix.connect(c.destination);
  const noise = c.createBuffer(1, rate, rate), nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const gain = (t, v, d, a = 0.004) => {
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + 0.01, d)); g.connect(mix); return g;
  };
  const tone = (type, f, t, d, v, pan = 0, cut = 0) => {
    const o = c.createOscillator(); o.type = type; o.frequency.value = f;
    let n = o;
    if (cut) { const l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.setValueAtTime(cut, t); l.frequency.exponentialRampToValueAtTime(cut / 4, t + d); n = o.connect(l); }
    if (pan) { const p = c.createStereoPanner(); p.pan.value = pan; n = n.connect(p); }
    n.connect(gain(t, v, d)); o.start(t); o.stop(Math.min(len, t + d + 0.02));
  };
  const hit = (t, d, v, type, f) => {
    const s = c.createBufferSource(), l = c.createBiquadFilter(); s.buffer = noise; l.type = type; l.frequency.value = f;
    s.connect(l).connect(gain(t, v, d, 0.001)); s.start(t, Math.random() * 0.5); s.stop(Math.min(len, t + d + 0.02));
  };
  const chords = song.chords.split(' ');
  for (let b = 0; b < 64; b++) {
    const t = b * beat, ch = chords[b >> 2], root = ROOT[ch], third = ch === 'Am' ? 3 : 4;
    const k = c.createOscillator(); k.frequency.setValueAtTime(150, t); k.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    k.connect(gain(t, 0.85, 0.22, 0.001)); k.start(t); k.stop(t + 0.25);
    if (b % 2) { hit(t, 0.16, 0.4, 'highpass', 1500); tone('triangle', 190, t, 0.1, 0.3); }
    if (b % 16 === 15) for (let i = 1; i < 4; i++) hit(t + (i * beat) / 4, 0.09, 0.28, 'highpass', 1800);
    for (let i = 0; i < 4; i++) hit(t + (i * beat) / 4, i === 2 ? 0.09 : 0.03, i === 2 ? 0.17 : 0.09, 'highpass', 8000);
    for (let i = 0; i < 4; i++) if (i) tone('sawtooth', midi(root - 12 + (i === 3 ? 12 : 0)), t + (i * beat) / 4, beat / 4.4, 0.24, 0, 900);
    for (const [i, n] of [0, third, 7].entries()) tone('sawtooth', midi(root + 12 + n), t + beat / 2, beat * 0.38, 0.05, (i - 1) * 0.6, 3200);
    tone('triangle', midi(root + 24 + [0, third, 7, 12][b % 4]), t + beat / 4, 0.14, 0.07, 0.4);
  }
  song.mel.split(' ').forEach((n, i, all) => {
    if (n === '-') return;
    let hold = 1; while (all[i + hold] === '-' && hold < 3) hold++;
    const t = i * beat, d = beat * hold * 0.92;
    tone('square', midi(+n), t, d, 0.12, -0.15, 5200); tone('square', midi(+n) * 1.006, t, d, 0.07, 0.25, 4200); tone('sine', midi(+n + 12), t, d * 0.6, 0.07);
  });
  return c.startRendering();
}
