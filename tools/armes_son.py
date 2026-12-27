#!/usr/bin/env python3
"""Fabrique les sons d'armes de public/snd à partir de « The Free Firearm Sound Library » (CC0).

python3 tools/armes_son.py <dossier de la bibliothèque> <dossier des bruits de pas OpenGameArt>

Un tir enregistré brut est un pic de 5 ms suivi de presque rien : sur des enceintes normales, il « claque » comme une bille.
Chaque tir est donc remonté en couches, toutes tirées d'enregistrements réels : claquement (micro proche), souffle dense (même tir,
ralenti et compressé), coup grave, puis traîne séparée (micro éloigné dehors, pièce fermée dedans).
"""
import glob, json, os, subprocess, sys
import numpy as np

SR = 48000
LIB, OGA = sys.argv[1].rstrip('/') + '/', sys.argv[2].rstrip('/') + '/'
P, M = LIB + 'Prepared SFX/', LIB + 'Master Tracks/'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'snd', '')
rng = np.random.default_rng(7)
cache = {}


def load(p, ch=2):
    if (p, ch) not in cache:
        r = subprocess.run(['ffmpeg', '-v', 'error', '-i', 'file:' + p, '-f', 'f32le', '-ac', str(ch), '-ar', str(SR), '-'], capture_output=True)
        a = np.frombuffer(r.stdout, np.float32).reshape(-1, ch).astype(np.float64)
        assert len(a), (p, r.stderr[:200])
        cache[p, ch] = a - a.mean(0)
    return cache[p, ch]


def filt(a, lo=0, hi=0, o=4, peaks=()):
    """Passe-haut, passe-bas (pentes douces, sans phase) et bosses [fréquence, dB, largeur en octaves]."""
    n = len(a); f = np.maximum(np.fft.rfftfreq(2 * n, 1 / SR), 1); g = np.ones_like(f)
    if lo: g /= np.sqrt(1 + (lo / f) ** (2 * o))
    if hi: g /= np.sqrt(1 + (f / hi) ** (2 * o))
    for c, db, w in peaks: g *= 10 ** (db / 20 * np.exp(-(np.log2(f / c) / w) ** 2))
    return np.fft.irfft(np.fft.rfft(a, 2 * n, axis=0) * g[:, None], axis=0)[:n]


def minphase(a, lo=0, hi=0, o=2):
    """Filtre causal : aucun pré-écho devant l'attaque."""
    for fc, high in ((lo, 1), (hi, 0)):
        if not fc: continue
        for _ in range(o):
            k = np.exp(-2 * np.pi * fc / SR); n = 4096; h = (1 - k) * k ** np.arange(n)
            if high: h = -h; h[0] += 1
            m = len(a) + n; a = np.fft.irfft(np.fft.rfft(a, m, axis=0) * np.fft.rfft(h, m)[:, None], m, axis=0)[:len(a)]
    return a


def pitch(a, r):
    n = int(len(a) / r); x = np.arange(n) * r; i = np.minimum(x.astype(int), len(a) - 2); k = (x - i)[:, None]; return a[i] * (1 - k) + a[i + 1] * k


norm = lambda a, pk=1.: a * (pk / max(1e-9, np.abs(a).max()))
db = lambda v: 10 ** (v / 20)


def cut(p, t, L, ch=2, pre=.0008):
    """Isole le tir proche de t, calé sur son attaque."""
    a = load(p, ch); e = np.abs(a).max(1); i = max(0, int((t - .03) * SR)); w = e[i:i + int(.14 * SR)]; j = max(0, i + int(np.argmax(w > .25 * w.max())) - int(pre * SR)); s = a[j:j + int(L * SR)]
    return np.vstack([s, np.zeros((max(0, int(L * SR) - len(s)), ch))])


def env(a, ms):
    n = max(8, int(ms * SR / 1000)); q = np.concatenate([np.zeros(1), np.cumsum((a ** 2).mean(1))]); i = np.arange(len(a)); lo, hi = np.maximum(0, i - n // 2), np.minimum(len(a), i + n // 2 + 1); return np.sqrt((q[hi] - q[lo]) / (hi - lo)) + 1e-9


def shape(a, pts, ms=5, top=34):
    """Impose l'enveloppe voulue (ms, dB) en remontant les parties faibles : c'est ce qui donne du corps au tir."""
    t = np.arange(len(a)) / SR * 1000; tgt = db(np.interp(t, [p[0] for p in pts], [p[1] for p in pts])); e = env(a, ms); return a * np.minimum(tgt / e, db(top) / e.max())[:, None]


def sub(L, f0, f1, tau, drive=2.2, ch=2):
    """Coup grave : une chute de fréquence saturée, dont les harmoniques restent audibles sur de petites enceintes."""
    t = np.arange(int(L * SR)) / SR; ph = 2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t / .028)) / SR; return (np.tanh(np.sin(ph) * drive * np.exp(-t / tau)) * np.minimum(1, t / .0012))[:, None].repeat(ch, 1)


def mix(L, *parts, ch=2):
    o = np.zeros((int(L * SR), ch))
    for a, g, at in parts:
        i = int(at * SR); a = a[:len(o) - i]; o[i:i + len(a)] += (a if a.shape[1] == ch else a.mean(1, keepdims=True).repeat(ch, 1)) * g
    return o


def end(a, at): n = len(a); t = np.arange(n) / SR; k = np.clip((n / SR - t) / (n / SR - at), 0, 1); return a * (k * k * (3 - 2 * k))[:, None]
def clip(a, d): return np.tanh(norm(a) * d) / np.tanh(d)


AK, AR, NV, M12, TK, PQ, C45, SV, MN, CG, SK, PP = P + 'AK-47/', P + 'AR-15/', P + 'Nova/', P + 'Model 12/', P + 'Tikka/', P + 'Walther PPQ/', P + '1911/', P + 'Savage 10 .300 Blackout/', P + 'Mosin Nagant/', P + 'Carl Gustav M45/', P + 'SKS/', P + 'PPSh/'


def tir(src, ts, rate=1., body=.78, k=1., low=(150, 52, .07, .8), crack=1., blow=1., eq=(), over=2.4, mech=None, L=.52, other=None):
    """Un tir proche. k : durée du souffle. low : coup grave (départ, arrivée, durée, niveau)."""
    out = []
    for i, t in enumerate(ts):
        v = 1 + (i - (len(ts) - 1) / 2) * .012; a = cut(src, t, L * 1.2 + .1)
        c = shape(minphase(pitch(a, rate * v), 1100, 0, 1), [(0, 0), (9, -1), (24, -6), (60, -14), (120, -26), (260, -60)], 2.5)
        b = shape(minphase(pitch(a, rate * body * v), 100, 8000, 1), [(0, -1), (14 * k, -1.5), (45 * k, -5), (100 * k, -11), (190 * k, -20), (330 * k, -34), (520 * k, -60)], 7)
        m = [(c, .95 * crack, 0), (b, 1.0 * blow, .0004), (sub(L, low[0], low[1], low[2]), low[3] * .62, .001)]
        if other: m.append((shape(minphase(pitch(cut(other[0], other[1][i % len(other[1])], L * 1.2 + .1), other[2]), 200, 7000, 1), [(0, -2), (30, -5), (90, -14), (220, -30), (400, -60)], 5), other[3], 0))
        if mech: q = norm(minphase(load(mech[0], 2)[int(mech[1] * SR):int((mech[1] + .16) * SR)], 900, 9000, 1)); m.append((end(q, .08), mech[2], mech[3]))
        s = filt(clip(mix(L, *m), over), 42, 17500, 3, [*eq, (4800, 3.5, 1.1)]); s = clip(s, 1.9); out.append(end(norm(s, .985), L * .62))
    return out


def traine(src, ts, L=2.4, rate=1., lp=5200, d=1., lead=.03):
    """Écho dehors : vraie réverbération du site, remontée pour rester audible sous le tir."""
    out = []
    for t in ts:
        a = minphase(pitch(cut(src, t, L * rate + .2), rate), 70, lp, 1)[int(lead * SR):]; a = shape(a[:int(L * SR)], [(0, -16), (30, -4), (110 * d, 0), (260 * d, -5), (600 * d, -14), (1200 * d, -25), (2000 * d, -40), (2600 * d, -60)], 42, 30)
        w = np.fft.rfft(a, 2 * len(a), axis=0); f = np.fft.rfftfreq(2 * len(a), 1 / SR); s = np.arange(len(a)) / SR; dull = np.fft.irfft(w / np.sqrt(1 + (f / 1100) ** 4)[:, None], axis=0)[:len(a)]; q = np.clip(s / (.9 * d), 0, 1)[:, None]; out.append(end(norm(a * (1 - q) + dull * 1.5 * q, .9), L * .6))
    return out


def piece(src, ts, L=.95, rt=.62, rate=1.):
    """Écho dedans : premières réflexions serrées puis salle courte, calculées à partir du tir lui-même."""
    out = []
    for t in ts:
        a = minphase(pitch(cut(src, t, .3), rate), 120, 6500, 1); n = int(L * SR); s = np.arange(n) / SR; h = rng.standard_normal((n, 2)) * (np.exp(-6.9 * s / rt) * np.minimum(1, s / .012))[:, None] * .11
        for j in range(16): i = int((.004 + .05 * rng.random() ** 1.5) * SR); h[i, rng.integers(2)] += rng.choice([-1, 1]) * (1.2 - j * .05)
        m = n + len(a); y = np.fft.irfft(np.fft.rfft(a, m, axis=0) * np.fft.rfft(minphase(h, 0, 5200, 1), m, axis=0), m, axis=0)[:n]; out.append(end(norm(clip(y, 1.6), .9), L * .55))
    return out


def loin(src, ts, rate=1., L=2.):
    """Tir entendu de loin : claquement émoussé, grondement et écho."""
    out = []
    for t in ts:
        a = pitch(cut(src, t, L * rate + .2, 1), rate)[:int(L * SR)]; b = shape(minphase(a, 70, 2600, 1), [(0, 0), (30, -3), (90, -7), (220, -11), (500, -18), (1000, -28), (1700, -42), (2000, -60)], 26, 30); out.append(end(norm(clip(mix(L, (b, 1, 0), (sub(.3, 105, 46, .09, ch=1), .35, .002), ch=1), 1.7), .95), L * .55))
    return out


bolt = {'r': (M + 'AR-15/D_13.wav', .388), 'k': (M + 'AK-47/C_14.wav', .03), 's': (M + 'Carl Gustav M45_Swedish K/G_2.wav', .94), 'p': (M + 'Walther PPQ/X_17.wav', 1.164)}
near = {
    'm4': tir(AR + 'D_32P.wav', (.7, 5.644, .7), 1.02, .8, .92, (165, 58, .06, .75), 1.1, 1, [(3200, 2.5, .8), (240, 2, .8)], 2.6, (*bolt['r'], .10, .034)),
    'ak47': tir(AK + 'C_28P.wav', (.608, 3.256, 9.156), .97, .74, 1.12, (140, 48, .085, .95), .95, 1.05, [(1500, 2.5, .8), (190, 2.5, .8)], 2.9, (*bolt['k'], .12, .04)),
    'scar': tir(SV + 'T_27P.wav', (4.968, .948, 4.968), .95, .74, 1.1, (138, 47, .085, .95), 1, 1.05, [(2300, 2, .9), (170, 2.5, .8)], 2.8, (*bolt['r'], .10, .04), other=(AR + 'D_32P.wav', (.7, 5.644), .84, .6)),
    'mp5': tir(CG + 'G_31P.wav', (.308, 3.5, 6.724), 1.04, .86, .74, (190, 72, .045, .6), 1, .95, [(2600, 2.5, .8), (300, 2, .7)], 2.4, (*bolt['s'], .13, .028)),
    'm249': tir(AR + 'D_32P.wav', (.7, 5.644, 5.644), .88, .74, 1.02, (142, 50, .075, .95), 1, 1.05, [(1700, 2, .8), (180, 2.5, .8)], 3, (*bolt['k'], .17, .032), other=(AK + 'C_28P.wav', (.608, 3.256), .9, .7)),
    'm870': tir(M12 + 'K_22P.wav', (.84, 7.444), .94, .66, 1.45, (112, 38, .13, 1.15), .8, 1.15, [(900, 2, 1), (130, 3, .8)], 3, L=.72),
    'benelli': tir(NV + 'O_21P.wav', (.428, 3.464), .98, .7, 1.3, (120, 42, .11, 1.1), .85, 1.1, [(1200, 2, 1), (145, 2.5, .8)], 3, (*bolt['r'], .10, .06), .66),
    'm24': tir(TK + 'W_29P.wav', (.576, 5.664), .95, .66, 1.45, (125, 40, .13, 1.1), 1.25, 1.1, [(2600, 3, .8), (140, 2.5, .8)], 3, L=.75),
    'svd': tir(MN + 'M_26P.wav', (1.136, 6.104), .98, .7, 1.3, (128, 43, .11, 1.05), 1.15, 1.08, [(2200, 2.5, .8), (155, 2.5, .8)], 3, (*bolt['k'], .10, .055), .68),
    'glock': tir(PQ + 'X_39P.wav', (1.404, 6.444, 10.66), 1.02, .84, .8, (185, 68, .05, .65), 1.05, 1, [(2900, 2.5, .8), (280, 2, .7)], 2.5, (*bolt['p'], .11, .03)),
    'm1911': tir(C45 + 'A_42P.wav', (.94, 5.0), .98, .78, 1, (150, 54, .075, .85), .95, 1.05, [(1700, 2.5, .8), (210, 2.5, .8)], 2.7, (*bolt['p'], .09, .034)),
    'deagle': tir(C45 + 'A_42P.wav', (.94, 5.0), .82, .66, 1.35, (125, 40, .12, 1.1), 1.1, 1.12, [(2000, 2.5, .8), (145, 3, .8)], 3.1, L=.66, other=(TK + 'W_29P.wav', (.576, 5.664), 1.08, .75)),
}


def silence(src, ts, rate, f, k, mech):
    """Tir avec silencieux : souffle étouffé, mécanique bien présente."""
    out = []
    for t in ts:
        a = pitch(cut(src, t, .5), rate); b = shape(minphase(a, 140, f, 2), [(0, -3), (12, 0), (35 * k, -7), (80 * k, -18), (170 * k, -36), (300, -60)], 5); h = shape(minphase(a, 2500, 9000, 1), [(0, -8), (20, -12), (70, -24), (150, -45)], 4); q = end(norm(minphase(load(mech[0], 2)[int(mech[1] * SR):int((mech[1] + .16) * SR)], 700, 8000, 1)), .08)
        out.append(end(norm(filt(clip(mix(.42, (b, 1, 0), (h, .7, 0), (sub(.42, 170, 70, .035), .4, .001), (q, .3, .026)), 1.8), 60), .9), .24))
    return out


near['s_rifle'] = silence(M + 'SKS/U_19.wav', (2.612, 8.016), .98, 2300, 1, bolt['r']); near['s_pistol'] = silence(M + 'Walther PPQ/X_45.wav', (.824, 4.596), 1, 3000, .8, bolt['p'])
MID = {'r': (AR + 'D_24P.wav', 1.), 'k': (AK + 'C_31P.wav', .96), 'p': (PQ + 'X_31P.wav', 1.), 's': (NV + 'O_17P.wav', .95), 'h': (TK + 'W_24P.wav', .97)}


def shots(p, n=2):
    a = load(p); e = np.abs(a).max(1); w = int(.004 * SR); e = e[:len(e) // w * w].reshape(-1, w).max(1); o, last = [], -9
    for i, v in enumerate(e):
        t = i * w / SR
        if v > .3 * e.max():
            if t - last > .6 and t + .6 < len(a) / SR: o.append(t)
            last = t
    return (o * n)[:n]


tail = {}; far = {}
for k, (p, r) in MID.items():
    ts = shots(p); big = k in 'sh'; print('traîne', k, [round(t, 2) for t in ts])
    tail['o_' + k] = traine(p, ts, 2.9 if big else 2.2, r, 4200 if big else 5200, 1.25 if big else .95); tail['i_' + k] = piece(p, ts, 1.15 if big else .9, .8 if big else .6, r); far[k] = loin(p, ts, r, 2.4 if big else 1.8)

# explosions : tirs de fusil très ralentis, souffle long, gravats
G = [s for s in glob.glob(OGA + 'opengameart-sound-effect-11/fantozzis*/Fantozzi-footsteps/Fantozzi-footsteps/ogg/*Stone*.ogg')]; G.sort(); assert G
def gravats(L, n, seed):
    r = np.random.default_rng(seed); o = np.zeros((int(L * SR), 2))
    for _ in range(n): q = norm(pitch(load(G[r.integers(len(G))], 1), r.uniform(.8, 2.2)))[:int(.3 * SR)]; i = int(min(L - .32, .12 + r.exponential(.5)) * SR); pan = r.random(); o[i:i + len(q)] += q * [1 - pan, pan] * r.uniform(.1, .5) * np.exp(-i / SR)
    return o
def boum(p, t, seed):
    a = cut(p, t, 1.6); b = shape(minphase(pitch(a, .42), 34, 1800, 1), [(0, -2), (60, 0), (200, -4), (500, -11), (1100, -22), (2000, -36), (3000, -60)], 24); c = shape(minphase(pitch(a, .8), 700, 0, 1), [(0, 0), (20, -3), (80, -14), (260, -34), (500, -60)], 4); return end(norm(filt(clip(mix(3, (c, .55, 0), (b, 1.1, .001), (sub(3, 95, 27, .34, 2.6), 1.1, .002), (gravats(3, 34, seed), .5, 0)), 2.8), 26), .985), 1.8)
boom = {'boom': [boum(M12 + 'K_22P.wav', .84, 1), boum(TK + 'W_29P.wav', .576, 2), boum(NV + 'O_21P.wav', .428, 3)]}

# impacts et douilles : chocs réels de pierre, métal et bois, courts et sans note
MT = sorted(glob.glob(OGA + 'opengameart-sound-effect-8/metal*/**/*.wav', recursive=True)); WD = sorted(glob.glob(OGA + 'opengameart-sound-effect-11/different-steps*/**/wood0*.ogg', recursive=True)); SD = sorted(glob.glob(OGA + 'opengameart-sound-effect-11/fantozzis*/Fantozzi-footsteps/Fantozzi-footsteps/ogg/*Sand*.ogg')); assert MT and WD and SD
def choc(p, rate, lo, hi, L, pts, thump, seed, extra=None):
    a = load(p, 1); e = np.abs(a).max(1); j = max(0, int(np.argmax(e > .3 * e.max())) - 40); s = pitch(a[j:j + int((L + .1) * rate * SR)], rate); s = np.vstack([s, np.zeros((max(0, int(L * SR) - len(s)), 1))])[:int(L * SR)]; m = [(shape(minphase(s, lo, hi, 1), pts, 3), 1, 0), (sub(L, thump[0], thump[1], .025, ch=1), thump[2], 0)]
    if extra is not None: m.append((extra, .5, .015))
    return end(norm(clip(mix(L, *m, ch=1), 2), .9), L * .5)
dust = lambda seed: gravats(.4, 9, seed).mean(1, keepdims=True)
imp = {
    'concrete': [choc(G[i], 1.35 + .1 * i, 250, 9000, .4, [(0, 0), (10, -4), (40, -14), (120, -26), (400, -50)], (320, 110, .5), i, dust(40 + i)) for i in range(4)],
    'metal': [choc(MT[i * 3], 1.25 + .08 * i, 260, 5200, .34, [(0, 0), (8, -3), (40, -11), (110, -22), (340, -50)], (260, 120, .7), i) for i in range(4)],
    'wood': [choc(WD[i % len(WD)], 1.5 + .1 * i, 160, 5000, .3, [(0, 0), (12, -4), (50, -16), (130, -32), (300, -60)], (300, 130, .6), i) for i in range(4)],
    'sand': [choc(SD[i], 1.2 + .08 * i, 160, 5200, .36, [(0, -2), (15, 0), (60, -10), (160, -24), (360, -50)], (210, 80, .7), i) for i in range(4)],
    'flesh': [choc(SD[i + 1], .7, 90, 1500, .24, [(0, 0), (20, -3), (60, -14), (140, -34), (240, -60)], (190, 75, 1.2), i) for i in range(3)],
    'shell': [choc(MT[i * 4 + 1], 2.1 + .15 * i, 1400, 7000, .2, [(0, 0), (4, -5), (20, -16), (60, -28), (200, -55)], (500, 300, .05), i) for i in range(5)],
}


def sprite(name, items, ch, br):
    idx, parts, t = {}, [np.zeros((int(.1 * SR), ch))], .1; parts[0][int(.05 * SR):int(.05 * SR) + 24] = .95
    for k, l in items.items():
        for a in l: a = a if a.shape[1] == ch else a.mean(1, keepdims=True).repeat(ch, 1); idx.setdefault(k, []).append([round(t, 4), round(len(a) / SR, 3)]); gap = np.zeros((int(.06 * SR) + (-len(a)) % 48, ch)); parts += [a, gap]; t += (len(a) + len(gap)) / SR
    d = np.vstack(parts).clip(-1, 1).astype(np.float32); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', str(ch), '-ar', str(SR), '-i', '-', '-c:a', 'libmp3lame', '-b:a', br, '-ar', '44100', OUT + name + '.mp3'], input=d.tobytes(), check=True); print(name, round(t, 1), 's', os.path.getsize(OUT + name + '.mp3') // 1000, 'ko'); return idx


ix = json.load(open(OUT + 'index.json'))
ix.update(near=sprite('near', near, 2, '192k'), tail=sprite('tail', tail, 2, '112k'), far=sprite('far', far, 1, '80k'), boom=sprite('boom', boom, 2, '128k'), imp=sprite('imp', imp, 1, '96k'))
json.dump(ix, open(OUT + 'index.json', 'w'), separators=(',', ':'))
for k, v in {**near, **boom, **{'t_' + k: v for k, v in tail.items()}, **{'i_' + k: v for k, v in imp.items()}}.items():
    a = v[0]; m = a.mean(1); F = np.abs(np.fft.rfft(m, 1 << 17)) ** 2; f = np.fft.rfftfreq(1 << 17, 1 / SR); e = env(a, 10); print(f'{k:9s}', ' '.join(f'{10 * np.log10(F[(f >= x) & (f < y)].sum() / F.sum() + 1e-9):6.1f}' for x, y in ((20, 80), (80, 160), (160, 400), (400, 1200), (1200, 4000), (4000, 9000), (9000, 16000))), ' env', ' '.join(f'{t}:{20 * np.log10(e[min(len(e) - 1, int(t * 48))]):.0f}' for t in (5, 30, 80, 150, 300)))
