// Musiques des danses : compositions originales, synthétisées au vol (aucun fichier audio, aucun extrait).
// Une boucle = 64 pas. Batterie : k grosse caisse, s caisse claire, c clap, h charleston, o charleston ouvert, r cloche.
// Notes : [pas, note MIDI ou accord, durée en pas].
const rep = (s, n) => s.repeat(n);
const seq = (bars, len = 16) => bars.flatMap((b, i) => b.map(([s, ...r]) => [s + i * len, ...r]));

const TRACKS = {
  floss: {                                                              // électro-funk joyeux
    bpm: 126, d: { k: rep('x...x...x...x...', 4), c: rep('....x.......x..x', 4), h: rep('..x...x...x...xx', 4), r: rep('x..x..x.....x...', 4) },
    bass: { w: 'square', cut: 620, n: seq([[[0, 45, 2], [3, 45, 1], [6, 57, 1], [8, 45, 2], [11, 48, 1], [14, 50, 2]], [[0, 41, 2], [3, 41, 1], [6, 53, 1], [8, 41, 2], [11, 45, 1], [14, 43, 2]], [[0, 38, 2], [3, 38, 1], [6, 50, 1], [8, 38, 2], [11, 41, 1], [14, 45, 2]], [[0, 40, 2], [3, 40, 1], [6, 52, 1], [8, 40, 2], [10, 43, 1], [12, 44, 3]]]) },
    lead: { w: 'square', g: .1, dec: .16, n: seq([[[0, 76, 1], [2, 72, 1], [4, 69, 1], [7, 72, 1], [10, 76, 1], [12, 79, 2]], [[0, 77, 1], [2, 72, 1], [4, 69, 1], [7, 72, 1], [10, 74, 2]], [[0, 74, 1], [2, 77, 1], [4, 81, 1], [7, 77, 1], [10, 74, 1], [12, 72, 2]], [[0, 71, 1], [2, 74, 1], [4, 76, 1], [6, 80, 1], [8, 83, 3]]]) },
  },
  fresh: {                                                              // funk à l'ancienne, cuivres et basse ronde
    bpm: 95, swing: .16, d: { k: rep('x..x..x...x..x..', 4), s: rep('....x..x.x..x...', 4), h: rep('x.x.x.x.x.x.x.xx', 4), o: rep('..............x.', 4) },
    bass: { w: 'sawtooth', cut: 520, n: seq([[[0, 43, 2], [3, 43, 1], [6, 46, 1], [7, 48, 2], [10, 41, 1], [12, 43, 1], [14, 53, 1]], [[0, 43, 2], [3, 43, 1], [6, 50, 1], [8, 48, 1], [10, 46, 2], [13, 41, 2]], [[0, 48, 2], [3, 48, 1], [6, 51, 1], [7, 53, 2], [10, 46, 1], [12, 48, 1], [14, 58, 1]], [[0, 50, 2], [3, 50, 1], [6, 48, 1], [8, 46, 2], [11, 45, 1], [12, 41, 2]]]) },
    chord: { w: 'sawtooth', cut: 2200, g: .07, dec: .16, n: seq([[[4, [67, 70, 74, 77], 1], [11, [67, 70, 74, 77], 1]], [[4, [67, 70, 74, 77], 1], [10, [65, 69, 72], 1], [14, [66, 70, 73], 1]], [[4, [67, 70, 75], 1], [11, [67, 70, 75], 1]], [[4, [66, 69, 72, 77], 1], [7, [66, 69, 72, 77], 1], [12, [65, 69, 72], 2]]]) },
    lead: { w: 'triangle', g: .13, dec: .22, n: [[32, 79, 2], [35, 82, 1], [37, 79, 1], [39, 77, 2], [42, 75, 3], [48, 74, 1], [50, 77, 1], [52, 81, 2], [56, 79, 4]] },
  },
  billy: {                                                              // rebond léger : basse en contretemps et marimba
    bpm: 85.5, d: { k: rep('x...x.x.x...x...', 4), c: rep('..x...x...x...x.', 4), h: rep('xxxxxxxxxxxxxxxx', 4), r: rep('........x..x....', 4) },
    bass: { w: 'triangle', cut: 900, g: .5, n: seq([[[0, 41, 1], [3, 41, 1], [4, 48, 1], [7, 41, 1], [8, 44, 1], [11, 44, 1], [12, 46, 2]], [[0, 41, 1], [3, 41, 1], [4, 48, 1], [7, 51, 1], [8, 48, 1], [10, 46, 1], [12, 44, 2]], [[0, 37, 1], [3, 37, 1], [4, 44, 1], [7, 37, 1], [8, 39, 1], [11, 39, 1], [12, 46, 2]], [[0, 41, 1], [3, 41, 1], [4, 48, 1], [6, 53, 1], [8, 51, 1], [10, 48, 1], [12, 40, 2]]]) },
    lead: { w: 'sine', g: .2, dec: .12, mallet: 1, n: seq([[[0, 72, 1], [2, 77, 1], [3, 75, 1], [6, 72, 1], [8, 80, 1], [10, 77, 1], [13, 75, 1]], [[0, 72, 1], [2, 77, 1], [3, 80, 1], [6, 84, 1], [8, 82, 1], [11, 80, 1], [14, 77, 1]], [[0, 73, 1], [2, 77, 1], [3, 80, 1], [6, 77, 1], [8, 79, 1], [10, 75, 1], [13, 72, 1]], [[0, 72, 1], [1, 75, 1], [2, 77, 1], [4, 80, 1], [6, 77, 1], [8, 84, 1], [12, 76, 2]]]) },
  },
  justice: {                                                            // disco-funk nerveux
    bpm: 120, d: { k: rep('x...x...x...x...', 4), s: rep('....x.......x...', 4), h: rep('x.xxx.xxx.xxx.xx', 4), o: rep('..x...x...x...x.', 4) },
    bass: { w: 'sawtooth', cut: 700, n: seq([[[0, 40, 1], [2, 52, 1], [3, 40, 1], [6, 52, 1], [8, 43, 1], [10, 55, 1], [11, 43, 1], [14, 45, 2]], [[0, 45, 1], [2, 57, 1], [3, 45, 1], [6, 57, 1], [8, 47, 1], [10, 59, 1], [12, 47, 1], [14, 42, 2]]].flatMap(b => [b, b])) },
    chord: { w: 'square', cut: 1500, g: .045, dec: .1, n: seq([[[2, [64, 67, 71], 1], [6, [64, 67, 71], 1], [9, [62, 67, 71], 1], [14, [64, 69, 72], 1]], [[2, [64, 67, 71], 1], [6, [64, 67, 71], 1], [9, [62, 67, 71], 1], [13, [64, 69, 72], 2]], [[2, [64, 69, 72], 1], [6, [64, 69, 72], 1], [9, [66, 69, 74], 1], [14, [66, 71, 75], 1]], [[2, [64, 69, 72], 1], [6, [64, 69, 72], 1], [9, [66, 71, 75], 1], [12, [66, 71, 75], 1], [14, [66, 71, 75], 1]]]) },
    lead: { w: 'sawtooth', g: .07, dec: .2, n: seq([[[0, 76, 2], [4, 79, 1], [6, 83, 2], [11, 81, 1], [12, 79, 3]], [], [[0, 81, 2], [4, 84, 1], [6, 83, 2], [11, 81, 1], [12, 78, 3]], [[8, 83, 1], [10, 81, 1], [12, 78, 1], [14, 75, 1]]]) },
  },
  hips: {                                                               // balancement chaloupé
    bpm: 75, d: { k: rep('x...x...', 8), s: rep('...x..x.', 8), h: rep('x.x.x.xx', 8), r: rep('..x....x........', 4) },
    bass: { w: 'sine', cut: 900, g: .62, n: seq([[[0, 45, 3], [3, 45, 3], [6, 52, 2], [8, 45, 3], [11, 45, 2], [14, 43, 2]], [[0, 41, 3], [3, 41, 3], [6, 48, 2], [8, 41, 3], [11, 41, 2], [14, 40, 2]], [[0, 38, 3], [3, 38, 3], [6, 45, 2], [8, 38, 3], [11, 38, 2], [14, 41, 2]], [[0, 40, 3], [3, 40, 3], [6, 47, 2], [8, 40, 3], [11, 44, 2], [14, 47, 2]]]) },
    lead: { w: 'triangle', g: .15, dec: .24, n: seq([[[0, 81, 1], [3, 84, 1], [6, 83, 1], [8, 81, 2], [11, 76, 2]], [[0, 77, 1], [3, 81, 1], [6, 79, 1], [8, 77, 2], [11, 72, 2]], [[0, 74, 1], [3, 77, 1], [6, 81, 1], [8, 84, 2], [11, 83, 1], [13, 81, 1]], [[0, 80, 1], [3, 83, 1], [6, 80, 1], [8, 76, 4]]]) },
  },
  rage: {                                                               // trap sombre : basse longue et charleston qui roule
    bpm: 158, d: { k: 'x.........x.....x.....x.........' + 'x.........x...x.x.....x.....x...', c: rep('................x...............', 2), h: 'x.x.x.x.x.x.xxxxx.x.x.x.x.xxx.x.' + 'x.x.x.x.xxxxx.x.x.x.x.x.x.x.xxxx', o: rep('............................x...', 2) },
    bass: { w: 'sine', cut: 700, g: .8, drive: 1, n: [[0, 33, 9], [10, 33, 5], [16, 33, 5], [22, 36, 8], [32, 29, 9], [42, 29, 4], [46, 29, 2], [48, 28, 6], [54, 28, 5], [60, 32, 4]] },
    lead: { w: 'sine', g: .13, dec: .5, bell: 1, n: [[0, 81, 4], [6, 84, 3], [12, 83, 4], [20, 76, 4], [26, 80, 4], [32, 81, 4], [38, 77, 3], [44, 76, 4], [52, 74, 3], [56, 71, 6]] },
    pad: { g: .035, n: [[0, [57, 60, 64], 32], [32, [53, 57, 60], 16], [48, [52, 56, 59], 16]] },
  },
};

const hz = m => 440 * 2 ** ((m - 69) / 12);
export const loopTime = id => 64 * 15 / TRACKS[id].bpm;

// Rend la boucle dans un tampon mono dont la fin s'enchaîne sur le début.
export async function renderTrack(id, sr) {
  const T = TRACKS[id], st = 15 / T.bpm, L = 64 * st, tail = .7, N = Math.round(L * sr), o = new OfflineAudioContext(1, N + Math.round(tail * sr), sr);
  const bus = o.createGain(), sh = o.createWaveShaper(), cv = new Float32Array(257); for (let i = 0; i < 257; i++) cv[i] = Math.tanh((i / 128 - 1) * 1.5); sh.curve = cv; bus.gain.value = .8; bus.connect(sh).connect(o.destination);
  const noise = o.createBuffer(1, sr, sr), nd = noise.getChannelData(0); for (let i = 0; i < sr; i++) nd[i] = Math.random() * 2 - 1;
  const at = s => s * st + (s % 2 ? (T.swing || 0) * st : 0);
  const env = (t, g, d, a = .002) => { const v = o.createGain(); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + a); v.gain.exponentialRampToValueAtTime(.0006, t + a + d); v.connect(bus); return v; };
  const hiss = (t, type, f, q, g, d) => { const s = o.createBufferSource(), k = o.createBiquadFilter(); s.buffer = noise; k.type = type; k.frequency.value = f; k.Q.value = q; s.connect(k).connect(env(t, g, d)); s.start(t, Math.random() * .4, d + .05); };
  const osc = (w, f, t, d, to, det = 0) => { const s = o.createOscillator(); s.type = w; s.frequency.setValueAtTime(f, t); s.detune.value = det; s.connect(to); s.start(t); s.stop(t + d + .05); return s; };
  const hit = {
    k: t => { const s = osc('sine', 150, t, .3, env(t, .95, .26)); s.frequency.exponentialRampToValueAtTime(46, t + .09); hiss(t, 'lowpass', 2500, .5, .2, .015); },
    s: t => { hiss(t, 'highpass', 1500, .5, .42, .15); osc('triangle', 195, t, .1, env(t, .35, .09)); },
    c: t => { for (const d of [0, .011, .023]) hiss(t + d, 'bandpass', 1500, 1.1, .5, d ? .13 : .02); },
    h: t => hiss(t, 'highpass', 8200, .7, .13, .035), o: t => hiss(t, 'highpass', 7200, .7, .14, .16), r: t => { osc('square', 562, t, .1, env(t, .07, .1)); osc('square', 845, t, .1, env(t, .07, .1)); },
  };
  for (const [k, p] of Object.entries(T.d)) for (let i = 0; i < 64; i++) if (p[i] === 'x') hit[k](at(i));
  const low = f => { const k = o.createBiquadFilter(); k.type = 'lowpass'; k.frequency.value = f; k.Q.value = 1.4; return k; };
  for (const [s, m, l] of T.bass.n) {
    const t = at(s), d = l * st * .95, v = o.createGain(), k = low(T.bass.cut), g = T.bass.g || .34; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + .006); v.gain.setValueAtTime(g, t + d * .7); v.gain.linearRampToValueAtTime(0, t + d);
    k.frequency.setValueAtTime(T.bass.cut * 2.2, t); k.frequency.exponentialRampToValueAtTime(T.bass.cut, t + .12); k.connect(v).connect(bus); const q = osc(T.bass.w, hz(m), t, d, k); if (T.bass.drive) { q.frequency.setValueAtTime(hz(m) * 1.7, t); q.frequency.exponentialRampToValueAtTime(hz(m), t + .05); osc('triangle', hz(m + 12), t, d, k); }
  }
  for (const p of [T.chord, T.lead]) for (const [s, m, l] of p?.n || []) for (const n of [m].flat()) {
    const t = at(s), d = Math.max(p.dec, l * st * .9), v = env(t, p.g, d, .004), k = low(p.cut || 5200); k.connect(v); osc(p.w, hz(n), t, d, k, -5); if (!p.mallet && !p.bell) osc(p.w, hz(n), t, d, k, 6);
    if (p.mallet) osc('sine', hz(n) * 4, t, .05, env(t, p.g * .4, .045)); if (p.bell) osc('sine', hz(n) * 2.76, t, .3, env(t, p.g * .3, .22));
  }
  for (const [s, m, l] of T.pad?.n || []) for (const n of m) for (const det of [-9, 8]) { const t = at(s), d = l * st, v = o.createGain(), k = low(900); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(T.pad.g, t + .3); v.gain.setValueAtTime(T.pad.g, t + d - .3); v.gain.linearRampToValueAtTime(0, t + d); k.connect(v).connect(bus); osc('sawtooth', hz(n), t, d, k, det); }
  const r = (await o.startRendering()).getChannelData(0), b = new AudioBuffer({ length: N, sampleRate: sr, numberOfChannels: 1 }), w = b.getChannelData(0); w.set(r.subarray(0, N)); for (let i = N; i < r.length; i++) w[i - N] += r[i];
  let e = 0, top = 0; for (const v of w) { e += v * v; top = Math.max(top, Math.abs(v)); } const k = Math.min(.2 / Math.sqrt(e / N), .98 / top); for (let i = 0; i < N; i++) w[i] *= k; return b;      // même volume pour toutes
}
