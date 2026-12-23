// ============================================================================
//  Kéo Co Chia Phe Live — server
//  - Express phục vụ màn hình game (public/)
//  - WebSocket /ws phát sự kiện game + giọng đọc MP3 tới OBS / TikTok LIVE Studio / bảng debug
//  - Nguồn sự kiện: TikFinity Desktop (ws://127.0.0.1:21213) và/hoặc tiktok-live-connector
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import config from './config.js';
import { normalizeEvent, messageId, AVATAR_HOST } from './lib/normalize.js';
import { TikfinityBridge } from './lib/tikfinity-bridge.js';
import { TikTokConnector, cleanUsername } from './lib/tiktok-connector.js';
import { TugGame } from './lib/game.js';
import { BotCrew } from './lib/bots.js';
import { buildLine, fixedLines } from './lib/lines.js';
import { TtsService } from './ttsService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, 'public');
const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, 'data');
const { port: PORT, host: HOST } = config;
const USERNAME = cleanUsername(process.argv[2] || config.tiktok.username || '');

const game = new TugGame(config);
const bots = new BotCrew(game, config);
const tts = new TtsService(config.tts, { cacheDir: path.join(DATA, 'tts') });
const settings = { music: !!config.audio.music, bots: bots.enabled, voice: !!config.tts.enabled, voiceName: tts.voice, roundSec: game.roundSec };

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

// ------------------------------------------------------------------ phát sự kiện
function sendAll(msgs) {
  if (!msgs.length || !wss.clients.size) return;
  const data = JSON.stringify({ msgs });
  for (const ws of wss.clients) if (ws.readyState === 1 && ws.bufferedAmount < 4e6) ws.send(data);
}

/** "say" là việc của server (tạo giọng đọc), mọi sự kiện còn lại đi thẳng xuống màn hình. */
function emit(msgs) {
  if (!msgs?.length) return;
  sendAll(msgs.filter((m) => m.t !== 'say'));
  for (const m of msgs) if (m.t === 'say') say(m);
}

let voiceSeq = 0;
async function say(msg) {
  if (!settings.voice || !wss.clients.size) return;
  const line = buildLine(config.voices, game.theme, msg);
  const id = ++voiceSeq, t0 = Date.now();
  let audio = null;
  try { audio = await tts.speak(line.text); } catch (e) { console.error('[TTS]', e); }
  if (!settings.voice) return;
  if (!audio) console.warn(`[TTS] Edge TTS không trả tiếng (${tts.stats.lastError || 'hết giờ'}), chuyển sang giọng của trình duyệt`);
  sendAll([{ t: 'voice', id, kind: line.kind, text: line.text, pri: line.pri, ttl: line.ttl, ms: Date.now() - t0, mime: 'audio/mpeg', audio: audio ? audio.toString('base64') : null }]);
}

let warmTimer = null;
function warmVoices() {
  if (!config.tts.enabled || process.env.TTS_WARM === '0') return;
  const lines = fixedLines(config.voices, game.theme), label = game.theme.label;
  clearTimeout(warmTimer);
  tts.warm(lines).then((r) => {
    if (!r) return;
    console.log(`[TTS] ${label}: ${r.main}/${lines.length} câu cố định có sẵn bằng giọng chính${r.spare ? `, ${r.spare} câu tạm dùng giọng dự phòng` : ''}`);
    if (r.main < lines.length) warmTimer = setTimeout(warmVoices, 10 * 60000);   // thử lại giọng chính sau 10 phút
  });
}

const snapshotMsg = () => ({ t: 'snapshot', state: { ...game.snapshot(), settings, live: liveScreens() } });
const status = () => ({ t: 'status', tikfinity: bridge?.snapshot() || null, tiktok: tiktok.snapshot(), tts: { ...tts.stats } });
let statusTimer = null;
function pushStatus() { clearTimeout(statusTimer); statusTimer = setTimeout(() => sendAll([status()]), 150); }

// Tab debug tự tắt tiếng khi đã có màn hình LIVE (OBS / LIVE Studio) phát tiếng.
function liveScreens() { let n = 0; for (const ws of wss.clients) if (ws.kind === 'live' && ws.readyState === 1) n++; return n; }
const pushScreens = () => sendAll([{ t: 'screens', live: liveScreens() }]);

// Khi cả TikFinity và tiktok-live-connector cùng nối một phòng, bỏ gói trùng theo msgId.
const seen = new Set();
function duplicate(data) {
  const id = messageId(data);
  if (!id) return false;
  if (seen.has(id)) return true;
  seen.add(id);
  if (seen.size > 5000) seen.delete(seen.values().next().value);
  return false;
}
function onTikTokEvent(event, data) {
  if (duplicate(data)) return false;
  const ev = normalizeEvent(event, data);
  if (!ev) return false;
  // In tên + mã quà để dễ thêm vào config.gifts.team1 / team2
  if (ev.type === 'gift' && (!ev.gift.streakable || ev.gift.repeatEnd))
    console.log(`[Quà] ${ev.user.nickname}: ${ev.gift.name} (mã ${ev.gift.id || '?'}) ×${ev.gift.repeatCount}, ${ev.gift.unitCoins} xu/quà`);
  try { emit(game.handle(ev)); } catch (e) { console.error('[game] Lỗi xử lý', event, e); }
  return true;
}

const bridge = config.tikfinity.enabled
  ? new TikfinityBridge({ url: config.tikfinity.url, onEvent: onTikTokEvent, onStatus: pushStatus })
  : null;
const tiktok = new TikTokConnector({ apiKey: config.tiktok.apiKey, onEvent: onTikTokEvent, onStatus: pushStatus });

// ------------------------------------------------------------------ HTTP
app.disable('x-powered-by');
// TikTok LIVE Studio kiểm tra trang bằng XHR trước khi thêm nguồn "Liên kết".
app.get(['/', '/index.html'], (_req, res) => {
  res.set({ 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
  res.sendFile(path.join(PUBLIC, 'index.html'));
});
app.use(express.static(PUBLIC, { index: false, setHeaders: (res) => res.set('Cache-Control', 'no-cache') }));

app.get('/config.json', (_req, res) => {
  const bgm = fs.existsSync(path.join(PUBLIC, 'assets', 'audio', 'bgm_action.mp3'));
  res.set('Cache-Control', 'no-store').json({
    game: config.game, force: config.force, audio: { ...config.audio, bgm },
    gifts: { team1: config.gifts.team1, team2: config.gifts.team2 },
    themes: Object.entries(config.themes).map(([id, t]) => ({ id, label: t.label })),
  });
});
app.get('/api/state', (_req, res) => res.set('Cache-Control', 'no-store').json({ ...snapshotMsg().state, ...status(), t: undefined }));

// Ảnh đại diện TikTok được server tải hộ (chỉ CDN TikTok) để canvas vẽ được, kèm bộ nhớ đệm.
const avatarCache = new Map(), avatarPending = new Map();
const avatarOk = (u) => u.protocol === 'https:' && AVATAR_HOST.test(u.hostname);
async function fetchAvatar(src) {
  let next = new URL(src), r = null;
  for (let hop = 0; hop < 4 && next; hop++) {
    if (!avatarOk(next)) return null;
    r = await fetch(next, { signal: AbortSignal.timeout(6000), redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } });
    next = r.status >= 300 && r.status < 400 && r.headers.get('location') ? new URL(r.headers.get('location'), next) : null;
  }
  if (!r?.ok || next) return null;
  const type = (r.headers.get('content-type') || '').split(';')[0].trim();
  if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(type)) return null;
  const data = Buffer.from(await r.arrayBuffer());
  return data.length && data.length <= 800000 ? { type, data } : null;
}
function loadAvatar(src) {
  if (avatarCache.has(src)) return avatarCache.get(src);
  if (!avatarPending.has(src)) {
    avatarPending.set(src, fetchAvatar(src).catch(() => null).then((hit) => {
      avatarPending.delete(src);
      avatarCache.set(src, hit);
      if (avatarCache.size > 600) avatarCache.delete(avatarCache.keys().next().value);
      return hit;
    }));
  }
  return avatarPending.get(src);
}
app.get('/api/avatar', async (req, res) => {
  const src = String(req.query.u || '');
  let ok = false;
  try { ok = avatarOk(new URL(src)); } catch { /* URL hỏng */ }
  const hit = ok ? await loadAvatar(src) : null;
  if (!hit) return res.status(404).set('Cache-Control', 'no-store').end();
  res.set({ 'Content-Type': hit.type, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' }).send(hit.data);
});

// ------------------------------------------------------------------ WebSocket
wss.on('connection', (ws, req) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('error', () => { /* 'close' sẽ dọn */ });
  // Lệnh điều khiển chỉ nhận từ chính trang của server này (không nhận từ trang web lạ).
  const origin = req.headers.origin;
  const trusted = !origin || origin === `http://${req.headers.host}` || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  ws.send(JSON.stringify({ msgs: [snapshotMsg(), status()] }));
  ws.on('close', pushScreens);
  ws.on('message', (raw) => {
    if (!trusted) return;
    let msg;
    try { msg = JSON.parse(String(raw)); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    try { command(ws, msg); } catch (e) { console.error('[ws] Lỗi lệnh', msg.action, e); }
  });
});

function command(ws, msg) {
  const pushSettings = () => sendAll([{ t: 'settings', settings }]);
  switch (msg.action) {
    case 'hello': ws.kind = msg.kind === 'debug' ? 'debug' : 'live'; pushScreens(); break;
    case 'simulate': emit(game.simulate(String(msg.kind || ''), Number(msg.team))); break;
    case 'theme':
      if (game.setTheme(String(msg.id))) { bots.goalUntil = 0; sendAll([snapshotMsg()]); warmVoices(); }
      break;
    case 'reset': game.resetScore(); sendAll([snapshotMsg()]); break;
    case 'roundSec': if (game.setRoundSec(Number(msg.sec))) { settings.roundSec = game.roundSec; pushSettings(); } break;
    case 'clock': game.skipTo(Number(msg.sec)); break;
    case 'bots': settings.bots = !!msg.on; emit(bots.setEnabled(settings.bots)); pushSettings(); break;
    case 'music': settings.music = !!msg.on; pushSettings(); break;
    case 'voice': settings.voice = !!msg.on; pushSettings(); break;
    case 'voiceName': if (tts.setVoice(String(msg.name))) { settings.voiceName = tts.voice; pushSettings(); warmVoices(); } break;
    case 'testVoice': say({ kind: 'test' }); break;
    case 'tiktokConnect': tiktok.connect(String(msg.username || '')); break;
    case 'tiktokDisconnect': tiktok.disconnect(); break;
    case 'tikfinityReconnect': bridge?.reconnect(); pushStatus(); break;
  }
}

// ------------------------------------------------------------------ vòng lặp game: 20 lần/giây
let last = performance.now();
const ticker = setInterval(() => {
  const now = performance.now(), dt = (now - last) / 1000;
  last = now;
  try {
    const out = [];
    game.paused = !wss.clients.size;
    game.step(dt, out);
    bots.tick(out);
    out.push({ t: 'p', p: +game.pos.toFixed(3), v: +game.vel.toFixed(3), f: game.force, n: [game.count(0), game.count(1)], l: game.left === null ? null : +game.left.toFixed(2) });
    emit(out);
  } catch (e) { console.error('[tick]', e); }
}, 50);
const sweeper = setInterval(() => emit(game.sweep()), 10000);

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch { /* đã đóng */ }
  }
}, 20000);

// ------------------------------------------------------------------ khởi động
server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? `Cổng ${PORT} đang được dùng. Đóng server cũ hoặc đặt PORT khác.` : err.message);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  const base = `http://localhost:${PORT}`;
  console.log(`
=== 🪢 KÉO CO CHIA PHE LIVE ===
Chủ đề                   : ${game.theme.label}  (${game.theme.teams.map((t) => t.name).join('  vs  ')})
Bảng điều khiển / test   : ${base}/?debug=true
OBS (Browser 1080x1920)  : ${base}/
TikTok LIVE Studio (Link): http://127.0.0.1:${PORT}/#tiktok.studio
TikFinity Event API      : ${config.tikfinity.enabled ? config.tikfinity.url.split('?')[0] : 'TẮT'}
TikTok username          : ${USERNAME ? '@' + USERNAME : '(chưa đặt, nhập trong bảng điều khiển nếu cần)'}
Giữ cửa sổ này mở trong suốt buổi LIVE.
`);
  bridge?.start();
  if (USERNAME) tiktok.connect(USERNAME);
  warmVoices();
});

function shutdown() {
  for (const t of [ticker, sweeper, heartbeat]) clearInterval(t);
  bridge?.stop(); tiktok.disconnect(false);
  for (const ws of wss.clients) ws.terminate();
  server.close(); process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
