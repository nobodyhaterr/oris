"""Prépare les ciels photographiés (Poly Haven, CC0) : python3 tools/sky.py <dossier des .hdr>

Le soleil est repéré dans la photo, la photo est tournée pour qu'il tombe au bon azimut, puis il est effacé
(le jeu le redessine). Sorties : public/sky/<map>.webp (couleur codée en racine carrée) et index.json.
"""
import glob, json, os, sys
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "sky")
# ciel : photo, azimut voulu du soleil (x, z), luminance moyenne visée, teinte, saturation, contraste
SKY = {
    "desert": ("kloofendal_48d_partly_cloudy_puresky", (.55, .34), .40, (1.04, 1, .95), 1.0, 1.0),
    "arctic": ("table_mountain_2_puresky", (.62, -.5), .40, (1, 1, 1), .85, 1.0),
    "night": ("overcast_soil_puresky", (-.42, -.36), .032, (.62, .86, 1.3), .5, 1.5),
    "island": ("table_mountain_1_puresky", (.5, .42), .42, (1, 1, 1), 1.0, 1.0),
}
TOP = 100                                                              # degrés gardés depuis le zénith


def hdr(path):
    b = open(path, "rb").read(); i = b.index(b"\n\n") + 2; e = b.index(b"\n", i); _, h, _, w = b[i:e].split(); h, w = int(h), int(w); p = e + 1; out = np.empty((h, w, 4), np.uint8); d = np.frombuffer(b, np.uint8)
    for y in range(h):
        assert d[p] == 2 and d[p + 1] == 2; p += 4
        for c in range(4):
            x = 0
            while x < w:
                n = int(d[p]); p += 1
                if n > 128: out[y, x:x + n - 128, c] = d[p]; p += 1; x += n - 128
                else: out[y, x:x + n, c] = d[p:p + n]; p += n; x += n
    return out[..., :3].astype(np.float32) * np.ldexp(1., out[..., 3].astype(int) - 136)[..., None].astype(np.float32)


def blur(a, k):
    for _ in range(2): a = sum(np.roll(a, i, 1) for i in range(-k, k + 1)) / (2 * k + 1)
    q = np.pad(a, ((k, k), (0, 0), (0, 0)), "edge"); return sum(q[i:i + len(a)] for i in range(2 * k + 1)) / (2 * k + 1)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True); idx = {}
    for key, (name, az, mean, tint, sat, con) in SKY.items():
        a = hdr(glob.glob(os.path.join(sys.argv[1], "**", name + "_2k.hdr"), recursive=True)[0]); h, w, _ = a.shape; lum = a @ np.array([.21, .72, .07], np.float32); up = lum[:h // 2]
        yy, xx = np.unravel_index(np.argmax(up), up.shape); m = np.zeros_like(up); m[max(0, yy - 40):yy + 40] = 1; q = np.where(up > up.max() * .2, up, 0) * m; el = 90 - (q.sum(1) @ (np.arange(h // 2) + .5)) / q.sum() / h * 180
        t = np.exp(2j * np.pi * (np.arange(w) + .5) / w); az0 = np.angle((q.sum(0) @ t)) / (2 * np.pi) % 1                     # u du soleil dans la photo
        want = np.arctan2(az[0], -az[1]) / (2 * np.pi) % 1; a = np.roll(a, int(round((want - az0) * w)), 1); el = max(el, 12) if key != "night" else 52
        th = (np.arange(h) + .5) / h * np.pi; ph = (np.arange(w) + .5) / w * 2 * np.pi; s = np.array([np.cos(np.radians(el)) * np.sin(want * 2 * np.pi), np.sin(np.radians(el)), -np.cos(np.radians(el)) * np.cos(want * 2 * np.pi)])
        D = np.stack([np.sin(th)[:, None] * np.sin(ph), np.repeat(np.cos(th)[:, None], w, 1), -np.sin(th)[:, None] * np.cos(ph)], -1) @ s; lim = np.percentile(a[:h // 2].max(2), 97) * 2.2
        a = np.minimum(a, lim)                                       # disque et éblouissement retirés
        g = a.mean(2, keepdims=True); a = np.clip(g + (a - g) * sat, 0, None) * np.array(tint, np.float32); a = (a / a[:h // 2].mean()) ** con; wgt = (np.sin(th) * np.clip(np.cos(th), 0, 1))[:, None, None]; E = (a * wgt).sum() / (wgt.sum() * w * 3); a *= mean / E
        n = int(round(h * TOP / 180)); a = a[:n].astype(np.float32); pk = float(np.percentile(a, 99.95)); im = np.clip(np.sqrt(np.clip(a / pk, 0, 1)), 0, 1)
        big = np.stack([np.asarray(Image.fromarray(np.pad(im[..., c], ((0, 0), (8, 8)), "wrap")).resize((4096 + 32, n * 2), Image.LANCZOS))[:, 16:-16] for c in range(3)], -1); big = np.clip(big + (big - blur(big, 2)) * .9, 0, 1); big += (np.random.default_rng(1).random(big.shape) - .5) / 255
        Image.fromarray((np.clip(big, 0, 1) * 255 + .5).astype(np.uint8)).save(f"{OUT}/{key}.webp", quality=90, method=6)
        sm = Image.fromarray((np.clip(big, 0, 1) * 255 + .5).astype(np.uint8)); sm.resize((2048, n), Image.LANCZOS).save(f"{OUT}/{key}_s.webp", quality=88, method=6)
        hz = a[int(h * .47):int(h * .5)].mean((0, 1)); idx[key] = {"sun": [round(float(v), 4) for v in s], "k": round(pk, 4), "top": TOP, "hz": [round(float(v), 4) for v in hz]}; print(key, f"soleil {el:.1f}°", idx[key], os.path.getsize(f"{OUT}/{key}.webp") // 1024, os.path.getsize(f"{OUT}/{key}_s.webp") // 1024, "ko")
    json.dump(idx, open(f"{OUT}/index.json", "w"), separators=(",", ":"))
