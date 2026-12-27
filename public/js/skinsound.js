// Sons propres aux collections : une couche posée sur le vrai tir, un son d'élimination, un son de prise en main. Tout est fabriqué ici, rien n'est emprunté.
import { SKINS } from './skins.js';
const r = (a, b) => a + Math.random() * (b - a);

// Une note riche : modulation de fréquence, avec glissando. o : f1 (fin), m (rapport), i (richesse), a (attaque), t (type)
function fm(A, f, d, g, o = {}) {
  const c = A.ctx, t = c.currentTime + (o.at || 0), s = c.createOscillator(), m = c.createOscillator(), mg = c.createGain(), e = c.createGain(), a = o.a || .003; s.type = o.t || 'sine'; s.frequency.setValueAtTime(f, t); m.frequency.setValueAtTime(f * (o.m || 2.01), t); if (o.f1) { s.frequency.exponentialRampToValueAtTime(o.f1, t + d); m.frequency.exponentialRampToValueAtTime(o.f1 * (o.m || 2.01), t + d); }
  mg.gain.setValueAtTime(f * (o.i ?? 1), t); mg.gain.exponentialRampToValueAtTime(Math.max(.01, f * .02), t + d * .8); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(.0004, t + d); m.connect(mg).connect(s.frequency); s.connect(e).connect(A.out(o.pos, 1, o.ref || 4, o.solid, o.wet ?? .4)); s.start(t); m.start(t); s.stop(t + d + .05); m.stop(t + d + .05);
}
const bells = (A, l, d, g, o = {}) => l.forEach((f, i) => fm(A, f, d * r(.85, 1.1), g, { m: 3.51, i: .7, at: (o.at || 0) + i * (o.step || 0), ...o, ...(o.step ? { at: (o.at || 0) + i * o.step } : {}) }));
const N = (A, f, f1, d, g, o = {}) => A.tick({ f, f1, d, g, q: o.q ?? 1, type: o.type, at: o.at, pos: o.pos, ref: o.ref || 4, wet: o.wet ?? .35, solid: o.solid });

// g : volume (1 pour soi, plus fort si le son est placé dans l'espace) ; p : options de position
const SHOT = {
  pixel: (A, g, p) => fm(A, 880, .07, .05 * g, { f1: 220, t: 'square', i: 0, ...p }), marbre: (A, g, p) => fm(A, 1250, .16, .035 * g, { m: 2.76, i: .5, ...p }), bonbon: (A, g, p) => fm(A, 520, .1, .07 * g, { f1: 1150, i: .1, ...p }), carbone: (A, g, p) => N(A, 5200, 2600, .05, .16 * g, { type: 'highpass', ...p }), relief: (A, g, p) => fm(A, 140, .14, .13 * g, { f1: 70, i: .4, ...p }),
  damas: (A, g, p) => { fm(A, 1900 * r(.97, 1.03), .42, .045 * g, { m: 1.41, i: 1.2, ...p }); N(A, 6400, 3800, .09, .14 * g, p); },
  kintsugi: (A, g, p) => bells(A, [1568, 2349].map(f => f * r(.99, 1.01)), .5, .028 * g, p),
  givre: (A, g, p) => { bells(A, [2637, 3951, 5274].slice(0, 2), .34, .022 * g, p); N(A, 7800, 4200, .16, .16 * g, { type: 'highpass', ...p }); },
  arcade: (A, g, p) => { fm(A, 1320, .13, .055 * g, { f1: 165, t: 'sawtooth', i: .3, ...p }); fm(A, 2640, .05, .03 * g, { f1: 660, t: 'square', i: 0, ...p }); },
  magma: (A, g, p) => { fm(A, 110, .34, .20 * g, { f1: 38, i: 2.4, m: .5, ...p }); N(A, 900, 240, .32, .34 * g, { q: .7, ...p }); },
  foudre: (A, g, p) => { for (let i = 0; i < 3; i++) N(A, r(3200, 7000), 1400, .03, .3 * g, { at: r(0, .11), ...p }); fm(A, 95, .2, .11 * g, { t: 'sawtooth', i: 1.6, m: 7.3, ...p }); },
  abysse: (A, g, p) => { fm(A, 320, .34, .10 * g, { f1: 86, i: .5, m: .5, ...p }); N(A, 620, 180, .28, .30 * g, { q: 3, ...p }); },
  nebuleuse: (A, g, p) => { fm(A, 1700, .30, .06 * g, { f1: 130, i: 1.2, m: 1.5, ...p }); fm(A, 65, .3, .12 * g, { f1: 40, i: .2, ...p }); },
  dragon: (A, g, p) => { fm(A, 190, .36, .13 * g, { f1: 62, t: 'sawtooth', i: 1.5, m: .51, ...p }); N(A, 1500, 420, .30, .30 * g, { q: .8, ...p }); },
  seraphin: (A, g, p) => { bells(A, [1046, 1568, 2093].map(f => f * r(.995, 1.005)), .55, .022 * g, p); N(A, 5200, 2200, .16, .10 * g, { type: 'highpass', ...p }); },
};
const KILL = {
  pixel: (A, g, p) => bells(A, [523, 784, 1046], .1, .07 * g, { step: .06, m: 1, i: 0, t: 'square', ...p }), marbre: (A, g, p) => bells(A, [784, 1175], .5, .06 * g, { step: .08, ...p }), bonbon: (A, g, p) => bells(A, [660, 990, 1320], .18, .07 * g, { step: .05, i: .1, ...p }), carbone: (A, g, p) => { N(A, 3000, 900, .2, .5 * g, p); fm(A, 220, .3, .12 * g, { f1: 110, ...p }); }, relief: (A, g, p) => bells(A, [294, 440], .5, .09 * g, { step: .09, ...p }),
  damas: (A, g, p) => { for (let i = 0; i < 3; i++) { N(A, 7200, 2400, .15, .55 * g, { at: i * .1, type: 'highpass', ...p }); fm(A, 1500 + i * 420, .7, .06 * g, { m: 1.41, i: 1.4, at: i * .1, ...p }); } },
  kintsugi: (A, g, p) => { for (let i = 0; i < 16; i++) bells(A, [r(1800, 5200)], r(.12, .4), .035 * g, { at: .54 + Math.random() * .3, ...p }); N(A, 6000, 2600, .16, .7 * g, { at: .54, type: 'highpass', ...p }); bells(A, [392, 587, 784, 1175], 1.8, .05 * g, { step: .1, at: .1, ...p }); },
  givre: (A, g, p) => { N(A, 900, 6200, .34, .35 * g, { q: 4, ...p }); bells(A, [1318, 1976, 2637], .7, .04 * g, { step: .07, ...p }); for (let i = 0; i < 18; i++) bells(A, [r(2600, 7000)], r(.08, .3), .03 * g, { at: .74 + Math.random() * .35, ...p }); N(A, 5200, 1500, .22, .8 * g, { at: .74, ...p }); },
  arcade: (A, g, p) => { bells(A, [440, 554, 659, 880, 1109, 1319], .11, .065 * g, { step: .07, m: 1, i: 0, t: 'square', ...p }); fm(A, 1760, .5, .05 * g, { f1: 110, t: 'sawtooth', at: .45, ...p }); },
  magma: (A, g, p) => { fm(A, 70, 1.5, .5 * g, { f1: 28, i: 3, m: .5, ...p }); N(A, 300, 1500, .5, .9 * g, { q: .6, at: .18, ...p }); N(A, 1400, 200, 1.1, .8 * g, { q: .5, at: .5, ...p }); for (let i = 0; i < 9; i++) N(A, r(500, 1500), 300, .05, .5 * g, { at: r(.4, 1.6), ...p }); },
  foudre: (A, g, p) => { for (const t of [0, .13, .3]) { N(A, 7000, 700, .09, 1.6 * g, { at: t, q: .4, ...p }); N(A, 240, 60, .8, 1.2 * g, { at: t + .02, type: 'lowpass', ...p }); } for (let i = 0; i < 14; i++) N(A, r(2500, 6500), 1200, .02, .4 * g, { at: r(.3, 1.1), ...p }); },
  abysse: (A, g, p) => { fm(A, 58, 2, .42 * g, { f1: 34, i: 1.2, m: 1.02, a: .2, ...p }); fm(A, 190, 1.4, .13 * g, { f1: 92, i: .8, m: 1.51, a: .25, at: .25, ...p }); for (let i = 0; i < 10; i++) fm(A, r(300, 700), .09, .06 * g, { f1: r(900, 1500), i: 0, at: r(.5, 1.7), ...p }); N(A, 420, 130, 1.3, .7 * g, { q: 2, at: .5, ...p }); },
  nebuleuse: (A, g, p) => { fm(A, 60, 1.4, .3 * g, { f1: 420, i: 1.8, m: 1.5, a: .9, ...p }); N(A, 300, 4200, 1.35, .4 * g, { q: 2, ...p }); fm(A, 900, .7, .16 * g, { f1: 32, i: 1.4, m: .5, at: 1.42, ...p }); N(A, 5000, 200, .7, .9 * g, { q: .4, at: 1.42, ...p }); bells(A, [523, 830, 1244], 1.6, .03 * g, { at: 1.5, ...p }); },
  dragon: (A, g, p) => { fm(A, 130, 1.5, .30 * g, { f1: 48, t: 'sawtooth', i: 2.2, m: .503, a: .12, ...p }); fm(A, 210, 1.1, .14 * g, { f1: 70, t: 'sawtooth', i: 3, m: 1.013, a: .1, at: .1, ...p }); N(A, 700, 2400, 1.1, .7 * g, { q: .7, ...p }); fm(A, 80, .9, .5 * g, { f1: 30, i: 2, at: 1.24, ...p }); N(A, 3200, 240, .7, 1.1 * g, { q: .4, at: 1.24, ...p }); },
  seraphin: (A, g, p) => { bells(A, [523, 659, 784, 988, 1175], 2.6, .038 * g, { step: .05, i: .3, m: 2, a: .06, ...p }); bells(A, [262, 392], 2.6, .06 * g, { i: .2, m: 2, a: .25, ...p }); bells(A, [2093, 2637, 3136, 3951], 1.1, .018 * g, { step: .13, at: .3, ...p }); N(A, 2600, 6800, 1.2, .12 * g, { type: 'highpass', ...p }); },
};
// Couche de tir ; pos : place du tireur (rien pour soi).
export function shot(A, skin, pos, sup, solid) { const K = SKINS[skin]; if (!K || !A.ctx) return; const c = A.cat; A.cat = 'arm'; const d = pos ? Math.hypot(pos.x - A.ear.x, pos.z - A.ear.z) : 0; if (d < 55) SHOT[K.fam]?.(A, (pos ? 1.6 : 1) * (sup ? .55 : 1) * (1 + (SHOT[K.fam] && K.r > 1 ? .5 : 0)), pos ? { pos, solid, at: d / 343 } : {}); A.cat = c; }
export function kill(A, skin, pos) { const K = SKINS[skin]; if (!K || !A.ctx) return; const c = A.cat; A.cat = 'hit'; KILL[K.fam]?.(A, pos ? 1.5 : .8, pos ? { pos, ref: 7 } : {}); A.cat = c; }
export function draw(A, skin) { const K = SKINS[skin]; if (!K || !A.ctx || K.r < 2) return; const c = A.cat; A.cat = 'arm'; SHOT[K.fam](A, .55, { wet: .8 }); A.cat = c; }

// Ouverture d'un caisson (durées du Studio) : il tremble, les verrous sautent, puis une montée d'autant plus riche que l'objet est rare.
export function crate(A, rar) {
  if (!A.ctx) return; fm(A, 46, 1.05, .16, { f1: 92, i: .8, m: .5, a: .5 }); N(A, 260, 1500, 1, .16, { q: .8 }); for (let i = 0; i < 9; i++) N(A, r(700, 1300), 500, .04, .22, { at: .12 + i * .09 + r(0, .03), q: 3 });
  for (const at of [.94, 1]) { N(A, 2400, 700, .08, .7, { at, q: 1.6 }); fm(A, 210, .16, .14, { f1: 90, i: 2, m: 2.7, at }); }
  N(A, 500, 5200, .8, .2 + rar * .07, { at: 1.04, q: .6 }); fm(A, 62, .9, .16 + rar * .03, { f1: 34, i: .3, at: 1.04 });
  bells(A, [392, 494, 587, 784, 988, 1175].slice(0, 2 + rar), 1 + rar * .35, .05, { at: 1.12, step: .085 }); if (rar > 2) { bells(A, [1568, 1976, 2349, 3136], 2.4, .022, { at: 1.7, step: .13 }); fm(A, 98, 2.6, .10, { i: .5, m: 1, a: .3, at: 1.1 }); }
}
