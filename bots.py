"""Intelligence des bots : perception, visée imparfaite, couverts, objectifs."""
import json
import math
import os
import random

WEAPONS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "weapons.json"), encoding="utf-8"))
BOT_NAMES = ["Faucon", "Mistral", "Lynx", "Corsaire", "Vipère", "Granite", "Ombre", "Sirocco", "Titan", "Renard", "Cobalt", "Tonnerre",
             "Écho", "Loup", "Rafale", "Dague", "Orage", "Condor", "Silex", "Bison", "Nomade", "Phénix", "Glacier", "Mamba",
             "Basalte", "Comète", "Épervier", "Fjord", "Geai", "Hydre", "Iguane", "Jaguar", "Kestrel", "Lichen", "Météore", "Narval",
             "Onyx", "Puma", "Quartz", "Requin", "Saphir", "Tigre", "Utah", "Varan", "Wapiti", "Yéti", "Zéphyr", "Aigle",
             "Belette", "Cyclone", "Dragon", "Ébène", "Fauve", "Grizzli", "Harfang", "Isard", "Jade", "Koala", "Lave", "Marlin",
             "Neige", "Ocelot", "Pirate", "Python", "Roc", "Scorpion", "Tempête", "Usain", "Vautour", "Wagram", "Xénon", "Zibeline"]
CROUCH, SPRINT, ADS, RELOAD = 1, 2, 4, 32

# réaction (s), erreur de visée au départ puis stabilisée (rad), vitesse de rotation (rad/s), chance de viser la tête, portée de vue
LEVELS = [
    {"react": (.55, .95), "e0": .105, "e1": .036, "settle": 1.5, "turn": 4.0, "head": .05, "cover": .3, "nade": .15},
    {"react": (.34, .6), "e0": .075, "e1": .021, "settle": 1.0, "turn": 6.0, "head": .14, "cover": .6, "nade": .35},
    {"react": (.19, .34), "e0": .05, "e1": .011, "settle": .6, "turn": 9.0, "head": .28, "cover": .85, "nade": .55},
]


def wrap(a):
    return (a + math.pi) % (2 * math.pi) - math.pi


class Brain:
    sight = 999                  # portée de vue ; réduite sur la grande map

    def __init__(self, room, me, diff):
        self.room, self.me, self.lv = room, me, LEVELS[diff]
        self.spawned()

    def spawned(self):
        self.path, self.goal_at = [], 0
        self.target, self.visible, self.seen_at, self.last = None, False, 0, None
        self.react, self.sense_at, self.next_shot, self.burst = 0, random.random() * .2, 0, 0
        self.ex = self.ey = 0.0
        self.err_at = 0
        self.strafe, self.strafe_at, self.duck_until = 0, 0, 0
        self.head = False
        w = WEAPONS[self.me.lo["p"]]
        self.mag, self.reload_until = w["mag"], 0
        self.stuck, self.stuck_at = (self.me.x, self.me.z), 0
        self.look_yaw, self.look_at = self.me.yaw, 0
        self.nade_at = 0
        self.in_cover = False
        self.vy = 0

    @property
    def world(self):
        return self.room.world

    def hurt(self, by):
        if by is self.me or self.visible:
            return
        self.last = (by.x, by.y, by.z)
        self.target = self.target or by
        self.look_yaw = math.atan2(-(by.x - self.me.x), -(by.z - self.me.z))
        self.look_at = self.room_now + 1.2 if hasattr(self, "room_now") else 0

    # ---- perception ------------------------------------------------------
    def sees(self, q):
        me = self.me
        a = (me.x, me.eye, me.z)
        for h in (q.eye - .05, q.y + (.55 if q.fl & CROUCH else 1.0)):
            b = (q.x, h, q.z)
            if self.world.clear(a, b, .3) and not self.room.smoked(a, b):
                return True
        return False

    def sense(self, t):
        me, best, bd = self.me, None, 1e9
        for q in self.room.enemies(me):
            dx, dz = q.x - me.x, q.z - me.z
            d = math.hypot(dx, dz)
            if d > self.sight:
                continue
            loud = t - q.shot_at < .5 and not q.lo.get("sup") and d < 45
            off = abs(wrap(math.atan2(-dx, -dz) - me.yaw))
            if off > 1.15 and d > (3 if q.fl & CROUCH else 5.5):
                if loud and not self.target and random.random() < .3:
                    self.last = (q.x, q.y, q.z)
                    self.look_yaw, self.look_at = math.atan2(-dx, -dz), t + .8
                continue
            s = d * (1 if q is not self.target else .7)
            if s < bd and self.sees(q):
                best, bd = q, s
        if best:
            if best is not self.target or not self.visible:
                fresh = best is not self.target or t - self.seen_at > 1.5
                self.react = t + random.uniform(*self.lv["react"]) * (1 if fresh else .45)
                self.first = t
                self.head = random.random() < self.lv["head"]
                self.err_at = 0
            self.target, self.visible, self.seen_at = best, True, t
            self.last = (best.x, best.y, best.z)
        else:
            self.visible = False
            if self.target and (not self.target.alive or t - self.seen_at > 7):
                self.target = None

    # ---- déplacement -----------------------------------------------------
    def go(self, node):
        a = self.world.nearest(self.me.x, self.me.y, self.me.z)
        if a is None or node is None:
            return False
        p = (self.world.route if self.world.cn > 1 else self.world.path)(a, node)
        if p is None:
            return False
        if p:                       # ne coupe pas les angles de mur en rejoignant le chemin
            n = p[0]
            for k in (.25, .5, .75):
                x, z = self.me.x + (n[0] - self.me.x) * k, self.me.z + (n[2] - self.me.z) * k
                if self.world.blocked(x, z, self.me.y, .28):
                    p.insert(0, self.world.nodes[a])
                    break
        self.path = p
        return True

    def pick_goal(self, t):
        w, me, r = self.world, self.me, self.room
        self.goal_at = t + random.uniform(7, 13)
        if self.last and t - self.seen_at < 7 and random.random() < .75:
            n = w.nearest(*self.last)
            self.last = None
            if n is not None and self.go(n):
                return
        if r.mode == "dom":
            pts = [p for p in r.points if p["o"] != me.team] or r.points
            pts = sorted(pts, key=lambda p: math.hypot(p["x"] - me.x, p["z"] - me.z) + random.random() * 26)
            p = pts[0]
            for _ in range(6):
                n = w.nearest(p["x"] + random.uniform(-2.6, 2.6), p["y"], p["z"] + random.uniform(-2.6, 2.6))
                if n is not None and self.go(n):
                    return
        foes = r.enemies(me)
        if foes and random.random() < .55:          # vers une zone d'accrochage
            q = random.choice(foes)
            n = w.nearest(q.x + random.uniform(-9, 9), q.y, q.z + random.uniform(-9, 9))
            if n is not None and self.go(n):
                return
        for _ in range(4):
            if self.go(w.random_node()):
                return

    def find_cover(self, foe):
        w, me = self.world, self.me
        eye = (foe[0], foe[1] + 1.5, foe[2])
        best, bs = None, 1e9
        ix, iz = math.floor(me.x), math.floor(me.z)
        for _ in range(16):
            for i in w.cells.get((ix + random.randint(-7, 7), iz + random.randint(-7, 7)), ()):
                n = w.nodes[i]
                if i not in w.main or abs(n[1] - me.y) > 1.2:
                    continue
                if w.clear(eye, (n[0], n[1] + 1, n[2])):
                    continue
                s = math.hypot(n[0] - me.x, n[2] - me.z)
                if s < bs:
                    best, bs = i, s
        return best is not None and self.go(best)

    def can_stand(self, x, z):
        y = self.world.ground(x, z, self.me.y + .5)
        return abs(y - self.me.y) < .5 and not self.world.blocked(x, z, y, .34)

    def step(self, dx, dz):
        me = self.me
        x, z = me.x + dx, me.z + dz
        if self.can_stand(x, z):
            me.x, me.z = x, z
            return True
        return False

    def follow(self, speed, dt):
        me = self.me
        left = speed * dt
        while self.path and left > 0:
            n = self.path[0]
            dx, dz = n[0] - me.x, n[2] - me.z
            d = math.hypot(dx, dz)
            if d <= max(left, .12):
                me.x, me.z = n[0], n[2]
                left -= d
                self.path.pop(0)
                continue
            me.x += dx / d * left
            me.z += dz / d * left
            left = 0

    # ---- tir -------------------------------------------------------------
    def shoot(self, t):
        me, w = self.me, WEAPONS[self.me.cur]
        ox, oy, oz = me.x, me.eye, me.z
        spread = math.radians(w["ads"] + (.35 if me.fl & ADS else w["hip"] * .7))
        ends, hits = [], []
        foes = self.room.enemies(me)
        for _ in range(w["pellets"]):
            a, s = random.random() * 6.283, spread * math.sqrt(random.random())
            yaw, pit = me.yaw + math.cos(a) * s, me.pitch + math.sin(a) * s
            c = math.cos(pit)
            d = (-math.sin(yaw) * c, math.sin(pit), -math.cos(yaw) * c)
            lim = self.world.ray(ox, oy, oz, *d, 120)
            hit = None
            for q in foes:
                h = self.hit_player(q, (ox, oy, oz), d, lim)
                if h:
                    lim, hit = h[0], (q, h[1])
            if hit:
                hits.append(hit)
            ends.append([round(ox + d[0] * lim, 2), round(oy + d[1] * lim, 2), round(oz + d[2] * lim, 2)])
        self.room.fire(me, me.cur, ends, hits)

    @staticmethod
    def hit_player(q, o, d, lim):
        top = q.eye
        # tête : sphère
        c = (q.x - o[0], top + .02 - o[1], q.z - o[2])
        b = c[0] * d[0] + c[1] * d[1] + c[2] * d[2]
        if 0 < b < lim and c[0] ** 2 + c[1] ** 2 + c[2] ** 2 - b * b < .0196:
            return b, "h"
        # corps : cylindre vertical
        a = d[0] ** 2 + d[2] ** 2
        if a < 1e-9:
            return None
        k = c[0] * d[0] + c[2] * d[2]
        r = .25
        disc = k * k - a * (c[0] ** 2 + c[2] ** 2 - r * r)
        if disc < 0:
            return None
        t = (k - math.sqrt(disc)) / a
        y = o[1] + d[1] * t
        if 0 < t < lim and q.y < y < top - .12:
            return t, "l" if y < q.y + (top - q.y) * .48 else "b"
        return None

    # ---- décision --------------------------------------------------------
    def tick(self, t, dt):
        me, lv, w = self.me, self.lv, WEAPONS[self.me.cur]
        self.room_now = t
        if t >= self.sense_at:
            self.sense_at = t + random.uniform(.12, .2)
            self.sense(t)
        q = self.target
        fight = self.visible and q and q.alive
        reloading = t < self.reload_until
        fl = 0
        if self.mag <= 0 and not reloading:
            self.reload_until = t + w["reloadEmpty"] * (w["mag"] * .7 if w.get("shell") else 1)
            self.mag = w["mag"]
            reloading = True
            self.room.near({"t": "rl", "id": me.id}, me.x, me.z)
            if fight and random.random() < lv["cover"] and self.find_cover((q.x, q.y, q.z)):
                self.in_cover = True

        # vers où regarder
        if fight:
            d = math.dist((me.x, me.eye, me.z), (q.x, q.y + 1, q.z))
            aim = q.eye if self.head else q.y + (.62 if q.fl & CROUCH else 1.12)
            wy = math.atan2(-(q.x - me.x), -(q.z - me.z))
            wp = math.atan2(aim - me.eye, max(.1, math.hypot(q.x - me.x, q.z - me.z)))
            if t >= self.err_at:
                self.err_at = t + random.uniform(.18, .34)
                k = min(1, (t - getattr(self, "first", t)) / lv["settle"])
                e = lv["e0"] * (1 - k) + lv["e1"] * k
                if q.fl & SPRINT:
                    e *= 1.35
                self.ex, self.ey = random.gauss(0, e), random.gauss(0, e * .7)
            wy += self.ex
            wp += self.ey
        else:
            wp = 0
            if t < self.look_at:
                wy = self.look_yaw
            elif self.path:
                n = self.path[min(len(self.path) - 1, 3)]
                wy = math.atan2(-(n[0] - me.x), -(n[2] - me.z)) if math.hypot(n[0] - me.x, n[2] - me.z) > .3 else me.yaw
                wp = math.atan2((n[1] - me.y) * .7, 3)
            else:
                if t > getattr(self, "scan_at", 0):
                    self.scan_at = t + random.uniform(1, 2.4)
                    self.look_yaw = me.yaw + random.uniform(-1.6, 1.6)
                wy = self.look_yaw
        dy, dp = wrap(wy - me.yaw), wp - me.pitch
        mx = lv["turn"] * dt
        me.yaw += max(-mx, min(mx, dy * min(1, 11 * dt)  if abs(dy) < .5 else dy))
        me.pitch += max(-mx, min(mx, dp * min(1, 11 * dt)))

        # déplacement
        if fight:
            fl |= ADS if d > 6 and w["cls"] != "Fusil à pompe" else 0
            if self.in_cover and self.path and (reloading or me.hp < 45):
                self.follow(5.2, dt)
                fl = SPRINT
            else:
                self.in_cover = False
                if me.hp < 38 and random.random() < lv["cover"] * dt * 2.5 and self.find_cover((q.x, q.y, q.z)):
                    self.in_cover = True
                if t >= self.strafe_at:
                    self.strafe_at = t + random.uniform(.5, 1.5)
                    self.strafe = random.choice((-1, -1, 0, 1, 1))
                    if d > 14 and random.random() < .3:
                        self.duck_until = t + random.uniform(.8, 2)
                sp = (1.2 if t < self.duck_until else 2.5) * dt
                rx, rz = math.cos(me.yaw), -math.sin(me.yaw)
                if self.strafe and not self.step(rx * self.strafe * sp, rz * self.strafe * sp):
                    self.strafe = -self.strafe
                want = 7 if w["cls"] == "Fusil à pompe" else 0
                if (want and d > want) or d > 34 and w["cls"] == "Pistolet-mitrailleur":
                    self.step(-math.sin(me.yaw) * sp * 1.4, -math.cos(me.yaw) * sp * 1.4)
                if self.path and not self.in_cover:
                    self.path = []
                    self.goal_at = t + .6
            if t < self.duck_until and not self.in_cover:
                fl |= CROUCH
            off = abs(wrap(wy - me.yaw)) + abs(wp - me.pitch)
            if t >= self.react and not reloading and t >= self.next_shot and off < .1 and not fl & SPRINT:
                self.shoot(t)
                self.mag -= 1
                self.burst -= 1
                self.next_shot = t + 60 / w["rpm"] * (1 if w["auto"] else random.uniform(1.05, 1.5))
                if self.burst <= 0:
                    self.burst = random.randint(3, 7) if d > 14 else random.randint(7, 14)
                    self.next_shot += random.uniform(.12, .42) if w["auto"] else 0
        else:
            capturing = self.room.mode == "dom" and any(
                p["o"] != me.team and math.hypot(p["x"] - me.x, p["z"] - me.z) < 3.4 for p in self.room.points)
            if capturing and not self.path:
                self.goal_at = max(self.goal_at, t + .5)
                fl |= CROUCH
            if (not self.path and t >= self.goal_at - 5 and not capturing) or t >= self.goal_at:
                self.pick_goal(t)
            hunting = self.last or (q and t - self.seen_at < 4)
            sp = 3.4 if hunting or reloading else 5.6
            if self.path:
                self.follow(sp, dt)
                if sp > 5:
                    fl |= SPRINT
            # grenade sur la dernière position connue
            if q and self.last and me.nades > 0 and t > self.nade_at and 9 < math.dist((me.x, me.z), (self.last[0], self.last[2])) < 26:
                self.nade_at = t + 6
                if random.random() < lv["nade"]:
                    self.lob(self.last)
            if self.mag < w["mag"] * .4 and not reloading and not hunting:
                self.mag = 0
        # blocage éventuel
        if t >= self.stuck_at:
            if self.path and math.hypot(me.x - self.stuck[0], me.z - self.stuck[1]) < .3 and not fight:
                self.path, self.goal_at = [], 0
            self.stuck, self.stuck_at = (me.x, me.z), t + 1.5
        self.settle(dt)
        if reloading:
            fl |= RELOAD
        me.fl = fl

    def settle(self, dt, others=None):
        """Évite de se superposer aux autres, puis suit le sol."""
        me = self.me
        for o in self.room.players.values() if others is None else others:
            if o is not me and o.alive:
                dx, dz = me.x - o.x, me.z - o.z
                s = dx * dx + dz * dz
                if 1e-6 < s < .5 and abs(o.y - me.y) < 1:
                    k = 1.4 * dt / math.sqrt(s)
                    self.step(dx * k, dz * k)
        gy = self.world.ground(me.x, me.z, me.y + .5, .1)
        if gy >= me.y - .5:
            self.vy = 0
            me.y += (gy - me.y) * min(1, 16 * dt)
        else:
            self.vy -= 15 * dt
            me.y = max(gy, me.y + self.vy * dt)

    def lob(self, to):
        me = self.me
        o = (me.x, me.eye, me.z)
        dx, dz = to[0] - o[0], to[2] - o[2]
        d = math.hypot(dx, dz)
        g, el = 13, math.radians(38)
        v2 = g * d * d / (2 * math.cos(el) ** 2 * max(.5, d * math.tan(el) + o[1] - to[1]))
        v = math.sqrt(v2)
        if v > 21 or not self.world.clear(o, (o[0] + dx / d * 3, o[1] + 2.2, o[2] + dz / d * 3)):
            return
        me.nades -= 1
        self.room.throw(me, me.lo["g"], o, (dx / d * math.cos(el) * v, math.sin(el) * v, dz / d * math.cos(el) * v))
        self.room.near({"t": "gt", "id": me.id}, me.x, me.z)
