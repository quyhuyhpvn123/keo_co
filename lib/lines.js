// Ghép câu thoại cho giọng đọc AI từ mẫu trong config.voices.
import { speakableName } from '../ttsService.js';

const NUM = ['một', 'hai'];
const fill = (tpl, v) => tpl.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');

// Ưu tiên đọc: quà lớn chen ngang mọi câu khác. ttl: quá N ms chưa đọc tới thì bỏ.
export const PRIORITY = { big: 3, win: 2, winTime: 2, hurry: 2, medium: 1, test: 1, hype: 0 };
const TTL = { big: 30000, win: 9000, winTime: 9000, hurry: 6000, medium: 20000, test: 15000, hype: 8000 };

export function buildLine(voices, theme, msg) {
  const say = theme.teams.map((t) => t.say);
  const v = { team1: say[0], team2: say[1], team: say[msg.team ?? 0] };
  if (msg.name !== undefined) v.name = speakableName(msg.name);
  if (msg.losing !== undefined) Object.assign(v, { losing: say[msg.losing], leading: say[1 - msg.losing], n: NUM[msg.losing] });
  const tpl = msg.line ?? voices[msg.kind];
  return { kind: msg.kind, text: fill(tpl, v), pri: PRIORITY[msg.kind] ?? 0, ttl: TTL[msg.kind] ?? 10000 };
}

/** Mọi câu cố định (không có tên người xem) của một chủ đề, để tạo sẵn. */
export function fixedLines(voices, theme) {
  const out = [];
  for (const kind of ['win', 'winTime']) for (const team of [0, 1]) out.push(buildLine(voices, theme, { kind, team }));
  for (const losing of [0, 1]) out.push(buildLine(voices, theme, { kind: 'hurry', losing }));
  for (const line of voices.hypeAny) out.push(buildLine(voices, theme, { kind: 'hype', line, losing: 0 }));
  for (const line of voices.hypeLosing) for (const losing of [0, 1]) out.push(buildLine(voices, theme, { kind: 'hype', line, losing }));
  out.push(buildLine(voices, theme, { kind: 'test' }));
  return out.map((l) => l.text);
}
