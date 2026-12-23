import test from 'node:test';
import assert from 'node:assert/strict';
import { VoiceQueue } from '../public/voice-queue.js';

function make() {
  let t = 0, active = 0, maxActive = 0;
  const log = [], ends = [];
  const q = new VoiceQueue({
    now: () => t,
    play: (it) => {
      log.push(it.text); active++; maxActive = Math.max(maxActive, active);
      let end; const done = new Promise((r) => { end = r; }); let over = false;
      const fin = () => { if (!over) { over = true; active--; end(); } };
      ends.push(fin);
      return { done, stop: () => { log.push('ngắt ' + it.text); fin(); } };
    },
  });
  const finish = async () => { ends.at(-1)(); await new Promise((r) => setImmediate(r)); };
  return { q, log, finish, skip: (ms) => { t += ms; }, max: () => maxActive };
}
const it = (text, pri = 1, ttl = 60000) => ({ text, pri, ttl });

test('đọc lần lượt, không bao giờ chồng tiếng', async () => {
  const { q, log, finish, max } = make();
  ['a', 'b', 'c'].forEach((x) => q.push(it(x)));
  assert.deepEqual(log, ['a']);
  await finish(); await finish(); await finish();
  assert.deepEqual(log, ['a', 'b', 'c']); assert.equal(max(), 1); assert.equal(q.speaking, false);
});

test('quà lớn ngắt câu đang đọc, nhưng không ngắt quà lớn khác', async () => {
  const { q, log, finish, max } = make();
  q.push(it('a')); q.push(it('b')); q.push(it('LON1', 3)); q.push(it('LON2', 3));
  assert.deepEqual(log, ['a', 'ngắt a', 'LON1']);
  await finish(); await finish();
  assert.deepEqual(log.slice(2), ['LON1', 'LON2', 'b']); assert.equal(max(), 1);
});

test('giữ tối đa 5 câu gần nhất, bỏ câu kém quan trọng và cũ trước', () => {
  const { q } = make();
  q.push(it('dang doc'));
  q.push(it('hype', 0));
  for (let i = 1; i <= 6; i++) q.push(it('q' + i));
  q.push(it('thang', 2));
  assert.deepEqual(q.list.map((x) => x.text), ['thang', 'q3', 'q4', 'q5', 'q6']);
});

test('câu chờ quá lâu thì bỏ', async () => {
  const { q, log, finish, skip } = make();
  q.push(it('a')); q.push(it('cu', 1, 1000)); q.push(it('moi', 1, 9000));
  skip(5000); await finish();
  assert.deepEqual(log, ['a', 'moi']);
});
