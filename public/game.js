// Kéo Co Chia Phe Live — màn hình game (1080x1920, 60 FPS).
// Server quyết định lực, vị trí nút thắt, thắng thua. File này chỉ vẽ, phát tiếng và làm mượt chuyển động.
import { GameAudio } from './audio.js';
import { ROPE_X as CX, sideOf, spot, grip } from './formation.js';

const W = 1080, H = 1920, TAU = Math.PI * 2;
const DEBUG = new URLSearchParams(location.search).get('debug') === 'true';
const $ = (s, el = document) => el.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (l) => l[Math.floor(Math.random() * l.length)];
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(lerp(v, y[i], t)).toString(16).padStart(2, '0')).join(''); };
const image = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });

const ctx = $('#game').getContext('2d', { alpha: false });
const fx = $('#fx').getContext('2d');

// ---------------------------------------------------------------- trạng thái
let cfg, audio, theme = null, themeId = '', assets = {}, art = null;
const S = {
  phase: 'playing', round: 1, score: [0, 0], force: [0, 0], shown: [0, 0], count: [0, 0],
  net: 50, netV: 0, netAt: 0, pos: 50,             // vị trí nút thắt (server) và vị trí đang vẽ
  left: null, sec: null,                           // giây còn lại của ván (null = không giới hạn) và số đang hiện
  jerk: 0, jerkV: 0, wob: 0, heave: [0, 0], power: [0, 0], shake: 0, winner: null, danger: 0,
};
const teams = [[], []];                             // nhân vật theo ô
const ghosts = [];                                  // nhân vật đang mờ dần
const parts = [], floats = [], pulses = [], bolts = [], flakes = [], confetti = [];

// ---------------------------------------------------------------- co khung vừa cửa sổ
let fitKey = '';
function fit() {
  const side = DEBUG ? ($('#debug').classList.contains('min') ? 52 : 360) : 0;
  const w = innerWidth - side, h = innerHeight, key = w + 'x' + h;
  if (key === fitKey || !(w > 0 && h > 0)) return;   // LIVE Studio có lúc nạp trang ở cỡ 0x0
  fitKey = key;
  const s = Math.min(w / W, h / H);
  $('#stage').style.transform = `translate(${(w - W * s) / 2}px, ${(h - H * s) / 2}px) scale(${s})`;
}
addEventListener('resize', fit);
setInterval(fit, 700);                              // OBS / LIVE Studio có thể đổi cỡ mà không báo resize

// ---------------------------------------------------------------- hình ảnh
/** Đổi màu xanh lá của áo và băng đô sang màu phe, giữ nguyên nếp gấp sáng tối. */
function tint(img, hex) {
  const c = canvas(img.width, img.height), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data, [R, G, B] = rgb(hex);
  for (let i = 0; i < p.length; i += 4) {
    if (!p[i + 3]) continue;
    const r = p[i], gg = p[i + 1], b = p[i + 2], over = gg - Math.max(r, b);
    if (over <= 12) continue;
    const t = Math.min(1, (over - 12) / 45), k = gg / 188, base = Math.max(r, b) * 0.35;
    p[i] = lerp(r, Math.min(255, R * k + base * 0.5), t);
    p[i + 1] = lerp(gg, Math.min(255, G * k + base * 0.5), t);
    p[i + 2] = lerp(b, Math.min(255, B * k + base * 0.5), t);
  }
  g.putImageData(d, 0, 0);
  return c;
}

function glow(hex, r = 64) {
  const c = canvas(r * 2, r * 2), g = c.getContext('2d'), a = rgb(hex).join(',');
  const gr = g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, `rgba(${a},1)`); gr.addColorStop(0.35, `rgba(${a},.45)`); gr.addColorStop(1, `rgba(${a},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, r * 2, r * 2);
  return c;
}

/** Một đoạn dây thừng bện, lặp lại theo chiều dọc. */
function ropeTile(w, h) {
  const c = canvas(w, h), g = c.getContext('2d');
  g.fillStyle = '#4a2c12'; g.fillRect(0, 0, w, h);
  for (let k = -1; k < 3; k++) {
    const y = (k * h) / 2;
    g.beginPath(); g.moveTo(3, y + h * 0.52); g.bezierCurveTo(w * 0.3, y + h * 0.5, w * 0.6, y + h * 0.1, w - 3, y);
    g.lineTo(w - 3, y + h * 0.36); g.bezierCurveTo(w * 0.7, y + h * 0.5, w * 0.35, y + h * 0.86, 3, y + h * 0.88); g.closePath();
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, '#9a6a34'); gr.addColorStop(0.4, '#f3d08d'); gr.addColorStop(0.65, '#dba860'); gr.addColorStop(1, '#8a5a29');
    g.fillStyle = gr; g.fill();
  }
  return c;
}

/** Biển ĐÍCH đặt cạnh vạch thắng của mỗi phe. */
function goalSign(hex) {
  const c = canvas(172, 58), g = c.getContext('2d');
  g.fillStyle = mix(hex, '#0a0a22', 0.6); g.beginPath(); g.roundRect(0, 0, 172, 58, 18); g.fill();
  g.font = "800 38px 'Baloo 2', 'Segoe UI Emoji', sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  g.fillText('🏁 ĐÍCH', 86, 32);
  return c;
}

/** Nền: ảnh chủ đề + màu lãnh thổ hai phe + vạch giữa sân. Vẽ sẵn một lần. */
function buildBackground(img, colors) {
  const c = canvas(W, H), g = c.getContext('2d');
  if (img) g.drawImage(img, 0, 0, W, H); else { g.fillStyle = '#39465e'; g.fillRect(0, 0, W, H); }
  [0, 1].forEach((t) => {
    const y0 = t ? H : 0, gr = g.createLinearGradient(0, y0, 0, H / 2), a = rgb(colors[t]).join(',');
    gr.addColorStop(0, `rgba(${a},.46)`); gr.addColorStop(0.55, `rgba(${a},.25)`); gr.addColorStop(1, `rgba(${a},.17)`);
    g.fillStyle = gr; g.fillRect(0, t ? H / 2 : 0, W, H / 2);
  });
  g.fillStyle = 'rgba(255,255,255,.75)';
  for (let x = 20; x < W; x += 74) g.fillRect(x, H / 2 - 5, 46, 10);
  return c;
}

async function applyTheme(id, t) {
  if (id === themeId) return;
  themeId = id; theme = t;
  const colors = t.teams.map((x) => x.color), st = document.documentElement.style;
  colors.forEach((c, i) => { st.setProperty('--c' + (i + 1), c); st.setProperty('--d' + (i + 1), mix(c, '#0a0a22', 0.52)); });
  t.teams.forEach((x, i) => { setText($('#name' + (i + 1)), x.short); setText($(`#panel${i + 1} .pname span`), x.name); });
  audio.loadMusic(t.tune);
  const [bg, hat] = await Promise.all([image(`assets/img/bg_${t.bg}.jpg`), t.hat && t.hat !== 'none' ? image(`assets/img/hat_${t.hat}.webp`) : null]);
  if (id !== themeId) return;
  art = {
    colors, hat, hatKind: t.hat, bg: buildBackground(bg, colors),
    people: [assets.front && tint(assets.front, colors[0]), assets.back && tint(assets.back, colors[1])],
    glow: colors.map((c) => glow(mix(c, '#ffffff', 0.25))), dark: colors.map((c) => mix(c, '#0a0a22', 0.55)), goal: colors.map(goalSign),
  };
  tags.clear(); numbers.clear();
  flakes.length = 0;
  if (t.fall === 'snow' || t.fall === 'petal') for (let i = 0; i < (t.fall === 'snow' ? 90 : 46); i++) flakes.push({ x: rnd(0, W), y: rnd(0, H), s: rnd(2.5, 7), v: rnd(50, 130), p: rnd(0, 9), c: pick(['#ffb3cc', '#ff8db3', '#ffd84d']) });
}

/** Chữ dài thì tự thu nhỏ cho vừa khung chứa. */
function setText(el, text) {
  el.textContent = text; el.style.zoom = 1;
  const box = el.parentElement, cs = getComputedStyle(box);
  const room = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  if (el.offsetWidth > room && room > 0) el.style.zoom = Math.max(0.4, room / el.offsetWidth);
}

// ---------------------------------------------------------------- ảnh đại diện
const avatars = new Map();
const hash = (s) => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h; };
const PEOPLE_CELLS = [0, 1, 2, 4, 5, 7, 8, 9, 11, 12, 14, 15];   // ô có mặt người trong avatars.webp

function avatarOf(u) {
  if (!u.avatar || u.avatar.startsWith('a:')) return null;
  let a = avatars.get(u.avatar);
  if (!a) {
    a = { img: null };
    avatars.set(u.avatar, a);
    if (avatars.size > 300) avatars.delete(avatars.keys().next().value);
    image('/api/avatar?u=' + encodeURIComponent(u.avatar)).then((img) => { if (img) { a.img = img; tags.delete(u.id); } });
  }
  return a.img;
}

/** Vẽ ảnh đại diện tròn bán kính r. Chưa có ảnh TikTok thì dùng ảnh hoạt hình. */
function drawAvatar(g, u, x, y, r, ring, width = 5) {
  const real = avatarOf(u);
  g.save();
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = '#e9edf7'; g.fill(); g.clip();
  if (real) {
    const k = Math.max((2 * r) / real.width, (2 * r) / real.height);
    g.drawImage(real, x - (real.width * k) / 2, y - (real.height * k) / 2, real.width * k, real.height * k);
  } else if (assets.avatars) {
    const n = u.avatar?.startsWith('a:') ? +u.avatar.slice(2) % 16 : PEOPLE_CELLS[hash(u.id) % 12], s = assets.avatars.width / 4;
    g.drawImage(assets.avatars, (n % 4) * s + 1, Math.floor(n / 4) * s + 1, s - 2, s - 2, x - r, y - r, r * 2, r * 2);
  }
  g.restore();
  g.lineWidth = width; g.strokeStyle = ring; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
}

const chars = (s) => (typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter('vi').segment(s)].map((x) => x.segment) : [...s]);
const shortName = (s, n = 14) => { const c = chars(String(s || 'Khách')); return c.length > n ? c.slice(0, n - 1).join('') + '…' : c.join(''); };

/** Ảnh đại diện (bán kính 42) và chữ tên (cỡ 30) của mỗi người, vẽ sẵn một lần. */
const tags = new Map(), FACE = 108, NAME_FONT = "800 30px 'Baloo 2', 'Segoe UI', 'Segoe UI Emoji', sans-serif";
function tag(u, team) {
  const old = tags.get(u.id);
  if (old && old.team === team && old.name === u.name && old.avatar === u.avatar) return old;
  const face = canvas(FACE, FACE), f = face.getContext('2d'), m = FACE / 2;
  drawAvatar(f, u, m, m, 42, '#fff', 9);
  f.lineWidth = 5; f.strokeStyle = art.colors[team]; f.beginPath(); f.arc(m, m, 43, 0, TAU); f.stroke();
  f.font = NAME_FONT;
  const name = shortName(u.name), width = Math.min(240, f.measureText(name).width);
  const text = canvas(Math.ceil(width) + 6, 46), g = text.getContext('2d');
  g.font = NAME_FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  g.fillText(name, text.width / 2, 25, width);
  const t = { face, text, width, team, name: u.name, avatar: u.avatar };
  tags.set(u.id, t);
  if (tags.size > 140) tags.delete(tags.keys().next().value);
  return t;
}

/** Ảnh đại diện + thanh tên của một người, tâm ảnh tại (x, y). out: 0 = tên nằm dưới ảnh, 1 = tên dạt ra phía ngoài. */
function drawTag(p, x, y, r, out) {
  const t = tag(p.u, p.team), font = p.font * (r / p.r), q = font / 30, w = t.width * q, h = font * 1.3;
  const from = lerp(-w / 2 - font * 0.45, 0, out), to = lerp(w / 2 + font * 0.45, r + w + font * 0.95, out), mid = lerp(0, r + w / 2 + font * 0.34, out);
  const by = y + r * lerp(0.98, 0.1, out), d = (FACE * r) / 42;
  const face = () => ctx.drawImage(t.face, x - d / 2, y - d / 2, d, d);
  if (out <= 0.5) face();
  ctx.fillStyle = art.dark[p.team];
  ctx.beginPath(); ctx.roundRect(p.side > 0 ? x + from : x - to, by - h / 2, to - from, h, h / 2); ctx.fill();
  ctx.drawImage(t.text, x + p.side * mid - (t.text.width * q) / 2, by - 23 * q, t.text.width * q, 46 * q);
  if (out > 0.5) face();
  if (!art.hat || p.hat < 0.3) return;
  const k = (r / 42) * lerp(0.7, 1, p.hat), ratio = art.hat.height / art.hat.width;
  ctx.save(); ctx.translate(x, y - r);
  if (art.hatKind === 'santa') { ctx.translate(5 * k, 14 * k); ctx.rotate(-0.12); ctx.drawImage(art.hat, -46 * k, -56 * k, 100 * k, 100 * k * ratio); }
  else ctx.drawImage(art.hat, -58 * k, -32 * k, 116 * k, 116 * k * ratio);
  ctx.restore();
}

const numbers = new Map();
function numberSprite(text, color, size) {
  const key = text + color + size;
  if (numbers.has(key)) return numbers.get(key);
  const c = canvas(size * text.length * 0.75 + 40, size * 1.5), g = c.getContext('2d');
  g.font = `800 ${size}px 'Baloo 2', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.lineWidth = size * 0.24; g.strokeStyle = '#141827'; g.strokeText(text, c.width / 2, c.height * 0.55);
  g.fillStyle = color; g.fillText(text, c.width / 2, c.height * 0.55);
  numbers.set(key, c);
  if (numbers.size > 80) numbers.delete(numbers.keys().next().value);
  return c;
}

// ---------------------------------------------------------------- đội hình
// Cả hai phe bám chung một sợi dây chính, không chia nhánh. Cách xếp hàng nằm trong formation.js.
const FLY = 0.55;                                   // giây để ảnh đại diện bay vào chỗ
const knotY = () => (S.pos / 100) * H + S.jerk;
const people = (team) => teams[team].filter(Boolean);
/** Nút thắt đi xuyên qua hàng người: ai đang ở đó thì né sang bên một chút. */
const apart = (y) => 34 * Math.exp(-(((y - knotY()) / 62) ** 2));
const tagSpot = (p) => ({ x: CX + p.side * ((assets.meta.hands[p.team ? 'back' : 'front'][p.sprite].x * p.size) / 300 + p.tagX), y: p.y - p.tagY });
const spriteOf = (u, team) => {
  const cast = u.sex || theme.teams[team].cast, n = (u.sx ?? hash(u.id)) % 1000;
  return cast === 'male' ? n % 4 : cast === 'female' ? 4 + (n % 4) : n % 8;
};

function addPerson(team, slot, u, instant) {
  const old = teams[team][slot];
  if (old) ghosts.push({ ...old, fade: 1 });
  const p = { u, team, slot, side: sideOf(slot), sprite: spriteOf(u, team), kick: 0, hot: 0, t: instant ? 9 : 0, phase: rnd(-0.5, 0.5), from: null, x: CX, y: 0, size: 0, r: 0, font: 0, hat: 0, out: 0, tagX: 0, tagY: 0 };
  if (!instant) {
    const left = Math.random() < 0.5;
    p.from = { x: left ? -80 : W + 80, y: team ? rnd(1250, 1800) : rnd(420, 800), bend: rnd(-260, -120) };
    audio.join();
  }
  teams[team][slot] = p;
}
function dropPerson(team, id) {
  const i = teams[team].findIndex((p) => p?.u.id === id);
  if (i < 0) return;
  ghosts.push({ ...teams[team][i], fade: 1 });
  teams[team][i] = null;
}
const personOf = (team, id) => teams[team].find((p) => p?.u.id === id);

// ---------------------------------------------------------------- hiệu ứng hạt
function spark(x, y, n, o = {}) {
  for (let i = 0; i < n && parts.length < 700; i++) {
    const a = o.dir !== undefined ? o.dir + rnd(-0.6, 0.6) : rnd(0, TAU), v = rnd(0.25, 1) * (o.v || 420), life = rnd(0.35, 1) * (o.life || 0.7);
    parts.push({ x: x + rnd(-1, 1) * (o.spread || 6), y: y + rnd(-1, 1) * (o.spread || 6), vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: o.g ?? 500, life, max: life, s: rnd(0.5, 1) * (o.s || 9), c: o.colors ? pick(o.colors) : '#ffd35c' });
  }
}
function float(text, x, y, color, size = 46) { if (floats.length < 60) floats.push({ img: numberSprite(text, color, size), x, y, t: 0, dur: size > 60 ? 1.5 : 1.05 }); }
function ropeSparks(team, n) {
  const y0 = knotY(), y1 = team ? 1720 : 470;
  for (let i = 0; i < n; i++) spark(CX, lerp(y0, y1, Math.random()), 1, { colors: ['#fff6c2', '#ffd35c', '#ff9d2e', art.colors[team]], v: 520, s: 10 });
}
function bolt(x0, y0, x1, y1, color, dur = 0.28) {
  const pts = [[x0, y0]], n = 9;
  for (let i = 1; i < n; i++) { const t = i / n; pts.push([lerp(x0, x1, t) + rnd(-46, 46), lerp(y0, y1, t) + rnd(-20, 20)]); }
  pts.push([x1, y1]); bolts.push({ pts, t: 0, dur, color });
}
function retrigger(el, cls) { el.classList.remove(...(Array.isArray(cls) ? cls : [cls])); void el.offsetWidth; el.classList.add(Array.isArray(cls) ? cls[0] : cls); }
function boom() {
  const colors = ['#ff4d6d', '#ffd23f', '#3ddc97', '#4cc9f0', '#b388ff', '#ffffff', ...art.colors];
  for (const [x, a] of [[-10, -1.05], [W + 10, -2.09]]) for (let i = 0; i < 110; i++) {
    const an = a + rnd(-0.42, 0.42), v = rnd(900, 2300);
    confetti.push({ x, y: H * 0.82, vx: Math.cos(an) * v, vy: Math.sin(an) * v, r: rnd(0, 6), vr: rnd(-9, 9), w: rnd(12, 26), h: rnd(8, 16), c: pick(colors), t: 0 });
  }
  for (let i = 0; i < 90; i++) confetti.push({ x: rnd(0, W), y: rnd(-900, -20), vx: rnd(-60, 60), vy: rnd(150, 420), r: rnd(0, 6), vr: rnd(-7, 7), w: rnd(12, 26), h: rnd(8, 16), c: pick(colors), t: 0 });
}

// ---------------------------------------------------------------- thẻ quà vừa / quà lớn (DOM)
const ultQ = [[], []], ultBusy = [false, false];
function showUlt(m) {
  if (ultBusy[m.team]) { ultQ[m.team].push(m); if (ultQ[m.team].length > 3) ultQ[m.team].shift(); return; }
  ultBusy[m.team] = true;
  const el = $('#ult' + (m.team + 1));
  el.innerHTML = '<div class="fire"></div><div class="txt"><div class="t">CHIÊU CUỐI!</div><div class="n"></div><div class="f"></div></div><canvas width="250" height="250"></canvas>';
  $('.n', el).textContent = m.name; $('.f', el).textContent = `+${m.force} LỰC`;
  drawCard($('canvas', el), m, '#ffe27a');
  retrigger(el, 'on');
  const y = m.team ? 1450 : 580;
  let n = 0;
  const zap = setInterval(() => {
    if (++n > 9) return clearInterval(zap);
    bolt(300 + rnd(-60, 60), y, CX + rnd(-8, 8), lerp(y, knotY(), rnd(0.5, 1)), n % 2 ? '#bfe9ff' : '#fff2a8');
    spark(310 + rnd(-130, 130), y + rnd(60, 130), 9, { colors: ['#ff5a1f', '#ffb52e', '#ffe98a'], g: -700, v: 200, s: 15, life: 0.9 });
  }, 260);
  setTimeout(() => { el.classList.remove('on'); ultBusy[m.team] = false; const next = ultQ[m.team].shift(); if (next) showUlt(next); }, 3000);
}
/** Ảnh TikTok có thể về trễ vài trăm ms: vẽ ngay ảnh tạm rồi vẽ lại khi có ảnh thật. */
function drawCard(c, u, ring) {
  const g = c.getContext('2d'), who = { id: u.id, avatar: u.avatar }, r = c.width / 2;
  const draw = () => { g.clearRect(0, 0, c.width, c.height); drawAvatar(g, who, r, r, r - 10, ring, 14); };
  c.token = who; draw();
  if (who.avatar && !who.avatar.startsWith('a:') && !avatarOf(who)) {
    let n = 0; const wait = setInterval(() => { if (c.token !== who || ++n > 20) clearInterval(wait); else if (avatarOf(who)) { draw(); clearInterval(wait); } }, 150);
  }
}
const bigQ = [];
let bigBusy = false;
function showBig(m) {
  if (bigBusy) { bigQ.push(m); if (bigQ.length > 3) bigQ.shift(); return; }
  bigBusy = true;
  const el = $('#big');
  el.style.setProperty('--c', art.colors[m.team]);
  $('.big-name', el).textContent = m.name; $('.big-force', el).textContent = `+${m.force} · ${theme.teams[m.team].short}`;
  drawCard($('.big-ava', el), m, '#ffe25a');
  retrigger(el, 'on'); retrigger($('#flash'), ['on', 'soft']);
  S.shake = 46; S.power[m.team] = 4;
  for (let i = 0; i < 5; i++) setTimeout(() => { S.shake = Math.max(S.shake, 24); bolt(rnd(0, W), -20, CX, knotY(), '#fff2a8', 0.35); bolt(rnd(0, W), H + 20, CX, knotY(), '#ffd35c', 0.35); }, i * 330);
  setTimeout(() => { el.classList.remove('on'); bigBusy = false; const next = bigQ.shift(); if (next) showBig(next); }, 3800);
}

// ---------------------------------------------------------------- sự kiện từ server
const on = {
  snapshot({ state }) {
    applyTheme(state.themeId, state.theme);
    Object.assign(S, { phase: state.phase, round: state.round, score: state.score, force: state.force, shown: [...state.force], count: state.count, net: state.pos, netV: 0, netAt: performance.now(), pos: state.pos, left: state.left ?? null, sec: null });
    teams[0].length = teams[1].length = ghosts.length = 0;
    state.people.forEach((list, t) => list.forEach(({ slot, u }) => addPerson(t, slot, u, true)));
    setScore(false); hud(true); clock();
    $('#win').classList.remove('on'); S.winner = null;
    if (state.winner) on.win({ ...state.winner, score: state.score }, true);
    on.settings(state); on.screens(state);
  },
  settings({ settings }) { S.settings = settings; audio.setMusic(settings.music); debug?.settings(settings); },
  screens({ live }) { debug?.screens(live); },
  status(m) { debug?.status(m); },
  p(m) { S.net = m.p; S.netV = m.v; S.netAt = performance.now(); S.force = m.f; S.count = m.n; S.left = m.l ?? null; clock(); },
  join({ team, slot, u }) { addPerson(team, slot, u); },
  leave({ team, id }) { dropPerson(team, id); },
  pull(m) {
    const p = personOf(m.team, m.id), dir = m.team ? 1 : -1, wait = p && p.t < 0.6 ? 560 : 0;
    const act = () => {
      if (!art) return;
      const { x, y } = p?.size ? tagSpot(p) : { x: CX, y: knotY() };
      const tier = { small: 1, combo: 1, medium: 2, big: 3 }[m.kind] || 0;
      if (p) { p.kick = 1; p.hot = tier ? 1.4 : 0.5; }
      S.jerkV += dir * Math.min(520, 26 * Math.sqrt(m.force)) * (m.bot ? 0.7 : 1);
      S.wob = Math.min(1, S.wob + Math.min(0.9, 0.1 + m.force / 130));
      S.heave[m.team] = Math.min(1.4, S.heave[m.team] + 0.18 + m.force / 120);
      pulses.push({ team: m.team, y: p?.size ? p.y - p.size * 0.38 : m.team ? 1500 : 600, t: 0, s: 1 + tier * 0.6 });
      if (!m.bot || Math.random() < 0.55) float('+' + m.force, x, y - 34, tier ? '#ffe25a' : m.kind === 'like' ? '#ff9ec4' : '#fff', [44, 74, 100, 130][tier]);
      if (m.kind === 'like') return audio.like();
      if (!tier) return audio.tug(m.force, m.bot);
      if (tier === 1) { S.shake = Math.max(S.shake, 9); ropeSparks(m.team, 46); audio.small(); }
      else if (tier === 2) { S.shake = Math.max(S.shake, 20); ropeSparks(m.team, 80); retrigger($('#flash'), ['soft', 'on']); audio.medium(); showUlt(m); }
      else { ropeSparks(m.team, 140); audio.big(); showBig(m); }
    };
    wait ? setTimeout(act, wait) : act();
  },
  win(m, quiet) {
    S.phase = 'ended'; S.winner = m.team; S.score = m.score;
    const el = $('#win'), sec = Math.ceil(m.sec ?? 5);
    el.style.setProperty('--c', theme.teams[m.team].color); el.style.setProperty('--d', mix(theme.teams[m.team].color, '#0a0a22', 0.6));
    $('.win-why', el).textContent = m.by === 'time' ? `Hết giờ, hơn ${m.lead.toLocaleString('vi-VN')} lực kéo` : 'Đã kéo nút thắt qua vạch đích';
    const mvp = $('.mvp', el);
    mvp.style.display = m.mvp ? '' : 'none';
    if (m.mvp) { drawCard($('canvas', mvp), m.mvp, '#ffcb3d'); $('.mvp-name', el).textContent = m.mvp.name; $('.mvp-power', el).textContent = `${m.mvp.power.toLocaleString('vi-VN')} lực kéo`; }
    if (!quiet) { audio.whistle(); for (let i = 0; i < 5; i++) audio.firework(0.7 + i * 0.55); retrigger($('#flash'), ['on', 'soft']); S.shake = 26; boom(); setTimeout(boom, 1500); }
    clearInterval(on.timer);
    let left = sec; const tick = () => { $('.next b', el).textContent = Math.max(0, left); left--; };
    tick(); on.timer = setInterval(tick, 1000);
    // Nhìn thấy nút thắt chạm vạch và đội thua ngã trước, rồi bảng mới che lên.
    setTimeout(() => { if (S.phase !== 'ended') return; el.classList.add('on'); setText($('.win-team span', el), theme.teams[m.team].name); setScore(true, m.team); }, quiet ? 0 : 650);
  },
  round(m) {
    S.phase = 'playing'; S.winner = null; S.round = m.round; S.force = m.force; S.shown = [...m.force];
    clearInterval(on.timer); $('#win').classList.remove('on');
    caption(`VÁN ${m.round} · KÉO!`, S.settings?.roundSec ? 'Kéo tới ĐÍCH là thắng ngay\nHết giờ, phe đang dẫn thắng' : 'Kéo tới ĐÍCH là thắng', 2.6); audio.whistle(false);
  },
  extra({ sec }) { caption('HÒA! HIỆP PHỤ', `Kéo thêm ${sec} giây, phe đang dẫn thắng`, 2.6); audio.whistle(false); },
  voice(m) { audio.voice.push(m); debug?.voice(m); },
};
/** Chữ lớn giữa màn hình kèm dòng giải thích ngắn. */
function caption(big, small, sec) {
  const el = $('#roundCap');
  $('b', el).textContent = big; $('small', el).textContent = small;
  el.style.animationDuration = sec + 's'; retrigger(el, 'on');
}
/** Đồng hồ ván. Server đếm, màn hình chỉ hiện số và nhắc khi còn 30 giây, 10 giây. */
function clock() {
  const sec = S.left === null ? null : Math.ceil(S.left), was = S.sec;
  if (sec === was && was !== null) return;
  S.sec = sec;
  const el = $('#clock'), text = sec === null ? '–' : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  if (el.textContent !== text) el.textContent = text;
  el.className = sec === null ? 'off' : `${sec <= 10 ? 'hot' : sec <= 30 ? 'soon' : ''}${text.length > 4 ? ' long' : ''}`;
  if (S.phase !== 'playing' || sec === null || was === null || sec >= was) return;
  if (sec === 30 && was === 31) { caption('CÒN 30 GIÂY!', 'Hết giờ, phe đang dẫn thắng', 2.6); audio.bell(); }
  if (sec > 0 && sec <= 10) { const n = $('#last'); for (const b of n.children) b.textContent = sec; retrigger(n, 'on'); audio.tick(sec); }
}
function setScore(pop, team) {
  [0, 1].forEach((t) => { const b = $('#score' + (t + 1)); b.textContent = S.score[t]; b.classList.toggle('long', S.score[t] > 99); if (pop && t === team) retrigger(b, 'pop'); });
}

// ---------------------------------------------------------------- kết nối server
let ws = null, retry = 0;
const send = (o) => { if (ws?.readyState === 1) ws.send(JSON.stringify(o)); };
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => { retry = 0; $('#offline').classList.remove('on'); send({ action: 'hello', kind: DEBUG ? 'debug' : 'live' }); debug?.online(true); };
  ws.onmessage = (e) => { for (const m of JSON.parse(e.data).msgs) { try { on[m.t]?.(m); } catch (err) { console.error('Lỗi sự kiện', m.t, err); } } };
  ws.onclose = () => { $('#offline').classList.add('on'); debug?.online(false); setTimeout(connect, Math.min(3000, 400 * 2 ** retry++)); };
}

// ---------------------------------------------------------------- cập nhật
let hudAt = 0;
function hud(now) {
  const t = performance.now();
  if (!now && t - hudAt < 90) return;
  hudAt = t;
  [0, 1].forEach((k) => {
    const d = S.force[k] - S.shown[k];
    S.shown[k] = Math.abs(d) < 2 ? S.force[k] : S.shown[k] + d * 0.4;
    const f = $(`#panel${k + 1} .pforce b`), c = $(`#panel${k + 1} .pcount b`), a = Math.round(S.shown[k]).toLocaleString('vi-VN');
    if (f.textContent !== a) f.textContent = a;
    if (c.textContent !== String(S.count[k])) c.textContent = S.count[k];
    $(`#panel${k + 1}`).classList.toggle('lead', S.force[k] > S.force[1 - k]);
  });
}

function update(dt, time) {
  // Nút thắt: ngoại suy ngắn từ gói server gần nhất rồi bám theo êm.
  const age = Math.min(0.12, (performance.now() - S.netAt) / 1000);
  const goal = S.phase === 'ended' ? S.net : S.net + S.netV * age;
  S.pos += (goal - S.pos) * (1 - Math.exp(-dt * (Math.abs(goal - S.pos) > 25 ? 5 : 15)));
  // Cú giật nhìn thấy được khi có người kéo (lò xo riêng của phần vẽ, không ảnh hưởng thắng thua)
  S.jerkV += (-S.jerk * 420 - S.jerkV * 13) * dt; S.jerk = clamp(S.jerk + S.jerkV * dt, -46, 46);
  S.wob *= Math.exp(-dt * 2.6); S.shake *= Math.exp(-dt * 5);
  for (const t of [0, 1]) { S.heave[t] *= Math.exp(-dt * 4); S.power[t] = Math.max(0, S.power[t] - dt); }

  const { winTop, winBottom, dangerZone } = cfg.game;
  const near = S.phase === 'playing' ? Math.max(1 - (S.pos - winTop) / dangerZone, 1 - (winBottom - S.pos) / dangerZone) : 0;
  S.danger += (clamp(near, 0, 1) - S.danger) * (1 - Math.exp(-dt * 6));
  $('#danger').style.opacity = (S.danger > 0.02 ? S.danger * (0.45 + 0.4 * Math.sin(time * 11)) : 0).toFixed(2);
  if (near > 0.15) audio.heart();

  for (const t of [0, 1]) {
    const count = [0, 0], rank = [0, 0], rival = people(1 - t).length;
    for (const p of teams[t]) if (p) count[p.slot % 2]++;
    for (const p of teams[t]) {
      if (!p) continue;
      p.t += dt; p.kick *= Math.exp(-dt * 5); p.hot = Math.max(0, p.hot - dt);
      const to = spot({ team: t, side: p.side, rank: rank[p.slot % 2]++, left: count[0], right: count[1], rival, knotY: (S.pos / 100) * H });
      const a = p.size ? 1 - Math.exp(-dt * 7) : 1;
      for (const key of ['y', 'size', 'r', 'font', 'hat', 'out', 'tagX', 'tagY']) p[key] = lerp(p[key], to[key], a);
      pose(p, time, dt);
    }
  }
  for (let i = ghosts.length - 1; i >= 0; i--) if ((ghosts[i].fade -= dt * 1.8) <= 0) ghosts.splice(i, 1);
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; if ((p.life -= dt) <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; } p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  for (const [list, d] of [[floats], [bolts], [pulses, 0.5]]) for (let i = list.length - 1; i >= 0; i--) if ((list[i].t += dt) > (d || list[i].dur)) list.splice(i, 1);
  for (const f of flakes) { f.y += f.v * dt; f.x += Math.sin(time * 1.1 + f.p) * 24 * dt; if (f.y > H + 10) { f.y = -10; f.x = rnd(0, W); } }
}

const outBack = (t) => { const c = 1.9, u = t - 1; return 1 + (c + 1) * u * u * u + c * u * u; };
/** Tư thế: khi đang kéo, hai nắm tay luôn nằm trên dây. Hết ván thì buông dây để nhảy mừng hoặc ngã. */
function pose(p, time, dt) {
  const hand = assets.meta.hands[p.team ? 'back' : 'front'][p.sprite], pop = p.from ? clamp((p.t - FLY) / 0.32, 0, 1) : 1;
  p.grow = pop < 1 ? Math.max(0.01, outBack(pop)) : 1;
  p.k = (p.size / 300) * (S.power[p.team] > 0 ? 1.1 : 1) * p.grow;
  Object.assign(p, { py: p.y, rot: 0, sx: 1, sy: 1, row: 0 });
  if (S.winner === null) {
    // Cả đội cùng nhịp "hò dô": gồng mạnh rồi thả, mỗi người lệch pha một chút.
    const beat = Math.max(0, Math.sin(time * 5.2 + p.team * 1.6 + p.phase)) ** 2;
    const effort = clamp(0.35 * beat + p.kick * 0.9 + S.heave[p.team] * 0.4, 0, 1.6);
    p.py += (p.team ? 1 : -1) * effort * 13; p.rot = p.side * (0.03 + effort * 0.07); p.sy = 1 - effort * 0.055; p.sx = 1 + effort * 0.035;
    p.x = grip({ side: p.side, y: p.py, k: p.k, sx: p.sx, sy: p.sy, rot: p.rot, hand, ropeX: (y) => CX + sway(y, time) + p.side * apart(y) }).x;
    return;
  }
  if (S.winner === p.team) { p.row = 1; const j = Math.abs(Math.sin(time * 6.5 + p.phase * 4)); p.py -= j * 46; p.sy = 0.95 + j * 0.08; }
  else { p.row = 2; p.rot = Math.sin(time * 2 + p.phase * 6) * 0.03; }
  p.x = lerp(p.x, CX + p.side * (hand.x * p.k + 14), 1 - Math.exp(-dt * 8));
}

// ---------------------------------------------------------------- vẽ
function drawWinLine(team) {
  const y = (H * (team ? cfg.game.winBottom : cfg.game.winTop)) / 100, near = S.danger * (team === (S.pos > 50 ? 1 : 0) ? 1 : 0);
  const blink = near > 0.05 && Math.sin(performance.now() / 70) > 0;
  ctx.fillStyle = blink ? '#ff2020' : art.colors[team]; ctx.globalAlpha = blink ? 1 : 0.85;
  ctx.fillRect(0, y - 11, W, 22);
  ctx.globalAlpha = 1; ctx.fillStyle = '#fff';
  for (let i = 0; i < 27; i++) ctx.fillRect(i * 40, y - 11 + (i % 2 ? 11 : 0), 40, 11);
  if (blink) { ctx.fillStyle = 'rgba(255,30,30,.55)'; ctx.fillRect(0, y - 34, W, 68); }
  ctx.drawImage(art.goal[team], W - 186, y + 22);
}

/** Độ lệch ngang của dây khi rung: hai đầu đứng yên, giữa dây rung mạnh nhất. */
const sway = (y, time) => Math.sin((clamp(y, 250, 1850) - 250) / 1600 * Math.PI) * Math.sin(y * 0.011 + time * 34) * 11 * S.wob;

/** Sợi dây thừng duy nhất, chạy suốt từ phe trên xuống phe dưới. */
function drawRope(time) {
  const ky = knotY(), step = 16, tile = assets.rope, top = 284, bottom = 1840;
  ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(CX - 4, top, 40, bottom - top);
  const tw = tile.width, th = tile.height;
  for (let y = top; y < bottom; y += step) {
    const sy = (((y - ky) % th) + th) % th, h = Math.min(step, bottom - y), a = Math.min(h, th - sy), x = CX - tw / 2 + sway(y, time);
    ctx.drawImage(tile, 0, sy, tw, a, x, y, tw, a + 0.6);
    if (a < h) ctx.drawImage(tile, 0, 0, tw, h - a, x, y + a, tw, h - a + 0.6);
  }
  ctx.globalCompositeOperation = 'lighter';          // xung sáng chạy từ người kéo tới nút thắt
  for (const p of pulses) {
    const k = p.t / 0.5, r = 46 * p.s;
    ctx.globalAlpha = 1 - k * k; ctx.drawImage(art.glow[p.team], CX - r, lerp(p.y, ky, k) - r * 1.6, r * 2, r * 3.2);
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

/** Quầng sáng của nút thắt: phần lớn nằm dưới chân mọi người để không làm lóa mặt ai. */
function drawKnotGlow(time, big) {
  const y = knotY(), x = CX + sway(y, time), lead = S.pos < 50 ? 0 : 1, r = (big ? 118 : 64) + Math.sin(time * 5) * 9 + S.wob * 30;
  ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = big ? 0.9 : 0.8;
  if (big) ctx.drawImage(art.glow[lead], x - r * 1.6, y - r * 1.6, r * 3.2, r * 3.2);
  ctx.drawImage(assets.gold, x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
function drawKnot(time) {
  const y = knotY(), x = CX + sway(y, time);
  drawKnotGlow(time, false);
  ctx.save(); ctx.translate(x, y); ctx.rotate(clamp(S.jerkV / 2600, -0.2, 0.2));
  for (const s of [-1, 1]) {                         // hai dải ruy băng màu hai phe
    const f = Math.sin(time * 6 + s) * 7;
    ctx.fillStyle = art.colors[s < 0 ? 0 : 1]; ctx.strokeStyle = '#1b1626'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(s * 18, -16); ctx.quadraticCurveTo(s * 74, -38 + f, s * 122, -20 + f); ctx.lineTo(s * 102, 4 + f); ctx.lineTo(s * 124, 28 + f); ctx.quadraticCurveTo(s * 70, 34 + f, s * 18, 16); ctx.closePath(); ctx.stroke(); ctx.fill();
  }
  ctx.lineWidth = 7; ctx.strokeStyle = '#5c3300'; ctx.fillStyle = '#ffc93c';
  ctx.beginPath(); ctx.roundRect(-40, -36, 80, 72, 26); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#d98a12'; ctx.lineWidth = 7;
  for (const k of [-14, 6]) { ctx.beginPath(); ctx.moveTo(-31, k + 14); ctx.quadraticCurveTo(0, k - 16, 31, k + 2); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.beginPath(); ctx.ellipse(-14, -20, 13, 6, -0.5, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawPerson(p, time, alpha = 1) {
  if (!p.size) return;
  const img = art.people[p.team], [cw, ch] = assets.meta.cell;
  if (p.from && p.t < FLY) {                         // ảnh đại diện bay vào kèm vệt sáng
    const k = p.t / FLY, e = 1 - (1 - k) ** 3, to = tagSpot(p), x = lerp(p.from.x, to.x, e), y = lerp(p.from.y, to.y, e) + p.from.bend * Math.sin(k * Math.PI);
    ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(art.glow[p.team], x - 90, y - 90, 180, 180); ctx.globalCompositeOperation = 'source-over';
    spark(x, y, 2, { colors: ['#fff', art.colors[p.team], '#ffe9a0'], v: 90, g: 60, s: 13, life: 0.5, spread: 18 });
    drawTag(p, x, y, p.r, p.out);
    return;
  }
  if (p.from && !p.landed) { p.landed = true; spark(p.x, p.y, 12, { colors: ['#fff', '#dfe8ff', art.colors[p.team]], v: 240, g: 300, s: 12, dir: -Math.PI / 2 }); }
  const h = p.k * 300;
  ctx.globalAlpha = alpha * 0.26; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 2, h * 0.28, h * 0.07, 0, 0, TAU); ctx.fill();
  if (p.hot > 0 || S.power[p.team] > 0) {
    const r = h * 0.85; ctx.globalAlpha = alpha * clamp(Math.max(p.hot, S.power[p.team]), 0, 0.7);
    ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(art.glow[p.team], p.x - r, p.py - h * 0.5 - r, r * 2, r * 2); ctx.globalCompositeOperation = 'source-over';
  }
  ctx.globalAlpha = alpha;
  if (img) {
    ctx.save(); ctx.translate(p.x, p.py); ctx.rotate(p.rot); ctx.scale(-p.side * p.k * p.sx, p.k * p.sy);
    ctx.drawImage(img, p.sprite * cw, p.row * ch, cw, ch, -cw / 2, -assets.meta.foot, cw, ch); ctx.restore();
  }
  // Ảnh đại diện + tên ở trên đầu. Người ngã ngồi thấp hơn nên ảnh cũng hạ theo.
  const b = h / p.size, up = p.tagY * p.sy * (p.row === 2 ? 0.88 : 1);
  drawTag(p, p.x + p.side * p.tagX * b, p.py - up * b, p.r * p.grow * (1 + p.kick * 0.12), p.out);
  ctx.globalAlpha = 1;
}

function draw(time) {
  const s = S.shake > 0.4 ? S.shake : 0;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (s) ctx.setTransform(1.03, 0, 0, 1.03, -W * 0.015 + rnd(-s, s) * 0.55, -H * 0.015 + rnd(-s, s) * 0.55);
  ctx.drawImage(art.bg, 0, 0);
  drawWinLine(0); drawWinLine(1);
  drawRope(time); drawKnotGlow(time, true);
  for (const g of ghosts) drawPerson(g, time, clamp(g.fade, 0, 1));
  const all = [...teams[0], ...teams[1]].filter(Boolean).sort((a, b) => a.y - b.y);
  for (const p of all) if (!(p.from && p.t < FLY)) drawPerson(p, time);
  drawKnot(time);
  for (const p of all) if (p.from && p.t < FLY) drawPerson(p, time);

  ctx.globalCompositeOperation = 'lighter';
  for (const p of parts) { const k = p.life / p.max, r = p.s * k; ctx.globalAlpha = Math.min(1, k * 1.6); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill(); }
  for (const b of bolts) {
    ctx.globalAlpha = 1 - b.t / b.dur; ctx.beginPath(); b.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.strokeStyle = b.color; ctx.lineWidth = 20; ctx.globalAlpha *= 0.4; ctx.stroke(); ctx.globalAlpha = 1 - b.t / b.dur; ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.85;
  if (theme.fall === 'snow') { ctx.fillStyle = '#fff'; ctx.beginPath(); for (const f of flakes) { ctx.moveTo(f.x + f.s, f.y); ctx.arc(f.x, f.y, f.s, 0, TAU); } ctx.fill(); }
  else for (const f of flakes) { ctx.fillStyle = f.c; ctx.beginPath(); ctx.ellipse(f.x, f.y, f.s * 1.7, f.s, time + f.p, 0, TAU); ctx.fill(); }
  for (const f of floats) {
    const k = f.t / f.dur, z = k < 0.15 ? lerp(0.4, 1.15, k / 0.15) : 1; ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
    ctx.drawImage(f.img, f.x - (f.img.width * z) / 2, f.y - 110 * (1 - (1 - k) ** 2) - (f.img.height * z) / 2, f.img.width * z, f.img.height * z);
  }
  ctx.globalAlpha = 1;
}

let fxDirty = false;
function drawConfetti(dt) {
  if (!confetti.length && !fxDirty) return;
  fx.setTransform(1, 0, 0, 1, 0, 0); fx.clearRect(0, 0, W, H); fxDirty = confetti.length > 0;
  for (let i = confetti.length - 1; i >= 0; i--) {
    const c = confetti[i]; c.t += dt; c.vx *= Math.exp(-dt * 1.3); c.vy = Math.min(c.vy + 1500 * dt, 520); c.x += c.vx * dt + Math.sin(c.t * 5 + c.w) * 2; c.y += c.vy * dt; c.r += c.vr * dt;
    if (c.y > H + 40) { confetti.splice(i, 1); continue; }
    fx.setTransform(Math.cos(c.r), Math.sin(c.r), -Math.sin(c.r), Math.cos(c.r), c.x, c.y);
    fx.fillStyle = c.c; fx.fillRect(-c.w / 2, (-c.h / 2) * Math.cos(c.t * 8), c.w, c.h * Math.cos(c.t * 8));
  }
}

let last = 0;
const perf = { frames: 0, fps: 0, at: 0, work: 0, acc: 0 };
function frame(ms) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (ms - last) / 1000 || 0.016); last = ms;
  const t0 = performance.now();
  if (art) { update(dt, ms / 1000); draw(ms / 1000); drawConfetti(dt); hud(); }
  perf.acc += performance.now() - t0; perf.frames++;
  if (ms - perf.at > 1000) { perf.fps = Math.round((perf.frames * 1000) / (ms - perf.at)); perf.work = perf.acc / perf.frames; perf.at = ms; perf.frames = perf.acc = 0; debug?.fps(perf); }
}

// ---------------------------------------------------------------- khởi động
let debug = null;
async function main() {
  fit();
  const [conf, meta, front, back, av] = await Promise.all([
    fetch('/config.json').then((r) => r.json()), fetch('assets/img/people.json').then((r) => r.json()),
    image('assets/img/people_front.webp'), image('assets/img/people_back.webp'), image('assets/img/avatars.webp'),
    document.fonts.load("800 30px 'Baloo 2'", 'Kéo Đỏ').catch(() => {}), document.fonts.load("600 30px 'Baloo 2'", 'Kéo Đỏ').catch(() => {}),
  ]);
  cfg = conf;
  assets = { meta, front, back, avatars: av, rope: ropeTile(42, 66), gold: glow('#ffdf70') };
  audio = new GameAudio(cfg.audio);
  [1, 2].forEach((t) => { const g = cfg.gifts['team' + t]; $(`#panel${t} .pgift`).textContent = g?.label ? `${g.icon} ${g.label}` : ''; });
  if (DEBUG) { const { DebugPanel } = await import('./debug.js'); debug = new DebugPanel({ cfg, audio, send, refit: () => { fitKey = ''; fit(); } }); fit(); }
  audio.start();                                    // OBS / LIVE Studio phát ngay; trình duyệt thường chờ cú bấm đầu tiên
  const unlock = () => { audio.start(); if (audio.running) for (const e of ['pointerdown', 'keydown']) removeEventListener(e, unlock); };
  for (const e of ['pointerdown', 'keydown']) addEventListener(e, unlock);
  window.speechSynthesis?.getVoices();
  connect();
  requestAnimationFrame(frame);
  Object.assign(window, { __game: { S, teams, audio, perf, parts, confetti } });
}
main();
