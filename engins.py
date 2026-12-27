"""Engins et équipement du Battle Royale : moto, buggy, planche volante, grappin, jetpack, pièges et bombes.

Le conducteur simule son engin chez lui ; le serveur contrôle la vitesse, transporte les passagers et décide des dégâts.
"""
import math
import random

from game import WEAPONS, now, num

JET = 256                   # drapeau « réacteurs allumés » dans l'état d'un joueur
# vitesse maximale (m/s), solidité, places (droite, hauteur, arrière), rayon
CARS = {
    "moto": {"max": 25, "hp": 320, "r": .8, "h": 1.2, "seats": ((0, .28, .12), (0, .36, .78))},
    "buggy": {"max": 22, "hp": 700, "r": 1.5, "h": 1.7, "seats": ((-.42, .06, .1), (.42, .06, .1), (-.42, .2, 1.05), (.42, .2, 1.05))},
    "planche": {"max": 17, "hp": 180, "r": .7, "h": .9, "seats": ((0, .16, 0),)},
}
GARAGE = (("moto", 9), ("buggy", 8), ("planche", 10))
BLAST = {"frag": (165, 7.5), "bomb": (240, 10), "car": (120, 7)}
FUSE = 5.0                  # secondes avant l'explosion d'une bombe
SNARE = 3.5                 # secondes d'immobilité dans un piège


class Car:
    sock, brain, alive, tall, safe_until, air = None, None, True, 3.2, 0, 0

    def __init__(self, i, k, x, y, z, yaw):
        self.i, self.k, self.id = i, k, -100 - i
        self.x, self.y, self.z, self.yaw, self.pt, self.rl, self.v = x, y, z, yaw, 0, 0, 0
        self.spec, self.hp = CARS[k], CARS[k]["hp"]
        self.riders = [None] * len(self.spec["seats"])
        self.at, self.hist, self.bumped = 0, [], {}

    team = property(lambda s: next((p.team for p in s.riders if p), -8))

    def seat(self, n):
        a, h, b = self.spec["seats"][n]
        s, c = math.sin(self.yaw), math.cos(self.yaw)
        return self.x + c * a + s * b, self.y + h, self.z - s * a + c * b

    def row(self):
        return [self.i, round(self.x, 2), round(self.y, 2), round(self.z, 2), round(self.yaw, 3), round(self.pt, 2), round(self.rl, 2), round(self.v, 1)]

    def msg(self):
        return [self.k, *self.row(), self.hp, [p.id if p else 0 for p in self.riders]]


class Gear:
    """Partie de la manche consacrée aux engins et aux objets spéciaux."""

    def gear_reset(self):
        self.cars, self.traps, self.bombs, self.gear_n = {}, {}, {}, 0

    def gear_msg(self, t):
        return {"vh": [c.msg() for c in self.cars.values()], "tr": [[n, *(round(c, 2) for c in q["p"]), q["by"].id] for n, q in self.traps.items()],
                "bm": [[n, *q["p"], *q["n"], round(q["at"] - t, 2)] for n, q in self.bombs.items()]}

    def garage(self):
        """Gare les engins au bord des routes et dans la campagne, jamais aux mêmes places."""
        w, d, used = self.world, self.data, []

        trees = [(p["x"], p["z"]) for p in d["props"] if p["k"] in ("tree", "pine", "palm", "burnt", "rock")]

        def free(x, z, r):
            y = w.relief.h(x, z)
            if any(abs(x - a) < 6 and abs(z - b) < 6 and math.hypot(x - a, z - b) < 6 for a, b in trees):
                return None                                 # pas d'engin coincé sous les branches
            if y < .05 or abs(w.ground(x, z, y + 3) - y) > .02 or w.blocked(x, z, y, r + .5, 2.2) or any(math.hypot(x - a, z - b) < 13 for a, b in used):
                return None
            if max(abs(w.relief.h(x + a, z + b) - y) for a, b in ((1.6, 0), (-1.6, 0), (0, 1.6), (0, -1.6))) > .5 or w.ray(x, y + .5, z, 0, 1, 0, 30) < 29:
                return None
            if any(math.hypot(x - l["x"], z - l["z"]) < l["r"] + 14 for l in (d["lava"],)):
                return None
            return y
        for k, n in GARAGE:
            for _ in range(n):
                for _ in range(60):
                    if k == "planche" or random.random() < .2:
                        x, _, z = w.nodes[w.random_node()]
                        yaw = random.random() * math.tau
                    else:
                        line, wide, _ = random.choice(d["roads"])
                        i = random.randrange(len(line) - 1)
                        (ax, az), (bx, bz), q = line[i], line[i + 1], random.random()
                        yaw = math.atan2(-(bx - ax), -(bz - az))
                        s = random.choice((-1, 1)) * (wide / 2 - .6)
                        x, z = ax + (bx - ax) * q + math.cos(yaw) * s, az + (bz - az) * q - math.sin(yaw) * s
                    y = free(x, z, CARS[k]["r"])
                    if y is not None:
                        used.append((x, z))
                        self.gear_n += 1
                        self.cars[self.gear_n] = Car(self.gear_n, k, x, y, z, yaw)
                        break

    # ---- monter, descendre, conduire -------------------------------------
    def crew(self, c):
        self.cast({"t": "ve", "i": c.i, "r": [p.id if p else 0 for p in c.riders]})

    def enter(self, p, i):
        c = self.cars.get(i)
        if not c or p.ride or math.dist((c.x, c.y, c.z), (p.x, p.y, p.z)) > 4 or any(q and q.team != p.team for q in c.riders):
            return
        n = next((n for n, q in enumerate(c.riders) if q is None), None)
        if n is None:
            return p.send({"t": "no", "s": "Plus de place"})
        c.riders[n] = p
        p.ride, p.using = (c, n), None
        self.carry(c)
        self.crew(c)

    def leave(self, p, dead=False):
        if not p.ride:
            return
        c, n = p.ride
        p.ride, c.riders[n] = None, None
        if n == 0:                                          # sans conducteur, l'engin se pose et s'arrête
            c.y, c.v, c.pt, c.rl = self.floor(c), 0, 0, 0
            self.cast({"t": "vp", "q": c.row()})
        self.crew(c)
        s, q = math.sin(c.yaw), math.cos(c.yaw)
        for a, b in ((-1.5, 0), (1.5, 0), (-1.8, 1), (1.8, 1), (0, 2.6), (0, -2.8), (0, 0)):
            x, z = c.x + q * a + s * b, c.z - s * a + q * b
            y = self.world.ground(x, z, c.y + 1.1)
            if abs(y - c.y) < 2.2 and not self.world.blocked(x, z, y, .35):
                break
        p.x, p.y, p.z, p.peak, p.moved = x, y, z, y, now()
        if not dead:
            p.send({"t": "vo", "x": round(x, 2), "y": round(y, 2), "z": round(z, 2)})

    def floor(self, c):
        g = self.world.ground(c.x, c.z, c.y + .8)
        return max(g, self.data["water"]) if c.k == "planche" else g

    def carry(self, c):
        t = now()
        for n, p in enumerate(c.riders):
            if p:
                p.x, p.y, p.z = c.seat(n)
                p.peak, p.moved = p.y, t

    def drive(self, p, m, t):
        """Position envoyée par le conducteur."""
        if not p.ride or p.ride[1]:
            return
        c = p.ride[0]
        x, y, z = num(m.get("x"), -self.bx, self.bx, c.x), num(m.get("y"), -30, self.by, c.y), num(m.get("z"), -self.bz, self.bz, c.z)
        gap = min(1.0, t - c.at) if c.at else 1.0
        d = math.hypot(x - c.x, z - c.z)
        if d > c.spec["max"] * 1.5 * gap + 2 or y - c.y > 16 * gap + 1.5 or self.world.blocked(x, z, y + .35, .22, .8):
            c.at = t
            return p.send({"t": "vt", "q": c.row()})
        c.v = num(m.get("v"), -10, c.spec["max"] * 1.4)
        c.x, c.y, c.z, c.at = x, y, z, t
        c.yaw, c.pt, c.rl = num(m.get("w"), -1e4, 1e4), num(m.get("p"), -1.5, 1.5), num(m.get("r"), -1.5, 1.5)
        self.carry(c)
        if abs(c.v) > 6 and d > .05:                        # renverse les adversaires
            s, q = -math.sin(c.yaw), -math.cos(c.yaw)
            for v in self.close(c, 4):
                if v.ride or v.team == p.team or t < c.bumped.get(v.id, 0) or abs(v.y - c.y) > 1.6:
                    continue
                f, g = (v.x - c.x) * s + (v.z - c.z) * q, (v.x - c.x) * -q + (v.z - c.z) * s
                if -.6 < f * (1 if c.v > 0 else -1) < c.spec["r"] + 1.1 and abs(g) < c.spec["r"] * .7 + .35:
                    c.bumped[v.id] = t + 1.2
                    v.send({"t": "pu", "v": [round(s * c.v * .6, 1), 4, round(q * c.v * .6, 1)]})
                    self.damage(v, p, min(110, (abs(c.v) - 4) * 6.5), "ride")

    def dent(self, c, by, dmg, w):
        """Dégâts sur un engin."""
        if not c.alive or self.state != "play":
            return
        c.hp -= round(dmg)
        if by.sock and c.team != by.team:
            by.send({"t": "hit", "id": c.id, "d": round(dmg), "h": 0, "k": 0})
        if c.hp > 0:
            return self.near({"t": "vh", "i": c.i, "h": c.hp}, c.x, c.z)
        c.alive = False
        del self.cars[c.i]
        for p in list(c.riders):
            if p:
                self.leave(p)
        self.cast({"t": "vx", "i": c.i})
        self.explode(c.x, c.y + .6, c.z, by, "car")

    # ---- objets ----------------------------------------------------------
    def held(self, p, w):
        """Objet tenu en main, s'il s'agit bien de celui-là."""
        s = p.inv[p.sel] if p.sel >= 0 else None
        return bool(s and s["w"] == w)

    def gadget(self, p, k, m, t):
        """Messages liés à l'équipement ; renvoie vrai si le message est traité."""
        if k == "vs":
            self.drive(p, m, t)
        elif k == "en":
            self.enter(p, m.get("i"))
        elif k == "ex":
            self.leave(p)
        elif k == "gr":                                     # grappin : le joueur est tiré vers le point visé
            q = [num(c, -300, 300) for c in m.get("p", [])[:3]]
            if len(q) == 3 and not p.ride and t > p.snare and self.held(p, "grap") and math.dist(q, (p.x, p.eye, p.z)) < 47 and self.world.clear((p.x, p.eye, p.z), q, 1.2):
                p.swing = t + 3
                self.near({"t": "gr", "id": p.id, "p": [round(c, 2) for c in q]}, p.x, p.z)
                self.use_up(p, p.sel)
        elif k == "pt":                                     # piège à ours
            q = [num(c, -300, 300) for c in m.get("p", [])[:3]]
            if len(q) == 3 and not p.ride and self.held(p, "trap") and math.dist(q, (p.x, p.y, p.z)) < 3.6 and abs(self.world.ground(q[0], q[2], q[1] + .4) - q[1]) < .3:
                self.gear_n += 1
                self.traps[self.gear_n] = {"p": q, "by": p, "team": p.team, "at": t + .8}
                self.cast({"t": "tr", "q": [self.gear_n, *(round(c, 2) for c in q), p.id]})
                self.use_up(p, p.sel)
        elif k == "pb":                                     # bombe à retardement
            q, n = [num(c, -300, 300) for c in m.get("p", [])[:3]], [num(c, -1, 1) for c in m.get("n", [])[:3]]
            if len(q) == 3 and len(n) == 3 and not p.ride and self.held(p, "bomb") and math.dist(q, (p.x, p.y + 1, p.z)) < 4:
                self.gear_n += 1
                self.bombs[self.gear_n] = {"p": [round(c, 2) for c in q], "n": [round(c, 2) for c in n], "by": p, "at": t + FUSE}
                self.near({"t": "bm", "q": [self.gear_n, *self.bombs[self.gear_n]["p"], *self.bombs[self.gear_n]["n"], FUSE]}, q[0], q[2])
                self.use_up(p, p.sel)
        else:
            return False
        return True

    def tick_gear(self, t):
        for n, b in list(self.bombs.items()):
            if t >= b["at"]:
                del self.bombs[n]
                self.near({"t": "bx", "n": n}, b["p"][0], b["p"][2])
                x, y, z = (a + c * .25 for a, c in zip(b["p"], b["n"]))
                self.explode(x, y, z, b["by"], "bomb")
                self.breach(x, y, z, b["by"])
        if self.tn % 3 == 0:
            for n, q in list(self.traps.items()):
                if t < q["at"]:
                    continue
                x, y, z = q["p"]
                for p in self.players.values():
                    if p.alive and not p.air and not p.ride and p.team != q["team"] and abs(p.x - x) < .62 and abs(p.z - z) < .62 and abs(p.y - y) < .5:
                        del self.traps[n]
                        p.snare = t + SNARE
                        self.near({"t": "tx", "n": n, "id": p.id, "d": SNARE}, x, z)
                        self.damage(p, q["by"], 22, "trap")
                        break
        for c in self.cars.values():
            if c.riders[0] or any(c.riders):
                self.carry(c)
                c.hist.append((t, c.x, c.y, c.z))
                if len(c.hist) > 24:
                    c.hist.pop(0)
            elif not c.hist or len(c.hist) > 1:
                c.hist = [(t, c.x, c.y, c.z)]

    def breach(self, x, y, z, by):
        """Une bombe a sauté ici : les constructions fragiles s'en mêlent (voir sites.py)."""
