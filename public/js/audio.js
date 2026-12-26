// Tous les sons sont synthétisés : tirs prérendus, pas, impacts, ambiance.
import { renderTrack } from './music.js';

const rand = (a, b) => a + Math.random() * (b - a);

// crack : claquement, body : souffle, thump : grave, tail : traîne
const SHOTS = {
  m4: { crack: 1, body: .9, f0: 3400, f1: 420, dec: .13, thump: .8, tf: 150, tail: .5, len: .75 },
  ak47: { crack: .9, body: 1.15, f0: 2600, f1: 300, dec: .17, thump: 1.1, tf: 125, tail: .6, len: .85 },
  mp5: { crack: .7, body: .8, f0: 3000, f1: 600, dec: .09, thump: .55, tf: 175, tail: .3, len: .5 },
  m249: { crack: 1, body: 1.05, f0: 2900, f1: 340, dec: .15, thump: 1, tf: 135, tail: .55, len: .8 },
  m870: { crack: .7, body: 1.5, f0: 1900, f1: 160, dec: .3, thump: 1.5, tf: 95, tail: .9, len: 1.2 },
  m24: { crack: 1.5, body: 1.4, f0: 3600, f1: 200, dec: .3, thump: 1.4, tf: 105, tail: 1.2, len: 1.7 },
  glock: { crack: .8, body: .75, f0: 3300, f1: 700, dec: .08, thump: .55, tf: 190, tail: .3, len: .5 },
  deagle: { crack: 1.1, body: 1.2, f0: 2500, f1: 260, dec: .18, thump: 1.2, tf: 120, tail: .7, len: .95 },
  frag: { crack: .5, body: 2, f0: 1100, f1: 60, dec: .75, thump: 2.4, tf: 62, tail: 1.8, len: 2.4 },
};

export class Audio {
  constructor() { this.vol = .7; this.buf = {}; this.ear = { x: 0, y: 0, z: 0 }; }

  async start() {
    if (this.ctx) return this.ctx.resume();
    const c = this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.master = c.createGain(); this.master.gain.value = this.vol;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = .002; comp.release.value = .16;
    this.master.connect(comp).connect(c.destination);
    const n = c.sampleRate * 2; this.noise = c.createBuffer(1, n, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.rev = c.createConvolver(); this.rev.buffer = this.impulse(1.5, 2.6); this.revGain = c.createGain(); this.revGain.gain.value = .3; this.rev.connect(this.revGain).connect(this.master);
    await Promise.all(Object.entries(SHOTS).flatMap(([k, s]) => [0, 1].map(async i => { (this.buf[k] ||= [])[i] = await this.render(s, false); if (k !== 'frag') (this.buf[k + '_s'] ||= [])[i] = await this.render(s, true); })));
  }

  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = v; }

  impulse(len, pow) { const c = this.ctx, n = c.sampleRate * len | 0, b = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, pow) * (i < 400 ? i / 400 : 1); } return b; }

  async render(s, sup) {
    const sr = this.ctx.sampleRate, o = new OfflineAudioContext(1, sr * s.len | 0, sr), out = o.createGain(), sh = o.createWaveShaper(), cv = new Float32Array(513);
    for (let i = 0; i < 513; i++) { const x = i / 256 - 1; cv[i] = Math.tanh(x * 2.6) * .92; } sh.curve = cv; out.connect(sh).connect(o.destination); out.gain.value = sup ? .34 : .85;
    const burst = (type, f0, f1, dec, g, q = .7, at = 0) => { const b = o.createBufferSource(); b.buffer = this.noise; const f = o.createBiquadFilter(), a = o.createGain(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), at + dec); a.gain.setValueAtTime(0, 0); a.gain.setValueAtTime(g, at + .0004); a.gain.exponentialRampToValueAtTime(.0008, at + dec); b.connect(f).connect(a).connect(out); b.start(at, Math.random()); };
    const v = rand(.95, 1.06);
    if (!sup) burst('highpass', 1800 * v, 900, .035, s.crack * 1.2);
    burst('lowpass', s.f0 * v * (sup ? .5 : 1), s.f1, s.dec * (sup ? .7 : 1), s.body * 1.5);
    burst('bandpass', 900 * v, 350, s.dec * .8, s.body * .7, 1.1);
    if (s.tail) burst('lowpass', 1000, 140, s.len * .95, s.tail * (sup ? .1 : .34));
    const t = o.createOscillator(), a = o.createGain(); t.frequency.setValueAtTime(s.tf * v * 1.5, 0); t.frequency.exponentialRampToValueAtTime(s.tf * .3, .12); a.gain.setValueAtTime(s.thump * (sup ? .5 : 1), 0); a.gain.exponentialRampToValueAtTime(.001, .1 + s.dec * .7); t.connect(a).connect(out); t.start();
    burst('bandpass', 2600, 2200, .02, .35, 4, .035);                 // culasse
    return o.startRendering();
  }

  listen(p, f) { if (!this.ctx) return; const L = this.ctx.listener; if (L.positionX) { L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z; L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, 0, 1, 0); } this.ear = p; }

  // Sortie spatialisée ; `solid` assourdit un son derrière un mur.
  out(pos, gain, ref = 4, solid = false, wet = .5) {
    const c = this.ctx, g = c.createGain(); g.gain.value = gain;
    if (!pos) { g.connect(this.master); const w = c.createGain(); w.gain.value = wet; g.connect(w).connect(this.rev); return g; }
    const d = Math.hypot(pos.x - this.ear.x, pos.y - this.ear.y, pos.z - this.ear.z), p = c.createPanner(), f = c.createBiquadFilter(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.05; p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z;
    f.type = 'lowpass'; f.frequency.value = Math.max(500, 19000 * Math.exp(-d / 34)) * (solid ? .22 : 1); g.connect(f).connect(p).connect(this.master); const w = c.createGain(); w.gain.value = wet * Math.min(1, .35 + d / 40) / (1 + d / 18); f.connect(w).connect(this.rev); return g;
  }

  shot(id, pos, sup, solid) {
    if (!this.ctx || !this.buf[id]) return; const b = this.buf[id + (sup && id !== 'frag' ? '_s' : '')] || this.buf[id], s = this.ctx.createBufferSource(), d = pos ? Math.hypot(pos.x - this.ear.x, pos.z - this.ear.z) : 0;
    s.buffer = b[Math.random() * 2 | 0]; s.playbackRate.value = rand(.97, 1.03); s.connect(this.out(pos, pos ? (id === 'frag' ? 1.05 : sup ? .6 : .9) : id === 'm24' || id === 'm870' ? .95 : .72, id === 'frag' ? 9 : sup ? 3 : 7, solid, .8)); s.start(this.ctx.currentTime + d / 343);
  }

  // Petit bruit filtré ; sert aux pas, impacts et manipulations.
  tick(o) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + (o.at || 0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f, t); if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + o.d); f.Q.value = o.q ?? 1.5;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.g, t + .002); g.gain.exponentialRampToValueAtTime(.0005, t + o.d); s.connect(f).connect(g).connect(this.out(o.pos, 1, o.ref || 2, o.solid, o.wet ?? .25)); s.start(t, Math.random() * 1.5, o.d + .05);
  }
  tone(f, d, g, o = {}) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + (o.at || 0), s = c.createOscillator(), a = c.createGain(); s.type = o.type || 'sine'; s.frequency.setValueAtTime(f, t); if (o.f1) s.frequency.exponentialRampToValueAtTime(o.f1, t + d); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + .003); a.gain.exponentialRampToValueAtTime(.0004, t + d); s.connect(a).connect(this.out(o.pos, 1, 3, false, o.wet ?? .1)); s.start(t); s.stop(t + d + .02);
  }

  step(ground, pos, loud = 1) {
    const g = (pos ? 2.2 : .6) * loud, m = { snow: [1500, .16, 'bandpass', .9], sand: [900, .13, 'bandpass', .7], wet: [1300, .12, 'bandpass', .9], wood: [260, .09, 'lowpass', 1.5], metal: [620, .1, 'bandpass', 1.6], concrete: [420, .07, 'lowpass', 1.2] }[ground] || [420, .07, 'lowpass', 1.2];
    this.tick({ f: m[0] * rand(.85, 1.15), d: m[1], g: g * m[3], type: m[2], q: ground === 'metal' ? 5 : .8, pos, ref: 2.2 }); if (ground === 'snow') this.tick({ f: 2600, d: .09, g: g * .4, at: .05, q: 1, pos, ref: 2.2 }); this.tick({ f: 110, d: .06, g: g * .9, type: 'lowpass', pos, ref: 2.2 });
  }
  impact(m, pos) { if (m === 'metal' || m === 'corrugated' || m === 'panel') { this.tone(rand(1700, 3100), .16, .1, { pos, type: 'triangle' }); this.tick({ f: 3200, d: .05, g: .3, pos, q: 3 }); } else this.tick({ f: m === 'wood' ? 700 : 1700, f1: 300, d: .08, g: .34, pos, q: .8 }); }
  whiz(pos) { this.tick({ f: rand(3800, 5200), f1: 1200, d: .13, g: .6, q: 3, pos, ref: 1.6 }); }
  click(f = 2400, g = .28, at = 0) { this.tick({ f, d: .028, g, q: 4, at, wet: .12 }); this.tick({ f: f * .4, d: .035, g: g * .7, q: 2, at, wet: .12 }); }
  hit(head, kill) { this.tone(head ? 1900 : 1250, .06, .24, { type: 'triangle' }); if (kill) { this.tone(620, .16, .2, { type: 'triangle', at: .05 }); this.tone(930, .2, .16, { type: 'triangle', at: .11 }); } }
  hurt() { this.tick({ f: 300, f1: 90, d: .16, g: .8, type: 'lowpass' }); }
  ui(k) { k === 'ok' ? (this.tone(520, .07, .09, { type: 'triangle' }), this.tone(780, .09, .08, { type: 'triangle', at: .05 })) : this.tone(420, .035, .05, { type: 'triangle' }); }
  cap(good) { const n = good ? [392, 523, 659] : [440, 349, 262]; n.forEach((f, i) => this.tone(f, .28, .12, { type: 'triangle', at: i * .11, wet: .5 })); }
  pin(pos) { this.tone(2900, .1, .1, { pos, type: 'triangle' }); this.click(3000, .3, .03); }

  // Musique d'une danse, jouée depuis le danseur. `since` : secondes écoulées depuis son début, pour rester calé sur les gestes.
  music(id, pos, since) {
    if (!this.ctx) return null; const c = this.ctx, t0 = c.currentTime - since, h = { stop: () => { h.off = true; if (!h.g) return; h.g.gain.setTargetAtTime(0, c.currentTime, .06); h.s.stop(c.currentTime + .4); } };
    ((this.tracks ||= {})[id] ||= renderTrack(id, c.sampleRate)).then(b => { if (h.off) return; const s = h.s = c.createBufferSource(), g = h.g = this.out(pos, .75, 3.2, false, .12); s.buffer = b; s.loop = true; s.connect(g); s.start(c.currentTime + .01, (c.currentTime + .01 - t0) % b.duration); }, e => console.error(e)); return h;
  }

  ambience(kind) {
    this.stopAmbience(); if (!this.ctx || !kind) return; const c = this.ctx, g = this.amb = c.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(1, c.currentTime + 2); g.connect(this.master);
    const bed = (type, f, q, v, lfo, depth) => { const s = c.createBufferSource(), k = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = .8; k.type = type; k.frequency.value = f; k.Q.value = q; a.gain.value = v; s.connect(k).connect(a).connect(g); s.start(); (g.src ||= []).push(s); if (lfo) { const o = c.createOscillator(), d = c.createGain(); o.frequency.value = lfo; d.gain.value = depth; o.connect(d).connect(k.frequency); o.start(); g.src.push(o); } };
    if (kind === 'desert') { bed('lowpass', 320, .6, .055, .07, 150); bed('bandpass', 900, .5, .008, .13, 300); }
    if (kind === 'night') { bed('highpass', 2400, .4, .03); bed('lowpass', 500, .4, .06, .05, 90); bed('bandpass', 5200, .7, .014); }
    if (kind === 'arctic') { bed('bandpass', 520, 1.4, .085, .09, 260); bed('bandpass', 1200, 3, .018, .16, 500); bed('lowpass', 200, .5, .07); }
  }
  stopAmbience() { if (this.amb) { for (const s of this.amb.src || []) s.stop(); this.amb.disconnect(); this.amb = null; } }
}
