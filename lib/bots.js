// Bot mồi: giữ sợi dây luôn giằng co khi phòng vắng.
// Bot chỉ kéo khi lực mới vẫn nằm trong khoảng config.bots.band, nên bot không bao giờ tự kéo qua vạch đích.
// Phòng vắng thì ván kết thúc khi hết giờ. Có người thật thì cuối ván bot ngả theo phe được người thật kéo nhiều hơn.
const FINAL_SEC = 20;

export class BotCrew {
  constructor(game, config) {
    Object.assign(this, { game, cfg: config.bots, tts: config.tts, voices: config.voices, enabled: config.bots.enabled });
    this.seq = 0; this.nextPull = 0; this.nextJoin = 0; this.goal = 44; this.goalUntil = 0; this.lastHype = '';
    this.scheduleHype();
  }

  rnd(a, b) { return a + this.game.random() * (b - a); }
  pick(list) { return list[Math.floor(this.game.random() * list.length)]; }

  /** 0.2 khi có người thật đang chơi, tăng dần tới 1 sau vài giây vắng. */
  strength() {
    const idle = (this.game.now() - this.game.lastRealAt) / 1000 - this.cfg.idleSec;
    if (idle < 0) return this.cfg.whenReal;
    return Math.min(1, 0.45 + idle / 8);
  }

  setEnabled(on, out = []) {
    this.enabled = !!on;
    if (!this.enabled) for (const u of [...this.game.users.values()]) if (u.bot) this.game.remove(u.id, out);
    this.scheduleHype();
    return out;
  }

  tick(out = []) {
    const g = this.game, now = g.now();
    if (!this.enabled || g.phase !== 'playing') return out;
    this.crew(now, out);
    if (now >= this.nextPull) this.pull(now, out);
    this.hype(now, out);
    return out;
  }

  /** Thêm / bớt bot để mỗi phe có khoảng perTeam nhân vật, người thật vào thì bot nhường chỗ. */
  crew(now, out) {
    if (now < this.nextJoin) return;
    this.nextJoin = now + this.rnd(500, 1300);
    const g = this.game;
    const want = [0, 1].map((t) => Math.max(0, this.cfg.perTeam - g.real(t)));
    const have = [g.bots(0), g.bots(1)];
    const over = [0, 1].find((t) => have[t] > want[t]);
    if (over !== undefined) return this.leave(over, out);
    const open = [0, 1].filter((t) => have[t] < want[t]);
    if (!open.length) { if (g.random() < 0.04) this.leave(this.pick([0, 1]), out); return; }
    const t = open.length === 2 && have[0] !== have[1] ? (have[0] < have[1] ? 0 : 1) : this.pick(open);
    const used = new Set([...g.users.values()].filter((u) => u.bot).map((u) => u.name));
    const u = g.join({ id: 'bot_' + ++this.seq, ...g.persona(t, used), bot: true }, t, out);
    this.tryPull(u, 5, out);
  }

  leave(team, out) {
    const g = this.game;
    const id = g.slots[team].find((x) => x && g.users.get(x)?.bot);
    if (id) g.remove(id, out);
  }

  pull(now, out) {
    const g = this.game, [lo, hi] = this.cfg.band;
    const lead = g.left !== null && g.left < FINAL_SEC ? g.realLead() : null;
    const behind = lead !== null && (lead ? g.target() < 53 : g.target() > 47);
    const k = behind ? 1 : this.strength();
    this.nextPull = now + this.rnd(...this.cfg.everyMs) / k;
    if (lead !== null) { this.goal = lead ? 57 : 43; this.goalUntil = now; }
    else if (now > this.goalUntil || Math.abs(g.target() - this.goal) < 2) {
      // Đổi hướng qua lại giữa nửa trên và nửa dưới để dây lúc nào cũng đang chuyển động.
      this.goal = this.goal < 50 ? this.rnd(53, hi - 2) : this.rnd(lo + 2, 47);
      this.goalUntil = now + this.rnd(9000, 18000);
    }
    const toward = g.target() > this.goal ? 0 : 1;
    const team = g.random() < 0.8 ? toward : 1 - toward;
    const crew = g.slots[team].filter((id) => id && g.users.get(id)?.bot);
    if (!crew.length) return;
    this.tryPull(g.users.get(this.pick(crew)), Math.max(1, Math.round(this.rnd(...this.cfg.force) * k)), out);
  }

  tryPull(u, force, out) {
    const f = [...this.game.force], [lo, hi] = this.cfg.band;
    f[u.team] += force;
    const before = this.game.target(), after = this.game.target(f);
    const mid = (lo + hi) / 2;
    if ((after < lo || after > hi) && Math.abs(after - mid) > Math.abs(before - mid)) return;
    this.game.pull(u, force, 'bot', out);
  }

  // ------------------------------------------------------------ câu khuấy động
  scheduleHype() { const [a, b] = this.tts.hypeEverySec; this.hypeAt = this.game.now() + this.rnd(a, b) * 1000; }

  hype(now, out) {
    const [min] = this.tts.hypeEverySec;
    if (this.game.closing) { this.hypeAt = Math.max(this.hypeAt, now + min * 1000); return; }
    if (now - this.game.lastGiftAt < min * 1000) { if (this.hypeAt < this.game.lastGiftAt + min * 1000) this.scheduleHype(); return; }
    if (now < this.hypeAt) return;
    this.scheduleHype();
    const d = this.game.pos - 50;
    const pool = Math.abs(d) > 5 ? [...this.voices.hypeLosing, ...this.voices.hypeAny] : this.voices.hypeAny;
    const line = this.pick(pool.filter((l) => l !== this.lastHype)) || pool[0];
    this.lastHype = line;
    out.push({ t: 'say', kind: 'hype', line, losing: d > 0 ? 0 : 1 });
  }
}
