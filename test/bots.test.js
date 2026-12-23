import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../config.js';
import { TugGame } from '../lib/game.js';
import { BotCrew } from '../lib/bots.js';

function make(seed = 7) {
  let t = 1_000_000;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const game = new TugGame({ ...config, theme: 'noel' }, { now: () => t, random });
  const bots = new BotCrew(game, config);
  bots.setEnabled(true);
  const run = (sec, each) => {
    const out = [];
    for (let i = 0; i < sec * 20; i++) { t += 50; game.step(0.05, out); bots.tick(out); each?.(i, out); }
    return out;
  };
  return { game, bots, run };
}
const of = (m, t) => m.filter((x) => x.t === t);

test('phòng vắng 10 phút: dây luôn trong 35–65 (dung sai nảy 2%), có giằng co, ván chỉ kết thúc khi hết giờ', () => {
  for (const seed of [7, 99, 4242]) {
    const { game, run } = make(seed);
    let lo = 100, hi = 0;
    const out = run(600, (i) => { if (i > 400) { lo = Math.min(lo, game.pos); hi = Math.max(hi, game.pos); } });
    assert.ok(lo >= 33 && hi <= 67, `seed ${seed}: ${lo}–${hi}`);
    assert.ok(hi - lo > 12, `seed ${seed}: dây gần như đứng yên ${lo}–${hi}`);
    assert.deepEqual(of(out, 'win').map((m) => m.by), ['time', 'time', 'time']);   // 600 giây ÷ (180 + 5)
    assert.ok(game.bots(0) >= 5 && game.bots(1) >= 5);
  }
});

test('cứ 20–35 giây có một câu đọc khi không có quà, 30 giây cuối nhường tiếng cho đếm ngược, im sau khi có quà thật', () => {
  const { game, run } = make();
  const said = [];
  let seen = 0;
  run(300, (i, out) => { for (; seen < out.length; seen++) if (out[seen].t === 'say') said.push({ at: i / 20, kind: out[seen].kind, left: game.left }); });
  const hype = said.filter((m) => m.kind === 'hype');
  assert.ok(said.slice(1).every((m, i) => m.at - said[i].at <= 36), JSON.stringify(said));
  assert.ok(hype.slice(1).every((m, i) => m.at - hype[i].at >= 19.9), JSON.stringify(hype));
  assert.ok(hype.every((m) => m.left >= 34.9));
  assert.deepEqual(said.filter((m) => m.kind !== 'hype').map((m) => m.kind), ['hurry', 'winTime']);
  game.handle({ type: 'gift', user: { id: 'a', nickname: 'A' }, gift: { id: 'x', name: 'Rose', unitCoins: 1, repeatCount: 1, streakable: false, repeatEnd: true } });
  assert.equal(of(run(19), 'say').length, 0);
});

test('có người thật chơi: lực bot giảm hẳn và người thật quyết định thắng thua', () => {
  const { game, bots, run } = make();
  const quiet = of(run(60), 'pull').filter((m) => m.bot).reduce((s, m) => s + m.force, 0);
  let i = 0;
  const comment = () => { if (i++ % 20 === 0) game.handle({ type: 'chat', user: { id: 'r' + (i % 6), nickname: 'R' }, comment: '1' }); };
  const busyOut = run(60, comment);
  const busy = of(busyOut, 'pull').filter((m) => m.bot).reduce((s, m) => s + m.force, 0);
  assert.ok(busy < quiet * 0.3, `${busy} so với ${quiet}`);
  const out = [...busyOut, ...run(120, comment)];
  assert.equal(of(out, 'win')[0]?.team, 0);
  assert.ok(!of(out, 'win')[0].mvp.bot);
  assert.ok(bots.strength() < 1);
});

test('hết giờ: phe được người thật kéo nhiều hơn thắng, dù trước đó bot kéo cho phe nào', () => {
  for (let seed = 1; seed <= 60; seed++) for (const team of [0, 1]) {
    const { game, run } = make(seed * 977 + team);
    run(20 + seed);
    ['a', 'b', 'c'].forEach((id) => game.handle({ type: 'chat', user: { id, nickname: id }, comment: String(team + 1) }));
    game.handle({ type: 'chat', user: { id: 'd', nickname: 'd' }, comment: String(2 - team) });
    const [w] = of(run(170), 'win');
    assert.deepEqual([w.team, w.by, w.mvp.bot], [team, 'time', false], `seed ${seed}, phe ${team}`);
  }
});

test('tắt bot: mọi bot rời sân và không kéo nữa', () => {
  const { game, bots, run } = make();
  run(30);
  const out = bots.setEnabled(false);
  assert.ok(of(out, 'leave').length > 5);
  assert.equal(game.users.size, 0);
  assert.equal(of(run(30), 'pull').length, 0);
});
