import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ROPE_X, sideOf, spot, grip } from '../public/formation.js';

const { hands } = JSON.parse(fs.readFileSync(new URL('../public/assets/img/people.json', import.meta.url), 'utf8'));
/** n người vào lần lượt các ô 0, 1, 2… như server xếp. */
function lineUp(team, n, knotY = 960, rival = n) {
  const left = Math.ceil(n / 2), right = Math.floor(n / 2);
  return Array.from({ length: n }, (_, slot) => {
    const side = sideOf(slot);
    return { slot, side, ...spot({ team, side, rank: slot >> 1, left, right, rival, knotY }) };
  });
}

test('mọi người của cả hai phe nắm đúng một sợi dây, dù đang ngả, gồng hay dây đang rung', () => {
  const ropeX = (y) => ROPE_X + Math.sin(y * 0.011) * 11;
  for (const team of [0, 1]) for (const n of [1, 2, 7, 8, 16, 25]) for (const p of lineUp(team, n)) for (const hand of hands[team ? 'back' : 'front']) {
    const pose = { side: p.side, y: p.y, k: p.size / 300, sx: 1.05, sy: 0.92, rot: p.side * 0.11, hand };
    const g = grip({ ...pose, ropeX });
    const hx = -p.side * hand.x * pose.k * pose.sx, hy = -hand.y * pose.k * pose.sy;
    const handX = g.x + hx * Math.cos(pose.rot) - hy * Math.sin(pose.rot);
    assert.ok(Math.abs(handX - ropeX(g.handY)) < 0.01);
    assert.ok(Math.sign(g.x - ROPE_X) === p.side && Math.abs(g.x - ROPE_X) < 95, 'phải đứng sát dây, đúng bên của mình');
  }
});

test('đứng so le trái phải, người vào trước gần nút thắt hơn, không ai trùng chỗ', () => {
  for (const team of [0, 1]) for (let n = 2; n <= 25; n++) {
    const l = lineUp(team, n);
    for (let i = 1; i < n; i++) {
      assert.equal(l[i].side, -l[i - 1].side);
      assert.ok((team ? 1 : -1) * (l[i].y - l[i - 1].y) > 14, `phe ${team}, ${n} người: ${l[i - 1].y} → ${l[i].y}`);
    }
  }
});

test('không ai bị HUD che đầu hay rơi khỏi màn hình, ở mọi vị trí nút thắt', () => {
  for (const team of [0, 1]) for (const n of [1, 3, 8, 14, 25]) for (let pos = 15; pos <= 85; pos += 5) for (const p of lineUp(team, n, pos * 19.2)) {
    assert.ok(p.y - p.tagY - p.r >= 270, `phe ${team}, ${n} người, nút ${pos}%: ảnh đại diện chui dưới HUD (${p.y - p.tagY - p.r})`);
    assert.ok(p.y <= 1823, `phe ${team}: chân ở ${p.y}`);
    assert.ok(p.size >= 100 && p.size <= 230);
  }
});

test('ảnh đại diện cùng bên không che nhau quá 1/4, thanh tên không đè lên nhau', () => {
  for (const team of [0, 1]) for (let n = 3; n <= 25; n++) {
    const l = lineUp(team, n).filter((p) => p.side === -1);
    for (let i = 1; i < l.length; i++) {
      const gap = Math.abs((l[i].y - l[i].tagY) - (l[i - 1].y - l[i - 1].tagY));
      assert.ok(gap > l[i].r * 2 * 0.75, `phe ${team}, ${n} người: cách ${gap.toFixed(0)}, ảnh ${(l[i].r * 2).toFixed(0)}`);
      assert.ok(gap > l[i].font * 1.3, `phe ${team}, ${n} người: tên đè nhau`);
    }
  }
});

test('phe thua bị kéo qua vạch giữa sân, hai phe không dẫm lên nhau', () => {
  assert.ok(lineUp(0, 8, 1632)[0].y > 1040, 'phe trên thua phải bị kéo xuống quá giữa sân');
  assert.ok(lineUp(1, 8, 288)[0].y < lineUp(1, 8, 960)[0].y - 150, 'phe dưới thua phải bị kéo lên');
  for (const n of [1, 4, 8, 16, 25]) for (let pos = 15; pos <= 85; pos += 5) {
    const a = lineUp(0, n, pos * 19.2)[0], b = lineUp(1, n, pos * 19.2)[0];
    assert.ok(b.y - b.size * 1.05 > a.y - 25, `${n} người, nút ${pos}%: chân phe trên ${a.y.toFixed(0)}, đầu phe dưới ${(b.y - b.size).toFixed(0)}`);
  }
});
