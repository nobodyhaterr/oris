"""Panneau secret. C'est le serveur qui décide : le navigateur ne fait que demander.

Il s'ouvre avec le bon pseudo et le bon mot tapé dans le chat. Le mot peut être changé sans toucher au code,
avec la variable d'environnement ORIS_ADMIN de l'hébergeur."""
import math
import os
import random
import unicodedata

from game import WEAPONS, now

NAME = "nobodyhaterr"
WORD = os.environ.get("ORIS_ADMIN", "admin").strip().lower()
CHEATS = {"god", "one", "amm", "fly", "fast", "ghost"}


def flat(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s).lower() if c.isalnum())


def owner(p):
    return flat(p.name) == NAME


def asks(p, s):
    """Le message est-il le mot de passe du panneau ? Vrai : il ne part pas dans le chat."""
    if not isinstance(s, str) or not owner(p) or s.strip().lower().lstrip("/") != WORD:
        return False
    p.adm = True
    p.send({"t": "adm", "ch": sorted(p.ch)})
    return True


def place(r, p, x, y, z):
    p.x, p.y, p.z, p.moved = x, y, z, now()
    p.peak = y
    p.send({"t": "tp", "x": round(x, 2), "y": round(y, 2), "z": round(z, 2)})


def command(r, p, m):
    """Ordre du panneau. r : partie en cours, p : joueur, m : message {o: ordre, v: valeur}."""
    o, v, br = m.get("o"), m.get("v"), r.mode == "br"
    live = p.alive and r.state == "play"
    if o == "ch" and v in CHEATS:
        p.ch ^= {v}
        p.send({"t": "adm", "ch": sorted(p.ch)})
    elif o == "heal" and live:
        p.hp = 100
        p.send({"t": "hp", "hp": 100})
    elif o == "ice":
        r.frozen = not r.frozen
        r.cast({"t": "ann", "s": "Les bots sont figés" if r.frozen else "Les bots repartent"})
    elif o == "bots" and not br:
        r.want_bots = max(0, min(15, r.want_bots + (1 if v == 1 else -1)))
        p.send({"t": "ann", "s": f"{r.want_bots} bot{'s' if r.want_bots > 1 else ''} dans la partie"})
    elif o == "wipe" and r.state == "play" and getattr(r, "phase", "") != "wait":
        for q in [q for q in r.players.values() if q.brain and q.alive and q.team != p.team]:
            if r.state == "play":
                r.kill(q, p, p.cur)
    elif o == "win" and r.state == "play" and getattr(r, "phase", "") != "wait":
        if br:
            for q in [q for q in r.players.values() if q.alive and q.team != p.team]:
                if r.state == "play":
                    r.kill(q, p, p.cur)
        else:
            if r.mode == "ffa":
                p.score = max(q.score for q in r.players.values()) + 100
            else:
                r.scores[p.team] = max(r.scores) + 1
            r.finish()
    elif o == "tp" and live and getattr(p, "air", 0) != 1 and not getattr(p, "ride", None):      # possible en pleine chute, pas depuis le bus
        if v == "boss":
            b = getattr(r, "boss", None)
            if b:
                p.air = 0
                place(r, p, *b.home[:1], b.home[1] + .3, b.home[2])
            return
        foes = [q for q in r.players.values() if q.alive and q.team != p.team and not getattr(q, "air", 0)]
        if foes:
            q = min(foes, key=lambda q: math.dist((q.x, q.y, q.z), (p.x, p.y, p.z)))
            p.air = 0
            place(r, p, q.x + math.sin(q.yaw) * 1.6, q.y + .15, q.z + math.cos(q.yaw) * 1.6)       # juste derrière lui
        else:
            p.send({"t": "ann", "s": "Aucun ennemi au sol"})
    elif o == "arm" and live:
        r.arm(p, v)
    elif o == "zone" and br and getattr(r, "zone", None):
        t, z = now(), r.zone
        if t < z["s"] < t + 1e5:
            z["e"], z["s"] = t + z["e"] - z["s"], t
            r.cast({"t": "zn", "zn": r.zone_msg(t)})
    elif o == "say" and isinstance(v, str) and v.strip():
        r.cast({"t": "ann", "s": " ".join(v.split())[:90]})
    elif o == "surprise" and live and br:                                  # pluie de butin autour du joueur
        for w in random.sample(["scar", "therm", "gl", "m249", "benelli", "svd", "m24", "bow"], 5):
            r.drop(w, WEAPONS[w]["mag"], 3, p.x, p.y, p.z, -1, 4.0)
            r.drop("a_" + WEAPONS[w]["ammo"], 60, 0, p.x, p.y, p.z, -1, 4.0)
        for w, n in (("kit", 2), ("jet", 1), ("frag", 3), ("bomb", 2), ("grap", 10)):
            r.drop(w, n, 0, p.x, p.y, p.z, -1, 4.0)
