"""Réseau de chemins de L'Île, calculé à l'avance : `python3 nav.py` lit ile.json et écrit ile_nav.bin.

Grille de 50 cm partout où l'on tient debout, puis simplification en points de passage reliés en ligne droite.
Les itinéraires longs suivent des repères : pour chacun, on garde la prochaine étape depuis chaque point.
Affiche aussi les butins qu'on ne peut pas atteindre à pied.
"""
import array
import hashlib
import heapq
import json
import math
import os
import sys
import time
import zlib

from world import STEP, World

ROOT = os.path.dirname(os.path.abspath(__file__))
FILE = os.path.join(ROOT, "ile_nav.bin")
MARKS = 72                          # nombre de repères


def line(w, a, b, r=.28):
    """Vrai si l'on marche tout droit de a à b."""
    d = math.hypot(b[0] - a[0], b[2] - a[2])
    y, n = a[1], max(1, math.ceil(d / .3))
    for i in range(1, n + 1):
        x, z = a[0] + (b[0] - a[0]) * i / n, a[2] + (b[2] - a[2]) * i / n
        g = w.ground(x, z, y + STEP)
        if abs(g - y) > STEP + .04 or w.blocked(x, z, g, r):
            return False
        y = g
    return abs(y - b[1]) < .3


S = .5                              # pas de la grille


def grid(w, box=None):
    nodes, cells, rel = [], {}, w.relief
    x0, z0, x1, z1 = [math.floor(v / S) for v in box or (-w.hx, -w.hz, w.hx, w.hz)]
    for ix in range(x0, x1):
        for iz in range(z0, z1):
            x, z = (ix + .5) * S, (iz + .5) * S
            h = rel.h(x, z)
            odd = (math.floor(x / 4), math.floor(z / 4)) in rel.odd
            low = -30 if odd and (rel.void(x, z, rel.under) or rel.void(x, z, rel.holes)) else h     # galeries sous le terrain
            tops = {round(h, 3)} if h > -1.0 and not (odd and rel.void(x, z, rel.holes)) else set()
            for i in w.near(x, z):
                bx, bz, y0, y1, hw, hd, c, s = w.boxes[i]
                px, pz = x - bx, z - bz
                if y1 > low and abs(px * c - pz * s) <= hw and abs(px * s + pz * c) <= hd:
                    tops.add(round(y1, 3))
            for y in tops:
                if not w.blocked(x, z, y):
                    cells.setdefault((ix, iz), []).append(len(nodes))
                    nodes.append((x, y, z))
    links = [[] for _ in nodes]
    for (ix, iz), ids in cells.items():
        bare = not w.near((ix + .5) * S, (iz + .5) * S)
        for dx, dz in ((1, 0), (0, 1), (1, 1), (1, -1)):
            for j in cells.get((ix + dx, iz + dz), ()):
                for i in ids:
                    if abs(nodes[i][1] - nodes[j][1]) < 1.5 and (bare and not w.near((ix + dx + .5) * S, (iz + dz + .5) * S) or line(w, nodes[i], nodes[j], .3)):
                        c = math.hypot(dx, dz) * S
                        links[i].append((j, c))
                        links[j].append((i, c))
    return nodes, cells, links


def flood(links, start):
    seen, stack = {start}, [start]
    while stack:
        for j, _ in links[stack.pop()]:
            if j not in seen:
                seen.add(j)
                stack.append(j)
    return seen


def nearest(nodes, cells, x, y, z, ok, r=3):
    ix, iz = math.floor(x / S), math.floor(z / S)
    c = [(math.hypot(nodes[i][0] - x, nodes[i][2] - z) + max(0, abs(nodes[i][1] - y) - 1) * 9, i) for a in range(-r, r + 1) for b in range(-r, r + 1) for i in cells.get((ix + a, iz + b), ()) if ok is None or i in ok]
    return min(c, default=(1e9, None))


def main():
    t = time.time()
    d = json.load(open(os.path.join(ROOT, "ile.json"), encoding="utf-8"))
    w = World(d, nav=False)
    nodes, cells, links = grid(w)
    print(f"{len(nodes)} points d'appui, {time.time() - t:.0f} s", flush=True)
    seen = flood(links, nearest(nodes, cells, *d["spawns"]["a"][0][:3], None)[1])
    bad, roof = [], 0
    for q in d["loot"]:
        k = nearest(nodes, cells, *q[:3], seen)
        if k[0] > 1.9:
            if q[1] - w.relief.h(q[0], q[2]) > 2.4 and w.ray(q[0], q[1] + .5, q[2], 0, 1, 0, 60) > 59:
                roof += 1                                       # toit réservé au parachute
            else:
                bad.append(q)
    print(f"{len(seen)} joignables. Butins : {roof} sur des toits a parachute, {len(bad)} a revoir", flush=True)
    for q in bad:
        print("  revoir", q, "sol", round(w.relief.h(q[0], q[2]), 2), "bloque" if w.blocked(q[0], q[2], q[1]) else "")
    levels = {}
    for i in seen:
        n = nodes[i]
        if abs(n[0] + 7) < 11 and abs(n[2] + 13) < 9:
            levels[round(n[1] / 4.2)] = levels.get(round(n[1] / 4.2), 0) + 1
    print("Tour ORIS, points par etage :", [levels.get(i, 0) for i in range(15)])
    if "-v" in sys.argv:
        return

    # simplification : un point garde tous ceux qui sont à moins de R pas de lui
    keep, owner = [], {}
    order = sorted(seen, key=lambda i: (len(links[i]) < 7, (nodes[i][0] * 7 + nodes[i][2] * 13) % 5))
    for i in order:
        if i in owner:
            continue
        R = 4.6 if not w.near(nodes[i][0], nodes[i][2]) else 2.4
        k, heap, done = len(keep), [(0, i)], set()
        keep.append(i)
        while heap:
            c, a = heapq.heappop(heap)
            if a in done:
                continue
            done.add(a)
            if a not in owner or owner[a][1] > c:
                owner[a] = (k, c)
            for j, e in links[a]:
                if c + e <= R and j not in done:
                    heapq.heappush(heap, (c + e, j))
    pts = [nodes[i] for i in keep]
    used = {i: k for k, i in enumerate(keep)}
    pairs = {}
    for a in seen:
        for b, _ in links[a]:
            p, q = owner[a][0], owner[b][0]
            if p < q and (c := owner[a][1] + owner[b][1]) < pairs.get((p, q), (1e9,))[0]:
                pairs[(p, q)] = (c, a, b)
    out = [{} for _ in pts]

    def join(p, q):
        a, b = pts[p], pts[q]
        c = round(math.hypot(a[0] - b[0], a[2] - b[2]) + abs(a[1] - b[1]) * .4, 2)
        out[p][q] = out[q][p] = c

    def trail(a, k):                                            # descend vers le point gardé
        goal, cost, came, heap = keep[k], {a: 0}, {}, [(0, a)]
        while heap:
            c, i = heapq.heappop(heap)
            if i == goal:
                break
            for j, e in links[i]:
                if c + e < cost.get(j, 1e9) and c + e < 9:
                    cost[j], came[j] = c + e, i
                    heapq.heappush(heap, (c + e, j))
        path = [goal]
        while path[-1] != a:
            if path[-1] not in came:
                return None
            path.append(came[path[-1]])
        return path[::-1]

    def add(i):
        if i not in used:
            used[i] = len(pts)
            pts.append(nodes[i])
            out.append({})
        return used[i]
    for (p, q), (_, a, b) in pairs.items():
        if line(w, pts[p], pts[q]) and line(w, pts[q], pts[p]):
            join(p, q)
            continue
        u, v = trail(a, p), trail(b, q)
        if not u or not v:
            continue
        way = u[::-1] + v                                       # chemin complet, puis on tire la corde
        i = 0
        while i < len(way) - 1:
            j = len(way) - 1
            while j > i + 1 and not (line(w, nodes[way[i]], nodes[way[j]]) and line(w, nodes[way[j]], nodes[way[i]])):
                j -= 1
            join(add(way[i]), add(way[j]))
            i = j
    start = flood([[(j, 0) for j in o] for o in out], 0)
    print(f"{len(pts)} points de passage, {len(start)} relies entre eux, {sum(len(o) for o in out) // 2} liaisons, {time.time() - t:.0f} s")
    num = {k: i for i, k in enumerate(sorted(start))}
    pts = [[round(c, 2) for c in pts[k]] for k in num]
    net = [sorted((num[j], e) for j, e in out[k].items()) for k in num]

    def spread(a):                                              # distance et prochaine étape vers `a`, depuis partout
        cost, hop, heap = [1e9] * len(pts), bytearray(len(pts)), [(0, a)]
        cost[a] = 0
        while heap:
            c, i = heapq.heappop(heap)
            if c > cost[i]:
                continue
            for j, e in net[i]:
                if c + e < cost[j]:
                    cost[j] = c + e
                    hop[j] = next(k for k, l in enumerate(net[j]) if l[0] == i)
                    heapq.heappush(heap, (c + e, j))
        return cost, hop
    first = min(range(len(pts)), key=lambda i: math.hypot(pts[i][0], pts[i][2] - 60))
    marks, hops, far = [first], [], None
    while True:                                                 # chaque repère est le point le plus loin des précédents
        cost, hop = spread(marks[-1])
        hops.append(hop)
        far = cost if far is None else [min(a, b) for a, b in zip(far, cost)]
        if len(marks) == MARKS:
            break
        marks.append(max(range(len(pts)), key=far.__getitem__))
    print(f"{MARKS} reperes, a {max(far):.0f} m au plus, {time.time() - t:.0f} s")
    sky = bytes(int(w.ray(x, y + 1, z, 0, 1, 0, 90) > 89) for x, y, z in pts)
    near = {}
    for i, q in enumerate(pts):
        near.setdefault((math.floor(q[0] / 4), math.floor(q[2] / 4)), []).append(i)

    def spot(q):                                                # point de passage d'où l'on atteint un butin
        l = [i for a in (-1, 0, 1) for b in (-1, 0, 1) for i in near.get((math.floor(q[0] / 4) + a, math.floor(q[2] / 4) + b), ()) if abs(pts[i][1] - q[1]) < 1.3]
        l.sort(key=lambda i: math.hypot(pts[i][0] - q[0], pts[i][2] - q[2]))
        return next((i for i in l[:8] if line(w, pts[i], q[:3], .2)), l[0] if l and math.hypot(pts[l[0]][0] - q[0], pts[l[0]][2] - q[2]) < 2 else -1)
    spots = [spot(q) for q in d["loot"]]
    print(sum(s < 0 for s in spots), "butins hors du reseau,", sum(sky), "points a ciel ouvert")
    pack = array.array("i", (round(c * 100) for q in pts for c in q))
    deg = bytes(len(l) for l in net)
    to, cost = array.array("H", (j for l in net for j, _ in l)), array.array("H", (round(e * 100) for l in net for _, e in l))
    head = json.dumps({"id": tag(d), "n": len(pts), "l": len(to), "marks": marks, "spots": spots}).encode() + b"\n"
    with open(FILE, "wb") as f:
        f.write(zlib.compress(head + pack.tobytes() + deg + to.tobytes() + cost.tobytes() + sky + b"".join(hops), 9))
    print(os.path.getsize(FILE) // 1024, "ko")


def tag(d):
    """Empreinte de la géométrie : le réseau doit être recalculé si elle change."""
    return hashlib.sha1(json.dumps([d["boxes"], d["relief"]["h"], d["loot"]]).encode()).hexdigest()[:12]


if __name__ == "__main__":
    main()
