"""Đóng gói ảnh gốc (nền hồng cánh sen #FF00FF) thành ảnh dùng trong game.

    python tools/build_sprites.py <thư mục ảnh gốc>

Ảnh gốc: front_male, front_female, back_male, back_female (4 cột x 3 hàng: kéo / ăn mừng / thua),
avatars (4x4), hats (2 mũ), bg_*.jpg. Cần: pip install pillow numpy opencv-python
"""
import json, sys
from pathlib import Path
import cv2
import numpy as np
from PIL import Image

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parent.parent / "public" / "assets" / "img"
OUT.mkdir(parents=True, exist_ok=True)
UP, CELL_W, CELL_H, FOOT = 1.0, 330, 340, 330


def cutout(path):
    """Tách nền hồng, khử ám hồng ở viền, trả về ảnh RGBA float 0..255."""
    im = Image.open(path).convert("RGB")
    im = im.resize((round(im.width * UP), round(im.height * UP)), Image.LANCZOS)
    a = np.asarray(im).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    pink = np.minimum(r, b) - g                       # nền ~255, nhân vật <= 0
    alpha = np.clip(1 - (pink - 30) / 150, 0, 1)
    alpha[pink < 30] = 1
    bg = np.array([255, 0, 255], np.float32)
    A = alpha[..., None]
    rgb = np.where(A > 0.02, (a - bg * (1 - A)) / np.maximum(A, 0.02), 0)
    spill = np.maximum(np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1], 0)
    edge = cv2.dilate((alpha < 0.98).astype(np.uint8), np.ones((5, 5))) > 0
    for c in (0, 2):
        rgb[..., c] = np.where(edge, rgb[..., c] - spill, rgb[..., c])
    return np.dstack([np.clip(rgb, 0, 255), alpha * 255])


def blobs(rgba, count):
    """Các nhân vật rời nhau, xếp theo hàng rồi cột."""
    mask = (rgba[..., 3] > 60).astype(np.uint8)
    n, lab, st, cen = cv2.connectedComponentsWithStats(mask, 8)
    ids = sorted(range(1, n), key=lambda i: -st[i, 4])[:count]
    assert len(ids) == count and st[ids[-1], 4] > 2000, "Không tách đủ nhân vật"
    H, W = mask.shape
    # Mảnh nhỏ (vệt mồ hôi, tóc rời) được gộp vào nhân vật gần nhất.
    out = []
    for i in ids:
        x, y, w, h = st[i, :4]
        keep = lab == i
        for j in range(1, n):
            if j in ids or st[j, 4] < 12: continue
            cx, cy = cen[j]
            if x - 12 < cx < x + w + 12 and y - 12 < cy < y + h + 12: keep |= lab == j
        ys, xs = np.where(keep)
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        crop = rgba[y0:y1, x0:x1].copy()
        near = cv2.dilate(keep[y0:y1, x0:x1].astype(np.uint8), np.ones((3, 3)))
        crop[..., 3] *= near
        out.append((cen[i][0], cen[i][1], crop))
    return out


def skin(im):
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    return (im[..., 3] > 200) & (r > 165) & (r - b > 35) & (r > g) & (g > b)


def arm(im):
    h = im.shape[0]
    cols = np.where(skin(im)[int(h * .52):int(h * .72)].sum(0) > 3)[0]
    return cols.min(), cols.max()


def people(view):
    atlas = np.zeros((CELL_H * 3, CELL_W * 8, 4), np.uint8)
    hands = []
    for s, sex in enumerate(("male", "female")):
        rgba = cutout(SRC / f"{view}_{sex}.jpg")
        found = blobs(rgba, 12)
        rows = [sorted(sorted(found, key=lambda f: f[1])[r * 4:r * 4 + 4]) for r in range(3)]
        for r, row in enumerate(rows):
            for c, (_, _, im) in enumerate(row):
                h, w = im.shape[:2]
                feet = im[int(h * .9):, :, 3] > 60
                xs = np.where(feet.any(0))[0]
                foot = (xs.min() + xs.max()) / 2
                if r == 0:
                    # Bàn tay là vùng màu da nhô ra xa nhất ở tầm bụng (không tính tóc dài).
                    x0, x1 = arm(im)
                    if foot - x0 > x1 - foot:                      # đang với sang trái: lật lại
                        im = im[:, ::-1].copy()
                        foot = w - foot
                        x0, x1 = arm(im)
                    tip = x1
                    ys = np.where(skin(im)[:, tip - 10])[0]
                    ys = ys[(ys > h * .5) & (ys < h * .8)]
                    hands.append({"x": round(float(tip - 11 - foot), 1), "y": round(float(h - ys.mean()), 1), "h": h})
                x0 = round(CELL_W * (s * 4 + c) + CELL_W / 2 - foot)
                y0 = CELL_H * r + FOOT - h
                if r == 1: y0 -= 14                               # đang nhảy
                assert h <= FOOT, (view, sex, r, c, h)
                lo, hi = CELL_W * (s * 4 + c), CELL_W * (s * 4 + c + 1)
                cut0, cut1 = max(0, lo - x0), max(0, x0 + w - hi)
                assert cut0 + cut1 < 4, ("Tràn ô", view, sex, r, c, cut0, cut1)
                atlas[y0:y0 + h, x0 + cut0:x0 + w - cut1] = im[:, cut0:w - cut1].astype(np.uint8)
    Image.fromarray(atlas).save(OUT / f"people_{view}.webp", quality=92, method=6)
    return hands


meta = {"cell": [CELL_W, CELL_H], "foot": FOOT, "hands": {v: people(v) for v in ("front", "back")}}
(OUT / "people.json").write_text(json.dumps(meta), encoding="utf8")

for (cx, cy, im), name in zip(sorted(blobs(cutout(SRC / "hats.jpg"), 2), key=lambda f: f[0]), ("hat_santa", "hat_nonla")):
    p = Image.fromarray(im.astype(np.uint8)); p.thumbnail((240, 240), Image.LANCZOS); p.save(OUT / f"{name}.webp", quality=92)

Image.open(SRC / "avatars.jpg").convert("RGB").resize((800, 800), Image.LANCZOS).save(OUT / "avatars.webp", quality=88)

for f in sorted(SRC.glob("bg_*.jpg")):
    im = Image.open(f).convert("RGB")
    k = max(1080 / im.width, 1920 / im.height)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    x, y = (im.width - 1080) // 2, (im.height - 1920) // 2
    im.crop((x, y, x + 1080, y + 1920)).save(OUT / f.name, quality=88, optimize=True)

print(json.dumps(meta["hands"]))
for f in sorted(OUT.iterdir()): print(f.name, f.stat().st_size // 1024, "KB")
