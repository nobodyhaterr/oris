"""Battle Royale : bus, parachute, butin, inventaire, zone d'orage et bots chasseurs."""
import json
import math
import os
import random

from bots import CROUCH, LEVELS, SPRINT, Brain, wrap
from game import AIR, MAX_PLAYERS, WEAPONS, Player, Room, Socket, bot_card, now, num
from engins import BLAST, JET, Car, Gear
from sites import Sites
from voltar import BOSS, Voltar

WAIT = int(os.environ.get("ORIS_WAIT", 16))                             # secondes sur la place avant le décollage
HIGH = 150                            # altitude du bus
SLOTS = 5
BOOST = (1, 1.06, 1.13, 1.22)         # dégâts selon la qualité de l'arme
NONE = {"p": "knife", "po": "iron", "s": "knife", "so": "iron", "g": "frag", "sup": 0, "fin": 0}
AMMO = {"l": (36, 270), "m": (30, 240), "c": (8, 48), "p": (8, 40), "f": (6, 24), "o": (2, 10)}      # par lot, maximum
STACK = {"ban": 5, "kit": 2, "frag": 4, "smoke": 4, "trap": 3, "bomb": 3, "grap": 10}
HEAL = {"ban": (2.6, 25), "kit": (5.5, 100)}                                                        # durée, vie rendue
# poids d'apparition des armes : au sol, dans un coffre, dans un coffre rare
GUNS = {"glock": (9, 2, 0), "m1911": (9, 3, 0), "deagle": (4, 4, 2), "mp5": (10, 8, 3), "m870": (8, 6, 2), "benelli": (4, 6, 6), "ak47": (7, 9, 6), "m4": (7, 9, 6),
        "scar": (3, 7, 9), "m249": (1, 3, 6), "m24": (3, 5, 6), "svd": (2, 5, 7), "bow": (4, 4, 2), "gl": (0, 1, 6), "therm": (0, 1, 8)}
# étapes de l'orage : attente, fermeture (s), rayon final (m), dégâts par seconde
STAGES = ((70, 45, 150, 1), (45, 40, 95, 2), (40, 35, 56, 4), (30, 30, 30, 7), (25, 25, 13, 11), (15, 25, 0, 16))
SIGHT = (62, 80, 100)
PACE = ((0, 1), (50, .97), (110, .72), (190, .48), (270, .3), (350, .17), (430, .08), (500, .02), (999, 0))      # part de joueurs encore en vie, visée au fil du temps


def seg(x, z, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    k = max(0, min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz or 1)))
    return math.hypot(x - a[0] - dx * k, z - a[1] - dz * k)


def pack(it):
    return [it["i"], it["w"], it["n"], it.get("q", 0), round(it["x"], 2), round(it["y"], 2), round(it["z"], 2)]


def optic(w, q):
    l = WEAPONS[w]["optics"]
    return l[0] if l[0] in ("scope", "thermal") or q == 0 else l[min(len(l) - 1, q)]


class Hunter(Brain):
    """Bot du Battle Royale : saute du bus, fouille, s'arme, suit la zone et chasse."""

    def __init__(self, room, me, diff):
        self.sight = SIGHT[diff]
        self.lod, self.lod_at, self.land = 2, 0, 0
        super().__init__(room, me, diff)

    def spawned(self):
        super().spawned()
        self.spot, self.busy, self.done, self.drop, self.first = None, 0, set(), None, 0
        self.heal_at, self.lead = 0, None
        self.mean = random.random() < .12                   # frappe au couteau sans avoir été attaqué

    def go(self, node):
        """Comme les autres bots, mais s'arrête avant un pont coupé ou un étage effondré."""
        if not super().go(node):
            return False
        for i in self.room.down:
            a, b, c, d, e, f = self.room.data["works"][i]["v"]
            k = next((k for k, (x, y, z) in enumerate(self.path) if a < x < d and c < z < f and y < e + 1 and abs(self.world.ground(x, z, y + .5) - y) > .9), None)
            if k is not None:
                self.path = self.path[:k]
        return bool(self.path)

    # ---- saut ------------------------------------------------------------
    def plan(self):
        """Choisit où atterrir : un butin à ciel ouvert, à portée de la ligne du bus."""
        r, w = self.room, self.world
        a, b = r.bus["a"], r.bus["b"]
        mate = next((q for q in r.players.values() if q.team == self.me.team and q is not self.me and (q.sock or q.id < self.me.id)), None)
        self.lead = mate
        if mate and mate.brain and mate.brain.drop:
            x, _, z = w.nodes[mate.brain.drop[1]]
        else:
            x, z = 0, 0
            for _ in range(12):
                q = random.choice(r.data["loot"])
                x, z = q[0], q[2]
                if seg(x, z, a, b) < 105 and r.crowd.get((x // 40, z // 40), 0) < 3:
                    break
            r.crowd[(x // 40, z // 40)] = r.crowd.get((x // 40, z // 40), 0) + 1
        n = self.open_node(x, z)
        dx, dz = b[0] - a[0], b[1] - a[1]
        p = w.nodes[n]
        k = ((p[0] - a[0]) * dx + (p[2] - a[1]) * dz) / (dx * dx + dz * dz)
        k = max(.1, min(.94, k + random.uniform(-.1, .06)))
        self.drop = [r.bus["at"] + k * r.bus["dur"], n, None]
        if mate and mate.sock:
            self.drop = [9e9, None, None]                   # coéquipier d'un joueur : saute avec lui

    def open_node(self, x, z):
        w = self.world
        ix, iz = math.floor(x / 4), math.floor(z / 4)
        for r in range(0, 14):
            l = [i for a in range(-r, r + 1) for b in range(-r, r + 1) if max(abs(a), abs(b)) == r for i in w.cells.get((ix + a, iz + b), ()) if w.sky[i] and w.nodes[i][1] > -.5]
            if l:
                return random.choice(l)
        return w.random_node()

    def fly(self, t, dt):
        me, r, d = self.me, self.room, self.drop
        if me.air == 1:
            m = self.lead
            if m and m.sock and m.air != 1 and d[1] is None:
                d[0] = min(d[0], t + random.uniform(.3, 1.2))
            if t < d[0] and r.bus:
                return
            me.air = 2
            d[2] = (t, me.x, me.y, me.z)
        if d[1] is None:                                    # suit son chef d'équipe jusqu'au sol
            m = self.lead
            if m.alive and m.air > 1 and m.y - r.world.ground(m.x, m.z, m.y) > 30:
                k = min(1, dt * 1.5)
                me.x += (m.x + 6 - me.x) * k
                me.z += (m.z + 5 - me.z) * k
                me.y = max(m.y + 3, me.y - 24 * dt)
                me.fl = AIR
                return
            d[1], d[2] = self.open_node(m.x, m.z), (t, me.x, me.y, me.z)
        t0, x0, y0, z0 = d[2]
        x1, y1, z1 = self.world.nodes[d[1]]
        fall = max(0, (y0 - y1 - 36) / 24)
        T = fall + 36 / 6.4
        k = min(1, (t - t0) / T)
        s = min(1, k / .86)
        s = s * s * (3 - 2 * s) * .35 + s * .65
        me.x, me.z = x0 + (x1 - x0) * s, z0 + (z1 - z0) * s
        me.y = y0 - 24 * (t - t0) if t - t0 < fall else max(y1, y1 + 36 - (t - t0 - fall) * 6.4)
        me.air = 2 if t - t0 < fall else 3
        me.yaw, me.pitch, me.fl = math.atan2(-(x1 - x0), -(z1 - z0)), -.3, AIR
        if k >= 1:
            me.air, me.fl, me.y, self.land = 0, 0, y1, t
            self.stuck, self.stuck_at, self.goal_at = (me.x, me.z), t + 2, 0

    # ---- butin -----------------------------------------------------------
    def guns(self):
        return [s for s in self.me.inv if s and s["w"] in WEAPONS]

    def arm(self):
        """Prend en main sa meilleure arme."""
        me, best, bs = self.me, None, -1
        for i, s in enumerate(me.inv):
            if s and s["w"] in WEAPONS and not WEAPONS[s["w"]].get("proj"):
                w = WEAPONS[s["w"]]
                v = {"Fusil d'assaut": 5, "Mitrailleuse légère": 4.6, "Pistolet-mitrailleur": 4, "Fusil de précision": 4, "Fusil à pompe": 3}.get(w["cls"], 1) + s["q"] * .6
                if v > bs:
                    best, bs = i, v
        if best is not None and best != me.sel:
            me.sel = best
            s = me.inv[best]
            me.cur, me.boost = s["w"], BOOST[s["q"]]
            self.mag, self.reload_until = WEAPONS[me.cur]["mag"], 0

    def loot(self, t):
        """Arrivé sur un butin : ouvre le coffre, puis ramasse ce qui est utile."""
        r, me = self.room, self.me
        if self.busy and t < self.busy:
            return True
        k = self.spot
        if k >= 0 and r.data["loot"][k][3] and k not in r.opened:
            if not self.busy:
                self.busy = t + 1.1
                return True
            r.open(k, me)
        self.busy = 0
        if k >= 0:
            self.done.add(k)
        self.spot = None
        for it in r.around(me.x, me.y, me.z, 2.6):
            w = it["w"]
            if w in WEAPONS:
                g = self.guns()
                if WEAPONS[w].get("proj") or len(g) >= 2 and it["q"] <= min(s["q"] for s in g):
                    continue
                if len(g) >= 2:
                    me.sel = me.inv.index(min(g, key=lambda s: s["q"]))
            elif w[:2] != "a_" and w not in ("ban", "kit", "frag"):
                continue
            r.pick(me, it["i"])
        self.arm()
        self.goal_at = t + random.uniform(.3, 1)
        return True

    def pick_goal(self, t):
        w, me, r = self.world, self.me, self.room
        self.goal_at, self.spot = t + random.uniform(9, 15), None
        z = r.zone
        if z:                                               # rejoint la prochaine zone à temps
            nx, nz, nr = z["b"]
            d = math.hypot(me.x - nx, me.z - nz) - nr
            if d > -3 and (z["s"] - t < d / 4.2 + 14 or r.outside(me)):
                a = math.atan2(me.x - nx, me.z - nz) + random.uniform(-.5, .5)
                q = max(0, nr * random.uniform(.3, .8))
                n = w.nearest(nx + math.sin(a) * q, me.y, nz + math.cos(a) * q)
                if n is not None and self.go(n):
                    self.goal_at = t + 20
                    return
        if self.lead and self.lead.alive and math.hypot(self.lead.x - me.x, self.lead.z - me.z) > 24:
            n = w.nearest(self.lead.x + random.uniform(-7, 7), self.lead.y, self.lead.z + random.uniform(-7, 7))
            if n is not None and self.go(n):
                return
        g = self.guns()
        if self.last and g and t - self.seen_at < 9 and random.random() < .7:
            n = w.nearest(*self.last)
            self.last = None
            if n is not None and self.go(n):
                return
        if len(g) < 2 or random.random() < .45:
            best, bs = None, 60 if g else 160
            for k, q in enumerate(r.data["loot"]):
                if k in self.done or w.spots[k] < 0 or r.boss and q[1] > r.boss.home[1] - 2 or (k in r.opened if q[3] else k not in r.ground):
                    continue
                d = math.hypot(q[0] - me.x, q[2] - me.z) + 3 * abs(q[1] - me.y) + random.random() * 9 - 5 * (q[3] in (1, 3))
                if d < bs and not (z and math.hypot(q[0] - z["b"][0], q[2] - z["b"][1]) > z["b"][2] + 25):
                    best, bs = k, d
            if best is not None and self.go(w.spots[best]):
                self.spot, self.goal_at = best, t + 25
                return
        if g and r.hot and random.random() < .5:            # attiré par un combat entendu
            x, y, zz, at = random.choice(r.hot)
            if t - at < 12 and math.hypot(x - me.x, zz - me.z) < 120:
                n = w.nearest(x + random.uniform(-14, 14), y, zz + random.uniform(-14, 14))
                if n is not None and self.go(n):
                    return
        for _ in range(5):
            a, d = random.random() * 6.283, random.uniform(25, 70)
            x, zz = me.x + math.sin(a) * d, me.z + math.cos(a) * d
            if z and math.hypot(x - z["b"][0], zz - z["b"][1]) > max(4, z["b"][2] * .85):
                x, zz = z["b"][0] + random.uniform(-.7, .7) * z["b"][2], z["b"][1] + random.uniform(-.7, .7) * z["b"][2]
            n = w.nearest(x, me.y, zz)
            if n is not None and self.go(n):
                return

    def find_cover(self, foe):
        w, me = self.world, self.me
        eye, best, bs = (foe[0], foe[1] + 1.5, foe[2]), None, 1e9
        ix, iz = math.floor(me.x / 4), math.floor(me.z / 4)
        for _ in range(7):
            for i in w.cells.get((ix + random.randint(-2, 2), iz + random.randint(-2, 2)), ())[:4]:
                n = w.nodes[i]
                s = math.hypot(n[0] - me.x, n[2] - me.z)
                if s < bs and abs(n[1] - me.y) < 1.6 and not w.clear(eye, (n[0], n[1] + 1, n[2])):
                    best, bs = i, s
        return best is not None and self.go(best)

    def follow(self, speed, dt):
        """Suit le réseau en ligne droite ; la hauteur vient des points de passage."""
        me = self.me
        left = speed * dt * (.55 if me.y < -.9 else 1)
        while self.path and left > 0:
            n = self.path[0]
            dx, dz = n[0] - me.x, n[2] - me.z
            d = math.hypot(dx, dz)
            if d <= max(left, .12):
                me.x, me.y, me.z = n
                left -= d
                self.path.pop(0)
                continue
            k = left / d
            me.x, me.y, me.z, left = me.x + dx * k, me.y + (n[1] - me.y) * k, me.z + dz * k, 0

    def settle(self, dt, others=None):
        if self.lod < 2 and not self.path:
            super().settle(dt, self.room.close(self.me, 3) if self.lod == 0 else ())
        elif self.lod == 0:
            y, me = self.me.y, self.me
            super().settle(dt, self.room.close(me, 3))      # sur un chemin : le vrai sol, sauf s'il se dérobe
            if abs(me.y - y) > .5:
                me.y = y

    # ---- décision --------------------------------------------------------
    def tick(self, t, dt):
        me, r = self.me, self.room
        if me.air:
            return self.fly(t, dt)
        # à peine posé, un bot pense surtout à fouiller : il ne remarque que les adversaires proches
        self.sight = SIGHT[r.diff] * min(1, .3 + (t - self.land) / 190)
        if t < me.snare:
            me.fl = CROUCH
            return
        if self.spot is not None and not self.path and not self.visible:
            me.fl = CROUCH
            if self.loot(t):
                if t >= self.sense_at:
                    self.sense_at = t + .3
                    self.sense(t)
                return
        if me.hp < 65 and not self.visible and t - me.hurt_at > 2.5 and t > self.heal_at:
            k = next((i for i, s in enumerate(me.inv) if s and s["w"] in HEAL), None)
            self.heal_at = t + (3 if k is not None else 6)
            if k is not None:
                me.hp = min(100, me.hp + HEAL[me.inv[k]["w"]][1])
                r.use_up(me, k)
        if me.cur == "knife":
            return self.bare(t, dt)
        if self.lod == 2 and self.visible and self.target and self.target.brain:
            return self.duel(t, dt)
        due = t >= self.sense_at
        super().tick(t, dt)
        if due and self.lod == 2:                           # loin de tout joueur : observe moins souvent
            self.sense_at = t + .8

    def bare(self, t, dt):
        """Sans arme : fouille, évite le combat, ne mord que de très près."""
        me = self.me
        if t >= self.sense_at:
            self.sense_at = t + .3
            self.sense(t)
        q = self.target if self.visible else None
        if q and q.alive:
            d = math.hypot(q.x - me.x, q.z - me.z)
            if d < 2 and t > self.next_shot and (self.mean or t - me.hurt_at < 4):
                self.next_shot = t + .8
                me.yaw = math.atan2(-(q.x - me.x), -(q.z - me.z))
                self.room.near({"t": "f", "id": me.id, "w": "knife", "e": []}, me.x, me.z, me)
                self.room.damage(q, me, 34, "knife")
        if not self.path and t >= self.goal_at - 8 or t >= self.goal_at:
            self.pick_goal(t)
        if self.path:
            n = self.path[min(len(self.path) - 1, 2)]
            if math.hypot(n[0] - me.x, n[2] - me.z) > .3:
                me.yaw += max(-8 * dt, min(8 * dt, wrap(math.atan2(-(n[0] - me.x), -(n[2] - me.z)) - me.yaw)))
            me.pitch *= .8
            self.follow(5.7, dt)
        self.settle(dt)
        me.fl = SPRINT if self.path else 0

    def duel(self, t, dt):
        """Combat entre deux bots que personne ne voit : quelques tirages au lieu de vraies balles."""
        me, q = self.me, self.target
        if t >= self.sense_at:
            self.sense_at = t + .7
            self.sense(t)
        if not self.visible or not q.alive:
            return
        me.yaw = math.atan2(-(q.x - me.x), -(q.z - me.z))
        me.fl = 0
        if t >= max(self.next_shot, self.react):
            self.next_shot = t + random.uniform(.5, .9)
            d, wd = math.hypot(q.x - me.x, q.z - me.z), WEAPONS[me.cur]
            self.room.noise(me, t)
            self.room.near({"t": "f", "id": me.id, "w": me.cur, "e": []}, me.x, me.z, me)
            if random.random() < (.36 - d / wd["range"][1] * .2) * self.room.pace(t):
                self.room.damage(q, me, random.uniform(13, 28) * me.boost, me.cur, random.random() < self.lv["head"])


class Royale(Sites, Gear, Room):
    BRAIN = Hunter

    def __init__(self, name, map, mode, bots, diff, minutes, squad=1):
        self.squad, self.first_game = squad, True
        super().__init__(name, map, "br", bots, diff, minutes)

    # ---- manche ----------------------------------------------------------
    def start(self):
        super().start()
        t = now()
        self.by = HIGH + 20
        self.phase, self.at, self.ends = "wait", t + (WAIT if self.first_game else 10), t + 3600
        self.first_game = False
        self.items, self.cells, self.item_n, self.ground = {}, {}, 0, set()
        self.add_l, self.del_l, self.open_l = [], [], []
        self.opened, self.zone, self.stage, self.bus = set(), None, -1, None
        self.shots, self.shot_n, self.hot, self.tn = {}, 0, [], 0
        self.hash, self.hash_at, self.views, self.count = {}, 0, [], [0, 0]
        self.boss = None
        self.t_now = t
        self.sites_reset(t)
        self.gear_reset()
        for p in self.players.values():
            self.fresh(p)

    def fresh(self, p):
        p.inv, p.am, p.sel = [None] * SLOTS, dict.fromkeys(AMMO, 0), -1
        p.air, p.using, p.rl, p.snare, p.place = 0, None, None, 0, 0
        p.lo, p.cur, p.boost = dict(NONE), "knife", 1
        p.peak, p.out, p.spec, p.sticky, p.again = 0, 0, None, 0, False
        p.respawn, p.ride, p.swing, p.jet, p.fuel = 0, None, 0, False, 1.0

    def info(self):
        return {**super().info(), "max": MAX_PLAYERS, "squad": self.squad, "br": getattr(self, "phase", "wait")}

    def full(self):
        t = now()
        o = super().full()
        o["squad"] = self.squad
        o["b"] = {"ph": self.phase, "left": self.at - t, "loot": [pack(i) for i in self.items.values()], "open": sorted(self.opened), "al": self.count,
                  "bus": self.bus_msg(t), "zn": self.zone_msg(t), "v": self.boss and [self.boss.max, *self.boss.msg()], **self.gear_msg(t), **self.sites_msg(t)}
        return o

    def add(self, p, team=None):
        p.room = self
        p.reset()
        self.fresh(p)
        p.team = 1000 + p.id
        p.alive = False
        self.players[p.id] = p
        self.cast({"t": "pj", "p": p.info()}, p)
        p.send({"t": "joined", "you": p.id, "room": self.full()})
        if self.phase != "wait" and p.sock:                 # partie en cours : on regarde en attendant la suivante
            p.spec = next((q.id for q in self.players.values() if q.alive and q.sock), None) or next((q.id for q in self.players.values() if q.alive), None)
            p.send({"t": "out", "id": p.id, "place": 0, "spec": p.spec})

    def remove(self, p):
        if p.alive and self.phase != "wait" and self.state == "play":
            self.kill(p, p, "quit")
        super().remove(p)

    def set_loadout(self, p):
        p.lo = dict(NONE)

    def new_bots(self):
        """Complète les bots pendant l'attente, quelques-uns par image."""
        bots = [p for p in self.players.values() if p.brain]
        if len(bots) > self.want_bots:
            return self.remove(bots[-1])
        for _ in range(min(3, self.want_bots - len(bots))):
            used = {p.name for p in self.players.values()}
            from bots import BOT_NAMES
            b = Player(random.choice([n for n in BOT_NAMES if n not in used] or BOT_NAMES))
            self.fresh(b)
            b.look = random.choice(LOOKS)
            bot_card(b)
            b.brain = Hunter(self, b, self.diff)
            self.add(b)

    def spawn(self, p):
        """Avant le décollage : tout le monde se retrouve sur la place, sans danger."""
        s = random.choice(self.data["spawns"]["ffa"])
        for _ in range(20):
            x, z = -7 + random.uniform(-9, 9), 27 + random.uniform(-4, 7)
            y = self.world.ground(x, z, 1.2)
            if not self.world.blocked(x, z, y, .5):
                s = (x, y, z, random.uniform(-.6, .6))
                break
        p.x, p.y, p.z, p.yaw, p.pitch = s[0], s[1], s[2], s[3], 0
        p.hp, p.alive, p.fl, p.cur, p.hist, p.dance = 100, True, 0, "knife", [], None
        p.peak, p.moved, p.safe_until = p.y, now(), 0
        self.cast({"t": "sp", "id": p.id, "x": round(p.x, 2), "y": round(p.y, 2), "z": round(p.z, 2), "yaw": round(p.yaw, 3), "lo": p.lo})

    def launch(self, t):
        ps, teams, seen = list(self.players.values()), [], set()
        for p in ps:                                          # les amis d'un même groupe partent ensemble
            g = getattr(p, "party", None)
            if p.sock and g and g.id not in seen:
                seen.add(g.id)
                unit = [q for q in ps if q.sock and getattr(q, "party", None) is g]
                for i in range(0, len(unit), self.squad):
                    teams.append(unit[i:i + self.squad])
        placed = {q.id for sq in teams for q in sq}
        for p in [p for p in ps if p.sock and p.id not in placed] + [p for p in ps if p.brain]:
            sq = next((q for q in teams if len(q) < self.squad), None)
            if sq is None:
                teams.append(sq := [])
            sq.append(p)
        for i, sq in enumerate(teams):
            for p in sq:
                p.team = 100 + i
        people = [p for sq in teams for p in sq]
        # ligne droite au-dessus de l'île, jamais loin du centre
        a, off = random.random() * math.tau, random.uniform(-45, 45)
        ux, uz = math.cos(a), math.sin(a)
        ox, oz = -uz * off, ux * off
        L = 1 / math.sqrt((ux / (self.data["hx"] + 25)) ** 2 + (uz / (self.data["hz"] + 25)) ** 2)
        self.bus = {"a": (ox - ux * L, oz - uz * L), "b": (ox + ux * L, oz + uz * L), "at": t, "dur": max(20, 2 * L / 17)}
        self.phase = "fly"
        for p in people:
            p.alive, p.hp, p.air, p.dance, p.cur, p.sel = True, 100, 1, None, "knife", -1
            p.x, p.y, p.z = self.bus["a"][0], HIGH, self.bus["a"][1]
            p.hist, p.damaged, p.moved, p.fl, p.safe_until, p.car = [], {}, t, 0, 0, None
        for p in people:
            if p.brain:
                p.brain.spawned()
        self.boss = Voltar(self, self.data["boss"], self.diff, sum(1 for p in people if p.sock)) if self.data.get("boss") else None
        self.crowd = {}                                     # évite que tous les bots visent le même quartier
        for p in people:
            if p.brain:
                p.brain.plan()
        self.scatter()
        self.garage()
        self.count = self.alive()
        self.began, self.began_n = t, max(2, self.count[0])
        self.next_zone(t, first=True)
        self.cast({"t": "go", "tm": [[p.id, p.team] for p in people], "loot": [pack(i) for i in self.items.values()], "bus": self.bus_msg(t), "zn": self.zone_msg(t), "al": self.count, "v": self.boss and [self.boss.max, *self.boss.msg()], **self.gear_msg(t), **self.sites_msg(t)})
        self.add_l.clear()

    def bus_msg(self, t):
        b = self.bus
        return b and {"a": [round(c, 1) for c in b["a"]], "b": [round(c, 1) for c in b["b"]], "h": HIGH, "t": round(t - b["at"], 2), "dur": round(b["dur"], 2)}

    def alive(self):
        l = [p for p in self.players.values() if p.alive]
        return [len(l), len({p.team for p in l})]

    # ---- butin -----------------------------------------------------------
    def drop(self, w, n, q, x, y, z, spot=-1, spread=0.0):
        """Pose un objet au sol."""
        for _ in range(6 if spread else 0):
            a, d = random.random() * math.tau, random.uniform(.5, 1) * spread
            px, pz = x + math.cos(a) * d, z + math.sin(a) * d
            g = self.world.ground(px, pz, y + .6)
            if abs(g - y) < 1.2 and not self.world.blocked(px, pz, g, .15, .5):
                x, y, z = px, g, pz
                break
        self.item_n += 1
        it = {"i": self.item_n, "w": w, "n": n, "q": q, "x": x, "y": y, "z": z, "s": spot}
        self.items[it["i"]] = it
        self.cells.setdefault((math.floor(x / 4), math.floor(z / 4)), set()).add(it["i"])
        if spot >= 0:
            self.ground.add(spot)
        self.add_l.append(pack(it))
        return it

    def take(self, i):
        it = self.items.pop(i)
        self.cells[(math.floor(it["x"] / 4), math.floor(it["z"] / 4))].discard(i)
        if it["s"] >= 0:
            self.ground.discard(it["s"])
        self.del_l.append(i)
        return it

    def around(self, x, y, z, r):
        cx, cz = math.floor(x / 4), math.floor(z / 4)
        l = [self.items[i] for a in (-1, 0, 1) for b in (-1, 0, 1) for i in self.cells.get((cx + a, cz + b), ())]
        return sorted((i for i in l if math.hypot(i["x"] - x, i["z"] - z) < r and abs(i["y"] - y) < 2.2), key=lambda i: math.hypot(i["x"] - x, i["z"] - z))

    @staticmethod
    def gun(k):
        w = random.choices(list(GUNS), [v[k] for v in GUNS.values()])[0]
        return w, random.choices(range(4), ((62, 30, 7, 1), (22, 46, 25, 7), (0, 15, 50, 35))[k])[0]

    def scatter(self):
        """Répartit le butin au sol au début de la manche. Les coffres se remplissent à l'ouverture."""
        for i, (x, y, z, k, _) in enumerate(self.data["loot"]):
            if k:
                continue
            a = random.random()
            if a < .47:
                w, q = self.gun(0)
                self.drop(w, WEAPONS[w]["mag"], q, x, y, z, i)
                self.drop("a_" + WEAPONS[w]["ammo"], AMMO[WEAPONS[w]["ammo"]][0], 0, x, y, z, i, .7)
            elif a < .67:
                self.ammo(x, y, z, i, 0)
            elif a < .86:
                self.drop("ban", random.randint(1, 3), 0, x, y, z, i)
            elif a < .93:
                self.drop("frag", random.randint(1, 2), 0, x, y, z, i)
            elif a < .955:
                self.drop("smoke", 1, 0, x, y, z, i)
            elif a < .985:
                self.special(x, y, z, i)
            else:
                self.drop("kit", 1, 0, x, y, z, i)

    def special(self, x, y, z, i=-1, spread=0.0):
        """Équipement rare : piège, bombe, grappin ou jetpack."""
        w, n = random.choices((("trap", 2), ("bomb", 2), ("grap", 6), ("jet", 1)), (30, 26, 28, 16))[0]
        self.drop(w, n, 0, x, y, z, i, spread)

    def ammo(self, x, y, z, i, spread):
        k = random.choices(list(AMMO), (30, 34, 16, 12, 5, 3))[0]
        self.drop("a_" + k, AMMO[k][0], 0, x, y, z, i, spread)

    def open(self, k, p):
        """Ouvre un coffre ou une caisse : son contenu tombe devant."""
        if k in self.opened:
            return
        self.opened.add(k)
        self.open_l.append(k)
        x, y, z, kind, r = self.data["loot"][k]
        x, z = x + (p.x - x) * .55, z + (p.z - z) * .55
        y = self.world.ground(x, z, y + .6)
        if kind == 2:
            for _ in range(3):
                self.ammo(x, y, z, -1, .8)
            return
        w, q = self.gun(1 if kind == 1 else 2)
        self.drop(w, WEAPONS[w]["mag"], q, x, y, z, -1, .3)
        a = WEAPONS[w]["ammo"]
        self.drop("a_" + a, round(AMMO[a][0] * 1.5), 0, x, y, z, -1, .9)
        self.drop(*random.choice((("ban", 3), ("ban", 2), ("frag", 2), ("smoke", 2), ("kit", 1))), 0, x, y, z, -1, .9)
        if kind == 3 or random.random() < .3:
            self.special(x, y, z, -1, 1.1)
        if kind == 3:
            self.drop("kit", 1, 0, x, y, z, -1, 1)
            w, q = self.gun(2)
            self.drop(w, WEAPONS[w]["mag"], q, x, y, z, -1, 1.1)

    def pick(self, p, i):
        """Ramasse un objet. Inventaire plein : l'arme en main est échangée."""
        it = self.items.get(i)
        if not it:
            return
        w, n = it["w"], it["n"]
        if w[:2] == "a_":
            room = AMMO[w[2]][1] - p.am[w[2]]
            if room <= 0:
                return p.send({"t": "no", "s": "Réserve pleine"})
            self.take(i)
            p.am[w[2]] += min(room, n)
            return self.inv(p)
        if w == "jet":
            if p.jet:
                return p.send({"t": "no", "s": "Tu portes déjà un jetpack"})
            self.take(i)
            return self.strap(p, True)
        new = -1
        if w in STACK:
            for s in p.inv:
                if s and s["w"] == w and s["n"] < STACK[w]:
                    self.take(i)
                    k = min(n, STACK[w] - s["n"])
                    s["n"] += k
                    if n > k:
                        self.drop(w, n - k, 0, it["x"], it["y"], it["z"])
                    return self.inv(p)
        k = next((j for j, s in enumerate(p.inv) if not s), None)
        if k is None:
            k = p.sel
            if k < 0:
                return p.send({"t": "no", "s": "Inventaire plein : choisis l'objet à échanger"})
            self.toss_out(p, k)
        self.take(i)
        if w in WEAPONS:
            q = it["q"]
            p.inv[k] = {"w": w, "n": n, "q": q, "o": optic(w, q), "u": 1 if q == 3 and WEAPONS[w]["cls"] not in ("Fusil à pompe", "Arc", "Lance-grenades") else 0}
            if p.sel < 0 or p.sel == k:
                new = k
        else:
            p.inv[k] = {"w": w, "n": min(n, STACK[w]), "q": 0}
        self.inv(p, new)

    def toss_out(self, p, k):
        s = p.inv[k]
        if s:
            p.inv[k] = None
            f = (p.x - math.sin(p.yaw) * 1.1, p.z - math.cos(p.yaw) * 1.1)
            if self.world.blocked(*f, p.y, .2):
                f = (p.x, p.z)
            y = self.world.ground(*f, p.y + .6)
            self.drop(s["w"], s["n"], s["q"], f[0], y, f[1])
            if p.sel == k:
                self.hold(p, -1)

    def strap(self, p, on):
        p.jet, p.fuel = on, 1.0
        self.cast({"t": "jt", "id": p.id, "on": int(on)})

    def use_up(self, p, k):
        s = p.inv[k]
        s["n"] -= 1
        if s["n"] <= 0:
            p.inv[k] = None
            if p.sel == k:
                self.hold(p, -1)
        self.inv(p)

    def inv(self, p, sel=None):
        if p.sock:
            o = {"t": "inv", "s": [s and [s["w"], s["n"], s["q"], s.get("o", ""), s.get("u", 0)] for s in p.inv], "a": p.am}
            if sel is not None and sel >= 0:
                o["k"] = sel
            p.send(o)

    def hold(self, p, k):
        """Objet tenu en main : -1 pour le couteau."""
        s = p.inv[k] if 0 <= k < SLOTS else None
        p.sel = k if s else -1
        w = s["w"] if s else "knife"
        p.cur = w if w in WEAPONS else "knife"
        p.boost = BOOST[s["q"]] if s else 1

    # ---- zone ------------------------------------------------------------
    def next_zone(self, t, first=False):
        """Choisit le cercle suivant, toujours à l'intérieur du précédent et sur la terre ferme."""
        self.stage += 1
        if self.stage >= len(STAGES):
            self.zone.update(a=self.zone["b"], s=t + 1e6, e=t + 2e6)
            return
        wait, shut, r, dmg = STAGES[self.stage]
        a = self.zone["b"] if self.zone else (0, 0, 320)
        x, z = a[0], a[1]
        for _ in range(60):
            n = self.world.nodes[self.world.random_node()]
            if math.hypot(n[0] - a[0], n[2] - a[1]) <= max(0, (a[2] - r) if self.stage else 110) and n[1] > -.4:
                x, z = n[0], n[2]
                break
        s = t + wait + (self.bus["dur"] if first else 0)
        self.zone = {"a": a, "b": (x, z, r), "s": s, "e": s + shut, "d": dmg}

    def circle(self, t):
        z = self.zone
        k = max(0, min(1, (t - z["s"]) / (z["e"] - z["s"])))
        return [p + (q - p) * k for p, q in zip(z["a"], z["b"])]

    def outside(self, p):
        c = self.now_z
        return c[2] < .5 or math.hypot(p.x - c[0], p.z - c[1]) > c[2]

    def zone_msg(self, t):
        z = self.zone
        return z and {"n": self.stage + 1, "a": [round(c, 1) for c in z["a"]], "b": [round(c, 1) for c in z["b"]], "s": round(z["s"] - t, 2), "e": round(z["e"] - t, 2), "d": z["d"]}

    # ---- dégâts et fin ---------------------------------------------------
    def damage(self, v, by, dmg, w, head=False, src=None):
        if self.phase == "wait" or v.air == 1:
            return
        if by is not v and "one" in getattr(by, "ch", ()) and by.team != v.team:
            dmg = 9999
        if v is self.boss:
            return self.wound(v, by, dmg, w, head)
        if isinstance(v, Car):
            return self.dent(v, by, dmg, w)
        if v.using:
            v.using = None
            v.send({"t": "ux"})
        if by is not v and by.brain and v.brain and by.brain.lod < 2:      # entre bots, même rythme que les combats lointains
            dmg *= max(.2, min(1, self.pace(now())))
        super().damage(v, by, dmg, w, head, src)

    def arm(self, p, w):
        if w in WEAPONS and w != "knife" and p.air != 1 and not p.ride:
            if all(p.inv) and p.sel < 0:
                p.sel = 0
            it = self.drop(w, WEAPONS[w]["mag"], 3, p.x, p.y, p.z)
            p.am[WEAPONS[w]["ammo"]] = AMMO[WEAPONS[w]["ammo"]][1]
            self.pick(p, it["i"])

    def foe(self, i):
        return self.boss if i == BOSS else self.cars.get(-100 - i) if isinstance(i, int) and i < -100 else super().foe(i)

    def blast(self, w):
        return BLAST.get(w) or super().blast(w)

    def wound(self, v, by, dmg, w, head):
        """Dégâts infligés au boss."""
        t = now()
        if not v.alive or self.state != "play":
            return
        dmg = min(v.hp, max(1, round(dmg)))
        v.hp -= dmg
        v.hurt(by, t)
        by.send({"t": "hit", "id": BOSS, "d": dmg, "h": 1 if head else 0, "k": 0 if v.hp > 0 else 1})
        if v.hp > 0:
            return
        v.alive, self.boss = False, None
        by.score += 500
        x, y, z = v.x, self.world.ground(v.x, v.z, v.y + 1), v.z
        self.cast({"t": "vd", "id": by.id, "p": [round(x, 2), round(v.y, 2), round(z, 2)]})
        for k in random.sample(["scar", "therm", "gl", "m249", "benelli"], 2):
            self.drop(k, WEAPONS[k]["mag"], 3, x, y, z, -1, 2.2)
            a = WEAPONS[k]["ammo"]
            self.drop("a_" + a, AMMO[a][1] // 2, 0, x, y, z, -1, 2.4)
        self.drop("kit", 2, 0, x, y, z, -1, 2.2)

    def explode(self, x, y, z, by, w="frag"):
        super().explode(x, y, z, by, w)
        top, far = self.blast(w)
        v = self.boss
        d = v and math.dist((x, y, z), (v.x, v.y + 1.4, v.z))
        if v and d < far:
            self.wound(v, by, top * 1.2 * (1 - d / far) ** .8, w, False)
        for c in list(self.cars.values()):
            d = math.dist((x, y, z), (c.x, c.y + .6, c.z))
            if c.alive and d < far:
                self.dent(c, by, top * 2 * (1 - d / far) ** .8, w)

    def pace(self, t):
        """Rythme des combats entre bots que personne ne voit : la manche dure sept à huit minutes."""
        s, a = t - self.began, self.began_n
        want = next((y0 + (y1 - y0) * (s - x0) / (x1 - x0) for (x0, y0), (x1, y1) in zip(PACE, PACE[1:]) if s < x1), 0)
        return max(.03, min(1.4, .4 + (self.count[0] / a - want) * 9))

    def noise(self, p, t):
        if len(self.hot) > 24:
            self.hot.pop(0)
        self.hot.append((p.x, p.y, p.z, t))

    def fire(self, p, w, ends, hits):
        self.noise(p, now())
        super().fire(p, w, ends, hits)

    def kill(self, v, by, w, head=False):
        if self.phase == "wait":
            return self.spawn(v)
        v.air = 0
        self.leave(v, True)
        super().kill(v, by, w, head)
        v.respawn = 0
        y = self.world.ground(v.x, v.z, v.y + .6)
        if v.jet:
            self.strap(v, False)
            self.drop("jet", 1, 0, v.x, y, v.z, -1, 1.2)
        for s in v.inv:
            if s:
                self.drop(s["w"], s["n"], s["q"], v.x, y, v.z, -1, 1.3)
        for k, n in v.am.items():
            if v.brain and any(s and s["w"] in WEAPONS and WEAPONS[s["w"]]["ammo"] == k for s in v.inv):
                n = max(n, AMMO[k][0])
            if n:
                self.drop("a_" + k, n, 0, v.x, y, v.z, -1, 1.5)
        v.inv, v.am = [None] * SLOTS, dict.fromkeys(AMMO, 0)
        self.count = self.alive()
        mates = [q for q in self.players.values() if q.team == v.team and q.alive]
        v.spec = mates[0].id if mates else by.id if by is not v and by.alive else next((q.id for q in self.players.values() if q.alive), None)
        if not mates:                                       # toute l'équipe est tombée
            for q in self.players.values():
                if q.team == v.team:
                    q.place = self.count[1] + 1
                    q.send({"t": "out", "id": q.id, "place": q.place, "spec": v.spec})
        else:
            v.send({"t": "out", "id": v.id, "place": 0, "spec": v.spec})
        for q in self.players.values():                     # ceux qui regardaient ce joueur passent au suivant
            if q.sock and not q.alive and q.spec == v.id and q is not v:
                q.spec = v.spec
                q.send({"t": "spec", "id": q.spec})
        self.cast({"t": "al", "al": self.count})
        if self.count[1] <= 1:
            self.finish()

    def finish(self):
        if self.state != "play":
            return
        self.state, self.ends, self.next = "end", now() + 14, self.map
        win = next((p.team for p in self.players.values() if p.alive), None)
        for p in self.players.values():
            if p.team == win:
                p.place = 1
                p.score += 500
        board = sorted(({**p.info(), "pl": p.place} for p in self.players.values() if p.place), key=lambda p: (p["pl"], -p["k"]))
        self.cast({"t": "end", "sc": self.scores, "win": win, "board": board[:24], "next": self.map, "left": 14})

    # ---- boucle ----------------------------------------------------------
    def close(self, p, r):
        """Joueurs vivants autour de `p`."""
        cx, cz = math.floor(p.x / 32), math.floor(p.z / 32)
        return [q for a in (-1, 0, 1) for b in (-1, 0, 1) for q in self.hash.get((cx + a, cz + b), ()) if q.alive and abs(q.x - p.x) < r and abs(q.z - p.z) < r]

    def enemies(self, p):
        s = p.brain.sight if p.brain else 400
        if p.brain and self.mist(p.x, p.z):                  # sous-bois brumeux : on n'y voit pas loin
            s = min(s, 30)
        return [q for q in self.players.values() if q.alive and q.team != p.team and q.air != 1 and abs(q.x - p.x) < s and abs(q.z - p.z) < s and not (p.brain and "ghost" in q.ch)]

    def near(self, o, x, z, skip=None, r=240):
        f = None
        for p, vx, vz in self.views:
            if p is not skip and abs(vx - x) < r and abs(vz - z) < r:
                f = f or Socket.frame(json.dumps(o, separators=(",", ":"), ensure_ascii=False))
                p.sock.raw(f)

    def tick(self, dt):
        t = now()
        self.tn += 1
        people = [p for p in self.players.values() if p.sock]
        if people:
            self.empty_since = t
        self.views = [(p, *self.eye(p)) for p in people]
        if self.state == "end":
            if t >= self.ends:
                self.start()
                self.cast({"t": "round", "room": self.full()})
            elif self.tn % 2 == 0:
                self.snapshot(t)
            return
        if self.phase == "wait":
            self.new_bots()
            for p in people:
                if not p.alive:
                    self.spawn(p)
            if t >= self.at and len(self.players) > 1:
                self.launch(t)
            elif t >= self.at:                              # seul, sans bot : on attend du monde
                self.at = t + 5
                self.cast({"t": "wt", "left": 5})
            if self.tn % 2 == 0:
                self.snapshot(t)
            return
        # bus
        b = self.bus
        if b:
            k = (t - b["at"]) / b["dur"]
            x, z = b["a"][0] + (b["b"][0] - b["a"][0]) * k, b["a"][1] + (b["b"][1] - b["a"][1]) * k
            for p in self.players.values():
                if p.air == 1 and p.alive:
                    p.x, p.y, p.z, p.moved = x, HIGH, z, t
                    if k > .96 and p.sock:
                        self.jump(p, t)
            if k >= 1:
                self.bus = None
                self.phase = "fight"
        # zone
        z = self.zone
        if t >= z["e"]:
            self.next_zone(t)
            self.cast({"t": "zn", "zn": self.zone_msg(t)})
        self.now_z = self.circle(t)
        if self.tn % 6 == 0:
            self.rehash()
        # bots : plus ils sont loin des joueurs, moins ils réfléchissent souvent
        for p in list(self.players.values()):
            if not p.alive:
                continue
            br = p.brain
            if br and self.frozen:
                p.moved = t
            elif br:
                every = 2 if p.air or br.lod == 0 else 4 if br.lod == 1 else 11
                if (self.tn + p.id) % every:
                    continue
                if t >= br.lod_at:
                    br.lod_at = t + .6
                    d = min((max(abs(vx - p.x), abs(vz - p.z)) for _, vx, vz in self.views), default=999)
                    br.lod = 0 if d < 42 else 1 if d < 130 else 2
                br.tick(t, min(.4, t - p.moved))
                p.moved = t
                if self.state != "play":
                    return
            else:
                self.tick_human(p, t, dt)
            if p.alive and (not br or br.lod < 2 or self.views):
                p.hist.append((t, p.x, p.y, p.z))
                if len(p.hist) > 24:
                    p.hist.pop(0)
            if p.alive and p.air != 1 and t >= p.sticky:    # orage, une fois par seconde
                p.sticky = t + 1
                if self.outside(p):
                    p.out += 1
                    self.damage(p, p, z["d"] * (1 + min(1.5, p.out / 12)), "zone")
                else:
                    p.out = max(0, p.out - 2)
            if self.state != "play":
                return
        v = self.boss
        if v and self.tn % 2 == 0:
            v.tick(t, dt * 2)
            if self.boss:
                self.near({"t": "vb", "n": round(t, 3), "p": v.msg()}, v.x, v.z, None, 210)
        self.tick_sites(t)
        self.tick_gear(t)
        self.tick_nades(dt)
        self.tick_shots(t, dt)
        if self.state == "play" and self.tn % 2 == 0:
            self.snapshot(t)

    def tick_human(self, p, t, dt):
        u = p.using
        if u and t >= u[1]:
            p.using = None
            s = p.inv[u[0]]
            if s and s["w"] in HEAL:
                p.hp = min(100, p.hp + HEAL[s["w"]][1])
                p.send({"t": "hp", "hp": round(p.hp)})
                p.send({"t": "ux", "ok": 1})
                self.use_up(p, u[0])
        if (self.tn + p.id) % 8 == 0 and not p.air:
            for it in self.around(p.x, p.y, p.z, 1.25):     # munitions et piles déjà entamées : ramassées en marchant
                w = it["w"]
                if w[:2] == "a_" and p.am[w[2]] < AMMO[w[2]][1] or w in STACK and any(s and s["w"] == w and s["n"] < STACK[w] for s in p.inv):
                    self.pick(p, it["i"])
            self.burn(p)

    def burn(self, p):
        """Lave du cratère et des coulées."""
        l = self.data["lava"]
        if (math.hypot(p.x - l["x"], p.z - l["z"]) < l["r"] and p.y < l["y"] + .5 or
                any(math.hypot(p.x - a, p.z - b) < r and -1 < p.y - y < .6 for a, y, b, r in l["pools"]) or
                -1.8 < p.y - self.world.relief.h(p.x, p.z) < .3 and any(seg(p.x, p.z, a, b) < w * .8 for f, w in l["flows"] for a, b in zip(f, f[1:]))):
            self.damage(p, p, 9, "lava")

    def rehash(self):
        self.hash = {}
        for p in self.players.values():
            if p.alive and p.air != 1:
                self.hash.setdefault((math.floor(p.x / 32), math.floor(p.z / 32)), []).append(p)

    def eye(self, p):
        """Point de vue d'un joueur : lui-même, ou celui qu'il regarde."""
        q = p if p.alive else self.players.get(p.spec) or p
        return q.x, q.z

    def snapshot(self, t):
        """Positions, triées par distance : chacun ne reçoit que ce qui l'entoure."""
        frag = {}
        for p in self.players.values():
            if p.alive and p.air != 1:
                a = f",{p.air}" if p.air else ""
                frag[p.id] = (p.x, p.z, p.team, f'[{p.id},{p.x:.2f},{p.y:.2f},{p.z:.2f},{p.yaw:.2f},{p.pitch:.2f},{p.fl},"{p.cur}"{a}]')
        ev = ""
        if self.add_l or self.del_l or self.open_l:
            ev = f',"i":[{json.dumps(self.add_l, separators=(",", ":"))},{self.del_l},{self.open_l}]'
            self.add_l, self.del_l, self.open_l = [], [], []
        if self.nades:
            ev += ',"g":' + json.dumps([[i, g["k"], round(g["p"][0], 2), round(g["p"][1], 2), round(g["p"][2], 2)] for i, g in self.nades.items()], separators=(",", ":"))
        run = [c.row() for c in self.cars.values() if c.at > t - .5] if self.state == "play" else ()
        if run:
            ev += ',"v":' + json.dumps(run, separators=(",", ":"))
        far = 330 if self.tn % 6 == 0 else 150
        for p, vx, vz in self.views:
            l = [f for i, (x, z, tm, f) in frag.items() if abs(x - vx) < far and abs(z - vz) < far or tm == p.team or i == p.spec]
            p.sock.raw(Socket.frame(f'{{"t":"s","n":{t:.3f},"p":[{",".join(l)}]{ev}}}'))

    # ---- projectiles : flèches et obus ------------------------------------
    def launch_shot(self, p, w, o, d):
        self.shot_n += 1
        v = WEAPONS[w]["speed"]
        self.shots[self.shot_n] = {"w": w, "p": list(o), "v": [c * v for c in d], "by": p, "b": p.boost, "end": now() + 6}
        self.noise(p, now())
        self.near({"t": "ar", "n": self.shot_n, "id": p.id, "w": w, "o": [round(c, 2) for c in o], "v": [round(c * v, 2) for c in d]}, o[0], o[2])

    def tick_shots(self, t, dt):
        for n, s in list(self.shots.items()):
            g = 9.8 if s["w"] == "bow" else 13
            p, v = s["p"], s["v"]
            v[1] -= g * dt
            sp = math.sqrt(sum(c * c for c in v))
            d, L = [c / sp for c in v], sp * dt
            lim, hit = self.world.ray(*p, *d, L), None
            for q in self.players.values():
                if q.alive and q.team != s["by"].team and q.air != 1 and abs(q.x - p[0]) < L + 2 and abs(q.z - p[2]) < L + 2:
                    h = Brain.hit_player(q, p, d, lim)
                    if h:
                        lim, hit = h[0], (q, h[1])
            for c in self.cars.values():
                if c.team != s["by"].team and math.dist((c.x, c.y + .6, c.z), p) < c.spec["r"] + .5 and s["w"] == "gl":
                    lim, hit = 0, (c, "b")
            h = self.boss and self.boss.hit(p, d, min(lim, L))
            if h:
                lim, hit = h[0], (self.boss, h[1])
            for i in range(3):
                p[i] += d[i] * min(lim, L)
            if hit or lim < L - 1e-6 or t > s["end"]:
                del self.shots[n]
                wd = WEAPONS[s["w"]]
                self.near({"t": "ax", "n": n, "p": [round(c, 2) for c in p], "h": hit[0].id if hit else 0}, p[0], p[2])
                if s["w"] == "gl":
                    self.explode(p[0] - d[0] * .1, p[1] - d[1] * .1, p[2] - d[2] * .1, s["by"], "gl")
                elif hit:
                    self.damage(hit[0], s["by"], wd["dmg"] * s["b"] * (wd["head"] if hit[1] == "h" else .82 if hit[1] == "l" else 1), s["w"], hit[1] == "h")

    # ---- messages d'un joueur --------------------------------------------
    def jump(self, p, t):
        p.air, p.moved = 2, t
        p.send({"t": "jp", "x": round(p.x, 2), "y": p.y, "z": round(p.z, 2)})

    def lift(self, x, z, y):
        return any(math.hypot(x - a, z - b) < r + .7 and y0 - 1 < y < y1 + 2 for a, b, r, y0, y1 in self.data["lifts"])

    def armed(self, p, w):
        return w == "knife" or 0 <= p.sel < SLOTS and bool(p.inv[p.sel]) and p.inv[p.sel]["w"] == w

    def spend(self, p, w):
        if w == "knife" or "amm" in p.ch:
            return True
        s = p.inv[p.sel]
        if s["n"] <= 0:
            self.inv(p)
            return False
        s["n"] -= 1
        return True

    def message(self, p, m):
        t, k = now(), m.get("t")
        if k == "s":
            return self.moved(p, m, t) if p.alive and p.air != 1 else None
        if k == "j":
            if p.alive and p.air == 1 and self.bus and t - self.bus["at"] > self.bus["dur"] * .06:
                self.jump(p, t)
        elif k == "spec":
            q = self.players.get(m.get("id"))
            mates = any(o.alive and o.team == p.team for o in self.players.values())
            if not p.alive and q and q.alive and (not mates or q.team == p.team):
                p.spec = q.id
        elif k == "again":                                  # tous les joueurs éliminés : on relance sans attendre les bots
            p.again = True
            l = [q for q in self.players.values() if q.sock]
            if self.phase != "wait" and self.state == "play" and all(not q.alive and q.again for q in l):
                self.finish()
                self.ends = t + 3
        elif k in ("lo", "team"):
            return
        elif not p.alive or p.air or self.state != "play":
            if k == "say":
                super().message(p, m)
        elif self.gadget(p, k, m, t):
            return
        elif k == "pk":
            it = self.items.get(m.get("i"))
            if it and math.dist((it["x"], it["y"], it["z"]), (p.x, p.y + .5, p.z)) < 3.6:
                self.pick(p, it["i"])
        elif k == "op":
            i = m.get("c")
            if isinstance(i, int) and 0 <= i < len(self.data["loot"]) and self.data["loot"][i][3] and math.dist(self.data["loot"][i][:3], (p.x, p.y, p.z)) < 3.6 and self.phase != "wait":
                self.open(i, p)
        elif k == "dr":
            i = m.get("k")
            if isinstance(i, int) and 0 <= i < SLOTS and p.inv[i]:
                self.toss_out(p, i)
                self.inv(p)
        elif k == "sw":                                     # échange deux emplacements
            a, b = m.get("a"), m.get("b")
            if isinstance(a, int) and isinstance(b, int) and 0 <= a < SLOTS and 0 <= b < SLOTS:
                p.inv[a], p.inv[b] = p.inv[b], p.inv[a]
                self.hold(p, b if p.sel == a else a if p.sel == b else p.sel)
                self.inv(p)
        elif k == "us":
            i = m.get("k")
            s = p.inv[i] if isinstance(i, int) and 0 <= i < SLOTS else None
            if s and s["w"] in HEAL and p.hp < 100:
                p.using = (i, t + HEAL[s["w"]][0] - .15)
        elif k == "ux":
            p.using = None
        elif k == "rl":
            p.rl = (p.sel, t)
            super().message(p, m)
        elif k == "rd":
            self.reloaded(p, t)
        elif k == "g":
            i = p.sel
            s = p.inv[i] if i >= 0 else None
            if s and s["w"] in ("frag", "smoke"):
                o, v = [num(q, -300, 300) for q in m.get("o", [])[:3]], [num(q, -26, 26) for q in m.get("v", [])[:3]]
                if len(o) == 3 and len(v) == 3 and math.dist(o, (p.x, p.eye, p.z)) < 2.5:
                    self.throw(p, s["w"], o, v)
                    self.near({"t": "gt", "id": p.id}, p.x, p.z)
                    self.use_up(p, i)
        else:
            super().message(p, m)

    def reloaded(self, p, t):
        r, p.rl = p.rl, None
        s = p.inv[p.sel] if p.sel >= 0 else None
        if not r or not s or r[0] != p.sel or s["w"] not in WEAPONS:
            return
        w = WEAPONS[s["w"]]
        if t - r[1] < min(w["reload"], w["reloadEmpty"]) * .75:
            return self.inv(p)
        n = min(1 if w.get("shell") else w["mag"] - s["n"], p.am[w["ammo"]], w["mag"] - s["n"])
        if n > 0:
            s["n"] += n
            p.am[w["ammo"]] -= n
        if w.get("shell"):
            p.rl = (p.sel, t)
        self.inv(p)

    def moved(self, p, m, t):
        """Position envoyée par le joueur : vitesses et changements d'état contrôlés."""
        x, y, z = num(m.get("x"), -self.bx, self.bx, p.x), num(m.get("y"), -30, self.by, p.y), num(m.get("z"), -self.bz, self.bz, p.z)
        p.car = None
        if m.get("c"):                                      # à bord du train : position donnée dans la voiture
            q = self.aboard(p, m["c"], y, t)
            if q:
                (x, z), p.car = q
        gap, air = min(1.0, t - p.moved), int(num(m.get("a"), 0, 3))
        if p.ride:                                          # transporté : seul le regard et l'objet en main changent
            p.yaw, p.pitch, p.fl = num(m.get("yaw"), -1e4, 1e4), num(m.get("pitch"), -1.6, 1.6), 0
            k = int(num(m.get("k"), -1, SLOTS - 1, -1))
            if k != p.sel:
                self.hold(p, k)
            return
        jet = p.jet and int(num(m.get("fl"), 0, 511)) & JET
        if p.jet:
            p.fuel = max(-1, p.fuel - gap * .3) if jet else min(1, p.fuel + (0 if int(num(m.get("fl"), 0, 511)) & AIR else gap * .3))
        up = 14 if self.lift(p.x, p.z, p.y) else 27 if t < p.swing else 10 if jet and p.fuel > -.4 else 7
        if not p.adm and (math.hypot(x - p.x, z - p.z) > (27 if p.air or t < p.swing else 34 if self.by_train(p.x, p.z, p.y) else 14) * gap + 1.8 or y - p.y > up * gap + 2.4 or t < p.snare and math.hypot(x - p.x, z - p.z) > .6):
            p.send({"t": "tp", "x": round(p.x, 2), "y": round(p.y, 2), "z": round(p.z, 2)})
            p.moved = t
            return
        p.x, p.y, p.z, p.moved = x, y, z, t
        p.yaw, p.pitch, p.fl = num(m.get("yaw"), -1e4, 1e4), num(m.get("pitch"), -1.6, 1.6), int(num(m.get("fl"), 0, 511))
        if p.air:
            if air == 3:
                p.air = 3
            if y - self.world.ground(x, z, y + .5) < 1.4 and air == 0:
                p.air = 0
            p.peak = y
            return
        if p.dance and math.hypot(x - p.dance[2], z - p.dance[3]) > 1.2:
            self.set_dance(p, None)
        k = int(num(m.get("k"), -1, SLOTS - 1, -1))
        if k != p.sel:
            self.hold(p, k)
            p.using = p.rl = None
        # chute : le serveur mesure la hauteur perdue
        if jet or t < p.swing:
            p.peak = y
        elif p.fl & AIR:
            p.peak = max(p.peak, y)
        else:
            h = p.peak - y
            p.peak = y
            if h > 6 and y > -1 and not self.lift(x, z, y):
                self.damage(p, p, (h - 6) * 8, "fall")
        if y < -15:
            self.kill(p, p, "fall")

    def player_fire(self, p, m, t):
        w = m.get("w")
        if p.ride and p.ride[1] == 0:                       # les deux mains sur le guidon
            return
        if w in WEAPONS and WEAPONS[w].get("proj"):
            o, d = [num(q, -300, 300) for q in m.get("o", [])[:3]], [num(q, -1, 1) for q in m.get("d", [])[:3]]
            if len(o) == 3 and len(d) == 3 and self.armed(p, w) and math.dist(o, (p.x, p.eye, p.z)) < 2.5 and self.spend(p, w):
                n = math.sqrt(sum(c * c for c in d)) or 1
                p.shot_at = t
                self.launch_shot(p, w, o, [c / n for c in d])
            return
        super().player_fire(p, m, t)


LOOKS = [{"camo": random.Random(i).randint(0, 7), "skin": i % 6, "head": i * 5 % 6, "face": i * 7 % 6, "vest": i % 3, "gear": i * 3 % 5, "pack": i % 2} for i in range(12)]
assert len(LEVELS) == len(SIGHT)
