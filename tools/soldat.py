#!/usr/bin/env python3
"""Fabrique les soldats du jeu à partir de la bibliothèque Microsoft Rocketbox (licence MIT, voir CREDITS.md).

  python -I tools/soldat.py <dossier> pieces|textures      (numpy, scipy, pillow)

<dossier> contient av/<personnage>/*.tga et les <personnage>.npz produits par soldat_fbx.py.
Le motif de camouflage d'origine est retiré : il ne reste que les plis, les coutures et l'usure, que le jeu colore avec ses propres camouflages.
"""
import json, os, sys, struct
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter as G

SRC, WHAT = sys.argv[1], sys.argv[2]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public")
M4, M3, M2, M1, M6 = "Military_Male_04", "Military_Male_03", "Military_Male_02", "Military_Male_01", "Military_Male_06"
P4, P2, F4, D1, W1 = "Police_Male_04", "Police_Male_02", "Fire_Male_04", "Delivery_Male_01", "Wood_Male_01"
LAYERS = ["lourd", "leger", "harnais", "poches", "tete", "t0", "t1", "t2", "t3", "t4", "t5", "cagoule", "barbe", "toile"]
HEADS = [(P4, "m173"), (M3, "sm004"), (M2, "sm024"), (M4, "sm005"), (M1, "sm002"), (M6, "sm021")]       # une tête par teint
# rectangle source (pixels, image de 2048) -> place dans l'image « tete » de 2048
HAT = {
    "casque": ((M4, "sm005_helmet"), (0, 0, 2048, 2048), (0, 0, 1024, 1024)), "masque": ((F4, "m135_mask"), (0, 0, 2048, 1024), (1024, 0, 2048, 512)),
    "cap0": ((W1, "m110_head"), (0, 1440, 2048, 2048), (1024, 512, 2048, 816)), "cap1": ((W1, "m110_head"), (0, 0, 700, 480), (1024, 816, 1374, 1056)), "cap2": ((W1, "m110_head"), (1330, 0, 2048, 480), (1374, 816, 1733, 1056)),
    "beret": ((P4, "m173_head"), (1130, 1290, 2048, 2048), (0, 1024, 612, 1529)), "lunettes": ((M3, "sm004_head"), (640, 1860, 1640, 2048), (0, 1540, 1000, 1728)),
    "pistolet": ((M3, "sm004_pistol"), (0, 0, 1024, 1024), (1740, 816, 2048, 1124)),
}
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 0) ** (1 / 2.4) - .055)


# ---------------------------------------------------------------- textures
def img(av, name, kind):
    d = f"{SRC}/av/{av}/"
    f = next(d + n for n in (f"{name}_{kind}.tga", f"{name}_{kind}_acu.tga") if os.path.exists(d + n))
    return np.asarray(Image.open(f).convert("RGB"), np.float32) / 255


def poly(shape, pts, s=2048 / 1500, soft=2.0):          # polygones relevés sur une vue de 1500 pixels
    i = Image.new("L", (shape[1], shape[0]))
    d = ImageDraw.Draw(i)
    for p in pts:
        d.polygon([(x * s, y * s) for x, y in p] if len(p) > 2 else [(p[0][0] * s, p[0][1] * s), (p[1][0] * s, p[0][1] * s), (p[1][0] * s, p[1][1] * s), (p[0][0] * s, p[1][1] * s)], fill=255)
    a = np.asarray(i, np.float32) / 255
    return G(a, soft) if soft else a


def height(n):                                        # relief intégré depuis la carte de normales
    nz = np.maximum(n[..., 2] * 2 - 1, .25)
    p, q = -(n[..., 0] * 2 - 1) / nz, (n[..., 1] * 2 - 1) / nz
    H, W = p.shape
    u, v = np.fft.fftfreq(W)[None] * 2 * np.pi, np.fft.fftfreq(H)[:, None] * 2 * np.pi
    d = u * u + v * v
    d[0, 0] = 1
    F = (-1j * u * np.fft.fft2(p) - 1j * v * np.fft.fft2(q)) / d
    F[0, 0] = 0
    return np.real(np.fft.ifft2(F))


def cavity(n):
    h, c = height(n), 0
    for s, w in ((3, .5), (8, .7), (22, .5)):
        d = h - G(h, s)
        c = c + w * np.tanh(d / (d.std() * 2.2 + 1e-6))
    return c


def neutral(col, n, m):
    """Ombre seule (moyenne 1) : chaque teinte du motif est ramenée à la même clarté, puis le relief est renforcé."""
    r = np.log(lin(col) + .004)
    y = np.log(lin(col) @ np.array([.2126, .7152, .0722]) + .004)
    a, b = G(r[..., 0] - r[..., 1], 1.2), G(r[..., 2] - r[..., 1], 1.2)
    q = lambda v: np.clip((v - np.percentile(v[m], 1)) / (np.ptp(np.percentile(v[m], [1, 99])) + 1e-6) * 40, 0, 39).astype(int)
    k = q(a) * 40 + q(b)
    s, c = (G(np.bincount(k[m], w, 1600).reshape(40, 40).astype(float), 1.3) for w in (y[m], None))
    res = y - (s / (c + 1e-3)).ravel()[k]
    res -= np.median(res[m])
    low = G(np.where(m, res, 0), 60) / (G(m.astype(float), 60) + 1e-3)
    return np.exp(np.clip(res - low * .8, -2.2, .75) * .72 + cavity(n) * .3)


BODY = {   # polygones : tissu camouflé, sangles par-dessus, peau, bottes, à effacer (écussons, noms)
    "lourd": ((M4, "sm005_body"), dict(
        camo=[[(0, 40), (460, 655)], [(1085, 40), (1500, 612)], [(470, 0), (1045, 168)], [(0, 712), (415, 1290)], [(1072, 712), (1500, 1290)], [(500, 1080), (1010, 1300)], [(560, 1290), (935, 1500)], [(1000, 0), (1045, 270)]],
        gear=[[(0, 334), (246, 324), (252, 356), (0, 368)], [(0, 392), (250, 388), (250, 420), (0, 428)], [(262, 340), (300, 326), (350, 334), (374, 362), (376, 402), (350, 440), (320, 450), (285, 438), (264, 400)], [(384, 318), (416, 372)], [(384, 400), (416, 446)], [(0, 0), (64, 152)], [(1440, 0), (1500, 152)]],
        boot=[[(80, 655), (360, 722)], [(1165, 612), (1455, 722)], [(362, 1060), (462, 1285)], [(1040, 1060), (1142, 1285)], [(310, 1282), (557, 1282), (557, 1350), (614, 1388), (614, 1500), (310, 1500)], [(937, 1282), (1190, 1282), (1190, 1500), (876, 1500), (876, 1398), (937, 1350)]],
        wipe=[[(218, 786), (310, 942)], [(1194, 786), (1310, 948)], [(700, 532), (792, 562)], [(832, 1390), (878, 1434)], [(908, 918), (988, 1034)]])),
    "leger": ((M3, "sm004_body"), dict(
        camo=[[(0, 78), (460, 655)], [(1085, 78), (1500, 655)], [(505, 0), (1045, 168)], [(0, 655), (450, 992)], [(1050, 655), (1500, 992)], [(500, 1080), (1010, 1300)], [(560, 1290), (935, 1500)]],
        gear=[[(0, 334), (246, 324), (252, 356), (0, 368)], [(0, 392), (250, 388), (250, 420), (0, 428)], [(262, 340), (300, 326), (350, 334), (374, 362), (376, 402), (350, 440), (320, 450), (285, 438), (264, 400)], [(384, 318), (456, 372)], [(384, 400), (456, 446)],
              [(1136, 340), (1170, 326), (1212, 334), (1236, 362), (1238, 402), (1212, 440), (1182, 450), (1150, 438), (1136, 400)], [(1248, 326), (1500, 334), (1500, 366), (1248, 358)], [(1248, 396), (1500, 388), (1500, 420), (1248, 432)], [(1085, 318), (1118, 372)], [(1085, 400), (1118, 446)], [(0, 78), (64, 152)], [(1440, 78), (1500, 152)]],
        skin=[[(0, 988), (380, 1262)], [(1104, 984), (1500, 1264)]],
        boot=[[(48, 0), (352, 80)], [(1150, 0), (1450, 80)], [(362, 1085), (462, 1285)], [(1040, 1060), (1142, 1285)], [(310, 1282), (557, 1282), (557, 1350), (614, 1388), (614, 1500), (310, 1500)], [(937, 1282), (1190, 1282), (1190, 1500), (876, 1500), (876, 1398), (937, 1350)]],
        wipe=[[(188, 748), (322, 888)], [(1178, 742), (1306, 886)], [(706, 528), (792, 560)], [(832, 1400), (878, 1444)]])),
    "harnais": ((M2, "sm024_body"), dict(
        camo=[[(0, 40), (460, 570)], [(1085, 40), (1500, 570)], [(472, 0), (1018, 1290)], [(0, 700), (452, 1290)], [(1072, 700), (1500, 1290)], [(490, 1290), (1020, 1420)]],
        gear=[[(670, 755), (700, 755), (700, 830), (650, 850), (640, 880), (475, 990), (455, 975), (600, 878), (660, 830), (672, 800)], [(800, 755), (832, 755), (838, 800), (850, 835), (905, 885), (1040, 970), (1030, 992), (880, 892), (860, 850), (800, 835)], [(700, 826), (800, 846)], [(600, 818), (690, 845)], [(836, 818), (910, 838)], [(280, 640), (445, 760)], [(1050, 640), (1210, 775)], [(465, 1050), (508, 1270)], [(990, 1040), (1040, 1270)], [(1418, 585), (1500, 740)], [(434, 370), (580, 870)], [(900, 370), (1050, 870)]],
        skin=[[(0, 1262), (372, 1500)], [(1128, 1262), (1500, 1500)]],
        boot=[[(46, 572), (372, 692)], [(1126, 572), (1428, 692)], [(366, 1060), (458, 1285)], [(1042, 1060), (1142, 1285)], [(310, 1300), (512, 1300), (634, 1412), (634, 1500), (310, 1500)], [(988, 1300), (1190, 1300), (1190, 1500), (866, 1500), (866, 1412)]],
        wipe=[[(212, 792), (306, 942)], [(1194, 796), (1308, 940)], [(728, 876), (780, 930)], [(602, 822), (664, 842)]])),
}


def rough(spec, base):
    return np.clip(base - G(spec.mean(-1), .8) * 1.1, .28, 1)


def fill(a, w):                                       # remplace une zone par ses alentours, en douceur
    k = 1 - w
    o = a.copy()
    for s in (60, 24, 9):
        d = G(k, s) + 1e-4
        o = np.stack([G(a[..., i] * k, s) / d for i in range(3)], -1) * (w[..., None]) + o * (1 - w[..., None]) if s == 60 else o
    return o


def body(name):
    (av, tx), P = BODY[name]
    c, n, s = (img(av, tx, k) for k in ("color", "normal", "specular"))
    w = poly(c.shape, P["wipe"], soft=1.5)
    flatn = np.array([.5, .5, 1.])
    camo, strap, boot = (poly(c.shape, P[k]) for k in ("camo", "gear", "boot"))
    skin = poly(c.shape, P["skin"]) if "skin" in P else np.zeros(c.shape[:2])
    boot *= 1 - skin
    camo = np.clip(camo - strap - skin - boot, 0, 1)
    Y = lin(c) @ np.array([.2126, .7152, .0722])
    dark = np.clip((.034 - G(Y, 5)) / .016, 0, 1) * (1 - camo) * (1 - skin) * (1 - boot)     # plastique noir : gardé tel quel
    white = np.clip((G(Y, 1.5) - .50) / .1, 0, 1) * (1 - camo) * (1 - skin) * (1 - boot)     # boucles blanches : passées en noir mat
    gear = np.clip(1 - camo - skin - boot - dark - white, 0, 1)
    n2 = n * (1 - w[..., None]) + flatn * w[..., None]
    m = (camo + gear > .5) & (c.max(-1) > .02) & (w < .1)
    sh = neutral(c, n2, m)
    sh = sh * (1 - w) + w * .92
    glove = poly(c.shape, [[(0, 1290), (335, 1500)], [(1165, 1290), (1500, 1500)]]) if "skin" not in P or name == "leger" else 0
    sh = sh * (1 - .42 * glove)                        # gants plus foncés que le reste de l'équipement
    rgb = np.repeat(np.clip(sh, 0, 2)[..., None] / 2, 3, 2)
    if skin.max() > 0:
        L = lin(c)
        k = skin > .9
        L = L / np.maximum(np.array([np.median(L[k][:, i]) for i in range(3)]), 1e-3)
        rgb = rgb * (1 - skin[..., None]) + np.clip(L, 0, 2) / 2 * skin[..., None]
    own = boot[..., None] * lin(c) * np.array([.50, .40, .30]) + dark[..., None] * lin(c) + white[..., None] * (.03 + .05 * lin(c))
    t = np.clip(boot + dark + white, 0, 1)[..., None]
    rgb = rgb * (1 - t) + own
    r = rough(s, .97) * (1 - boot) + boot * rough(s, .78)
    r = r * (1 - skin) + skin * .62
    r = r * (1 - dark - white) + (dark + white) * .5
    return rgb, n2, r, np.stack([camo, gear, skin], -1)


def cloth(av, tx, fabric, tint, base=.95):
    """Pièce d'équipement : tissu teinté (tint : 0 camouflage, 1 équipement), le reste garde sa couleur."""
    c, n, s = (img(av, tx, k) for k in ("color", "normal", "specular"))
    f = fabric(c)
    m = f > .5
    rgb = lin(c)
    if m.any():
        rgb = rgb * (1 - f[..., None]) + np.clip(neutral(c, n, m), 0, 2)[..., None] / 2 * f[..., None]
    w = np.zeros(c.shape)
    w[..., tint] = f
    return rgb, n, rough(s, base) * f + rough(s, .62) * (1 - f), w


def paste(dst, src, a, b):
    for d, s in zip(dst, src):
        x0, y0, x1, y1 = a
        k = s[y0:y1, x0:x1]
        ch = 1 if k.ndim == 2 else k.shape[2]
        out = [np.asarray(Image.fromarray(np.ascontiguousarray(k if ch == 1 else k[..., i]).astype(np.float32)).resize((b[2] - b[0], b[3] - b[1]), Image.LANCZOS)) for i in range(ch)]
        d[b[1]:b[3], b[0]:b[2]] = np.clip(out[0] if ch == 1 else np.stack(out, -1), 0, 1)


def blank(n=2048):
    N = np.zeros((n, n, 3), np.float32)
    N[...] = (.5, .5, 1)
    return np.zeros((n, n, 3), np.float32) + .02, N, np.full((n, n), .7, np.float32), np.zeros((n, n, 3), np.float32)


def lum(c):
    return lin(c) @ np.array([.2126, .7152, .0722])


def layer(k):
    if k < 3:
        return body(LAYERS[k])
    if k == 3:                                          # poches, étuis, casque audio
        L = blank()
        fab = lambda c: np.clip((G(lum(c), 4) - .045) / .02, 0, 1)
        A = cloth(M4, "sm005_equipment", fab, 1)
        paste(L, A, (960, 0, 2048, 1024), (960, 0, 2048, 1024))
        A = cloth(M1, "sm002_equipment", lambda c: np.zeros(c.shape[:2]), 1)
        A[0][:] *= np.array([.55, .5, .42])
        paste(L, A, (0, 0, 960, 1024), (0, 0, 960, 1024))
        A = cloth(M3, "sm004_equipment", fab, 1)
        paste(L, A, (0, 0, 2048, 1024), (0, 1024, 2048, 2048))
        return L
    if k == 4:
        L = blank()
        for q, ((av, tx), a, b) in HAT.items():
            if q == "casque":
                def fab(c):
                    f = np.clip((G(lum(c), 5) - .05) / .02, 0, 1)
                    f[:512] = 0
                    f[1290:] = 0
                    return f
                A = cloth(av, tx, fab, 0)
                Y = lum(img(av, tx, "color"))
                for x0, y0, x1, y1 in ((1240, 1130, 1380, 1200),):   # nom sur le bandeau
                    A[0][y0:y1, x0:x1] = G(A[0][y0:y1, x0:x1], (12, 12, 0))
                    A[1][y0:y1, x0:x1] = (.5, .5, 1)
            elif q.startswith("cap"):
                A = cloth(av, tx, lambda c: np.clip((G(lum(c), 5) - .02) / .02, 0, 1), 0)
            elif q == "beret":
                A = cloth(av, tx, lambda c: np.zeros(c.shape[:2]), 0)
                A[0][:] = A[0] * np.array([.62, .7, .7])
                A[2][:] = .95
            elif q == "masque":
                A = cloth(av, tx, lambda c: np.zeros(c.shape[:2]), 0)
                g = A[0] @ np.array([.3, .5, .2])
                A[0][:] = np.clip(g[..., None] * np.array([.62, .64, .62]), 0, .16)
                A[2][:] = np.clip(A[2] * .8, .3, .7)
            else:
                A = cloth(av, tx, lambda c: np.zeros(c.shape[:2]), 0)
                if q == "lunettes":
                    A[0][:] *= .5
                    A[2][:] = .22
            paste(L, A, a, b)
        L[0][1200:1300, 1600:1700], L[2][1200:1300, 1600:1700] = (.012, .015, .018), .08       # verre fumé
        L[0][1200:1300, 1700:1800], L[2][1200:1300, 1700:1800] = (.02, .02, .022), .55         # plastique noir
        L[0][1200:1300, 1800:1900], L[2][1200:1300, 1800:1900] = (.02, .12, .07), .1           # lentille verte
        return L
    if k < 11 or k == 12:                               # têtes et barbe
        av, tx = HEADS[k - 5] if k < 11 else (D1, "m112")
        c, n, s = (img(av, tx + "_head", q) for q in ("color", "normal", "specular"))
        r = np.clip(.74 - G(s.mean(-1), 1) * .7, .34, .8)
        yy, xx = np.mgrid[:2048, :2048]
        E = {"m173": (540, 1910), "sm004": (540, 1980), "sm024": (538, 1905), "sm005": (540, 1905), "sm002": (538, 1905), "sm021": (538, 1905), "m112": (0, 0)}[tx]
        e = np.clip((130 - np.hypot(xx - E[0], yy - E[1])) / 20, 0, 1)
        r = r * (1 - e) + .1 * e
        rgb = lin(c)
        if k == 12:                                     # poils seulement : l'opacité est dans le quatrième canal
            Y, sat = lum(c), c[..., 0] - c[..., 2]
            zone = poly(c.shape, [[(395, 505), (470, 520), (515, 610), (600, 560), (690, 540), (810, 540), (900, 560), (985, 610), (1030, 520), (1105, 505), (1112, 700), (1040, 870), (900, 960), (750, 1000), (600, 960), (460, 870), (388, 700)]], s=2048 / 1500 * .967, soft=26)
            hair = np.clip((.115 - G(Y, 2.2)) / .06, 0, 1) * zone
            return rgb, n, np.full(r.shape, .85), np.zeros(c.shape), np.clip(hair * 1.25, 0, 1)
        return rgb, n, r, np.zeros(c.shape)
    if k == 11:                                         # cagoule : tissu teinté comme l'équipement, contour des yeux en peau
        c, n, s = (img(P2, "m158_head", q) for q in ("color", "normal", "specular"))
        sk = np.clip((G(c[..., 0] - c[..., 2], 3) - .08) / .05, 0, 1)
        sk[:230] = 0
        eye = np.zeros(sk.shape)
        yy, xx = np.mgrid[:2048, :2048]
        eye = np.clip((150 - np.hypot(xx - 1022, yy - 124)) / 20, 0, 1)
        own = np.clip(sk + eye, 0, 1)
        m = (own < .05) & (c.max(-1) > .05)
        L = lin(c)
        t = np.array([np.median(L[sk > .9][:, i]) for i in range(3)])
        rgb = np.clip(neutral(c, n, m), 0, 2)[..., None] / 2 * .62 * (1 - own[..., None]) + np.clip(L / t, 0, 2) / 2 * sk[..., None] + L * eye[..., None]
        return rgb, n, rough(s, .97) * (1 - own) + .6 * sk + .1 * eye, np.stack([np.zeros(sk.shape), 1 - own, sk], -1)
    # toile : trame de tissu répétée, pour les pièces fabriquées ici (chapeau, foulard, sac)
    yy, xx = np.mgrid[:2048, :2048] / 2048
    rng = np.random.default_rng(4)
    f = np.fft.fft2(rng.normal(size=(2048, 2048)))
    u = np.hypot(np.fft.fftfreq(2048)[None], np.fft.fftfreq(2048)[:, None]) * 2048
    noise = lambda a, b: (lambda z: z / z.std())(np.real(np.fft.ifft2(f * np.exp(-(u / b) ** 2) * (1 - np.exp(-(u / a) ** 2)))))
    h = noise(3, 14) * 1.0 + noise(20, 60) * .35
    tr = np.sin(xx * 2 * np.pi * 220) * np.sin(yy * 2 * np.pi * 220)
    H = h * 2.4 + tr * .5 + noise(200, 500) * .3
    gx, gy = np.gradient(H, axis=1), np.gradient(H, axis=0)
    nn = np.stack([-gx, gy, np.ones_like(gx) * 1.0], -1)
    nn /= np.linalg.norm(nn, axis=-1)[..., None]
    sh = np.clip(1 + .10 * h + .08 * tr + .07 * noise(200, 500), .4, 1.6) / 2
    return np.repeat(sh[..., None], 3, 2).astype(np.float32), nn * .5 + .5, np.full(sh.shape, .95), np.zeros(sh.shape + (3,)) + np.array([0, 1, 0])


def textures(ks):
    os.makedirs(f"{OUT}/tex/soldat", exist_ok=True)
    for k in ks:
        r = layer(k)
        rgb, n, ro, w = r[:4]
        alpha = r[4] if len(r) > 4 else None
        q = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
        C = Image.fromarray(q(srgb(np.clip(rgb, 0, 1))))
        N = Image.fromarray(q(np.stack([n[..., 0], 1 - n[..., 1], ro], -1)))
        W = Image.fromarray(q(np.stack([w[..., 0], w[..., 1], alpha if alpha is not None else w[..., 2]], -1)))
        for size, tag in ((1024, "h"), (512, "b")):
            C.resize((size, size), Image.LANCZOS).save(f"{OUT}/tex/soldat/{LAYERS[k]}_c{tag}.webp", quality=84, method=6)
            N.resize((size, size), Image.LANCZOS).save(f"{OUT}/tex/soldat/{LAYERS[k]}_n{tag}.jpg", quality=84, subsampling=0, optimize=True)
        W.resize((512, 512), Image.BOX).save(f"{OUT}/tex/soldat/{LAYERS[k]}_m.webp", quality=80, method=6)
        print(LAYERS[k], "ok", flush=True)


# ---------------------------------------------------------------- pièces 3D
BONES = [("hips", 0, .95, 0), ("spine", 0, 1.08, 0), ("chest", 0, 1.25, 0), ("neck", 0, 1.49, 0), ("head", 0, 1.57, -.01), ("uaR", .195, 1.42, 0), ("faR", .195, 1.14, 0), ("haR", .195, .88, 0), ("uaL", -.195, 1.42, 0), ("faL", -.195, 1.14, 0), ("haL", -.195, .88, 0),
         ("thR", .1, .92, 0), ("shR", .1, .49, 0), ("foR", .1, .08, 0), ("thL", -.1, .92, 0), ("shL", -.1, .49, 0), ("foL", -.1, .08, 0)]
BI = {b[0]: i for i, b in enumerate(BONES)}
REST = {b[0]: np.array(b[1:]) for b in BONES}
unit = lambda v: v / (np.linalg.norm(v) + 1e-12)


def rot(axis, a):
    x, y, z = unit(np.asarray(axis, float))
    c, s = np.cos(a), np.sin(a)
    return np.array([[c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s], [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s], [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)]])


def about(R, p, t=(0, 0, 0)):
    M = np.eye(4)
    M[:3, :3] = R
    M[:3, 3] = np.asarray(p) - R @ p + t
    return M


def align(a, b):                                      # plus court chemin entre deux directions
    a, b = unit(a), unit(b)
    v = np.cross(a, b)
    return rot(v, np.arctan2(np.linalg.norm(v), a @ b)) if np.linalg.norm(v) > 1e-6 else np.eye(3)


class Char:
    """Personnage source, ramené au squelette du jeu : une matrice par os du jeu (pose bras écartés -> pose de repos)."""
    def __init__(self, n):
        z = np.load(f"{SRC}/{n}.npz")
        self.__dict__.update({k: z[k] for k in z.files})
        self.name = n
        self.J = {b.replace("Bip01 ", ""): h for b, h in zip(self.bones, self.heads)}
        self.mats = [str(m) for m in self.mats]
        J, T, K = self.J, {}, .95
        a, b = (REST["uaR"][1] - .92) / (J["R UpperArm"][1] - J["R Thigh"][1]), 0
        b = .92 - J["R Thigh"][1] * a
        tors = np.diag([K, a, K, 1.])
        tors[1, 3] = b
        tors[2, 3] = -J["R UpperArm"][2] * K * .5
        for k in ("hips", "spine", "chest", "neck"):
            T[k] = tors
        H = np.diag([.96, .96, .96, 1.])
        H[:3, 3] = REST["head"] - J["Head"] * .96
        T["head"] = H

        def seg(p, q, P, Q):                          # os p->q ramené sur P->Q, allongé dans l'axe seulement
            d, D = q - p, Q - P
            R, u, k = align(d, D), unit(d), np.linalg.norm(D) / np.linalg.norm(d)
            S = np.eye(3) * K + np.outer(u, u) * (k - K)
            M = np.eye(4)
            M[:3, :3] = R @ S
            M[:3, 3] = P - R @ S @ p
            return M
        for s in "RL":
            T["ua" + s] = seg(J[s + " UpperArm"], J[s + " Forearm"], REST["ua" + s], REST["fa" + s])
            T["fa" + s] = seg(J[s + " Forearm"], J[s + " Hand"], REST["fa" + s], REST["ha" + s])
            T["th" + s] = seg(J[s + " Thigh"], J[s + " Calf"], REST["th" + s], REST["sh" + s])
            T["sh" + s] = seg(J[s + " Calf"], J[s + " Foot"], REST["sh" + s], REST["fo" + s])
            t = J[s + " Toe0"] - J[s + " Foot"]
            R = align(np.array([t[0], 0, t[2]]), np.array([0, 0, -1.]))
            S = np.diag([K, .84, K])
            M = np.eye(4)
            M[:3, :3] = R @ S
            f = J[s + " Foot"]
            M[:3, 3] = np.array([REST["fo" + s][0], -.002, 0]) - R @ S @ np.array([f[0], 0, f[2]])
            T["fo" + s] = M
            kn = [J[f"{s} Finger{i}"] for i in (1, 2, 3, 4)]
            up, fw = unit(J[s + " Hand"] - np.mean(kn, 0)), kn[0] - kn[3]
            fw = unit(fw - up * (fw @ up))
            sd = np.cross(up, fw)
            A, B = np.stack([up, fw, sd], 1), np.stack([[0, 1, 0], [0, 0, -1], np.cross([0, 1, 0], [0, 0, -1])], 1)
            R = B @ A.T * .97
            M = np.eye(4)
            M[:3, :3] = R
            o = 1 if s == "R" else -1
            c = (J[s + " Hand"] + kn[1]) / 2                    # poignée posée contre la paume, à la racine des doigts
            c = c + up * ((J[s + " Hand"] - c) @ up - self.depth(s)) + o * sd * PALM
            M[:3, 3] = REST["ha" + s] + [-o * .03, -.066, -.008] - R @ c
            T["ha" + s] = M
        self.T = T
        self.curl()
        # os source -> os du jeu
        g = []
        for b in self.bones:
            b = b.replace("Bip01 ", "")
            s = b[0]
            g.append("hips" if b == "Pelvis" else "spine" if b in ("Spine", "Spine1") else "chest" if b == "Spine2" or "Clavicle" in b else "neck" if b == "Neck" else
                     "ua" + s if "UpperArm" in b else "fa" + s if "Forearm" in b else "ha" + s if "Hand" in b or "Finger" in b else "th" + s if "Thigh" in b else "sh" + s if "Calf" in b else "fo" + s if "Foot" in b or "Toe" in b else "head")
        self.g = np.array([BI[x] for x in g])
        W = np.zeros((len(self.v), len(BONES)))
        for i, k in enumerate(self.g):
            W[:, k] += self.W[:, i]
        self.GW = W / (W.sum(1)[:, None] + 1e-9)

    def depth(self, s):
        J = self.J
        up = unit(J[s + " Hand"] - np.mean([J[f"{s} Finger{i}"] for i in (1, 2, 3, 4)], 0))
        return (J[s + " Hand"] - J[f"{s} Finger2"]) @ up - .014

    def curl(self):                                    # referme les doigts autour d'une poignée (cylindre)
        idx, V, J = {b.replace("Bip01 ", ""): i for i, b in enumerate(self.bones)}, self.v.copy(), self.J
        D = [np.eye(4)] * len(self.bones)
        for s in "RL":
            o = 1 if s == "R" else -1
            h, kn = J[s + " Hand"], [J[f"{s} Finger{i}"] for i in (1, 2, 3, 4)]
            up = unit(h - np.mean(kn, 0))
            fw = kn[0] - kn[3]
            fw = unit(fw - up * (fw @ up))
            pal = np.cross(up, fw) * o
            C = np.array([-self.depth(s), PALM])         # centre du cylindre dans le plan (vers le poignet, vers la paume)
            flat = lambda p: np.array([(p - h) @ up, (p - h) @ pal])
            for f in (1, 2, 3, 4):
                M, r = np.eye(4), .021 + .0095
                if f == 1 and s == "R":
                    r = .040                            # index allongé vers la détente
                names = [f"{s} Finger{f}" + (str(j) if j else "") for j in range(3)]
                pts = [J[n] for n in names]
                pts.append(pts[2] + (pts[2] - pts[1]) * .8)
                for j, n in enumerate(names):
                    p, q = flat(M[:3, :3] @ pts[j] + M[:3, 3]), flat(M[:3, :3] @ pts[j + 1] + M[:3, 3])
                    d, L = C - p, np.linalg.norm(C - p)
                    a = np.arctan2(d[1], d[0]) + np.arcsin(min(1, r / L))   # tangente au cylindre, côté extérieur
                    cur = np.arctan2((q - p)[1], (q - p)[0])
                    t = (cur - a + np.pi) % (2 * np.pi) - np.pi
                    t = np.clip(t, 0, np.radians((80, 95, 60)[j]))
                    ax = np.cross(pal, up)                # tourne de « vers le bas » vers la paume
                    P = M[:3, :3] @ pts[j] + M[:3, 3]
                    M = about(rot(ax, t), P) @ M
                    D[idx[n]] = M
            M = np.eye(4)
            for j, (a, b, c) in enumerate(THUMB):         # pouce : (vers la paume, vers les doigts, torsion)
                n = f"{s} Finger0" + (str(j) if j else "")
                P = M[:3, :3] @ J[n] + M[:3, 3]
                M = about(rot(np.cross(pal, up), np.radians(a)) @ rot(pal * o, np.radians(b)) @ rot(up * o, np.radians(c)), P) @ M
                D[idx[n]] = M
        P = np.c_[V, np.ones(len(V))]
        self.v = np.einsum("vb,bij,vj->vi", self.W, np.array(D), P)[:, :3]
        q = np.einsum("vb,bij->vij", self.W, np.array(D)[:, :3, :3])
        self.n = np.einsum("lij,lj->li", q[self.lv], self.n)

    def pick(self, f):
        """f(comp, mat, os dominant, uv moyen) -> booléen par triangle"""
        TV = self.lv[self.T_]
        w = self.GW[TV].sum(1).argmax(1)
        uv = self.uv[self.T_].mean(1)
        mat = np.array([m.split("_", 1)[-1] for m in self.mats])[self.mat]
        return np.nonzero(f(self.comp, mat, w, np.c_[uv[:, 0], 1 - uv[:, 1]]))[0]


PALM, THUMB = .034, ((18, 0, 0), (10, -18, 0), (0, -28, 0))


def islands(uv, F):                                    # îlots de texture : pour donner au camouflage une échelle réelle
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    _, k = np.unique(np.round(uv * 8192).astype(int), axis=0, return_inverse=True)
    k = k.ravel()[F]
    e = np.r_[k[:, [0, 1]], k[:, [1, 2]]]
    return connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (k.max() + 1,) * 2), False)[1][k[:, 0]]


def make(c, tris, layer, remap=None, add=(0, 0), move=None, bone=None, cls=None):
    """Une pièce : sommets uniques, coordonnées d'image, échelle du camouflage, poids sur les os du jeu."""
    F = c.T_[tris]
    bad = np.linalg.norm(c.n[F], axis=2) < .1            # coins sans normale dans le modèle d'origine
    if bad.any():
        q = c.v[c.lv[F]]
        c.n[F[bad]] = np.repeat(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])[:, None], 3, 1)[bad]
    P, N, UV, W = c.v[c.lv[F]].reshape(-1, 3), c.n[F].reshape(-1, 3), c.uv[F].reshape(-1, 2).copy(), c.GW[c.lv[F]].reshape(-1, len(BONES))
    UV[:, 1] = 1 - UV[:, 1]
    tri = np.arange(len(P)).reshape(-1, 3)
    lab = islands(UV, tri)
    A3 = np.linalg.norm(np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]]), axis=1)
    d1, d2 = UV[tri[:, 1]] - UV[tri[:, 0]], UV[tri[:, 2]] - UV[tri[:, 0]]
    A2 = np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0])
    k = np.sqrt(np.bincount(lab, A3) / (np.bincount(lab, A2) + 1e-9))[lab]
    CU = UV * np.clip(k, .05, 6).repeat(3)[:, None]
    if remap:
        for a, b in remap:
            a, b = np.array(a) / 2048, np.array(b) / 2048
            m = (UV[tri].mean(1) >= a[:2] - 1e-3).all(1) & (UV[tri].mean(1) <= a[2:] + 1e-3).all(1)
            m = m.repeat(3)
            UV[m] = (UV[m] - a[:2]) / (a[2:] - a[:2]) * (b[2:] - b[:2]) + b[:2]
    if move is not None:
        P, N = move(P, N)
    if bone:
        W = np.zeros_like(W)
        W[:, BI[bone]] = 1
    return dict(P=P, N=N, U=UV, C=CU, W=W, L=np.full(len(P), layer), F=np.tile(np.array([*add, 1.]), (len(P), 1)), T=c.T)


def join(ps):
    return {k: ps[0]["T"] if k == "T" else np.concatenate([p[k] for p in ps]) for k in ps[0]}


def grid(P, add, bone, T, side=None, W=None, shade=1.):
    """Nappe de points [i, j] fabriquée ici, en toile ; normales lisses, texture à l'échelle réelle."""
    a, b = P.shape[:2]
    du, dv = np.gradient(P, axis=1), np.gradient(P, axis=0)
    closed = np.allclose(P[:, 0], P[:, -1], atol=1e-6)
    if closed:
        du[:, 0] = du[:, -1] = (P[:, 1] - P[:, -2]) / 2
    N = np.cross(du, dv)
    flip = np.sum(N * (P - P.mean((0, 1)) if side is None else np.array([0, side, 0]))) < 0
    if flip:
        N = -N
    N /= np.linalg.norm(N, axis=-1)[..., None] + 1e-9
    lu = np.cumsum(np.r_[0, np.linalg.norm(np.diff(P.mean(0) if not closed else P[a // 2], axis=0), axis=1)]) if closed else np.cumsum(np.r_[0, np.linalg.norm(np.diff(P[a // 2], axis=0), axis=1)])
    lv = np.cumsum(np.r_[0, np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1)])
    UV = np.stack(np.meshgrid(lu, lv), -1)
    i = np.arange(a * b).reshape(a, b)
    q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[:-1, :-1], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 3)
    if flip:
        q = q[:, ::-1]
    q = q.ravel()
    M = np.linalg.inv(T[bone])
    P, N, UV = (P.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3])[q], N.reshape(-1, 3)[q], UV.reshape(-1, 2)[q]
    w = np.zeros((len(q), len(BONES)))
    if W is None:
        w[:, BI[bone]] = 1
    else:
        w = W.reshape(-1, len(BONES))[q]
    return dict(P=P, N=N, U=UV / .25, C=UV, W=w, L=np.full(len(q), 13), F=np.tile(np.array([*add, shade]), (len(q), 1)), T=T)


def belt(C):                                          # ceinturon et porte-chargeurs du harnais, plaqués sur la veste
    v, c = C[M4], C[M2]
    q, k = c.v[c.lv[c.T_]], np.random.default_rng(1).dirichlet((.5, .5, .5), 40)      # points tirés sur la veste
    B = np.einsum("ka,taj->tkj", k, q).reshape(-1, 3)
    B = B[(np.abs(B[:, 0]) < .24) & (B[:, 1] > .98) & (B[:, 1] < 1.10)]
    th = np.linspace(0, 2 * np.pi, 49)
    a = np.arctan2(B[:, 0], -B[:, 2]) % (2 * np.pi)
    R = np.array([np.hypot(B[:, 0], B[:, 2])[np.abs((a - t + np.pi) % (2 * np.pi) - np.pi) < .16].max() for t in th])
    from scipy.ndimage import gaussian_filter1d as g1
    R[-1] = R[0]
    R = g1(R[:-1], 1.5, mode="wrap")
    R = np.r_[R, R[0]]
    Ma = c.T["spine"]
    g = np.array([np.stack([(R + o) * np.sin(th), np.full_like(th, y), -(R + o) * np.cos(th)], -1) for y, o in ((1.075, -.004), (1.074, .006), (1.071, .0085), (1.029, .0085), (1.026, .006), (1.025, -.004))])
    out = [grid(g @ Ma[:3, :3].T + Ma[:3, 3], (0, 0), "spine", c.T, shade=.8)]
    for k, dy, scale in ((8, .01, 1), (30, .01, 1), (52, .01, 1), (65, .0, .95), (2, .0, .85)):
        p = make(v, v.pick(lambda q, m, w, uv: (m == "equipment") & (q == k)), 3, [((0, 0, 2048, 2048), (0, 0, 2048, 1024))], bone="spine")
        P = p["P"]
        o = (P.min(0) + P.max(0)) / 2
        d = unit(np.array([o[0], 0, o[2]]))
        t = np.arctan2(d[0], -d[2]) % (2 * np.pi)
        P = (P - o) * scale
        q = P @ d
        gap = np.interp(t, th, R) + .004 - q.min()      # le dos de la poche touche le ceinturon
        p["P"] = P + d * gap + [0, o[1] + dy, 0]
        out.append(p)
    return out


def hat3d(T):                                         # chapeau de brousse : calotte, bandeau à passants, bord ondulé
    th = np.linspace(0, 2 * np.pi, 45)
    prof = [(1.822, .02), (1.821, .35), (1.817, .62), (1.806, .84), (1.794, .93), (1.770, .985), (1.735, 1.02), (1.716, 1.04), (1.713, 1.05)]
    s, c = np.sin(th), np.cos(th)
    rx, rz, z0 = .089, .108, -.025
    wob = 1 + .012 * np.sin(th * 3 + 1) + .008 * np.sin(th * 7)
    cr = np.array([np.stack([rx * k * wob * s, np.full_like(s, y) + .003 * np.sin(th * 5 + y * 40) * k, z0 + rz * k * wob * c], -1) for y, k in prof])
    out = [grid(cr, (1, 0), "head", T)]
    band = np.array([np.stack([rx * k * wob * s, np.full_like(s, y), z0 + rz * k * wob * c], -1) for y, k in ((1.741, 1.0), (1.741, 1.045), (1.722, 1.062), (1.722, 1.0))])
    out.append(grid(band, (1, 0), "head", T, shade=.82))
    droop = .012 + .020 * np.abs(s) ** 1.5 * -1 + .010 * np.sin(th * 2 + .6) + .005 * np.sin(th * 5)
    def rim(off, sh, fl):
        g = []
        for k in (0, .12, .35, .6, .85, .97, 1.0):
            e = .066 * k
            y = 1.716 - .010 * k - (.020 + droop) * k ** 1.7 + off * (1 - (k > .99))
            g.append(np.stack([(rx * 1.05 * wob + e) * s, y, z0 + (rz * 1.05 * wob + e) * c], -1))
        return grid(np.array(g), (1, 0), "head", T, side=fl, shade=sh)
    return join(out + [rim(.0022, 1., 1), rim(-.0022, .62, -1)])


def scarf(C, heads):                                  # foulard : tissu drapé du nez jusqu'au col, en plis obliques
    c = C[M4]
    T = c.T
    n = 73
    th = np.linspace(0, 2 * np.pi, n)                    # 0 : devant (-z), sens vers la droite
    pts = []
    for nm, _ in heads:
        h = C[nm]
        m = np.array([x.split("_", 1)[-1] for x in h.mats])[h.mat]
        P = h.v[np.unique(h.lv[h.T_[(m == "head") & (h.comp == 0)]])]
        pts.append(P @ T["head"][:3, :3].T + T["head"][:3, 3])
    P = np.concatenate(pts)
    cz = lambda y: np.interp(y, [1.44, 1.52, 1.60, 1.66], [-.005, -.012, -.030, -.032])
    rows = np.linspace(0, 1, 17)
    front = np.clip(np.cos(th), 0, 1) ** .7
    top = 1.572 + .066 * front + .010 * np.exp(-((np.minimum(th, 2 * np.pi - th)) / .25) ** 2)
    bot = 1.445 - .030 * np.clip(np.cos(th), 0, 1) ** 3
    R = np.zeros((len(rows), n))
    ang, S = np.arctan2(P[:, 0], -(P[:, 2] - cz(P[:, 1]))) % (2 * np.pi), np.hypot(P[:, 0], P[:, 2] - cz(P[:, 1]))
    for i, t in enumerate(rows):
        y = top + (bot - top) * t
        for j in range(n):
            k = (np.abs((ang - th[j] + np.pi) % (2 * np.pi) - np.pi) < .17) & (np.abs(P[:, 1] - y[j]) < .014)
            R[i, j] = S[k].max() if k.any() else 0
    for i in range(1, len(rows)):                        # le tissu tombe : il ne rentre jamais franchement sous le menton
        R[i] = np.maximum(R[i], R[i - 1] - .006)
    from scipy.ndimage import gaussian_filter1d as g1
    R = g1(np.maximum(R, g1(R, 2.0, axis=1, mode="wrap")), 1.2, axis=1, mode="wrap")
    R[:, -1] = R[:, 0]
    t = rows[:, None]
    fold = lambda a, b, p, w: w * (1 - np.abs(np.sin(a * th[None] + b * t + p))) ** 1.6
    puff = np.sin(np.clip(t * 1.05, 0, 1) * np.pi) ** .6
    R = R + .006 + puff * (fold(1, 7.5, .3, .017) + fold(2, -9, 1.4, .010) + fold(3, 13, 2.2, .006)) + .030 * t ** 2.2
    R[-1] -= .022
    y = top + (bot - top) * t + .004 * np.sin(5 * th)[None] * t
    G3 = np.stack([R * np.sin(th), y, cz(y) - R * np.cos(th)], -1)
    G3[:, -1] = G3[:, 0]
    lip = G3[0].copy()                                    # bord replié vers l'intérieur
    lip[:, [0]] *= .93
    lip[:, 2] = (lip[:, 2] - cz(top)) * .93 + cz(top)
    lip[:, 1] -= .006
    G3 = np.concatenate([lip[None], G3])
    w = np.zeros(G3.shape[:2] + (len(BONES),))
    k = np.clip((G3[..., 1] - 1.47) / .13, 0, 1)
    k = k * k * (3 - 2 * k)
    w[..., BI["head"]], w[..., BI["neck"]], w[..., BI["chest"]] = k * .9 + .02, (1 - k) * .45 + .05, (1 - k) * .55
    w /= w.sum(-1)[..., None]
    return grid(G3, (1, 0), "head", T, W=w)


def pieces():
    C = {n: Char.__new__(Char) for n in (M1, M2, M3, M4, M6, P2, P4, F4, D1, W1)}
    for n, c in C.items():
        z = np.load(f"{SRC}/{n}.npz")
        c.T_ = z["T"]
        c.__init__(n)
    H = BI["head"]
    mouth = lambda uv: (uv[:, 0] < .30) & (uv[:, 1] > .6)
    out = {}
    # corps et gilets
    for n, l, drop in ((M4, 0, ()), (M3, 1, (45, 1)), (M2, 2, ())):
        c = C[n]
        gl = [BI["haR"], BI["haL"]] if n == M2 else []
        ps = [make(c, c.pick(lambda k, m, w, uv: (m == "body") & ~np.isin(k, drop) & (w != H) & ~np.isin(w, gl)), l)]
        if gl:                                          # mêmes gants que les autres tenues
            ps.append(make(C[M4], C[M4].pick(lambda k, m, w, uv: (m == "body") & np.isin(w, gl)), 0))
        e = c.pick(lambda k, m, w, uv: (m == "equipment") & ~np.isin(k, drop) & (w != H))
        if len(e):
            ps.append(make(c, e, 3, [((0, 0, 2048, 2048), (0, 0, 2048, 1024) if n == M4 else (0, 1024, 2048, 2048))]))
        e = c.pick(lambda k, m, w, uv: (m == "pistol") & (w != H))
        if len(e):
            ps.append(make(c, e, 4, [((0, 0, 2048, 2048), HAT["pistolet"][2])]))
        if gl:
            ps += belt(C)
        out["corps" + str(l)] = join(ps)
        ar = [BI[a + s] for a in ("ua", "fa", "ha") for s in "RL"]
        ps = [make(c, c.pick(lambda k, m, w, uv: (m == "body") & ~np.isin(k, drop) & np.isin(w, [a for a in ar if a not in gl])), l)]
        if gl:
            ps.append(make(C[M4], C[M4].pick(lambda k, m, w, uv: (m == "body") & np.isin(w, gl)), 0))
        out["bras" + str(l)] = join(ps)
    # têtes
    no = {M1: (20, 19, 34), M3: (18, 26, 34), M2: (2,), M6: (1,)}
    for i, (n, _) in enumerate(HEADS):
        c = C[n]
        f = c.pick(lambda k, m, w, uv: (m == "head") & ~np.isin(k, no.get(n, ())) & ~mouth(uv) & (uv[:, 1] < (.69 if n != P4 else 1)) | (m == "head") & np.isin(w, [H]) & (k != 0) & (uv[:, 0] < .33) & (uv[:, 1] > .8) & ~np.isin(k, no.get(n, ())))
        if n == P4:
            f = c.pick(lambda k, m, w, uv: (m == "head") & ~np.isin(k, (27, 39, 40)) & (~mouth(uv) | (k != 0)))
        out[f"tete{i}"] = make(c, f, 5 + i)
    c = C[P2]
    out["cagoule"] = make(c, c.pick(lambda k, m, w, uv: (m == "head")), 11)
    c = C[D1]
    puff = lambda P, N: (P + N * .0035, N)
    out["barbe"] = make(c, c.pick(lambda k, m, w, uv: (m == "head") & (k == 0) & (uv[:, 0] > .26) & (uv[:, 0] < .74) & (uv[:, 1] > .34) & (uv[:, 1] < .7)), 12, move=puff)
    # coiffures et accessoires
    hat = lambda q: [((np.array(HAT[q][1])), HAT[q][2])]
    c = C[M4]
    tb = (21, 31, 35, 32, 19, 22, 23, 24, 25, 36)            # un tube des jumelles, recopié de l'autre côté
    nv = tb + (41, 42, 43, 40, 39, 44, 45, 46, 47, 48)
    out["casque"] = make(c, c.pick(lambda k, m, w, uv: (m == "helmet") & ~np.isin(k, nv)), 4, hat("casque"), bone="head")
    piv = np.array([0, 1.757, -.147])

    def flip(P, N):
        R = rot([1, 0, 0], np.radians(78))
        return (P - piv) @ R.T + piv + [0, .012, .004], N @ R.T
    f = c.pick(lambda k, m, w, uv: np.isin(k, nv))
    one = make(c, f, 4, hat("casque"), bone="head", move=flip)
    tube = make(c, c.pick(lambda k, m, w, uv: np.isin(k, tb)), 4, hat("casque"), bone="head", move=flip)
    for a in ("P", "N"):
        tube[a] = tube[a] * [-1, 1, 1]
        tube[a] = tube[a].reshape(-1, 3, 3)[:, ::-1].reshape(-1, 3)
    for a in ("U", "C"):
        tube[a] = tube[a].reshape(-1, 3, 2)[:, ::-1].reshape(-1, 2)
    out["vision"] = join([one, tube])
    c = C[M1]
    out["micro"] = make(c, c.pick(lambda k, m, w, uv: (m == "equipment") & (w == H)), 3, [((0, 0, 2048, 2048), (0, 0, 2048, 1024))], bone="head")
    c = C[W1]
    out["casquette"] = make(c, c.pick(lambda k, m, w, uv: (m == "head") & (k == 0) & ((uv[:, 0] > .19) & (uv[:, 1] > .7) | (uv[:, 1] < .235) & ((uv[:, 0] < .34) | (uv[:, 0] > .65)))), 4,
                            [(HAT[q][1], HAT[q][2]) for q in ("cap0", "cap1", "cap2")], bone="head", move=lambda P, N: ((P - [0, 1.72, 0]) * 1.03 + [0, 1.722, 0], N))
    c = C[P4]
    out["beret"] = make(c, c.pick(lambda k, m, w, uv: k == 27), 4, hat("beret"), bone="head")
    c = C[M3]
    out["lunettes"] = make(c, c.pick(lambda k, m, w, uv: np.isin(k, (18, 26, 34))), 4, hat("lunettes"), bone="head")
    c = C[F4]
    a = make(c, c.pick(lambda k, m, w, uv: (m == "mask") & (w == H)), 4, [((0, 0, 2048, 2048), HAT["masque"][2])], bone="head")
    b = make(c, c.pick(lambda k, m, w, uv: (m == "opacity") & (k == 10)), 4, bone="head")
    b["U"][:] = np.array([1650, 1250]) / 2048
    out["masque"] = join([a, b])
    out["chapeau"], out["foulard"] = hat3d(C[M4].T), scarf(C, HEADS)
    # sac à dos : la sacoche à rabat du gilet, agrandie, avec poches et couchage roulé
    c = C[M4]

    def pouch(k, at, size, yaw, add=(1, 0)):
        t = c.pick(lambda q, m, w, uv: (m == "equipment") & (q == k))
        p = make(c, t, 3, [((0, 0, 2048, 2048), (0, 0, 2048, 1024))], add=add, bone="chest")
        P, N = p["P"], p["N"]
        T = P.reshape(-1, 3, 3)
        nn = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]).sum(0)
        R = rot([0, 1, 0], -np.arctan2(nn[0], nn[2]))
        P, N = P @ R.T, N @ R.T
        lo, hi = P.min(0), P.max(0)
        S = np.array(size) / (hi - lo)
        P, N = (P - (lo + hi) / 2) * S, N / S
        Y = rot([0, 1, 0], yaw)
        M = np.linalg.inv(c.T["chest"])                 # position voulue dans la pose de repos du jeu
        p["P"], p["N"] = (P @ Y.T + at) @ M[:3, :3].T + M[:3, 3], N @ Y.T
        p["C"] = p["C"] * np.mean(S)
        return p
    ps = [pouch(2, (0, 1.265, .235), (.31, .40, .20), 0), pouch(65, (0, 1.19, .345), (.22, .19, .085), 0), pouch(65, (.165, 1.19, .225), (.12, .22, .075), np.pi / 2), pouch(65, (-.165, 1.19, .225), (.12, .22, .075), -np.pi / 2)]
    th, x = np.meshgrid(np.linspace(0, 2 * np.pi, 21), np.array([-.175, -.172, -.16, -.12, -.105, -.09, -.04, 0, .04, .09, .105, .12, .16, .172, .175]))
    r = np.select([np.abs(x) > .174, np.abs(x) > .171, np.abs(np.abs(x) - .105) < .005], [.012, .040, .044], .050) + .0016 * np.sin(th * 5 + x * 60)
    ps.append(grid(np.stack([x, 1.032 + r * np.cos(th), .225 + r * np.sin(th)], -1), (1, 0), "chest", c.T))
    for sx in (-.105, .105):                            # sangles du couchage
        th, x = np.meshgrid(np.linspace(0, 2 * np.pi, 21), np.array([-.014, -.0135, .0135, .014]))
        r = np.where(np.abs(x) > .0138, .042, .049)
        ps.append(grid(np.stack([x + sx, 1.032 + r * np.cos(th), .225 + r * np.sin(th)], -1), (0, 0), "chest", c.T, shade=.7))
    out["sac"] = join(ps)
    return out, {n: C[n].T for n in C}


def save(out):
    """Fichier intermédiaire lu par soldat_lod.mjs."""
    blob, heads = b"", []
    for k, p in out.items():
        N = p["N"] / (np.linalg.norm(p["N"], axis=1)[:, None] + 1e-9)
        top = np.argsort(-p["W"], 1)[:, :4]
        w = np.take_along_axis(p["W"], top, 1)
        w[w < .02] = 0
        w = np.round(w / w.sum(1)[:, None] * 255)
        w[:, 0] += 255 - w.sum(1)
        top[w == 0] = 0
        rec = np.concatenate([np.round(p["P"] * 16000), np.round(N * 127), np.round(np.clip(p["U"], 0, 4) * 16000), np.round(p["C"] * 8000), top, w, p["L"][:, None], np.round(p["F"] * 255)], 1).astype(np.int32)
        u, inv = np.unique(rec, axis=0, return_inverse=True)
        F = inv.ravel().reshape(-1, 3)
        F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
        M = [np.round(p["T"][b[0]][:3].T.ravel(), 6).tolist() for b in BONES]
        heads.append(dict(name=k, nv=len(u), nt=len(F), m=M))
        blob += u.astype("<i4").tobytes() + F.astype("<u4").tobytes()
        print(k, len(u), "sommets", len(F), "triangles")
    j = json.dumps(heads).encode()
    open(f"{SRC}/soldat.raw", "wb").write(struct.pack("<I", len(j)) + j + blob)


if WHAT == "pieces":
    save(pieces()[0])
if WHAT == "textures":
    textures([int(a) for a in sys.argv[3:]] or range(len(LAYERS)))
