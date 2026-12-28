"""Vie des ouvrages de L'Île pendant une manche : train, effondrements, tours de guet à capturer, brume des forêts."""
import math
import random

from ouvrages import RAIL

VMAX, ACC, DWELL = 15.0, 2.6, 9.0     # vitesse du train (m/s), accélération, arrêt en gare (s)
HOLD, WATCH = 5.0, 45.0               # secondes pour capturer une tour, durée de la vue


class Rail:
    """Voie du train : mêmes calculs que public/js/sites.js."""
    def __init__(self, d):
        self.p, self.y, self.stops, self.gaps = d["p"], d["y"], d["stops"], d["gaps"]
        self.long, self.gap, self.wide, self.n = d["car"]
        self.s = [0]
        for (ax, az), (bx, bz) in zip(self.p, self.p[1:]):
            self.s.append(self.s[-1] + math.hypot(bx - ax, bz - az))
        self.half = (self.long * self.n + self.gap * (self.n - 1)) / 2

    def at(self, s):
        i = 0
        while i < len(self.s) - 2 and self.s[i + 1] < s:
            i += 1
        (ax, az), (bx, bz) = self.p[i], self.p[i + 1]
        k = (s - self.s[i]) / (self.s[i + 1] - self.s[i])
        return ax + (bx - ax) * k, az + (bz - az) * k

    def car(self, i, s):
        """Centre et direction de la voiture i quand le milieu du train est en s."""
        s += (i - (self.n - 1) / 2) * (self.long + self.gap)
        (ax, az), (bx, bz) = self.at(s - 3), self.at(s + 3)
        l = math.hypot(bx - ax, bz - az)
        return (ax + bx) / 2, (az + bz) / 2, (bx - ax) / l, (bz - az) / l


def span(d, v0=0):
    """Durée d'un trajet de d mètres : arrêt à arrêt, ou freinage depuis v0."""
    if v0:
        return 2 * d / v0
    return 2 * math.sqrt(d / ACC) if d < VMAX * VMAX / ACC else d / VMAX + VMAX / ACC


def gone(d, k, v0=0):
    """Distance parcourue après k secondes."""
    T = span(d, v0)
    if k <= 0 or d <= 0:
        return 0
    if k >= T:
        return d
    if v0:
        return v0 * k - v0 * v0 / (4 * d) * k * k
    v = min(VMAX, math.sqrt(d * ACC))
    r = v / ACC
    return ACC * k * k / 2 if k < r else d - ACC * (T - k) ** 2 / 2 if k > T - r else ACC * r * r / 2 + v * (k - r)


class Sites:
    """Partie de la manche consacrée aux ouvrages."""

    def sites_reset(self, t):
        self.world = self.world.fork()                       # décor intact, propre à cette manche
        d = self.data
        self.down, self.hurt_by = {}, {}                     # constructions tombées, bombes déjà encaissées
        self.fall_l = []                                     # effondrements en attente : (moment, numéro, auteur)
        self.rail = Rail(d["rail"]) if d.get("rail") else None            # pas de rails : pas de train
        s = random.randrange(len(self.rail.stops)) if self.rail else 0
        self.leg = [self.rail.stops[s], self.rail.stops[s], 0, t] if self.rail else None
        self.go_at, self.way = t + 4, random.choice((-1, 1))
        self.struck_at = {}
        self.posts = [{"p": w[:3], "n": w[3], "own": None, "till": 0, "k": 0, "who": None, "ping": 0} for w in d["watch"]]

    def sites_msg(self, t):
        return {"tn": self.leg, "dn": [[i, h] for i, h in self.down.items()], "wo": [[i, round(w["till"] - t, 1), w["own"]] for i, w in enumerate(self.posts) if w["till"] > t]}

    # ---- train -----------------------------------------------------------
    def train_s(self, t):
        a, b, v0, t0 = self.leg
        return a + math.copysign(gone(abs(b - a), t - t0, v0), b - a)

    def depart(self, b, t, v0=0):
        a = round(self.train_s(t), 2)
        self.leg = [a, round(b, 2), round(v0, 2), round(t, 3)]
        self.go_at = t + span(abs(b - a), v0) + (DWELL if not v0 else 3)
        self.cast({"t": "tn", "l": self.leg})

    def limits(self, s):
        """Portion de voie intacte autour du train."""
        lo, hi = 0, self.rail.s[-1]
        for a, b, i in self.rail.gaps:
            if i in self.down:
                if (a + b) / 2 < s:
                    lo = max(lo, b)
                else:
                    hi = min(hi, a)
        return lo + self.rail.half, hi - self.rail.half

    def tick_train(self, t):
        if not self.rail:
            return
        R, s = self.rail, self.train_s(t)
        if t >= self.go_at:
            lo, hi = self.limits(s)
            l = [q for q in R.stops if lo <= q <= hi]
            ahead = [q for q in l if (q - s) * self.way > 1]
            if not ahead:
                self.way *= -1
                ahead = [q for q in l if (q - s) * self.way > 1]
            if ahead:
                self.depart(min(ahead, key=lambda q: abs(q - s)), t)
            else:
                self.go_at = t + 20
        for p in self.players.values():                      # passagers emportés entre deux messages
            if p.car and p.alive and not p.ride:
                p.x, p.z = self.place(p.car, t)
        # collisions des balles contre les voitures
        if self.tn % 3 == 0:
            moving = t < self.go_at - 2
            if moving or not self.world.dyn:
                self.world.dyn = self.hulls(s)
        v = (s - self.train_s(t - .1)) * 10
        if abs(v) < 2:
            return
        x, z = R.at(s + math.copysign(R.half, v))
        k = math.copysign(1, v)
        cx, cz, ux, uz = R.car(R.n - 1 if v > 0 else 0, s)
        for p in self.close(Dot(x, z), 6):
            if p.air or p.ride or not RAIL - .4 < p.y < RAIL + 3.2 or t < self.struck_at.get(p.id, 0):
                continue
            f, g = ((p.x - x) * ux + (p.z - z) * uz) * k, (p.z - z) * ux - (p.x - x) * uz
            if -.8 < f < 1.4 and abs(g) < 1.7:
                self.struck_at[p.id] = t + 1.5
                side = 1 if g >= 0 else -1
                p.send({"t": "pu", "v": [round(ux * v * .5 - uz * side * 7, 1), 5, round(uz * v * .5 + ux * side * 7, 1)]})
                self.damage(p, p, 65, "train")

    def hulls(self, s):
        R, o = self.rail, []
        for i in range(R.n):
            x, z, ux, uz = R.car(i, s)
            h, q = R.long / 2, R.wide / 2 + .3
            for a, b, w, d, y0, y1 in ((0, 0, h, q, -.3, 0), (0, 0, h, q, 2.5, 2.75), *((c * (h + 1.1) / 2, e * q, (h - 1.1) / 2, .07, 0, 1.0) for c in (-1, 1) for e in (-1, 1))):
                o.append((x + ux * a - uz * b, z + uz * a + ux * b, R.y + y0, R.y + y1, w, d, ux, -uz))
        return o

    def aboard(self, p, c, y, t):
        """Position d'un passager, donnée par rapport à sa voiture. Renvoie None si elle est impossible."""
        try:
            i, a, b = int(c[0]), float(c[1]), float(c[2])
        except (TypeError, ValueError, IndexError):
            return None
        R = self.rail
        if not R or not (0 <= i < R.n and abs(a) < R.long / 2 + 1.2 and abs(b) < R.wide / 2 + 1 and R.y - 1 < y < R.y + 9):
            return None
        return self.place((i, a, b), t), (i, a, b)

    def place(self, car, t):
        x, z, ux, uz = self.rail.car(car[0], self.train_s(t))
        return x + ux * car[1] - uz * car[2], z + uz * car[1] + ux * car[2]

    def by_train(self, x, z, y):
        """Vrai près du train : les sauts de position y sont permis."""
        if not self.rail or not RAIL - 7 < y < RAIL + 9:
            return False
        cx, cz = self.rail.at(self.train_s(self.t_now))
        return math.hypot(x - cx, z - cz) < self.rail.half + 7

    # ---- bombes et effondrements -------------------------------------------
    def breach(self, x, y, z, by):
        """Une bombe a sauté : tout ouvrage qui la contenait est ébranlé, puis s'effondre."""
        for i, w in enumerate(self.data["works"]):
            a, b, c, d, e, f = w["v"]
            m = 1.2 if w["k"] in ("bridge", "rail") else .3
            if i in self.down or not (a - m < x < d + m and b - .5 < y < e + .6 and c - m < z < f + m):
                continue
            n = self.hurt_by[i] = self.hurt_by.get(i, 0) + 1
            if n >= w["hp"]:
                self.fall_l.append((self.t_now + .25, i, by))
            else:
                self.near({"t": "cr", "i": i, "k": round(n / w["hp"], 2)}, x, z)

    def heap(self, w):
        """Gravats laissés au sol : gradins assez bas pour être escaladés."""
        if w["k"] in ("bridge", "rail"):
            return []
        a, _, c, d, e, f = w["v"]
        x, z, y = (a + d) / 2, (c + f) / 2, max(self.world.relief.h(p, q) for p in (a, (a + d) / 2, d) for q in (c, (c + f) / 2, f))
        n = 2 if e - y < 12 else 4
        return [[round(x, 2), round(z, 2), round(y - 1, 2), round(y + .38 * (i + 1), 2), round((d - a) / 2 * (.86 - i * .19), 2), round((f - c) / 2 * (.86 - i * .19), 2)] for i in range(n)]

    def collapse(self, i, by, t):
        works = self.data["works"]
        w = works[i]
        if i in self.down:
            return
        h = self.down[i] = self.heap(w)
        world, (a, b, c, d, e, f) = self.world, w["v"]
        world.fell(range(*w["b"]), h)
        self.cast({"t": "cl", "i": i, "h": h, "by": by.id})
        inside = lambda x, y, z, m=.4: a - m < x < d + m and c - m < z < f + m and b - .5 < y < e + .9
        base = max((q[3] for q in h), default=None)
        # points de passage perdus
        low = (base if base is not None else -99) + 1.0
        for gx in range(math.floor(a / 4), math.floor(d / 4) + 1):
            for gz in range(math.floor(c / 4), math.floor(f / 4) + 1):
                if (gx, gz) in world.cells:
                    world.cells[(gx, gz)] = [n for n in world.cells[(gx, gz)] if not (inside(*world.nodes[n], 0) and world.nodes[n][1] > low)]
        # butin : ce qui est par terre tombe, les coffres sont perdus
        for it in [q for q in self.items.values() if inside(q["x"], q["y"], q["z"])]:
            y = world.ground(it["x"], it["z"], it["y"] + .6)
            if y < it["y"] - .3 and y > self.data["water"]:
                self.take(it["i"])
                self.drop(it["w"], it["n"], it["q"], it["x"], y, it["z"])
        for k, q in enumerate(self.data["loot"]):
            if q[3] and k not in self.opened and inside(*q[:3]):
                self.opened.add(k)
        for l in (self.traps, self.bombs):
            for n in [n for n, q in l.items() if inside(*q["p"])]:
                del l[n]
        for v in list(self.cars.values()):
            if inside(v.x, v.y, v.z):
                self.dent(v, by, 9999, "bomb")
        for p in list(self.players.values()):
            if p.alive and not p.air and inside(p.x, p.y, p.z, .1):
                g = world.ground(p.x, p.z, p.y + .5)
                roof = p.y > e - 1.3 or w["k"] in ("bridge", "rail")
                if p.brain:
                    p.y, p.brain.path, p.brain.spot = max(g, self.data["water"] - 1), [], None
                p.peak = p.y
                self.damage(p, by, 30 if roof else 85, "fall_in")
                if self.state != "play":
                    return
        for j, q in enumerate(works):                        # ce qui s'y accrochait tombe aussi
            if i in q["ties"] and j not in self.down:
                self.fall_l.append((t + .5, j, by))
        for q0, q1, j in (self.rail.gaps if self.rail else ()):      # train : freinage d'urgence avant le trou
            if j == i:
                s = self.train_s(t)
                v = (s - self.train_s(t - .1)) * 10
                lo, hi = self.limits(s)
                if abs(v) > .5:
                    dist = (hi - s) if v > 0 else (s - lo)
                    if (self.leg[1] - s) * v > 0 and dist < abs(self.leg[1] - s):
                        self.depart(s + math.copysign(max(.5, min(dist, v * v / 9)), v), t, abs(v))
        for n, q in enumerate(self.posts):
            if q["n"] == w["n"]:
                q["dead"] = True

    # ---- tours de guet -----------------------------------------------------
    def tick_posts(self, t):
        for i, w in enumerate(self.posts):
            x, y, z = w["p"]
            if w.get("dead"):
                continue
            if t < w["till"]:
                if t >= w["ping"]:                           # vue : adversaires repérés à la ronde
                    w["ping"] = t + 3
                    l = [[round(p.x), round(p.z)] for p in self.players.values() if p.alive and p.team != w["own"] and not p.air and math.hypot(p.x - x, p.z - z) < 125]
                    for p in self.players.values():
                        if p.sock and p.team == w["own"]:
                            p.send({"t": "rv", "p": l})
                continue
            here = [p for p in self.players.values() if p.alive and p.sock and not p.air and abs(p.x - x) < 4.6 and abs(p.z - z) < 4.6 and -1 < p.y - y < 2.5]
            teams = {p.team for p in here}
            if len(teams) != 1:
                if w["k"]:
                    w["k"] = 0
                continue
            w["k"] = w["k"] + .2 if w["who"] in teams else .2
            w["who"] = next(iter(teams))
            for p in here:
                p.send({"t": "wc", "i": i, "k": round(min(1, w["k"] / HOLD), 2)})
            if w["k"] >= HOLD:
                w.update(own=w["who"], till=t + WATCH, k=0, ping=0)
                here[0].score += 50
                self.cast({"t": "wo", "i": i, "d": WATCH, "tm": w["own"], "id": here[0].id})

    # ---- brume -----------------------------------------------------------
    def mist(self, x, z):
        return any(((x - a) / c) ** 2 + ((z - b) / d) ** 2 < .8 for a, b, c, d, _ in self.data["fogs"])

    def tick_sites(self, t):
        self.t_now = t
        self.tick_train(t)
        if self.fall_l:
            now, self.fall_l = [q for q in self.fall_l if q[0] <= t], [q for q in self.fall_l if q[0] > t]
            for _, i, by in now:
                self.collapse(i, by, t)
        if self.tn % 6 == 0:
            self.tick_posts(t)


class Dot:
    def __init__(self, x, z):
        self.x, self.z = x, z
