"""L'Île : la grande map du Battle Royale. 500 x 500 m, carrée mais aux côtes découpées, beaucoup de relief.

Centre : Tour ORIS et place VOLTAR, grande ville au sud. Nord-est : le lac, puis les monts. Nord-ouest : le village.
Ouest : collines. Sud-est : dunes. Partout : forêts, maisons isolées, tours de guet ; des plages tout autour.
Mêmes repères que maps.py : x vers l'est, z vers le sud, y vers le haut, l'eau est à WATER.
`python3 island.py` calcule la map et l'écrit dans ile.json, que le serveur charge directement.
"""
import json
import math
import os

from maps import E, Q, W, Map
from ouvrages import light_house, look_out, work

HX, HZ, STEP = 250, 250, 2.5
WATER, WADE = -.6, -1.85              # surface de l'eau, fond praticable (au-delà on nage)
TOWER = (-7, -13)
F = 3.5                               # hauteur d'un étage en ville
FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ile.json")
SIDE, ROUND = 214, 3.4                # demi-côté de l'île et arrondi des coins (carré parfait à l'infini)
MOUNT, DUNES, WEST = (168, -168), (150, 150), (-188, 8)
VILLAGE = (-55, -138)                 # décalage du village (bâti autour de x -95, z -2)


def lake_poly():
    """Lac au nord-est du centre : rives arrondies, deux anses."""
    pts = []
    for i in range(28):
        a = i / 28 * 2 * math.pi
        r = 37 + 7 * math.sin(3 * a + .8) + 4 * math.sin(5 * a + 2.1) + 3 * math.cos(2 * a)
        pts.append((88 + math.cos(a) * r * 1.22, -94 + math.sin(a) * r * .92))
    return pts


LAKE = lake_poly()
PADS = [
    (-140, 36, 28, 128, 0, 9),        # grande ville
    (-36, -42, 22, 36, 0, 9),         # place de la Tour ORIS
    (-189, -166, -110, -114, 2.2, 10),  # village
]
# routes : points, largeur, genre (a : asphalte, d : terre)
ROADS = [
    ([(-13, 22), (-13, 40)], 8, "a"),
    ([(22, -10), (48, -18), (70, -34), (96, -44), (126, -40), (150, -24), (176, -6)], 7, "a"),
    ([(-20, -42), (-34, -70), (-62, -96), (-96, -118), (-112, -132)], 6, "a"),
    ([(28, 82), (58, 92), (92, 108), (122, 128), (140, 146)], 5, "d"),
    ([(-140, 82), (-162, 70), (-182, 46), (-190, 20)], 5, "d"),
    ([(-150, -114), (-170, -80), (-186, -40), (-190, -4)], 4, "d"),
    ([(126, -40), (138, -78), (130, -118)], 4, "d"),
]
STREETS = (-99, -56, -13)
AVENUES = [([(x, 38), (x, 126)], 8, "a") for x in STREETS] + [([(-138, z), (26, z)], 8, "a") for z in (66, 98)]
PAVED = [(-139, 37, 27, 127), (-34, -40, 20, 24)]
FOGS = [[160, 4, 52, 66, .03], [-24, -176, 58, 34, .024], [-176, 168, 34, 30, .022]]      # sous-bois brumeux : centre, rayons, densité


def _hash(ix, iz, s):
    n = (ix * 374761393 + iz * 668265263 + s * 982451653) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff) / 65535


def noise(x, z, s=1):
    ix, iz = math.floor(x), math.floor(z)
    u, v = x - ix, z - iz
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    a, b, c, d = _hash(ix, iz, s), _hash(ix + 1, iz, s), _hash(ix, iz + 1, s), _hash(ix + 1, iz + 1, s)
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v


def fbm(x, z, s=1, o=4):
    t, a, n = 0, .5, 0
    for i in range(o):
        t += noise(x, z, s + i) * a
        n += a
        a, x, z = a * .5, x * 2.03 + 11.3, z * 2.03 + 7.7
    return t / n


def smooth(a, b, v):
    v = max(0, min(1, (v - a) / (b - a)))
    return v * v * (3 - 2 * v)


def seg(x, z, pts):
    """Distance à une ligne brisée."""
    best = 1e9
    for (ax, az), (bx, bz) in zip(pts, pts[1:]):
        dx, dz = bx - ax, bz - az
        t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
        best = min(best, math.hypot(x - ax - dx * t, z - az - dz * t))
    return best


def inner(x, z, poly):
    """Distance au contour, positive à l'intérieur."""
    best, inn = 1e9, False
    ax, az = poly[-1]
    for bx, bz in poly:
        dx, dz = bx - ax, bz - az
        t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)
        t = 0 if t < 0 else 1 if t > 1 else t
        px, pz = x - ax - dx * t, z - az - dz * t
        d = px * px + pz * pz
        if d < best:
            best = d
        if (az > z) != (bz > z) and x < ax + (z - az) / (bz - az) * (bx - ax):
            inn = not inn
        ax, az = bx, bz
    return math.sqrt(best) if inn else -math.sqrt(best)


def coast(x, z):
    """Distance au rivage, positive à terre : carré aux coins arrondis, criques et caps."""
    ax, az = abs(x) / SIDE, abs(z) / SIDE
    r = (ax ** ROUND + az ** ROUND) ** (1 / ROUND)
    return (1 - r) * SIDE + (fbm(x * .009, z * .009, 5) - .5) * 44 + (fbm(x * .03, z * .03, 6) - .5) * 9


def pad_far(x, z, p):
    return math.hypot(max(p[0] - x, 0, x - p[2]), max(p[1] - z, 0, z - p[3]))


def shore(x, z):
    """1 à l'intérieur des terres, 0 en pleine mer."""
    return smooth(-4, 7, coast(x, z))


def lake(x, z):
    """Moins de 1 dans le lac."""
    return 1 - (inner(x, z, LAKE) + (noise(x * .07, z * .07, 8) - .5) * 5) / 20


def ridged(x, z, s, o=4):
    return (1 - abs(2 * fbm(x, z, s, o) - 1)) ** 1.7


def zone(x, z):
    """Part de chaque sol : glace, sable, cendre (0 à 1). Ici : plages et dunes, ni glace ni cendre."""
    w = (fbm(x * .03, z * .03, 21) - .5) * 30
    beach = smooth(30, 14, coast(x, z) + w * .25)
    dunes = smooth(95, 62, math.hypot(x - DUNES[0], z - DUNES[1]) + w)
    return 0, max(beach, dunes), 0


def raw(x, z):
    """Relief : collines partout, vagues, monts au nord-est, collines hautes à l'ouest, dunes au sud-est."""
    _, sand, _ = zone(x, z)
    dn = smooth(95, 62, math.hypot(x - DUNES[0], z - DUNES[1]) + (fbm(x * .03, z * .03, 21) - .5) * 30)
    h = 3 + (fbm(x * .0105, z * .0105, 3) - .42) * 26 + (fbm(x * .034, z * .034, 9) - .5) * 6 + ridged(x * .019, z * .019, 17) ** 1.4 * 7
    m = smooth(118, 34, math.hypot(x - MOUNT[0], z - MOUNT[1]))                                 # les monts
    h += m * (16 + 36 * ridged(x * .017, z * .017, 31) + 10 * fbm(x * .05, z * .05, 33))
    wv = smooth(84, 18, abs(x - WEST[0])) * smooth(150, 90, abs(z - WEST[1]))                   # collines de l'ouest
    h += wv * (9 + 20 * ridged(x * .021, z * .021, 41))
    u = x * .8 + z * .38 + fbm(x * .02, z * .02, 43) * 26                                       # dunes : crêtes poussées par le vent
    k = (u / 24) % 1
    h = h * (1 - dn * .8) + dn * (2.2 + ((k / .7 if k < .7 else (1 - k) / .3) ** 1.35 * 8.5 * (.4 + fbm(x * .018, z * .018, 45))))
    return max(.4, h) if h > 0 else .4 + h * .1


def calm(x, z):
    """Relief qui se calme en approchant des zones bâties."""
    h = raw(x, z)
    for p in PADS:
        d = pad_far(x, z, p)
        if d < 75:
            h = p[4] + (h - p[4]) * (1 - .85 * (1 - smooth(p[5], 75, d)))
    d = -inner(x, z, LAKE)                                      # cuvette du lac : berges en pente douce
    if d < 60:
        h = 1.6 + (h - 1.6) * smooth(4, 60, d) ** 1.3
    return h


def height(x, z):
    h = calm(x, z)
    for p in PADS:
        d = pad_far(x, z, p)
        if d < p[5]:
            h += (p[4] - h) * (1 - smooth(0, p[5], d))
    for p, w, k in ROADS:                                       # talus adoucis le long des routes
        d = seg(x, z, p)
        if d < w / 2 + 6:                                       # la route suit le relief, sans ses bosses
            a = (calm(x + 5, z) + calm(x - 5, z) + calm(x, z + 5) + calm(x, z - 5)) / 4
            h += (a - h) * (1 - smooth(w / 2, w / 2 + 6, d))
    q = lake(x, z)
    if q < 1.25:
        h += (-5.2 + 4.7 * smooth(.4, 1.0, q) - h) * smooth(1.25, .97, q)
    c = coast(x, z)
    land = smooth(7, 34, c)                                     # les collines descendent vers la plage
    h = .55 + c * .02 + (h - .55 - c * .02) * land
    s = smooth(-4, 7, c)
    return h * s + (-4.6) * (1 - s) ** 1.2


# ==========================================================================
class Island(Map):
    def __init__(self):
        super().__init__("ile", "L'Île", "500 m de côté : tour au centre, grande ville, lac, village, forêts, monts et dunes", HX, HZ, "island", {"m": "grass"}, 11)
        self.ox = self.oz = 0                                   # décalage du lieu en cours de construction
        self.n, self.m = int(2 * HX / STEP) + 1, int(2 * HZ / STEP) + 1
        self.hgt = [round(height(-HX + i * STEP, -HZ + j * STEP) * 100) for j in range(self.m) for i in range(self.n)]
        self.loot, self.lifts, self.taken = [], [], []
        self.works, self.under, self.holes, self.pools, self.watch, self.rail = [], [], [], [], [], None      # voir ouvrages.py

    def move(self, dx=0, dz=0):
        self.ox, self.oz = dx, dz
        return self

    def box(self, x, z, *a, **k):
        super().box(x + self.ox, z + self.oz, *a, **k)

    def prop(self, kind, x, z, *a, **k):
        super().prop(kind, round(x + self.ox, 3), round(z + self.oz, 3), *a, **k)

    def light(self, x, y, z, *a):
        super().light(x + self.ox, y, z + self.oz, *a)

    def y(self, x, z):
        fx, fz = (x + self.ox + HX) / STEP, (z + self.oz + HZ) / STEP
        i, j = min(self.n - 2, max(0, int(fx))), min(self.m - 2, max(0, int(fz)))
        u, v, H, k = fx - i, fz - j, self.hgt, j * self.n + i
        if u + v <= 1:
            return (H[k] + (H[k + 1] - H[k]) * u + (H[k + self.n] - H[k]) * v) / 100
        a = H[k + self.n + 1]
        return (a + (H[k + self.n] - a) * (1 - u) + (H[k + 1] - a) * (1 - v)) / 100

    # ---- butin : genre 0 au sol, 1 coffre, 2 caisse de munitions, 3 coffre rare
    def spot(self, x, z, y=None, kind=0, r=0):
        self.loot.append([round(x + self.ox, 2), round(self.y(x, z) if y is None else y, 2), round(z + self.oz, 2), kind, round(r, 2)])

    def free(self, x0, z0, x1, z1):
        self.taken.append((x0 + self.ox, z0 + self.oz, x1 + self.ox, z1 + self.oz))

    def open(self, x, z, m=1.0):
        return all(x < a - m or x > c + m or z < b - m or z > d + m for a, b, c, d in self.taken) and all(seg(x, z, p) > w / 2 + m for p, w, k in ROADS) and all(not (p[0] - 1 < x < p[2] + 1 and p[1] - 1 < z < p[3] + 1) for p in (PADS[0], PADS[1], PADS[2]))

    def plate(self, x0, z0, x1, z1, top, holes=(), th=.25, m="concrete", t=None):
        """Dalle percée de plusieurs trous."""
        xs = sorted({x0, x1, *[min(x1, max(x0, v)) for h in holes for v in (h[0], h[2])]})
        for a, c in zip(xs, xs[1:]):
            if c - a < .03:
                continue
            zs, mid = [z0], (a + c) / 2
            for h in sorted((h for h in holes if h[0] < mid < h[2]), key=lambda h: h[1]):
                zs += [h[1], h[3]]
            zs.append(z1)
            for b, d in zip(zs[::2], zs[1::2]):
                if d - b > .03:
                    self.rect(a, b, c, d, th, top - th, m=m, t=t)

    def flight(self, x, z, way, width, y0, y1, m="concrete", t=None, run=.46):
        """Escalier aux marches hautes : deux fois moins de boîtes."""
        n = math.ceil((y1 - y0) / .42)
        rise, (ux, uz) = (y1 - y0) / n, {"n": (0, -1), "s": (0, 1), "e": (1, 0), "w": (-1, 0)}[way]
        for i in range(n):
            c = run * (i + .5)
            low = max(y0, y0 + rise * (i - 1.6))
            self.box(x + ux * c, z + uz * c, run if ux else width, run if uz else width, y0 + rise * (i + 1) - low, low, m=m, t=t)
        return n * run

    def stoop(self, x, z, way, y, w=1.9):
        """Marches entre une porte surélevée et le terrain en pente."""
        ux, uz = {"n": (0, -1), "s": (0, 1), "e": (1, 0), "w": (-1, 0)}[way]
        for i in range(14):
            c, top = .15 + .46 * (i + .5), y - .4 * (i + 1)
            gx, gz = x + ux * c, z + uz * c
            g = min(self.y(gx, gz), self.y(gx + uz, gz + ux), self.y(gx - uz, gz - ux))
            if top <= g + .03:
                break
            self.box(gx, gz, .46 if ux else w, .46 if uz else w, top - g + .5, g - .5, m="concrete", t="#b9b2a4")

    # ---- petites maisons -------------------------------------------------
    def house(self, *a, **k):
        with work(self, "Maison"):
            return self._house(*a, **k)

    def _house(self, x0, z0, x1, z1, floors=1, m="plaster", t="#efe3cf", door="s", roof="#8a4b38", trim="#6b4a2f", h=3.2, flat=False, chest=1):
        y = max(self.y(x, z) for x in (x0, x1, (x0 + x1) / 2) for z in (z0, z1, (z0 + z1) / 2)) + .06
        lo = min(self.y(x, z) for x in (x0, x1) for z in (z0, z1))
        self.free(x0 - .6, z0 - .6, x1 + .6, z1 + .6)
        self.rect(x0 - .15, z0 - .15, x1 + .15, z1 + .15, y - lo + .5, lo - .5, m="concrete", t="#b9b2a4")
        cx, cz, w, d = (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0
        for f in range(floors):
            fy, ops = y + f * h, {}
            for s in "nsew":
                a, b = (x0, x1) if s in "ns" else (z0, z1)
                mid, l = (a + b) / 2, []
                if f == 0 and s == door:
                    l.append((mid, 1.3, 0, 2.2, "door"))
                    l += [(q, 1.1, 1, 2.2, "win") for q in (a + 1.5, b - 1.5) if b - a > 6.5]
                elif f == 0 and s == {"n": "s", "s": "n", "e": "w", "w": "e"}[door] and b - a > 6:
                    l += [(a + 1.7, 1.2, 0, 2.2, "door"), (b - 1.7, 1.2, 1, 2.2, "win")]
                else:
                    l += [(q, 1.2, 1, 2.2, "win") for q in ((a + b - (b - a) * .42) / 2 + .01, (a + b + (b - a) * .42) / 2)]
                ops[s] = l
            self.building(x0, z0, x1, z1, h, y=fy, m=m, t=t, trim=trim, th=.26, **ops)
            for s, l in ops.items() if not f else ():
                for q in l:
                    if q[2] == 0:
                        self.stoop(*((q[0], z0 if s == "n" else z1) if s in "ns" else (x0 if s == "w" else x1, q[0])), s, y, q[1] + .5)
            if f:
                sx = x0 + .3
                self.plate(x0 + .26, z0 + .26, x1 - .26, z1 - .26, fy, [(sx, z0 + .9, sx + 1.6, z0 + 4.6)], .2, "wood", "#b9966a")
        for f in range(floors - 1):
            self.flight(x0 + .3 + .75, z0 + 4.9, "n", 1.5, y + f * h, y + (f + 1) * h, "wood", "#a8834f")
        top = y + floors * h
        if flat:
            self.rect(x0, z0, x1, z1, .25, top, m=m, t=t)
            for r in ((x0, z0, x1, z0 + .22), (x0, z1 - .22, x1, z1), (x0, z0 + .22, x0 + .22, z1 - .22), (x1 - .22, z0 + .22, x1, z1 - .22)):
                self.rect(*r, .55, top + .25, m=m, t=t)
            self.spot(cx, cz, top + .27, 0)
        else:
            self.rect(x0, z0, x1, z1, .12, top, m="wood", t="#8d6b45")
            along, rh = w >= d, (min(w, d) / 2 + .45) * .62
            self.prop("roof", cx, cz, top + .1, 0 if along else Q, 1, roof, L=max(w, d) + .9, W=min(w, d) + .9, h=round(rh, 2), g=t, gm=m)
            for i in range(6):                                   # collision du toit en pente
                k = 1 - (i + .5) / 6
                self.box(cx, cz, (w + .9) if along else (w + .9) * k, (d + .9) * k if along else d + .9, rh / 6, top + .1 + rh * i / 6, m="wood", v=0)
        for f in range(floors):
            fy = y + f * h
            self.spot(x1 - 1.1, z1 - 1.2, fy, 0)
            self.spot(x1 - 1.2, z0 + 1.3, fy, 1 if chest and f == floors - 1 else 0, W)
            if w * d > 60:
                self.spot(x0 + 1.4, z1 - 1.3, fy, 2 if f == 0 else 0)
        self.light(cx, y + 2.5, cz, "#ffcf94", 9, 9)
        return y

    # ---- immeubles -------------------------------------------------------
    def block(self, x0, z0, x1, z1, h, t="#6f8ea6", y=0, crown=1):
        """Tour pleine : façade de verre, toit accessible en parachute."""
        self.free(x0, z0, x1, z1)
        self.rect(x0, z0, x1, z1, h, y, m="facade", t=t)
        self.rect(x0 - .25, z0 - .25, x1 + .25, z1 + .25, 3.4, y, m="concrete", t="#8f9498")
        self.rim(x0, z0, x1, z1, y + h, "#a9adb0")
        cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
        if crown:
            self.rect(cx - 2.6, cz - 2, cx + 2.6, cz + 2, 2.4, y + h, m="panel", t="#b9bec2")
            self.prop("mdl", cx + 4, cz + 3, y + h, 0, 1.4, n="exterior_aircon_unit")
        self.spot(x0 + 2, z0 + 2, y + h + .02, 0)
        self.spot(x1 - 2, z1 - 2, y + h + .02, 1, W)

    def rim(self, x0, z0, x1, z1, y, t):
        for r in ((x0, z0, x1, z0 + .3), (x0, z1 - .3, x1, z1), (x0, z0 + .3, x0 + .3, z1 - .3), (x1 - .3, z0 + .3, x1, z1 - .3)):
            self.rect(*r, .9, y, m="concrete", t=t)

    def storey(self, x0, z0, x1, z1, y, h, m, t, bay=4.4, gap=(1.0, 2.7), doors=""):
        """Un niveau ouvert : allège, poteaux, linteau. doors : côtés percés d'une porte."""
        for s in "nsew":
            a, b = (x0, x1) if s in "ns" else (z0 + .3, z1 - .3)
            c = {"n": z0 + .15, "s": z1 - .15, "w": x0 + .15, "e": x1 - .15}[s]

            def put(p, q, lo, hi, th=.3, mm=m, tt=t):
                (self.box((p + q) / 2, c, q - p, th, hi - lo, y + lo, m=mm, t=tt) if s in "ns" else self.box(c, (p + q) / 2, th, q - p, hi - lo, y + lo, m=mm, t=tt))
            mid = (a + b) / 2
            if s in doors:
                put(a, mid - 1.5, 0, gap[0])
                put(mid + 1.5, b, 0, gap[0])
            else:
                put(a, b, 0, gap[0])
            put(a, b, gap[1], h)
            n = max(1, round((b - a) / bay))
            for i in range(n + 1):
                p = a + (b - a) * i / n
                if s in doors and abs(p - mid) < 1.6:
                    continue
                put(max(a, p - .22), min(b, p + .22), gap[0], gap[1])

    def core(self, cx, cz, y0, levels, h, lift=True):
        """Cage d'escalier à deux volées alternées et colonne d'air. Renvoie les trous de chaque dalle."""
        L = math.ceil(h / .42) * .46
        holes = {}
        for i in range(levels):
            lane = cz - .8 if i % 2 == 0 else cz + .8
            self.flight(cx - L / 2 if i % 2 == 0 else cx + L / 2, lane, "e" if i % 2 == 0 else "w", 1.45, y0 + i * h, y0 + (i + 1) * h, "concrete", "#9aa0a3")
            holes[i + 1] = [(cx - L / 2 + (.5 if i % 2 == 0 else 0), lane - .75, cx + L / 2 - (0 if i % 2 == 0 else .5), lane + .75)]
        if lift:
            lx = cx + L / 2 + 3
            for i in range(1, levels + 1):
                holes[i].append((lx - 1.1, cz - 1.1, lx + 1.1, cz + 1.1))
            self.lifts.append([round(lx + self.ox, 2), round(cz + self.oz, 2), 1.0, y0, round(y0 + levels * h + .4, 2)])
            self.prop("lift", lx, cz, y0, 0, 1, h=round(levels * h + 1.2, 2))
        return holes

    def furnish(self, x0, z0, x1, z1, y, rich=0):
        r = self.rng
        for _ in range(3 + rich):
            x, z = r.uniform(x0 + 1.6, x1 - 1.6), r.uniform(z0 + 1.6, z1 - 1.6)
            if any(a - 1 < x < c + 1 and b - 1 < z < d + 1 for a, b, c, d in self._keep):
                continue
            k = r.random()
            if k < .45:
                self.box(x, z, 2.0, .9, .76, y, m="wood", t="#8d7355")
                self.box(x, z, .5, .3, .34, y + .76, m="metal", t="#25282b", c=0)
            elif k < .75:
                self.box(x, z, .5, 2.2, 1.9, y, m="metal", t="#8d989c")
            else:
                self.crate(x, z, 1.0, y)
            self._keep = self._keep + [(x - 1.1, z - 1.1, x + 1.1, z + 1.1)]

    def tower(self, *a, **k):
        with work(self, "Immeuble", 3, "tower"):
            self._tower(*a, **k)

    def _tower(self, x0, z0, x1, z1, floors, t="#b9b4a8", h=F, y=0, m="concrete", lift=True, doors="nsew", sky=()):
        """Immeuble entièrement visitable, du hall au toit. sky : {étage: côtés ouverts sur une passerelle}."""
        self.free(x0, z0, x1, z1)
        cx, cz = (x0 + x1) / 2 - 1.2, (z0 + z1) / 2
        holes, L = self.core(cx, cz, y, floors, h, lift), math.ceil(h / .42) * .46
        for f in range(floors):
            fy = y + f * h
            if f:
                self.plate(x0 + .02, z0 + .02, x1 - .02, z1 - .02, fy, holes[f], .28, "concrete", "#a7a59e")
            self.storey(x0, z0, x1, z1, fy, h - .28, m, t, doors=doors if f == 0 else dict(sky).get(f, ""), gap=(1.0, 2.6) if f else (1.0, 2.8))
            self._keep = [(cx - L / 2 - 1.6, cz - 1.8, cx + L / 2 + 4.6, cz + 1.8)]
            self.furnish(x0, z0, x1, z1, fy)
            self.spot(x0 + 1.5, z0 + 1.5, fy, 1 if f % 3 == 2 else 0, E)
            self.spot(x1 - 1.6, z1 - 1.6, fy, 2 if f % 3 == 1 else 0)
            if f % 2 == 0:
                self.spot(x1 - 1.7, z0 + 1.6, fy, 0)
            if f % 2 == 0:
                self.light(cx, fy + 2.7, z1 - 2.6, "#fff0d6", 8, 10)
        top = y + floors * h
        self.plate(x0, z0, x1, z1, top, holes[floors], .28, "concrete", "#a7a59e")
        self.rim(x0, z0, x1, z1, top, t)
        self.spot(x0 + 1.6, z1 - 1.8, top, 1, 0)
        self.spot(x1 - 1.8, z0 + 1.8, top, 0)

    # ---- Tour ORIS : trois volumes décalés, anneau suspendu, repaire de VOLTAR au sommet
    def oris(self, cx, cz):
        h, y = 4.2, 0
        dark, steel, blue = "#2b3138", "#7d8890", "#4fc3ff"
        V = [(0, 5, 24, 21), (5, 11, 21, 18), (11, 14, 18, 16)]
        self.free(cx - 14, cz - 11.5, cx + 14, cz + 11.5)
        kx = cx - 1.2
        holes, L = self.core(kx, cz, y, 14, h), math.ceil(h / .42) * .46
        names = {}
        for lo, hi, w, d in V:
            x0, z0, x1, z1 = cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2
            for f in range(lo, hi):
                fy = y + f * h
                bw = max(w, V[[v[0] for v in V].index(lo) - 1][2]) if f == lo and lo else w
                bd = max(d, V[[v[0] for v in V].index(lo) - 1][3]) if f == lo and lo else d
                if f:
                    self.plate(cx - bw / 2, cz - bd / 2, cx + bw / 2, cz + bd / 2, fy, holes[f], .3, "concrete", "#8c9196")
                if bw != w:
                    self.rim(cx - bw / 2, cz - bd / 2, cx + bw / 2, cz + bd / 2, fy, dark)
                    self.spot(cx - bw / 2 + 1.1, cz, fy, 0)
                self.storey(x0, z0, x1, z1, fy, h - .3, "panel", dark, bay=5.2, gap=(.9, 3.3), doors="nsew" if f == 0 or bw != w else "")
                for s in (-1, 1):                                # liserés lumineux
                    self.box(cx, cz + s * (d / 2 + .04), w, .08, .1, fy + h - .5, m="glow", t=blue, c=0)
                    self.box(cx + s * (w / 2 + .04), cz, .08, d, .1, fy + h - .5, m="glow", t=blue, c=0)
                self._keep = [(kx - L / 2 - 1.6, cz - 1.8, kx + L / 2 + 4.6, cz + 1.8), (cx - 1.6, z0, cx + 1.6, z1), (x0, cz - 1.6, x1, cz + 1.6)]
                self.furnish(x0, z0, x1, z1, fy, 2)
                self.spot(x0 + 1.6, z0 + 1.6, fy, 1, E)
                self.spot(x1 - 1.7, z1 - 1.7, fy, 1 if f % 2 else 2, W)
                self.spot(x1 - 1.7, z0 + 1.7, fy, 0)
                self.light(cx + 4, fy + 3.3, z1 - 3, "#cfeaff" if f > 4 else "#ffe9c8", 11, 13)
        # salles à thème
        for i in range(4):                                       # hall : colonnes et bannières
            self.box(cx - 10 + i * 6.6, cz - 6.6, .7, .7, h - .3, m="metal", t=steel)
        for i in range(5):                                       # salle d'entraînement : casiers d'armures
            self.box(cx - 7 + i * 1.6, cz + 7.9, .9, .7, 2.2, 6 * h, m="metal", t=dark)
            self.box(cx - 7 + i * 1.6, cz + 7.5, .5, .06, .9, 6 * h + .9, m="glow", t=blue, c=0)
        for x, z in ((cx - 7.5, cz - 6), (cx - 4, cz - 6), (cx + 6, cz - 6)):       # laboratoire
            self.prop("console", x, z, 8 * h, 0)
            self.hit(x, z, 2, .8, 1, 8 * h)
        # anneau suspendu et passerelles
        ry, R = 11 * h, 17.5
        for i in range(24):
            a = (i + .5) / 24 * 2 * math.pi
            self.box(cx + math.cos(a) * R, cz + math.sin(a) * R, 3.4, 4.75, .35, ry - .35, m="metal", t=steel, r=-a)
            self.box(cx + math.cos(a) * (R + 1.75), cz + math.sin(a) * (R + 1.75), .12, 5.0, .9, ry, m="panel", t=dark, r=-a)
            self.box(cx + math.cos(a) * (R + 1.84), cz + math.sin(a) * (R + 1.84), .05, 5.0, .12, ry + .5, m="glow", t=blue, c=0, r=-a)
        for i in range(4):
            a = i * Q
            self.box(cx + math.cos(a) * 13, cz + math.sin(a) * 13, 6.5 if i % 2 == 0 else 2.6, 2.6 if i % 2 == 0 else 6.5, .3, ry - .3, m="metal", t=steel)
            self.spot(cx + math.cos(a + .6) * R, cz + math.sin(a + .6) * R, ry, 0)
        # repaire : grande salle haute, puis toit ouvert
        top = y + 14 * h
        self.plate(cx - 10, cz - 9, cx + 10, cz + 9, top, holes[14], .3, "concrete", "#6d747a")
        for sx in (-1, 1):
            for sz in (-1, 1):
                self.box(cx + sx * 9.4, cz + sz * 8.4, 1.2, 1.2, 8, top, m="panel", t=dark)
                self.box(cx + sx * 8.74, cz + sz * 8.4, .1, .4, 7.4, top + .3, m="glow", t=blue, c=0)
        for s in (-1, 1):
            self.box(cx, cz + s * 8.85, 17.6, .3, 1.0, top, m="panel", t=dark)
            self.box(cx + s * 9.85, cz, .3, 15.6, 1.0, top, m="panel", t=dark)
            self.box(cx, cz + s * 8.4, 17.6, 1.2, .8, top + 7.2, m="panel", t=dark)
            self.box(cx + s * 9.4, cz, 1.2, 15.6, .8, top + 7.2, m="panel", t=dark)
        for sx, sz in ((-6, -5), (6, 5), (-6, 5), (6, -5)):
            self.box(cx + sx, cz + sz, 1.4, 1.4, 2.1, top, m="concrete", t="#4a5259")
        self.prop("spire", cx, cz, top + 8, 0)
        self.spot(cx - 8, cz + 6, top, 3, E)
        self.spot(cx + 8, cz - 6, top, 3, W)
        self.light(cx - 5, top + 6, cz, "#7fd0ff", 14, 16)
        self.light(cx + 5, top + 6, cz, "#7fd0ff", 14, 16)
        self.boss = [round(cx - 5.4, 2), round(top, 2), round(cz, 2)]
        for s in (-1, 1):                                        # enseigne sur les deux grandes façades
            self.prop("sign", cx, cz + s * 9.2, 8.6 * h, 0 if s > 0 else math.pi, 1)


def parking(g):
    x0, z0, x1, z1 = 82, -72, 103, -50
    g.free(x0, z0, x1, z1)
    for f in range(1, 4):
        y = f * 3.1
        a = (x0 + 2.4, z1 - 2.4, x0 + 6.6, z1 - .8) if f % 2 else (x1 - 6.6, z0 + .8, x1 - 2.4, z0 + 2.4)
        g.plate(x0, z0, x1, z1, y, [a], .3, "concrete", "#a9a9a4")
        g.rim(x0, z0, x1, z1, y, "#8f9498")
        g.flight(x0 + 2.4 if f % 2 else x1 - 2.4, z1 - 1.6 if f % 2 else z0 + 1.6, "e" if f % 2 else "w", 1.5, y - 3.1, y, "concrete", "#9aa0a3")
    for i in range(4):
        for j in range(4):
            g.box(x0 + 1 + i * 6.33, z0 + 3.6 + j * 5, .5, .5, 9, m="concrete", t="#9aa0a3")
    for f, x, z, r in ((0, 88, -66, 0), (0, 96, -58, .1), (1, 90, -58, 0), (1, 98, -66, 3.1), (2, 87, -62, .05), (3, 95, -60, 0), (3, 89, -66, 3.2)):
        y = f * 3.1 + (.02 if f else 0)
        g.hit(x, z, 1.8, 4.3, .95, y, r, "metal"); g.hit(x, z, 1.5, 2.1, 1.45, y, r, "metal"); g.prop("car", x, z, y, r)
        g.spot(x + 2.2, z, y, 1 if f == 3 and x < 90 else 0)


def plaza(g):
    """Place et statue de VOLTAR, au pied de la tour."""
    for i, r in enumerate((6.6, 5.2, 3.8)):
        for a in range(3):
            g.box(92, -122, r * 2 * .97, r * 2 * .5, .4, i * .4, m="paving", t="#b9bfc4", r=a * math.pi / 3)
    g.box(92, -122, 4.6, 4.6, 2.4, 1.2, m="concrete", t="#4a5259")
    for s in (-1, 1):
        g.box(92 + s * 2.33, -122, .06, 3.6, .14, 3.1, m="glow", t="#4fc3ff", c=0); g.box(92, -122 + s * 2.33, 3.6, .06, .14, 3.1, m="glow", t="#4fc3ff", c=0)
    g.prop("statue", 92, -122, 3.6, 0, 5.2)
    g.hit(92, -122, 4, 2.6, 13, 3.6, 0, "metal")
    for x, z in ((82, -132), (102, -132), (82, -113), (102, -113)):
        g.hit(x, z, 2.4, 2.4, .6); g.prop("planter", x, z, 0, 0, 1); g.prop("tree", x, z, .5, x, .78, seed=int(x * 7 + z * 3) % 997 + 1); g.hit(x, z, .4, .4, 4, m="wood")
    g.spot(86, -122, 0, 0); g.spot(98, -122, 0, 0); g.spot(92, -114, 0, 2)


def city(g):
    g.move().oris(*TOWER)
    g.move(-99, 141); plaza(g); g.move()
    for a in ((-135, 40, -115, 60, 66, "#5f86a6"), (-111.6, 42, -104, 58, 31, "#84909a"), (-72, 40, -61, 60, 45, "#8a9a94"), (-50, 39, -29, 61, 84, "#46657f"), (-111, 72, -104, 92, 27, "#a07f64"),
              (-51, 71, -36, 93, 59, "#7a94a0"), (-31, 71, -18, 93, 38, "#8f8a80"), (-93, 103, -74, 123, 73, "#4f7391"), (-70, 104, -61, 122, 24, "#a68a6c"), (-28, 104, -18, 122, 48, "#6b8799")):
        g.block(*a)
    g.tower(-92, 41, -75, 58, 12, "#c9c2b2")
    a = len(g.works)
    g.tower(-6, 42, 12, 58, 9, "#b98f73", sky=((5, "s"),))
    g.tower(-7, 73, 10, 90, 8, "#a9b1ac", sky=((5, "n"),))
    with work(g, "Passerelle des toits", 1, "bridge", (a, a + 1)):                 # relie les deux immeubles au-dessus de l'avenue
        g.rect(.7, 57.7, 3.8, 73.3, .35, 5 * F - .35, m="concrete", t="#8f9498")
        for x in (.76, 3.74):
            g.rect(x - .06, 58, x + .06, 73, 1.0, 5 * F, m="panel", t="#46545e")
            g.rect(x - .05, 58, x + .05, 73, .08, 5 * F + 1.0, m="glow", t="#4fc3ff", c=0)
        g.rect(.6, 58, 3.9, 73, .16, 5 * F + 2.7, m="metal", t="#46545e")
        for z in (61.7, 65.5, 69.3):
            for x in (.76, 3.74):
                g.rect(x - .06, z - .06, x + .06, z + .06, 2.7, 5 * F, m="metal", t="#46545e")
    g.spot(2.25, 65.5, 5 * F, 1, 0)
    g.tower(-49, 104, -32, 120, 7, "#c4b196")
    g.move(-216, 143); parking(g); g.move()
    g.house(-136, 104, -122, 116, 2, "brick", "#cdb9a5", "n", h=3.6, flat=True); g.house(-118, 104, -105, 116, 2, "plaster", "#d9cbb4", "n", h=3.4, flat=True)
    g.house(-7, 104, 14, 120, 1, "brick", "#d2c3b4", "n", h=4, flat=True); g.house(15, 72, 25, 86, 2, "plaster", "#cfd4d2", "w", h=3.4, flat=True)
    # square au milieu des tours
    g.free(-95, 70, -60, 94); g.prop("fountain", -77.5, 82, 0); g.hit(-77.5, 82, 3.6, 3.6, .7); g.hit(-77.5, 82, 3.6, 3.6, .7, 0, Q / 2); g.spot(-77.5, 78, 0, 1, 0)
    for x, z in ((-90, 74), (-90, 90), (-65, 74), (-65, 90), (-78, 73), (-78, 91)):
        g.hit(x, z, 2.4, 2.4, .6); g.prop("planter", x, z, 0, 0, 1); g.prop("tree", x, z, .5, x, .8, seed=int(-x * 7 + z * 3) % 997 + 1); g.hit(x, z, .4, .4, 4, m="wood")
    g.spot(-86, 82, 0, 0); g.spot(-69, 82, 0, 0)
    for x in STREETS:                                            # lampadaires, voitures, mobilier
        for z in (46, 78, 90, 110, 122):
            g.prop("mdl", x + 4.6, z, 0, W, 1.35, n="street_lamp_01"); g.hit(x + 4.6, z, .22, .22, 5, m="metal")
    r = g.rng
    for x, z, a in ((-99, 52, 0), (-97.4, 82, .1), (-57.4, 88, 3.1), (-54.6, 112, 0), (-14.6, 50, .06), (-11.4, 80, 3.2), (-120, 64.6, Q), (-84, 67.4, 1.7), (-40, 64.6, 1.5), (8, 67.4, 1.6), (-70, 96.6, Q), (-24, 99.4, 1.5), (-112, 99.4, 1.6), (16, 96.6, 1.6)):
        g.car(x, z, a)
    for x, z, n, s in ((-103, 63, "metal_trash_can", 1), (-60, 63, "trashbag", 1.1), (-60.8, 62.4, "trashbag", 1), (-17, 63, "utility_box_02", 1), (-103.4, 94.6, "fire_hydrant", 1.1), (-8.4, 63, "metal_trash_can", 1), (-51.6, 95, "fire_hydrant", 1.1), (18, 104, "propane_tank", 1.2), (20, 110, "metal_trash_can", 1)):
        g.prop("mdl", x, z, 0, r.random() * 6, s, n=n)
    for x, z, a in ((-99, 124, Q), (-56, 48, 0), (-130, 98, 0), (-13, 118, .3), (22, 66, .2), (-13, 27, 0)):
        g.barrier(x, z, a)
    for x, z in ((-30, -36), (-30, 20), (16, -36), (16, 20)):     # massifs aux coins de la place
        g.hit(x, z, 2.4, 2.4, .6); g.prop("planter", x, z, 0, 0, 1); g.prop("tree", x, z, .5, x, .85, seed=int(abs(x * 7 + z * 3)) % 997 + 1); g.hit(x, z, .4, .4, 4, m="wood"); g.spot(x * .8, z * .8, 0, 0)


def rock(g, x, z, w, h, d, r=0, k=None):
    y = g.y(x, z) - .25
    g.hit(x, z, w * .84, d * .84, h * .9 + .2, y, r, "rock")
    p = dict(w=w, h=h, d=d, seed=g.rng.randint(1, 9999))
    if k:
        p["look"] = k
    g.prop("rock", x, z, y, r, 1, **p)


def car(g, x, z, r=0):
    y = g.y(x, z)
    g.hit(x, z, 1.8, 4.3, .95, y, r, "metal"); g.hit(x, z, 1.5, 2.1, 1.45, y, r, "metal"); g.prop("car", x, z, y, r)


def tree(g, kind, x, z, s, **k):
    y = g.y(x, z) - .1
    g.hit(x, z, .42, .42, 4.6 * s, y, m="wood")
    g.prop(kind, x, z, y, g.rng.random() * 6, round(s, 2), seed=g.rng.randint(1, 9999), **k)


def village(g):
    # village de l'ouest : maisons à étage, puits, clocher
    for a in ((-128, -20, -118, -11, 2, "#e6dccb", "s", "#8a4b38"), (-112, -21, -103, -12, 1, "#d8c7a8", "s", "#7a4a36"), (-86, -22, -75, -12, 2, "#dfd2bd", "s", "#8a4b38"), (-70, -20, -61, -12, 1, "#e9e2d4", "s", "#6e4a3a"),
              (-128, 7, -117, 16, 1, "#e9e2d4", "n", "#7a4a36"), (-112, 8, -102, 18, 2, "#d9c2a3", "n", "#8a4b38"), (-84, 8, -74, 18, 1, "#e6dccb", "n", "#6e4a3a"), (-70, 9, -61, 18, 2, "#d8c7a8", "n", "#8a4b38")):
        x0, z0, x1, z1, f, t, d, rf = a
        g.house(x0, z0, x1, z1, f, "plaster", t, d, rf)
    y = g.y(-96, 12)
    g.building(-99, 9, -93, 15, 10, y=y, m="brick", t="#d8cfc2", n=((-96, 1.4, 0, 2.3, "door"),), s=((-96, 1.2, 6.6, 8.6, "win"),), e=((12, 1.2, 6.6, 8.6, "win"),), w=((12, 1.2, 6.6, 8.6, "win"),)); g.free(-99.5, 8.5, -92.5, 15.5)
    g.plate(-98.7, 9.3, -93.3, 14.7, y + 5.6, [(-97.5, 9.35, -94.4, 10.6)], .2, "wood", "#8d7355"); g.flight(-97.9, 13.95, "n", 1.3, y, y + 3.0, "wood", "#8d7355"); g.rect(-98.7, 9.3, -97.5, 10.86, .2, y + 2.8, m="wood", t="#8d7355"); g.flight(-97.5, 9.95, "e", 1.1, y + 3, y + 5.6, "wood", "#8d7355")
    g.prop("roof", -96, 12, y + 10, 0, 1, "#5b4636", L=6.8, W=6.8, h=4.6, g="#d8cfc2", gm="brick", hip=1); g.hit(-96, 12, 6.4, 6.4, 1.2, y + 10); g.hit(-96, 12, 3.8, 3.8, 1.6, y + 11.2); g.spot(-94.2, 13, y + 5.6, 1, W); g.spot(-95, 13, y, 0)


def beach_at(g, a, want=15):
    """Point de plage dans la direction a (depuis le centre)."""
    for r in range(120, 260):
        x, z = math.cos(a) * r, math.sin(a) * r
        if coast(x, z) < want:
            return round(x, 1), round(z, 1)
    return None


def far(p, l, d):
    return all(math.hypot(p[0] - q[0], p[1] - q[1]) > d for q in l)


def flat_ok(g, x, z, w, d, rise=2.6):
    """Terrain assez régulier pour poser une maison."""
    ys = [g.y(x + a, z + b) for a in (-w / 2, 0, w / 2) for b in (-d / 2, 0, d / 2)]
    return max(ys) - min(ys) < rise and min(ys) > .3


def homes(g):
    """Maisons isolées dans la campagne, à l'écart des villes et des bois."""
    r, done = g.rng, []
    walls = [("plaster", "#efe3cf", "#8a4b38"), ("plaster", "#e3d6c0", "#6e4a3a"), ("wood", "#a8814f", "#4f5b46"), ("brick", "#cbb8a4", "#5b4636"), ("plaster", "#dfe6e2", "#4a5866"), ("wood", "#8f6c44", "#6f7a80")]
    tries = 0
    while len(done) < 15 and tries < 6000:
        tries += 1
        x, z = r.uniform(-205, 205), r.uniform(-205, 205)
        w, d = r.choice((9, 10, 11, 12)), r.choice((8, 9, 10))
        if coast(x, z) < 38 or lake(x, z) < 1.4 or math.hypot(x - MOUNT[0], z - MOUNT[1]) < 72 or math.hypot(x - DUNES[0], z - DUNES[1]) < 60:
            continue
        if any(pad_far(x, z, p) < 22 for p in PADS) or not far((x, z), done, 46) or not g.open(x, z, 7) or not flat_ok(g, x, z, w, d):
            continue
        m, t, rf = r.choice(walls)
        g.house(x - w / 2, z - d / 2, x + w / 2, z + d / 2, 2 if r.random() < .35 else 1, m, t, r.choice("nsew"), rf, h=3.1 if m == "wood" else 3.3)
        done.append((x, z))
    return done


def flattest(g, x, z, r=30):
    """Coin le plus plat autour de (x, z) : une tour de guet n'a pas de socle qui dépasse."""
    best = (9e9, x, z)
    for i in range(-6, 7):
        for j in range(-6, 7):
            px, pz = x + i * r / 6, z + j * r / 6
            ys = [g.y(px + a, pz + b) for a in (-4, 0, 4) for b in (-4, 0, 4)]
            if min(ys) < .4 or not g.open(px, pz, 5):
                continue
            k = max(ys) - min(ys) + math.hypot(i, j) * .05
            if k < best[0]:
                best = (k, px, pz)
    return best[1], best[2]


def guards(g):
    """Tours de guet sur les hauteurs, phares sur deux plages."""
    for x, z, name, n, t, roof, *m in ((142, -14, "Guet de la Forêt", 5, "#b8412f", "#6f7a80", "metal"), (118, -150, "Guet des Monts", 4, "#8f6c44", "#4a5866"), (-192, 26, "Guet de l'Ouest", 4, "#8f6c44", "#b5483a"),
                                       (128, 120, "Guet des Dunes", 3, "#a8814f", "#b5483a"), (-20, -170, "Guet du Bois", 3, "#5d4a36", "#4f5b46")):
        look_out(g, *flattest(g, x, z), name, n, t, roof, *m)
    for a, name, t in ((math.radians(224), "Phare du Nord-Ouest", "#2f6f94"), (math.radians(92), "Phare du Sud", "#b8412f")):
        p = beach_at(g, a, 13)
        if p:
            light_house(g, *p, name, t)


def woods(g):
    """Forêts touffues, bois de pins sur les monts, arbres et buissons épars."""
    r = g.rng
    def east(x, z): return smooth(96, 116, x) * smooth(96, 76, abs(z - 6)) * (lake(x, z) > 1.3)
    def north(x, z): return smooth(-112, -92, x) * smooth(66, 46, x) * smooth(-120, -142, z)
    def south_west(x, z): return smooth(-128, -146, x) * smooth(118, 140, z)
    def lakeside(x, z): return 1.0 if 1.35 < lake(x, z) < 2.6 else 0
    def hills(x, z): return smooth(90, 50, math.hypot(x - MOUNT[0], z - MOUNT[1])) * .55
    def west(x, z): return smooth(60, 30, abs(x - WEST[0])) * smooth(120, 80, abs(z - WEST[1])) * .5
    zones = ((east, 330, 1.25, .45), (north, 220, 1.3, .3), (south_west, 120, 1.4, .5), (lakeside, 70, 1.7, .55), (hills, 120, 1.9, .05), (west, 90, 2.0, .3), (lambda x, z: .55, 150, 3.0, .6))
    for f, want, gap, leafy in zones:
        n = t = 0
        while n < want and t < 30000:
            t += 1
            x, z = round(r.uniform(-215, 215), 2), round(r.uniform(-215, 215), 2)
            if r.random() > f(x, z) or coast(x, z) < 30 or lake(x, z) < 1.2 or not g.open(x, z, gap) or zone(x, z)[1] > .15 or g.y(x, z) < .2:
                continue
            if r.random() < leafy:
                tree(g, "tree", x, z, r.uniform(1.0, 1.6), t=r.choice(["#ffffff", "#e6f0c8", "#d6e6b0", "#c6d8a0", "#f0dca0"]))
            else:
                tree(g, "pine", x, z, r.uniform(1.05, 1.8))
            g.free(x - 1.2, z - 1.2, x + 1.2, z + 1.2); n += 1
    n = t = 0
    while n < 300 and t < 20000:                                 # buissons
        t += 1
        x, z = round(r.uniform(-215, 215), 2), round(r.uniform(-215, 215), 2)
        if coast(x, z) > 22 and lake(x, z) > 1.1 and zone(x, z)[1] < .2 and g.open(x, z, .5):
            g.prop("bush", x, z, g.y(x, z) - .05, r.random() * 6, round(r.uniform(.7, 1.4), 2), r.choice(["#ffffff", "#dfeac0", "#cfe0a8"]), seed=r.randint(1, 9999)); n += 1
    n = t = 0
    while n < 70 and t < 20000:                                  # rochers : surtout sur les monts et à l'ouest
        t += 1
        x, z = round(r.uniform(-215, 215), 2), round(r.uniform(-215, 215), 2)
        rough = max(smooth(110, 40, math.hypot(x - MOUNT[0], z - MOUNT[1])), smooth(70, 20, abs(x - WEST[0])) * smooth(140, 90, abs(z - WEST[1])))
        if r.random() < .25 + rough and coast(x, z) > 16 and lake(x, z) > 1.15 and g.open(x, z, 3):
            w = r.uniform(2, 5.2) * (1 + rough * .6); rock(g, x, z, round(w, 2), round(w * .72, 2), round(w * .85, 2), round(r.random() * 3, 2)); g.free(x - 2, z - 2, x + 2, z + 2); n += 1


def shoreline(g):
    """Palmiers et rochers sur les plages, cactus et pierres dans les dunes."""
    r = g.rng
    n = t = 0
    while n < 70 and t < 20000:
        t += 1
        x, z = round(r.uniform(-240, 240), 2), round(r.uniform(-240, 240), 2)
        c = coast(x, z)
        if 9 < c < 26 and g.open(x, z, 2) and g.y(x, z) > .1:
            g.prop("palm", x, z, g.y(x, z) - .05, r.random() * 6, round(r.uniform(.85, 1.25), 2), seed=r.randint(1, 9999)); g.hit(x, z, .45, .45, 6, g.y(x, z), m="wood"); g.free(x - 1.5, z - 1.5, x + 1.5, z + 1.5); n += 1
    n = t = 0
    while n < 24 and t < 20000:
        t += 1
        x, z = round(r.uniform(60, 235), 2), round(r.uniform(60, 235), 2)
        if math.hypot(x - DUNES[0], z - DUNES[1]) < 80 and coast(x, z) > 24 and g.open(x, z, 4):
            w = r.uniform(1.6, 3.4); rock(g, x, z, round(w, 2), round(w * .6, 2), round(w * .8, 2), round(r.random() * 3, 2), "sand"); g.free(x - 2, z - 2, x + 2, z + 2); n += 1


def loot(g):
    r = g.rng
    n = t = 0
    while n < 150 and t < 30000:                                # butin dispersé dans la nature
        t += 1
        x, z = r.uniform(-215, 215), r.uniform(-215, 215)
        if coast(x, z) > 10 and lake(x, z) > 1.12 and g.open(x, z, 1) and g.y(x, z) > .1:
            g.spot(x, z, None, 0 if r.random() < .8 else 2); n += 1


def island():
    g = Island()
    city(g)
    g.move(*VILLAGE); village(g); g.move()
    guards(g)
    homes(g)
    woods(g)
    shoreline(g)
    loot(g)
    g.lights = [[round(v, 2) if isinstance(v, float) else v for v in l] for l in g.lights]
    for i in range(20):                                          # départs d'entraînement (le mode Battle Royale saute du bus)
        a = i / 20 * 2 * math.pi
        x, z = TOWER[0] + math.cos(a) * 24, TOWER[1] + math.sin(a) * 24
        p = [round(x, 2), round(g.y(x, z), 2), round(z, 2), round(math.atan2(x - TOWER[0], z - TOWER[1]), 3)]
        g.spawns["ffa"].append(p); g.spawns["ab"[i % 2]].append(p)
    return g


NAMES = [["Tour ORIS", -7, -13], ["Place VOLTAR", -7, 19], ["Grande Ville", -56, 82], ["Le Lac", 88, -94], ["Le Village", -150, -140], ["Les Monts", 168, -168],
         ["Collines de l'Ouest", -188, 8], ["Les Dunes", 150, 150], ["Grande Forêt", 160, 6], ["Bois du Nord", -24, -176], ["Bois du Sud-Ouest", -176, 168], ["La Plage", 0, 222]]


def climates():
    """Sable, neige et cendre en chaque point du relief, de 0 à 9."""
    out = []
    for j in range(int(2 * HZ / STEP) + 1):
        for i in range(int(2 * HX / STEP) + 1):
            a, b, c = zone(-HX + i * STEP, -HZ + j * STEP)
            out.append(f"{round(b * 9)}{round(a * 9)}{round(c * 9)}")
    return "".join(out)


def make():
    """Map complète, avec tout ce qu'il faut au mode Battle Royale."""
    g = island()
    d = g.out()
    d.update(relief={"s": STEP, "nx": g.n, "nz": g.m, "wade": WADE, "h": g.hgt, "z": climates(), "under": g.under, "holes": g.holes}, roads=[[p, w, k] for p, w, k in ROADS + AVENUES], paved=PAVED, ice=None, water=WATER, loot=g.loot, lifts=g.lifts, boss=g.boss,
             lava={"y": -99, "x": 9999, "z": 9999, "r": 0, "flows": [], "pools": g.pools}, works=g.works, rail=None, watch=g.watch, fogs=FOGS, names=NAMES, lm=1.5, br=1)
    return d


def settle(d):
    """Pose chaque butin sur un vrai sol libre ; retire ceux qui tombent dans l'eau."""
    from world import World
    w, out, moved = World(d, nav=False), [], 0
    for x, y, z, k, r in d["loot"]:
        h = w.relief.floor(x, z, y + .3)
        if h > y - .02:
            y = h
        if y < -.7 and h > -20:
            continue
        for i in range(60):                                      # petite spirale autour de l'endroit prévu
            a, c = i * 2.4, .16 * math.sqrt(i) * 1.6
            px, pz = x + math.cos(a) * c, z + math.sin(a) * c
            g = w.ground(px, pz, y + .3)
            if abs(g - y) < .35 and not w.blocked(px, pz, g, .34):
                moved += i > 0
                out.append([round(px, 2), round(g, 2), round(pz, 2), k, r])
                break
    print(f"butin : {len(out)} posés, {moved} déplacés, {len(d['loot']) - len(out)} retirés")
    d["loot"] = out
    return d


def data():
    with open(FILE, encoding="utf-8") as f:
        return json.load(f)


if __name__ == "__main__":
    import time
    t = time.time()
    d = settle(make())
    with open(FILE, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(d['boxes'])} boites, {len(d['props'])} objets, {len(d['loot'])} butins, {len(d['lights'])} lampes, {os.path.getsize(FILE) // 1024} ko, {time.time() - t:.1f} s")
