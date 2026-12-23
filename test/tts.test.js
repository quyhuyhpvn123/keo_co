import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import config from '../config.js';
import { TtsService, speakableName } from '../ttsService.js';
import { buildLine, fixedLines } from '../lib/lines.js';

const V = 'vi-VN-HoaiMyNeural', B = config.tts.backup[V];
const cfg = { ...config.tts, voice: V, hedgeMs: 30, timeoutMs: 250 };
const wait = (ms, v) => new Promise((r) => setTimeout(r, ms, v));

test('giọng chính im lặng: giọng dự phòng đọc thay, câu sau gửi cả hai cùng lúc', async () => {
  const calls = [], t0 = Date.now();
  const synth = async (text, v) => { calls.push([text, v, Date.now() - t0]); if (v === V) { await wait(50); throw Error('1006'); } return wait(60, Buffer.from('duphong')); };
  const tts = new TtsService(cfg, { synth });
  assert.equal(String(await tts.speak('a')), 'duphong');
  assert.deepEqual(calls.slice(0, 2).map((c) => c[1]), [V, B]);
  assert.ok(calls[1][2] >= 25, 'giọng dự phòng phải chờ hedgeMs');
  await wait(60);
  assert.ok(tts.shaky);
  const at = Date.now() - t0; calls.length = 0;
  await tts.speak('b');
  assert.ok(calls[1][1] === B && calls[1][2] - at < 20, 'giọng chính đang chập chờn: gửi ngay cả hai');
});

test('giọng chính chạy tốt: không gọi giọng dự phòng', async () => {
  const calls = [];
  const tts = new TtsService(cfg, { synth: (_, v) => { calls.push(v); return wait(5, Buffer.from('ok')); } });
  await tts.speak('a'); await wait(50);
  assert.deepEqual(calls, [V]);
});

test('mọi giọng đều lỗi hoặc hết giờ: trả null để trình duyệt tự đọc', async () => {
  let n = 0;
  const bad = new TtsService(cfg, { synth: async () => { n++; throw Error('1006'); } });
  assert.equal(await bad.speak('a'), null);
  assert.equal(n, 4); assert.equal(bad.stats.lastError, '1006');
  const t0 = Date.now();
  assert.equal(await new TtsService(cfg, { synth: () => wait(5000).then(() => null) }).speak('a'), null);
  assert.ok(Date.now() - t0 < 700);
});

test('tạo sẵn: chỉ lưu đĩa bản giọng chính, bản dự phòng giữ tạm rồi được thay', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keoco-tts-'));
  let down = true, n = 0;
  const synth = async (t, v) => { n++; if (v === V && down) throw Error('1006'); return Buffer.from(v + t); };
  const tts = new TtsService(cfg, { cacheDir: dir, synth });
  assert.deepEqual(await tts.warm(['a', 'b'], 1), { main: 0, spare: 2 });
  assert.equal(fs.readdirSync(dir).length, 0);
  assert.equal(String(await tts.speak('a')), B + 'a');
  down = false;
  assert.deepEqual(await tts.warm(['a', 'b'], 1), { main: 2, spare: 0 });
  assert.equal(String(await tts.speak('a')), V + 'a');
  assert.equal(fs.readdirSync(dir).length, 2);
  n = 0;
  await Promise.all([tts.speak('Tên khách'), tts.speak('Tên khách')]);
  assert.equal(n, 1); assert.equal(fs.readdirSync(dir).length, 2);
  assert.equal(String(await new TtsService(cfg, { cacheDir: dir, synth }).speak('b')), V + 'b');
  fs.rmSync(dir, { recursive: true });
});

test('câu thoại đúng mẫu, tên được làm sạch', () => {
  const noel = config.themes.noel;
  assert.equal(speakableName('🔥Bé_Na🔥 <3'), 'Bé Na 3');
  assert.equal(speakableName('❤️❤️'), 'bạn');
  assert.equal(buildLine(config.voices, noel, { kind: 'medium', team: 1, name: 'Tú' }).text, 'Cảm ơn Tú đã tung chiêu cuối tiếp sức cho Team FA!');
  assert.equal(buildLine(config.voices, noel, { kind: 'hype', line: config.voices.hypeLosing[0], losing: 1 }).text, 'Team FA đang bị áp đảo rồi, anh em comment số hai cứu ngay!');
  assert.equal(buildLine(config.voices, noel, { kind: 'hurry', losing: 1 }).text, 'Chỉ còn ba mươi giây! Team FA đang yếu thế, comment số hai cứu ngay!');
  assert.equal(buildLine(config.voices, noel, { kind: 'winTime', team: 0 }).text, 'Hết giờ! Team Có Người Yêu đã giành chiến thắng! Chuẩn bị bước vào ván mới!');
  assert.ok(buildLine(config.voices, noel, { kind: 'big', team: 0, name: 'x' }).pri > buildLine(config.voices, noel, { kind: 'win', team: 0 }).pri);
  for (const t of Object.values(config.themes)) for (const l of fixedLines(config.voices, t)) assert.doesNotMatch(l, /[{}]|undefined/);
});
