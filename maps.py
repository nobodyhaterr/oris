"""Les trois maps du jeu. Source unique : le serveur s'en sert pour les tirs et
les bots, le navigateur les reçoit en JSON pour l'affichage et les collisions.

Repère : x vers l'est, z vers le sud, y vers le haut. Une boîte est donnée par le
centre de sa base (x, z), sa base y, et ses dimensions w (x), h (y), d (z).
"""
import math
import random

FLOOR = 3.4          # hauteur d'un étage
COLLIDE, VISIBLE = 1, 2


class Map:
    def __init__(self, id, name, desc, hx, hz, sky, ground, seed=1):
        self.id, self.name, self.desc = id, name, desc
        self.hx, self.hz = hx, hz
        self.sky, self.ground = sky, ground
        self.boxes, self.props, self.lights = [], [], []
        self.spawns = {"a": [], "b": [], "ffa": []}
        self.points = []
        self.rng = random.Random(seed)

    # ---- briques de base -------------------------------------------------
    def box(self, x, z, w, d, h, y=0, m="plaster", t=None, r=0, c=1, v=1):
        self.boxes.append([round(x, 3), round(y, 3), round(z, 3), round(w, 3), round(h, 3),
                           round(d, 3), round(r, 4), m, t, (COLLIDE if c else 0) | (VISIBLE if v else 0)])

    def rect(self, x0, z0, x1, z1, h, y=0, **k):
        self.box((x0 + x1) / 2, (z0 + z1) / 2, abs(x1 - x0), abs(z1 - z0), h, y, **k)

    def hit(self, x, z, w, d, h, y=0, r=0, m="concrete"):
        """Boîte de collision invisible, pour les objets détaillés côté client."""
        self.box(x, z, w, d, h, y, m=m, r=r, v=0)

    def prop(self, kind, x, z, y=0, r=0, s=1, t=None, **k):
        p = {"k": kind, "x": x, "y": y, "z": z, "r": round(r, 4), "s": s}
        if t:
            p["t"] = t
        p.update(k)
        self.props.append(p)

    def light(self, x, y, z, color="#ffd9a0", power=10, dist=12):
        self.lights.append([x, y, z, color, power, dist])

    # ---- architecture ----------------------------------------------------
    def wall(self, x0, z0, x1, z1, h, y=0, th=.3, m="plaster", t=None, ops=(), trim="#6b4a2f"):
        """Mur percé d'ouvertures (centre, largeur, bas, haut, genre) mesurées le long du mur."""
        dx, dz = x1 - x0, z1 - z0
        L = math.hypot(dx, dz)
        ux, uz = dx / L, dz / L
        r = math.atan2(-dz, dx)
        if abs(r) < 1e-6:
            r = 0
        cuts = {0, L}
        for o in ops:
            cuts.add(max(0, o[0] - o[1] / 2))
            cuts.add(min(L, o[0] + o[1] / 2))
        cuts = sorted(cuts)
        strips = []
        for a, b in zip(cuts, cuts[1:]):
            if b - a < 1e-4:
                continue
            solid = [(0, h)]
            mid = (a + b) / 2
            for o in ops:
                if abs(mid - o[0]) < o[1] / 2:
                    new = []
                    for lo, hi in solid:
                        if o[2] >= hi or o[3] <= lo:
                            new.append((lo, hi))
                            continue
                        if o[2] > lo:
                            new.append((lo, o[2]))
                        if o[3] < hi:
                            new.append((o[3], hi))
                    solid = new
            if strips and strips[-1][2] == solid:
                strips[-1][1] = b
            else:
                strips.append([a, b, solid])

        def put(c, w, lo, hi, thick, mat, tint, col=1):
            # le long du mur : les axes principaux restent sans rotation
            px, pz = x0 + ux * c, z0 + uz * c
            if abs(uz) < 1e-6:
                self.box(px, pz, w, thick, hi - lo, y + lo, m=mat, t=tint, c=col)
            elif abs(ux) < 1e-6:
                self.box(px, pz, thick, w, hi - lo, y + lo, m=mat, t=tint, c=col)
            else:
                self.box(px, pz, w, thick, hi - lo, y + lo, m=mat, t=tint, r=r, c=col)

        for a, b, solid in strips:
            for lo, hi in solid:
                put((a + b) / 2, b - a, lo, hi, th, m, t)
        for o in ops:
            c, w, lo, hi = o[:4]
            kind = o[4] if len(o) > 4 else None
            if kind == "win":
                put(c, w + .3, lo - .1, lo, th + .18, "wood", trim, 0)
                put(c, w + .3, hi, hi + .1, th + .12, "wood", trim, 0)
                for s in (-1, 1):
                    put(c + s * (w / 2 + .05), .1, lo, hi, th + .1, "wood", trim, 0)
            elif kind == "door":
                put(c, w + .32, hi, hi + .14, th + .12, "wood", trim, 0)
                for s in (-1, 1):
                    put(c + s * (w / 2 + .06), .12, lo, hi, th + .1, "wood", trim, 0)

    def building(self, x0, z0, x1, z1, h, n=(), s=(), w=(), e=(), th=.3, y=0, **k):
        """Quatre murs. Les ouvertures donnent une coordonnée absolue (x pour n/s, z pour w/e)."""
        def rel(ops, base):
            return [(o[0] - base,) + tuple(o[1:]) for o in ops]
        self.wall(x0, z0 + th / 2, x1, z0 + th / 2, h, y, th, ops=rel(n, x0), **k)
        self.wall(x0, z1 - th / 2, x1, z1 - th / 2, h, y, th, ops=rel(s, x0), **k)
        self.wall(x0 + th / 2, z0 + th, x0 + th / 2, z1 - th, h, y, th, ops=rel(w, z0 + th), **k)
        self.wall(x1 - th / 2, z0 + th, x1 - th / 2, z1 - th, h, y, th, ops=rel(e, z0 + th), **k)

    def slab(self, x0, z0, x1, z1, top, hole=None, th=.25, m="concrete", t=None):
        y = top - th
        if not hole:
            return self.rect(x0, z0, x1, z1, th, y, m=m, t=t)
        a, b, c, d = hole
        for r in ((x0, z0, x1, b), (x0, d, x1, z1), (x0, b, a, d), (c, b, x1, d)):
            if r[2] - r[0] > .02 and r[3] - r[1] > .02:
                self.rect(*r, th, y, m=m, t=t)

    def stairs(self, x, z, way, width, y0, y1, m="concrete", t=None, run=.38):
        """Escalier plein ; (x, z) est le milieu du bas, `way` la direction de montée."""
        n = max(1, math.ceil((y1 - y0) / .25))
        rise = (y1 - y0) / n
        ux, uz = {"n": (0, -1), "s": (0, 1), "e": (1, 0), "w": (-1, 0)}[way]
        for i in range(n):
            c = run * (i + .5)
            self.box(x + ux * c, z + uz * c, run if ux else width, run if uz else width,
                     rise * (i + 1), y0, m=m, t=t)
        return n * run

    # ---- objets avec collision -------------------------------------------
    def crate(self, x, z, s=1.0, y=0, r=0, t=None):
        self.hit(x, z, s, s, s, y, r, "wood")
        self.prop("crate", x, z, y, r, s, t)

    def barrel(self, x, z, y=0, t="#3f5f7a"):
        self.hit(x, z, .56, .56, .9, y, m="metal")
        self.prop("barrel", x, z, y, self.rng.random() * 6, 1, t)

    def sandbags(self, x, z, L=2.4, r=0, h=1.0, y=0):
        self.hit(x, z, L, .5, h, y, r, "sand")
        self.prop("sandbags", x, z, y, r, 1, L=L, h=h)

    def barrier(self, x, z, r=0, t=None):
        self.hit(x, z, 2.0, .5, .95, 0, r, "concrete")
        self.prop("barrier", x, z, 0, r, 1, t)

    def car(self, x, z, r=0, t="#7d8a8c", kind="car"):
        if kind == "truck":
            self.hit(x, z, 2.1, 5.6, 1.15, 0, r, "metal")
            ox, oz = -math.sin(r) * 1.2, -math.cos(r) * 1.2
            self.hit(x + ox, z + oz, 1.9, 1.7, 2.0, 0, r, "metal")
        else:
            self.hit(x, z, 1.8, 4.3, .95, 0, r, "metal")
            ox, oz = math.sin(r) * .25, math.cos(r) * .25
            self.hit(x + ox, z + oz, 1.5, 2.1, 1.45, 0, r, "metal")
        self.prop(kind, x, z, 0, r, 1, t)

    def stall(self, x, z, r=0, t="#b5483a"):
        self.hit(x, z, 2.6, 1.0, .95, 0, r, "wood")
        self.prop("stall", x, z, 0, r, 1, t)

    def rock(self, x, z, w, h, d, r=0, t=None):
        self.hit(x, z, w * .84, d * .84, h * .9, 0, r, "rock")
        self.prop("rock", x, z, 0, r, 1, t, w=w, h=h, d=d, seed=self.rng.randint(1, 9999))

    def tree(self, kind, x, z, s=1):
        self.hit(x, z, .4, .4, 5 * s, m="wood")
        self.prop(kind, x, z, 0, self.rng.random() * 6, s, seed=self.rng.randint(1, 9999))

    def container(self, x, z, r=0, y=0, t="#2f5d7c", hollow=False):
        """Conteneur 20 pieds (long selon z si r = 0)."""
        L, W, Hh = 6.06, 2.44, 2.6
        if not hollow:
            self.hit(x, z, W, L, Hh, y, r, "metal")
        else:
            cx, sz = math.cos(r), math.sin(r)
            for s in (-1, 1):
                o = s * (W / 2 - .04)
                self.hit(x + o * cx, z - o * sz, .08, L, Hh, y, r, "metal")
            self.hit(x, z, W, L, .1, y + Hh - .1, r, "metal")
            self.hit(x, z, W, L, .1, y, r, "wood")
        self.prop("container", x, z, y, r, 1, t, hollow=1 if hollow else 0)

    def out(self):
        return {"id": self.id, "name": self.name, "desc": self.desc, "hx": self.hx, "hz": self.hz,
                "sky": self.sky, "ground": self.ground, "boxes": self.boxes, "props": self.props,
                "lights": self.lights, "spawns": self.spawns, "points": self.points}


E, W = -math.pi / 2, math.pi / 2      # regarder vers l'est / l'ouest
Q = math.pi / 2


# ==========================================================================
#  QASR EL-RIH : ville du désert, trois couloirs et un marché central
# ==========================================================================
def qasr():
    g = Map("qasr", "Qasr El-Rih", "Ville du désert, ruelles serrées et marché central", 37, 27,
            "desert", {"m": "sand"}, 3)
    sand, ochre, white, rose, clay = "#e2c7a0", "#d9a86c", "#efe3cf", "#d9a48c", "#c98f63"
    blue, green = "#3f7f8f", "#5b7f5a"

    # façades extérieures : ferment la map
    def facade(x0, z0, x1, z1, h, t, face, shut):
        g.rect(x0, z0, x1, z1, h, m="plaster", t=t)
        g.rect(x0 - .12, z0 - .12, x1 + .12, z1 + .12, .22, h, m="plaster", t=white, c=0)
        horiz = face in "ns"
        a, b = (x0, x1) if horiz else (z0, z1)
        n = max(1, int((b - a) / 3.4))
        for fl in range(int(h // 3.1)):
            for i in range(n):
                p = a + (b - a) * (i + .5) / n
                door = fl == 0 and i % 3 == 1
                q = {"n": z0, "s": z1, "w": x0, "e": x1}[face]
                ang = {"n": math.pi, "s": 0, "w": -Q, "e": Q}[face]
                g.prop("fakedoor" if door else "fakewin", p if horiz else q, q if horiz else p,
                       fl * 3.1 + (0 if door else 1.15), ang, 1, shut)

    xs = [-38, -28.5, -18, -7, 3, 13, 25, 38]
    tn = [ochre, white, rose, sand, clay, white, ochre]
    hn = [6.6, 8.4, 6.8, 9.6, 6.6, 8, 6.8]
    for i in range(7):
        facade(xs[i], -33, xs[i + 1], -26.5, hn[i], tn[i], "s", blue if i % 2 else green)
        facade(xs[6 - i] if False else xs[i], 26.5, xs[i + 1], 33, hn[6 - i], tn[6 - i], "n", green if i % 2 else blue)
    zs = [-26.5, -14, -3, 10, 26.5]
    for i in range(4):
        facade(-43, zs[i], -36.5, zs[i + 1], [7, 9, 6.6, 8][i], [white, clay, sand, rose][i], "e", blue)
        facade(36.5, zs[i], 43, zs[i + 1], [8, 6.6, 9.4, 7][i], [sand, white, ochre, clay][i], "w", green)

    # pavage
    g.rect(-9.5, -7.6, 9.5, 8.6, .03, m="paving", c=0)
    g.rect(-36, -1.4, -9.5, 3.4, .025, m="paving", t="#e6d8c2", c=0)
    g.rect(9.5, -1.4, 36, 3.4, .025, m="paving", t="#e6d8c2", c=0)

    # portes de quartier
    for x, t in ((-28, ochre), (28, rose)):
        g.wall(x, -8, x, 9, 5, th=.6, t=t, ops=[(9, 3.6, 0, 3.6, "door")])
        g.rect(x - .5, -8, x + .5, 9, .25, 5, m="plaster", t=white, c=0)

    # --- maison nord-ouest, deux étages, balcon sur le marché
    g.building(-26, -19, -10, -8, 2 * FLOOR + .9, t=sand,
               w=[(-13.5, 1.5, 0, 2.3, "door"), (-16.5, 1.3, 4.5, 5.9, "win")],
               s=[(-14.5, 1.6, 0, 2.3, "door"), (-22, 1.5, 1.05, 2.3, "win"), (-18.5, 1.5, 3.4, 5.7, "door"),
                  (-23, 1.4, 4.4, 5.8, "win"), (-14, 1.4, 4.4, 5.8, "win")],
               n=[(-20.5, 1.5, 0, 2.3, "door"), (-14, 1.4, 1.05, 2.3, "win"), (-23, 1.4, 4.4, 5.8, "win"),
                  (-16, 1.4, 4.4, 5.8, "win")],
               e=[(-17, 1.4, 1.05, 2.3, "win"), (-17, 1.4, 4.4, 5.8, "win")], trim="#4d7480")
    g.rect(-25.7, -18.7, -10.3, -8.3, .03, m="tile", c=0)
    L = g.stairs(-11.25, -10.1, "n", 1.9, 0, FLOOR, m="plaster", t=white)
    g.slab(-25.7, -18.7, -10.3, -8.3, FLOOR, hole=(-12.2, -10.1 - L, -10.3, -11.1), m="wood", t="#b98d5f")
    g.rect(-12.3, -10.1 - L, -12.2, -11.1, .95, FLOOR, m="wood", t="#6b4a2f")
    g.rect(-12.3, -11.1, -10.3, -11.0, .95, FLOOR, m="wood", t="#6b4a2f")
    g.slab(-25.7, -18.7, -10.3, -8.3, 2 * FLOOR, m="plaster", t=white)
    g.wall(-18, -18.7, -18, -8.3, FLOOR - .25, th=.25, t=white, ops=[(6.5, 1.6, 0, 2.3, "door")])
    g.wall(-17, -18.7, -17, -13, FLOOR - .25, FLOOR, th=.2, t=white, ops=[(3, 1.4, 0, 2.2, "door")])
    g.rect(-20.8, -8, -16.2, -6.4, .2, FLOOR - .2, m="wood", t="#8a6239")
    for r in ((-20.8, -6.5, -16.2, -6.4), (-20.8, -8, -20.7, -6.5), (-16.3, -8, -16.2, -6.5)):
        g.rect(*r, .95, FLOOR, m="wood", t="#4d7480")
    g.crate(-24.8, -17.6, 1.1); g.crate(-24.9, -16.3, .8); g.barrel(-18.8, -18, t="#8c5a35")
    g.crate(-16.8, -9.2, 1); g.prop("rug", -22, -12.5, .035, .2, 1, "#a23b32")
    g.prop("rug", -14.4, -14, .035, 0, 1, "#2f6470")
    g.crate(-20.5, -17.8, .95, FLOOR); g.crate(-24.6, -10, 1.1, FLOOR); g.sandbags(-14, -9, 1.8, 0, .8, FLOOR)
    g.light(-22, 2.8, -13, power=7, dist=9); g.light(-14, 2.8, -14, power=7, dist=9)
    g.light(-20, 6, -13, power=7, dist=9)
    for p in ((-22, 2.8, -13), (-14, 2.8, -14), (-20, 6.1, -13)):
        g.prop("lantern", p[0], p[2], p[1])

    # --- maison nord-est, terrasse accessible par l'extérieur
    g.building(10, -19, 26, -8, FLOOR, t=rose,
               e=[(-13, 1.6, 0, 2.3, "door")], w=[(-15.5, 1.5, 0, 2.3, "door"), (-10.5, 1.4, 1.05, 2.3, "win")],
               s=[(18, 1.8, 0, 2.3, "door"), (13, 1.5, 1.05, 2.3, "win"), (23, 1.5, 1.05, 2.3, "win")],
               n=[(14, 1.5, 1.05, 2.3, "win")], trim="#7a3f2c")
    g.rect(10.3, -18.7, 25.7, -8.3, .03, m="tile", t="#d9b99a", c=0)
    g.slab(10.3, -18.7, 25.7, -8.3, FLOOR, m="plaster", t=white)
    g.building(10, -19, 26, -8, 1.0, y=FLOOR, t=rose, n=[(17.6, 1.5, 0, 1.0)], s=[(13, 2, .55, 1.0), (22, 2, .55, 1.0)])
    L = g.stairs(23.7, -19.75, "w", 1.5, 0, FLOOR, m="plaster", t=rose)
    g.rect(16.6, -20.5, 23.7 - L, -19, FLOOR, m="plaster", t=rose)
    g.rect(16.5, -20.5, 16.62, -19, 1, FLOOR, m="plaster", t=rose)
    g.rect(16.6, -20.6, 23.7 - L, -20.5, 1, FLOOR, m="plaster", t=rose)
    g.wall(17, -18.7, 17, -13.4, FLOOR - .25, th=.25, t=white)
    g.crate(11.4, -9.3, 1); g.crate(24.8, -17.7, 1.2); g.crate(23.6, -17.9, .8); g.barrel(16.2, -18, t="#8c5a35")
    g.prop("rug", 21, -12, .035, 1.3, 1, "#2f6470"); g.prop("table", 13.6, -13.4, 0, .3); g.hit(13.6, -13.4, 1.6, .9, .78, 0, .3, "wood")
    g.sandbags(13, -9, 2.2, 0, .9, FLOOR); g.sandbags(22, -9, 2.2, 0, .9, FLOOR)
    g.crate(18.5, -14, 1.1, FLOOR); g.prop("acunit", 24.5, -17.2, FLOOR, 0); g.hit(24.5, -17.2, 1, .8, .9, FLOOR, 0, "metal")
    g.prop("awning", 18, -8, 2.6, 0, 1, "#b5483a", L=3)
    g.light(20.5, 2.8, -12, power=8, dist=10); g.light(13.5, 2.8, -13, power=7, dist=9)
    g.prop("lantern", 20.5, -12, 2.8); g.prop("lantern", 13.5, -13, 2.8)

    # --- passage voûté au nord du marché
    for a, b in ((-4.5, -1.7), (1.7, 4.5)):
        g.rect(a, -19, b, -9.5, 3.2, m="plaster", t=ochre)
    g.rect(-4.5, -19, 4.5, -9.5, 3.4, 3.2, m="plaster", t=ochre)
    g.rect(-4.7, -19.2, 4.7, -9.3, .25, 6.6, m="plaster", t=white, c=0)
    for z, a in ((-9.5, 0), (-19, math.pi)):
        for x in (-3, 0, 3):
            g.prop("fakewin", x, z, 4.3, a, 1, blue)
    g.light(0, 2.9, -14, power=9, dist=9); g.prop("lantern", 0, -14, 2.7)
    g.crate(-1.05, -16.2, .95)

    # --- maison sud-ouest, plain-pied
    g.building(-27, 9, -12, 18, FLOOR + .5, t=white,
               n=[(-16, 1.7, 0, 2.3, "door"), (-23.5, 1.5, 1.05, 2.3, "win"), (-20, 1.5, 1.05, 2.3, "win")],
               s=[(-22.5, 1.6, 0, 2.3, "door"), (-16, 1.6, 1.05, 2.3, "win")],
               w=[(13, 1.6, 0, 2.3, "door")], e=[(15.6, 1.6, 0, 2.3, "door"), (11.5, 1.4, 1.05, 2.3, "win")], trim="#4f6e4e")
    g.rect(-26.7, 9.3, -12.3, 17.7, .03, m="tile", t="#cfd6cc", c=0)
    g.slab(-26.7, 9.3, -12.3, 17.7, FLOOR, m="plaster", t=sand)
    g.wall(-18, 9.3, -18, 13.2, FLOOR - .25, th=.25, t=sand)
    g.crate(-25.8, 10.2, 1.1); g.crate(-13.2, 17, 1); g.crate(-19, 17, .9); g.prop("table", -22, 14, 0, .1)
    g.hit(-22, 14, 1.6, .9, .78, 0, .1, "wood"); g.barrel(-12.9, 10); g.prop("rug", -15.2, 13.2, .035, .1, 1, "#a23b32")
    g.prop("awning", -16, 9, 2.6, math.pi, 1, "#3f7f8f", L=3)
    g.light(-22, 2.8, 13, power=8, dist=10); g.light(-15, 2.8, 14, power=7, dist=9)
    g.prop("lantern", -22, 13, 2.8); g.prop("lantern", -15, 14, 2.8)

    # --- maison sud-est, deux étages, balcon sur la grande rue
    g.building(9, 9, 26, 18, 2 * FLOOR + .9, t=clay,
               n=[(13, 1.7, 0, 2.3, "door"), (20, 1.5, 1.05, 2.3, "win"), (12, 1.4, 4.4, 5.8, "win"), (17, 1.4, 4.4, 5.8, "win"),
                  (22.5, 1.4, 4.4, 5.8, "win")],
               e=[(13, 1.6, 0, 2.3, "door"), (13, 1.4, 4.4, 5.8, "win")], w=[(15, 1.6, 0, 2.3, "door"), (12, 1.4, 4.4, 5.8, "win")],
               s=[(12.5, 1.5, 1.05, 2.3, "win"), (13.5, 1.5, 3.4, 5.7, "door"), (19, 1.4, 4.4, 5.8, "win")], trim="#5a3a2a")
    g.rect(9.3, 9.3, 25.7, 17.7, .03, m="tile", t="#c9b8a5", c=0)
    L = g.stairs(23.2, 16.75, "w", 1.9, 0, FLOOR, m="plaster", t=sand)
    g.slab(9.3, 9.3, 25.7, 17.7, FLOOR, hole=(23.2 - L, 15.8, 21.9, 17.7), m="wood", t="#a87c52")
    g.rect(23.2 - L, 15.7, 21.9, 15.8, .95, FLOOR, m="wood", t="#5a3a2a")
    g.rect(21.9, 15.7, 22.0, 17.7, .95, FLOOR, m="wood", t="#5a3a2a")
    g.slab(9.3, 9.3, 25.7, 17.7, 2 * FLOOR, m="plaster", t=white)
    g.wall(16.5, 9.3, 16.5, 14.5, FLOOR - .25, th=.25, t=white, ops=[(3, 1.5, 0, 2.3, "door")])
    g.rect(11.2, 18, 15.8, 19.5, .2, FLOOR - .2, m="wood", t="#8a6239")
    for r in ((11.2, 19.4, 15.8, 19.5), (11.2, 18, 11.3, 19.4), (15.7, 18, 15.8, 19.4)):
        g.rect(*r, .95, FLOOR, m="wood", t="#5a3a2a")
    g.crate(24.8, 10.2, 1.1); g.crate(10.1, 10.2, .9); g.crate(18.6, 10, 1); g.barrel(17.2, 17.2)
    g.crate(24.6, 10.4, 1.1, FLOOR); g.crate(10.2, 16.8, 1, FLOOR); g.sandbags(17, 10, 1.8, 0, .8, FLOOR)
    for p in ((13, 2.8, 12.5), (21, 2.8, 12.5), (17, 6.1, 13)):
        g.light(*p, power=8, dist=10); g.prop("lantern", p[0], p[2], p[1])

    # --- ruines entre les maisons du sud
    g.wall(-8, 10, -3, 10, 1.3, th=.45, m="brick", t="#d8b08a")
    g.wall(-8, 10, -8, 15, 2.6, th=.45, m="brick", t="#d8b08a", ops=[(3, 1.6, 0, 2.6)])
    g.wall(-3.2, 17, 3, 17, 2.2, th=.45, m="brick", t="#cfa37b", ops=[(3, 1.7, .9, 2.2)])
    g.wall(4.5, 11, 4.5, 15.5, 1.1, th=.45, m="brick", t="#d8b08a")
    g.wall(0, 12.6, 3, 11.6, 1.6, th=.45, m="brick", t="#cfa37b")
    g.prop("rubble", -5, 13.5, 0, .4, 1.2); g.prop("rubble", 1.2, 15.2, 0, 2, 1); g.prop("rubble", 5.6, 16.6, 0, 1, .9)
    g.tree("palm", -5.6, 15.4, 1.1)

    # --- marché central
    g.prop("fountain", 0, 0)
    g.hit(0, 0, 3.2, 3.2, .75, 0, 0, "concrete"); g.hit(0, 0, 3.2, 3.2, .75, 0, math.pi / 4, "concrete")
    g.hit(0, 0, .7, .7, 2.3, 0, 0, "concrete")
    g.stall(-6.2, -4.6, 0, "#b5483a"); g.stall(-6.8, 4.8, .15, "#d9a441"); g.stall(6.4, -4.2, Q, "#3f7f8f")
    g.stall(5.8, 6.2, 0, "#b5483a"); g.crate(-3.3, -6.6, 1); g.crate(-2.3, -6.9, .8); g.crate(3.6, 6.9, .9)
    g.crate(8.6, 1, 1.2); g.crate(8.7, 1.05, .8, 1.2); g.crate(-8.8, 0.2, 1.2); g.barrel(-8.7, 1.3, t="#8c5a35")
    g.prop("cart", 3.2, -6.4, 0, .5); g.hit(3.2, -6.4, 1.3, 2.3, 1.0, 0, .5, "wood")
    g.tree("palm", -3.6, 3.6, 1); g.tree("palm", 4, -3.2, 1.15)
    for x in (-7.4, 7.4):
        g.prop("laundry", x, -13.5, 4.2, 0, 1, L=5.4)
    g.prop("laundry", 0, 8.8, 5, 0, 1, L=17)

    # --- avenue du centre, des deux côtés
    g.barrier(-18.5, -4, .3); g.barrier(-14.5, 5.2, -.2); g.crate(-22.5, 6, 1.2); g.crate(-23.6, 5.2, .9)
    g.car(17.5, 5, 1.2, "#8f7b52"); g.barrier(14, -4.8, .1); g.sandbags(22.5, -3, 2.6, Q); g.sandbags(-23, -4.4, 2.6, Q)
    g.crate(12.5, 6.6, 1.1)

    # --- ruelle nord
    g.crate(-24, -24.6, 1.2); g.crate(-22.9, -25.1, .9); g.sandbags(-12.5, -22, 2.6, Q); g.barrel(-8.5, -25.6, t="#8c5a35")
    g.barrel(-7.8, -25.4); g.wall(-3, -26.5, -3, -23.6, 2.8, th=.4, t=sand); g.wall(5.5, -22.2, 5.5, -19.4, 2.8, th=.4, t=sand)
    g.crate(8.8, -25.2, 1.2); g.crate(14.4, -24.6, 1); g.stall(26, -23, Q, "#d9a441")

    # --- grande rue sud
    g.car(-7.5, 22.6, .5, "#a34a36"); g.car(8, 21.4, 1.9, "#c9c2b0", "truck"); g.sandbags(-20, 22.6, 2.8, Q)
    g.barrier(-13.5, 24.5, 0); g.barrier(1.2, 20.6, Q); g.crate(1.5, 25.2, 1.2); g.crate(18.4, 24.8, 1.2); g.crate(19.6, 25.3, .9)
    g.sandbags(21, 21, 2.6, Q); g.barrel(24, 25.3); g.tree("palm", -27, 24.6, 1.2); g.tree("palm", 28.4, 20.4, 1.1)

    # --- départs
    for s, a in ((-1, E), (1, W)):
        k = "a" if s < 0 else "b"
        for z in (-22, -17, -11, -5, 1, 6, 12, 18, 23):
            g.spawns[k].append([s * 33.5, 0, z, a])
        g.crate(s * 30.6, -12.2, 1.2); g.crate(s * 31, 13.6, 1.1); g.barrier(s * 30.2, 20.5, Q)
    for x in (-34.8, 34.8):
        g.tree("palm", x, 8.8, 1.2)
    g.spawns["ffa"] = [[-33, 0, -22, E], [-33, 0, 1, E], [-33, 0, 23, E], [33, 0, -22, W], [33, 0, 1, W], [33, 0, 23, W],
                       [-22, 0, -11, 0], [-14, FLOOR, -16, 0], [13, 0, -11, 0], [22, FLOOR, -15, 0], [-15, 0, 16, 0],
                       [20, 0, 14, 0], [20, FLOOR, 12, 0], [0, 0, -24, 0], [-1, 0, 23, 0], [-7, 0, -14, 0], [7, 0, 12, 0]]
    g.points = [["A", -20.5, 0, 11.5], ["B", 0, 0, 3.4], ["C", 20.5, 0, -14]]
    return g


# ==========================================================================
#  TERMINAL 9 : port à conteneurs, nuit et pluie
# ==========================================================================
def terminal():
    g = Map("terminal", "Terminal 9", "Port à conteneurs, de nuit sous la pluie", 38, 28,
            "night", {"m": "asphalt"}, 9)
    c1, c2, c3, c4, c5, c6 = "#2f5d7c", "#9c3b2e", "#c07a2c", "#4c6b4a", "#7f8a90", "#7a2f45"
    A, B = 0, Q       # long selon z / long selon x

    # enceinte
    for z in (-28.3,):
        g.rect(-39, z - .3, 39, z + .3, 4.2, m="concrete", t="#9aa0a3")
    g.rect(-39.3, -28.6, -38.6, 28, 4.2, m="concrete", t="#9aa0a3")
    g.rect(38.6, -28.6, 39.3, 28, 4.2, m="concrete", t="#9aa0a3")
    # quai et garde-corps
    g.rect(-39, 27.2, 39, 28, .5, m="concrete", t="#c9b04a")
    g.hit(0, 28.4, 80, .6, 6)
    for x in range(-34, 35, 8):
        g.prop("bollard", x, 27.6, .5)
    g.prop("ship", 2, 47, -1.5); g.prop("quay", 0, 28)

    # --- entrepôt central
    st, sg = "#8d989c", "#5b666b"
    g.building(-13, -9, 13, 9, 7.2, m="corrugated", t=st, trim="#c9b04a",
               w=[(0, 5, 0, 4.4, "door")], e=[(0, 5, 0, 4.4, "door")],
               n=[(-8.5, 1.8, 0, 2.4, "door"), (7, 3, 0, 3, "door"), (0, 5, 4.3, 5.8, "win")],
               s=[(8.5, 1.8, 0, 2.4, "door"), (-6, 3, 0, 3, "door"), (2, 5, 4.3, 5.8, "win")])
    g.rect(-12.7, -8.7, 12.7, 8.7, .03, m="concrete", t="#a9adab", c=0)
    for x0, x1 in ((-13.2, -5), (-3.4, 3.4), (5, 13.2)):
        g.rect(x0, -9.2, x1, 9.2, .2, 7.2, m="corrugated", t=sg)
    for x in (-4.2, 4.2):
        g.rect(x - .8, -9.2, x + .8, 9.2, .06, 7.3, m="glass", t="#9fc4cf")
    for x in (-8.5, 0, 8.5):
        for z in (-8.45, 8.45):
            g.rect(x - .15, z - .15, x + .15, z + .15, 7.2, m="metal", t="#c9b04a")
        g.rect(x - .12, -8.6, x + .12, 8.6, .35, 6.75, m="metal", t="#c9b04a", c=0)
    # mezzanine nord
    M = 3.25
    g.rect(-12.7, -8.7, 12.7, -5.4, .2, M - .2, m="metal", t="#8a9296")
    L = g.stairs(-6.4, -4.65, "w", 1.4, 0, M, m="metal", t="#8a9296")
    g.rect(-12.7, -5.4, -6.4 - L, -3.95, .2, M - .2, m="metal", t="#8a9296")
    L = g.stairs(6.4, -4.65, "e", 1.4, 0, M, m="metal", t="#8a9296")
    g.rect(6.4 + L, -5.4, 12.7, -3.95, .2, M - .2, m="metal", t="#8a9296")
    for a, b in ((-7.6, -2.2), (2.2, 7.6), (-1, 1)):
        g.rect(a, -5.5, b, -5.4, 1, M, m="metal", t="#c9b04a")
    g.crate(-4.5, -7.8, 1, M); g.crate(5, -6.2, 1.1, M); g.crate(1, -8, .9, M); g.barrel(9.6, -8.2, M, "#9c3b2e")
    # rayonnages et caisses
    for x, z in ((-7, 3.4), (-1.5, 3.4), (4, 3.4), (-3, -1.6), (3, -1.6)):
        g.prop("shelf", x, z); g.hit(x, z, 3.6, 1, 2.5, 0, 0, "wood")
    g.crate(-11, 6.8, 1.3); g.crate(-11.2, 5.4, 1); g.crate(-11, 6.8, 1, 1.3); g.crate(10.8, 6, 1.3); g.crate(9.6, 6.2, .9)
    g.prop("forklift", 8.6, 1, 0, 2.4); g.hit(8.6, 1, 1.2, 2.4, 1.9, 0, 2.4, "metal")
    g.prop("pallets", -8.6, -1.2, 0, .1); g.hit(-8.6, -1.2, 1.3, 1.1, .9, 0, .1, "wood")
    for x in (-8, 0, 8):
        for z in (-2, 5.5):
            g.light(x, 6.2, z, "#ffe2b0", 26, 14); g.prop("hanglamp", x, z, 6.3)

    # --- cour nord : allées de conteneurs
    N = [(-29, -23, A, c1), (-29, -15.6, A, c2), (-23.5, -25.6, B, c3), (-22.5, -19.6, A, c4), (-16.5, -14.2, B, c5),
         (-15.2, -21, A, c2), (-9.5, -25.6, B, c1), (-8, -19, B, c3), (0, -21.5, A, c6), (3.6, -14, B, c1),
         (8.4, -24.6, A, c4), (15.4, -20.5, A, c5), (19, -14.2, B, c2), (22.6, -21, A, c1), (28.6, -24, A, c3), (29, -15.6, A, c4)]
    for x, z, r, t in N:
        hollow = (x, z) in ((-8, -19), (15.4, -20.5), (-29, -15.6))
        g.container(x, z, r, 0, t, hollow)
    for x, z, r, t in ((-29, -23, A, c5), (-23.5, -25.6, B, c1), (-15.2, -21, A, c3), (8.4, -24.6, A, c2), (22.6, -21, A, c6), (0, -21.5, A, c4),
                       (28.6, -24, A, c1)):
        g.container(x, z, r, 2.6, t)
    g.crate(-5, -14.6, 1.3); g.crate(-3.8, -14.4, .9); g.crate(11.4, -17.6, 1.3); g.barrel(12, -12); g.barrel(12.6, -12.3, t="#9c3b2e")
    g.crate(-19, -11.4, 1.2); g.barrier(-11.5, -11.4, .1); g.barrier(23.5, -11, 0); g.crate(4.6, -18.8, 1.2)
    g.crate(5.8, -18.6, 1.2); g.crate(5.2, -18.7, 1.1, 1.2); g.car(-12, -17.2, .3, "#c9a43c")
    # poste de tir en hauteur : conteneur avec escalier
    L = g.stairs(16.6, -11.9, "e", 1.2, 0, 2.6, m="metal", t="#c9b04a", run=.42)
    g.rect(16.6 + L, -12.98, 22.03, -11.3, .2, 2.4, m="metal", t="#8a9296")
    g.sandbags(20.4, -15.1, 2.4, 0, .9, 2.6)

    # --- quai sud
    S = [(-30, 14.5, A, c3), (-24, 21.5, B, c1), (-22.6, 13.2, B, c2), (-15, 20.4, A, c4), (-9, 24, B, c5), (-4.4, 14.6, B, c1),
         (3.6, 20.6, A, c2), (10.8, 14.2, B, c3), (12, 23.8, B, c1), (18.6, 18.4, A, c6), (25, 23.6, B, c4), (25.6, 13.6, A, c2), (31.4, 17.4, A, c1)]
    for x, z, r, t in S:
        g.container(x, z, r, 0, t, (x, z) in ((-4.4, 14.6), (18.6, 18.4), (-24, 21.5)))
    for x, z, r, t in ((-30, 14.5, A, c1), (-22.6, 13.2, B, c6), (3.6, 20.6, A, c5), (12, 23.8, B, c3), (25.6, 13.6, A, c4)):
        g.container(x, z, r, 2.6, t)
    g.crate(-10.6, 17.6, 1.3); g.crate(-11.6, 18.4, 1); g.crate(-.6, 23.6, 1.3); g.barrier(7.4, 18, Q); g.barrier(-18.6, 16.6, .2)
    g.barrel(14.8, 17); g.barrel(15.4, 17.3, t="#9c3b2e"); g.prop("forklift", -19, 24.4, 0, .6); g.hit(-19, 24.4, 1.2, 2.4, 1.9, 0, .6, "metal")
    g.prop("pallets", 22, 19.6, 0, .2); g.hit(22, 19.6, 1.3, 1.1, .9, 0, .2, "wood"); g.crate(8, 25.6, 1.1)
    # portique
    g.prop("crane", 0, 20)
    for x in (-11.6, 11.6):
        for z in (12, 26.2):
            g.hit(x, z, .9, .9, 14, m="metal")

    # --- cours ouest et est (départs)
    for s in (-1, 1):
        g.barrier(s * 20.5, -4.4, Q); g.barrier(s * 20.5, 4.8, Q); g.crate(s * 17, 0, 1.4); g.crate(s * 17, 0, 1, 1.4)
        g.crate(s * 26.4, 6.6, 1.3); g.crate(s * 25.4, -7, 1.3); g.crate(s * 26.6, -6.6, 1)
        g.sandbags(s * 28.5, 0, 3, Q)
        k = "a" if s < 0 else "b"
        for z in (-24, -18, -12, -7, -2, 3, 8, 14, 20):
            g.spawns[k].append([s * 35.5, 0, z, E if s < 0 else W])
    g.car(-24, .5, 1.4, "#5f6f7a", "truck"); g.car(24.4, .6, 1.8, "#a34a36")
    for x, z in ((-34, -26), (34, -26), (-34, 25), (34, 25), (-18, -27), (18, -27), (-17, 9.6), (17, 9.8), (-19, -8.4), (15.2, -9.8)):
        g.prop("mast", x, z, 0, math.atan2(-x, -z)); g.hit(x, z, .3, .3, 8, m="metal")
        g.light(x * .97, 8.2, z * .97, "#cfe4ff", 60, 26)
    g.spawns["ffa"] = [[-35, 0, -20, E], [-35, 0, 2, E], [-34, 0, 22, E], [35, 0, -20, W], [35, 0, 2, W], [35, 0, 24, W],
                       [-10, 0, 1.4, E], [10.5, 0, -2, W], [-9, M, -7, 0], [-4.5, 0, -23, 0], [12, 0, -21, 0], [-19, 0, -23, 0],
                       [-27, 0, 18, 0], [-5, 0, 19, 0], [15, 0, 20.5, 0], [22, 0, 16, 0], [0, 0, 11, 0]]
    g.points = [["A", -19, 0, -16.8], ["B", 0, 0, 1], ["C", 14.6, 0, 11.4]]
    return g


# ==========================================================================
#  STATION BORÉALE : base arctique, avion écrasé et plateforme radar
# ==========================================================================
def boreale():
    g = Map("boreale", "Station Boréale", "Base arctique, carlingue écrasée et longues lignes de tir", 37, 28,
            "arctic", {"m": "snow"}, 21)
    pan, red, dark, yel = "#dfe5e6", "#b8412f", "#4a555b", "#d9a636"

    # crêtes rocheuses autour
    for i in range(20):
        x = -39 + i * 4.1
        for z in (-31, 31):
            g.rock(x + g.rng.uniform(-.8, .8), z + g.rng.uniform(-.6, .6), 6.4, g.rng.uniform(4.6, 8.5), 6, g.rng.random() * 3)
    for i in range(14):
        z = -27 + i * 4.1
        for x in (-40, 40):
            g.rock(x + g.rng.uniform(-.6, .6), z, 6, g.rng.uniform(4.6, 8), 6.4, g.rng.random() * 3)
    for z in (-28.6, 28.6):
        g.hit(0, z, 80, .6, 12)
    for x in (-37.6, 37.6):
        g.hit(x, 0, .6, 60, 12)

    # --- laboratoire central, deux niveaux
    g.building(-9, -6, 9, 6, 2 * FLOOR + .9, m="panel", t=pan, trim=dark,
               w=[(1.5, 1.8, 0, 2.4, "door"), (-3, 1.6, 4.4, 5.7, "win")], e=[(-1.5, 1.8, 0, 2.4, "door"), (3, 1.6, 4.4, 5.7, "win")],
               n=[(3, 1.8, 0, 2.4, "door"), (-4, 2.4, 1.05, 2.2, "win"), (-5, 2.4, 4.4, 5.7, "win"), (3, 2.4, 4.4, 5.7, "win")],
               s=[(-3, 1.8, 0, 2.4, "door"), (4.4, 2.4, 1.05, 2.2, "win"), (-5, 2.4, 4.4, 5.7, "win"), (3, 1.7, 3.4, 5.7, "door")])
    for r in ((-9.12, -6.12, 9.12, -5.98), (-9.12, 5.98, 9.12, 6.12), (-9.12, -6, -8.98, 6), (8.98, -6, 9.12, 6)):
        g.rect(*r, .5, FLOOR - .55, m="panel", t=red, c=0)
    g.rect(-8.7, -5.7, 8.7, 5.7, .03, m="metal", t="#9aa6aa", c=0)
    L = g.stairs(-2.2, -4.95, "w", 1.4, 0, FLOOR, m="metal", t="#8a9296")
    g.slab(-8.7, -5.7, 8.7, 5.7, FLOOR, hole=(-2.2 - L, -5.7, -3.2, -4.2), m="metal", t="#a9b4b7")
    g.rect(-2.2 - L, -4.2, -3.2, -4.1, 1, FLOOR, m="metal", t=yel); g.rect(-3.2, -5.7, -3.1, -4.1, 1, FLOOR, m="metal", t=yel)
    g.slab(-8.7, -5.7, 8.7, 5.7, 2 * FLOOR, m="panel", t=pan)
    g.wall(1, -5.7, 1, 2, FLOOR - .25, th=.2, m="panel", t="#c5d0d3", ops=[(5.4, 1.7, 0, 2.3, "door")], trim=dark)
    g.wall(-1.5, 1, -8.7, 1, 1.1, th=.2, m="panel", t=red)
    # passerelle vers le toit du garage
    g.rect(2, 6, 4, 11, .2, FLOOR - .2, m="metal", t="#8a9296")
    for x in (2, 3.92):
        g.rect(x, 6, x + .08, 11, .95, FLOOR, m="metal", t=yel)
    g.prop("console", 7.9, -4.4, 0, Q); g.hit(7.9, -4.4, .9, 2, 1.1, 0, 0, "metal")
    g.prop("console", -8, 4.2, 0, -Q); g.hit(-8, 4.2, .9, 2, 1.1, 0, 0, "metal")
    g.prop("table", 5, .8, 0, 0); g.hit(5, .8, 1.6, .9, .78, 0, 0, "wood")
    g.crate(7.8, 4.8, 1.1); g.crate(-7.8, -2.4, 1); g.crate(6.6, -4.6, 1, FLOOR); g.crate(-7.4, 4.6, 1.1, FLOOR); g.crate(0, 1.4, 1, FLOOR)
    for p in ((-5, 3, 2), (5, 3, -2.6), (5, 3, 3.4), (-4, 6.4, 1), (4, 6.4, 0)):
        g.light(*p, "#dff1ff", 13, 11); g.prop("striplight", p[0], p[2], p[1])
    g.prop("dome", -4.6, 0, 2 * FLOOR); g.prop("antenna", 7, -4.4, 2 * FLOOR)

    # --- garage sud, toit praticable
    g.building(-7, 11, 9, 19, FLOOR, m="corrugated", t=red, trim=dark,
               n=[(-3.5, 1.7, 0, 2.4, "door")], w=[(15, 3.4, 0, 2.7, "door")], e=[(15, 3.4, 0, 2.7, "door")],
               s=[(4, 1.7, 0, 2.4, "door"), (-2, 2, 1.05, 2.2, "win")])
    g.rect(-6.7, 11.3, 8.7, 18.7, .03, m="concrete", t="#a4adaf", c=0)
    g.slab(-6.7, 11.3, 8.7, 18.7, FLOOR, m="metal", t="#aeb9bc")
    g.building(-7, 11, 9, 19, .9, y=FLOOR, m="corrugated", t=red, n=[(3, 2, 0, .9)], e=[(17.6, 1.5, 0, .9)])
    L = g.stairs(9.75, 11.6, "s", 1.5, 0, FLOOR, m="metal", t="#8a9296")
    g.rect(9, 11.6 + L, 10.5, 18.4, FLOOR, m="metal", t="#8a9296")
    g.car(1.5, 15, Q, "#d9a636", "snowcat"); g.crate(-6, 18, 1.1); g.crate(7.7, 12.2, 1.1); g.barrel(-5.9, 12, t=red); g.barrel(-5.2, 11.9, t=yel)
    g.crate(-4, 13, 1.1, FLOOR); g.sandbags(-2, 17.8, 2.6, 0, .9, FLOOR); g.prop("acunit", 6.4, 13, FLOOR); g.hit(6.4, 13, 1, .8, .9, FLOOR, 0, "metal")
    for x in (-3.5, 5.5):
        g.light(x, 3, 15, "#ffe2b0", 13, 11); g.prop("striplight", x, 15, 3)

    # --- baraquements ouest et est
    for s, t in ((-1, red), (1, "#3a6f86")):
        x0, x1 = sorted((s * 27, s * 17))
        g.building(x0, -15, x1, -8, 3.2, m="panel", t=t, trim=dark,
                   s=[(s * 24.4, 1.7, 0, 2.3, "door"), (s * 20, 1.8, 1.05, 2.2, "win")], n=[(s * 20, 1.7, 0, 2.3, "door"), (s * 24, 1.8, 1.05, 2.2, "win")],
                   **{("e" if s < 0 else "w"): [(-11.5, 1.6, 1.05, 2.2, "win")]})
        g.slab(x0, -15, x1, -8, 3.4, th=.25, m="snow")
        g.rect(x0 + .3, -14.7, x1 - .3, -8.3, .03, m="wood", t="#b9a88c", c=0)
        g.prop("bunk", s * 26, -13.6, 0, 0); g.hit(s * 26, -13.6, 1, 2, 1.7, 0, 0, "wood"); g.crate(s * 18, -14, 1); g.barrel(s * 18, -8.9)
        g.prop("table", s * 22, -11.6, 0, .4); g.hit(s * 22, -11.6, 1.6, .9, .78, 0, .4, "wood")
        g.light(s * 22, 2.8, -11.5, "#ffe2b0", 13, 10); g.prop("striplight", s * 22, -11.5, 2.9)

    # --- avion écrasé au nord
    g.prop("plane", 0, -18.6, 0, Q)
    g.hit(0, -20.45, 15, .3, 3.2, 0, 0, "metal"); g.hit(-5.2, -16.75, 4.6, .3, 3.2, 0, 0, "metal"); g.hit(3.6, -16.75, 7.8, .3, 3.2, 0, 0, "metal")
    g.hit(0, -18.6, 15, 3.6, .3, 3.1, 0, "metal")
    g.hit(-2, -24.6, 4, 6.4, .8, 0, .12, "metal")
    g.crate(5, -19.4, 1); g.crate(-5.2, -17.9, .9); g.crate(1.4, -19.6, .8)

    # --- héliport surélevé à l'est, citernes à l'ouest
    g.rect(18, 12, 30, 23, 1.0, m="concrete", t="#b9c2c4"); g.rect(19, 13, 29, 22, .02, 1.0, m="asphalt", c=0)
    g.prop("helipad", 24, 17.5, 1.03)
    g.stairs(16.48, 17.5, "e", 2.6, 0, 1, m="concrete", t="#b9c2c4"); g.stairs(24, 10.48, "s", 2.6, 0, 1, m="concrete", t="#b9c2c4")
    g.stairs(31.52, 20, "w", 2.4, 0, 1, m="concrete", t="#b9c2c4")
    g.crate(20, 21, 1.2, 1); g.crate(27.8, 14.2, 1.2, 1); g.crate(26.6, 13.9, .9, 1); g.sandbags(20, 15, 2.2, Q, .9, 1); g.sandbags(27.6, 20.4, 2.2, .5, .9, 1)
    for x, z in ((-23, 14), (-23, 20.4)):
        g.prop("tank", x, z); g.hit(x, z, 4.1, 4.1, 3.6, 0, 0, "metal"); g.hit(x, z, 4.1, 4.1, 3.6, 0, Q / 2, "metal")
    g.rect(-26.6, 10.6, -19.4, 11, .9, m="concrete", t="#b9c2c4"); g.rect(-19.4, 14.6, -19, 23.6, .9, m="concrete", t="#b9c2c4")
    g.barrel(-18.2, 13.4, t=red); g.barrel(-18, 14.1, t=yel); g.crate(-15, 20.6, 1.3); g.crate(-14, 21.4, 1); g.container(-12.6, 14, 0, 0, "#3a6f86", True)
    g.container(13.6, -9.6, .25, 0, red, False)

    # --- couverts naturels
    for x, z, w, h, d, r in ((-14, -1, 3, 1.7, 2.2, .4), (14, 1.6, 3.2, 1.8, 2.2, 1.2), (-21, 3, 3.4, 2.4, 2.4, .9), (21, -2.6, 3.2, 2.2, 2.6, .2),
                             (-12.5, -13.6, 2.8, 2, 2.2, 2), (15.4, -19, 3.6, 2.6, 2.6, .5), (-17, -21.4, 3.8, 2.8, 3, 1), (24, -21.6, 3.4, 2.4, 2.8, 2.2),
                             (-1.6, 23.6, 3, 1.9, 2.2, .3), (13.4, 23.6, 3.2, 2.2, 2.4, 1.5), (-26.6, -21, 3, 2, 2.4, .2), (22, 5.4, 2.6, 1.5, 2, .4)):
        g.rock(x, z, w, h, d, r)
    for x, z, s in ((-30, -24.6, 1.2), (30.6, -25, 1.1), (-28, 25, 1.2), (31, 26, 1), (-10.6, 25.6, 1.1), (17, 26, 1.2), (-32.4, 8.6, 1), (33.6, 7.6, 1.1), (9.6, -25.8, 1.1)):
        g.tree("pine", x, z, s)
    g.sandbags(-28, 0, 3, Q); g.sandbags(28, 1, 3, Q); g.sandbags(-13.4, 6.8, 2.6, .3); g.sandbags(12.8, 7.4, 2.6, -.3)
    g.crate(-24.6, -3.6, 1.2); g.crate(25.4, 6.4, 1.2); g.crate(-10.6, -9.4, 1.2); g.crate(9.6, -11.8, 1)
    for x, z in ((-15.5, 9.4), (15.4, -5.4), (-29.4, 17), (29.6, -8)):
        g.prop("mast", x, z, 0, math.atan2(-x, -z)); g.hit(x, z, .3, .3, 8, m="metal")

    for s in (-1, 1):
        k = "a" if s < 0 else "b"
        for z in (-19, -14, -9, -4, 1, 5, 10, 15, 20):
            g.spawns[k].append([s * 33.6, 0, z, E if s < 0 else W])
    g.spawns["ffa"] = [[-33, 0, -18, E], [-33, 0, 1, E], [-33, 0, 20, E], [33, 0, -18, W], [33, 0, 1, W], [33.5, 0, 14, W], [-5, 0, 3.6, 0],
                       [5, 0, 4, 0], [5, FLOOR, 2, 0], [-5, 0, 17, 0], [0, FLOOR, 15, 0], [-22, 0, -9.4, 0], [22, 0, -13.4, 0], [24, 1, 19, 0],
                       [-9, 0, -23, 0], [10, 0, -22, 0], [-15, 0, 24.5, 0], [6, 0, 23, 0]]
    g.points = [["A", -22, 0, -10], ["B", -1.4, 0, 3.4], ["C", 24, 1, 17.5]]
    return g


def all_maps():
    import island                                           # la grande map importe ce fichier : on la charge ici
    return {**{m.id: m.out() for m in (qasr(), terminal(), boreale())}, "ile": island.data()}
