"""Ouvrages de L'Île : train sur viaduc, ponts sabotables, galeries secrètes, grotte du volcan, phares et tours de guet.

Chaque construction qui peut s'effondrer est notée dans `g.works` : première et dernière boîte, objets, volume, solidité (en bombes).
Les galeries passent sous le relief : `g.under` liste les rectangles où le terrain n'est plus qu'une couche, `g.holes` ceux où il est ouvert.
"""
import math
from contextlib import contextmanager

from maps import E, Q, W

RAIL, PLAT = 7.0, 7.95                # dessus du tablier, plancher du train et des quais
CAR = (9.0, .5, 2.7)                  # voiture : longueur, écart, largeur
CAVE = (46, -88, 15, 2.0)             # grotte : centre, rayon, sol
STEEL, DARK, RUST = "#8a949b", "#3b434a", "#8c5a3e"


@contextmanager
def work(g, name, hp=1, kind="house", ties=()):
    a, p = len(g.boxes), len(g.props)
    yield
    v = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]
    for x, y, z, w, h, d, r, _, _, f in g.boxes[a:]:
        ex, ez = abs(math.cos(r)) * w / 2 + abs(math.sin(r)) * d / 2, abs(math.sin(r)) * w / 2 + abs(math.cos(r)) * d / 2
        v = [min(v[0], x - ex), min(v[1], y), min(v[2], z - ez), max(v[3], x + ex), max(v[4], y + h), max(v[5], z + ez)]
    g.works.append({"n": name, "k": kind, "b": [a, len(g.boxes)], "p": [p, len(g.props)], "v": [round(q, 2) for q in v], "hp": hp, "ties": list(ties)})


def solid(g, x, z, r, y0, y1):
    """Vrai si une boîte occupe déjà ce cercle."""
    for bx, by, bz, w, h, d, a, _, _, f in g.boxes:
        if f & 1 and by < y1 and by + h > y0 and abs(x - bx) < 20 and abs(z - bz) < 20 or f & 1 and max(w, d) > 30 and by < y1 and by + h > y0:
            c, s = math.cos(a), math.sin(a)
            px, pz = x - bx, z - bz
            if abs(px * c - pz * s) < w / 2 + r and abs(px * s + pz * c) < d / 2 + r:
                return True
    return False


# ---- train -------------------------------------------------------------
class Line:
    """Ligne brisée aux angles arrondis, repérée par la distance parcourue."""
    def __init__(self, pts, r=11):
        out = [pts[0]]
        for (ax, az), (bx, bz), (cx, cz) in zip(pts, pts[1:], pts[2:]):
            la, lc = math.hypot(ax - bx, az - bz), math.hypot(cx - bx, cz - bz)
            q = min(r, la * .45, lc * .45)
            p0, p1 = (bx + (ax - bx) * q / la, bz + (az - bz) * q / la), (bx + (cx - bx) * q / lc, bz + (cz - bz) * q / lc)
            for i in range(6):
                t = i / 5
                out.append(tuple((1 - t) ** 2 * u + 2 * t * (1 - t) * v + t * t * w for u, v, w in zip(p0, (bx, bz), p1)))
        out.append(pts[-1])
        self.p = [(round(x, 2), round(z, 2)) for x, z in out]
        self.s = [0]
        for (ax, az), (bx, bz) in zip(self.p, self.p[1:]):
            self.s.append(self.s[-1] + math.hypot(bx - ax, bz - az))
        self.L = self.s[-1]

    def at(self, s, off=0):
        """Point à la distance s, décalé vers la droite du sens est ; et direction."""
        i = 0
        while i < len(self.s) - 2 and self.s[i + 1] < s:
            i += 1
        (ax, az), (bx, bz) = self.p[i], self.p[i + 1]
        l = self.s[i + 1] - self.s[i]
        ux, uz, d = (bx - ax) / l, (bz - az) / l, s - self.s[i]
        return ax + ux * d - uz * off, az + uz * d + ux * off, ux, uz

    def near(self, x):
        """Distance parcourue au point d'abscisse x (la ligne va toujours vers l'est)."""
        for i in range(len(self.p) - 1):
            if self.p[i][0] <= x <= self.p[i + 1][0]:
                return self.s[i] + (self.s[i + 1] - self.s[i]) * (x - self.p[i][0]) / (self.p[i + 1][0] - self.p[i][0])
        return 0 if x < self.p[0][0] else self.L


def beam(g, R, a, b, off, w, h, y, **k):
    """Poutre qui suit la voie de a à b."""
    x0, z0, _, _ = R.at(a, off)
    x1, z1, _, _ = R.at(b, off)
    g.box((x0 + x1) / 2, (z0 + z1) / 2, math.hypot(x1 - x0, z1 - z0) + .04, w, h, y, r=math.atan2(z0 - z1, x1 - x0), **k)


def steps(g, x, z, ux, uz, width, top, m="metal", t=STEEL):
    """Escalier ajouré qui descend de (x, z) dans la direction (ux, uz) jusqu'au terrain."""
    r, y, i = math.atan2(-uz, ux), top, 0
    while i < 40:
        c, y = .46 * (i + .5), top - .42 * (i + 1)
        px, pz = x + ux * c, z + uz * c
        gy = g.y(px, pz)
        if y <= gy + .05:
            break
        lo = max(gy - .3, y - .67)
        g.box(px, pz, .47, width, y - lo, lo, m=m, t=t, r=r)
        i += 1
    n = i * .46
    if n:
        g.prop("rampe", round(x, 3), round(z, 3), round(top, 3), r, 1, l=round(n, 2), h=round(n * .913, 2), w=round(width, 2))
    for s in (-1, 1):                                            # garde-corps : collision en trois pans, dessin à part
        for j in range(3):
            c = n * (j + .5) / 3
            g.box(x + ux * c - uz * s * width / 2, z + uz * c + ux * s * width / 2, n / 3, .07, .9 + n / 3 * .913, top - (c + n / 6) * .913, m="metal", t=DARK, r=r, v=0)
    g.free(min(x, x + ux * n) - 2, min(z, z + uz * n) - 2, max(x, x + ux * n) + 2, max(z, z + uz * n) + 2)


def portal(g, R, s):
    x, z, ux, uz = R.at(s)
    r = math.atan2(-uz, ux)
    for k in (-1, 1):
        px, pz = x - uz * k * 4.4, z + ux * k * 4.4
        y = g.y(px, pz) - .5
        g.box(px, pz, .75, .7, 6.65 - y, y, m="concrete", t="#a7a59e", r=r)
        g.box(px, pz, 1.15, 1.0, .9, y, m="concrete", t="#8f9498", r=r)
    g.box(x, z, .9, 9.5, .7, 5.95, m="concrete", t="#a7a59e", r=r)


def track(g, R, a, b):
    """Tronçon de viaduc : tablier, poutres, rails, traverses et portiques."""
    cut = sorted({a, b, *[s for s in R.s if a < s < b]})
    for p, q in zip(cut, cut[1:]):
        n = max(1, round((q - p) / 9))
        for i in range(n):
            u, v = p + (q - p) * i / n, p + (q - p) * (i + 1) / n
            beam(g, R, u, v, 0, 3.5, .34, RAIL - .34, m="concrete", t="#9a9d9c")
            for k in (-1, 1):
                beam(g, R, u, v, k * 1.62, .16, .34, RAIL, m="metal", t=RUST)
                beam(g, R, u, v, k * 1.1, .3, .6, RAIL - .92, m="metal", t=RUST, c=0)
                beam(g, R, u, v, k * .72, .09, .16, RAIL + .06, m="metal", t="#b9c2c8", c=0)
    s = a + .5
    while s < b:
        x, z, ux, uz = R.at(s)
        g.box(x, z, .26, 2.3, .07, RAIL, m="wood", t="#5d4a36", r=math.atan2(-uz, ux), c=0)
        s += 1.5
    s = a + 2
    while s < b - 1:
        for d in (0, -1.2, 1.2, -2.4, 2.4, -3.6, 3.6, -4.8, 4.8):
            t = s + d
            x, z, ux, uz = R.at(t)
            if a + .6 < t < b - .6 and all(not solid(g, x - uz * k, z + ux * k, .5, .5, 6) and not road(x - uz * k, z + ux * k) for k in (-4.4, 4.4)):
                portal(g, R, t)
                break
        s += 12.5


def road(x, z):
    from island import AVENUES, ROADS, seg
    return any(seg(x, z, p) < w / 2 - .1 for p, w, _ in ROADS + AVENUES)


def halt(g, R, name, s, side, stairs, L=29):
    """Gare en hauteur, au bord de la voie. side : 1 au sud, -1 au nord. stairs : positions des escaliers."""
    a, b = s - L / 2, s + L / 2
    o = side * 3.2
    beam(g, R, a, b, o, 2.8, .3, PLAT - .3, m="concrete", t="#b9b6ac")
    beam(g, R, a, b, side * 1.86, .14, .02, PLAT, m="glow", t="#ffcf6a", c=0)
    beam(g, R, a + 2, b - 2, o + side * .2, 2.7, .14, PLAT + 2.95, m="metal", t="#46545e")
    cuts = [a, *[v for q in sorted(stairs) for v in (q - 1.1, q + 1.1)], b]
    for p, q in zip(cuts[::2], cuts[1::2]):
        beam(g, R, p, q, side * 4.52, .1, 1.0, PLAT, m="metal", t=DARK)
    for q in (a + .05, b - .05):
        x, z, ux, uz = R.at(q, o)
        g.box(x, z, .1, 2.7, 1.0, PLAT, m="metal", t=DARK, r=math.atan2(-uz, ux))
    for i in range(4):                                           # poteaux, du sol au toit
        q = a + 2.6 + i * (L - 5.2) / 3
        x, z, ux, uz = R.at(q, side * 4.3)
        if any(abs(q - e) < 1.5 for e in stairs):
            x, z, ux, uz = R.at(q + 2.2, side * 4.3)
        y = g.y(x, z) - .4
        if not road(x, z):
            g.box(x, z, .5, .5, PLAT - .3 - y, y, m="concrete", t="#a7a59e", r=math.atan2(-uz, ux))
        g.box(x, z, .14, .14, 2.95, PLAT, m="metal", t=DARK, r=math.atan2(-uz, ux))
    for q in (a + 7, b - 7):                                     # bancs, éclairage
        x, z, ux, uz = R.at(q, side * 4.0)
        g.box(x, z, 2.2, .5, .46, PLAT, m="wood", t="#8d7355", r=math.atan2(-uz, ux))
        x, z, _, _ = R.at(q, o)
        g.prop("striplight", x, z, PLAT + 2.78, math.atan2(-uz, ux)); g.light(x, PLAT + 2.6, z, "#ffe9c8", 9, 10)
        g.spot(x, z, PLAT, 1 if q == a + 7 else 0, 0 if side < 0 else math.pi)
    for q in stairs:
        x, z, ux, uz = R.at(q, side * 4.55)
        steps(g, x, z, -uz * side, ux * side, 2.0, PLAT)
    x, z, ux, uz = R.at(s, side * 4.62)
    g.prop("panneau", x, z, PLAT + 2.2, math.atan2(-uz, ux) + (0 if side > 0 else math.pi), 1, txt=name)
    x, z, ux, uz = R.at(s, side * 1.7)
    g.prop("panneau", x, z, PLAT + 3.1, math.atan2(-uz, ux) + (math.pi if side > 0 else 0), 1, txt=name)


def train(g):
    R = Line([(-205, 71), (-152, 71), (-138, 66), (26, 66), (52, 70), (84, 62), (112, 52), (193, 52)])
    n = R.near
    stops = [n(-187.5), n(-77.5), n(67.5), n(174.5)]
    west, east = (n(-154.5), n(-140.5)), (n(27.5), n(49.5))
    track(g, R, 0, west[0])
    first = len(g.works)
    with work(g, "Viaduc de l'Ouest", 2, "rail"):
        track(g, R, *west)
    track(g, R, west[1], east[0])
    with work(g, "Viaduc de la Ferme", 2, "rail"):
        track(g, R, *east)
    track(g, R, east[1], R.L)
    for s, k in ((.4, 1), (R.L - .4, -1)):                       # heurtoirs
        x, z, ux, uz = R.at(s)
        g.box(x, z, .5, 2.6, 1.3, RAIL, m="metal", t="#b8412f", r=math.atan2(-uz, ux))
    halt(g, R, "Village des sables", stops[0], 1, (n(-194.4), n(-178)))
    halt(g, R, "Grande Ville", stops[1], 1, (n(-84.2), n(-71.2)))
    halt(g, R, "La Ferme", stops[2], -1, (n(59), n(76)))
    halt(g, R, "Le Bourg", stops[3], -1, (n(173.4), n(187)))
    g.rail = {"p": R.p, "y": PLAT, "stops": [round(s, 2) for s in stops], "car": [*CAR, 3],
              "gaps": [[round(a, 2), round(b, 2), i] for (a, b), i in ((west, first), (east, first + 1))]}
    for i in range(0, len(R.s) - 1):                             # rien ne pousse sous la voie
        (ax, az), (bx, bz) = R.p[i], R.p[i + 1]
        k = max(1, int(R.s[i + 1] - R.s[i]) // 8)
        for j in range(k):
            x0, z0, x1, z1 = ax + (bx - ax) * j / k, az + (bz - az) * j / k, ax + (bx - ax) * (j + 1) / k, az + (bz - az) * (j + 1) / k
            g.free(min(x0, x1), min(z0, z1) - 5, max(x0, x1), max(z0, z1) + 5)


# ---- ponts --------------------------------------------------------------
def bridges(g):
    # pont des Cendres : au-dessus de la coulée de lave, entre le poste de recherche et le nord
    x, z0, z1 = -28, -101.5, -83.5
    y0, y1 = g.y(x, z0), g.y(x, z1)
    y = max(y0, y1) + .15
    with work(g, "Pont des Cendres", 1, "bridge"):
        for i in range(9):
            c = z0 + (i + .5) * 2
            top = y + math.sin((i + .5) / 9 * math.pi) * .5
            g.box(x, c, 3.2, 2.02, .22, top - .22, m="wood", t="#6e5640" if i % 2 else "#7b6149")
            for s in (-1, 1):
                g.box(x + s * 1.55, c, .1, 2.02, .12, top + .95, m="wood", t="#5d4a36", c=0)
                g.box(x + s * 1.55, c, .14, .14, 1.0, top, m="wood", t="#5d4a36", c=0)
                g.hit(x + s * 1.58, c, .1, 2.02, 1.05, top, m="wood")
            g.box(x, c, .3, 2.02, .35, top - .57, m="wood", t="#4d3c2c", c=0)
        for s in (-1, 1):
            for c in (z0 + 4.5, z1 - 4.5):
                g.box(x + s * 1.3, c, .35, .35, y + 3, -3, m="wood", t="#4d3c2c")
        steps(g, x, z0, 0, -1, 2.6, y, "wood", "#6e5640")
        steps(g, x, z1, 0, 1, 2.6, y, "wood", "#6e5640")
    g.free(x - 3, z0 - 3, x + 3, z1 + 3)
    g.spot(x, (z0 + z1) / 2, y + .5, 1, Q)
    # longue passerelle du lac : de la rive sud au bateau pirate
    x, z0, z1 = -104.5, -11.1, 27.6
    n = 19
    with work(g, "Passerelle du lac", 1, "bridge"):
        d, end = (z1 - z0) / n, g.y(x, z1)
        for i in range(n):
            t = (i + .5) / n
            top = 3.32 + (end + .1 - 3.32) * t - math.sin(t * math.pi) * .75
            g.box(x, z0 + (i + .5) * d, 2.4, d + .02, .16, top - .16, m="wood", t="#8d7355" if i % 2 else "#9a7f5e")
            for s in (-1, 1):
                g.box(x + s * 1.18, z0 + (i + .5) * d, .07, d + .02, .07, top + .95, m="wood", t="#c9b48a", c=0)
                g.box(x + s * 1.18, z0 + (i + .5) * d, .08, .08, 1.0, top, m="wood", t="#5d4a36", c=0)
        for i in (5, 10, 15):
            for s in (-1, 1):
                g.box(x + s * 1.0, z0 + i * d, .26, .26, 7.5, -5.4, m="wood", t="#5d4a36")
    g.box(x, z0 + .1, 1.8, .7, .42, 2.5, m="wood", t="#8d7355"); g.box(x, z0 - .3, 1.8, .5, .8, 2.5, m="wood", t="#8d7355")
    g.free(x - 3, 20, x + 3, z1 + 4)


# ---- galeries -----------------------------------------------------------
class Dig:
    def __init__(self, g, m="concrete", t="#8f928f", floor="concrete", ft="#77797a", lamp="#ffe2b0"):
        self.g, self.m, self.t, self.f, self.ft, self.lamp = g, m, t, floor, ft, lamp

    def cover(self, x0, z0, x1, z1):
        self.g.under.append([round(v, 2) for v in (min(x0, x1) - .4, min(z0, z1) - .4, max(x0, x1) + .4, max(z0, z1) + .4)])

    def room(self, x0, z0, x1, z1, y, h, gaps=()):
        """Salle ou couloir : sol, plafond et quatre murs. gaps : (côté, milieu, largeur) laissés ouverts."""
        g, th = self.g, .3
        g.rect(x0 - th, z0 - th, x1 + th, z1 + th, .3, y - .3, m=self.f, t=self.ft)
        g.rect(x0 - th, z0 - th, x1 + th, z1 + th, .3, y + h, m=self.m, t=self.t)
        for s in "nsew":
            a, b = (x0 - th, x1 + th) if s in "ns" else (z0, z1)
            cut = [a]
            for q in sorted(q for q in gaps if q[0] == s):
                cut += [q[1] - q[2] / 2, q[1] + q[2] / 2]
            cut.append(b)
            for p, q in zip(cut[::2], cut[1::2]):
                if q - p > .02:
                    if s in "ns":
                        g.rect(p, z0 - th if s == "n" else z1, q, z0 if s == "n" else z1 + th, h, y, m=self.m, t=self.t)
                    else:
                        g.rect(x0 - th if s == "w" else x1, p, x0 if s == "w" else x1 + th, q, h, y, m=self.m, t=self.t)
        self.cover(x0, z0, x1, z1)

    def tube(self, x0, z0, x1, z1, y, w=2.4, h=2.6, ends="", gaps=(), step=11):
        """Couloir droit entre deux points ; `ends` ferme une extrémité (côté n, s, e ou w)."""
        g, lx = self.g, abs(x1 - x0) > abs(z1 - z0)
        a, b = (min(x0, x1), max(x0, x1)) if lx else (min(z0, z1), max(z0, z1))
        c = z0 if lx else x0
        r = (a, c - w / 2, b, c + w / 2) if lx else (c - w / 2, a, c + w / 2, b)
        self.room(*r, y, h, [(s, c, w) for s in ("we" if lx else "ns") if s not in ends] + list(gaps))
        n = max(1, round((b - a) / step))
        for i in range(n):
            p = a + (b - a) * (i + .5) / n
            x, z = (p, c) if lx else (c, p)
            g.prop("striplight", x, z, y + h - .14, 0 if lx else Q)
            g.light(x, y + h - .35, z, self.lamp, 7, 9)
        k = a + 2.2
        while k < b - 1:                                         # nervures
            for s in (-1, 1):
                x, z = (k, c + s * (w / 2 - .06)) if lx else (c + s * (w / 2 - .06), k)
                g.box(x, z, .26 if lx else .12, .12 if lx else .26, h, y, m="metal", t=DARK, c=0)
            x, z = (k, c) if lx else (c, k)
            g.box(x, z, .26 if lx else w, w if lx else .26, .1, y + h - .1, m="metal", t=DARK, c=0)
            k += 5.5

    def mouth(self, x0, z0, x1, z1, way, y, h=2.6, hut=None):
        """Bouche : trou aligné sur la grille du terrain, escalier qui monte vers `way`, murets et abri."""
        g = self.g
        g.holes.append([x0, z0, x1, z1])
        g.free(x0 - 2.5, z0 - 2.5, x1 + 2.5, z1 + 2.5)
        cx, cz, ux, uz = (x0 + x1) / 2, (z0 + z1) / 2, *{"n": (0, -1), "s": (0, 1), "e": (1, 0), "w": (-1, 0)}[way]
        ex, ez = cx + ux * (x1 - x0) / 2, cz + uz * (z1 - z0) / 2                    # bord où l'on sort
        ww = (z1 - z0) if ux else (x1 - x0)
        top = min(g.y(ex + a * uz, ez + a * ux) for a in (-1, 0, 1)) + .02
        n = math.ceil((top - y) / .42)
        L = n * .46
        bx, bz = ex - ux * L, ez - uz * L                        # pied de l'escalier
        g.flight(bx, bz, way, ww - .1, y, top, "concrete", "#9aa0a3")
        fx, fz = cx - ux * (x1 - x0) / 2, cz - uz * (z1 - z0) / 2                    # fond du trou
        hi = lambda a, b: max(g.y(a, b), g.y(a + .8, b), g.y(a - .8, b), g.y(a, b + .8), g.y(a, b - .8)) + .85
        k = max(1, round(((x1 - x0) if ux else (z1 - z0)) / 2.5))
        for i in range(k):                                       # murs latéraux, qui suivent la pente
            for s in (-1, 1):
                px, pz = (x0 + (i + .5) * 2.5, cz + s * (ww / 2 + .12)) if ux else (cx + s * (ww / 2 + .12), z0 + (i + .5) * 2.5)
                t = hi(px, pz)
                g.box(px, pz, 2.52 if ux else .3, .3 if ux else 2.52, t - y + .3, y - .3, m=self.m, t=self.t)
        t = hi(fx, fz)
        g.box(fx - ux * .1, fz - uz * .1, .3 if ux else ww + .5, ww + .5 if ux else .3, t - y - h, y + h, m=self.m, t=self.t)
        if (rest := L - ((x1 - x0) if ux else (z1 - z0))) > .05:  # bas de l'escalier, déjà sous le terrain
            self.shaft(bx, bz, fx, fz, y, h, ww)
        self.cover(min(bx, ex) - .1, min(bz, ez) - .1, max(bx, ex) + .1, max(bz, ez) + .1) if rest > 0 else self.cover(x0, z0, x1, z1)
        if ux:
            self.cover(min(bx, ex), z0, max(bx, ex), z1)
        else:
            self.cover(x0, min(bz, ez), x1, max(bz, ez))
        g.light(bx + ux, y + h - .4, bz + uz, self.lamp, 7, 8)
        if hut:
            for a in (-1, 1):
                for b in (-1, 1):
                    px, pz = cx + a * ((x1 - x0) / 2 + .1), cz + b * ((z1 - z0) / 2 + .1)
                    g.box(px, pz, .16, .16, top + 2.7 - g.y(px, pz) + .3, g.y(px, pz) - .3, m="metal", t=DARK)
            g.box(cx, cz, x1 - x0 + 1, z1 - z0 + 1, .14, top + 2.7, m="corrugated", t=hut)
        return bx, bz

    def shaft(self, ax, az, bx, bz, y, h, w):
        """Murs et plafond autour du bas d'un escalier, entre son pied et le bord du trou."""
        g = self.g
        x0, x1, z0, z1 = min(ax, bx), max(ax, bx), min(az, bz), max(az, bz)
        lx = x1 - x0 > z1 - z0
        cx, cz, l = (x0 + x1) / 2, (z0 + z1) / 2, max(x1 - x0, z1 - z0)
        g.box(cx, cz, l if lx else w + .5, w + .5 if lx else l, .3, y + h, m=self.m, t=self.t)
        for s in (-1, 1):
            g.box(cx + (0 if lx else s * (w / 2 + .12)), cz + (s * (w / 2 + .12) if lx else 0), l if lx else .3, .3 if lx else l, h + .3, y - .3, m=self.m, t=self.t)


def tunnels(g):
    # --- galerie du lac : de la chambre de la pyramide au port, sous l'eau, avec une salle au milieu
    d, y = Dig(g, "panel", "#5f7078", "metal", "#6b7478", "#a9e4ff"), -8.4
    bx, _ = d.mouth(-200, -42.5, -190, -40, "w", y)
    d.tube(bx, -41.25, -130, -41.25, y)
    d.room(-130, -44, -120, -33.5, y, 3.4, [("w", -41.25, 2.4), ("e", -36.25, 2.4)])
    d.tube(-120, -36.25, -70, -36.25, y)
    hx, _ = d.mouth(-67.5, -37.5, -57.5, -35, "e", y, hut="#4f7a94")
    d.tube(-70, -36.25, hx, -36.25, y)
    for x, z, k, r in ((-128.4, -34.8, 3, E), (-121.4, -42.6, 1, W), (-125, -43, 2, 0), (-122, -34.6, 0, 0), (-160, -41.25, 0, 0), (-95, -36.25, 0, 0)):
        g.spot(x, z, y, k, r)
    g.prop("console", -125, -34.2, y, math.pi); g.hit(-125, -34.2, 2, .8, 1, y)
    for x, z in ((-128.6, -43), (-128.2, -42)):
        g.barrel(x, z, y)
    g.light(-127, y + 3, -40, "#a9e4ff", 12, 10); g.light(-123, y + 3, -36, "#a9e4ff", 12, 10)
    # --- souterrains de la ville : ruelle de la Grande Ville, dépôt secret, place de la tour, ferme
    d, y = Dig(g, "brick", "#a08672", "concrete", "#7d7f80"), -5.2
    _, bz = d.mouth(-35, 72.5, -32.5, 80, "s", y)
    d.tube(-33.75, 14, -33.75, bz, y)
    d.room(-39, 3.5, -28.5, 14, y, 3.2, [("s", -33.75, 2.4), ("e", 8.75, 2.4)])
    d.tube(-28.5, 8.75, 15, 8.75, y)
    _, bz = d.mouth(15, -5, 17.5, 2.5, "n", y, hut="#46545e")
    d.room(15, bz, 17.5, 10, y, 2.6, [("w", 8.75, 2.4), ("e", 8.75, 2.4), ("n", 16.25, 2.4)])
    bx, _ = d.mouth(37.5, 7.5, 45, 10, "e", y, hut="#9c4a38")
    d.tube(17.5, 8.75, bx, 8.75, y)
    for x, z, k, r in ((-37.6, 12.6, 3, E), (-30, 4.8, 1, W), (-37.6, 5, 2, 0), (-30, 12.6, 0, 0), (-33.75, 40, 0, 0), (-10, 8.75, 0, 0), (30, 8.75, 0, 0)):
        g.spot(x, z, y, k, r)
    for x, z in ((-34, 4.4), (-32.8, 4.4)):
        g.crate(x, z, 1, y)
    g.prop("shelf", -38.3, 8.8, y, Q); g.hit(-38.3, 8.8, 1, 3.6, 2.5, y, 0, "metal")
    g.light(-36, y + 2.9, 9, "#ffe2b0", 12, 10); g.light(-31.5, y + 2.9, 8, "#ffe2b0", 12, 10)


def cave(g):
    """Grotte sous le cratère : grande entrée au sud, galerie de service vers la Grande Forêt à l'est."""
    cx, cz, R, y = CAVE
    d = Dig(g, "cliff", "#a89a90", "gravel", "#c2b3a8", "#ff9d5a")
    g.under.append([cx - 17.5, cz - 17.5, cx + 17.5, cz + 17.5])
    # entrée sud, large de 5 m : tranchée puis galerie
    x0, x1, ze, zc, h = 42.5, 47.5, -35.0, -47.5, 4.4
    g.holes.append([x0, zc, x1, ze]); g.free(x0 - 4, zc - 3, x1 + 4, ze + 7)
    y0 = min(y, g.y(45, ze) + .3)
    g.rect(x0 - .2, cz + R - 1.6, x1 + .2, ze, .4, y - .4, m="gravel", t="#c2b3a8")
    for s in (-1, 1):
        for i in range(5):
            z = ze - (i + .5) * 2.5
            x = 45 + s * 2.72
            t = max(g.y(x + a, z + b) for a in (-1, 0, 1) for b in (-1.2, 0, 1.2)) + .35
            g.box(x, z, .6, 2.54, t - y + .6, y - .6, m="cliff", t="#a89a90")
    t = max(g.y(a, zc + .4) for a in (43, 45, 47)) + .7
    g.rect(x0 - .6, zc - .5, x1 + .6, zc + .15, t - y - h, y + h, m="cliff", t="#a89a90")
    zi = cz + R - .6
    for s in (-1, 1):
        g.rect(45 + s * 2.5, zi, 45 + s * 3.0, zc, h + .4, y - .2, m="cliff", t="#a89a90")
    g.rect(x0 - .5, zi, x1 + .5, zc, .4, y + h, m="cliff", t="#a89a90")
    g.under.append([x0 - .5, zi - 1, x1 + .5, ze])
    for i in range(6):                                           # étais de mine
        z = ze - 6 - i * 5.2
        for s in (-1, 1):
            g.box(45 + s * 2.3, z, .3, .3, h, y, m="wood", t="#6e5640")
        g.box(45, z, 4.9, .34, .34, y + h - .34, m="wood", t="#5d4a36", c=0)
        if i:
            g.prop("lantern", 45 + (1.7 if i % 2 else -1.7), z - .4, y + h - .75); g.light(45 + (1.6 if i % 2 else -1.6), y + h - 1, z - .4, "#ff9d4a", 9, 9)
    # chambre : le rocher visible est un objet, les collisions sont trois anneaux et un plafond
    ez, eh = -88.75, 2.8
    g.prop("cavern", cx, cz, y, 0, 1, R=R, h=13.5, seed=7, doors=[[45 - cx, R, 2.6, h - .05], [R, ez - cz, 1.25, eh]])
    g.rect(cx - R - 1, cz - R - 1, cx + R + 1, cz + R + 1, .4, y - .4, m="gravel", t="#c2b3a8")
    for i in range(24):
        a = (i + .5) / 24 * 2 * math.pi
        dx, dz = math.cos(a), math.sin(a)
        low = h + .2 if dz > .5 and abs(cx + dx * R - 45) < 4.4 else eh + .2 if dx > .5 and abs(cz + dz * R - ez) < 3.2 else 0
        g.box(cx + dx * (R + .45), cz + dz * (R + .45), 1, 4.3, 7 - low, y + low, m="rock", v=0, r=-a)
        if i % 2 == 0:
            g.box(cx + dx * (11.4 + 2.4), cz + dz * (11.4 + 2.4), 4.8, 8.2, 3.4, y + 6.6, m="rock", v=0, r=-a)
            g.box(cx + dx * (7 + 2.4), cz + dz * (7 + 2.4), 4.8, 6.4, 3, y + 10, m="rock", v=0, r=-a)
    for s in (-1, 1):                                            # jambages des deux passages
        g.box(45 + s * 3.4, cz + R + .2, 1.6, 2.6, h, y, m="rock", v=0)
        g.box(cx + R + .4, ez + s * 2.0, 2.6, 1.4, eh, y, m="rock", v=0)
    g.box(cx, cz, 16, 16, .5, y + 13, m="rock", v=0)
    # lac de lave et cascade, corniche au butin, cristaux
    g.pools.append([cx - 3, y + .12, cz - 3, 4.3])
    for i in range(11):
        a = i / 11 * 2 * math.pi
        rock(g, cx - 3 + math.cos(a) * 4.9, cz - 3 + math.sin(a) * 4.9, 1.5 + i % 3 * .3, .7 + i % 2 * .25, 1.3, a, y)
    for i, (a, r, h1) in enumerate(((3.5, 12.4, .8), (3.72, 12.4, 1.2), (3.94, 12.4, 1.6), (4.16, 12.4, 2.0), (4.42, 12.2, 2.4), (4.68, 12.2, 2.4))):
        g.box(cx + math.cos(a) * r, cz + math.sin(a) * r, 4.2, 2.9 if i < 4 else 3.4, h1, y, m="cliff", t="#a89a90", r=-a)
    g.box(cx + math.cos(3.3) * 12.4, cz + math.sin(3.3) * 12.4, 3.4, 2.4, .4, y, m="cliff", t="#a89a90", r=-3.3)
    g.spot(cx + math.cos(4.6) * 12.2, cz + math.sin(4.6) * 12.2, y + 2.4, 3, 0)
    for a, r, k in ((.55, 12.5, 1), (2.6, 12.6, 1), (5.6, 12, 2), (1.05, 11.5, 0), (2.1, 9, 0), (5.2, 10.5, 0)):
        g.spot(cx + math.cos(a) * r, cz + math.sin(a) * r, y, k, 0)
    for a, r, s, t in ((.95, 13.4, 1.3, "#ff7a3a"), (2.85, 13.6, 1.6, "#ff5a2a"), (5.85, 13.2, 1.2, "#ffb04a"), (4.95, 13.4, 1.5, "#ff7a3a"), (.2, 13.6, .9, "#ffb04a")):
        g.prop("crystal", cx + math.cos(a) * r, cz + math.sin(a) * r, y, a * 3, s, t)
        g.light(cx + math.cos(a) * (r - 1.2), y + 1.2, cz + math.sin(a) * (r - 1.2), t, 7, 8)
    for a in range(5):
        q = a / 5 * 2 * math.pi
        g.light(cx - 3 + math.cos(q) * 3, y + 1.6, cz - 3 + math.sin(q) * 3, "#ff6a24", 16, 17)
    g.light(cx - 3, y + 8, cz - 3, "#ff6a24", 22, 18)
    # galerie de service : descend sous la campagne et ressort dans la Grande Forêt
    lo = -4.4
    n = math.ceil((y - lo) / .42)
    xs = cx + R + 1.4
    g.flight(xs + n * .46, ez, "w", 2.4, lo, y, "concrete", "#6d6763")
    e = Dig(g, "concrete", "#6d6763", "concrete", "#5a5653", "#ffb27a")
    g.rect(xs - 1.6, ez - 1.6, xs + n * .46, ez - 1.2, y + eh - lo + .3, lo - .3, m="concrete", t="#6d6763")
    g.rect(xs - 1.6, ez + 1.2, xs + n * .46, ez + 1.6, y + eh - lo + .3, lo - .3, m="concrete", t="#6d6763")
    g.rect(xs - 1.6, ez - 1.6, xs + n * .46, ez + 1.6, .3, y + eh, m="concrete", t="#6d6763")
    g.rect(xs + n * .46 - .3, ez - 1.6, xs + n * .46, ez + 1.6, y + eh - lo - 2.6, lo + 2.6, m="concrete", t="#6d6763")
    g.rect(cx + R - .4, ez - 1.6, xs, ez + 1.6, .4, y - .4, m="gravel", t="#c2b3a8")
    e.cover(cx + R - 1, ez - 1.3, xs + n * .46, ez + 1.3); g.light(xs + 1.5, y + 2.2, ez, "#ffb27a", 8, 9)
    bx, _ = e.mouth(150, -90, 160, -87.5, "e", lo)
    e.tube(xs + n * .46, ez, bx, ez, lo, step=13)
    g.spot(100, ez, lo, 1, E); g.spot(126, ez, lo, 0)
    for x, z, w in ((149, -86, 2.6), (152.5, -92, 3), (156, -85.8, 2.4)):
        rock(g, x, z, w, w * .7, w * .85, x, g.y(x, z) - .25, None)


def rock(g, x, z, w, h, d, r, y, look="ash"):
    g.hit(x, z, w * .84, d * .84, h * .9, y, round(r, 3), "rock")
    k = dict(w=round(w, 2), h=round(h, 2), d=round(d, 2), seed=g.rng.randint(1, 9999))
    if look:
        k["look"] = look
    g.prop("rock", round(x, 2), round(z, 2), y, round(r, 3), 1, **k)


# ---- phares et tours de guet ---------------------------------------------
def light_house(g, x, z, name, t):
    """Phare : tour octogonale creuse, colonne d'air à l'intérieur, galerie et lanterne au sommet."""
    y = max(g.y(x + a, z + b) for a in (-3, 0, 3) for b in (-3, 0, 3)) + .1
    lo = min(g.y(x + a, z + b) for a in (-3.4, 0, 3.4) for b in (-3.4, 0, 3.4)) - .5
    g.free(x - 7, z - 7, x + 7, z + 7)
    H, r = 16.8, 2.9
    with work(g, name, 2, "tower"):
        for i in range(2):
            g.box(x, z, 8.4, 8.4 * .45, y - lo, lo, m="concrete", t="#b9b2a4", r=i * Q)
            g.box(x, z, 8.4, 8.4 * .45, y - lo, lo, m="concrete", t="#b9b2a4", r=i * Q + Q / 2)
        for i in range(8):
            a = i / 8 * 2 * math.pi
            for f in range(4):
                b, h = f * H / 4, H / 4
                if f == 0 and i == 2:                            # porte, au sud
                    b, h = 2.4, H / 4 - 2.4
                k = r - f * .1
                g.box(x + math.cos(a) * k, z + math.sin(a) * k, .35, 2 * k * math.tan(math.pi / 8) + .16, h, y + b, m="plaster", t=t if f % 2 else "#ece8df", r=-a)
        top = y + H
        g.plate(x - 4, z - 4, x + 4, z + 4, top, [(x - 1.15, z - 1.15, x + 1.15, z + 1.15)], .3, "concrete", "#a7a59e")
        g.rim(x - 4, z - 4, x + 4, z + 4, top, "#8f9498")
        for a in (-1, 1):
            for b in (-1, 1):
                g.box(x + a * 2.3, z + b * 2.3, .2, .2, 3.0, top, m="metal", t=DARK)
        g.box(x, z, 5.6, 5.6, .22, top + 3.0, m="metal", t=t)
        g.prop("phare", x, z, top + 3.2, 0, 1, t)
    g.stoop(x, z + 4.2, "s", y, 2.4)
    g.lifts.append([x, z, .95, round(y, 2), round(top + .4, 2)]); g.prop("lift", x, z, y, 0, 1, h=round(H + .9, 2))
    g.spot(x - 2.9, z + 3, top, 1, E); g.spot(x + 3, z - 2.8, top, 0); g.spot(x + 1.7, z - 1.6, y, 2)
    g.light(x, y + 4, z, "#ffe9c8", 9, 9); g.light(x - 2, top + 2.4, z + 2, "#ffe9c8", 9, 9)
    g.watch.append([round(x, 2), round(top, 2), round(z, 2), name])


def look_out(g, x, z, name, n, t, roof, m="wood"):
    """Tour de guet ajourée : volées d'escalier dans les pieds, plateforme abritée."""
    y = max(g.y(x + a, z + b) for a in (-3, 0, 3) for b in (-3, 0, 3)) + .05
    lo = min(g.y(x + a, z + b) for a in (-3, 0, 3) for b in (-3, 0, 3))
    g.free(x - 5, z - 5, x + 5, z + 5)
    with work(g, name, 1, "tower"):
        g.box(x, z, 6.2, 6.2, y - lo + .4, lo - .4, m="concrete", t="#8f9498")
        for a in (-2.45, 2.45):
            for b in (-2.45, 2.45):
                g.box(x + a, z + b, .26, .26, n * 3.5 + y - lo + 3.1, lo - .4, m=m, t=t)
        for i in range(n):
            q, last = y + (i + 1) * 3.5, i == n - 1
            s = -1 if i % 2 == 0 else 1
            hole = (x - 1.5, z - 1.4, x + 1.5, z) if s < 0 else (x - 1.5, z, x + 1.5, z + 1.4)
            e = 2.9 if last else 2.6
            g.plate(x - e, z - e, x + e, z + e, q, [hole], .12, "metal" if m == "metal" else "planks", "#8a9296" if m == "metal" else "#a8834f")
            g.flight(x + s * 1.55, z + s * .7, "e" if s < 0 else "w", 1.2, q - 3.5, q, m, "#8a9296" if m == "metal" else "#8d7355", .345)
        top = y + n * 3.5
        for r in ((x - 2.9, z - 2.9, x + 2.9, z - 2.78), (x - 2.9, z + 2.78, x + 2.9, z + 2.9), (x - 2.9, z - 2.78, x - 2.78, z + 2.78), (x + 2.78, z - 2.78, x + 2.9, z + 2.78)):
            g.rect(*r, .95, top, m=m, t=t)
        g.box(x, z, 6.2, 6.2, .14, top + 2.9, m="wood" if m == "wood" else "metal", t=roof)
        if m == "wood":
            g.prop("roof", x, z, top + 3.0, 0, 1, roof, L=6.6, W=6.6, h=1.7, g=t, gm="wood", hip=1)
        else:
            g.prop("antenna", x + 1.2, z - 1.2, top + 3.0)
    g.spot(x + 2.1, z - 2.1, top, 1, W); g.spot(x - 2.1, z + 2.2, top, 0)
    g.light(x, top + 2.6, z, "#ffe9c8", 8, 9)
    g.watch.append([round(x, 2), round(top, 2), round(z, 2), name])


def towers(g):
    light_house(g, 212, 98, "Phare de la Plage", "#b8412f")
    light_house(g, -157, -107, "Phare des Glaces", "#2f6f94")
    look_out(g, -216, 47, "Guet des Dunes", 3, "#8f6c44", "#b5483a")
    look_out(g, 168, -84, "Guet de la Forêt", 5, "#b8412f", "#6f7a80", "metal")
    look_out(g, 4, -122, "Guet des Cendres", 3, "#5d4a36", "#4a4340")


FOGS = [[166, -80, 62, 58, .034], [56, 101, 25, 34, .026]]       # sous-bois brumeux : centre, rayons, densité
