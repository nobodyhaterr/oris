"""ORIS : serveur de jeu (Python seul, aucune dépendance).

Sert les fichiers du jeu et les parties multijoueurs sur le même port.
    python server.py [port] [--open]
"""
import asyncio
import base64
import ctypes
import gzip
import hashlib
import json
import math
import mimetypes
import os
import random
import re
import socket
import struct
import sys
import time
import urllib.request
import webbrowser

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
OPEN = [k for k, m in MAPS.items() if not m.get("br") or os.environ.get("ORIS_DEV")]   # L'Île reste cachée tant que son mode n'est pas prêt
MODES = {"tdm": ("Match à mort par équipes", 60), "ffa": ("Mêlée générale", 25), "dom": ("Domination", 200)}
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
class Player:
    n = 0

    def __init__(self, name, sock=None):
        Player.n += 1
        self.id = Player.n
        self.name, self.sock = name, sock
        self.look, self.room, self.brain = {}, None, None
        self.lo = {"p": "m4", "po": "reddot", "s": "glock", "so": "iron", "g": "frag", "sup": 0, "fin": 0}
        self.team = 0
        self.x = self.y = self.z = self.yaw = self.pitch = 0.0
        self.fl, self.cur, self.hp, self.alive = 0, "m4", 100, False
        self.hist = []
        self.moved = 0
        self.dance = None            # (nom, début, x, z)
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
        o = {"id": self.id, "n": self.name, "tm": self.team, "look": self.look, "lo": self.lo, "bot": 1 if self.brain else 0,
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

    def set_look(self, d):
        if isinstance(d, dict):
            self.look = {k: int(num(d.get(k), 0, 20)) for k in ("camo", "skin", "head", "face", "vest", "gear", "pack")}


# ==========================================================================
#  Une partie
# ==========================================================================
class Room:
    n = 0

    def __init__(self, name, map, mode, bots, diff, minutes, limit=0):
        Room.n += 1
        self.id = Room.n
        self.name, self.map, self.mode = name, map, mode
        self.want_bots, self.diff, self.minutes = bots, diff, minutes
        self.limit = limit or MODES[mode][1]
        self.players = {}
        self.empty_since = now()
        self.start()

    # ---- cycle de vie ----------------------------------------------------
    def start(self):
        self.world = WORLDS[self.map]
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
                "humans": sum(1 for p in self.players.values() if p.sock), "count": len(self.players), "max": MAX_PLAYERS}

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

    def add(self, p, team=None):
        p.room = self
        p.reset()
        if self.mode == "ffa":
            p.team = p.id + 10
        else:
            c = [sum(1 for q in self.players.values() if q.team == t) for t in (0, 1)]
            h = [sum(1 for q in self.players.values() if q.team == t and q.sock) for t in (0, 1)]
            p.team = team if team in (0, 1) else (0 if (h if p.sock else c)[0] <= (h if p.sock else c)[1] else 1)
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
        want = min(self.want_bots, MAX_PLAYERS - humans)
        if len(bots) < want:
            used = {p.name for p in self.players.values()}
            b = Player(random.choice([n for n in BOT_NAMES if n not in used] or BOT_NAMES))
            b.brain = Brain(self, b, self.diff)
            b.look = {"camo": random.randint(0, 7), "skin": random.randint(0, 5), "head": random.randint(0, 5), "face": random.randint(0, 5),
                      "vest": random.randint(0, 2), "gear": random.randint(0, 4), "pack": random.randint(0, 1)}
            pr = random.choices(PRIM, [5, 5, 4, 2, 2, 2])[0]
            b.set_loadout({"p": pr, "po": random.choice(WEAPONS[pr]["optics"]), "s": random.choice(SEC), "g": random.choice(["frag", "frag", "smoke"]),
                           "sup": random.random() < .2, "fin": random.randint(0, 5)})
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
        return [q for q in self.players.values() if q.team != p.team and q.alive]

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
        if not v.alive or self.state != "play" or t < v.safe_until:
            return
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
        self.cast({"t": "f", "id": p.id, "w": w, "e": ends}, p)
        wd = WEAPONS[w]
        a, b, m = wd["range"]
        total = {}
        for v, part in hits:
            d = math.dist((p.x, p.y, p.z), (v.x, v.y, v.z))
            k = 1 if d <= a else m if d >= b else 1 + (m - 1) * (d - a) / (b - a)
            dm = wd["dmg"] * k * (wd["head"] if part == "h" else .82 if part == "l" else 1)
            o = total.setdefault(v.id, [0, False])
            o[0] += dm
            o[1] = o[1] or part == "h"
        for i, (dm, head) in total.items():
            v = self.players.get(i)
            if v:
                self.damage(v, p, dm, w, head)

    def explode(self, x, y, z, by):
        self.cast({"t": "ex", "x": round(x, 2), "y": round(y, 2), "z": round(z, 2)})
        for v in list(self.players.values()):
            if not v.alive:
                continue
            c = (v.x, v.y + 1, v.z)
            d = math.dist((x, y, z), c)
            if d < 7.5 and (self.world.clear((x, y + .3, z), c, .3) or self.world.clear((x, y + .3, z), (v.x, v.eye, v.z), .2)):
                self.damage(v, by, 165 * (1 - d / 7.5) ** .9, "frag", src=(x, z))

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
            p[1] = max(.06, p[1])
            if now() >= g["at"]:
                del self.nades[i]
                if g["k"] == "frag":
                    self.explode(*p, g["by"])
                else:
                    self.smokes.append({"x": p[0], "y": p[1], "z": p[2], "until": now() + 14, "from": now() + 1})
                    self.cast({"t": "smk", "x": round(p[0], 2), "y": round(p[1], 2), "z": round(p[2], 2)})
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
        ids = [k for k in OPEN if not MAPS[k].get("br")]
        self.next = ids[(ids.index(self.map) + 1) % len(ids)]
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
            if p.brain and p.alive:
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
            x, y, z = num(m.get("x"), -60, 60, p.x), num(m.get("y"), -30, 40, p.y), num(m.get("z"), -60, 60, p.z)
            gap = min(1.0, t - p.moved)
            if math.hypot(x - p.x, z - p.z) > 14 * gap + 1.6:       # téléportation : on refuse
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
            o, v = [num(q, -80, 80) for q in m.get("o", [])[:3]], [num(q, -26, 26) for q in m.get("v", [])[:3]]
            if len(o) == 3 and len(v) == 3 and math.dist(o, (p.x, p.eye, p.z)) < 2.5:
                p.nades -= 1
                self.throw(p, p.lo["g"], o, v)
                self.cast({"t": "gt", "id": p.id})
        elif k == "lo":
            p.set_loadout(m.get("lo"))
            self.cast({"t": "pi", "p": p.info()})
        elif k == "em" and p.alive and self.state == "play":
            if m.get("d") in DANCES or not m.get("d"):
                self.set_dance(p, m.get("d"))
        elif k == "rl" and p.alive:
            self.cast({"t": "rl", "id": p.id}, p)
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

    def player_fire(self, p, m, t):
        w = m.get("w")
        if w not in (p.lo["p"], p.lo["s"], "knife"):
            return
        wd = WEAPONS[w]
        p.tokens = min(3.0, p.tokens + (t - p.tok_at) * wd["rpm"] / 60 * 1.12)
        p.tok_at = t
        if p.tokens < 1:
            return
        p.tokens -= 1
        p.cur = w
        p.safe_until = 0
        o = [num(q, -80, 80) for q in m.get("o", [])[:3]]
        if len(o) < 3 or math.dist(o, (p.x, p.eye, p.z)) > 2.2:
            return
        ends = [[round(num(c, -300, 300), 2) for c in e[:3]] for e in m.get("e", [])[:wd["pellets"]] if isinstance(e, list) and len(e) >= 3]
        hits = []
        for h in m.get("h", [])[:wd["pellets"]]:
            if not isinstance(h, list) or len(h) < 5:
                continue
            v = self.players.get(h[0])
            if not v or not v.alive or v.team == p.team:
                continue
            q = [num(c, -80, 80) for c in h[2:5]]
            near = any(math.hypot(q[0] - a[1], q[2] - a[3]) < 1.5 and -1 < q[1] - a[2] < 2.9 for a in v.hist)
            if not near or not self.world.clear(o, q, .45):
                continue
            if w == "knife" and math.dist(o, q) > 3.2:
                continue
            hits.append((v, h[1]))
        if w == "knife" and hits:
            v = hits[0][0]
            back = math.cos(p.yaw - v.yaw) > .35       # même orientation = dans le dos
            self.cast({"t": "f", "id": p.id, "w": w, "e": []}, p)
            return self.damage(v, p, 150 if back else wd["dmg"], w)
        self.fire(p, w, ends, hits)


# ==========================================================================
#  Serveur
# ==========================================================================
ROOMS = {}
LOBBY = set()


def rooms_msg():
    return {"t": "rooms", "rooms": [r.info() for r in ROOMS.values()]}


def lan_ips():
    ips = set()
    try:
        ips.update(i[4][0] for i in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET))
    except OSError:
        pass
    try:                                    # aucune donnée envoyée : choisit seulement l'interface
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("192.0.2.1", 9))
        main = s.getsockname()[0]
        s.close()
        ips.discard(main)
        return [main] + sorted(i for i in ips if not i.startswith("127."))
    except OSError:
        return sorted(i for i in ips if not i.startswith("127."))


async def play(sock, port):
    p = Player("Recrue", sock)
    sock.send({"t": "hello", "id": p.id, "weapons": WEAPONS, "modes": {k: v[0] for k, v in MODES.items()},
               "maps": [{"id": m["id"], "name": m["name"], "desc": m["desc"]} for m in (MAPS[k] for k in OPEN)],
               "urls": [f"http://{i}:{port}" for i in lan_ips()]})
    sock.send(rooms_msg())
    LOBBY.add(p)
    budget, at = 240.0, now()
    try:
        while (raw := await sock.recv()) is not None:
            budget = min(240, budget + (now() - at) * 160)
            at = now()
            budget -= 1
            if budget < 0:
                continue
            try:
                m = json.loads(raw)
            except ValueError:
                continue
            if not isinstance(m, dict):
                continue
            k = m.get("t")
            if k == "ping":
                sock.send({"t": "pong", "c": m.get("c"), "n": round(now(), 3)})
            elif k == "me":
                p.name = clean(m.get("name", ""), 16) or "Recrue"
                p.set_look(m.get("look"))
                p.set_loadout(m.get("lo"))
                if p.room:
                    p.room.cast({"t": "pi", "p": p.info()})
            elif k == "create" and not p.room and len(ROOMS) < 12:
                mode = m.get("mode") if m.get("mode") in MODES else "tdm"
                r = Room(clean(m.get("name", ""), 28) or f"Partie de {p.name}", m.get("map") if m.get("map") in OPEN else "qasr", mode,
                         int(num(m.get("bots"), 0, 15)), int(num(m.get("diff"), 0, 2)), num(m.get("minutes"), 3, 30, 10))
                ROOMS[r.id] = r
                LOBBY.discard(p)
                r.add(p)
            elif k == "join" and not p.room:
                r = ROOMS.get(m.get("id"))
                if not r or sum(1 for q in r.players.values() if q.sock) >= MAX_PLAYERS:
                    sock.send({"t": "err", "s": "Cette partie n'est plus disponible."})
                    continue
                if len(r.players) >= MAX_PLAYERS:
                    r.remove(next(q for q in r.players.values() if q.brain))
                LOBBY.discard(p)
                r.add(p)
            elif k == "leave" and p.room:
                p.room.remove(p)
                LOBBY.add(p)
                sock.send(rooms_msg())
            elif p.room:
                try:
                    p.room.message(p, m)
                except (TypeError, ValueError, KeyError, IndexError, AttributeError):
                    pass            # message mal formé : ignoré
    except (asyncio.IncompleteReadError, ConnectionError, OSError):
        pass
    finally:
        LOBBY.discard(p)
        if p.room:
            p.room.remove(p)
        sock.close()


KINDS = {".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8", ".json": "application/json", ".webp": "image/webp", ".bin": "application/octet-stream"}
ZIP = {}                                     # chemin -> (version, contenu compressé), calculé une seule fois


async def static(path, hd):
    """Réponse complète pour un fichier : version (ETag), cache du navigateur et compression."""
    m = re.fullmatch(r"/maps/(\w+)\.json", path)
    f = os.path.normpath(os.path.join(PUBLIC, "index.html" if path == "/" else path.lstrip("/")))
    if m and m[1] in MAPS:
        ext, tag, read = ".json", f"m{MAP_TAG}", lambda: json.dumps(MAPS[m[1]], separators=(",", ":")).encode()
    elif f.startswith(PUBLIC + os.sep) and os.path.isfile(f):
        st = os.stat(f)
        ext, tag = os.path.splitext(f)[1], f"{st.st_mtime_ns:x}-{st.st_size:x}"

        def read():
            with open(f, "rb") as fh:
                return fh.read()
    else:
        return b"HTTP/1.1 404 Not Found\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: 11\r\nConnection: close\r\n\r\nIntrouvable"
    # matières, ciels et sons changent rarement : gardés une journée. Le reste est revérifié à chaque visite.
    keep = "public, max-age=86400" if re.match(r"/(tex|sky|snd|img)/", path) else "no-cache"
    top = f"ETag: \"{tag}\"\r\nCache-Control: {keep}\r\nVary: Accept-Encoding\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n"
    if tag in hd.get("if-none-match", ""):
        return f"HTTP/1.1 304 Not Modified\r\n{top}\r\n".encode()
    kind = KINDS.get(ext) or mimetypes.guess_type(f)[0] or "application/octet-stream"
    if ext in (".js", ".css", ".html", ".json", ".bin") and "gzip" in hd.get("accept-encoding", ""):
        if ZIP.get(path, ("",))[0] != tag:   # hors de la boucle de jeu : la partie en cours ne saccade pas
            ZIP[path] = (tag, await asyncio.to_thread(lambda: gzip.compress(read(), 6)))
        body, top = ZIP[path][1], top + "Content-Encoding: gzip\r\n"
    else:
        body = read()
    return f"HTTP/1.1 200 OK\r\nContent-Type: {kind}\r\nContent-Length: {len(body)}\r\n{top}\r\n".encode() + body


async def client(reader, writer):
    port = writer.get_extra_info("sockname")[1]
    try:
        head = (await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 10)).decode("latin1").split("\r\n")
        method, path = head[0].split(" ")[:2]
        hd = {a.lower(): b.strip() for a, _, b in (line.partition(":") for line in head[1:] if line)}
        if hd.get("upgrade", "").lower() == "websocket" and "sec-websocket-key" in hd:
            key = base64.b64encode(hashlib.sha1((hd["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()).decode()
            writer.write(f"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {key}\r\n\r\n".encode())
            s = writer.get_extra_info("socket")
            if s:
                s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            return await play(Socket(reader, writer), port)
        path = path.split("?")[0]
        if method != "GET":
            out = b"HTTP/1.1 405 Method Not Allowed\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
        else:
            out = await static(path, hd)
        writer.write(out)
        await writer.drain()
    except (asyncio.IncompleteReadError, asyncio.TimeoutError, asyncio.LimitOverrunError, ConnectionError, ValueError, OSError):
        pass
    finally:
        try:
            writer.close()
        except OSError:
            pass


async def loop():
    last = nxt = now()
    lobby_at = 0
    while True:
        nxt += TICK
        await asyncio.sleep(max(0, nxt - now()))
        t = now()
        if t - nxt > .5:
            nxt = t
        dt, last = min(.1, t - last), t
        for r in list(ROOMS.values()):
            try:
                r.tick(dt)
            except Exception:                # une partie en erreur ne doit pas arrêter le serveur
                import traceback
                traceback.print_exc()
            if t - r.empty_since > 12:
                del ROOMS[r.id]
        if t > lobby_at:
            lobby_at = t + 1.5
            for p in list(LOBBY):
                p.send(rooms_msg())


def already_running(port):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=1) as r:
            return b"<title>ORIS</title>" in r.read(1500)
    except Exception:
        return False


async def main():
    args = [a for a in sys.argv[1:] if a != "--open"]
    show = "--open" in sys.argv
    first = int(args[0]) if args else int(os.environ.get("PORT", 8080))
    if sys.platform == "win32":
        ctypes.windll.winmm.timeBeginPeriod(1)       # minuterie précise pour les 30 mises à jour/s
    srv = None
    for port in range(first, first + 10):
        try:
            srv = await asyncio.start_server(client, "0.0.0.0", port, limit=65536)
            break
        except OSError:
            if already_running(port):
                print(f"Le jeu tourne déjà sur http://localhost:{port}")
                if show:
                    webbrowser.open(f"http://localhost:{port}")
                return
    if srv is None:
        print(f"Aucun port libre entre {first} et {first + 9}.")
        return
    if show:
        webbrowser.open(f"http://localhost:{port}")
    print("\n  ORIS : serveur prêt\n")
    print(f"  Sur ce PC          http://localhost:{port}")
    for i in lan_ips():
        print(f"  Pour tes amis      http://{i}:{port}")
    print("\n  Garde cette fenêtre ouverte pendant la partie.\n", flush=True)
    async with srv:
        await loop()


if __name__ == "__main__":
    if sys.stdout and hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
