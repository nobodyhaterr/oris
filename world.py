"""Géométrie côté serveur : lignes de vue, hauteur du sol et chemins des bots."""
import array
import heapq
import json
import math
import os
import random
import zlib

CELL = 4.0
STEP = .46
RADIUS = .36
INF = float("inf")


class Relief:
    """Terrain : grille de hauteurs (cm), chaque case coupée en deux triangles. Mêmes calculs que physics.js."""
    def __init__(self, d, hx, hz):
        self.s, self.n, self.m, self.hx, self.hz = d["s"], d["nx"], d["nz"], hx, hz
        self.low = d["wade"]                                 # fond praticable : on nage au-dessus de l'eau profonde
        self.H = [max(self.low, v / 100) for v in d["h"]]
        self.under, self.holes = d.get("under", []), d.get("holes", [])            # galeries sous le terrain, ouvertures dans le terrain
        self.odd = {(gx, gz) for x0, z0, x1, z1 in self.under + self.holes for gx in range(math.floor(x0 / CELL), math.floor(x1 / CELL) + 1) for gz in range(math.floor(z0 / CELL), math.floor(z1 / CELL) + 1)}
        self.top = {}                                        # plus haut point de chaque case de CELL mètres
        k = int(CELL / self.s)
        for cz in range(math.floor(-hz / CELL), math.floor(hz / CELL) + 1):
            for cx in range(math.floor(-hx / CELL), math.floor(hx / CELL) + 1):
                i0, j0 = int((cx * CELL + hx) / self.s), int((cz * CELL + hz) / self.s)
                self.top[(cx, cz)] = max((self.H[j * self.n + i] for j in range(max(0, j0), min(self.m, j0 + k + 2))
                                          for i in range(max(0, i0), min(self.n, i0 + k + 2))), default=self.low)

    def h(self, x, z):
        fx, fz = (x + self.hx) / self.s, (z + self.hz) / self.s
        i, j = min(self.n - 2, max(0, int(fx))), min(self.m - 2, max(0, int(fz)))
        u, v, k, H = min(1, max(0, fx - i)), min(1, max(0, fz - j)), j * self.n + i, self.H
        if u + v <= 1:
            a = H[k]
            return a + (H[k + 1] - a) * u + (H[k + self.n] - a) * v
        a = H[k + self.n + 1]
        return a + (H[k + self.n] - a) * (1 - u) + (H[k + 1] - a) * (1 - v)

    def void(self, x, z, l):
        return any(x0 <= x <= x1 and z0 <= z <= z1 for x0, z0, x1, z1 in l)

    def floor(self, x, z, maxy):
        """Hauteur du terrain vue depuis `maxy` : dans une galerie ou une ouverture, il ne porte plus."""
        h = self.h(x, z)
        if (math.floor(x / CELL), math.floor(z / CELL)) in self.odd and (maxy < h - .5 and self.void(x, z, self.under) or self.void(x, z, self.holes)):
            return -30.0
        return h

    def shell(self, ox, oy, oz, dx, dy, dz, a, b):
        """Comme `cross`, au-dessus d'une galerie : le terrain n'y est qu'une fine couche, percée aux entrées."""
        n, pt, p = max(1, int((b - a) / .4) + 1), a, None
        for i in range(n + 1):
            t = a + (b - a) * i / n
            x, z = ox + dx * t, oz + dz * t
            q = oy + dy * t - self.h(x, z)
            if self.void(x, z, self.holes):
                p, pt = None, t
                continue
            if q < -.02 and not self.void(x, z, self.under):
                return pt if p is not None and p > 0 else t
            if p is not None and (p > 0) != (q > 0):
                return pt + (t - pt) * abs(p) / (abs(p) + abs(q) or 1)
            p, pt = q, t
        return None

    def cross(self, ox, oy, oz, dx, dy, dz, a, b, cell):
        """Première distance entre a et b où le rayon passe sous le terrain, sinon None."""
        if min(oy + dy * a, oy + dy * b) > self.top.get(cell, self.low):
            return None
        if cell in self.odd:
            return self.shell(ox, oy, oz, dx, dy, dz, a, b)
        n = max(1, int((b - a) / 1.5) + 1)
        p, pt = oy + dy * a - self.h(ox + dx * a, oz + dz * a), a
        if p < -.02:
            return a
        for i in range(1, n + 1):
            t = a + (b - a) * i / n
            q = oy + dy * t - self.h(ox + dx * t, oz + dz * t)
            if q < 0:
                return pt + (t - pt) * max(0, p) / (max(0, p) - q)
            p, pt = q, t
        return None


class World:
    def __init__(self, data, nav=True):
        self.data = data
        self.relief = Relief(data["relief"], data["hx"], data["hz"]) if data.get("relief") else None
        self.hx, self.hz = data["hx"], data["hz"]
        self.boxes = []          # x0..: cx, cz, y0, y1, hw, hd, cos, sin
        self.grid = {}
        for b in data["boxes"]:
            x, y, z, w, h, d, r, m, t, fl = b
            if not fl & 1:
                continue
            c, s = math.cos(r), math.sin(r)
            i = len(self.boxes)
            self.boxes.append((x, z, y, y + h, w / 2, d / 2, c, s))
            ex = abs(c) * w / 2 + abs(s) * d / 2
            ez = abs(s) * w / 2 + abs(c) * d / 2
            for gx in range(math.floor((x - ex - .5) / CELL), math.floor((x + ex + .5) / CELL) + 1):
                for gz in range(math.floor((z - ez - .5) / CELL), math.floor((z + ez + .5) / CELL) + 1):
                    self.grid.setdefault((gx, gz), []).append(i)
        self.map_i = [i for i, b in enumerate(data["boxes"]) if b[9] & 1]      # numéro d'origine de chaque boîte
        self.dyn = None                                     # boîtes mobiles (train), propres à une partie
        self.cn = 1                                         # côté des cases de `cells`
        if data.get("br"):
            if nav:
                self._load()
        else:
            self._nav()

    # ---- constructions qui s'effondrent ----------------------------------
    def fork(self):
        """Copie propre à une partie : seules les collisions peuvent y changer."""
        import copy
        w = copy.copy(self)
        w.grid, w.boxes, w.cells, w.dyn = dict(self.grid), list(self.boxes), dict(self.cells) if hasattr(self, "cells") else {}, []
        return w

    def fell(self, gone, heap=()):
        """Retire des boîtes (numéros de la map) et pose les gravats."""
        s = {i for i, k in enumerate(self.map_i) if k in gone}
        cells = set()
        for i in s:
            x, z, _, _, hw, hd, _, _ = self.boxes[i]
            r = math.hypot(hw, hd) + .5
            cells |= {(gx, gz) for gx in range(math.floor((x - r) / CELL), math.floor((x + r) / CELL) + 1) for gz in range(math.floor((z - r) / CELL), math.floor((z + r) / CELL) + 1)}
        for c in cells:
            if c in self.grid:
                self.grid[c] = [i for i in self.grid[c] if i not in s]
        for x, z, y0, y1, hw, hd in heap:
            i = len(self.boxes)
            self.boxes.append((x, z, y0, y1, hw, hd, 1.0, 0.0))
            for gx in range(math.floor((x - hw - .5) / CELL), math.floor((x + hw + .5) / CELL) + 1):
                for gz in range(math.floor((z - hd - .5) / CELL), math.floor((z + hd + .5) / CELL) + 1):
                    self.grid[(gx, gz)] = [*self.grid.get((gx, gz), ()), i]

    # ---- rayons ----------------------------------------------------------
    def moving(self, ox, oy, oz, dx, dy, dz, best):
        """Obstacles mobiles : le train."""
        m = self.dyn[len(self.dyn) // 2]
        k = max(0, min(best, (m[0] - ox) * dx + (m[1] - oz) * dz))
        if math.hypot(ox + dx * k - m[0], oz + dz * k - m[1]) > 18:
            return best
        for bx, bz, y0, y1, hw, hd, c, s in self.dyn:
            px, pz = ox - bx, oz - bz
            t0, t1 = 0.0, best
            for o, d, a, b in ((px * c - pz * s, dx * c - dz * s, -hw, hw), (px * s + pz * c, dx * s + dz * c, -hd, hd), (oy, dy, y0, y1)):
                if abs(d) < 1e-9:
                    if o < a or o > b:
                        t1 = -1
                    continue
                p, q = (a - o) / d, (b - o) / d
                t0, t1 = max(t0, min(p, q)), min(t1, max(p, q))
            if t0 <= t1:
                best = t0
        return best

    def ray(self, ox, oy, oz, dx, dy, dz, maxd, any_hit=False):
        """Distance au premier obstacle (ou maxd)."""
        best = maxd
        rel = self.relief
        if self.dyn:
            best = self.moving(ox, oy, oz, dx, dy, dz, best)
            if any_hit and best < maxd:
                return best
        if dy < -1e-9 and not rel:
            t = -oy / dy
            if 0 < t < best:
                best = t
                if any_hit:
                    return best
        gx, gz = math.floor(ox / CELL), math.floor(oz / CELL)
        sx, sz = (1 if dx > 0 else -1), (1 if dz > 0 else -1)
        tdx = CELL / abs(dx) if abs(dx) > 1e-9 else INF
        tdz = CELL / abs(dz) if abs(dz) > 1e-9 else INF
        tx = ((gx + (sx > 0)) * CELL - ox) / dx if tdx < INF else INF
        tz = ((gz + (sz > 0)) * CELL - oz) / dz if tdz < INF else INF
        seen = set()
        grid, boxes = self.grid, self.boxes
        enter = 0.0
        while enter < best:
            for i in grid.get((gx, gz), ()):
                if i in seen:
                    continue
                seen.add(i)
                bx, bz, y0, y1, hw, hd, c, s = boxes[i]
                px, pz = ox - bx, oz - bz
                lx, lz = px * c - pz * s, px * s + pz * c
                ldx, ldz = dx * c - dz * s, dx * s + dz * c
                t0, t1 = 0.0, best
                if abs(ldx) < 1e-9:
                    if abs(lx) > hw:
                        continue
                else:
                    a, b = (-hw - lx) / ldx, (hw - lx) / ldx
                    if a > b:
                        a, b = b, a
                    if a > t0:
                        t0 = a
                    if b < t1:
                        t1 = b
                    if t0 > t1:
                        continue
                if abs(ldz) < 1e-9:
                    if abs(lz) > hd:
                        continue
                else:
                    a, b = (-hd - lz) / ldz, (hd - lz) / ldz
                    if a > b:
                        a, b = b, a
                    if a > t0:
                        t0 = a
                    if b < t1:
                        t1 = b
                    if t0 > t1:
                        continue
                if abs(dy) < 1e-9:
                    if oy < y0 or oy > y1:
                        continue
                else:
                    a, b = (y0 - oy) / dy, (y1 - oy) / dy
                    if a > b:
                        a, b = b, a
                    if a > t0:
                        t0 = a
                    if b < t1:
                        t1 = b
                    if t0 > t1:
                        continue
                best = t0
                if any_hit:
                    return best
            if rel:
                t = rel.cross(ox, oy, oz, dx, dy, dz, enter, min(tx, tz, best), (gx, gz))
                if t is not None:
                    return min(t, best)
            if tx < tz:
                enter = tx
                tx += tdx
                gx += sx
            else:
                enter = tz
                tz += tdz
                gz += sz
        return best

    def clear(self, a, b, margin=0.0):
        """Vrai si rien ne bouche la ligne a → b."""
        dx, dy, dz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
        d = math.sqrt(dx * dx + dy * dy + dz * dz)
        if d <= margin + .01:
            return True
        lim = d - margin
        return self.ray(a[0], a[1], a[2], dx / d, dy / d, dz / d, lim, True) >= lim - 1e-6

    # ---- sol et volumes --------------------------------------------------
    def near(self, x, z):
        return self.grid.get((math.floor(x / CELL), math.floor(z / CELL)), ())

    def ground(self, x, z, maxy, pad=0.0):
        g = self.relief.floor(x, z, maxy) if self.relief else 0.0
        for i in self.near(x, z):
            bx, bz, y0, y1, hw, hd, c, s = self.boxes[i]
            if g < y1 <= maxy:
                px, pz = x - bx, z - bz
                if abs(px * c - pz * s) <= hw + pad and abs(px * s + pz * c) <= hd + pad:
                    g = y1
        return g

    def blocked(self, x, z, y, r=RADIUS, h=1.75):
        if abs(x) > self.hx - .4 or abs(z) > self.hz - .4:
            return True
        lo, hi = y + STEP, y + h
        for i in self.near(x, z):
            bx, bz, y0, y1, hw, hd, c, s = self.boxes[i]
            if y1 <= lo or y0 >= hi:
                continue
            px, pz = x - bx, z - bz
            ex = abs(px * c - pz * s) - hw
            ez = abs(px * s + pz * c) - hd
            ex, ez = max(ex, 0), max(ez, 0)
            if ex * ex + ez * ez < r * r:
                return True
        return False

    # ---- navigation ------------------------------------------------------
    def _nav(self):
        self.nodes, self.cells, self.links = [], {}, []
        for ix in range(-math.floor(self.hx), math.floor(self.hx)):
            for iz in range(-math.floor(self.hz), math.floor(self.hz)):
                x, z = ix + .5, iz + .5
                tops = {0.0}
                for i in self.near(x, z):
                    bx, bz, y0, y1, hw, hd, c, s = self.boxes[i]
                    px, pz = x - bx, z - bz
                    if abs(px * c - pz * s) <= hw and abs(px * s + pz * c) <= hd:
                        tops.add(round(y1, 3))
                for y in tops:
                    if not self.blocked(x, z, y):
                        self.cells.setdefault((ix, iz), []).append(len(self.nodes))
                        self.nodes.append((x, y, z))
        self.links = [[] for _ in self.nodes]
        for (ix, iz), ids in self.cells.items():
            for dx, dz in ((1, 0), (0, 1), (1, 1), (1, -1)):
                for j in self.cells.get((ix + dx, iz + dz), ()):
                    for i in ids:
                        if self._walk(self.nodes[i], self.nodes[j]):
                            c = math.hypot(dx, dz)
                            self.links[i].append((j, c))
                            self.links[j].append((i, c))
        # composante principale : tout ce qui est joignable depuis le premier départ
        start = self.nearest(*self.data["spawns"]["a"][0][:3], main=False)
        seen, stack = {start}, [start]
        while stack:
            for j, _ in self.links[stack.pop()]:
                if j not in seen:
                    seen.add(j)
                    stack.append(j)
        self.main = seen
        self.main_list = sorted(seen)

    def _load(self):
        """Grande map : réseau calculé à l'avance par nav.py."""
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "ile_nav.bin"), "rb") as f:
            b = zlib.decompress(f.read())
        i = b.index(b"\n")
        h, b = json.loads(b[:i]), memoryview(b)[i + 1:]
        n, m, self.cn = h["n"], h["l"], 4

        def take(k, size):
            nonlocal b
            r, b = array.array(k, bytes(b[:size])), b[size:]
            return r
        p, deg, to, cost = take("i", n * 12), take("B", n), take("H", m * 2), take("H", m * 2)
        self.nodes = [(p[i] / 100, p[i + 1] / 100, p[i + 2] / 100) for i in range(0, n * 3, 3)]
        self.links, k = [], 0
        for d in deg:
            self.links.append([(to[i], cost[i] / 100) for i in range(k, k + d)])
            k += d
        self.sky, self.marks, self.nav_tag = take("B", n), h["marks"], h["id"]
        self.hops = [take("B", n) for _ in self.marks]
        self.spots = h["spots"]                             # point de passage de chaque butin, ou -1
        self.cells = {}
        for i, (x, _, z) in enumerate(self.nodes):
            self.cells.setdefault((math.floor(x / 4), math.floor(z / 4)), []).append(i)
        self.main, self.main_list = range(n), range(n)

    def route(self, a, b):
        """Itinéraire sur la grande map : on suit les étapes précalculées vers un repère proche de `b`, puis A*."""
        N, L = self.nodes, self.links
        tx, ty, tz = N[b]
        if math.hypot(N[a][0] - tx, N[a][2] - tz) + 3 * abs(N[a][1] - ty) < 26:
            return self.path(a, b, 700)
        k = min(range(len(self.marks)), key=lambda i: math.hypot(N[self.marks[i]][0] - tx, N[self.marks[i]][2] - tz) + 3 * abs(N[self.marks[i]][1] - ty))
        hop, end, out, i, best = self.hops[k], self.marks[k], [], a, (INF, 0)
        while i != end and len(out) < 900:
            i = L[i][hop[i]][0]
            out.append(i)
            n = N[i]
            d = math.hypot(n[0] - tx, n[2] - tz) + 3 * abs(n[1] - ty)
            if d < best[0]:
                best = (d, len(out))
        for cut in (best[1], len(out)):
            head = out[:cut]
            tail = self.path(head[-1] if head else a, b, 1600)
            if tail is not None:
                return [N[i] for i in head] + tail
        return None

    def _walk(self, a, b):
        if abs(a[1] - b[1]) > 1.1:
            return False
        y = a[1]
        for k in (.2, .4, .6, .8, 1):
            x, z = a[0] + (b[0] - a[0]) * k, a[2] + (b[2] - a[2]) * k
            ny = self.ground(x, z, y + STEP)
            if abs(ny - y) > STEP or self.blocked(x, z, ny, .3):
                return False
            y = ny
        return abs(y - b[1]) < .05

    def nearest(self, x, y, z, main=True):
        c = self.cn
        ix, iz = math.floor(x / c), math.floor(z / c)
        best, bd = None, INF
        for r in range(0, 9 if c == 1 else 4):
            for dx in range(-r, r + 1):
                for dz in range(-r, r + 1):
                    if max(abs(dx), abs(dz)) != r:
                        continue
                    for i in self.cells.get((ix + dx, iz + dz), ()):
                        if main and i not in self.main:
                            continue
                        n = self.nodes[i]
                        d = math.hypot(n[0] - x, n[2] - z) + 3 * abs(n[1] - y)
                        if d < bd:
                            best, bd = i, d
            if best is not None and bd < (r + 1 if c == 1 else r * c + 1.5):
                break
        return best

    def path(self, a, b, limit=6000):
        """A* entre deux nœuds ; renvoie une liste de points ou None."""
        nodes, links = self.nodes, self.links
        tx, ty, tz = nodes[b]
        cost, came = {a: 0.0}, {}
        heap = [(0.0, a)]
        done = set()
        while heap and limit:
            _, i = heapq.heappop(heap)
            if i in done:
                continue
            if i == b:
                out = []
                while i in came:
                    out.append(nodes[i])
                    i = came[i]
                out.reverse()
                return out
            done.add(i)
            limit -= 1
            ci = cost[i]
            for j, c in links[i]:
                nc = ci + c
                if nc < cost.get(j, INF):
                    cost[j] = nc
                    came[j] = i
                    n = nodes[j]
                    heapq.heappush(heap, (nc + math.hypot(n[0] - tx, n[2] - tz), j))
        return None

    def random_node(self):
        return random.choice(self.main_list)


def ascii_map(w, level=0.0):
    """Vue de dessus en texte, pour vérifier une map."""
    rows = []
    for iz in range(-math.floor(w.hz), math.floor(w.hz)):
        row = ""
        for ix in range(-math.floor(w.hx), math.floor(w.hx)):
            ids = [i for i in w.cells.get((ix, iz), ()) if abs(w.nodes[i][1] - level) < .6]
            row += "#" if not ids else ("." if any(i in w.main for i in ids) else "?")
        rows.append(row)
    return "\n".join(rows)


if __name__ == "__main__":
    import sys
    import time
    from maps import all_maps
    for id, d in all_maps().items():
        t = time.time()
        w = World(d)
        print(f"== {id}: {len(w.boxes)} boites, {len(w.nodes)} noeuds, {len(w.main)} joignables, {time.time() - t:.2f}s")
        for k, l in d["spawns"].items():
            for s in l:
                bad = w.blocked(s[0], s[2], s[1])
                n = w.nearest(s[0], s[1], s[2])
                far = n is None or math.dist(w.nodes[n], s[:3]) > 1.2
                if bad or far:
                    print("  depart a revoir", k, s, "bloque" if bad else "loin")
        for p in d["points"]:
            n = w.nearest(*p[1:])
            t = time.time()
            path = w.path(w.nearest(*d["spawns"]["b"][0][:3]), n)
            print("  point", p, w.nodes[n], "chemin", path and len(path), f"{(time.time() - t) * 1000:.0f}ms")
        if len(sys.argv) > 1:
            print(ascii_map(w))
            print(ascii_map(w, 3.4))
