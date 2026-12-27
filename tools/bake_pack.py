"""Range la lumière calculée par bake.c : images .webp (racine carrée) et fichier .bin (objets, volume de sondes)."""
import gzip, json, os, struct, sys
import numpy as np
from PIL import Image

src, out, W, H, nv, hsh, vol = sys.argv[1], sys.argv[2], *map(int, sys.argv[3:7]), json.loads(sys.argv[7]); d = np.fromfile(src, np.float32); n = W * H * 4; G = vol[6] * vol[7] * vol[8]
im, pv, vo = d[:n].reshape(H, W, 4), d[n:n + nv * 4].reshape(nv, 4), d[n + nv * 4:].reshape(G, 14).copy(); used = im[..., :3].max(2) > 0
scale = lambda a: float(max(.02, np.percentile(a, 99.9)) if a.size else 1); k = scale(im[..., :3].max(2)[used]); rng = np.random.default_rng(3); enc = lambda a, s: np.clip(np.sqrt(np.clip(a / s, 0, 1)) * 255 + rng.random(a.shape) * .5 + .25, 0, 255).astype(np.uint8)
a = enc(im[..., :3], k); a[:8, :8] = 0; s = (np.clip(im[..., 3], 0, 1) * 255).astype(np.uint8); s[:8, :8] = 255
Image.fromarray(a).save(out + ".webp", quality=93, method=6); Image.fromarray(s).save(out + "_s.webp", quality=70, method=6)
bad = pv[:, 3] < 0
for _ in range(3):                                                    # sommets enfermés : moyenne du triangle, puis des voisins de liste
    m = len(pv) // 3 * 3; t = pv[:m].reshape(-1, 3, 4); b = bad[:m].reshape(-1, 3); w = (~b)[..., None].astype(np.float32); s3 = w.sum(1, keepdims=True); f = b[..., None] & (s3 > 0); t[...] = np.where(f, (t * w).sum(1, keepdims=True) / np.maximum(s3, 1), t); b[...] = b & ~f[..., 0]
pk = scale(pv[~bad, :3].max(1)) if (~bad).any() else 1.; p = np.zeros((nv, 4), np.uint8); p[:, :3] = enc(np.maximum(pv[:, :3], 0), pk); p[:, 3] = np.clip(pv[:, 3], 0, 1) * 255
vo[:, 12] = np.where(vo[:, 12] > .75, 1, 0); g = vo.reshape(vol[8], vol[7], vol[6], 14)                        # sondes enfermées dans un mur : ignorées
for _ in range(6):
    m = g[..., 12:13] > 0; w = m.astype(np.float32); s2 = np.zeros_like(g); c = np.zeros_like(w)
    for ax in (0, 1, 2):
        for sh in (-1, 1): s2 += np.roll(g * w, sh, ax); c += np.roll(w, sh, ax)
    f = (~m) & (c > 0); g[...] = np.where(f, s2 / np.maximum(c, 1), g); g[..., 12:13] = np.where(f, .02, g[..., 12:13])
vk = scale(vo[:, :3].max(1)); v = np.zeros((G, 14), np.uint8); v[:, :3] = enc(vo[:, :3], vk); q = (v[:, :3] / 255.) ** 2 * vk
for e in range(3): v[:, 3 + e * 3:6 + e * 3] = np.clip((vo[:, 3 + e * 3:6 + e * 3] / np.maximum(q, 1e-4) / 2 + 1) * 127.5, 0, 255)
v[:, 12:] = np.clip(vo[:, 12:], 0, 1) * 255; h = json.dumps({"hash": hsh, "k": k, "pk": pk, "vk": vk, "nv": nv, "vol0": vol}, separators=(",", ":")).encode()
v = np.moveaxis(np.diff(v.reshape(vol[8], vol[7], vol[6], 14).astype(np.int16), axis=2, prepend=0).astype(np.uint8), 3, 0)   # par grandeur, en différences
with open(out + ".bin.gz", "wb") as f, gzip.GzipFile("", "wb", 9, f, 0) as z:                                             # servi tel quel, déjà compressé
    z.write(struct.pack("<I", len(h)) + h + p.tobytes() + v.tobytes())
print("  max", round(k, 2), round(pk, 2), round(vk, 2), *(f"{os.path.getsize(out + e) // 1024} ko" for e in (".webp", "_s.webp", ".bin.gz")), f"points éclairés {used.mean():.0%}, sommets enfermés {bad.mean():.0%}")
