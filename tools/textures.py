"""Prépare les matières photoscannées (Poly Haven, CC0) pour le jeu.

    python3 tools/textures.py <dossier des sources> [matière…]

Chaque matière donne deux images : couleur (occlusion incluse) et « nr » (relief x, relief y, rugosité),
en 1024 et 512 pixels, plus une version 512 au relief peint pour les cartes graphiques modestes.
La teinte moyenne est ramenée à celle attendue par les maps, qui colorent ensuite chaque objet.
"""
import glob, json, os, sys
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "tex")
# nom : source, taille en mètres, teinte moyenne voulue (linéaire), saturation gardée, contraste, relief, rugosité (min, max), options
M = {
    "plaster": ("white_plaster_02", 3.2, (.74, .71, .68), .22, 1.25, 1.5, (.82, .97), {"crack": 1}),
    "concrete": ("concrete_wall_008", 3.4, (.50, .50, .48), .5, 1.35, 1.6, (.72, .92), {"grime": "dirty_concrete"}),
    "floor": ("concrete_floor_worn_001", 3.0, (.44, .44, .43), .4, 1.7, 1.3, (.5, .85), {"grime": "dirty_concrete"}),
    "asphalt": ("asphalt_02", 3.6, (.125, .125, .13), .5, 1.2, 1.2, (.78, .96), {}),
    "wet": ("asphalt_02", 4.8, (.075, .078, .084), .5, 1.2, 1.1, (.32, .6), {"puddle": 1}),
    "sand": ("coast_sand_01", 3.4, (.62, .47, .29), .8, .85, 1.25, (.9, 1), {}),
    "dirt": ("dirt_floor", 3.2, (.36, .25, .16), .8, 1.1, 1.3, (.88, 1), {}),
    "paving": ("pavement_02", 3.0, (.44, .37, .28), .75, 1.1, 1.4, (.62, .92), {}),
    "brick": ("red_brick_03", 2.1, (.50, .40, .32), .7, 1.05, 1.3, (.78, .96), {}),
    "wood": ("weathered_planks", 2.0, (.52, .40, .28), .9, .95, 1.4, (.62, .9), {}),
    "planks": ("raw_plank_wall", 2.4, (.40, .27, .16), 1, 1, 1.2, (.5, .82), {}),
    "corrugated": ("container_side", 2.6, (.56, .55, .54), .12, 1.35, 1.2, (.38, .7), {}),
    "metal": ("green_metal_rust", 2.6, (.56, .55, .53), .35, .9, 1.2, (.34, .8), {}),
    "snow": ("snow_02", 4.2, (.80, .84, .92), .4, .42, 1.6, (.5, .85), {}),
    "rock": ("rock_boulder_dry", 3.6, (.32, .31, .30), .7, .95, 1.5, (.78, .98), {}),
    "cliff": ("rock_face_03", 4.0, (.30, .24, .18), .8, 1.05, 1.5, (.8, .98), {}),
    "cloth": ("rough_linen", .5, (.66, .66, .66), 0, 1.1, 1.2, (.86, 1), {}),
    "grass": ("leafy_grass", 3.4, (.125, .17, .055), .9, 1.05, 1.5, (.8, 1), {"green": .55}),
    "forest": ("forest_leaves_02", 3.6, (.135, .125, .06), .9, 1.05, 1.5, (.8, 1), {}),
    "gravel": ("gravel_floor_02", 2.4, (.34, .32, .29), .8, 1, 1.4, (.8, 1), {}),
    "soil": ("farm_soil", 3.0, (.15, .095, .055), .9, 1, 1.6, (.85, 1), {}),
    "roof": ("clay_roof_tiles_02", 2.6, (.42, .17, .085), .8, .95, 1.4, (.62, .9), {}),
    "bark": ("pine_bark", 1.6, (.20, .145, .10), .8, 1.1, 1.5, (.85, 1), {}),
    "palmbark": ("palm_tree_bark", 1.6, (.34, .26, .18), .8, 1.1, 1.5, (.85, 1), {}),
}
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 1e-9, None) ** (1 / 2.4) - .055)
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))


def noise(n, cells, octaves, seed):
    out = np.zeros((n, n), np.float32); amp = 1.
    for o in range(octaves):
        p = cells << o; g = np.random.default_rng(seed + o).random((p, p), np.float32); x = np.arange(n) / n * p; i = x.astype(int); f = x - i; f = f * f * (3 - 2 * f); j = (i + 1) % p
        top = g[i][:, i] * (1 - f) + g[i][:, j] * f; bot = g[j][:, i] * (1 - f) + g[j][:, j] * f; out += amp * (top * (1 - f)[:, None] + bot * f[:, None]); amp *= .5
    return (out - out.min()) / (out.max() - out.min())


def read(src, name, kinds, mode="RGB", n=1024, rep=1):
    for k in kinds:
        f = glob.glob(os.path.join(src, "*", name, "1k", f"{name}_{k}_1k.jpg"))
        if f:
            a = np.asarray(Image.open(f[0]).convert(mode).resize((n // rep, n // rep), Image.LANCZOS), np.float32) / 255
            return np.tile(a, (rep, rep) + (1,) * (a.ndim - 2))
    return None


def load(src, name, n=1024, rep=1):
    c = lin(read(src, name, ["diff", "diffuse"], n=n, rep=rep)); nr = read(src, name, ["nor_gl"], n=n, rep=rep)[..., :2] * 2 - 1
    r = read(src, name, ["rough"], "L", n, rep); a = read(src, name, ["ao"], "L", n, rep)
    return c, nr, r if r is not None else np.full(c.shape[:2], .8, np.float32), a if a is not None else np.ones(c.shape[:2], np.float32)


def tint(c, want, sat, con):
    m = c.mean((0, 1)); g = c.mean(2, keepdims=True); want = np.array(want); w = c / m; k = g / g.mean()
    return np.clip(want * np.clip(k + (w - k) * sat, .0, None) ** con, 0, 1) if con == 1 else (lambda q: np.clip(q * want / q.mean((0, 1)), 0, 1))(np.clip(k + (w - k) * sat, .001, None) ** con)


def make(src, key):
    name, size, want, sat, con, rel, (r0, r1), op = M[key]; n = 1024
    c, nr, r, ao = load(src, name, n); c = tint(c, want, sat, con); nr = nr * rel; r = r0 + (r1 - r0) * np.clip((r - np.percentile(r, 3)) / max(.02, np.ptp(np.percentile(r, [3, 97]))), 0, 1)
    if "green" in op:
        d = np.clip((c[..., 0] - c[..., 1] * .85) / (c.sum(2) + 1e-4) * 6, 0, 1)[..., None] * op["green"]; c = c * (1 - d) + c.mean(2, keepdims=True) * np.array([.85, 1.35, .42]) * d
    if "grime" in op:
        g = load(src, op["grime"], n)[0].mean(2); g = np.clip(g / g.mean(), .35, 1.15); c = c * (g ** .55)[..., None]; r = np.clip(r + (1 - g) * .15, 0, 1); c = tint(c, want, 1, 1)
    if "crack" in op:
        line = smooth(.005, .0, np.abs(noise(n, 5, 5, 40) - .5)) * smooth(.5, .64, noise(n, 3, 6, 5)); c = c * (1 - line * .5)[..., None]; ao = ao * (1 - line * .4)
        gy, gx = np.gradient(w * 5); nr[..., 0] += gx; nr[..., 1] -= gy
    if "puddle" in op:
        p = smooth(.5, .6, noise(n, 2, 5, 21)); c = c * (1 - p * .5)[..., None]; r = r * (1 - p) + .045 * p; nr = nr * (1 - p * .97)[..., None]
    c = c * (.35 + .65 * ao)[..., None]; q = np.sqrt((nr ** 2).sum(2)); nr = nr / np.maximum(1, q / .92)[..., None]
    z = np.sqrt(np.clip(1 - (nr ** 2).sum(2), 0, 1)); flat = c * np.clip(1 + ((nr[..., 0] * .5 + nr[..., 1] * .5 + z * .7) - .7) * .9, .5, 1.35)[..., None]
    im = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)); os.makedirs(OUT, exist_ok=True); col, nm, fl = im(srgb(c)), im(np.dstack([nr[..., 0] * .5 + .5, nr[..., 1] * .5 + .5, r])), im(srgb(flat))
    col.save(f"{OUT}/{key}_c1.webp", quality=84, method=6); nm.save(f"{OUT}/{key}_n1.jpg", quality=84, subsampling=0, optimize=True)
    col.resize((512, 512), Image.LANCZOS).save(f"{OUT}/{key}_c.webp", quality=84, method=6); nm.resize((512, 512), Image.LANCZOS).save(f"{OUT}/{key}_n.jpg", quality=84, subsampling=0, optimize=True); fl.resize((512, 512), Image.LANCZOS).save(f"{OUT}/{key}_f.webp", quality=82, method=6)
    return col


if __name__ == "__main__":
    src = sys.argv[1]
    for k in sys.argv[2:] or M:
        make(src, k); print(k, *(os.path.getsize(f) // 1024 for f in sorted(glob.glob(f"{OUT}/{k}_*"))), "ko", flush=True)
