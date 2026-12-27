// Armes et pas : vrais enregistrements libres de droits (voir CREDITS.md). Le reste est synthétisé.
import { renderTrack } from './music.js';

const rand = (a, b) => a + Math.random() * (b - a);

// Manipulations de chaque arme : [retrait du chargeur, insertion, culasse, vitesse de lecture]
const ALIAS = { therm: 'm24' };                       // armes qui partagent un enregistrement
// Classe d'écho, volume du tir et de l'écho, hauteur du tir lointain.
const ECHO = { m4: ['r', 1, .5, 1], ak47: ['k', 1.04, .55, 1], scar: ['k', 1.04, .55, .94], mp5: ['p', .86, .34, .95], m249: ['r', 1.05, .5, .9], m870: ['s', 1.12, .8, 1], benelli: ['s', 1.08, .7, 1.05], m24: ['h', 1.15, 1, 1], svd: ['h', 1.1, .85, 1.04], glock: ['p', .88, .4, 1.04], m1911: ['p', .96, .46, .9], deagle: ['h', 1.08, .7, 1.12] };
const HARD = { metal: 'metal', corrugated: 'metal', panel: 'metal', wood: 'wood', sand: 'sand', grass: 'sand', snow: 'sand', cloth: 'sand', dirt: 'sand', flesh: 'flesh' };
const MECH = {
  m4: ['m4_out', 'm4_in', 'm4_bolt', 1], ak47: ['ak_out', 'ak_in', 'ak_bolt', 1], mp5: ['smg_out', 'smg_in', 'smg_bolt', 1.06], m249: ['m4_out', 'ak_in', 'ak_bolt', .84], m24: ['sn_out', 'sn_in', 'sn_bolt', 1], m870: ['', 'sg_shell', 'sg_pump', 1],
  glock: ['glk_out', 'glk_in', 'glk_bolt', 1], deagle: ['pis_out', 'pis_in', 'pis_bolt', .88], m1911: ['pis_out', 'pis_in', 'pis_bolt', 1], scar: ['m4_out', 'm4_in', 'ak_bolt', .93], svd: ['ak_out', 'ak_in', 'ak_bolt', .92], benelli: ['', 'sg_shell2', 'sg_pump', 1.05], therm: ['sn_out', 'sn_in', 'sn_bolt', .9],
};
const LOUD = .2;                                       // niveau moyen des musiques de danse
const PISTOLS = ['glock', 'deagle', 'm1911'], GROUND = { corrugated: 'metal', panel: 'metal', cloth: 'sand', rock: 'concrete', water: 'wet', roof: 'concrete' };

// Familles de sons réglables une par une dans les Réglages : identifiant, nom, méthodes concernées.
export const MIX = [['arm', 'Armes et explosions', ['shot', 'boom', 'mech', 'dry', 'pin']], ['pas', 'Bruits de pas', ['step', 'slide']], ['hit', 'Impacts et touches', ['hit', 'hurt', 'impact', 'whiz', 'casing']], ['eng', 'Véhicules', ['engine']], ['amb', 'Ambiance (vent, mer, orage)', ['ambience', 'bed']], ['dan', 'Musique des danses', []], ['mus', 'Musique du menu', []], ['ui', 'Menus et annonces', ['ui', 'cap', 'click']], ['fx', 'Objets et autres bruits', []]];
const RIDE = ['car', 'jet', 'train', 'rail', 'bus'];     // souffles continus rangés avec les véhicules

export class Audio {
  constructor() { this.vol = .7; this.mix = {}; this.cat = ''; this.room = 0; this.ear = { x: 0, y: 0, z: 0 }; }

  async start() {
    if (this.ctx) return this.ctx.resume();
    const c = this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.master = c.createGain(); this.master.gain.value = this.vol;
    const comp = this.comp = c.createDynamicsCompressor(); comp.threshold.value = -9; comp.knee.value = 8; comp.ratio.value = 6; comp.attack.value = .003; comp.release.value = .14;
    this.master.connect(comp).connect(c.destination);
    const n = c.sampleRate * 2; this.noise = c.createBuffer(1, n, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.rev = c.createConvolver(); this.rev.buffer = this.impulse(1.5, 2.6); this.revGain = c.createGain(); this.revGain.gain.value = .3; this.rev.connect(this.revGain).connect(this.master);
    this.bus = {}; this.send = {}; for (const [k] of MIX) { const b = this.bus[k] = c.createGain(), w = this.send[k] = c.createGain(); b.gain.value = w.gain.value = this.mix[k] ?? 1; b.connect(this.master); w.connect(this.rev); }
    this.song(this.wantSong);
    try { await this.load(); } catch (e) { console.error('sons réels indisponibles', e); this.bank = null; }
  }

  // Quatre planches de sons. Un repère sonore au début de chacune annule le décalage propre à chaque navigateur.
  async load() {
    const c = this.ctx, ix = await (await fetch('/snd/index.json', { cache: 'no-store' })).json(), bank = {};
    await Promise.all(Object.entries(ix).map(async ([name, list]) => {
      const b = await c.decodeAudioData(await (await fetch(`/snd/${name}.mp3`)).arrayBuffer()), sr = b.sampleRate, d0 = b.getChannelData(0); let m = 0; const lim = sr * .4 | 0; while (m < lim && Math.abs(d0[m]) < .3) m++; const off = m < lim ? m / sr - .05 : 0, o = bank[name] = {};
      for (const [k, l] of Object.entries(list)) o[k] = l.map(([t, len]) => { const a = Math.max(0, Math.round((t + off) * sr)), n = Math.min(b.length - a, Math.round(len * sr)), r = c.createBuffer(b.numberOfChannels, n, sr); for (let ch = 0; ch < b.numberOfChannels; ch++) r.copyToChannel(b.getChannelData(ch).subarray(a, a + n), ch); return r; });
    })); this.bank = bank;
  }
  // Joue une prise au hasard, jamais deux fois la même de suite.
  play(set, k, o = {}) {
    const l = this.bank?.[set]?.[k]; if (!l) return null; const c = this.ctx, L = this.last ||= {}; let i = Math.random() * l.length | 0; if (l.length > 1 && i === L[k]) i = (i + 1) % l.length; L[k] = i;
    const s = c.createBufferSource(); s.buffer = l[i]; s.playbackRate.value = (o.rate || 1) * rand(1 - (o.vary ?? .03), 1 + (o.vary ?? .03)); let n = s; if (o.low) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.low; n = s.connect(f); } if (o.pan) { const p = c.createStereoPanner(); p.pan.value = o.pan; n = n.connect(p); }
    n.connect(this.out(o.pos, o.g ?? 1, o.ref || 2, o.solid, o.wet ?? .2)); s.start(c.currentTime + (o.at || 0)); return s;
  }
  // Bruit mécanique : 0 retrait du chargeur, 1 insertion, 2 culasse ou pompe.
  mech(id, i, at = 0, pos) { const m = MECH[id]; if (!m?.[i]) return; if (!this.bank) return pos ? this.tick({ f: 1400, d: .04, g: .4, q: 4, pos, at }) : this.click([1400, 1050, 2000][i], .28, at); this.play('mech', m[i], { at, pos, rate: m[3], g: pos ? 1.3 : .5, wet: .1, ref: 1.8 }); }
  dry(id) { if (!this.bank) return this.click(2600, .2); this.play('mech', PISTOLS.includes(id) ? 'dry_pis' : 'dry', { g: .5, wet: .1 }); }

  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = v; }
  // Range le prochain son dans une famille précise : audio.as('eng').tick(…)
  as(k) { return new Proxy(this, { get: (t, n) => (...a) => { const p = t.cat; t.cat = k; try { return t[n](...a); } finally { t.cat = p; } } }); }
  setMix(k, v) { this.mix[k] = v; if (this.bus) this.bus[k].gain.value = this.send[k].gain.value = v; }

  // Musique du menu : public/mus/menu.*, lue en boucle au fil de l'eau (aucune limite de durée). Elle s'éteint en douceur dès qu'on quitte le menu.
  song(on) {
    this.wantSong = on; const c = this.ctx, f = this.songs?.menu; if (!c || !f) return; let m = this.menuSong;
    if (!m) { if (!on) return; const e = document.createElement('audio'), g = c.createGain(); e.src = '/mus/' + encodeURIComponent(f); e.loop = true; e.preload = 'auto'; g.gain.value = 0; c.createMediaElementSource(e).connect(g).connect(this.bus.mus); m = this.menuSong = { e, g }; }
    clearTimeout(m.off); m.g.gain.setTargetAtTime(on ? .5 : 0, c.currentTime, on ? .9 : .35); if (on) m.e.play().catch(() => {}); else m.off = setTimeout(() => m.e.pause(), 1800);
  }

  impulse(len, pow) { const c = this.ctx, n = c.sampleRate * len | 0, b = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, pow) * (i < 400 ? i / 400 : 1); } return b; }

  listen(p, f) { if (!this.ctx) return; const L = this.ctx.listener; if (L.positionX) { L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z; L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, 0, 1, 0); } this.ear = p; }

  // Sortie spatialisée ; `solid` assourdit un son derrière un mur.
  out(pos, gain, ref = 4, solid = false, wet = .5) {
    const c = this.ctx, g = c.createGain(); g.gain.value = gain;
    const k = this.cat || 'fx', bus = this.bus[k], rev = this.send[k];
    if (!pos) { g.connect(bus); const w = c.createGain(); w.gain.value = wet; g.connect(w).connect(rev); return g; }
    const d = Math.hypot(pos.x - this.ear.x, pos.y - this.ear.y, pos.z - this.ear.z), p = c.createPanner(), f = c.createBiquadFilter(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.05; p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z;
    f.type = 'lowpass'; f.frequency.value = Math.max(500, 19000 * Math.exp(-d / 34)) * (solid ? .22 : 1); g.connect(f).connect(p).connect(bus); const w = c.createGain(); w.gain.value = wet * Math.min(1, .35 + d / 40) / (1 + d / 18); f.connect(w).connect(rev); return g;
  }

  shot(id, pos, sup, solid) {
    if (id === 'bow') { const o = { pos, solid, ref: 3 }; this.tick({ f: 240, f1: 120, d: .12, g: pos ? 1.1 : .5, q: 3, ...o }); this.tone(150, .16, pos ? .5 : .2, { f1: 84, type: 'triangle', pos }); return void this.tick({ f: 2600, f1: 900, d: .22, g: pos ? .5 : .2, q: .8, ...o }); }
    if (id === 'gl') { const o = { pos, solid, ref: 6 }; this.tick({ f: 420, f1: 90, d: .22, g: pos ? 3 : 1.4, type: 'lowpass', ...o }); this.tone(130, .2, pos ? 1 : .5, { f1: 46, pos }); return void this.tick({ f: 1500, f1: 500, d: .07, g: pos ? 1.2 : .5, q: 1, ...o }); }
    id = ALIAS[id] || id; const E = ECHO[id]; if (!this.bank || !E) return;
    const c = this.ctx, d = pos ? Math.hypot(pos.x - this.ear.x, pos.z - this.ear.z) : 0, at = d / 343, far = pos ? Math.min(1, Math.max(0, (d - 26) / 44)) : 0;
    if (sup) { const p = PISTOLS.includes(id) || id === 'mp5'; this.play('near', p ? 's_pistol' : 's_rifle', { pos, at, solid, g: pos ? .9 : .6, ref: 3, wet: .12, vary: .02, rate: id === 'mp5' ? .92 : 1 }); return void this.play('tail', (this.room > .5 ? 'i_' : 'o_') + E[0], { pos, at, g: pos ? .1 : .06, ref: 4, wet: 0, low: 1600 }); }
    if (far < 1) this.play('near', id, { pos, at, solid, g: E[1] * (pos ? 1.05 : .7) * Math.cos(far * 1.57), ref: 8, wet: .1, vary: .018 });
    if (far > 0) this.play('far', E[0], { pos, at, solid, g: 1.5 * E[1] * Math.sin(far * 1.57), ref: 17, wet: .3, rate: E[3] });
    // Écho : dehors il roule au loin, dedans il tape contre les murs. En rafale, chaque tir coupe l'écho du précédent.
    if (far < .5) { const r = this.room, o = this.echo ||= {}, k = pos ? 'x' : 'me', q = o[k]; if (q && c.currentTime - q.t < .6) { q.g.gain.setTargetAtTime(0, c.currentTime + at + .01, .045); q.s.stop(c.currentTime + at + .4); } const g = c.createGain(); g.gain.value = 1; const l = this.bank?.tail?.[(r > .5 ? 'i_' : 'o_') + E[0]]; if (!l) return; const s = c.createBufferSource(); s.buffer = l[Math.random() * l.length | 0]; s.playbackRate.value = rand(.97, 1.03) * (E[3] > 1 ? 1 : E[3]); s.connect(g).connect(this.out(pos, E[2] * (pos ? .78 : r > .5 ? .58 : .66), 9, solid, .1)); s.start(c.currentTime + at); o[k] = { s, g, t: c.currentTime }; }
  }
  // Explosion : gros souffle de près, grondement qui arrive en retard et assourdi de loin.
  boom(pos, k = 1, solid = false) {
    if (!this.bank) return; const d = Math.hypot(pos.x - this.ear.x, pos.y - this.ear.y, pos.z - this.ear.z); this.play('boom', 'boom', { pos, solid, at: d / 343, g: 1.5 * k, ref: 13, wet: .3, vary: .06, rate: k > 1 ? .84 : 1, low: d > 30 ? Math.max(700, 9000 - d * 60) : 0 }); if (d < 45) this.play('tail', this.room > .5 ? 'i_s' : 'o_h', { pos, at: d / 343 + .02, g: .9 * k, ref: 16, rate: .72, wet: 0 });
  }
  // Douille qui touche le sol : petit choc mat, discret.
  casing(pos) { this.play('imp', 'shell', { pos, g: .1, ref: 1.4, wet: .04, vary: .14 }); }

  // Petit bruit filtré ; sert aux pas, impacts et manipulations.
  tick(o) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + (o.at || 0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f, t); if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + o.d); f.Q.value = o.q ?? 1.5;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.g, t + .002); g.gain.exponentialRampToValueAtTime(.0005, t + o.d); s.connect(f).connect(g).connect(this.out(o.pos, 1, o.ref || 2, o.solid, o.wet ?? .25)); s.start(t, Math.random() * 1.5, o.d + .05);
  }
  tone(f, d, g, o = {}) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + (o.at || 0), s = c.createOscillator(), a = c.createGain(); s.type = o.type || 'sine'; s.frequency.setValueAtTime(f, t); if (o.f1) s.frequency.exponentialRampToValueAtTime(o.f1, t + d); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + .003); a.gain.exponentialRampToValueAtTime(.0004, t + d); s.connect(a).connect(this.out(o.pos, 1, 3, false, o.wet ?? .1)); s.start(t); s.stop(t + d + .02);
  }

  step(ground, pos, loud = 1) {
    if (this.bank) { const k = GROUND[ground] || ground, soft = loud < .3; this.foot = !this.foot; return void this.play('steps', this.bank.steps[k] ? k : 'concrete', { pos, g: (pos ? 1.05 : .3) * Math.min(1.5, loud + .12), rate: soft ? .92 : 1, vary: .06, low: soft ? 1800 : 0, ref: 2.4, wet: pos ? .3 : .16, pan: pos ? 0 : this.foot ? .14 : -.14 }); }
    const g = (pos ? 1.1 : .22) * loud, m = { snow: [1500, .16, 'bandpass', .9], sand: [900, .13, 'bandpass', .7], wet: [1300, .12, 'bandpass', .9], wood: [260, .09, 'lowpass', 1.5], metal: [620, .1, 'bandpass', 1.6], concrete: [420, .07, 'lowpass', 1.2] }[ground] || [420, .07, 'lowpass', 1.2];
    this.tick({ f: m[0] * rand(.85, 1.15), d: m[1], g: g * m[3], type: m[2], q: ground === 'metal' ? 5 : .8, pos, ref: 2.2 }); if (ground === 'snow') this.tick({ f: 2600, d: .09, g: g * .4, at: .05, q: 1, pos, ref: 2.2 }); this.tick({ f: 110, d: .06, g: g * .9, type: 'lowpass', pos, ref: 2.2 });
  }
  // Glissade : frottement qui s'éteint avec la vitesse.
  slide(ground, pos) {
    const f = { snow: 1700, sand: 1100, wet: 1500, wood: 420, metal: 800 }[ground] || 620, g = pos ? 1.5 : .42; this.tick({ f: 160, d: .12, g: g * 1.3, type: 'lowpass', pos, ref: 2.4 });
    this.tick({ f, f1: f * .45, d: .95, g, q: .7, pos, ref: 2.4 }); this.tick({ f: f * 2.6, f1: f, d: .7, g: g * .4, q: 1.1, pos, ref: 2.4 }); this.tick({ f: 240, f1: 130, d: .8, g: g * .7, type: 'lowpass', pos, ref: 2.4 });
  }
  impact(m, pos) { this.play('imp', HARD[m] || 'concrete', { pos, g: .8, ref: 2.4, wet: .12, vary: .12 }); }
  // Balle qui frôle : claquement sec du mur du son, puis souffle.
  whiz(pos) { this.tick({ f: 4200, f1: 1800, d: .022, g: 1.1, q: .5, type: 'highpass', pos, ref: 1.8 }); this.tick({ f: rand(2300, 3100), f1: 700, d: .16, g: .5, q: 1.1, pos, ref: 1.6, at: .008 }); }
  click(f = 2400, g = .28, at = 0) { this.tick({ f, d: .028, g, q: 4, at, wet: .12 }); this.tick({ f: f * .4, d: .035, g: g * .7, q: 2, at, wet: .12 }); }
  // Touche confirmée : un « tac » sec et mat, plus appuyé pour la tête, doublé d'un coup sourd pour une élimination. Aucune note.
  hit(head, kill) { const t = (f, d, g, at = 0, type = 'bandpass', q = .9) => this.tick({ f, f1: f * .6, d, g, at, type, q, wet: .02 }); t(head ? 3600 : 2500, .022, head ? .95 : .7); t(260, .05, .8, 0, 'lowpass'); if (head) t(5200, .035, .5, .004, 'highpass'); if (kill) { t(1900, .03, .8, .07); t(150, .16, 1.3, .07, 'lowpass'); t(3200, .05, .35, .075); } }
  hurt() { this.tick({ f: 300, f1: 90, d: .16, g: .8, type: 'lowpass' }); }
  ui(k) { k === 'ok' ? (this.tone(520, .07, .09, { type: 'triangle' }), this.tone(780, .09, .08, { type: 'triangle', at: .05 })) : this.tone(420, .035, .05, { type: 'triangle' }); }
  cap(good) { const n = good ? [392, 523, 659] : [440, 349, 262]; n.forEach((f, i) => this.tone(f, .28, .12, { type: 'triangle', at: i * .11, wet: .5 })); }
  pin(pos) { this.play('mech', 'dry_pis', { pos, g: .5, rate: 1.5, wet: .05 }); this.click(2600, .22, .05); }

  // Boucle d'une danse : le fichier déposé dans public/mus s'il existe, ramené au volume du jeu et limité à une minute. Sinon, la musique du jeu.
  async track(id) {
    const c = this.ctx, f = this.songs?.[id]; if (f) try {
      const r = await fetch('/mus/' + encodeURIComponent(f)); if (!r.ok) throw Error(r.status); const s = await c.decodeAudioData(await r.arrayBuffer()), cut = s.duration > 60, n = cut ? 60 * s.sampleRate : s.length, b = c.createBuffer(1, n, s.sampleRate), o = b.getChannelData(0), m = s.numberOfChannels;
      for (let k = 0; k < m; k++) { const a = s.getChannelData(k); for (let i = 0; i < n; i++) o[i] += a[i] / m; } let q = 0, p = 0; for (let i = 0; i < n; i++) { q += o[i] * o[i]; p = Math.max(p, Math.abs(o[i])); }
      const v = Math.min(LOUD / Math.sqrt(q / n || 1), 1 / (p || 1)), e = cut ? s.sampleRate * .02 : 0; for (let i = 0; i < n; i++) o[i] *= v * (e ? Math.min(1, i / e, (n - 1 - i) / e) : 1); return b;
    } catch (x) { console.warn('Musique illisible : ' + f, x); }
    return renderTrack(id, c.sampleRate);
  }

  // Musique d'une danse, jouée depuis le danseur. `since` : secondes écoulées depuis son début, pour rester calé sur les gestes.
  music(id, pos, since) {
    if (!this.ctx) return null; const c = this.ctx, t0 = c.currentTime - since, h = { stop: () => { h.off = true; if (!h.g) return; h.g.gain.setTargetAtTime(0, c.currentTime, .06); h.s.stop(c.currentTime + .4); } };
    ((this.tracks ||= {})[id] ||= this.track(id)).then(b => { if (h.off) return; this.cat = 'dan'; const s = h.s = c.createBufferSource(), g = h.g = this.out(pos, .75, 3.2, false, .12); this.cat = ''; s.buffer = b; s.loop = true; s.connect(g); s.start(c.currentTime + .01, (c.currentTime + .01 - t0) % b.duration); }, e => console.error(e)); return h;
  }

  // Souffle continu (chute, turbines, orage) : créé au besoin, volume et timbre suivis en douceur.
  bed(id, g, f, type = 'bandpass', q = .6) {
    if (!this.ctx) return; const c = this.ctx, l = this.on ||= {}; let b = l[id]; if (!b) { if (g < .003) return; const s = c.createBufferSource(), k = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.noise; s.loop = true; k.type = type; k.Q.value = q; k.frequency.value = f; a.gain.value = 0; s.connect(k).connect(a).connect(this.bus[RIDE.includes(id) ? 'eng' : 'amb']); s.start(0, Math.random() * 1.9); b = l[id] = { s, k, a }; }
    b.a.gain.setTargetAtTime(g, c.currentTime, .15); if (g < .003) { b.s.stop(c.currentTime + 1); delete l[id]; } else b.k.frequency.setTargetAtTime(f, c.currentTime, .15);
  }
  // Moteur : deux oscillateurs filtrés, régime suivi en continu. `hov` : sifflement doux de la planche.
  engine(g, f, hov) {
    if (!this.ctx) return; const c = this.ctx; let e = this.eng; if (!e) { if (g < .003) return; const a = c.createOscillator(), b = c.createOscillator(), m = c.createOscillator(), d = c.createGain(), k = c.createBiquadFilter(), v = c.createGain(); a.type = 'sawtooth'; b.type = 'square'; m.type = 'triangle'; d.gain.value = .45; k.type = 'lowpass'; k.Q.value = 1.1; v.gain.value = 0; const p = c.createGain(); p.gain.value = .7; a.connect(p); b.connect(p); m.connect(d).connect(p.gain); p.connect(k).connect(v).connect(this.bus.eng); for (const o of [a, b, m]) o.start(); e = this.eng = { a, b, m, k, v }; }
    const t = c.currentTime; e.v.gain.setTargetAtTime(g, t, .08); if (g < .003) { for (const o of [e.a, e.b, e.m]) o.stop(t + .6); this.eng = null; return; } e.a.frequency.setTargetAtTime(hov ? f * 3 : f, t, .05); e.b.frequency.setTargetAtTime(hov ? f * 3.02 : f * .5, t, .05); e.m.frequency.setTargetAtTime(hov ? 5 : f * .25, t, .05); e.k.frequency.setTargetAtTime(hov ? 900 : 260 + f * 5, t, .06);
  }
  beds() { this.engine(0, 60); for (const id of Object.keys(this.on || {})) this.bed(id, 0, 400); }

  ambience(kind) {
    this.stopAmbience(); if (!this.ctx || !kind) return; const c = this.ctx, g = this.amb = c.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(1, c.currentTime + 2); g.connect(this.bus.amb);
    const bed = (type, f, q, v, lfo, depth) => { const s = c.createBufferSource(), k = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = .8; k.type = type; k.frequency.value = f; k.Q.value = q; a.gain.value = v; s.connect(k).connect(a).connect(g); s.start(); (g.src ||= []).push(s); if (lfo) { const o = c.createOscillator(), d = c.createGain(); o.frequency.value = lfo; d.gain.value = depth; o.connect(d).connect(k.frequency); o.start(); g.src.push(o); } };
    if (kind === 'desert') { bed('lowpass', 320, .6, .055, .07, 150); bed('bandpass', 900, .5, .008, .13, 300); }
    if (kind === 'night') { bed('highpass', 2400, .4, .03); bed('lowpass', 500, .4, .06, .05, 90); bed('bandpass', 5200, .7, .014); }
    if (kind === 'island') { bed('lowpass', 420, .5, .045, .08, 190); bed('bandpass', 1500, .4, .006, .11, 500); }
    if (kind === 'base') { bed('lowpass', 150, .8, .10, .05, 40); bed('bandpass', 430, 2.2, .016, .11, 60); bed('bandpass', 2600, 6, .0035, .23, 500); this.hum(g); }
  }
  // Ronflement des transformateurs : deux notes graves qui battent lentement.
  hum(g) { const c = this.ctx; for (const [f, v] of [[50, .020], [100.4, .011], [149.6, .004]]) { const o = c.createOscillator(), a = c.createGain(); o.type = 'sine'; o.frequency.value = f; a.gain.value = v; o.connect(a).connect(g); o.start(); (g.src ||= []).push(o); } }
  stopAmbience() { if (this.amb) { for (const s of this.amb.src || []) s.stop(); this.amb.disconnect(); this.amb = null; } }
}
// Chaque méthode joue dans sa famille ; l'appel le plus extérieur l'emporte (un pas reste un pas même s'il est fait de petits bruits filtrés).
for (const [k, , l] of MIX) for (const n of l) { const f = Audio.prototype[n]; Audio.prototype[n] = function (...a) { const p = this.cat; this.cat = p || k; try { return f.apply(this, a); } finally { this.cat = p; } }; }
