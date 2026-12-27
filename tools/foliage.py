"""Cartes de feuillage transparentes, composées avec de vraies feuilles photographiées (Poly Haven, CC0).

    python3 -I tools/foliage.py <dossier des sources>      →  public/tex/{fir,foliage,frond,blade}.webp
"""
import glob, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

SRC, OUT = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "tex"); R = np.random.default_rng(7)
src = lambda p: Image.open(glob.glob(f"{SRC}/*/{p}")[0]).convert("RGB")


def cut(im, box):                                                      # détoure un sujet posé sur fond noir
    c = im.crop(box); a = np.asarray(c, np.float32); m = np.clip((a.max(2) - 20) / 26, 0, 1); a = a / np.maximum(m[..., None], .25); return Image.fromarray(np.dstack([np.clip(a, 0, 255), m * 255]).astype(np.uint8), "RGBA")


def shade(im, k, tint=(1, 1, 1)):
    a = np.asarray(im, np.float32).copy(); a[..., :3] = np.clip(a[..., :3] * k * np.array(tint), 0, 255); return Image.fromarray(a.astype(np.uint8), "RGBA")


def put(dst, im, x, y, ang, w, h, ax=.5, ay=1.):                       # colle `im` (w x h) tourné de `ang`, son point (ax, ay) posé en x, y
    s = im.resize((max(1, int(w)), max(1, int(h))), Image.LANCZOS); d = int(math.hypot(w, h) * 2) + 4; q = Image.new("RGBA", (d, d)); q.paste(s, (int(d / 2 - w * ax), int(d / 2 - h * ay))); q = q.rotate(-ang, Image.BICUBIC); dst.alpha_composite(q, (0, 0), (0, 0)) if False else None
    X, Y = int(x - d / 2), int(y - d / 2); x0, y0 = max(0, X), max(0, Y); q = q.crop((x0 - X, y0 - Y, min(d, dst.width - X), min(d, dst.height - Y)))
    if q.width > 0 and q.height > 0: dst.alpha_composite(q, (x0, y0))


def save(im, name, size, sat=1., gain=1.):
    im = im.resize(size, Image.LANCZOS); a = np.asarray(im, np.float32) / 255; al = a[..., 3:4]; q = a[..., :3] * al; w = al.copy()
    for s in (1, 2, 4, 8, 16, 32):                                     # la couleur déborde sous la transparence : pas de liseré
        for ax in (0, 1):
            for e in (-s, s): q = q + np.roll(q, e, ax) * .5; w = w + np.roll(w, e, ax) * .5
    c = np.where(al > .98, a[..., :3], q / np.maximum(w, 1e-5)); g = c.mean(2, keepdims=True); c = np.clip((g + (c - g) * sat) * gain, 0, 1)
    Image.fromarray((np.dstack([c, np.clip((al[..., 0] - .5) * 1.5 + .5, 0, 1)]) * 255 + .5).astype(np.uint8), "RGBA").save(f"{OUT}/{name}.webp", quality=84, method=6, exact=True); print(name, size, os.path.getsize(f"{OUT}/{name}.webp") // 1024, "ko, couvert", round(float((al > .5).mean()), 2))


# ---- rameau de sapin, vu de dessus, tige en bas ---------------------------------------
t = src("fir_sapling_medium/1k/textures/fir_sapling_medium_twigs_diff_1k.jpg"); tw = [cut(t, b) for b in [(307, 405, 650, 800), (665, 460, 985, 700), (680, 45, 955, 380), (195, 35, 430, 310)]]
n = 1024; im = Image.new("RGBA", (n, n)); ImageDraw.Draw(im).line([(n / 2, n), (n / 2, n * .12)], fill=(74, 58, 40, 255), width=12)
for lay in range(3):
    for i in range(15):
        f = i / 15; y = n * (.96 - f * .84); L = n * (.62 - f * .36) * (.85 + R.random() * .3)
        for s in (-1, 1): put(im, shade(tw[R.integers(4)], .72 + lay * .2 + R.random() * .12), n / 2, y, s * (62 - f * 26 + R.normal() * 7), L * .62, L)
put(im, tw[0], n / 2, n * .3, 0, n * .3, n * .34); save(im, "fir", (512, 512), 1.15, 1.25)

# ---- touffe de feuilles ---------------------------------------------------------------
t = src("island_tree_02/1k/textures/island_tree_02_leaves_diff_1k.jpg"); k = 1024 / 300; lf = [cut(t, tuple(int(v * k) for v in b)) for b in [(4, 4, 45, 118), (49, 4, 101, 119), (106, 4, 146, 109), (151, 4, 199, 106), (207, 4, 249, 124), (4, 186, 51, 297), (64, 171, 111, 297), (124, 178, 169, 297)]]
im = Image.new("RGBA", (n, n)); d = ImageDraw.Draw(im)
for i in range(11):
    a = -90 + (i - 5) * 24 + R.normal() * 7; L = n * (.3 + R.random() * .16); d.line([(n / 2, n * .62), (n / 2 + math.cos(math.radians(a)) * L, n * .62 + math.sin(math.radians(a)) * L)], fill=(62, 50, 34, 255), width=6)
for lay in range(4):
    for i in range(74):
        r = n * .40 * math.sqrt(R.random()) * (1 - lay * .08); a = R.random() * 2 * math.pi; x, y = n / 2 + math.cos(a) * r, n * .5 + math.sin(a) * r; h = n * (.13 + R.random() * .06)
        put(im, shade(lf[R.integers(8)], .5 + lay * .17 + R.random() * .16, (1 + R.normal() * .06, 1, .95)), x, y, math.degrees(math.atan2(y - n * .62, x - n / 2)) + 90 + R.normal() * 34, h * .42, h)
save(im, "foliage", (512, 512), 1.05, 1.18)

# ---- palme, tige en bas ---------------------------------------------------------------
w, h = 768, 2048; im = Image.new("RGBA", (w, h)); long = lf[1].resize((60, 500))
for lay in range(2):
    for i in range(92):
        f = i / 92; y = h * (.985 - f * .93); L = w * .52 * min(1, .35 + f * 3.2) * (1 - max(0, f - .55) * 1.55)
        for s in (-1, 1): put(im, shade(long, .62 + lay * .26 + R.random() * .2, (1 + R.random() * .16, 1.04, .72)), w / 2, y + R.normal() * 5, s * (66 - f * 44 + R.normal() * 4), 22 + 10 * (1 - f), L * (.9 + R.random() * .14))
ImageDraw.Draw(im).polygon([(w / 2 - 13, h), (w / 2 + 13, h), (w / 2 + 3, h * .06), (w / 2 - 3, h * .06)], fill=(150, 140, 82, 255)); save(im, "frond", (256, 1024), .95, 1.2)

# ---- brins d'herbe --------------------------------------------------------------------
w, h = 2048, 1024; im = Image.new("RGBA", (w, h))
for lay in range(3):
    for i in range(62):
        x = w * (.04 + .92 * R.random()); H = h * (.42 + R.random() * .52) * (.7 + .15 * lay); lean = R.normal() * .24 * H; b = 9 + R.random() * 9; dry = R.random() < .16; c0 = np.array([46, 62, 20]) * (.7 + lay * .15); c1 = np.array([176, 160, 88] if dry else [122, 150, 52]) * (.82 + .3 * R.random()); N = 14; q = [(x + lean * (j / N) ** 2, h - H * j / N, b * (1 - (j / N) ** 1.6)) for j in range(N + 1)]; dr = ImageDraw.Draw(im)
        for j in range(N): c = c0 + (c1 - c0) * (j / N) ** .8; a, e = q[j], q[j + 1]; dr.polygon([(a[0] - a[2], a[1]), (a[0] + a[2], a[1]), (e[0] + e[2], e[1] - 1), (e[0] - e[2], e[1] - 1)], fill=(*[int(v) for v in np.clip(c, 0, 255)], 255))
save(im, "blade", (512, 256))
