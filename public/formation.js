// Đội hình kéo co: cả hai phe cùng bám MỘT sợi dây ở giữa màn hình, đứng so le trái – phải như kéo co thật.
// Không chia dây nhánh. Đông người thì đứng sát nhau và nhỏ lại; ảnh đại diện + tên dạt ra phía ngoài
// để không che mặt và tay của người đứng sau.

export const ROPE_X = 540;
const MID = 960, TOP = 290, BOTTOM = 1822;          // giữa sân, mép dưới HUD, mép trên bảng phe dưới
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

/** Ô chẵn đứng bên trái dây (-1), ô lẻ đứng bên phải (+1). */
export const sideOf = (slot) => (slot % 2 ? 1 : -1);

/**
 * Chỗ đứng của một người trên dây.
 * rank: thứ tự trong bên của mình, 0 là gần nút thắt nhất. left / right: số người mỗi bên.
 * rival: số người phe kia, để hai phe có cỡ người gần nhau. knotY: vị trí nút thắt (px).
 */
export function spot({ team, side, rank, left, right, rival = 0, knotY = MID }) {
  const places = Math.max(left * 2 - 1, right * 2, 1), n = Math.max(places, (places + rival) / 2);
  const tight = lerp(0.33, 0.185, clamp((n - 8) / 17, 0, 1));          // bước giữa hai người, so với chiều cao
  const base = clamp(622 / (1.29 + tight * (n - 1)), 105, 200), size = team ? Math.min(base * 1.2, 216) : base;
  const out = places > 1 ? 1 : 0;                   // 0: ảnh ngay trên đỉnh đầu (đứng một mình), 1: góc trên phía ngoài
  const over = size * (out ? 0.29 : 0.47);          // khoảng trống trên đầu cho ảnh đại diện

  // Phe đang thua bị kéo cả hàng qua vạch giữa sân; phe đang thắng lùi lại và dồn hàng.
  const toward = team ? -1 : 1, pulled = (knotY - MID) * toward;
  const rest = team ? 1010 + over + size : 912, limit = team ? BOTTOM : TOP + over + size;
  const front = rest + toward * (pulled > 0 ? 190 * Math.tanh(pulled / 350) : 0.22 * pulled);
  const gaps = Math.max(1, places - 1);
  const step = Math.min(0.42 * size, Math.abs(rest - limit) / gaps, Math.max(0, (front - limit) * toward) / gaps);
  const y = front - toward * (rank * 2 + (side > 0 ? 1 : 0)) * step;

  const beside = (side > 0 ? right : left) > 1 ? step * 2 : size;      // khoảng cách tới người cùng bên
  const r = clamp(Math.min(beside * 0.62, size * 0.24), 22, 42);
  return {
    y, step, size: size * (1 + (y - front) * 0.00013), r, out,
    font: clamp(beside * 0.64, 20, 30),
    hat: clamp((beside / r - 2) / 0.6, 0, 1),       // chật quá thì bỏ mũ để không che ảnh người sau
    tagX: out ? size * 0.24 + r * 0.95 : 0,         // vừa qua khỏi vai, nên không che mặt và tay người đứng sau
    tagY: size + r * (out ? 0.2 : 0.95),
  };
}

/**
 * Tọa độ x của bàn chân sao cho hai nắm tay nằm đúng trên dây, kể cả khi người đang ngả và gồng.
 * hand: vị trí nắm tay so với chân trong ảnh gốc; k: tỷ lệ vẽ; ropeX(y): vị trí ngang của dây tại độ cao y.
 */
export function grip({ side, y, k, sx = 1, sy = 1, rot = 0, hand, ropeX = () => ROPE_X }) {
  const hx = -side * hand.x * k * sx, hy = -hand.y * k * sy, cos = Math.cos(rot), sin = Math.sin(rot);
  const handY = y + hx * sin + hy * cos;
  return { x: ropeX(handY) - (hx * cos - hy * sin), handY };
}
