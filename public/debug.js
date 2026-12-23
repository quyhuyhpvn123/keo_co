// Bảng điều khiển / Test Mode, chỉ nạp khi mở ?debug=true. Phím D để thu gọn.
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

export class DebugPanel {
  constructor({ cfg, audio, send, refit }) {
    Object.assign(this, { cfg, audio, send, refit, live: 0, manual: null, s: {} });
    const box = (this.box = document.querySelector('#debug'));
    const col = (c, t) => `<div class="${c}"><p data-team="${t}"></p>
      <button data-sim="comment" data-t="${t}">💬 Comment ${t + 1}</button>
      <button data-sim="crowd" data-t="${t}">👥 +10 người</button>
      <button data-sim="like" data-t="${t}">❤️ Thả tim</button>
      <button data-sim="small" data-t="${t}">🌹 Quà nhỏ</button>
      <button data-sim="medium" data-t="${t}">⚡ Quà vừa</button>
      <button data-sim="big" data-t="${t}">🦁 Quà lớn</button></div>`;
    const times = [...new Set([60, 120, 180, 300, 600, cfg.game.roundSec || 180])].sort((a, b) => a - b);
    box.innerHTML = `
      <div class="top"><b>Bảng điều khiển</b><button id="dMin" style="width:36px" title="Thu gọn (D)">⇔</button></div>
      <div class="st"><i id="iWs"></i>Server<span id="tWs">…</span></div>
      <div class="st"><i id="iTf"></i>TikFinity<span id="tTf">…</span></div>
      <div class="st"><i id="iTt"></i>TikTok LIVE<span id="tTt">…</span></div>
      <h3>Giả lập người xem</h3><div class="cols">${col('a', 0)}${col('b', 1)}</div>
      <h3>Đồng hồ ván</h3>
      <div class="row"><select id="sTime">${times.map((s) => `<option value="${s}">${s % 60 ? `${s} giây` : `${s / 60} phút`} mỗi ván</option>`).join('')}<option value="0">Không giới hạn</option></select><button id="bLast">⏩ Còn 10 giây</button></div>
      <h3>Bot và âm thanh</h3>
      <div class="row"><button id="bBots"></button><button id="bMusic"></button></div>
      <div class="row"><button id="bVoice"></button><button id="bSound"></button></div>
      <small id="tSound"></small>
      <h3>Giọng đọc AI</h3>
      <div class="row"><select id="sVoice"><option value="vi-VN-HoaiMyNeural">Hoài My (nữ)</option><option value="vi-VN-NamMinhNeural">Nam Minh (nam)</option></select><button id="bTest">🔊 Test giọng</button></div>
      <small id="tVoice">Chưa đọc câu nào.</small>
      <h3>Chủ đề</h3><div class="themes">${cfg.themes.map((t) => `<button data-theme="${t.id}"></button>`).join('')}</div>
      <h3>Kết nối TikTok LIVE</h3>
      <div class="row"><input id="iUser" placeholder="username TikTok" autocomplete="off" spellcheck="false"></div>
      <div class="row"><button id="bOn">Kết nối</button><button id="bOff">Ngắt</button><button id="bTf">↻ TikFinity</button></div>
      <h3>Khác</h3><div class="row"><button id="bReset">Xóa tỷ số</button><button id="bOpen">Mở màn LIVE</button></div>
      <small id="tFps"></small>`;
    cfg.themes.forEach((t) => { box.querySelector(`[data-theme="${t.id}"]`).textContent = t.label; });
    box.hidden = false;
    const id = (x) => box.querySelector('#' + x), click = (x, f) => id(x).addEventListener('click', f);
    this.id = id;
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b?.dataset.sim) send({ action: 'simulate', kind: b.dataset.sim, team: +b.dataset.t });
      if (b?.dataset.theme) send({ action: 'theme', id: b.dataset.theme });
    });
    const min = () => { box.classList.toggle('min'); refit(); };
    click('dMin', min);
    addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'd' && !/INPUT|SELECT/.test(e.target.tagName)) min(); });
    click('bBots', () => send({ action: 'bots', on: !this.s.bots }));
    click('bMusic', () => send({ action: 'music', on: !this.s.music }));
    click('bVoice', () => send({ action: 'voice', on: !this.s.voice }));
    click('bSound', () => { this.manual = !this.soundOn(); this.sound(); });
    click('bTest', () => { id('tVoice').textContent = 'Đang tạo giọng đọc…'; send({ action: 'testVoice' }); });
    id('sTime').addEventListener('change', (e) => send({ action: 'roundSec', sec: +e.target.value }));
    click('bLast', () => send({ action: 'clock', sec: 10 }));
    id('sVoice').addEventListener('change', (e) => send({ action: 'voiceName', name: e.target.value }));
    click('bOn', () => send({ action: 'tiktokConnect', username: id('iUser').value }));
    id('iUser').addEventListener('keydown', (e) => { if (e.key === 'Enter') id('bOn').click(); });
    click('bOff', () => send({ action: 'tiktokDisconnect' }));
    click('bTf', () => send({ action: 'tikfinityReconnect' }));
    click('bReset', () => send({ action: 'reset' }));
    click('bOpen', () => window.open('/', 'keoco-live', 'width=540,height=960'));
    this.sound();
  }

  /** Đã có màn LIVE phát tiếng thì tab này tự im, để không nghe hai lần. Bấm nút để tự quyết định. */
  soundOn() { return this.manual ?? this.live === 0; }
  sound() {
    const on = this.soundOn();
    this.audio.setOn(on);
    this.toggle('bSound', on, '🔈 Tiếng tab này');
    this.id('tSound').textContent = this.live ? `${this.live} màn LIVE đang mở và phát tiếng.` : 'Chưa có màn LIVE nào mở, tab này phát tiếng thay.';
  }
  toggle(id, on, text) { const b = this.id(id); b.classList.toggle('on', on); b.textContent = `${text}: ${on ? 'Bật' : 'Tắt'}`; b.setAttribute('aria-pressed', on); }
  dot(id, state, text) { this.id('i' + id).className = state; this.id('t' + id).textContent = text; }

  screens(live) { this.live = live; this.sound(); }
  settings(s) {
    this.s = s;
    this.toggle('bBots', s.bots, '🤖 Bot mồi'); this.toggle('bMusic', s.music, '🎵 Nhạc nền'); this.toggle('bVoice', s.voice, '🗣️ Giọng AI');
    this.id('sVoice').value = s.voiceName; this.id('sTime').value = s.roundSec ?? 0;
    document.querySelectorAll('#debug [data-team]').forEach((p) => { p.textContent = document.querySelector(`#name${+p.dataset.team + 1}`).textContent; });
  }
  online(ok) { this.dot('Ws', ok ? 'ok' : 'bad', ok ? 'Đã kết nối' : 'Mất kết nối, đang thử lại'); }
  status({ tikfinity: f, tiktok: t }) {
    this.dot('Tf', f?.connected ? 'ok' : '', !f ? 'Đã tắt trong config.js' : f.connected ? `Đã kết nối, ${f.handled} sự kiện` : f.lastError || 'Đang chờ TikFinity Desktop');
    const names = { idle: 'Chưa kết nối', connecting: 'Đang kết nối', connected: 'Đã kết nối', retrying: 'Đang thử lại', ended: 'LIVE đã kết thúc', error: 'Lỗi' };
    this.dot('Tt', t.state === 'connected' ? 'ok' : t.state === 'idle' ? '' : 'bad', [t.username && '@' + t.username, names[t.state] || t.state, t.lastError].filter(Boolean).join(' · '));
  }
  voice(m) { this.id('tVoice').textContent = `${m.audio ? `Edge TTS, ${m.ms} ms` : 'Edge TTS lỗi, dùng giọng trình duyệt'}: “${m.text}”`; }
  fps(p) { this.id('tFps').textContent = `${p.fps} FPS, vẽ ${p.work.toFixed(1)} ms mỗi khung`; }
}
