"""Pièces des tenues d'opérateur, ajoutées aux soldats : keffieh, chèche, casquette à l'envers, lunettes de soleil, bandoulière.
python3 tools/tenues.py  ->  public/mdl/tenues.bin.gz et public/tex/soldat/{kef,divers}_*.  Tout est calculé ici, à partir du corps déjà présent."""
import gzip, json, math, os, struct
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
KEF, DIV, Q, TAU = 14, 15, math.pi / 2, math.pi * 2
rng = np.random.default_rng(51)


# ---- lecture du corps -------------------------------------------------------
def load():
    b = gzip.open(os.path.join(ROOT, "public/mdl/soldat.bin.gz")).read()
    n = struct.unpack("<I", b[:4])[0]; H = json.loads(b[4:4 + n]); o = 4 + n; out = {}
    for h in H:
        v = np.frombuffer(b, np.uint8, h["nv"] * 32, o).reshape(-1, 32).copy(); o += h["nv"] * 32; F = []
        for k in h["f"]:
            F.append(np.frombuffer(b, np.uint16, k, o).reshape(-1, 3).astype(int)); o += (k + 1) // 2 * 4
        out[h["n"]] = (v, F)
    return out


B = load()
pos = lambda v: v[:, :6].copy().view(np.int16).reshape(-1, 3) / 16000.


def tris(*names, keep=None):
    l = []
    for n in names:
        v, F = B[n]; p = pos(v); f = F[0]
        if keep is not None:
            f = f[keep(v)[f].all(1)]
        l.append(p[f])
    return np.concatenate(l)


def cast(T, O, D, last=True):
    """Distance de sortie (ou d'entrée) de chaque rayon dans un ensemble de triangles ; nan si rien n'est touché."""
    out = np.full(len(D), np.nan); a, e1, e2 = T[:, 0], T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
    for i, (o, d) in enumerate(zip(O, D)):
        h = np.cross(d, e2); det = (e1 * h).sum(1); ok = np.abs(det) > 1e-12; k = 1 / np.where(ok, det, 1); s = o - a; u = (s * h).sum(1) * k; q = np.cross(s, e1); v = (q @ d) * k; t = (e2 * q).sum(1) * k
        m = t[ok & (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6) & (t > 0)]
        if len(m):
            out[i] = m.max() if last else m.min()
    return out


def fill(R, turn=True):
    """Bouche les trous d'une grille (lignes, tour) puis l'adoucit."""
    for _ in range(80):
        bad = np.isnan(R)
        if not bad.any():
            break
        s = np.zeros_like(R); c = np.zeros_like(R)
        for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)):
            r = np.roll(R, sh, ax)
            if ax == 0:
                r[0 if sh == 1 else -1] = np.nan
            g = ~np.isnan(r); s[g] += r[g]; c[g] += 1
        R = np.where(bad & (c > 0), s / np.maximum(c, 1), R)
    return R


def blur(R, n=2):
    for _ in range(n):
        p = np.pad(R, ((1, 1), (0, 0)), "edge"); R = (np.roll(R, 1, 1) + np.roll(R, -1, 1) + p[:-2] + p[2:] + 2 * R) / 6
    return R


# ---- écriture ---------------------------------------------------------------
class Piece:
    def __init__(self, name):
        self.name, self.v, self.f, self.n = name, [], [[], [], [], []], 0

    def add(self, P, N, UV, lay, bones, weights, tin, F):
        """F : une liste de triangles par finesse (menu, près, mi-distance, loin)."""
        m = len(P); r = np.zeros((m, 32), np.uint8)
        r[:, :6] = np.round(np.asarray(P) * 16000).astype(np.int16).view(np.uint8).reshape(m, 6); r[:, 6:8] = np.full((m, 1), lay, np.int16).view(np.uint8)
        N = np.asarray(N, float); N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9); r[:, 8:11] = np.round(N * 127).astype(np.int8).view(np.uint8)
        UV = np.asarray(UV, float); r[:, 12:16] = np.round(np.clip(UV, 0, 4.09) * 16000).astype(np.uint16).view(np.uint8).reshape(m, 4); r[:, 16:20] = np.round(np.clip(UV * .16, 0, 4) * 8000).astype(np.int16).view(np.uint8).reshape(m, 4)
        r[:, 20:24] = bones; r[:, 24:28] = weights; r[:, 28:32] = tin
        self.v.append(r)
        for q in range(4):
            if len(F[q]):
                self.f[q].append(np.asarray(F[q], int).reshape(-1, 3) + self.n)
        self.n += m


def grid(rows, cols, closed=True, flip=False):
    """Quatre finesses d'une grille, par pas de 1, 2, 4 et 8 (rows et cols : nombre d'intervalles)."""
    out = []
    for s in (1, 2, 4, 8):
        i, j = np.meshgrid(np.arange(0, rows, s), np.arange(0, cols, s), indexing="ij"); w = cols + 1
        a, b, c, d = i * w + j, i * w + j + s, np.minimum(i + s, rows) * w + j, np.minimum(i + s, rows) * w + j + s
        t = np.stack([a, c, b, b, c, d], -1) if not flip else np.stack([a, b, c, b, d, c], -1); out.append(t.reshape(-1, 3))
    return out


def normals(P, F, weld=None):
    N = np.zeros_like(P); f = P[F]; n = np.cross(f[:, 1] - f[:, 0], f[:, 2] - f[:, 0])
    for k in range(3):
        np.add.at(N, F[:, k], n)
    if weld is not None:                                                # couture du tour : même normale des deux côtés
        for a, b in weld:
            N[a] = N[b] = N[a] + N[b]
    return N


ridge = lambda x: (1 - np.abs(np.sin(x))) ** 2


# ---- keffieh : le tissu enveloppe toute la tête, sauf la fente des yeux -------
def keffieh():
    T = tris("cagoule"); C = np.array([0, 1.69, -.034]); nc = 72; w = nc + 1; ph = np.linspace(0, TAU, w)            # 0 : devant, sens vers la droite
    front = np.where(ph > math.pi, ph - TAU, ph); half = .92; slit = np.sqrt(np.clip(1 - (front / half) ** 2, 0, 1)) ** .8; ey = 1.6855 + .004 * np.cos(front)
    pc = Piece("keffieh")
    for up in (0, 1):
        nr = 24 if up else 16; t = np.linspace(0, 1, nr + 1)[:, None]; edge = ey + (.0185 if up else -.0205) * slit
        el0 = np.arctan2(edge - C[1], .105); el1 = np.full(w, Q * .985) if up else np.full(w, -1.02) - .10 * np.cos(front)
        el = el0 + (el1 - el0) * t ** (1.0 if up else .92); D = np.stack([np.sin(front) * np.cos(el), np.sin(el), -np.cos(front) * np.cos(el)], -1)
        R = cast(T, np.broadcast_to(C, (D.size // 3, 3)), D.reshape(-1, 3)).reshape(nr + 1, w); R = blur(fill(np.minimum(R, .178)), 3); y = C[1] + D[..., 1] * R
        if up:                                                          # bandes enroulées en biais autour du crâne
            s = el * 5.2 + np.sin(front * 1.0 + .7) * .9; fold = ridge(s * 1.5) * .0045 + ridge(s * 3.7 + np.sin(front * 2) * .8) * .0022
        else:                                                           # plis tirés d'une joue à l'autre, sous le nez et le menton
            s = el * 6 + np.abs(front) * .85 + np.sin(front * 3) * .2; fold = ridge(s * 1.6 + .5) * .0048 + ridge(s * 3.1 + front * .9) * .0024
        rim = np.clip(t * (nr / 2.2), 0, 1); off = .0025 + (.0085 + fold) * rim ** .7 + .0035 * np.exp(-((t * nr - 1.6) ** 2)) * slit
        if up:
            off = off * (1 - .55 * t ** 6)
        P = C + D * (R + off)[..., None]
        if not up:                                                      # le bas s'évase et disparaît sous le chèche
            k = np.clip((t - .78) / .22, 0, 1); P[..., 0] *= 1 + .10 * k; P[..., 2] = C[2] + (P[..., 2] - C[2]) * (1 + .10 * k)
        F = grid(nr, nc, flip=not up); q = P.reshape(-1, 3); weld = [(i * w, i * w + nc) for i in range(nr + 1)]; n = normals(q, F[0], weld)
        if up:
            n[nr * w:] = [0, 1, 0]
        rad = .078
        # la couture se place derrière : le tour part du dos
        roll = lambda a: np.concatenate([a[:, nc // 2:nc], a[:, :nc // 2 + 1]], 1); q = roll(P).reshape(-1, 3); n = roll(n.reshape(nr + 1, w, 3)).reshape(-1, 3); fr = np.linspace(-math.pi, math.pi, w); U = np.stack([np.broadcast_to((fr + math.pi) * rad / .16, y.shape), 1.6 + roll(np.broadcast_to(el, y.shape)) * rad / .16 + .12 * np.broadcast_to(np.sin(fr), y.shape)], -1).reshape(-1, 2)
        yy = q[:, 1]; hd = np.clip((yy - 1.53) / .07, 0, 1); W = np.zeros((len(q), 4)); W[:, 0] = np.round(hd * 255); W[:, 1] = 255 - W[:, 0]
        shade = np.clip(.72 + 60 * roll(np.broadcast_to(off, y.shape)).reshape(-1) * .55, .55, 1); tin = np.stack([np.zeros(len(q)), np.zeros(len(q)), shade * 255, np.zeros(len(q))], 1)
        pc.add(q, n, U, KEF, [4, 3, 0, 0], W, tin, F)
    return pc


# ---- chèche : gros foulard plissé autour du cou, qui tombe en pointe devant ----
def cheche():
    keep = lambda v: ~np.isin(v[:, 20], [5, 6, 7, 8, 9, 10]) | (pos(v)[:, 1] > 1.36)
    T = tris("corps1", "corps2", keep=keep); nc, nr = 64, 24; w = nc + 1; fr = np.linspace(-math.pi, math.pi, w); t = np.linspace(0, 1, nr + 1)[:, None]
    A = np.array([0, 0, .012]); cf = np.clip(np.cos(fr), 0, 1); top = 1.572 - .022 * cf + .012 * np.sin(fr * 2 + .6); low = 1.468 - .125 * cf ** 5 - .012 * np.clip(-np.cos(fr), 0, 1); Y = top + (low - top) * t
    D = np.stack([np.sin(fr), np.zeros(w), -np.cos(fr)], -1); O = np.zeros((nr + 1, w, 3)); O[..., 0] = A[0]; O[..., 2] = A[2]; O[..., 1] = Y
    R = cast(T, O.reshape(-1, 3), np.broadcast_to(D, O.shape).reshape(-1, 3)).reshape(nr + 1, w); R = np.where(R > .30, np.nan, R); R = blur(fill(np.nan_to_num(R, nan=np.nan)), 2)
    prof = .082 + .050 * np.sin(np.clip(t * 1.15, 0, 1) * math.pi * .62) + .012 * cf                                 # volume propre du tissu
    s = t * 9 + np.abs(fr) * .9 + np.sin(fr * 2 + 1) * .5; fold = ridge(s * .85) * .013 + ridge(s * 1.9 + fr * 1.3) * .006 + np.sin(fr * 5 + t * 4) * .002
    base = np.maximum(prof, np.minimum(R, prof + .10) + .010); base = blur(base, 2); r = base + fold * (1 - .4 * t); r[0] = .070 + .01 * cf; r[1] = r[1] * .55 + r[0] * .45; r[-1] = base[-1] - .004
    P = np.stack([A[0] + D[..., 0] * r, np.broadcast_to(Y, r.shape), A[2] + D[..., 2] * r], -1); F = grid(nr, nc, flip=True); q = P.reshape(-1, 3); n = normals(q, F[0], [(i * w, i * w + nc) for i in range(nr + 1)])
    U = np.stack([np.broadcast_to((fr + math.pi) * .13 / .16 * .62, r.shape), 1 - Y / .21 + 9 + .3 * np.abs(fr)], -1).reshape(-1, 2); U[:, 1] = U[:, 1] - np.floor(U[:, 1].min()); hd = np.clip((q[:, 1] - 1.50) / .08, 0, 1) * .45; W = np.zeros((len(q), 4)); W[:, 0] = np.round((1 - hd) * 255); W[:, 1] = 255 - W[:, 0]
    sh = np.clip(.50 + fold.clip(0) * 38, .45, 1); sh = np.broadcast_to(sh, r.shape).copy(); sh[0] = .35; tin = np.stack([np.full(len(q), 255), np.zeros(len(q)), sh.reshape(-1) * 255, np.zeros(len(q))], 1)
    pc = Piece("cheche"); pc.add(q, n, U, KEF, [2, 3, 0, 0], W, tin, F); return pc


# ---- casquette à l'envers -----------------------------------------------------
def casquette():
    v, F = B["casquette"]; v = v.copy(); p = pos(v); n = v[:, 8:11].copy().view(np.int8).reshape(-1, 3) / 127.; c, a = np.array([0, 1.74, -.020]), .235
    M = np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]]) @ np.diag([-1, 1, -1]); q = (p - c) * [1.035, 1.0, 1.05] @ M.T + c + [0, .012, -.012]
    v[:, :6] = np.round(q * 16000).astype(np.int16).view(np.uint8).reshape(-1, 6); v[:, 8:11] = np.round(n @ M.T * 127).astype(np.int8).view(np.uint8); pc = Piece("envers"); pc.v, pc.f, pc.n = [v], [[f] for f in F], len(v); return pc


# ---- lunettes de soleil -------------------------------------------------------
def lunettes():
    pc = Piece("solaires"); H4, W4 = [4, 0, 0, 0], [255, 0, 0, 0]; zf = lambda x: -.1475 + 4.6 * x * x + 60 * x ** 4; ey, ex, hw, hh = 1.688, .0335, .0290, .0205
    for s in (-1, 1):
        nu, nv = 10, 6; u, v = np.meshgrid(np.linspace(-1, 1, nu + 1), np.linspace(-1, 1, nv + 1)); a = np.abs(u) ** 2.6 + np.abs(v) ** 2.6; k = np.where(a > 0, np.maximum(np.abs(u), np.abs(v)) / np.maximum(a, 1e-9) ** (1 / 2.6), 1)
        U, V = u * k, v * k; x = s * (ex + U * hw); y = ey + V * hh * (1 - .12 * U) - .004 * np.clip(-V, 0, 1) * (1 + U) * .5; P = np.stack([x, y, zf(x) + .0015 * V], -1).reshape(-1, 3); w = nu + 1
        i, j = np.meshgrid(np.arange(nv), np.arange(nu), indexing="ij"); A = i * w + j; f = np.stack([A, A + w, A + 1, A + 1, A + w, A + w + 1], -1).reshape(-1, 3); f = f if s > 0 else f[:, ::-1]
        big = lambda st: np.concatenate([[[a, a + w * st[0], a + st[1]], [a + st[1], a + w * st[0], a + w * st[0] + st[1]]] for a in (i * w + j for i in range(0, nv, st[0]) for j in range(0, nu, st[1]))]); far = big((3, 5)); far = far if s > 0 else far[:, ::-1]
        N = np.stack([9.2 * x, V * .25, np.full_like(x, -1)], -1).reshape(-1, 3); uv = np.stack([.52 + (U + 1) * .22, .02 + (1 - V) * .22], -1).reshape(-1, 2); pc.add(P, N, uv, DIV, H4, W4, [0, 0, 255, 0], [f, f, far, far])
        m = 24; th = np.linspace(0, TAU, m + 1); cu, cv = np.sign(np.cos(th)) * np.abs(np.cos(th)) ** (2 / 2.6), np.sign(np.sin(th)) * np.abs(np.sin(th)) ** (2 / 2.6); ring = []; nn = []         # monture
        for e, dz in ((1.0, -.0018), (1.09, -.0022), (1.13, .0012), (1.0, .003)):
            xx = s * (ex + cu * hw * e); yy = ey + cv * hh * e * (1 - .12 * cu) - .004 * np.clip(-cv, 0, 1) * (1 + cu) * .5; ring.append(np.stack([xx, yy, zf(xx) + dz], -1)); nn.append(np.stack([s * cu * (e - 1.04) * 9, cv * (e - 1.04) * 9, np.full(m + 1, -.8 if dz < 0 else .5)], -1))
        R = np.concatenate(ring); f = []
        for r in range(3):
            for j in range(m):
                a, b = r * (m + 1) + j, (r + 1) * (m + 1) + j; f += [[a, b, a + 1], [a + 1, b, b + 1]]
        f = np.array(f); c = np.cross(R[f[:, 1]] - R[f[:, 0]], R[f[:, 2]] - R[f[:, 0]]); f = f if c[:m, 2].mean() < 0 else f[:, ::-1]; pc.add(R, np.concatenate(nn), np.full((len(R), 2), [.80, .94]), DIV, H4, W4, [0, 0, 255, 0], [f, f, [], []])
        box(pc, [[s * .0635, 1.697, -.1175], [s * .0785, 1.697, -.070], [s * .0820, 1.694, .000], [s * .0800, 1.684, .018]], .0022, .0050, H4, W4)
    box(pc, [[-.0075, 1.694, -.1485], [0, 1.6955, -.1500], [.0075, 1.694, -.1485]], .0018, .0032, H4, W4, up=True); return pc


def box(pc, path, a, b, bones, weights, up=False, uv=(.80, .94)):
    """Barre à section rectangulaire le long d'une ligne."""
    P = np.array(path, float); n = len(P); V, N = [], []
    for i in range(n):
        d = P[min(i + 1, n - 1)] - P[max(i - 1, 0)]; d /= np.linalg.norm(d); s = np.cross(d, [0, 1, 0]); s /= np.linalg.norm(s); u = np.cross(s, d)
        for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            V.append(P[i] + s * a * x + u * b * y); N.append(s * x + u * y * .6)
    f = []
    for i in range(n - 1):
        for k in range(4):
            p, q = i * 4 + k, i * 4 + (k + 1) % 4; f += [[p, p + 4, q], [q, p + 4, q + 4]]
    f += [[0, 1, 2], [0, 2, 3], [4 * n - 4, 4 * n - 2, 4 * n - 3], [4 * n - 4, 4 * n - 1, 4 * n - 2]]; f = np.array(f); V, N = np.array(V), np.array(N); c = np.cross(V[f[:, 1]] - V[f[:, 0]], V[f[:, 2]] - V[f[:, 0]]); g = (c * N[f].mean(1)).sum(1); f = np.where((g < 0)[:, None], f[:, ::-1], f)
    pc.add(V, N, np.full((len(V), 2), uv), DIV, bones, weights, [0, 0, 255, 0], [f, f, f, []])


# ---- bandoulière : cartouches de l'épaule droite à la hanche gauche -------------
def bandouliere():
    v = np.concatenate([B["corps2"][0]]); p = pos(v); body = ~np.isin(v[:, 20], [5, 6, 7, 8, 9, 10, 12, 13, 15, 16]) & (p[:, 1] > .80) & (p[:, 1] < 1.56) & (np.abs(p[:, 0]) < .20); q = p[body]; vb = v[body]
    hi, lo = np.array([.125, 1.475, .0]), np.array([-.165, .985, -.02]); ax = hi - lo; L = np.linalg.norm(ax); ax /= L; nrm = np.cross(ax, [0, 0, 1.]); nrm /= np.linalg.norm(nrm); bz = np.cross(nrm, ax); C = (hi + lo) / 2          # plan de la bande, penché
    d = (q - C) @ nrm; s = q[np.abs(d) < .035]; X = np.stack([(s - C) @ ax, (s - C) @ bz], 1); X = np.concatenate([X, [[L / 2 + .012, 0], [-L / 2 - .02, .02], [-L / 2 + .01, -.12]]])
    def hull(pts):
        pts = sorted(map(tuple, pts)); out = []
        for seq in (pts, pts[::-1]):
            h = []
            for a in seq:
                while len(h) > 1 and (h[-1][0] - h[-2][0]) * (a[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (a[0] - h[-2][0]) <= 0:
                    h.pop()
                h.append(a)
            out += h[:-1]
        return np.array(out)
    H = hull(X); H = np.concatenate([H, H[:1]]); g = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(H, axis=0), axis=1))]); step = .0134; n = int(g[-1] / step); tt = np.arange(n) / n * g[-1]
    E = np.stack([np.interp(tt, g, H[:, 0]), np.interp(tt, g, H[:, 1])], 1)
    for _ in range(5):
        E = (np.roll(E, 1, 0) + 2 * E + np.roll(E, -1, 0)) / 4
    dT = np.roll(E, -1, 0) - np.roll(E, 1, 0); dT /= np.linalg.norm(dT, axis=1, keepdims=True); oN = np.stack([dT[:, 1], -dT[:, 0]], 1); oN *= np.sign((oN * (E - E.mean(0))).sum(1))[:, None]; E = E + oN * .0085
    pc = Piece("bandouliere"); P3 = C + E[:, :1] * ax + E[:, 1:] * bz; out = oN[:, :1] * ax + oN[:, 1:] * bz; tan = dT[:, :1] * ax + dT[:, 1:] * bz; near = [np.argmin(((q - a) ** 2).sum(1)) for a in P3]; ln = .058
    # quelques irrégularités : la bande vit un peu
    P3 = P3 + nrm * (np.sin(np.arange(n) * .23) * .0025)[:, None]
    for i in range(n):
        c, u, t = P3[i], out[i], tan[i]; bo, we = vb[near[i], 20:24], vb[near[i], 24:28]; f = lambda k, r, z: c + (u * np.cos(k)[:, None] + t * np.sin(k)[:, None]) * np.asarray(r)[:, None] + nrm * np.asarray(z)[:, None]
        for m, qs in ((8, (0,)), (4, (1,))):
            k = np.arange(m + 1) / m * TAU; prof = [(-.5, .0052), (-.47, .0060), (.16, .0058), (.24, .0040), (.36, .0039), (.50, .0006)] if m == 8 else [(-.5, .0062), (.18, .0058), (.50, .0008)]
            V = np.concatenate([f(k, np.full(m + 1, r), np.full(m + 1, z * ln)) for z, r in prof]); N = np.concatenate([(u * np.cos(k)[:, None] + t * np.sin(k)[:, None]) + nrm * (.0 if z < .16 else .35) for z, r in prof]); U = np.concatenate([np.stack([.02 + k / TAU * .44, np.full(m + 1, .98 - (z + .5) * .44)], 1) for z, r in prof]); F = []
            for a in range(len(prof) - 1):
                for j in range(m):
                    x, y = a * (m + 1) + j, (a + 1) * (m + 1) + j; F += [[x, y, x + 1], [x + 1, y, y + 1]]
            F += [[0, j, j + 1] for j in range(1, m - 1)]; F = np.array(F); w = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); o = V[F].mean(1) - c; o2 = o - np.outer(o @ nrm, nrm); sgn = (w * np.where((np.linalg.norm(o2, axis=1) < .002)[:, None], -nrm, o2)).sum(1); F = np.where((sgn < 0)[:, None], F[:, ::-1], F); l = [[], [], [], []]
            for z in qs:
                l[z] = F
            pc.add(V, N, U, DIV, bo, we, [0, 0, 255, 0], l)
        for z in (-.18, .10):                                           # maillons d'acier
            a, b = c + nrm * z * ln, .0040; V = np.array([a + u * .0066 - t * .0072 - nrm * b, a + u * .0066 + t * .0072 - nrm * b, a + u * .0066 + t * .0072 + nrm * b, a + u * .0066 - t * .0072 + nrm * b]); F = np.array([[0, 1, 2], [0, 2, 3]]); w = np.cross(V[1] - V[0], V[2] - V[0]) @ u; F = F if w > 0 else F[:, ::-1]
            pc.add(V, [u] * 4, [[.52, .98], [.74, .98], [.74, .90], [.52, .90]], DIV, bo, we, [0, 0, 255, 0], [F, F, [], []])
    for stp, qs in ((3, 2), (8, 3)):                                    # de loin : un simple ruban
        I = list(range(0, n, stp)) + [0]; V, N, U, BO, WE = [], [], [], [], []
        for j, i in enumerate(I):
            for z in (-.5, .5):
                V.append(P3[i] + out[i] * .006 + nrm * z * ln); N.append(out[i]); U.append([.52 + (j % 2) * .44, .50 + (.5 - z) * .18]); BO.append(vb[near[i], 20:24]); WE.append(vb[near[i], 24:28])
        F = np.array([[[2 * j, 2 * j + 1, 2 * j + 2], [2 * j + 2, 2 * j + 1, 2 * j + 3]] for j in range(len(I) - 1)]).reshape(-1, 3); V = np.array(V); w = (np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]) * np.array(N)[F[:, 0]]).sum(1); F = np.where((w < 0)[:, None], F[:, ::-1], F); l = [[], [], [], []]; l[qs] = F
        pc.add(V, N, U, DIV, np.array(BO), np.array(WE), [0, 0, 255, 0], l)
    return pc


# ---- images -------------------------------------------------------------------
def save(name, col, h, rough, mask, strength=1.0):
    """Couleur (0..1), hauteur -> relief, rugosité, zones ; deux finesses."""
    S = 1024; d = os.path.join(ROOT, "public/tex/soldat"); gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength; k = 1 / np.sqrt(gx * gx + gy * gy + 1)
    n = np.stack([.5 - gx * k * .5, .5 - gy * k * .5, rough], -1); im = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    im(col).save(f"{d}/{name}_ch.webp", quality=88, method=6); im(col).resize((512, 512), Image.LANCZOS).save(f"{d}/{name}_cb.webp", quality=85, method=6)
    im(n).save(f"{d}/{name}_nh.jpg", quality=88); im(n).resize((512, 512), Image.LANCZOS).save(f"{d}/{name}_nb.jpg", quality=85); im(mask).resize((512, 512), Image.LANCZOS).save(f"{d}/{name}_m.webp", quality=92, method=6)


def noise(S, cells, k=0):
    r = np.random.default_rng(cells * 7 + k).random((cells, cells)); x = np.arange(S) / S * cells; i = x.astype(int); f = x - i; f = f * f * (3 - 2 * f); a = r[i][:, i]; b = r[i][:, (i + 1) % cells]; c = r[(i + 1) % cells][:, i]; d = r[(i + 1) % cells][:, (i + 1) % cells]; fx, fy = f[None], f[:, None]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def tissu():
    """Damier tissé en sergé : fils clairs et fils teints, quatre par quatre."""
    S, th = 1024, 128; k = S // th; y, x = np.mgrid[0:S, 0:S]; i, j = x // k, y // k; warp = (i + j) % 4 < 2; dark = np.where(warp, i % 8 < 4, j % 8 < 4); fx, fy = (x % k + .5) / k, (y % k + .5) / k
    round_ = lambda a: np.sqrt(np.clip(1 - (2 * a - 1) ** 2, 0, 1)); h = np.where(warp, round_(fx) * (.75 + .25 * round_(fy)), round_(fy) * (.75 + .25 * round_(fx))); w = noise(S, 8) * .5 + noise(S, 32, 1) * .3 + noise(S, 256, 2) * .2
    lum = (.70 + .30 * h) * (.80 + .34 * w); col = np.stack([lum * a for a in (.80, .765, .70)], -1); col[dark] = (lum * .50)[dark][:, None]; m = np.zeros((S, S, 3)); m[..., 1] = dark
    save("kef", col, h, .86 + .1 * w, m, 1.1)


def atlas():
    """En haut à gauche : cartouche déroulée. En haut à droite : verre fumé, puis monture. Milieu : bande vue de loin. Bas : maillon."""
    S = 1024; v, u = (np.mgrid[0:S, 0:S] + .5) / S; col = np.zeros((S, S, 3)) + .05; r = np.full((S, S), .6); h = np.zeros((S, S)); hl = lambda a: np.exp(-((a - .5) / .10) ** 2) * .85 + np.exp(-((a - .16) / .06) ** 2) * .32 + np.exp(-((a - .86) / .05) ** 2) * .26
    def cart(a, z, m):                                                  # a : tour (0 à 1), z : culot vers pointe
        g = hl((a + .5) % 1); case, bul = np.array([.74, .50, .17]), np.array([.66, .30, .15]); c = np.where((z < .74)[..., None], case, bul) * (.50 + 1.05 * g)[..., None] + (g ** 3)[..., None] * np.array([.40, .36, .24])
        c = np.where(((z > .035) & (z < .06) | (np.abs(z - .74) < .008))[..., None], c * .25, c); c = c * (.82 + .3 * noise(S, 64, 5))[..., None]; col[m] = c[m]; r[m] = .26 + .12 * noise(S, 128, 6)[m]
    m = (u < .5) & (v > .5); cart(np.clip((u - .02) / .44, 0, 1), np.clip((.98 - v) / .44, 0, 1), m)
    m = (u > .5) & (v > .48) & (v < .70); z = np.clip((v - .50) / .18, 0, 1); a = (u - .52) / .44 * 6 % 1; cart((a + .5) % 1, 1 - z, m); gap = m & ((a < .05) | (a > .95)); col[gap] = .02; ln = m & (np.abs(z - .55) < .05); col[ln] = col[ln] * .15 + .04
    m = (u >= .5) & (v < .48) & (u < .98); U, V = np.clip((u - .52) / .44, 0, 1), np.clip((v - .02) / .44, 0, 1); sky = np.exp(-((V - .16 - .10 * U) / .13) ** 2) * .42 + np.exp(-((V - .62 + .2 * U) / .035) ** 2) * .10; g = np.stack([.018 + .06 * V + sky * a for a in (.80, .92, 1.0)], -1) * (1 - .25 * np.abs(U - .5))[..., None]; col[m] = g[m]; r[m] = .09
    m2 = (u > .52) & (u < .75) & (v > .88); col[m2] = (.15 + .22 * hl(np.clip((v - .88) / .11, 0, 1)))[m2][:, None] * np.array([.9, .95, 1.]); r[m2] = .38
    save("divers", col, h, r, np.zeros((S, S, 3)))


if __name__ == "__main__":
    tissu(); atlas(); l = [keffieh(), cheche(), casquette(), lunettes(), bandouliere()]; H, bufs = [], []
    for p in l:
        v = np.concatenate(p.v); f = [np.concatenate(x) if x else np.zeros((0, 3), int) for x in p.f]; H.append({"n": p.name, "nv": len(v), "nvs": [len(v), 0, 0, 0], "f": [x.size for x in f]}); bufs.append(v.tobytes())
        for x in f:
            b = x.astype(np.uint16).tobytes(); bufs.append(b + b"\0" * (-len(b) % 4))
        q = pos(v); print(f"{p.name:12} {len(v):6} sommets, triangles {[len(x) for x in f]}  de {q.min(0).round(2)} à {q.max(0).round(2)}")
    j = json.dumps(H, separators=(",", ":")).encode(); j += b" " * (-len(j) % 4)
    with open(os.path.join(ROOT, "public/mdl/tenues.bin.gz"), "wb") as f, gzip.GzipFile("", "wb", 9, f, 0) as z:
        z.write(struct.pack("<I", len(j)) + j + b"".join(bufs))
