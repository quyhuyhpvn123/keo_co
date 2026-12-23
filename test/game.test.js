import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../config.js';
import { TugGame, plain } from '../lib/game.js';

function make(over = {}) {
  let t = 1_000_000, seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const game = new TugGame({ ...config, theme: 'noel', ...over }, { now: () => t, random });
  const run = (sec) => { const out = []; for (let i = 0; i < sec * 20; i++) { t += 50; game.step(0.05, out); } return out; };
  return { game, run, skip: (ms) => { t += ms; } };
}
const user = (id) => ({ id, nickname: 'N' + id, avatar: '' });
const chat = (id, comment) => ({ type: 'chat', user: user(id), comment });
const gift = (id, name, coins, count = 1, extra = {}) => ({ type: 'gift', user: user(id), gift: { id: name, name, unitCoins: coins, repeatCount: count, streakable: false, repeatEnd: true, ...extra } });
const of = (msgs, t) => msgs.filter((m) => m.t === t);

test('comment 1 / 2 và từ khóa chọn đúng phe', () => {
  const { game } = make();
  for (const [c, t] of [['1', 0], ['2', 1], ['111', 0], ['2 2 2', 1], ['kéo 1 nào', 0], ['Team FA', 1], ['có người yêu nha', 0], ['12', null], ['1 hay 2', null], ['hello', null], ['', null], ['10', null]])
    assert.equal(game.commentTeam(c), t, c);
  game.setTheme('bacnam');
  assert.equal(game.commentTeam('Miền Nam vô địch'), 1);
  assert.equal(game.commentTeam('hà nội'), 0);
  assert.equal(plain('Đà Nẵng!!'), 'da nang');
});

test('mọi chủ đề: từ khóa hai phe không trùng nhau', () => {
  for (const id of Object.keys(config.themes)) {
    const { game } = make({ theme: id });
    const [a, b] = game.keywords;
    assert.deepEqual(a.filter((k) => b.includes(k)), [], id);
    assert.equal(game.commentTeam(config.themes[id].teams[0].name), 0, id);
    assert.equal(game.commentTeam(config.themes[id].teams[1].name), 1, id);
  }
});

test('comment +5, thả tim +2 chỉ khi đã chọn phe', () => {
  const { game } = make();
  assert.deepEqual(game.handle({ type: 'like', user: user('a'), likeCount: 5 }), []);
  game.handle(chat('a', '1'));
  assert.deepEqual(game.force, [5, 0]);
  game.handle({ type: 'like', user: user('a'), likeCount: 5 });
  assert.deepEqual(game.force, [7, 0]);
});

test('quà: lực theo hạng, quà riêng của phe, phe đang yếu, câu cảm ơn', () => {
  const { game } = make();
  let out = game.handle(gift('a', 'Rose', 1));
  assert.deepEqual(game.force, [30, 0]);
  assert.equal(of(out, 'say').length, 0);
  out = game.handle(gift('b', 'TikTok', 1));
  assert.deepEqual(game.force, [30, 30]);
  game.handle(chat('c', '2'));
  out = game.handle(gift('c', 'Mũ lạ', 30));
  assert.equal(game.force[1], 30 + 5 + 120);
  assert.deepEqual(of(out, 'say').map((m) => [m.kind, m.team]), [['medium', 1]]);
  out = game.handle(gift('d', 'Sư tử', 500));             // chưa chọn phe: cứu phe yếu (Team 1)
  assert.equal(game.force[0], 30 + 350);
  assert.equal(of(out, 'pull')[0].kind, 'big');
  assert.equal(of(out, 'say')[0].kind, 'big');
});

test('combo: đếm phần tăng thêm, không tính lại gói kết thúc, nâng hạng một lần', () => {
  const { game } = make();
  const s = { streakable: true, repeatEnd: false };
  const says = [];
  for (const n of [1, 3, 9, 12, 15]) says.push(...of(game.handle(gift('a', 'Rose', 1, n, s)), 'say'));
  game.handle(gift('a', 'Rose', 1, 15, { streakable: true, repeatEnd: true }));
  game.handle(gift('a', 'Rose', 1, 15, { streakable: true, repeatEnd: true }));
  assert.equal(game.force[0], 15 * 30);
  assert.deepEqual(says.map((x) => x.kind), ['medium']);
  game.handle(gift('a', 'Rose', 1, 1, s));                  // combo mới
  assert.equal(game.force[0], 16 * 30);
});

test('mỗi phe tối đa 25 nhân vật, người mới thay người im lặng lâu nhất', () => {
  const { game, skip } = make();
  for (let i = 0; i < 25; i++) { game.handle(chat('u' + i, '1')); skip(1000); }
  const out = game.handle(chat('moi', '1'));
  assert.deepEqual(of(out, 'leave').map((m) => m.id), ['u0']);
  assert.equal(game.slots[0].length, 25);
  assert.equal(game.count(0), 26);                          // u0 vẫn thuộc phe, thả tim là quay lại
  game.handle({ type: 'like', user: user('u0'), likeCount: 1 });
  assert.ok(game.slots[0].includes('u0'));
});

test('đổi phe: rời ô cũ, sang ô mới, không đứng hai nơi', () => {
  const { game, skip } = make();
  game.handle(chat('a', '1')); skip(1000); game.handle(chat('a', '2'));
  assert.ok(!game.slots[0].includes('a') && game.slots[1].includes('a'));
  assert.deepEqual(game.force, [5, 5]);
});

test('dây: một quà lớn từ giữa sân chưa thắng ngay, thêm một quà vừa thì thắng', () => {
  const { game, run } = make();
  game.handle(gift('a', 'Rose Lớn', 100));
  assert.equal(of(run(4), 'win').length, 0);
  assert.ok(game.pos < 23 && game.pos > 15, String(game.pos));
  game.handle(gift('a', 'Rose Vừa', 30));
  assert.equal(of(run(4), 'win')[0].team, 0);
});

test('thắng: cộng tỷ số, MVP là người kéo nhiều nhất bên thắng, tự sang ván mới', () => {
  const { game, run } = make();
  game.handle(chat('nho', '2'));
  game.handle(gift('dai', 'TikTok', 1, 14));
  const out = run(5);
  const [w] = of(out, 'win');
  assert.equal(w.team, 1); assert.equal(w.mvp.id, 'dai'); assert.equal(w.mvp.power, 420);
  assert.deepEqual(w.score, [0, 1]);
  assert.equal(of(out, 'say')[0].kind, 'win');
  // Quà tặng lúc đang ăn mừng được để dành cho ván sau
  if (game.phase === 'ended') game.handle(gift('x', 'Rose', 1));
  const later = run(6);
  assert.equal(of([...out, ...later], 'round').length, 1);
  assert.equal(game.phase, 'playing'); assert.equal(game.round, 2);
  assert.deepEqual(game.force, [30, 0]);
  assert.equal(game.users.get('x').power, 30);
});

const timed = (roundSec) => make({ game: { ...config.game, roundSec, extraSec: 15 } });

test('hết giờ: phe nhiều lực hơn thắng dù chưa chạm vạch, ván mới chạy lại đồng hồ', () => {
  const { game, run } = timed(60);
  assert.equal(game.left, 60);
  game.handle(chat('a', '1')); game.handle(chat('b', '2')); game.handle(gift('b', 'TikTok', 1));
  assert.equal(of(run(59), 'win').length, 0);
  const out = run(2), [w] = of(out, 'win');
  assert.deepEqual([w.team, w.by, w.lead, w.mvp.id, w.score], [1, 'time', 30, 'b', [0, 1]]);
  assert.deepEqual(of(out, 'say').map((m) => [m.kind, m.team]), [['winTime', 1]]);
  assert.ok(game.pos > 50 && game.pos < 60, String(game.pos));
  assert.equal(of(run(6), 'round').length, 1);
  assert.ok(game.phase === 'playing' && game.left > 57 && game.left <= 60, String(game.left));
});

test('quà phút chót: tính theo lực, nút thắt chạy nốt về phía phe thắng', () => {
  const { game, run } = timed(60);
  game.handle(gift('a', 'Rose', 1)); run(59.5);
  assert.ok(game.pos < 50);
  game.handle(chat('b', '2')); game.handle(gift('b', 'Mũ', 30));
  assert.deepEqual(of(run(1), 'win').map((m) => [m.team, m.by, m.lead]), [[1, 'time', 95]]);
  run(3);
  assert.ok(game.phase === 'ended' && game.pos > 55, String(game.pos));
});

test('chạm vạch trước khi hết giờ thì thắng ngay', () => {
  const { game, run } = timed(60);
  game.handle(gift('a', 'Rose', 1, 14));
  assert.deepEqual(of(run(10), 'win').map((m) => [m.team, m.by]), [[0, 'line']]);
  assert.ok(game.left > 45);
});

test('hết giờ mà bằng lực: thêm hiệp phụ, báo một lần; chưa ai kéo thì đồng hồ chạy lại', () => {
  const { game, run } = timed(60);
  assert.deepEqual(run(61), []);
  assert.ok(game.left > 58, String(game.left));
  game.handle(chat('a', '1')); game.handle(chat('b', '2'));
  const out = run(80);                                      // hết giờ, rồi hết cả hiệp phụ mà vẫn hòa
  assert.deepEqual(of(out, 'extra').map((m) => m.sec), [15]);
  assert.ok(of(out, 'win').length === 0 && game.phase === 'playing');
  game.handle({ type: 'like', user: user('a'), likeCount: 1 });
  assert.deepEqual(of(run(16), 'win').map((m) => [m.team, m.by]), [[0, 'time']]);
});

test('không giới hạn giờ: chỉ thắng khi chạm vạch; đổi giờ giữa ván thì đồng hồ chạy lại', () => {
  const { game, run } = timed(0);
  game.handle(chat('a', '1'));
  assert.equal(of(run(900), 'win').length, 0);
  assert.equal(game.left, null);
  for (const bad of [NaN, -5, 99999]) assert.equal(game.setRoundSec(bad), false);
  assert.ok(game.setRoundSec(120) && game.left === 120);
  game.skipTo(10);
  assert.deepEqual(of(run(11), 'win').map((m) => m.by), ['time']);
});

test('không có màn hình nào mở thì đồng hồ đứng, mở lại thì chạy tiếp', () => {
  const { game, run } = timed(60);
  game.paused = true; run(100);
  assert.equal(game.left, 60);
  game.paused = false; run(10);
  assert.ok(Math.abs(game.left - 50) < 0.1);
});

test('còn 30 giây: gọi phe đang yếu đúng một lần, tua thẳng tới 10 giây cuối thì không đọc', () => {
  const a = timed(60);
  a.game.handle(chat('a', '1'));
  assert.deepEqual(of(a.run(59), 'say').map((m) => [m.kind, m.losing]), [['hurry', 1]]);
  const b = timed(60);
  b.game.handle(chat('a', '1')); b.game.skipTo(10);
  assert.equal(of(b.run(5), 'say').length, 0);
});

test('người im lặng quá lâu rời sân', () => {
  const { game, skip } = make();
  game.handle(chat('a', '1')); skip(601_000);
  assert.equal(of(game.sweep(), 'leave').length, 1);
  assert.equal(game.count(0), 0);
});

test('chủ đề Trai – Gái: nhân vật dựng sẵn khớp với phe', () => {
  const { game } = make({ theme: 'traigai' });
  for (let i = 0; i < 40; i++) { assert.equal(game.persona(0).sex, 'male'); assert.equal(game.persona(1).sex, 'female'); }
  game.simulate('crowd', 1);
  assert.ok(game.slots[1].every((id) => config.bots.names.female.includes(game.users.get(id).name)));
});
