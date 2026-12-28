"""Groupes d'amis : on invite par pseudo, on se voit dans le menu, et le chef lance la partie pour tout le monde.

Un groupe vit tant que ses joueurs sont connectés : il n'est enregistré nulle part."""
import unicodedata

MAX = 4                 # joueurs par groupe
ONLINE = {}             # id -> joueur connecté, en partie ou dans le menu


def flat(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s or "").lower() if c.isalnum())


class Party:
    n = 0

    def __init__(self, lead):
        Party.n += 1
        self.id, self.lead, self.members = Party.n, lead, [lead]
        lead.party = self

    def card(self, p):
        r = p.room
        return {"id": p.id, "n": p.name, "look": p.look, "lo": p.lo, "sk": p.sk, "cd": p.card,
                "room": r.id if r else 0, "map": r.map if r else "", "mode": r.mode if r else ""}

    def cast(self):
        o = {"t": "party", "id": self.id, "lead": self.lead.id, "m": [self.card(q) for q in self.members]}
        for q in self.members:
            q.send(o)


def online(p):
    ONLINE[p.id] = p
    p.party, p.invited = None, set()


def offline(p):
    leave(p)
    ONLINE.pop(p.id, None)


def leave(p, quiet=False):
    g = p.party
    if not g:
        return
    p.party = None
    if p in g.members:
        g.members.remove(p)
    if not quiet:
        p.send({"t": "party", "id": 0})
    if len(g.members) == 1:                                  # seul : le groupe disparaît
        q = g.members[0]
        q.party = None
        q.send({"t": "party", "id": 0})
        q.send({"t": "ann", "s": f"{p.name} a quitté le groupe"})
    elif g.members:
        if g.lead is p:
            g.lead = g.members[0]
        g.cast()


def invite(p, name):
    """Invite tous les joueurs connectés qui portent ce pseudo. Rend le texte à afficher à celui qui invite."""
    want = flat(name)
    if not want:
        return "Écris le pseudo de ton ami."
    found = [q for q in ONLINE.values() if q is not p and q.sock and flat(q.name) == want]
    if not found:
        return f"Personne ne joue sous le pseudo « {name.strip()[:16]} » en ce moment."
    if p.party and len(p.party.members) >= MAX:
        return f"Ton groupe est complet ({MAX} joueurs)."
    sent = 0
    for q in found:
        if p.party and q in p.party.members:
            continue
        p.invited.add(q.id)
        q.send({"t": "pinv", "id": p.id, "n": p.name})
        sent += 1
    return f"Invitation envoyée à {found[0].name}" if sent else f"{found[0].name} est déjà dans ton groupe."


def accept(p, lead_id):
    q = ONLINE.get(lead_id)
    if not q or p.id not in q.invited:
        return "Cette invitation n'est plus valable."
    q.invited.discard(p.id)
    if p.party and p.party is q.party:
        return None
    g = q.party or Party(q)
    if len(g.members) >= MAX:
        return "Ce groupe est déjà complet."
    leave(p, quiet=True)
    g.members.append(p)
    p.party = g
    g.cast()
    for m in g.members:
        if m is not p:
            m.send({"t": "ann", "s": f"{p.name} a rejoint le groupe"})
    return None


def kick(p, who):
    g = p.party
    if not g or g.lead is not p:
        return
    q = next((m for m in g.members if m.id == who and m is not p), None)
    if q:
        leave(q)
        q.send({"t": "ann", "s": "Tu as été retiré du groupe"})


def update(p):
    """Le joueur a changé de pseudo, de tenue ou d'arme : ses amis le voient tout de suite."""
    if p.party:
        p.party.cast()


def followers(p):
    """Membres du groupe qui suivent le chef dans sa partie : ceux qui sont encore au menu."""
    g = p.party
    if not g or g.lead is not p:
        return []
    return [m for m in g.members if m is not p and not m.room and m.sock]
