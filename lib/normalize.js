// Chuẩn hóa sự kiện từ TikFinity Desktop và tiktok-live-connector (v1 lẫn v2)
// về một dạng chung: { type, user:{id,nickname,avatar}, comment?, likeCount?, gift? }

export const text = (v, max = 150) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max);
const num = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(1e7, n)) : fallback;
};

// Ảnh đại diện chỉ được lấy từ CDN của TikTok (server tải hộ qua /api/avatar).
export const AVATAR_HOST = /(^|\.)(tiktokcdn(-[a-z0-9]+)?\.com|tiktokcdn-[a-z0-9-]+\.com|ibyteimg\.com|byteimg\.com|muscdn\.com|tiktokv\.com)$/i;

function listOf(v) {
  if (Array.isArray(v)) return v;
  if (v && typeof v === 'object') return v.urlList || v.url_list || v.urls || v.url || [];
  return [v];
}

export function avatarUrl(data, user) {
  const candidates = [
    data.profilePictureUrl, user.profilePictureUrl,
    ...listOf(user.profilePicture), ...listOf(data.profilePicture),
    ...listOf(data.userDetails?.profilePictureUrls), ...listOf(user.userDetails?.profilePictureUrls),
    ...listOf(user.avatarThumb), ...listOf(user.avatarMedium), ...listOf(user.avatarLarge),
    ...listOf(data.avatarThumb), ...listOf(user.avatar_thumb),
  ];
  let fallback = '';
  for (const c of candidates) {
    if (typeof c !== 'string' || c.length > 2000) continue;
    try {
      const url = new URL(c);
      if (url.protocol !== 'https:' || !AVATAR_HOST.test(url.hostname)) continue;
      if (!/\.heic/i.test(url.pathname)) return url.href;   // trình duyệt không vẽ được HEIC
      fallback ||= url.href;
    } catch { /* bỏ qua URL hỏng */ }
  }
  return fallback;
}

export function normalizeUser(data = {}) {
  const u = (data.user && typeof data.user === 'object' ? data.user : null) || data.userInfo || {};
  const id = text(u.uniqueId || data.uniqueId || u.unique_id || data.unique_id || u.displayId ||
    u.userId || data.userId || u.user_id || data.user_id || u.id || data.id || u.nickname || data.nickname, 80);
  const nickname = text(u.nickname || data.nickname || u.uniqueId || data.uniqueId || u.displayId || 'Khách', 40) || 'Khách';
  return { id, nickname, avatar: avatarUrl(data, u) };
}

export function normalizeGift(d) {
  const det = d.giftDetails || {};
  const g = d.gift && typeof d.gift === 'object' ? d.gift : {};
  const ext = d.extendedGiftInfo || {};
  const unitCoins = Math.max(1, num(d.diamondCount ?? det.diamondCount ?? g.diamondCount ?? g.diamond_count ?? ext.diamond_count ?? ext.diamondCount, 1));
  const giftType = Number(d.giftType ?? det.giftType ?? g.giftType ?? g.gift_type ?? g.type ?? ext.type ?? 0);
  const repeatEndRaw = d.repeatEnd ?? g.repeatEnd ?? g.repeat_end;
  return {
    id: text(d.giftId ?? g.id ?? g.giftId ?? det.id ?? '', 40),
    name: text(d.giftName ?? det.giftName ?? g.name ?? g.giftName ?? ext.name ?? 'Quà', 60) || 'Quà',
    unitCoins,
    repeatCount: Math.max(1, Math.floor(num(d.repeatCount ?? g.repeatCount ?? g.repeat_count ?? d.comboCount, 1))),
    // Quà loại 1 (combo) gửi nhiều gói trong lúc người xem bấm liên tục; gói cuối có repeatEnd.
    streakable: giftType === 1 || g.combo === true,
    repeatEnd: !(repeatEndRaw === false || repeatEndRaw === 0 || repeatEndRaw === 'false'),
  };
}

const TYPE_ALIASES = {
  chat: 'chat', comment: 'chat', like: 'like', follow: 'follow', share: 'share',
  subscribe: 'subscribe', gift: 'gift', social: 'social', member: 'member',
};

/** event: tên sự kiện; data: payload gốc. Trả về null nếu không dùng tới. */
export function normalizeEvent(event, data) {
  const type = TYPE_ALIASES[String(event || '').toLowerCase()];
  if (!type || !data || typeof data !== 'object') return null;
  const user = normalizeUser(data);
  if (!user.id) return null;
  if (type === 'chat') return { type, user, comment: text(data.comment ?? data.content ?? data.text ?? data.message ?? '', 200) };
  if (type === 'like') return { type, user, likeCount: Math.max(1, Math.min(100, Math.floor(num(data.likeCount ?? data.count, 1)))) };
  if (type === 'gift') return { type, user, gift: normalizeGift(data) };
  if (type === 'social') {
    // tiktok-live-connector v1 gửi follow/share qua "social" với displayType; v2 dùng common.displayText.key.
    const kind = String(data.displayType || data.label || data.common?.displayText?.key || '').toLowerCase();
    if (kind.includes('follow')) return { type: 'follow', user };
    if (kind.includes('share')) return { type: 'share', user };
    return null;
  }
  return { type, user };
}

/** msgId để bỏ gói trùng khi bật cả TikFinity và tiktok-live-connector. */
export function messageId(data) {
  const id = data?.msgId || data?.common?.msgId || data?.common?.msg_id;
  return id ? String(id) : '';
}
