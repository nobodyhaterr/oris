"""Textures d'un modèle : couleur (occlusion incluse) et « nr » (relief x, relief y, rugosité). Appelé par models.mjs."""
import json, sys
import numpy as np
from PIL import Image

d, nr, arm, out, px, alpha = sys.argv[1:7]; px = int(px); lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4); srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 1e-9, None) ** (1 / 2.4) - .055)
rd = lambda f, m="RGB": np.asarray(Image.open(f).convert(m).resize((px, px), Image.LANCZOS), np.float32) / 255
c = Image.open(d) if d else Image.new("RGB", (px, px), (150, 150, 150)); has = alpha == "1" and "A" in c.getbands(); a = rd(d, "RGBA") if has else (rd(d) if d else np.full((px, px, 3), .6, np.float32)); r = rd(arm) if arm else np.dstack([np.ones((px, px)), np.full((px, px), .8), np.zeros((px, px))]); q = lin(a[..., :3])
if has:                                                               # la couleur déborde autour des feuilles : pas de liseré
    w = (a[..., 3:4] > .5).astype(np.float32); f = q * w
    for s in (1, 2, 4, 8, 16):
        for ax in (0, 1):
            for e in (-s, s): f = f + np.roll(q * w if s == 1 else f, e, ax) * .25; w = w + np.roll(w, e, ax) * .25
    q = np.where(a[..., 3:4] > .5, q, f / np.maximum(w, 1e-4))
q = q * (.45 + .55 * r[..., :1]); im = (np.clip(srgb(q), 0, 1) * 255 + .5).astype(np.uint8)
if has: im = np.dstack([im, (np.clip((a[..., 3] - .5) * 1.6 + .5, 0, 1) * 255).astype(np.uint8)])
Image.fromarray(im).save(out + "_c.webp", quality=82, method=6)
n = rd(nr) if nr else np.dstack([np.full((px, px), .5)] * 3); Image.fromarray((np.dstack([n[..., 0], n[..., 1], np.clip(r[..., 1], .08, 1)]) * 255 + .5).astype(np.uint8)).save(out + "_n.jpg", quality=82, subsampling=0, optimize=True)
m = q[a[..., 3] > .5] if has else q.reshape(-1, 3); print(json.dumps({"metal": round(float(r[..., 2].mean()), 2), "mean": [round(float(v), 3) for v in m.mean(0)]}))
