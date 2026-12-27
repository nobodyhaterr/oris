"""Peau et œil des aliens (images entièrement calculées). Appelé par aliens.mjs : python3 aliens_tex.py <dossier de sortie>"""
import json, sys
import numpy as np
from PIL import Image
from textures import noise, smooth, srgb

out, N = sys.argv[1], 512


def save(k, c, h, r, relief):
    gx, gy = (np.roll(h, 1, 1) - np.roll(h, -1, 1)) * relief, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * relief
    q = np.sqrt(gx * gx + gy * gy); f = np.minimum(1, .85 / np.maximum(q, 1e-6)); im = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    im(srgb(c)).save(f"{out}/{k}_c.webp", quality=84, method=6); im(np.dstack([gx * f * .5 + .5, gy * f * .5 + .5, np.clip(r, .04, 1)])).save(f"{out}/{k}_n.jpg", quality=84, subsampling=0, optimize=True)
    return [round(float(v), 3) for v in c.mean((0, 1))]


a, b, c, d = noise(N, 5, 5, 5), noise(N, 16, 4, 6), noise(N, 60, 3, 7), noise(N, 150, 2, 8)
vein = smooth(.030, .0, np.abs(noise(N, 5, 5, 11) - .5)) * smooth(.42, .62, noise(N, 4, 3, 12)); crease = smooth(.055, .0, np.abs(noise(N, 24, 3, 13) - .5)); spot = smooth(.66, .78, noise(N, 26, 3, 14)) * smooth(.45, .6, a)
t = (.74 + .42 * a) * (.86 + .28 * b) * (.92 + .16 * c) * (1 - .16 * crease) * (1 - .34 * spot)
skin = t[..., None] * np.array([.42, .435, .385]); skin = skin * (1 - vein[..., None] * np.array([.34, .22, .10])) + (smooth(.55, .8, b)[..., None] * np.array([.022, .004, .010]))
m = {"alien_peau": save("alien_peau", skin, b * .35 + c * .42 + d * .30 - crease * .40 + vein * .22, .46 + .22 * c + .12 * crease - .08 * a, 2.1)}
m["alien_oeil"] = save("alien_oeil", (.006 + .010 * a)[..., None] * np.array([1, 1.05, 1.25]), a * .02, np.full((N, N), .07), .5)
print(json.dumps(m))
