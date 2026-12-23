// Hàng đợi giọng nói: mỗi lúc chỉ một câu, giữ tối đa 5 câu gần nhất.
// Quà lớn (pri 3) ngắt ngay câu đang đọc nếu câu đó kém quan trọng hơn; câu chờ quá hạn (ttl) thì bỏ.
// play(item) trả về { done: Promise, stop() }.

export class VoiceQueue {
  constructor({ play, max = 5, now = () => performance.now(), onChange = () => {} }) {
    Object.assign(this, { play, max, now, onChange });
    this.list = []; this.current = null; this.token = 0;
  }

  get speaking() { return !!this.current; }

  push(item) {
    const it = { ...item, at: this.now() };
    if (it.pri >= 3 && this.current && this.current.item.pri < 3) {
      this.list.unshift(it);
      this.trim();
      this.interrupt();
      return;
    }
    let i = this.list.length;
    while (i > 0 && this.list[i - 1].pri < it.pri) i--;
    this.list.splice(i, 0, it);
    this.trim();
    if (!this.current) this.next();
  }

  /** Quá 5 câu: bỏ câu ít quan trọng nhất, cùng mức thì bỏ câu cũ nhất. */
  trim() {
    while (this.list.length > this.max) {
      let k = 0;
      this.list.forEach((x, i) => { if (x.pri < this.list[k].pri) k = i; });
      this.list.splice(k, 1);
    }
  }

  interrupt() {
    const cur = this.current;
    this.token++;
    this.current = null;
    try { cur?.handle?.stop(); } catch { /* đã dừng */ }
    this.next();
  }

  next() {
    if (this.current) return;
    let item;
    do { item = this.list.shift(); } while (item && this.now() - item.at > (item.ttl || 15000));
    if (!item) { this.onChange(null); return; }
    const token = ++this.token;
    const cur = (this.current = { item, handle: null });
    this.onChange(item);
    const finish = () => { if (token === this.token) { this.current = null; this.next(); } };
    try { cur.handle = this.play(item); Promise.resolve(cur.handle?.done).then(finish, finish); }
    catch { Promise.resolve().then(finish); }
  }

  clear() { this.list = []; if (this.current) this.interrupt(); }
}
