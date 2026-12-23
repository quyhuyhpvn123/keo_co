// Luật chơi Kéo Co: server là nơi duy nhất quyết định lực, vị trí nút thắt, thắng thua.
// Mọi màn hình (OBS, LIVE Studio, tab debug) nhận cùng một chuỗi sự kiện nên luôn khớp nhau.
//
// Vị trí nút thắt: 0 = sát mép trên (Team 1), 100 = sát mép dưới (Team 2), bắt đầu ở 50.

export const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TIERS = ['small', 'medium', 'big'];
const CALL_SEC = 30;        // còn 30 giây thì AI gọi phe đang yếu (câu voices.hurry)
// Ô trong public/assets/img/avatars.webp; 3, 6, 10, 13 là thú cưng, ai dùng cũng được.
const FACES = { male: [1, 4, 7, 9, 12, 15, 3, 10], female: [0, 2, 5, 8, 11, 14, 6, 13] };

export class TugGame {
  constructor(config, { now = Date.now, random = Math.random } = {}) {
    Object.assign(this, { config, now, random });
    this.users = new Map();
    this.streaks = new Map();
    this.simSeq = 0;
    this.lastRealAt = 0;      // tương tác thật gần nhất
    this.lastGiftAt = now();  // quà thật gần nhất
    this.roundSec = config.game.roundSec || 0;
    this.paused = false;      // không có màn hình nào mở thì đồng hồ đứng
    this.giftTeam = new Map();
    [config.gifts.team1, config.gifts.team2].forEach((g, t) => {
      for (const n of g?.names || []) this.giftTeam.set(plain(n), t);
    });
    this.loadTheme(config.theme in config.themes ? config.theme : Object.keys(config.themes)[0]);
  }

  // -------------------------------------------------------------- chủ đề / ván
  loadTheme(id) {
    this.themeId = id;
    this.theme = this.config.themes[id];
    this.keywords = this.theme.teams.map((t) => [...new Set([t.say, ...(t.keywords || [])].map(plain).filter(Boolean))]);
    this.users.clear();
    this.score = [0, 0];
    this.round = 1;
    this.startRound([0, 0]);
  }

  setTheme(id) {
    if (!Object.hasOwn(this.config.themes, id)) return false;
    this.loadTheme(id);
    return true;
  }

  startRound(force) {
    this.phase = 'playing';
    this.pos = this.config.game.startPos;
    this.vel = 0;
    this.force = [...force];
    this.realForce = [...force];              // phần lực do người thật kéo
    this.pending = [0, 0];
    this.startClock();
    this.slots = this.slots && this.users.size ? this.slots : [[], []];
    this.winner = null;
    for (const u of this.users.values()) { u.power = u.banked || 0; u.banked = 0; }
  }

  resetScore() { this.score = [0, 0]; this.round = 1; this.startRound([0, 0]); }

  // -------------------------------------------------------------- đồng hồ ván
  /** left: số giây còn lại, null = không giới hạn. */
  startClock() { this.left = this.roundSec || null; this.called = this.extra = false; }

  /** Đổi thời gian mỗi ván, ván đang chơi chạy lại đồng hồ theo thời gian mới. */
  setRoundSec(sec) {
    if (!(sec >= 0 && sec <= 3600)) return false;
    this.roundSec = Math.round(sec);
    if (this.phase === 'playing') this.startClock();
    return true;
  }

  /** Sắp hết giờ: câu khuấy động nhường tiếng cho lời gọi "còn 30 giây" và đếm ngược. */
  get closing() { return this.left !== null && this.roundSec >= 2 * CALL_SEC && this.left < CALL_SEC + 5; }

  /** Bảng debug: tua tới lúc chỉ còn sec giây. */
  skipTo(sec) { if (this.phase === 'playing' && this.left !== null && sec > 0) this.left = Math.min(this.left, sec); }

  /** Hết giờ: phe nhiều lực hơn thắng. Bằng nhau thì thêm hiệp phụ, chưa ai kéo thì chạy lại từ đầu. */
  clock(dt, out) {
    if (this.left === null || this.paused) return;
    this.left = Math.max(0, this.left - dt);
    const [a, b] = this.force;
    if (!this.called && this.roundSec >= 2 * CALL_SEC && this.left <= CALL_SEC) {
      this.called = true;
      if (a !== b && this.left > CALL_SEC - 5) out.push({ t: 'say', kind: 'hurry', losing: a < b ? 0 : 1 });
    }
    if (this.left > 0) return;
    if (a !== b) return this.win(a > b ? 0 : 1, out, 'time');
    if (!a) return this.startClock();
    this.left = this.config.game.extraSec || 15;
    if (!this.extra) out.push({ t: 'extra', sec: this.left });
    this.extra = true;
  }

  // -------------------------------------------------------------- người chơi
  team(id) { return this.users.get(id)?.team ?? null; }
  count(team) { let n = 0; for (const u of this.users.values()) if (u.team === team) n++; return n; }
  real(team) { return this.slots[team].filter((id) => id && !this.users.get(id)?.bot).length; }
  bots(team) { return this.slots[team].filter((id) => id && this.users.get(id)?.bot).length; }
  pub(u) { return { id: u.id, name: u.name, avatar: u.avatar, bot: !!u.bot, sx: u.sx, sex: u.sex }; }

  /** Nhân vật dựng sẵn (bot, giả lập): tên, avatar và dáng người khớp nhau và khớp với phe. */
  persona(team, used = new Set()) {
    const any = (l) => l[Math.floor(this.random() * l.length)];
    const cast = this.theme.teams[team].cast, sex = cast === 'male' || cast === 'female' ? cast : any(['male', 'female']);
    const names = this.config.bots.names[sex];
    return { nickname: any(names.filter((n) => !used.has(n))) || any(names), avatar: 'a:' + any(FACES[sex]), sex };
  }

  /** Đưa người chơi vào phe. Đủ chỗ thì lấy ô trống, hết chỗ thì thay bot cũ nhất rồi tới người im lặng lâu nhất. */
  join(user, team, out) {
    const now = this.now();
    let u = this.users.get(user.id);
    if (u) {
      if (user.nickname) u.name = user.nickname;
      if (user.avatar) u.avatar = user.avatar;
      u.at = now;
      if (u.team === team && this.slots[team].includes(u.id)) return u;
      this.free(u, out);
      u.team = team;
    } else {
      u = { id: user.id, name: user.nickname || 'Khách', avatar: user.avatar || '', bot: !!user.bot, team, power: 0, banked: 0, at: now, cmtAt: 0, sex: user.sex, sx: Math.floor(this.random() * 1e6) };
      this.users.set(u.id, u);
    }
    const slots = this.slots[team], max = this.config.game.maxPerTeam;
    let i = -1;
    for (let k = 0; k < max; k++) if (!slots[k]) { i = k; break; }
    if (i < 0) {
      const all = slots.map((id, k) => ({ k, u: this.users.get(id) }));
      const pool = all.filter((x) => x.u?.bot);
      const victim = (pool.length ? pool : all).reduce((a, b) => ((a.u?.at ?? 0) <= (b.u?.at ?? 0) ? a : b));
      i = victim.k;
      if (victim.u) { out.push({ t: 'leave', team, id: victim.u.id, slot: i }); if (victim.u.bot) this.users.delete(victim.u.id); }
    }
    slots[i] = u.id;
    u.slot = i;
    out.push({ t: 'join', team, slot: i, u: this.pub(u) });
    return u;
  }

  free(u, out) {
    const i = this.slots[u.team].indexOf(u.id);
    if (i < 0) return;
    this.slots[u.team][i] = null;
    out.push({ t: 'leave', team: u.team, id: u.id, slot: i });
  }

  remove(id, out) {
    const u = this.users.get(id);
    if (!u) return;
    this.free(u, out);
    this.users.delete(id);
  }

  // -------------------------------------------------------------- lực kéo
  /** Kéo dây. Trong lúc ăn mừng, lực được để dành cho ván sau nên không ai mất quà. */
  pull(u, force, kind, out, extra) {
    const team = u.team;
    u.at = this.now();
    if (!u.bot) this.lastRealAt = this.now();
    const banked = this.phase !== 'playing';
    if (banked) { this.pending[team] += force; u.banked += force; }
    else {
      this.force[team] += force;
      if (!u.bot) this.realForce[team] += force;
      u.power += force;
      const k = this.config.game.spring.kick;
      this.vel += (team === 0 ? -1 : 1) * Math.min(force * k, this.config.game.spring.kickMax);
    }
    out.push({ t: 'pull', kind, team, id: u.id, slot: u.slot, force, name: u.name, avatar: u.avatar, bot: !!u.bot, sx: u.sx, ...extra });
  }

  /** Phe được người thật kéo nhiều hơn trong ván này; null khi bằng nhau hoặc chưa có người thật. */
  realLead() { const [a, b] = this.realForce; return a === b ? null : a > b ? 0 : 1; }

  target(f = this.force) {
    const g = this.config.game;
    const span = (g.winBottom - g.winTop) / 2;
    return clamp(g.startPos + ((f[1] - f[0]) / g.winDiff) * span, 2, 98);
  }

  /** Lò xo giảm chấn kéo nút thắt về vị trí theo tỷ lệ lực. */
  step(dt, out = []) {
    const g = this.config.game, w = 2 * Math.PI * g.spring.hz, target = this.target();
    // Thắng vì chạm vạch thì nút thắt dừng ngay tại vạch. Hết giờ thì nó chạy nốt về phía phe thắng.
    for (let left = Math.min(dt, 0.25); left > 1e-6 && this.winner?.by !== 'line'; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.vel += (w * w * (target - this.pos) - 2 * g.spring.damping * w * this.vel) * h;
      this.pos += this.vel * h;
      if (this.phase !== 'playing') continue;
      if (this.pos <= g.winTop) this.win(0, out);
      else if (this.pos >= g.winBottom) this.win(1, out);
    }
    if (this.phase === 'playing') this.clock(dt, out);
    else if (this.now() >= this.endsAt) {
      this.round++;
      this.startRound(this.pending);
      out.push({ t: 'round', round: this.round, force: this.force });
    }
    return out;
  }

  /** by: 'line' = nút thắt chạm vạch đích, 'time' = hết giờ và đang hơn lực. */
  win(team, out, by = 'line') {
    this.phase = 'ended';
    if (by === 'line') { this.pos = team === 0 ? this.config.game.winTop : this.config.game.winBottom; this.vel = 0; }
    this.score[team]++;
    this.endsAt = this.now() + this.config.game.celebrateSec * 1000;
    // MVP: người thật kéo nhiều nhất bên thắng; không có thì lấy bot.
    const side = [...this.users.values()].filter((u) => u.team === team && u.power > 0).sort((a, b) => b.power - a.power);
    const best = side.find((u) => !u.bot) || side[0] || null;
    this.winner = { team, by, lead: Math.abs(this.force[0] - this.force[1]), mvp: best && { ...this.pub(best), power: best.power }, endsAt: this.endsAt };
    out.push({ t: 'win', ...this.winner, score: [...this.score], sec: this.config.game.celebrateSec });
    out.push({ t: 'say', kind: by === 'time' ? 'winTime' : 'win', team });
  }

  // -------------------------------------------------------------- sự kiện TikTok
  commentTeam(comment) {
    const s = plain(comment);
    if (!s || s.length > 60) return null;
    const words = s.split(' ');
    const one = words.some((w) => /^1+$/.test(w)), two = words.some((w) => /^2+$/.test(w));
    if (one !== two) return one ? 0 : 1;
    if (one && two) return null;
    // Từ khóa dài hơn được ưu tiên: "team con gái" khớp "con gai" trước "gai".
    let best = null, len = 0, tie = false;
    this.keywords.forEach((list, t) => {
      for (const k of list) {
        if (!` ${s} `.includes(` ${k} `)) continue;
        if (k.length > len) { best = t; len = k.length; tie = false; }
        else if (k.length === len && best !== t) tie = true;
      }
    });
    return tie ? null : best;
  }

  tier(coins) {
    const g = this.config.gifts;
    return coins > g.medium.maxCoins ? 2 : coins > g.small.maxCoins ? 1 : 0;
  }

  handle(ev) {
    const out = [];
    if (!ev?.user?.id) return out;
    if (ev.type === 'chat') this.onChat(ev, out);
    else if (ev.type === 'like') this.onLike(ev, out);
    else if (ev.type === 'gift') this.onGift(ev, out);
    return out;
  }

  onChat({ user, comment }, out) {
    const team = this.commentTeam(comment);
    if (team === null) return;
    const now = this.now();
    const old = this.users.get(user.id);
    if (old && old.team === team && now - old.cmtAt < this.config.game.commentCooldownMs) return;
    const u = this.join(user, team, out);
    u.cmtAt = now;
    this.pull(u, this.config.force.comment, 'comment', out);
  }

  onLike({ user }, out) {
    const old = this.users.get(user.id);
    if (!old) return;                    // chưa chọn phe: không biết cộng cho ai
    this.pull(this.join(user, old.team, out), this.config.force.like, 'like', out);
  }

  /** Combo: mỗi gói chỉ tính phần repeatCount tăng thêm, nên không đếm trùng khi gói kết thúc tới. */
  giftDelta(user, gift) {
    if (!gift.streakable) return { delta: gift.repeatCount, streak: { count: 0, coins: 0, shown: -1 } };
    const now = this.now();
    for (const [k, s] of this.streaks) if (now - s.at > 60000) this.streaks.delete(k);
    const key = user.id + '|' + (gift.id || plain(gift.name));
    let s = this.streaks.get(key);
    if (s?.ended) {
      if (gift.repeatEnd && gift.repeatCount === s.count) return { delta: 0, streak: s };
      s = null;
    }
    if (!s || gift.repeatCount < s.count) s = { count: 0, coins: 0, shown: -1 };
    const delta = gift.repeatCount - s.count;
    Object.assign(s, { count: gift.repeatCount, at: now, ended: gift.repeatEnd });
    this.streaks.set(key, s);
    return { delta, streak: s };
  }

  giftSide(user, gift) {
    const mapped = this.giftTeam.get(plain(gift.name)) ?? this.giftTeam.get(plain(gift.id));
    if (mapped !== undefined) return mapped;
    const own = this.team(user.id);
    if (own !== null) return own;
    if (this.config.gifts.noTeam === 'random') return this.random() < 0.5 ? 0 : 1;
    return this.force[0] <= this.force[1] ? 0 : 1;
  }

  onGift({ user, gift }, out) {
    const { delta, streak } = this.giftDelta(user, gift);
    if (delta <= 0) return;
    const g = this.config.gifts;
    const base = this.tier(gift.unitCoins);
    const force = g[TIERS[base]].force * delta;
    streak.coins += gift.unitCoins * delta;
    const tier = g.comboUpgrade ? Math.max(base, this.tier(streak.coins)) : base;
    const u = this.join(user, this.giftSide(user, gift), out);
    this.lastGiftAt = this.now();
    // Hiệu ứng lớn và lời cảm ơn chỉ diễn một lần cho mỗi hạng trong một combo.
    const fresh = tier > streak.shown;
    const kind = tier > 0 && fresh ? TIERS[tier] : tier > 0 ? 'combo' : 'small';
    streak.shown = Math.max(streak.shown, tier);
    this.pull(u, force, kind, out, { gift: { name: gift.name, count: streak.count || gift.repeatCount } });
    if (tier > 0 && fresh) out.push({ t: 'say', kind: TIERS[tier], team: u.team, name: u.name });
  }

  /** Người im lặng quá lâu thì rời sân. */
  sweep(out = []) {
    const limit = this.now() - this.config.game.idleLeaveSec * 1000;
    for (const u of [...this.users.values()]) if (!u.bot && u.at < limit) this.remove(u.id, out);
    return out;
  }

  // -------------------------------------------------------------- bảng debug
  simulate(kind, team) {
    const t = team === 1 ? 1 : 0;
    const user = () => ({ id: 'sim_' + ++this.simSeq, ...this.persona(t) });
    const someone = () => {
      const list = [...this.users.values()].filter((u) => u.id.startsWith('sim_') && u.team === t);
      const u = list[Math.floor(this.random() * list.length)];
      return u ? { id: u.id, nickname: u.name, avatar: u.avatar } : null;
    };
    const comment = (u) => this.handle({ type: 'chat', user: u, comment: String(t + 1) });
    const gift = (coins) => {
      const u = this.random() < 0.6 ? someone() || user() : user();
      const out = [];
      this.join(u, t, out);
      return [...out, ...this.handle({ type: 'gift', user: u, gift: { id: 'sim', name: 'Quà thử ' + coins + ' xu', unitCoins: coins, repeatCount: 1, streakable: false, repeatEnd: true } })];
    };
    switch (kind) {
      case 'comment': return comment(user());
      case 'crowd': return Array.from({ length: 10 }, () => comment(user())).flat();
      case 'like': { const u = someone(); return u ? this.handle({ type: 'like', user: u, likeCount: 15 }) : comment(user()); }
      case 'small': return gift(1);
      case 'medium': return gift(30);
      case 'big': return gift(100);
      default: return [];
    }
  }

  snapshot() {
    const people = this.slots.map((s) => s.map((id, slot) => (id ? { slot, u: this.pub(this.users.get(id)) } : null)).filter(Boolean));
    return {
      themeId: this.themeId, theme: this.theme, phase: this.phase, round: this.round, score: this.score,
      pos: this.pos, left: this.left, force: this.force, count: [this.count(0), this.count(1)], people,
      winner: this.phase === 'ended' ? { ...this.winner, sec: Math.max(0, (this.endsAt - this.now()) / 1000) } : null,
    };
  }
}
