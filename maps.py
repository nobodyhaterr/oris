"""Les trois maps du jeu (Qasr el-Rih, Terminal 9, Zone 51). Source unique : le serveur s'en sert pour les tirs et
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
        self.trim, self.closed, self.bob = "wood", 0, None            # matière des encadrements ; base fermée ; zone où les modèles flottent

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
                put(c, w + .3, lo - .1, lo, th + .18, self.trim, trim, 0)
                put(c, w + .3, hi, hi + .1, th + .12, self.trim, trim, 0)
                for s in (-1, 1):
                    put(c + s * (w / 2 + .05), .1, lo, hi, th + .1, self.trim, trim, 0)
            elif kind == "door":
                put(c, w + .32, hi, hi + .14, th + .12, self.trim, trim, 0)
                for s in (-1, 1):
                    put(c + s * (w / 2 + .06), .12, lo, hi, th + .1, self.trim, trim, 0)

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
                "lights": self.lights, "spawns": self.spawns, "points": self.points,
                **({"closed": 1, "bob": self.bob} if self.closed else {})}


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
#  ZONE 51 : hangar souterrain, soucoupe, cuves, cellules, contrôle, réacteur
# ==========================================================================
def zone51():
    g = Map("zone51", "Zone 51", "Hangar souterrain, soucoupe et laboratoires secrets", 37, 28, "base", {"m": "floor"}, 51)
    g.closed, g.trim, g.bob = 1, "metal", [-14, -28, 14, -13]
    HH, HC, HB, HL = 11, 6.4, 7, 5.2                                     # hangar, cuves et contrôle, quais, petites salles
    M = 3.4                                                             # passerelles
    con, pan, dark, stl, yel = "#8b9294", "#c3cbcc", "#3a4448", "#7d888c", "#c99a2e"
    green, blue, amber, red, orange, violet = "#4dff7a", "#4fd8ff", "#ffb84a", "#ff4a2a", "#ff8a4a", "#a86aff"

    # --- murs : soubassement, liseré de couleur du secteur, panneaux
    def wall(x0, z0, x1, z1, h, ops=(), t=con, band=amber, m="panel"):
        a = math.hypot(x1 - x0, z1 - z0)
        g.wall(x0, z0, x1, z1, 1.1, 0, .46, "concrete", "#6f7778", [o[:4] for o in ops])
        cut = lambda lo: [(o[0], o[1], max(-1, o[2] - lo), o[3] - lo) for o in ops if o[3] > lo]
        g.wall(x0, z0, x1, z1, .10, 1.1, .48, "metal", band, cut(1.1))
        g.wall(x0, z0, x1, z1, h - 1.2, 1.2, .40, m, t, cut(1.2))
        ux, uz = (x1 - x0) / a, (z1 - z0) / a
        for c, w, lo, hi in (o[:4] for o in ops):                         # encadrements blindés, sauf portes hautes (posées à part)
            g.prop("cadre", x0 + ux * c, z0 + uz * c, lo, 0 if abs(ux) > .5 else Q, L=w, h=hi - lo, e=.46, t=band)
        n = max(1, round(a / 4.6))
        for i in range(n + 1):                                          # nervures verticales
            c = min(a - .3, max(.3, i * a / n))
            if all(abs(c - o[0]) > o[1] / 2 + .55 for o in ops):
                x, z = x0 + ux * c, z0 + uz * c
                g.box(x, z, .28 if abs(ux) > .5 else .62, .62 if abs(ux) > .5 else .28, h, m="metal", t="#59656a", c=0)

    door = lambda c, w=2.4, h=2.7: (c, w, 0, h)
    # enceinte
    wall(-37, -28.2, -14, -28.2, HL, band=amber); wall(-14, -28.2, 14, -28.2, HC, band=green); wall(14, -28.2, 37, -28.2, HB, band=violet)
    wall(-37, 28.2, -14, 28.2, HL, band=amber); wall(-14, 28.2, 14, 28.2, HC, band=blue); wall(14, 28.2, 37, 28.2, HB, band=orange)
    for s in (-1, 1):
        wall(s * 37.2, -28.2, s * 37.2, 28.2, HB, band=amber, m="concrete", t="#8d9290")
    # cloisons nord et sud des salles (percées vers le hangar et les quais)
    for s in (-1, 1):
        z = s * 13
        a, b, c = (amber, green, violet) if s < 0 else (amber, blue, orange)
        wall(-37, z, -14, z, HB, [door(7), door(18)], band=a, m="concrete", t="#8d9290")
        wall(-14, z, 14, z, HH, [door(9), door(19), (14, 2.0, M, M + 2.5)], band=b, m="concrete", t="#8d9290")
        wall(14, z, 37, z, HB, [door(5), door(16)], band=c, m="concrete", t="#8d9290")
        x = s * 14                                                      # murs ouest et est du hangar et des salles centrales
        wall(x, -28, x, -13.2, HB, [door(7.6)], band=green)
        wall(x, -12.8, x, 12.8, HH, [door(12.8, 5, 4.4), door(19.8 if s < 0 else 5.8)], band=red, m="concrete", t="#8d9290")
        wall(x, 13.2, x, 28, HB, [door(7.2)], band=blue)
    # plafonds
    for x0, x1, z0, z1, h, m, t in ((-37, -14, -28, -13, HL, "panel", "#9aa3a5"), (-14, 14, -28, -13, HC, "panel", "#8b9496"), (14, 37, -28, -13, HB, "cliff", "#8a8078"),
                                    (-37, -14, -13, 13, HB, "concrete", "#7d8486"), (-14, 14, -13, 13, HH, "corrugated", "#596164"), (14, 37, -13, 13, HB, "concrete", "#7d8486"),
                                    (-37, -14, 13, 28, HL, "panel", "#9aa3a5"), (-14, 14, 13, 28, HC, "panel", "#8b9496"), (14, 37, 13, 28, HB, "concrete", "#7d8486")):
        g.rect(x0 - .1, z0 - .1, x1 + .1, z1 + .1, .3, h, m=m, t=t)

    def neon(x, z, y, L=3.2, r=0, t="#e6f4f6", p=15, d=13, c=0):
        g.prop("neon", x, z, y - .12 - c, r, L=L, t=t, c=c)
        g.light(x, y - .45 - c, z, t, p, d)

    # ------------------------------------------------------------------ hangar central
    g.prop("soucoupe", 0, 0)

    def disc(x, z, r, h, y, m="metal"):
        for i in range(4):
            g.hit(x, z, r * 1.94, r * .80, h, y, i * Q / 2, m)
    for r, y0, y1 in ((5.5, 3.12, 3.46), (4.6, 2.86, 3.58), (3.5, 2.56, 3.76), (2.5, 2.30, 4.02), (1.85, 4.0, 5.30)):
        disc(0, 0, r, y1 - y0, y0)
    for i in range(4):
        a = (i + .5) * Q
        g.hit(math.cos(a) * 3.7, math.sin(a) * 3.7, .42, .42, 2.5, 0, -a, "metal")
        g.prop("projo", math.cos(a) * 9.0, math.sin(a) * 8.6, 0, math.atan2(-math.cos(a), -math.sin(a)), t="#f2fbff"); g.light(math.cos(a) * 8.6, 1.9, math.sin(a) * 8.2, "#e8f6ff", 13, 11)
    g.prop("marque", 0, 0, .012, R=6.4, t="#d9a636")
    g.light(0, 1.7, 0, "#7feaff", 9, 8)
    for x, z in ((3.1, 0), (-3.1, 0), (0, 3.1), (0, -3.1)):
        g.light(x, 1.6, z, "#4fd8ff", 2.4, 6)
    # passerelles nord et sud, escaliers, accès au dos de la soucoupe
    for s in (-1, 1):
        f = lambda a, b: (min(s * a, s * b), max(s * a, s * b))
        z0, z1 = f(12.8, 10.6); g.rect(-13.8, z0, 13.8, z1, .2, M - .2, m="metal", t="#8a9296")
        for e, way in ((-1, "w"), (1, "e")):
            L = g.stairs(e * 7, s * 9.9, way, 1.4, 0, M, m="metal", t="#8a9296")
            z0, z1 = f(10.6, 9.2); g.rect(e * (7 + L), z0, e * 13.8, z1, .2, M - .2, m="metal", t="#8a9296")
            z0, z1 = f(9.26, 9.2); g.rect(e * 7.4, z0, e * 13.8, z1, .08, M + .92, m="metal", t=yel, c=0)
            z0, z1 = f(10.6, 10.52); g.rect(e * 1.1, z0, e * 6.7, z1, 1, M, m="metal", t=yel)
        z0, z1 = f(10.6, 5.05); g.rect(-.9, z0, .9, z1, .16, M - .16, m="metal", t="#8a9296")
        for e in (-1, 1):
            g.rect(e * .9, z0, e * .84, z1, .06, M + .94, m="metal", t=yel, c=0)
            for q in (5.3, 7.0, 8.7, 10.3):
                g.box(e * .87, s * q, .06, .06, .94, M, m="metal", t=yel, c=0)
        for e in (-1, 1):                                               # tubes sous la passerelle, derrière les escaliers
            neon(e * 9.2, s * 11.7, M - .2, 2.6, 0, "#ffdfae", 6.5, 9)
        g.crate(s * 9.4, s * 12.34, .8, M); g.crate(-s * 4.6, s * 12.34, .8, M); g.barrel(-s * 11, s * 12.42, M, "#9c3b2e")
    # charpente, pont roulant, grands luminaires
    for z in (-10, -5, 0, 5, 10):
        g.prop("poutre", 0, z, HH - 1.0, L=27.4)
    g.prop("pont", 0, 2.6, HH - 1.4, L=27, o=-7.4, c=3.4)
    for x in (-9, 0, 9):
        for z in (-7.5, 7.5):
            g.prop("hublot", x, z, HH - 1.7, c=1.2, t="#ffe6bc"); g.light(x, HH - 2, z, "#ffdfae", 34, 17)
    for z in (-12.2, 12.2):
        g.prop("tuyaux", 0, z, HH - 2.6, L=27, nb=4)
    g.prop("ventilo", -8.4, -12.68, 8.2, 0, R=1.35); g.prop("ventilo", 8.4, 12.68, 8.2, math.pi, R=1.35)
    g.prop("panneau51", 0, -12.62, 8.1, 0, w=4.2, c=0); g.prop("panneau51", 0, 12.62, 8.1, math.pi, w=4.2, c=7)
    # couverts
    g.prop("forklift", 9.6, 4.6, 0, 2.2); g.hit(9.6, 4.6, 1.2, 2.4, 1.9, 0, 2.2, "metal")
    g.prop("forklift", -9.8, -4.4, 0, -.9); g.hit(-9.8, -4.4, 1.2, 2.4, 1.9, 0, -.9, "metal")
    for s in (-1, 1):
        g.crate(s * 7.4, -s * 6.6, 1.3); g.crate(s * 8.5, -s * 6.9, 1); g.crate(s * 7.5, -s * 6.6, .9, 1.3); g.barrier(s * 10.4, s * .4, Q, "#c9a43c"); g.crate(s * 3.4, s * 7.6, 1.2); g.barrel(s * 4.5, s * 7.9, t="#c9a43c")
        g.prop("mdl", s * 12.6, -s * 4.2, 0, s * Q, n="portable_generator"); g.hit(s * 12.6, -s * 4.2, 1.1, 1.0, .9, m="metal")
        g.prop("mdl", s * 12.9, s * 4.4, 0, s * -Q, n="steel_frame_shelves_03"); g.hit(s * 12.9, s * 4.4, .7, 1.6, 1.9, m="metal")
        g.prop("raies", s * 12.9, 0, .012, Q, L=5)

    # ------------------------------------------------------------------ salle des cuves (nord)
    def cuve(x, z, n, s=1.0, t=green, a=0, r=0):
        g.prop("cuve", x, z, 0, r, s, t, n=n, H=HC, a=a)
        w = (.80 * s + .22) * 1.86
        g.hit(x, z, w, w * .42, 3.2 * s, 0, r, "metal"); g.hit(x, z, w * .42, w, 3.2 * s, 0, r, "metal"); g.hit(x, z, w * .76, w * .76, 3.2 * s, 0, r, "metal")
        g.light(x, .3 + 2.45 * s, z, t, 4.2 * s, 6 * s)
        for e in (-1, 1):                                               # lueur sur le sujet, puis dans la salle
            g.light(x + e * .5 * s, 1.2 * s, z + (.5 if z < -21 else -e * .4) * s, t, 2.6 * s, 5 * s)
    cuve(0, -20.4, "alien_cuve", 1.42, a=0)
    for i, (x, n) in enumerate(((-11.6, "alien_poulpe"), (-8.2, "alien_cuve"), (-4.8, "alien_cuve"), (4.8, "alien_cuve"), (8.2, "alien_poulpe"), (11.6, "alien_cuve"))):
        cuve(x, -26.4, n, 1.0, green if i != 4 else "#3affc8", a=.5 - i * .2)
    for x, z, n, a in ((-7.6, -21.4, "alien_cuve", 2.4), (7.6, -19.4, "alien_cuve", -.8)):
        cuve(x, z, n, 1.0, green, a, r=.4)
    g.rect(-13.8, -27.9, 13.8, -13.2, .025, m="metal", t="#59656a", c=0)
    g.rect(-6.7, -15.3, 7.5, -13.2, .2, M - .2, m="metal", t="#8a9296")
    L = g.stairs(-12.0, -14.35, "e", 1.6, 0, M, m="metal", t="#8a9296")
    for a, b in ((-6.6, -1.6), (1.6, 7.4)):
        g.rect(a, -15.3, b, -15.22, 1, M, m="metal", t=yel)
    g.rect(7.42, -15.3, 7.5, -13.2, 1, M, m="metal", t=yel)
    g.prop("pupitre", -3.6, -24.4, 0, math.pi); g.hit(-3.6, -24.5, 2.4, 1.5, 1.1, m="metal"); g.prop("pupitre", 3.6, -24.4, 0, math.pi); g.hit(3.6, -24.5, 2.4, 1.5, 1.1, m="metal")
    g.prop("pupitre", 11.2, -16.2, 0, -Q); g.hit(11.1, -16.2, 1.5, 2.4, 1.1, m="metal")
    for x, z in ((12.9, -23.6), (12.9, -22.7), (-12.9, -23.4)):
        g.prop("serveur", x, z, 0, -Q if x > 0 else Q); g.hit(x, z, 1, .84, 2.1, m="metal")
    g.prop("mdl", -10.4, -17.6, 0, .4, n="propane_tank"); g.crate(-4.6, -17.4, 1.1); g.crate(4.4, -22.0, 1); g.prop("fut51", -11.2, -18.0, 0, 0, t="#c9a43c"); g.hit(-11, -17.9, 1.1, .8, .9, m="metal")
    g.prop("panneau51", -10.9, -13.27, 2.2, math.pi, w=1.5, c=1); g.prop("panneau51", 10.9, -13.27, 2.2, math.pi, w=1.5, c=7); g.prop("panneau51", -8, -12.72, 1.9, 0, w=1.1, c=1); g.prop("panneau51", 8, -12.72, 1.9, 0, w=1.1, c=1)
    for x in (-10.5, 0, 10.5):
        neon(x, -23.4, HC, 3, 0, "#d2ffe0", 7, 11, .3)
    for x in (-9, 9):
        neon(x, -17.4, HC, 3, 0, "#d2ffe0", 7, 11, .3)
    g.light(0, 2.4, -14.4, "#d2ffe0", 4, 7); g.prop("neon", 0, -14.4, 3.08, L=2.4, t="#d2ffe0", c=0)
    g.prop("tuyaux", 0, -27.6, 4.9, L=27, nb=3); g.prop("gaine", 0, -16.6, 5.7, L=27)

    # ------------------------------------------------------------------ salle de contrôle (sud)
    g.rect(-13.8, 13.2, 13.8, 27.9, .025, m="metal", t="#4a555b", c=0)
    g.prop("ecrans", 0, 27.78, 1.5, math.pi, nx=5, ny=2, w=2.6, h=1.95, c=[8, 1, 5, 14, 7, 2, 4, 0, 12, 10])
    for s in (-1, 1):
        g.prop("ecrans", s * 9.9, 27.78, 1.5, math.pi, nx=3, ny=3, w=1.7, h=1.28)
        g.prop("ecrans", s * 13.62, 25.0, 1.3, -s * Q, nx=3, ny=2, w=1.7, h=1.28)
        g.prop("ecrans", s * 13.62, 16.6, 1.5, -s * Q, nx=2, ny=2, w=1.5, h=1.13)
        for x in (5.3, 8.4):
            g.prop("pupitre", s * x, 24.0, 0, math.pi); g.hit(s * x, 23.8, 2.4, 1.5, 1.1, m="metal")
        g.prop("pupitre", s * 7.6, 19.6, 0, math.pi); g.hit(s * 7.6, 19.4, 2.4, 1.5, 1.1, m="metal")
        g.prop("serveur", s * 12.9, 21.9 + s * .1, 0, -s * Q); g.hit(s * 12.9, 21.9 + s * .1, 1, .84, 2.1, m="metal")
    g.prop("pupitre", 0, 24.4, 0, math.pi); g.hit(0, 24.2, 2.4, 1.5, 1.1, m="metal")
    g.prop("holo", 0, 19.8); disc(0, 19.8, 1.5, .94, 0)
    g.light(0, 2.0, 19.8, blue, 6, 8)
    g.rect(-7.5, 13.2, 6.7, 15.3, .2, M - .2, m="metal", t="#8a9296")
    g.stairs(12.0, 14.35, "w", 1.6, 0, M, m="metal", t="#8a9296")
    for a, b in ((-7.4, -1.6), (1.6, 6.6)):
        g.rect(a, 15.22, b, 15.3, 1, M, m="metal", t=yel)
    g.rect(-7.5, 13.2, -7.42, 15.3, 1, M, m="metal", t=yel)
    for x in (-6.5, 0, 6.5):
        g.light(x, 3.0, 26.0, "#62d6f2", 9, 9)
    for s in (-1, 1):
        g.light(s * 11.6, 2.6, 24.6, "#62d6f2", 5, 7); neon(s * 8, 21.6, HC, 3, 0, "#cfeaff", 6, 11, .3); neon(s * 9.5, 16.6, HC, 2.4, 0, "#cfeaff", 5, 10, .3)
    g.light(0, 2.4, 14.4, "#cfeaff", 4, 7); g.prop("neon", 0, 14.4, 3.08, L=2.4, t="#cfeaff", c=0)
    g.crate(-11.8, 14.6, 1.1); g.crate(-10.6, 14.4, .9); g.crate(3.6, 17.4, 1); g.prop("gaine", 0, 17.6, 5.7, L=27)
    g.prop("panneau51", -8, 12.72, 1.9, math.pi, w=1.1, c=2); g.prop("panneau51", 8, 12.72, 1.9, math.pi, w=1.1, c=2); g.prop("panneau51", 9.6, 13.27, 5.0, 0, w=1.6, c=2)

    # ------------------------------------------------------------------ cellules (nord-ouest)
    g.rect(-36.9, -27.9, -14.2, -13.2, .025, m="concrete", t="#c3ccce", c=0)
    CELL = [(-33.9, "alien_debout", .1, .3, blue), (-28.7, "alien_assis", -.9, -.5, blue), (-23.5, "nid", 0, 0, violet), (-18.0, "alien_debout", .6, -.35, blue)]
    for x in (-31.3, -26.1, -20.9):
        g.rect(x - .15, -28, x + .15, -24.3, 3.2, m="panel", t=pan)
    g.rect(-36.95, -24.5, -36.35, -24.1, 3.2, m="panel", t=pan); g.rect(-15.05, -24.5, -14.2, -24.1, 3.2, m="panel", t=pan)
    g.rect(-36.95, -28, -14.2, -24.1, .25, 3.2, m="panel", t="#8b9496")
    for x, n, dx, r, t in CELL:
        w = 4.7 if x > -30 and x < -20 else 5.0 if x < -30 else 5.6
        g.prop("champ", x, -24.3, 0, 0, L=w, h=3.0, t=t); g.hit(x, -24.3, w + .3, .16, 3.2, m="metal")
        g.prop("neon", x, -26.2, 3.12, L=2, t="#eaf8ff" if t == blue else "#c9a8ff"); g.light(x, 2.7, -26.0, "#e2f4ff" if t == blue else "#b07cff", 9 if t == blue else 6, 7)
        if n == "nid":
            for q, w2, s in ((-1.4, -26.9, 1.1), (-.5, -25.9, .9), (.9, -26.7, 1.25), (1.7, -25.7, .85), (.2, -27.2, 1)):
                g.prop("mdl", x + q, w2, 0, q * 3, s, n="alien_oeuf")
            g.prop("flore", x - 1.8, -25.6, 0, 0, .9, violet); g.prop("flore", x + .3, -25.2, 0, 0, .6, violet); g.prop("flore", x + 1.9, -27.1, 0, 0, 1.2, violet)
        else:
            g.prop("mdl", x + dx, -25.2 if n == "alien_debout" else -26.6, 0, r, 1.3, n=n)
            g.box(x - 1.6, -27.4, 1.7, .8, .45, m="metal", t="#aab6ba", c=0)
        g.prop("panneau51", x + w / 2 - .5, -24.16, 3.55, 0, w=.62, c=3 if t == blue else 6)
    g.prop("examen", -28.4, -19.6, 0, Q, n="alien_couche"); g.hit(-28.4, -19.6, 2.1, .95, 1.0, m="metal"); g.hit(-28.2, -18.7, .7, .56, .92, m="metal")
    g.prop("examen", -21.0, -18.4, 0, Q + .3); g.hit(-21.0, -18.4, 2.1, .95, .95, 0, .3, "metal")
    g.light(-28.5, 2.1, -19.6, "#f4fbff", 7, 6); g.light(-21.1, 2.1, -18.4, "#f4fbff", 6, 6)
    for x, z in ((-33.4, -21), (-24.6, -21.4), (-17.4, -21.2), (-30.6, -15.6), (-19.6, -15.2)):
        neon(x, z, HL, 3, 0, "#e6f6ff", 8, 10)
    g.prop("pupitre", -24.8, -14.2, 0, math.pi); g.hit(-24.8, -14.4, 2.4, 1.5, 1.1, m="metal"); g.prop("serveur", -15.1, -17.0, 0, -Q); g.hit(-15.1, -17.0, 1, .84, 2.1, m="metal"); g.prop("serveur", -15.1, -16.1, 0, -Q); g.hit(-15.1, -16.1, 1, .84, 2.1, m="metal")
    g.crate(-32.4, -17.4, 1.1); g.crate(-25.0, -17.2, 1); g.prop("fut51", -16.4, -22.8, 0, 0, t="#c9a43c"); g.prop("fut51", -15.7, -22.6, 0, 1, t="#59656a"); g.hit(-16.05, -22.7, 1.3, .7, .9, m="metal")
    g.prop("panneau51", -24.5, -12.72, 2.3, 0, w=1.8, c=3)

    # ------------------------------------------------------------------ épave dans la roche (nord-est)
    g.rect(14.2, -27.9, 36.9, -13.2, .025, m="dirt", t="#9a8d7d", c=0)
    for x0, z0, x1, z1 in ((14.2, -28, 37, -27.7), (36.7, -27.8, 37, -13.2)):
        g.rect(x0, z0, x1, z1, HB, m="cliff", t="#9a8f84", c=0)
    g.prop("epave", 26.4, -21.8, 0, 0, .8)
    for i in range(11):                                                 # la coque monte vers le fond : marches invisibles
        q = 4.2 - i * .8
        g.hit(26.4, -21.8 + q, max(2.4, 2 * math.sqrt(max(.1, 20.2 - q * q))), .8, max(.12, .65 + 1.05 - q * .42), m="metal")
    g.hit(26.2, -22.7, 3.0, 2.6, 3.0, m="metal")
    for x, z, w, h, d, r in ((16.6, -26.6, 3.4, 2.6, 2.6, .4), (21.0, -27.0, 4, 3.4, 2.4, 1.2), (31.8, -26.9, 4.4, 3.0, 2.6, .2), (35.6, -25.8, 3, 4.2, 3.4, 2.1), (35.9, -21.9, 2.4, 2.4, 3.6, .1), (17.4, -15.0, 2.6, 1.6, 2.0, 2.4), (33.6, -14.7, 2.8, 1.8, 2.0, 1.0), (21.2, -17.8, 2.0, 1.3, 1.6, .7)):
        g.rock(x, z, w, h, d, r)
    for x, z, s in ((18.9, -25.4, 1.2), (33.7, -25.0, 1.4), (35.0, -19.4, 1.0), (19.0, -15.3, .8), (30.9, -18.6, .7)):
        g.prop("flore", x, z, 0, 0, s, violet); g.light(x, .9, z, violet, 2.6, 5)
    for x, z in ((20.4, -23.0), (32.4, -22.6), (23.4, -16.6), (30.6, -16.9)):
        g.prop("projo", x, z, 0, math.atan2(26.4 - x, -21.8 - z), t="#ffe9c4"); g.light(x + (26.4 - x) * .10, 1.9, z + (-21.8 - z) * .10, "#ffe2b8", 13, 11)
    g.light(27, 5.4, -20.6, "#ffe2b8", 16, 14); g.prop("hublot", 27, -20.6, 5.6, t="#ffe2b8", c=1.1); g.light(18.2, 5.2, -20.4, "#ffe2b8", 9, 10); g.prop("hublot", 18.2, -20.4, 5.4, t="#ffe2b8", c=1.3); g.light(33.4, 5.2, -16.6, "#ffe2b8", 9, 10); g.prop("hublot", 33.4, -16.6, 5.4, t="#ffe2b8", c=1.3)
    g.crate(23.6, -15.4, 1.3); g.crate(24.8, -15.1, 1); g.crate(23.7, -15.4, .9, 1.3); g.crate(16.2, -23.4, 1.1); g.barrel(32.6, -17.6, t="#c9a43c"); g.prop("panneau51", 25.5, -12.72, 2.3, 0, w=1.8, c=5)

    # ------------------------------------------------------------------ réacteur (sud-est)
    g.rect(14.2, 13.2, 36.9, 27.9, .025, m="metal", t="#59656a", c=0)
    g.prop("reacteur", 25.6, 21.0, H=HB); disc(25.6, 21.0, 2.2, .5, 0); disc(25.6, 21.0, 1.75, HB - .1, 0)
    g.light(25.6, 3.2, 18.3, blue, 12, 11); g.light(25.6, 3.2, 23.7, blue, 12, 11); g.light(22.9, 3.2, 21, blue, 12, 11); g.light(28.3, 3.2, 21, blue, 12, 11)
    g.prop("marque", 25.6, 21.0, .034, R=3.3, t="#d9a636")
    for x, z in ((18.4, 25.4), (34.0, 25.6)):
        g.prop("tank", x, z); g.hit(x, z, 4.1, 1.75, 3.6, 0, 0, "metal"); g.hit(x, z, 1.75, 4.1, 3.6, 0, 0, "metal"); g.hit(x, z, 3.1, 3.1, 3.6, 0, 0, "metal")
    for x, z, r in ((24.6, 14.4, 0), (18.0, 15.6, 0), (31.2, 21.4, Q), (20.4, 20.4, Q)):
        g.prop("acunit", x, z, 0, r); g.hit(x, z, 1, .9, .9, m="metal")
    g.crate(30.0, 26.2, 1.2); g.crate(34.6, 14.4, 1.1); g.crate(22.4, 16.6, 1); g.barrel(21.6, 26.2, t="#c9a43c"); g.barrel(22.3, 26.6, t="#9c3b2e"); g.prop("pupitre", 28.6, 27.0, 0, 0); g.hit(28.6, 27.1, 2.4, 1.3, 1.1, m="metal")
    for z in (14.0, 27.4):
        g.prop("tuyaux", 25.6, z, 4.6, L=22, nb=5)
    for x, z in ((17.6, 20.6), (33.4, 21.4), (20.5, 26.4), (30.6, 15.0)):
        neon(x, z, HB, 2.6, 0, "#ffd9b0", 9, 11, .5)
    g.prop("panneau51", 25.5, 12.72, 2.3, math.pi, w=1.8, c=4)

    # ------------------------------------------------------------------ réserve (sud-ouest)
    g.rect(-36.9, 13.2, -14.2, 27.9, .025, m="concrete", t="#8b9294", c=0)
    for x, z, r in ((-29.6, 17.4, 0), (-29.6, 21.4, 0), (-23.0, 24.6, 0), (-20.4, 17.4, Q)):
        g.prop("shelf", x, z, 0, r); g.hit(x, z, 3.6, 1, 2.5, 0, r, "wood")
    g.container(-18.0, 26.2, Q, 0, "#5b6a4f"); g.crate(-24.4, 18.0, 1.3); g.crate(-25.6, 18.4, 1); g.crate(-24.4, 18.0, .9, 1.3); g.crate(-31.4, 25.6, 1.3); g.crate(-32.6, 26.2, 1); g.crate(-16.0, 22.6, 1.1)
    for i, (x, z) in enumerate(((-27.0, 26.6), (-26.3, 26.9), (-26.6, 26.1))):
        g.prop("fut51", x, z, 0, i, t=("#c9a43c", "#59656a", "#9c3b2e")[i])
    g.hit(-26.65, 26.55, 1.3, 1.3, .9, m="metal"); g.prop("pallets", -17.6, 15.0, 0, .2); g.hit(-17.6, 15.0, 1.3, 1.1, .9, 0, .2, "wood"); g.prop("mdl", -32.8, 15.0, 0, .5, n="hand_truck")
    for x, z in ((-33, 19.4), (-26, 21.4), (-18.6, 21.2), (-26, 15.4), (-33, 25.4)):
        neon(x, z, HL, 3, 0, "#fff0d6", 9, 11)
    for x, z, c in ((-33.4, 13.27, 0), (-24.5, 13.27, 0)):
        g.prop("panneau51", x, z, 2.4, c, w=1.4, c=6)

    # ------------------------------------------------------------------ quais ouest et est (départs)
    for s in (-1, 1):
        g.prop("sas", s * 36.9, 0, 0, -s * Q, L=7, h=5.0)
        g.prop("raies", s * 33.4, 0, .012, Q, L=9); g.prop("marque", s * 26, -4.6, .012, 0, L=20, t="#d9a636"); g.prop("marque", s * 26, 4.6, .012, 0, L=20, t="#d9a636")
        g.container(s * 21.2, s * 7.0, 0, 0, "#6f9a78" if s < 0 else "#c08a3e"); g.container(s * 21.4, -s * 9.4, Q, 0, "#8f9ea4", True)
        g.crate(s * 17.4, 0, 1.4); g.crate(s * 17.4, 0, 1, 1.4); g.barrier(s * 20.8, s * 1.8, Q); g.barrier(s * 24.6, -s * 4.0, 0)
        g.crate(s * 27.8, s * 6.8, 1.3); g.crate(s * 29.0, s * 7.2, 1); g.crate(s * 27.0, -s * 8.2, 1.2); g.barrel(s * 25.8, s * 11.6, t="#c9a43c"); g.barrel(s * 26.5, s * 11.9)
        g.sandbags(s * 28.6, .2, 3, Q); g.prop("fut51", s * 16.0, -s * 11.4, 0, 0, t="#c9a43c"); g.prop("fut51", s * 16.7, -s * 11.8, 0, 1, t="#59656a"); g.hit(s * 16.35, -s * 11.6, 1.3, .9, .9, m="metal")
        for x in (18.5, 25.5, 32.5):
            for z in (-6.8, 6.8):
                neon(s * x, z, HB, 3.4, 0, "#ffe2b0" if z * s < 0 else "#dcefff", 12, 13, .4)
        for z in (-12.5, 12.5):
            g.prop("tuyaux", s * 25.6, z, 5.1, L=22, nb=3)
        g.prop("gaine", s * 25.6, 0, 6.5, L=22)
        for z in (-5.2, 5.2):
            g.light(s * 35.6, 4.6, z, red, 5, 7)
        g.prop("panneau51", s * 13.72, 4.4, 5.4, -s * Q, w=2.4, c=0); g.prop("panneau51", s * 14.28, -4.4, 5.0, s * Q, w=2.4, c=0)
    g.car(-28.6, -9.6, Q + .06, "#a9b596", "truck"); g.car(28.6, 9.6, Q + .06, "#a3b1c0", "truck")

    for s in (-1, 1):
        k = "a" if s < 0 else "b"
        for z in (-22, -16, -7, -3.5, 1.5, 5, 16.6, 19.6, 22.6):
            g.spawns[k].append([s * 34.6, 0, z, E if s < 0 else W])
    g.spawns["b"][0] = [33.6, 0, -19.4, W]; g.spawns["b"][1] = [30.6, 0, -14.8, W]
    g.spawns["ffa"] = [[-34.4, 0, -20, E], [-34, 0, 2.4, E], [-34, 0, 22, E], [31.4, 0, -15, W], [34, 0, -2.4, W], [34.6, 0, 21.4, W], [-10.4, 0, 2.6, E], [10.6, 0, -2.8, W],
                       [-12.5, M, -11.5, 0], [12.5, M, 11.5, math.pi], [-2.6, 0, -16.6, 0], [10.6, 0, -23.4, W], [-2.8, 0, 16.8, 0], [11.4, 0, 18, W], [-22, 0, -21.6, 0], [-27, 0, 23.6, 0], [22, 0, 23.6, 0], [18.4, 0, -21.4, 0]]
    for p in g.props:                                                   # panneaux devant les nervures des murs
        if p["k"] == "panneau51":
            p["x"] = round(p["x"] + math.sin(p["r"]) * .1, 3); p["z"] = round(p["z"] + math.cos(p["r"]) * .1, 3)
    g.points = [["A", -17.6, 0, -18.4], ["B", 0, 0, 0], ["C", 21.6, 0, 18.4]]
    return g


def all_maps():
    import island                                           # la grande map importe ce fichier : on la charge ici
    return {**{m.id: m.out() for m in (qasr(), terminal(), zone51())}, "ile": island.data()}
