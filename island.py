"""L'Île : la grande map du Battle Royale, d'après le croquis de l'auteur du jeu. 480 x 290 m, côte irrégulière, avec relief.

Nord : volcan et champ de lave. Nord-ouest : glace. Ouest : désert et dunes, puis le lac (bateau pirate, port).
Centre : Tour ORIS. Sud-ouest : grande ville. Sud-est : bourg et plages. Nord-est : grande forêt.
Mêmes repères que maps.py : x vers l'est, z vers le sud, y vers le haut, l'eau est à WATER.
`python3 island.py` calcule la map et l'écrit dans ile.json, que le serveur charge directement.
"""
import json
import math
import os

from maps import E, Q, W, Map
from ouvrages import FOGS, bridges, cave, towers, train, tunnels, work

HX, HZ, STEP = 250, 155, 2.5
WATER, WADE = -.6, -1.85              # surface de l'eau, fond praticable (au-delà on nage)
VOLC, CRATER, LAVA = (46, -88), 12, 22.6
TOWER = (-7, -13)
F = 3.5                               # hauteur d'un étage en ville
FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ile.json")

# contours relevés sur le croquis (points de l'image)
COAST = [(395, 135), (470, 146), (540, 152), (585, 125), (630, 97), (710, 104), (742, 138), (795, 141), (845, 108), (900, 116), (945, 160), (953, 205), (938, 250), (915, 292), (884, 326), (888, 356), (925, 385), (962, 408),
         (987, 450), (998, 500), (978, 548), (905, 596), (790, 597), (700, 586), (640, 578), (560, 574), (470, 570), (385, 566), (290, 550), (215, 524), (172, 490), (167, 420), (162, 365), (188, 300), (194, 245), (248, 193), (310, 152)]
LAKE = [(272, 360), (300, 326), (340, 292), (400, 270), (443, 258), (461, 270), (461, 378), (425, 380), (404, 392), (372, 402), (320, 392), (290, 377)]


def curve(pts, n=2):
    """Points du croquis en mètres, angles arrondis."""
    q = [((x - 580) * .58, (y - 346) * .58) for x, y in pts]
    for _ in range(n):
        q = [r for (ax, az), (bx, bz) in zip(q, q[1:] + q[:1]) for r in ((ax * .75 + bx * .25, az * .75 + bz * .25), (ax * .25 + bx * .75, az * .25 + bz * .75))]
    return q


COAST, LAKE = curve(COAST), curve(LAKE)

# plateformes à plat : x0, z0, x1, z1, niveau, largeur du raccord
PADS = [
    (-140, 36, 28, 128, 0, 9),        # grande ville
    (-36, -42, 22, 36, 0, 9),         # place de la Tour ORIS
    (-70, -39, -41, 15, .3, 2.4),     # port
    (-208, 54, -156, 90, .4, 8),      # village du désert
    (-216, -64, -176, -24, .8, 8),    # pyramide
    (-156, -104, -108, -72, 1.2, 8),  # base polaire
    (108, 26, 192, 78, .3, 9),        # bourg
    (100, 84, 192, 124, .2, 8),       # bourg, sud
    (34, -22, 92, 32, .2, 9),         # ferme
]
# routes : points, largeur, genre (a : asphalte, d : terre)
ROADS = [
    ([(-13, 22), (-13, 40)], 8, "a"), ([(20, -8), (30, 12), (50, 34), (84, 46), (112, 52), (190, 52)], 7, "a"), ([(26, 66), (52, 70), (84, 62), (112, 52)], 7, "a"),
    ([(122, 52), (122, 90)], 6, "a"), ([(147, 52), (147, 122)], 6, "a"), ([(-34, -12), (-44, -12)], 6, "a"), ([(-46, 13), (-54, 26), (-56, 40)], 6, "a"),
    ([(-138, 66), (-158, 72), (-206, 72)], 6, "d"), ([(-172, 54), (-186, 26), (-194, -20)], 5, "d"), ([(-30, -34), (-58, -58), (-96, -66), (-114, -80)], 5, "d"),
    ([(96, 46), (110, 20), (114, -6), (136, -32), (158, -60), (166, -78)], 5, "d"), ([(22, -24), (34, -38)], 4, "d"), ([(58, 32), (50, 56), (56, 92), (46, 116)], 4, "d"),
]
# coulées de lave : points, largeur
FLOWS = [
    ([(35, -90), (12, -96), (-16, -88), (-44, -96), (-68, -92), (-86, -104), (-92, -126)], 5), ([(50, -99), (58, -116), (52, -134), (58, -150)], 4.6),
    ([(57, -82), (72, -72), (86, -76), (100, -66)], 4),
]
FIELD = [(8, -92), (-40, -92), (-88, -98)]       # axe du champ de lave
STREETS = (-99, -56, -13)
AVENUES = [([(x, 38), (x, 126)], 8, "a") for x in STREETS] + [([(-138, z), (26, z)], 8, "a") for z in (66, 98)]
PAVED = [(-139, 37, 27, 127), (-34, -40, 20, 24), (-69.8, -38.6, -41.4, 14.6), (102, 88, 141, 121)]
ICE = (-134, -90, 50, 36)             # centre et rayons de la zone glacée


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
    """Distance à la mer, criques et caps compris."""
    return inner(x, z, COAST) + (fbm(x * .022, z * .022, 5) - .5) * 26 + (noise(x * .1, z * .1, 6) - .5) * 4


def pad_far(x, z, p):
    return math.hypot(max(p[0] - x, 0, x - p[2]), max(p[1] - z, 0, z - p[3]))


def shore(x, z):
    """1 à l'intérieur des terres, 0 en pleine mer. Les plateformes restent au sec."""
    s = smooth(-3, 13, coast(x, z))
    n = (fbm(x * .035, z * .035, 91) - .32) * 34                # largeur de rive variable devant les plateformes
    for p in PADS:
        s = max(s, smooth(9, 3, pad_far(x, z, p) - max(0, n)))
    return s


def lake(x, z):
    """Moins de 1 dans le lac."""
    return 1 - (inner(x, z, LAKE) + (noise(x * .07, z * .07, 8) - .5) * 5) / 20


def zone(x, z):
    """Part de chaque climat : glace, désert, volcan (0 à 1) ; le reste est tempéré."""
    w = (fbm(x * .035, z * .035, 21) - .5) * 26
    ice = smooth(1.18, .86, math.hypot((x - ICE[0]) / ICE[2], (z - ICE[1]) / ICE[3]) + w * .012)
    sand = smooth(-146, -164, x + w * .9) * (1 - ice)
    if x > 40:                                                  # plages du sud-est
        sand = max(sand, smooth(24, 10, coast(x, z) + w * .3) * smooth(60, 96, x) * smooth(4, 26, z))
    ash = max(smooth(68, 54, math.hypot(x - VOLC[0], z - VOLC[1]) + w * .5), smooth(32, 20, seg(x, z, FIELD) + w * .5)) * (1 - ice)
    return ice, sand, ash


def raw(x, z):
    ice, sand, ash = zone(x, z)
    soft = (1 - sand) * (1 - ash)                               # collines douces et petites bosses de la campagne
    h = ((fbm(x * .017, z * .017, 3) - .40) * 13 + (fbm(x * .055, z * .055, 9) - .5) * 2.6) * soft
    h = max(h, h * .35)
    if x > 90 and z < 0:                                        # la grande forêt pousse sur des collines
        h += smooth(100, 140, x) * smooth(-10, -40, z) * fbm(x * .028, z * .028, 71) ** 1.6 * 12
    h += ice * (fbm(x * .03, z * .03, 13) ** 2 * 13 - .6)
    u = x * .82 + z * .34 + fbm(x * .02, z * .02, 41) * 26      # crêtes de dunes, vent dominant
    k = (u / 27) % 1
    h += sand * smooth(-130, -160, x) * ((k / .72 if k < .72 else (1 - k) / .28) ** 1.35 * 7.4 * (.35 + fbm(x * .018, z * .018, 43)) - .4)
    f = seg(x, z, FIELD)                                        # champ de lave : crêtes noires
    h += smooth(28, 10, f) * (1 - ice) * (1.2 + 9 * abs(fbm(x * .045, z * .045, 55) - .5) + 5 * smooth(.5, .8, fbm(x * .03, z * .03, 57)))
    r = math.hypot(x - VOLC[0], z - VOLC[1])
    a = math.atan2(z - VOLC[1], x - VOLC[0])
    g = (noise(math.cos(a) * 4 + 20, math.sin(a) * 4 + 20 + r * .02, 51) - .5) * 7 * smooth(CRATER, 24, r) * smooth(60, 42, r)
    cone = 28 - (28 - 20.4) * smooth(CRATER + 1, CRATER - 3, r) if r < CRATER + 1 else 28 * max(0, 1 - (r - CRATER - 1) / 46) ** 1.42
    return h * (1 - smooth(62, 46, r)) + max(0, cone + g * smooth(0, 5, cone)) + smooth(68, 52, r) * (fbm(x * .06, z * .06, 53) - .4) * 2.2


def height(x, z):
    h = raw(x, z)
    for p in PADS:
        d = pad_far(x, z, p)
        if d < p[5]:
            h += (p[4] - h) * (1 - smooth(0, p[5], d))
    for p, w, k in ROADS:                                       # talus adoucis le long des routes
        d = seg(x, z, p)
        if d < w / 2 + 3 and h < 9:
            h += (max(.05, h * .5) - h) * (1 - smooth(w / 2, w / 2 + 3, d))
    for p, w in FLOWS:
        d = seg(x, z, p)
        if d < w and math.hypot(x - VOLC[0], z - VOLC[1]) > CRATER + 1:
            h -= 1.5 * (1 - smooth(w * .35, w, d))
    q = lake(x, z)
    if q < 1.12 and not (-70 < x < -40 and -40 < z < 16):
        h += (-5.2 + 4.7 * smooth(.4, 1.0, q) - h) * smooth(1.12, .97, q)
    for cx, cz, r in ((-202, 18, 11), (114, -14, 9)):           # oasis, mare de la clairière
        o = math.hypot(x - cx, z - cz)
        if o < r:
            h += (-1.5 - h) * smooth(r, r * .45, o)
    s = shore(x, z)
    return h * smooth(.25, 1, s) + (-4.6) * (1 - s) ** 1.2


# ==========================================================================
class Island(Map):
    def __init__(self):
        super().__init__("ile", "L'Île", "480 m de long : grande ville, volcan en feu, désert, forêt, glace et bateau pirate", HX, HZ, "island", {"m": "grass"}, 11)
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


def port(g):
    y = .3
    g.free(37, -27, 66, 27)
    for z in (-26.7, 26.7):
        g.box(51, z, 28, .5, .8, y, m="concrete", t="#b9b6ac")
    g.box(36.7, 0, .9, 54.4, 3.6, -3, m="concrete", t="#a5a29a")         # quai
    for z in range(-24, 27, 8):
        g.prop("bollard", 37.6, z, y); g.hit(37.6, z, .5, .5, .55, y, m="metal")
    # pontons et passerelle vers le bateau
    for z, x0 in ((-19, 24), (-3, 11.8), (17, 25)):
        g.rect(x0, z - 1.3, 36.6, z + 1.3, .2, 0, m="wood", t="#8d7355")
        for x in range(int(x0) + 1, 36, 4):
            for s in (-1, 1):
                g.box(x, z + s * 1.2, .22, .22, 5, -4.4, m="wood", t="#5d4a36", c=0)
        g.spot(x0 + 1.6, z, .22, 0)
    g.rect(11.8, -1.7, 14, 4.6, .2, 0, m="wood", t="#8d7355"); g.rect(-1.4, 4.4, 14, 6.8, .2, 0, m="wood", t="#8d7355")      # ponton le long du bateau
    for x in range(0, 14, 4):
        g.box(x, 6.7, .22, .22, 5, -4.4, m="wood", t="#5d4a36", c=0)
    g.flight(2, 5.2, "n", 2.0, .2, 3.4, "wood", "#8d7355"); g.rect(1, .3, 3, 1.55, .2, 3.2, m="wood", t="#8d7355"); g.rect(1.1, -.45, 2.9, .3, .45, 2.5, m="wood", t="#8d7355")
    # entrepôt
    x0, z0, x1, z1 = 48, 9, 65, 24
    g.building(x0, z0, x1, z1, 5.6, y=y, m="corrugated", t="#4f7a94", w=((16.5, 4.2, 0, 4),), e=((13, 1.3, 0, 2.2, "door"),), n=((56, 3.4, 0, 3.4),), s=((52, 2, 2.6, 3.8, "win"), (60, 2, 2.6, 3.8, "win")), trim="#3a4a55")
    g.rect(x0 - .2, z0 - .2, x1 + .2, z1 + .2, .25, y + 5.6, m="corrugated", t="#4f7a94")
    g.plate(x0 + .3, 17.4, x1 - .3, z1 - .3, y + 3, [(x0 + 5, 18.7, x0 + 6.6, 22.4)], .22, "metal", "#8a9296")
    g.flight(x0 + 5.8, 22.4, "n", 1.5, y, y + 3, "metal", "#8a9296")
    for x, z in ((62, 12.4), (62, 16)):
        g.prop("shelf", x, z, y, Q); g.hit(x, z, 1, 3.6, 2.5, y, 0, "metal")
    g.crate(51, 11, 1.2, y); g.crate(52.3, 11.2, 1, y); g.crate(56, 21, 1.1, y + 3); g.light(56, y + 4.8, 15, "#fff0d0", 16, 16)
    g.spot(63.6, 22.6, y + 3, 1, W); g.spot(50, 22.4, y, 0); g.spot(58, 13, y, 0); g.spot(63.8, 10.4, y, 2)
    g.house(52, -25.4, 64, -17, 2, "brick", "#c9a68c", "w", flat=True)
    cols = ["#2f5d7c", "#9c3b2e", "#c07a2c", "#4c6b4a", "#7f8a90"]
    for i, (x, z, r, lv, hol) in enumerate(((43, -10, 0, 0, 0), (43, -10, 0, 1, 0), (46.2, -9.6, 0, 0, 1), (52, -10.6, Q, 0, 0), (52, -10.6, Q, 1, 0), (60, -9, .06, 0, 1), (42.6, 21, Q, 0, 0), (60.6, -13, Q, 0, 0), (43.2, 9, 0, 0, 1))):
        g.container(x, z, r, y + lv * 2.6, cols[i % 5], bool(hol))
    g.spot(46.2, -9.6, y + .1, 1, 0); g.spot(43.2, 9, y + .1, 0); g.spot(43, -10, y + 5.22, 0); g.spot(60, -9, y + .1, 0)
    g.prop("quaycrane", 41, 0, y); [g.hit(41 + a, b, .8, .8, 12, y, m="metal") for a in (-2.6, 2.6) for b in (-5, 5)]
    for x, z, s in ((48, 3, 1.2), (49.4, 3.4, 1), (57, 2, 1.1), (47, -20, 1.2)):
        g.crate(x, z, s, y)
    for x, z in ((45, -22), (45.7, -22.5), (66 - 1.4, 1), (47.6, 25)):
        g.barrel(x, z, y)
    g.prop("mdl", 38.4, 6, y, 0, 1, n="lifebuoy"); g.prop("mdl", 50.6, 5.2, y, 1, 1.1, n="hand_truck"); g.prop("mdl", 58.6, -15.6, y, 2, 1.1, n="portable_generator")


def ship(g):
    """Bateau pirate au milieu du lac : pont, cale, cabine du capitaine et nid-de-pie."""
    x, z = -3, -3
    k = "#7a5638"
    g.prop("pirate", x, z, WATER, 0)
    deck, hold = 2.5, -.1
    for s in (-1, 1):                                            # coque
        g.rect(x - 11, z + s * 3.6 - .2, x + 9, z + s * 3.6 + .2, 4.2, -.9, m="wood", v=0)
        g.box(x + 12, z + s * 2.0, 6.8, .4, 4.2, -.9, m="wood", v=0, r=s * .5)
    g.rect(x - 11.4, z - 3.8, x - 11, z + 3.8, 6.4, -.9, m="wood", v=0)
    g.rect(x - 11, z - 3.6, x + 9.4, z + 3.6, .3, hold - .3, m="wood", t=k)
    g.plate(x - 11, z - 3.5, x + 9.4, z + 3.5, deck, [(x - 1.4, z + 1, x + 3.4, z + 2.6)], .25, "wood", "#9a7650")
    g.rect(x + 9.4, z - 2.3, x + 13, z + 2.3, .25, deck - .25, m="wood", t="#9a7650")
    g.rect(x + 13, z - .9, x + 14.8, z + .9, .25, deck - .25, m="wood", t="#9a7650")
    g.flight(x + 3.4, z + 1.8, "w", 1.5, hold, deck, "wood", "#86643f")
    # gaillard d'arrière : cabine dessous, barre dessus
    qd = deck + 2.7
    g.plate(x - 11, z - 3.5, x - 5.6, z + 3.5, qd, (), .25, "wood", "#9a7650")
    g.wall(x - 5.6, z - 3.5, x - 5.6, z + 3.5, 2.45, deck, .2, "wood", "#8b6844", ((3.5, 1.6, 0, 2.1, "door"), (1.4, .9, 1, 1.8, "win"), (5.6, .9, 1, 1.8, "win")))
    for s in (-1, 1):
        g.rect(x - 11, z + s * 3.6 - .15, x - 5.6, z + s * 3.6 + .15, 3.5, deck, m="wood", t="#8b6844")
    g.flight(x - 1.4, z - 2.6, "w", 1.5, deck, qd, "wood", "#86643f")
    g.box(x - 9.3, z, .3, .5, 1.1, qd, m="wood", v=0)
    for mx in (x - 3.2, x + 5.2):
        g.hit(mx, z, .6, .6, 15, deck - 2.6, m="wood")
    g.box(x + 5.2, z, 2.2, 2.2, .2, 12.2, m="wood", t=k, v=0)
    for i, a in enumerate((-8, -3.6, 6.6)):
        g.crate(x + a, z + (2.6 if i % 2 else -2.7), .9, hold)
    g.barrel(x + 7.6, z + 2.4, hold); g.barrel(x + 6.8, z + 2.7, hold); g.barrel(x + 1.2, z - 2.9, deck); g.crate(x + 7.8, z - 1.4, .9, deck)
    g.light(x - 8, deck + 2.1, z, "#ffb866", 9, 8); g.light(x + 1, hold + 2.0, z - 1, "#ffb866", 9, 9); g.light(x - 6, hold + 2.0, z, "#ffb866", 7, 8)
    g.spot(x - 9.8, z + 1.8, deck, 3, E); g.spot(x - 8, z - 2.4, deck, 0); g.spot(x - 9.6, z - 1.8, hold, 1, E); g.spot(x + 7.6, z - 2, hold, 1, W); g.spot(x + 10.6, z, deck, 0); g.spot(x - 7.2, z + 2, qd, 0); g.spot(x + 5.2 + .8, z + .6, 12.4, 1, 0); g.spot(x - 4, z + 2, hold, 2)


def oasis_village(g):
    h = lambda *a, **k: g.house(*a, m="plaster", flat=True, **k)
    h(56, 52, 66, 61, 2, t="#efe3cf", door="s"); h(72, 51, 81, 59, 1, t="#e2c7a0", door="s"); h(92, 52, 104, 61, 2, t="#d9a86c", door="w")
    h(56, 72, 65, 83, 1, t="#d9a48c", door="n"); h(70, 72, 78, 82, 2, t="#e2c7a0", door="n"); h(92, 72, 103, 82, 1, t="#efe3cf", door="n")
    for x, z, r, t in ((70, 65.6, 0, "#b5483a"), (75, 65.8, 0, "#3f7f8f"), (88, 66, .1, "#d9a441")):
        y = g.y(x, z); g.hit(x, z, 2.6, 1.0, .95, y, r, "wood"); g.prop("stall", x, z, y, r, 1, t); g.spot(x + 1.8, z + .6, None, 0)

def pyramid(g):
    """Pyramide à degrés : couloir au ras du sol, chambre au trésor, escaliers sur deux faces."""
    cx, cz, y, t, n = 100, 113, .8, "#dcb887", 8
    g.free(cx - 20, cz - 20, cx + 20, cz + 20)
    for i in range(n):
        r, a, b = 17 - i * 2.05, y + i * 1.9, 1.9
        if i < 2:
            for s in (-1, 1):
                g.rect(cx + s * 1.5, cz - r, cx + s * r, cz - 5, b, a, m="concrete", t=t)
                g.rect(cx + s * 6, cz - 5, cx + s * r, cz + 5, b, a, m="concrete", t=t)
            g.rect(cx - r, cz + 5, cx + r, cz + r, b, a, m="concrete", t=t)
        else:
            g.rect(cx - r, cz - r, cx + r, cz + r, b, a, m="concrete", t=t)
    for s, w in ((1, "n"), (0, "e")):
        for i in range(n):
            r = 17 - i * 2.05
            for q in range(5):
                c = r + 1.6 - q * .41
                hh = 1.9 * (q + 1) / 5
                (g.box(cx, cz + c, 3.2, .41, hh, y + i * 1.9, m="concrete", t="#c9a273") if s else g.box(cx - c, cz, .41, 3.2, hh, y + i * 1.9, m="concrete", t="#c9a273"))
    top = y + n * 1.9
    for sx in (-1, 1):
        for sz in (-1, 1):
            g.box(cx + sx * 1.9, cz + sz * 1.9, .5, .5, 2.6, top, m="concrete", t="#c9a273")
        g.box(cx + sx * 4.6, cz - 3.4, .8, .8, 3.8, y, m="concrete", t="#b98f63")
    g.rect(cx - 2.6, cz - 2.6, cx + 2.6, cz + 2.6, .4, top + 2.6, m="concrete", t="#c9a273")
    g.box(cx, cz - .4, 2.4, 1.3, .8, y, m="concrete", t="#b98f63")
    g.spot(cx, cz - .4, y + .8, 3, 0); g.spot(cx - 4.4, cz, y, 1, E); g.spot(cx + 4.4, cz, y, 0); g.spot(cx, cz, top, 1, 0)
    g.light(cx - 3, y + 3, cz + 2, "#ff9d4a", 12, 10); g.light(cx + 3, y + 3, cz - 3, "#ff9d4a", 12, 10); g.light(cx, y + 2.6, cz - 11, "#ff9d4a", 8, 8)
    for x, z in ((86, 95), (114, 95)):
        g.box(x, z, 1.5, 1.5, 7, g.y(x, z) - .4, m="concrete", t="#c9a273"); g.box(x, z, 1, 1, 1.6, g.y(x, z) + 6.6, m="concrete", t="#dcb887")


def desert(g):
    g.move(-262, 4); oasis_village(g)
    g.move(-296, -157); pyramid(g); g.move()
    r = g.rng
    for i in range(9):
        a = i * .7
        g.tree("palm", *[round(v, 2) for v in (-202 + math.cos(a) * (12 + i % 3), 18 + math.sin(a) * (12 + i % 2 * 2))], .9 + i % 4 * .1)
    for x, z in ((-182, 63.5), (-190, 79.5), (-173, 90), (-204, 62), (-160, 100), (-214, 40), (-222, 74), (180, 104), (196, 86), (206, 70), (188, 116), (210, 92)):
        g.tree("palm", x, z, .9 + int(abs(x * 7 + z)) % 5 * .08)
    n = 0
    while n < 20:
        x, z = r.uniform(-230, -150), r.uniform(-80, 104)
        _, s, _ = zone(x, z)
        if s > .8 and shore(x, z) > .97 and lake(x, z) > 1.3 and g.open(x, z, 4) and math.hypot(x + 202, z - 18) > 16 and all(pad_far(x, z, p) > 3 for p in PADS[3:5]):
            w = r.uniform(2.6, 5.4)
            rock(g, round(x, 2), round(z, 2), round(w, 2), round(w * .7, 2), round(w * .85, 2), round(r.random() * 3, 2)); g.free(x - 3, z - 3, x + 3, z + 3); n += 1
    car(g, -176, 44, .5); car(g, -198, 0, 2)
    for x, z in ((-196, 28), (-208, 10), (-190, 12), (-186, 6), (-168, 108), (-220, 90)):
        g.spot(x, z, None, 0)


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


def ice(g):
    g.move(-42, -30)
    y, white, blue, red = 1.2, "#dfe5e6", "#3a6f86", "#b8412f"
    g.free(-112, -72, -68, -44)
    def base(x0, z0, x1, z1, fl, t, **ops):
        g.rect(x0, z0, x1, z1, .2, y, m="concrete", t="#b9c2c4")
        with work(g, "Laboratoire"):
            shell(x0, z0, x1, z1, fl, t, ops)
        g.light((x0 + x1) / 2, y + 2.9, (z0 + z1) / 2, "#eaf6ff", 12, 12)
        for f in range(fl):
            fy = y + .2 + f * 3.3
            g.spot(x1 - 1.4, z1 - 1.4, fy, 1 if f == fl - 1 else 0, W); g.spot(x1 - 1.4, z0 + 1.4, fy, 0); g.spot(x0 + 1.6, z1 - 1.5, fy, 2 if f == 0 else 0)

    def shell(x0, z0, x1, z1, fl, t, ops):
        for f in range(fl):
            fy = y + .2 + f * 3.3
            g.building(x0, z0, x1, z1, 3.3, y=fy, m="panel", t=t, trim="#4a555b", **(ops if not f else dict(n=ops.get("e", ()) and (((x0 + x1) / 2, 2, 1, 2.2, "win"),), s=(((x0 + x1) / 2, 2, 1, 2.2, "win"),), w=(((z0 + z1) / 2, 1.6, 1, 2.2, "win"),), e=(((z0 + z1) / 2, 1.6, 1, 2.2, "win"),))))
            if f:
                g.plate(x0 + .3, z0 + .3, x1 - .3, z1 - .3, fy, [(x0 + .6, z0 + 1, x0 + 2.1, z0 + 4.8)], .2, "metal", "#9aa6aa")
                g.flight(x0 + 1.35, z0 + 5, "n", 1.4, fy - 3.3, fy, "metal", "#8a9296")
        g.rect(x0 - .3, z0 - .3, x1 + .3, z1 + .3, .3, y + .2 + fl * 3.3, m="snow")
    base(-110, -70, -96, -58, 2, white, s=((-103, 1.4, 0, 2.2, "door"),), e=((-64, 1.4, 0, 2.2, "door"),), n=((-103, 2, 1, 2.2, "win"),), w=((-64, 1.6, 1, 2.2, "win"),))
    base(-86, -70, -70, -61, 1, red, s=((-78, 2.6, 0, 2.6),), w=((-65.5, 1.3, 0, 2.2, "door"),), n=((-82, 1.6, 1, 2.2, "win"), (-74, 1.6, 1, 2.2, "win")), e=((-65.5, 1.6, 1, 2.2, "win"),))
    base(-88, -54, -76, -45, 1, blue, n=((-82, 1.4, 0, 2.2, "door"),), w=((-49.5, 1.6, 1, 2.2, "win"),), s=((-82, 1.3, 0, 2.2, "door"),), e=((-49.5, 1.6, 1, 2.2, "win"),))
    g.prop("console", -100, -68.8, y + .2); g.hit(-100, -68.8, 2, .8, 1, y + .2)
    g.prop("dome", -106, -50, y); g.hit(-106, -50, 4.6, 4.6, 5.2, y); g.hit(-106, -50, 4.6, 4.6, 5.2, y, Q / 2)
    g.prop("antenna", -92, -60, y); g.hit(-92, -60, 1, 1, 8, y, m="metal"); g.prop("helipad", -98, -50, y + .02)
    g.prop("snowcat", -72, -54, y, .4); g.hit(-72, -54, 2.4, 4.6, 2.2, y, .4, "metal")
    for x, z, t in ((-91, -47, "#b8412f"), (-90.3, -46.4, "#d9a636"), (-68, -62, "#3a6f86")):
        g.barrel(x, z, y, t)
    g.container(-66.6, -47, .2, g.y(-66.6, -47) - .1, blue, True); g.spot(-66.6, -47, g.y(-66.6, -47), 1, 0)
    g.move()
    n = 0
    while n < 58:
        x, z = g.rng.uniform(-190, -80), g.rng.uniform(-130, -50)
        i, _, _ = zone(x, z)
        if i > .5 and shore(x, z) > .9 and g.open(x, z, 1.6) and pad_far(x, z, PADS[5]) > 1.5 and lake(x, z) > 1.15:
            if n % 6 == 5:
                w = g.rng.uniform(3, 5.6); rock(g, round(x, 2), round(z, 2), round(w, 2), round(w * .85, 2), round(w * .8, 2), round(g.rng.random() * 3, 2), "snow")
            else:
                tree(g, "pine", round(x, 2), round(z, 2), g.rng.uniform(.85, 1.5), snow=1)
            g.free(x - 1.4, z - 1.4, x + 1.4, z + 1.4); n += 1


def volcano(g):
    vx, vz = VOLC
    r = g.rng
    n = 0
    while n < 44:                                                # forêt calcinée
        a, d = r.random() * 6.283, r.uniform(24, 60)
        x, z = (vx + math.cos(a) * d, vz + math.sin(a) * d) if n % 3 else (r.uniform(-90, 10), r.uniform(-118, -68))
        if zone(x, z)[2] > .7 and shore(x, z) > .92 and g.open(x, z, 1.4) and all(seg(x, z, p) > w + 1.4 for p, w in FLOWS):
            y = g.y(x, z) - .1
            s = r.uniform(.8, 1.3)
            g.hit(x, z, .4, .4, 4 * s, y, m="wood"); g.prop("burnt", x, z, y, r.random() * 6, round(s, 2), seed=r.randint(1, 9999)); n += 1
    n = 0
    while n < 34:
        a, d = r.random() * 6.283, r.uniform(18, 58)
        x, z = (vx + math.cos(a) * d, vz + math.sin(a) * d) if n % 2 else (r.uniform(-90, 10), r.uniform(-118, -68))
        if zone(x, z)[2] > .7 and shore(x, z) > .94 and g.open(x, z, 3) and all(seg(x, z, p) > w + 3 for p, w in FLOWS):
            w = r.uniform(2.4, 5); rock(g, x, z, round(w, 2), round(w * r.uniform(.6, 1), 2), round(w * .85, 2), r.random() * 3, "ash"); n += 1
    # poste de recherche abandonné, au pied du volcan, et campement au bord du cratère
    g.house(-34, -80, -23, -70, 1, "concrete", "#6d6a66", "w", h=3.2, flat=True)
    x, z = vx + 14.5, vz - 6
    for a in range(3):
        g.spot(vx + math.cos(2.0 + a * 1.5) * 14.6, vz + math.sin(2.0 + a * 1.5) * 14.6, None, 1 if a else 3, 0)
    for a in range(9):
        q = a * .7 + .3
        x, z = vx + math.cos(q) * (30 + a % 3 * 8), vz + math.sin(q) * (30 + a % 3 * 8)
        if all(seg(x, z, p) > w + .8 for p, w in FLOWS):
            g.spot(x, z, None, 0)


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


def station(g):
    # station-service
    y = .2
    g.free(-19, -83, 19, -51)
    for x in (6, 15):
        g.box(x, -58, .5, .5, 4.6, y, m="metal", t="#d8dbd8")
    g.box(10.5, -58, 14, 8, .5, y + 4.6, m="panel", t="#e4e7e6"); g.box(10.5, -53.96, 14, .1, .5, y + 4.6, m="panel", t="#b8412f", c=0); g.box(3.46, -58, .1, 8, .5, y + 4.6, m="panel", t="#b8412f", c=0)
    for x in (8.4, 12.6):
        g.box(x, -58, .9, .55, 1.7, y, m="panel", t="#b8412f"); g.box(x, -58, 1.6, 1.2, .16, y, m="concrete", t="#b9b6ac")
    g.house(6, -80, 18, -70, 1, "brick", "#d8d0c4", "s", h=3.5, flat=True); g.house(-16, -78, -7, -69, 1, "corrugated", "#8d989c", "s", h=4, flat=True)
    car(g, 10.4, -62.6, Q); car(g, -10, -62, .4); g.spot(10.5, -58, y + 5.12, 1, 0); g.spot(4, -66, None, 0)


def barn(g, y):
    g.building(8, 66, 24, 82, 5.4, y=y, m="wood", t="#9c4a38", w=((74, 4, 0, 3.8),), e=((74, 4, 0, 3.8),), n=((16, 1.6, 2.6, 4, "win"),), s=((16, 1.6, 2.6, 4, "win"),), trim="#e6dccb"); g.free(7, 65, 25, 83)
    g.plate(8.3, 76.6, 23.7, 81.7, y + 2.9, [(9.4, 76.6, 11, 80.4)], .2, "wood", "#a8834f"); g.flight(10.2, 80.8, "n", 1.5, y, y + 2.9, "wood", "#a8834f")
    g.prop("roof", 16, 74, y + 5.4, 0, 1, "#6f7a80", L=17, W=17, h=4.4, g="#9c4a38", gm="wood", m="corrugated")
    for i in range(6):
        g.box(16, 74, 17, 17 * (1 - (i + .5) / 6), 4.4 / 6, y + 5.4 + i * 4.4 / 6, m="metal", v=0)


def farm(g):
    # ferme : grange, silos, champs
    y = g.y(12, 74)
    with work(g, "Grange"):
        barn(g, y)
    for x, z, k in ((11, 69, 0), (13, 68.6, 0), (21, 70, 0), (12, 69, 1.2), (20, 79, 2.92), (15, 80, 2.92)):
        g.box(x, z, 1.7, 1.1, 1.1, y + k, m="cloth", t="#c9a95a")
    g.spot(22, 80, y + 2.9, 1, W); g.spot(22, 68, y, 0); g.spot(14, 78, y, 2)
    for x in (30, 34.6):
        yy = g.y(x, 70); g.hit(x, 70, 3.2, 3.2, 9, yy, m="metal"); g.hit(x, 70, 3.2, 3.2, 9, yy, Q / 2, m="metal"); g.prop("silo", x, 70, yy, 0, 1)
    g.house(-16, 64, -5, 73, 2, "wood", "#c9b28c", "e", "#5b6a72")
    for x, z in ((-14, 84), (-20, 98), (12, 98), (22, 108), (-10, 110)):
        yy = g.y(x, z); g.box(x, z, 1.7, 1.1, 1.1, yy, m="cloth", t="#c9a95a", r=x * .3); g.spot(x + 1.4, z + .8, None, 0)


def country(g):
    g.move(246, 53); village(g)
    g.move(122, 172); station(g)
    g.move(52, -82); farm(g)
    g.move()
    g.tower(154, 86, 171, 102, 5, "#b7a58c"); g.house(176, 86, 190, 98, 2, "brick", "#cbb8a4", "w", h=3.4, flat=True); g.house(154, 108, 168, 120, 2, "plaster", "#d9cbb4", "e", h=3.4, flat=True); g.house(176, 106, 190, 118, 1, "brick", "#c9a68c", "w", h=3.4, flat=True)
    # cabane de la clairière et poste forestier
    g.house(98, -4, 107, 4, 1, "wood", "#a8814f", "e", "#4f5b46", h=2.9); g.house(160, -110, 170, -101, 2, "wood", "#8f6c44", "s", "#4f5b46", h=2.9); g.house(44, 100, 53, 109, 1, "wood", "#9a7345", "n", "#5b4636", h=2.9)
    train(g); bridges(g)
    r = g.rng
    woods = ((lambda x, z: smooth(108, 126, x) * smooth(-14, -30, z), (100, 225, -145, -8), 310, 1.3), (lambda x, z: smooth(30, 38, x) * smooth(80, 70, x) * smooth(66, 80, z), (28, 84, 60, 140), 84, 1.4),
             (lambda x, z: smooth(74, 86, x) * smooth(6, -4, abs(z + 8) - 16), (72, 185, -36, 24), 58, 1.9), (lambda x, z: .5, (-150, 230, -150, 145), 78, 2.4))
    for k, (f, (x0, x1, z0, z1), want, gap) in enumerate(woods):   # grande forêt, bois du sud, clairière, puis arbres épars
        n = t = 0
        while n < want and t < 20000:
            t += 1
            x, z = round(r.uniform(x0, x1), 2), round(r.uniform(z0, z1), 2)
            if r.random() > f(x, z) or not g.open(x, z, gap) or lake(x, z) < 1.15 or shore(x, z) < .96 or math.hypot(x - 114, z + 14) < 13 or sum(zone(x, z)) > .15 or g.y(x, z) < -.2:
                continue
            if r.random() < (.52 if k == 0 else .72):
                tree(g, "tree", x, z, r.uniform(.95, 1.6 if k == 0 else 1.35), t=r.choice(["#ffffff", "#e6f0c8", "#d6e6b0", "#c6d8a0"] if k == 0 else ["#ffffff", "#e6f0c8", "#d6e6b0", "#f0dca0"]))
            else:
                tree(g, "pine", x, z, r.uniform(1.05, 1.75 if k == 0 else 1.4))
            g.free(x - 1.2, z - 1.2, x + 1.2, z + 1.2); n += 1
    for lim, want in ((lambda x, z: any(((x - a) / c) ** 2 + ((z - b) / d) ** 2 < 1 for a, b, c, d, _ in FOGS), 150), (lambda x, z: True, 110)):
        n = 0
        while n < want:
            x, z = round(r.uniform(-150, 230), 2), round(r.uniform(-145, 145), 2)
            if lim(x, z) and sum(zone(x, z)) < .2 and shore(x, z) > .96 and lake(x, z) > 1.08 and g.open(x, z, .5):
                g.prop("bush", x, z, g.y(x, z) - .05, r.random() * 6, round(r.uniform(.7, 1.4), 2), r.choice(["#ffffff", "#dfeac0", "#cfe0a8"]), seed=r.randint(1, 9999)); n += 1
    n = 0
    while n < 26:
        x, z = round(r.uniform(-90, 225), 2), round(r.uniform(-140, 135), 2)
        if sum(zone(x, z)) < .3 and shore(x, z) > .9 and lake(x, z) > 1.2 and g.open(x, z, 3):
            w = r.uniform(2, 4.4); rock(g, x, z, round(w, 2), round(w * .72, 2), round(w * .85, 2), round(r.random() * 3, 2)); g.free(x - 2, z - 2, x + 2, z + 2); n += 1
    n = 0
    while n < 80:                                                # butin dispersé dans la nature
        x, z = r.uniform(-225, 225), r.uniform(-140, 140)
        if shore(x, z) > .97 and lake(x, z) > 1.12 and g.open(x, z, 1) and g.y(x, z) > -.1 and not any(seg(x, z, p) < w + 1 for p, w in FLOWS) and math.hypot(x - VOLC[0], z - VOLC[1]) > 18:
            g.spot(x, z, None, 0 if r.random() < .8 else 2); n += 1


def island():
    g = Island()
    city(g)
    g.move(-107, -12); port(g); ship(g); g.move()
    g.free(150, -108, 172, -99)
    towers(g); cave(g); tunnels(g)
    desert(g); ice(g); volcano(g); country(g)
    g.lights = [[round(v, 2) if isinstance(v, float) else v for v in l] for l in g.lights]
    for i in range(20):                                          # départs d'entraînement (le mode Battle Royale saute du bus)
        a = i / 20 * 2 * math.pi
        x, z = TOWER[0] + math.cos(a) * 24, TOWER[1] + math.sin(a) * 24
        p = [round(x, 2), round(g.y(x, z), 2), round(z, 2), round(math.atan2(x - TOWER[0], z - TOWER[1]), 3)]
        g.spawns["ffa"].append(p); g.spawns["ab"[i % 2]].append(p)
    return g


NAMES = [["Tour ORIS", -7, -13], ["Place VOLTAR", -7, 19], ["Grande Ville", -56, 82], ["Port", -56, -12], ["Bateau pirate", -110, -15], ["Village des sables", -182, 72], ["Pyramide", -196, -44], ["Les Dunes", -196, 18], ["Base polaire", -132, -88],
         ["Volcan", 46, -88], ["Champ de lave", -40, -92], ["La Ferme", 60, 2], ["Clairière", 112, -8], ["Grande Forêt", 160, -84], ["Bois du Sud", 56, 100], ["Le Bourg", 150, 52], ["Station-service", 122, 106], ["La Plage", 200, 96]]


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
    d.update(relief={"s": STEP, "nx": g.n, "nz": g.m, "wade": WADE, "h": g.hgt, "z": climates(), "under": g.under, "holes": g.holes}, roads=[[p, w, k] for p, w, k in ROADS + AVENUES], paved=PAVED, ice=ICE, water=WATER, loot=g.loot, lifts=g.lifts, boss=g.boss, names=NAMES, lm=1.5,
             lava={"y": LAVA, "x": VOLC[0], "z": VOLC[1], "r": CRATER - .6, "flows": [[p, w] for p, w in FLOWS], "pools": g.pools}, works=g.works, rail=g.rail, watch=g.watch, fogs=FOGS, br=1)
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
