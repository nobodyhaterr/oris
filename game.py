"""Règles du jeu : joueurs, parties, dégâts, grenades et modes par équipes. Le Battle Royale est dans royale.py."""
import hashlib
import json
import math
import os
import random
import re
import struct
import time

from bots import Brain, BOT_NAMES
from maps import all_maps
from world import World

ROOT = os.path.dirname(os.path.abspath(__file__))
PUBLIC = os.path.join(ROOT, "public")
WEAPONS = json.load(open(os.path.join(ROOT, "weapons.json"), encoding="utf-8"))
PRIM = [k for k, w in WEAPONS.items() if w["slot"] == 1]
SEC = [k for k, w in WEAPONS.items() if w["slot"] == 2]
MAPS = all_maps()
MAP_TAG = hashlib.sha1(json.dumps(MAPS, sort_keys=True).encode()).hexdigest()[:12]
WORLDS = {k: World(m) for k, m in MAPS.items()}
OPEN = [k for k, m in MAPS.items() if not m.get("br")]           # la grande île est réservée au Battle Royale
MODES = {"tdm": ("Match à mort par équipes", 60), "ffa": ("Mêlée générale", 25), "dom": ("Domination", 200), "br": ("Battle Royale", 1)}
TICK = 1 / 30
MAX_PLAYERS = 16
CROUCH, SPRINT, ADS, AIR, SLIDE, RELOAD, LEANL, LEANR = 1, 2, 4, 8, 16, 32, 64, 128
DANCES = {"floss", "fresh", "billy", "justice", "hips", "rage"}       # mêmes noms que dans dances.js
START = time.perf_counter()


def now():
    return time.perf_counter() - START


def num(v, lo, hi, d=0.0):
    try:
        v = float(v)
    except (TypeError, ValueError):
        return d
    return d if v != v else max(lo, min(hi, v))


def clean(s, n):
    return re.sub(r"[\x00-\x1f<>]", "", str(s))[:n].strip()


# ==========================================================================
#  WebSocket minimal
# ==========================================================================
class Socket:
    def __init__(self, reader, writer):
        self.r, self.w = reader, writer
        self.open = True

    @staticmethod
    def frame(text):
        b = text.encode()
        n = len(b)
        if n < 126:
            return bytes((129, n)) + b
        if n < 65536:
            return struct.pack("!BBH", 129, 126, n) + b
        return struct.pack("!BBQ", 129, 127, n) + b

    def raw(self, data):
        if not self.open:
            return
        if self.w.transport.get_write_buffer_size() > 1_500_000:   # client bloqué
            return self.close()
        self.w.write(data)

    def send(self, obj):
        self.raw(self.frame(json.dumps(obj, separators=(",", ":"), ensure_ascii=False)))

    def close(self):
        if self.open:
            self.open = False
            self.w.close()

    async def recv(self):
        """Prochain message texte, ou None à la déconnexion."""
        buf = b""
        while True:
            h = await self.r.readexactly(2)
            op, n = h[0] & 15, h[1] & 127
            if n == 126:
                n = struct.unpack("!H", await self.r.readexactly(2))[0]
            elif n == 127:
                n = struct.unpack("!Q", await self.r.readexactly(8))[0]
            if n + len(buf) > 65536 or not h[1] & 128:
                return None
            mask = await self.r.readexactly(4)
            data = await self.r.readexactly(n)
            if n:
                m = (mask * (n // 4 + 1))[:n]
                data = (int.from_bytes(data, "big") ^ int.from_bytes(m, "big")).to_bytes(n, "big")
            if op == 8:
                return None
            if op == 9:
                self.raw(bytes((138, len(data))) + data)
                continue
            if op == 10:
                continue
            buf += data
            if h[0] & 128:
                return buf.decode("utf-8", "replace")


# ==========================================================================
#  Joueurs
# ==========================================================================
FAMILIES = "pixel marbre bonbon carbone relief damas kintsugi givre arcade magma foudre abysse nebuleuse dragon seraphin".split()
BANNERS = "encre dune docks treillis relief soleil neon vague ecaille or lave galaxie damier bonbon radar".split()
SKIN = "(%s)(\\.[1-3])?" % "|".join(FAMILIES)


def bot_card(b, r=random):
    """Skins et niveau d'un bot : le plus souvent rien, parfois une belle collection."""
    b.card = {"lv": r.randint(1, 48), "rk": r.choices(range(12), [6, 6, 6, 5, 5, 4, 4, 3, 2, 1, .6, .3])[0], "ti": "", "ba": r.choice(BANNERS)}
    if r.random() < .55:
        f = r.choice(FAMILIES) + r.choice(["", ".1", ".2", ".3"])
        b.sk = {w: f for w in WEAPONS}


class Player:
    n = 0
    tall = 2.9                       # hauteur tolérée au contrôle des tirs

    def __init__(self, name, sock=None):
        Player.n += 1
        self.id = Player.n
        self.name, self.sock = name, sock
        self.look, self.room, self.brain = {}, None, None
        self.sk, self.card = {}, {"lv": 1, "rk": 0, "ti": "", "ba": ""}       # skins par arme ; carte de joueur (niveau, rang, titre)
        self.lo = {"p": "m4", "po": "reddot", "s": "glock", "so": "iron", "g": "frag", "sup": 0, "fin": 0}
        self.team = 0
        self.x = self.y = self.z = self.yaw = self.pitch = 0.0
        self.fl, self.cur, self.hp, self.alive = 0, "m4", 100, False
        self.hist = []
        self.car = None                       # place dans le train : (voiture, avance, écart)
        self.moved = 0
        self.dance = None            # (nom, début, x, z)
        self.boost = 1               # qualité de l'arme (Battle Royale)
        self.adm, self.ch = False, set()                                      # panneau secret (admin.py) et options allumées
        self.reset()

    def reset(self):
        self.k = self.d = self.a = self.score = self.streak = 0
        self.respawn = 0
        self.nades = 0
        self.hurt_at = self.safe_until = self.shot_at = -99
        self.tokens, self.tok_at = 3.0, 0
        self.damaged = {}

    @property
    def eye(self):
        return self.y + (1.12 if self.fl & CROUCH else .75 if self.fl & SLIDE else 1.62)

    def info(self):
        o = {"id": self.id, "n": self.name, "tm": self.team, "look": self.look, "lo": self.lo, "sk": self.sk, "cd": self.card, "bot": 1 if self.brain else 0,
             "k": self.k, "d": self.d, "a": self.a, "s": self.score, "al": 1 if self.alive else 0}
        if self.dance:
            o["em"] = [self.dance[0], round(now() - self.dance[1], 2)]
        return o

    def send(self, o):
        if self.sock:
            self.sock.send(o)

    def set_loadout(self, d):
        if not isinstance(d, dict):
            return
        p, s = d.get("p"), d.get("s")
        if p in PRIM:
            self.lo["p"] = p
            self.lo["po"] = d.get("po") if d.get("po") in WEAPONS[p]["optics"] else WEAPONS[p]["optics"][0]
        if s in SEC:
            self.lo["s"] = s
            self.lo["so"] = d.get("so") if d.get("so") in WEAPONS[s]["optics"] else "iron"
        self.lo["g"] = "smoke" if d.get("g") == "smoke" else "frag"
        self.lo["sup"] = 1 if d.get("sup") else 0
        self.lo["fin"] = int(num(d.get("fin"), 0, 9))

    def set_card(self, sk, d):
        """Skins et carte de joueur : décoratif, donc seulement mis en forme avant d'être montré aux autres."""
        if isinstance(sk, dict):
            self.sk = {w: v for w, v in list(sk.items())[:24] if w in WEAPONS and isinstance(v, str) and re.fullmatch(SKIN, v)}
        if isinstance(d, dict):
            self.card = {"lv": int(num(d.get("lv"), 1, 999, 1)), "rk": int(num(d.get("rk"), 0, 11)), "ti": clean(d.get("ti", ""), 24), "ba": re.sub(r"[^a-z]", "", str(d.get("ba", "")))[:12]}

    def set_look(self, d):
        if isinstance(d, dict):
            self.look = {k: int(num(d.get(k), 0, 20)) for k in ("camo", "skin", "head", "face", "vest", "gear", "pack", "out")}


# ==========================================================================
#  Une partie
# ==========================================================================
class Room:
    n = 0
    BRAIN = Brain

    def __init__(self, name, map, mode, bots, diff, minutes, limit=0, size=0):
        Room.n += 1
        self.id = Room.n
        self.name, self.map, self.mode = name, map, mode
        self.want_bots, self.diff, self.minutes = bots, diff, minutes
        # format : 1, 2 ou 3 joueurs par équipe (duel en mêlée générale) ; 0 = libre, jusqu'à 16
        self.size = size if mode in ("tdm", "dom") and size in (1, 2, 3) or mode == "ffa" and size == 1 else 0
        self.cap = (2 * self.size) if self.size else MAX_PLAYERS
        self.limit = limit or ({1: 15, 2: 25, 3: 40}[self.size] if self.size and mode != "dom" else MODES[mode][1])
        self.players, self.frozen = {}, False
        self.empty_since = now()
        self.start()

    # ---- cycle de vie ----------------------------------------------------
    def start(self):
        self.world = WORLDS[self.map]
        self.bx, self.by, self.bz = self.world.hx + 4, 40, self.world.hz + 4
        self.data = MAPS[self.map]
        self.state, self.ends = "play", now() + self.minutes * 60
        self.scores = [0, 0]
        self.nades, self.smokes = {}, []
        self.nade_n = 0
        self.points = [{"n": p[0], "x": p[1], "y": p[2], "z": p[3], "o": -1, "v": 0.0} for p in self.data["points"]]
        self.dom_at = 0
        self.first = False
        for p in self.players.values():
            p.reset()
            p.alive = False
            p.respawn = now() + (.2 if p.sock else random.random())

    def info(self):
        return {"id": self.id, "name": self.name, "map": self.map, "mode": self.mode, "diff": self.diff, "limit": self.limit,
                "humans": sum(1 for p in self.players.values() if p.sock), "count": len(self.players), "max": self.cap, "size": self.size}

    def full(self):
        return {**self.info(), "left": self.ends - now(), "scores": self.scores, "state": self.state, "pts": self.pts(),
                "players": [p.info() for p in self.players.values()], "smokes": [[s["x"], s["y"], s["z"], s["until"] - now()] for s in self.smokes]}

    def pts(self):
        return [[p["o"], round(p["v"], 2)] for p in self.points] if self.mode == "dom" else []

    def cast(self, o, skip=None):
        f = Socket.frame(json.dumps(o, separators=(",", ":"), ensure_ascii=False))
        for p in self.players.values():
            if p.sock and p is not skip:
                p.sock.raw(f)

    def near(self, o, x, z, skip=None):
        """Évènement local (tir, explosion…) : la grande map ne le relaie qu'aux joueurs proches."""
        self.cast(o, skip)

    def add(self, p, team=None):
        p.room = self
        p.reset()
        if self.mode == "ffa":
            p.team = p.id + 10
        else:
            c = [sum(1 for q in self.players.values() if q.team == t) for t in (0, 1)]
            h = [sum(1 for q in self.players.values() if q.team == t and q.sock) for t in (0, 1)]
            p.team = team if team in (0, 1) else (0 if (h if p.sock else c)[0] <= (h if p.sock else c)[1] else 1)
            if self.size and p.sock:                                    # format fixe : un joueur prend la place d'un bot de son équipe
                for t in (p.team, 1 - p.team):
                    mates = [q for q in self.players.values() if q.team == t and q is not p]
                    if len(mates) < self.size:
                        p.team = t
                        break
                    bot = next((q for q in mates if q.brain), None)
                    if bot:
                        self.remove(bot)
                        p.team = t
                        break
        p.alive = False
        p.respawn = now() + .4
        self.players[p.id] = p
        self.cast({"t": "pj", "p": p.info()}, p)
        p.send({"t": "joined", "you": p.id, "room": self.full()})

    def remove(self, p):
        if self.players.pop(p.id, None):
            p.room = None
            self.cast({"t": "pl", "id": p.id})

    def balance_bots(self):
        """Garde le nombre de bots demandé, en équilibrant les équipes."""
        bots = [p for p in self.players.values() if p.brain]
        humans = len(self.players) - len(bots)
        want = min(self.want_bots, self.cap - humans)
        if len(bots) < want:
            used = {p.name for p in self.players.values()}
            b = Player(random.choice([n for n in BOT_NAMES if n not in used] or BOT_NAMES))
            b.brain = self.BRAIN(self, b, self.diff)
            b.look = {"camo": random.randint(0, 7), "skin": random.randint(0, 5), "head": random.randint(0, 5), "face": random.randint(0, 5),
                      "vest": random.randint(0, 2), "gear": random.randint(0, 4), "pack": random.randint(0, 1), "out": random.choice([0, 0, 0, 0, 0, 1, 2, 3])}
            pr = random.choices(PRIM, [{"Fusil d'assaut": 5, "Pistolet-mitrailleur": 4}.get(WEAPONS[k]["cls"], 2) for k in PRIM])[0]
            b.set_loadout({"p": pr, "po": random.choice(WEAPONS[pr]["optics"]), "s": random.choice(SEC), "g": random.choice(["frag", "frag", "smoke"]),
                           "sup": random.random() < .2, "fin": random.randint(0, 5)})
            bot_card(b)
            self.add(b)
        elif len(bots) > want:
            self.remove(bots[-1])
        elif self.mode != "ffa" and bots:
            c = [[p for p in self.players.values() if p.team == t] for t in (0, 1)]
            big = 0 if len(c[0]) > len(c[1]) else 1
            if abs(len(c[0]) - len(c[1])) > 1:
                mv = [p for p in c[big] if p.brain and not p.alive]
                if mv:
                    mv[0].team = 1 - big
                    self.cast({"t": "pi", "p": mv[0].info()})

    def enemies(self, p):
        return [q for q in self.players.values() if q.team != p.team and q.alive and not (p.brain and "ghost" in q.ch)]

    def arm(self, p, w):
        """Donne une arme tout de suite (panneau secret)."""
        if w in PRIM:
            p.lo.update(p=w, po=WEAPONS[w]["optics"][0], sup=0)
            p.cur = w
            p.send({"t": "arm", "lo": p.lo})
            self.cast({"t": "pi", "p": p.info()})

    # ---- apparition ------------------------------------------------------
    def spawn(self, p):
        foes = self.enemies(p)
        pool = self.data["spawns"]["ffa"] if self.mode == "ffa" else self.data["spawns"]["ab"[p.team]]
        others = [q for q in self.players.values() if q.alive]

        def score(s):
            d = min((math.dist(s[:3], (q.x, q.y, q.z)) for q in foes), default=40)
            c = min((math.dist(s[:3], (q.x, q.y, q.z)) for q in others), default=9)
            return min(d, 34) + random.random() * 8 - (50 if c < 1.4 else 0)
        s = max(pool, key=score)
        p.x, p.y, p.z, p.yaw, p.pitch = s[0], s[1], s[2], s[3], 0
        if self.mode == "ffa":
            p.yaw = math.atan2(p.x, p.z)       # vers le centre
        p.hp, p.alive, p.fl, p.cur = 100, True, 0, p.lo["p"]
        p.nades, p.streak, p.damaged, p.hist = 2, 0, {}, []
        p.dance = None
        p.safe_until, p.moved = now() + 1.8, now()
        if p.brain:
            p.brain.spawned()
        self.cast({"t": "sp", "id": p.id, "x": p.x, "y": p.y, "z": p.z, "yaw": round(p.yaw, 3), "lo": p.lo})

    # ---- dégâts ----------------------------------------------------------
    def damage(self, v, by, dmg, w, head=False, src=None):
        t = now()
        if not v.alive or self.state != "play" or t < v.safe_until or "god" in v.ch:
            return
        if by is not v and "one" in getattr(by, "ch", ()):
            dmg = 999
        if by is not v and by.team == v.team:
            return
        dmg = min(v.hp, max(1, round(dmg)))
        v.hp -= dmg
        v.hurt_at = t
        if by is not v:
            v.damaged[by.id] = v.damaged.get(by.id, 0) + dmg
        dead = v.hp <= 0
        sx, sz = src or (by.x, by.z)
        v.send({"t": "hurt", "hp": v.hp, "by": by.id, "x": round(sx, 1), "z": round(sz, 1), "d": dmg})
        if by is not v:
            by.send({"t": "hit", "id": v.id, "d": dmg, "h": 1 if head else 0, "k": 1 if dead else 0})
        if v.brain:
            v.brain.hurt(by)
        if dead:
            self.kill(v, by, w, head)

    def kill(self, v, by, w, head=False):
        v.alive = False
        v.dance = None
        v.d += 1
        v.respawn = now() + (3.6 if self.mode != "ffa" else 3)
        pts = 0
        if by is not v:
            by.k += 1
            by.streak += 1
            pts = 100 + (50 if head else 0)
            by.score += pts
            if self.mode == "tdm":
                self.scores[by.team] += 1
            for i, d in v.damaged.items():
                q = self.players.get(i)
                if q and q is not by and d >= 30:
                    q.a += 1
                    q.score += 50
                    q.send({"t": "pts", "n": 50, "why": "Assistance"})
        first = by is not v and not self.first
        self.first = self.first or by is not v
        self.cast({"t": "kill", "v": v.id, "by": by.id, "w": w, "h": 1 if head else 0, "pts": pts, "st": by.streak, "fb": 1 if first else 0,
                   "sc": self.scores, "x": round(v.x - by.x, 2), "z": round(v.z - by.z, 2)})
        if self.mode == "tdm" and max(self.scores) >= self.limit:
            self.finish()
        if self.mode == "ffa" and by.k >= self.limit:
            self.finish()

    def set_dance(self, p, name):
        """Lance ou arrête une danse, et prévient les autres joueurs."""
        if name or p.dance:
            p.dance = (name, now(), p.x, p.z) if name else None
            self.cast({"t": "em", "id": p.id, "d": name or ""}, p)

    def fire(self, p, w, ends, hits):
        """Relaie un tir déjà validé et applique ses dégâts."""
        self.set_dance(p, None)
        p.shot_at = now()
        self.near({"t": "f", "id": p.id, "w": w, "e": ends}, p.x, p.z, p)
        wd = WEAPONS[w]
        a, b, m = wd["range"]
        total = {}
        for v, part in hits:
            d = math.dist((p.x, p.y, p.z), (v.x, v.y, v.z))
            k = 1 if d <= a else m if d >= b else 1 + (m - 1) * (d - a) / (b - a)
            dm = wd["dmg"] * p.boost * k * (wd["head"] if part == "h" else .82 if part == "l" else 1)
            o = total.setdefault(v.id, [0, False])
            o[0] += dm
            o[1] = o[1] or part == "h"
        for i, (dm, head) in total.items():
            v = self.foe(i)
            if v:
                self.damage(v, p, dm, w, head)

    def foe(self, i):
        """Cible d'un tir, retrouvée par son numéro."""
        return self.players.get(i)

    def blast(self, w):
        """Dégâts au centre et portée d'une explosion."""
        return (165 if w == "frag" else WEAPONS[w]["dmg"]), 7.5

    def explode(self, x, y, z, by, w="frag"):
        self.near({"t": "ex", "x": round(x, 2), "y": round(y, 2), "z": round(z, 2), **({"b": 1} if w == "bomb" else {})}, x, z)
        top, far = self.blast(w)
        for v in list(self.players.values()):
            if not v.alive:
                continue
            c = (v.x, v.y + 1, v.z)
            d = math.dist((x, y, z), c)
            if d < far and (self.world.clear((x, y + .3, z), c, .3) or self.world.clear((x, y + .3, z), (v.x, v.eye, v.z), .2)):
                self.damage(v, by, top * (1 - d / far) ** .9, w, src=(x, z))

    def throw(self, p, kind, o, v):
        self.nade_n += 1
        self.nades[self.nade_n] = {"k": kind, "p": list(o), "v": list(v), "at": now() + (2.6 if kind == "frag" else 1.9), "by": p}

    def tick_nades(self, dt):
        for i, g in list(self.nades.items()):
            p, v = g["p"], g["v"]
            v[1] -= 13 * dt
            sp = math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2)
            if sp > .05:
                step = sp * dt
                d = [c / sp for c in v]
                t = self.world.ray(*p, *d, step + .08)
                if t < step + .079:
                    # normale trouvée en testant chaque axe
                    n = [0, 0, 0]
                    if d[1] < 0 and self.world.ray(*p, 0, -1, 0, .2) < .2:
                        n = [0, 1, 0]
                    else:
                        L = math.hypot(d[0], d[2]) or 1
                        best = INF_N = (9, 0, 0)
                        for a in range(8):
                            q = a * math.pi / 4
                            r = self.world.ray(p[0], p[1], p[2], math.cos(q), 0, math.sin(q), .5)
                            if r < best[0]:
                                best = (r, math.cos(q), math.sin(q))
                        n = [-best[1], 0, -best[2]] if best is not INF_N and best[0] < .5 else [-d[0] / L, 0, -d[2] / L]
                    dot = sum(a * b for a, b in zip(v, n))
                    fr = .55 if n[1] else .5
                    for a in range(3):
                        v[a] = (v[a] - 1.45 * dot * n[a]) * (fr if not n[a] else 1)
                    for a in range(3):
                        p[a] += d[a] * max(0, t - .08) + n[a] * .02
                else:
                    for a in range(3):
                        p[a] += v[a] * dt
            p[1] = max((self.world.relief.floor(p[0], p[2], p[1] + .3) if self.world.relief else 0) + .06, p[1])
            if now() >= g["at"]:
                del self.nades[i]
                if g["k"] == "frag":
                    self.explode(*p, g["by"])
                else:
                    self.smokes.append({"x": p[0], "y": p[1], "z": p[2], "until": now() + 14, "from": now() + 1})
                    self.near({"t": "smk", "x": round(p[0], 2), "y": round(p[1], 2), "z": round(p[2], 2)}, p[0], p[2])
        self.smokes = [s for s in self.smokes if s["until"] > now()]

    def smoked(self, a, b):
        """Vrai si un nuage de fumée coupe la ligne a → b."""
        for s in self.smokes:
            if s["from"] > now():
                continue
            c = (s["x"], s["y"] + 1.4, s["z"])
            ab = [b[i] - a[i] for i in range(3)]
            L = sum(q * q for q in ab) or 1
            t = max(0, min(1, sum((c[i] - a[i]) * ab[i] for i in range(3)) / L))
            if math.dist(c, [a[i] + ab[i] * t for i in range(3)]) < 2.9:
                return True
        return False

    # ---- domination ------------------------------------------------------
    def tick_dom(self, dt):
        t = now()
        for pt in self.points:
            inside = [[], []]
            for p in self.players.values():
                if p.alive and math.hypot(p.x - pt["x"], p.z - pt["z"]) < 3.8 and abs(p.y - pt["y"]) < 2.4:
                    inside[p.team].append(p)
            a, b = len(inside[0]), len(inside[1])
            if a and b or not (a or b):
                continue
            s, who = (1, inside[0]) if a else (-1, inside[1])
            team = 0 if a else 1
            if pt["o"] == team and pt["v"] * s >= 1:
                continue
            old = pt["v"]
            pt["v"] = max(-1, min(1, old + s * dt / 4.5 * min(1.8, .75 + .35 * len(who))))
            if pt["o"] == 1 - team and pt["v"] * s >= 0:
                pt["o"] = -1
                self.cast({"t": "cap", "n": pt["n"], "o": -1, "by": team})
            if pt["o"] != team and pt["v"] * s >= 1:
                pt["o"] = team
                for q in who:
                    q.score += 200
                    q.send({"t": "pts", "n": 200, "why": "Zone capturée"})
                self.cast({"t": "cap", "n": pt["n"], "o": team, "by": team})
        if t >= self.dom_at:
            self.dom_at = t + 1.6
            for pt in self.points:
                if pt["o"] >= 0:
                    self.scores[pt["o"]] += 1
            self.cast({"t": "sc", "sc": self.scores})
            if max(self.scores) >= self.limit:
                self.finish()

    def finish(self):
        if self.state != "play":
            return
        self.state, self.ends = "end", now() + 13
        self.next = OPEN[(OPEN.index(self.map) + 1) % len(OPEN)]
        board = sorted((p.info() for p in self.players.values()), key=lambda p: (-p["s"], p["d"]))
        self.cast({"t": "end", "sc": self.scores, "board": board, "next": self.next, "left": 13})

    # ---- boucle ----------------------------------------------------------
    def tick(self, dt):
        t = now()
        if any(p.sock for p in self.players.values()):
            self.empty_since = t
        self.balance_bots()
        if self.state == "end":
            if t >= self.ends:
                self.map = self.next
                self.start()
                self.cast({"t": "round", "room": self.full()})
            return
        if t >= self.ends:
            return self.finish()
        for p in list(self.players.values()):
            if not p.alive and p.respawn and t >= p.respawn:
                self.spawn(p)
            if p.alive and p.hp < 100 and t - p.hurt_at > 5:
                p.hp = min(100, p.hp + 22 * dt)
                if p.sock and (int(t * 10) != int((t - dt) * 10) or p.hp >= 100):
                    p.send({"t": "hp", "hp": round(p.hp)})
            if p.brain and p.alive and not self.frozen:
                p.brain.tick(t, dt)
            if self.state != "play":
                return
            if p.alive:
                p.hist.append((t, p.x, p.y, p.z))
                if len(p.hist) > 24:
                    p.hist.pop(0)
        self.tick_nades(dt)
        if self.mode == "dom" and self.state == "play":
            self.tick_dom(dt)
        o = {"t": "s", "n": round(t, 3), "p": [[p.id, round(p.x, 2), round(p.y, 2), round(p.z, 2), round(p.yaw, 3), round(p.pitch, 3), p.fl, p.cur]
                                               for p in self.players.values() if p.alive]}
        if self.nades:
            o["g"] = [[i, g["k"], round(g["p"][0], 2), round(g["p"][1], 2), round(g["p"][2], 2)] for i, g in self.nades.items()]
        if self.mode == "dom":
            o["d"] = self.pts()
        self.cast(o)

    # ---- messages d'un joueur --------------------------------------------
    def message(self, p, m):
        t = now()
        k = m.get("t")
        if k == "s" and p.alive:
            x, y, z = num(m.get("x"), -self.bx, self.bx, p.x), num(m.get("y"), -30, self.by, p.y), num(m.get("z"), -self.bz, self.bz, p.z)
            gap = min(1.0, t - p.moved)
            if math.hypot(x - p.x, z - p.z) > 14 * gap + 1.6 and not p.adm:       # téléportation : on refuse
                p.send({"t": "tp", "x": p.x, "y": p.y, "z": p.z})
                p.moved = t
                return
            p.x, p.y, p.z, p.moved = x, y, z, t
            if p.dance and math.hypot(x - p.dance[2], z - p.dance[3]) > 1.2:
                self.set_dance(p, None)
            p.yaw, p.pitch = num(m.get("yaw"), -1e4, 1e4), num(m.get("pitch"), -1.6, 1.6)
            p.fl = int(num(m.get("fl"), 0, 255))
            if m.get("w") in (p.lo["p"], p.lo["s"], "knife"):
                p.cur = m["w"]
            if y < -15:
                self.kill(p, p, "fall")
        elif k == "f" and p.alive and self.state == "play":
            self.player_fire(p, m, t)
        elif k == "g" and p.alive and p.nades > 0 and self.state == "play":
            o, v = [num(q, -300, 300) for q in m.get("o", [])[:3]], [num(q, -26, 26) for q in m.get("v", [])[:3]]
            if len(o) == 3 and len(v) == 3 and math.dist(o, (p.x, p.eye, p.z)) < 2.5:
                p.nades -= "amm" not in p.ch
                self.throw(p, p.lo["g"], o, v)
                self.near({"t": "gt", "id": p.id}, p.x, p.z)
        elif k == "lo":
            p.set_loadout(m.get("lo"))
            self.cast({"t": "pi", "p": p.info()})
        elif k == "em" and p.alive and self.state == "play":
            if m.get("d") in DANCES or not m.get("d"):
                self.set_dance(p, m.get("d"))
        elif k == "rl" and p.alive:
            self.near({"t": "rl", "id": p.id}, p.x, p.z, p)
        elif k == "say":
            s = clean(m.get("s", ""), 120)
            if s:
                self.cast({"t": "say", "id": p.id, "s": s})
        elif k == "team" and self.mode != "ffa" and self.state == "play":
            mine = sum(1 for q in self.players.values() if q.team == p.team and q.sock)
            other = sum(1 for q in self.players.values() if q.team != p.team and q.sock)
            if other <= mine:
                if p.alive:
                    self.kill(p, p, "team")
                p.team = 1 - p.team
                self.cast({"t": "pi", "p": p.info()})

    def armed(self, p, w):
        return w in (p.lo["p"], p.lo["s"], "knife")

    def spend(self, p, w):
        """Consomme une balle. Les modes par équipes laissent le joueur compter les siennes."""
        return True

    def player_fire(self, p, m, t):
        w = m.get("w")
        if not self.armed(p, w):
            return
        wd = WEAPONS[w]
        p.tokens = min(3.0, p.tokens + (t - p.tok_at) * wd["rpm"] / 60 * 1.12)
        p.tok_at = t
        if p.tokens < 1:
            return
        p.tokens -= 1
        if not self.spend(p, w):
            return
        p.cur = w
        p.safe_until = 0
        o = [num(q, -300, 300) for q in m.get("o", [])[:3]]
        if len(o) < 3 or math.dist(o, (p.x, p.eye, p.z)) > 2.2:
            return
        ends = [[round(num(c, -500, 500), 2) for c in e[:3]] for e in m.get("e", [])[:wd["pellets"]] if isinstance(e, list) and len(e) >= 3]
        hits = []
        for h in m.get("h", [])[:wd["pellets"]]:
            if not isinstance(h, list) or len(h) < 5:
                continue
            v = self.foe(h[0])
            if not v or not v.alive or v.team == p.team:
                continue
            q = [num(c, -300, 300) for c in h[2:5]]
            near = any(math.hypot(q[0] - a[1], q[2] - a[3]) < (2.6 if v.car else 1.5) and -1 < q[1] - a[2] < v.tall for a in (v.car and [(0, v.x, v.y, v.z)] or v.hist))
            if not near or not self.world.clear(o, q, .45):
                continue
            if w == "knife" and math.dist(o, q) > 3.2:
                continue
            hits.append((v, h[1]))
        if w == "knife" and hits:
            v = hits[0][0]
            back = math.cos(p.yaw - v.yaw) > .35       # même orientation = dans le dos
            self.near({"t": "f", "id": p.id, "w": w, "e": []}, p.x, p.z, p)
            return self.damage(v, p, 150 if back else wd["dmg"], w)
        self.fire(p, w, ends, hits)
