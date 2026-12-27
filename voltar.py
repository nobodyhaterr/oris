"""VOLTAR, gardien de l'orage : le boss du sommet de la Tour ORIS.

Il flotte au-dessus de sa terrasse, vise au javelot de foudre, fait tomber des éclairs annoncés par des cercles au sol
et frappe le sol quand on s'approche. Toutes ses attaques sont annoncées, donc toutes s'évitent.
"""
import math
import random

BOSS = -7                   # numéro et équipe du boss
LIFE = (1000, 1400, 1800)   # selon le niveau des bots
SCALE = 1.45


def wrap(a):
    return (a + math.pi) % math.tau - math.pi


class Voltar:
    tall, sock, brain, alive, air, safe_until = 3.6, None, None, True, 0, 0

    def __init__(self, room, spot, diff, humans):
        self.id = self.team = BOSS
        self.room, self.w = room, room.world
        self.home = (spot[0] + 5.4, spot[1], spot[2])       # centre de la terrasse
        self.x, self.y, self.z = spot[0], spot[1] + .1, spot[2]
        self.yaw, self.fl = math.pi, 0
        self.hp = self.max = round(LIFE[diff] * (1 + .4 * min(4, max(0, humans - 1))))
        self.hist, self.damaged = [], {}
        self.foe, self.seen = None, -99
        self.st, self.st_at, self.next = 0, 0, 0             # 0 repos, 1 javelot, 2 éclairs, 3 frappe au sol
        self.aim, self.goal, self.goal_at = (0, 0, 0), None, 0
        self.strikes, self.look_at, self.hurt_at = [], 0, -99

    eye = property(lambda s: s.y + 2.4)

    def send(self, o):
        pass

    def msg(self):
        return [round(self.x, 2), round(self.y, 2), round(self.z, 2), round(self.yaw, 2), round(self.hp), self.st, *(round(c, 2) for c in self.aim)]

    def hit(self, o, d, lim):
        """Rayon contre la tête puis le corps."""
        for y, r, part in ((2.32, .3, "h"), (1.5, .62, "b"), (.75, .42, "l")):
            c = (self.x - o[0], self.y + y - o[1], self.z - o[2])
            b = sum(a * e for a, e in zip(c, d))
            if 0 < b < lim and sum(a * a for a in c) - b * b < r * r:
                return b, part
        return None

    def sees(self, p):
        return self.w.clear((self.x, self.y + 2.1, self.z), (p.x, p.eye, p.z), .3) or self.w.clear((self.x, self.y + 2.1, self.z), (p.x, p.y + .8, p.z), .3)

    def hurt(self, by, t):
        self.hurt_at = t
        if by and by.alive and (self.foe is None or random.random() < .3 or not self.foe.alive):
            self.foe, self.seen = by, t

    def pick(self, t):
        """Adversaire le plus proche sur la terrasse, ou celui qui tire de loin."""
        best, bs = None, 1e9
        for p in self.room.players.values():
            if not p.alive or p.air == 1:
                continue
            d = math.hypot(p.x - self.home[0], p.z - self.home[2])
            if d < 17 and p.y > self.home[1] - 1.5 and self.sees(p):
                s = d + (14 if p.brain else 0) - (4 if p is self.foe else 0)
                if s < bs:
                    best, bs = p, s
        if best:
            self.foe, self.seen = best, t
        elif self.foe and (not self.foe.alive or t - max(self.seen, self.hurt_at) > 9 or math.dist((self.foe.x, self.foe.z), (self.x, self.z)) > 170):
            self.foe = None
        elif self.foe and self.sees(self.foe):
            self.seen = t if t - self.hurt_at < 9 else self.seen

    def tick(self, t, dt):
        r = self.room
        for s in self.strikes[:]:
            if t >= s[3]:
                self.strikes.remove(s)
                r.near({"t": "vs", "p": [round(c, 2) for c in s[:3]]}, s[0], s[2])
                for p in list(r.players.values()):
                    if p.alive and p.air != 1 and math.hypot(p.x - s[0], p.z - s[2]) < 2.4 and -1 < p.y - s[1] < 3:
                        self.zap(p, 34)
        if t >= self.look_at:
            self.look_at = t + .25
            self.pick(t)
            if not self.foe and self.hp < self.max and t - self.hurt_at > 14:       # laissé tranquille, il se recharge
                self.hp = min(self.max, self.hp + self.max * .012)
        f = self.foe
        rage = self.hp < self.max * .5
        hx, hy, hz = self.home
        if f:
            self.yaw += max(-5 * dt, min(5 * dt, wrap(math.atan2(-(f.x - self.x), -(f.z - self.z)) - self.yaw)))
        else:
            self.yaw = wrap(self.yaw + .25 * dt)
        # déplacement : glisse d'un point à l'autre de la terrasse
        if self.st == 0 or self.st == 2:
            if self.goal is None or t >= self.goal_at:
                a = random.random() * math.tau
                self.goal = (hx + math.cos(a) * 6.4, hy + (random.uniform(.6, 2.6) if f else .1), hz + math.sin(a) * 5.2) if f else (hx - 5.4, hy + .1, hz)
                self.goal_at = t + random.uniform(1.6, 3)
            g = self.goal
            d = math.dist(g, (self.x, self.y, self.z))
            if d > .05:
                k = min(1, (7.5 if rage else 5.5 if f else 2.5) * dt / d)
                nx, nz = self.x + (g[0] - self.x) * k, self.z + (g[2] - self.z) * k
                if self.w.blocked(nx, nz, self.y + .3, .6, 2.4):
                    self.goal_at = 0
                    self.y = min(hy + 3, self.y + 3 * dt)
                else:
                    self.x, self.z = nx, nz
                self.y += (g[1] - self.y) * k
        # attaques
        if self.st == 0 and f and t >= self.next and t - self.seen < 1.2:
            d = math.hypot(f.x - self.x, f.z - self.z)
            near = d < 5.5 and abs(f.y - hy) < 3
            self.st = 3 if near and random.random() < .75 else 2 if f.y > hy - 1.5 and random.random() < (.55 if rage else .4) else 1
            self.st_at = t
            if self.st == 2:
                n = 5 if rage else 3
                l = [(f.x, f.z)] + [(f.x + math.cos(a) * q, f.z + math.sin(a) * q) for a, q in ((random.random() * math.tau, random.uniform(2.5, 6.5)) for _ in range(n - 1))]
                for i, (x, z) in enumerate(l):
                    y = self.w.ground(x, z, f.y + 1.2)
                    if abs(y - f.y) < 2.5:
                        self.strikes.append((x, y, z, t + 1.15 + i * .12))
                r.near({"t": "vc", "l": [[round(x, 2), round(y, 2), round(z, 2), round(at - t, 2)] for x, y, z, at in self.strikes]}, self.x, self.z)
        k = t - self.st_at
        if self.st == 1:
            if f and k < .62:
                self.aim = (f.x, f.y + 1.1, f.z)
            if k >= .85:
                self.javelin(f)
                self.rest(t, 1.0 if rage else 1.7)
        elif self.st == 2 and k > .9:
            self.rest(t, 1.1 if rage else 1.9)
        elif self.st == 3:
            self.y += (hy + (1.6 if k < .5 else 0) - self.y) * min(1, dt * (5 if k < .5 else 26))
            if k >= .72:
                r.near({"t": "vw", "p": [round(self.x, 2), round(hy, 2), round(self.z, 2)]}, self.x, self.z)
                for p in list(r.players.values()):
                    d = math.hypot(p.x - self.x, p.z - self.z)
                    if p.alive and p.air != 1 and d < 6.6 and -.6 < p.y - hy < .75:          # un saut au bon moment suffit à l'éviter
                        q = 9 / max(d, .6)
                        p.send({"t": "pu", "v": [round((p.x - self.x) * q, 1), 5, round((p.z - self.z) * q, 1)]})
                        self.zap(p, 30)
                self.rest(t, 1.2 if rage else 2)
        self.hist.append((t, self.x, self.y, self.z))
        if len(self.hist) > 24:
            self.hist.pop(0)

    def rest(self, t, d):
        self.st, self.next, self.goal_at = 0, t + d * random.uniform(.85, 1.2), 0

    def javelin(self, f):
        o = (self.x, self.y + 2, self.z)
        d = [a - b for a, b in zip(self.aim, o)]
        L = math.sqrt(sum(c * c for c in d)) or 1
        d = [c / L for c in d]
        far = min(self.w.ray(*o, *d, 190), 190)
        hit = None
        for p in self.room.players.values():
            if p.alive and p.air != 1:
                c = (p.x - o[0], p.y + 1 - o[1], p.z - o[2])
                b = sum(x * y for x, y in zip(c, d))
                e = [x - y * b for x, y in zip(c, d)]
                if 0 < b < far + .6 and math.hypot(e[0], e[2]) < .75 and abs(e[1]) < 1.1 and (hit is None or b < hit[1]):
                    hit = p, b
        if hit:
            far = hit[1]
        self.room.near({"t": "vj", "o": [round(c, 2) for c in o], "p": [round(a + b * far, 2) for a, b in zip(o, d)]}, self.x, self.z)
        if hit:
            self.zap(hit[0], 27)

    def zap(self, p, dmg):
        self.room.damage(p, p, dmg * (.35 if p.brain else 1), "volt")
