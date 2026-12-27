// Ouvrages de L'Île : train et ses passagers, effondrements, tours de guet, brume des forêts, panneaux de gare.
import * as THREE from 'three';
import { Kit, kitMat } from './kit.js';

const V3 = THREE.Vector3, M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q = new THREE.Quaternion(), A = new V3(), S1 = new V3(1, 1, 1), FLIP = new THREE.Matrix4().makeRotationY(Math.PI);
const T = () => performance.now() / 1000, rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// ---- voie et horaires : mêmes calculs que sites.py ---------------------------------------
const VMAX = 15, ACC = 2.6;
const span = (d, v0) => v0 ? 2 * d / v0 : d < VMAX * VMAX / ACC ? 2 * Math.sqrt(d / ACC) : d / VMAX + VMAX / ACC;
function gone(d, k, v0) {
  const n = span(d, v0); if (k <= 0 || d <= 0) return 0; if (k >= n) return d; if (v0) return v0 * k - v0 * v0 / (4 * d) * k * k;
  const v = Math.min(VMAX, Math.sqrt(d * ACC)), r = v / ACC; return k < r ? ACC * k * k / 2 : k > n - r ? d - ACC * (n - k) ** 2 / 2 : ACC * r * r / 2 + v * (k - r);
}
class Rail {
  constructor(d) { this.p = d.p; this.y = d.y; [this.long, this.gap, this.wide, this.n] = d.car; this.s = [0]; for (let i = 1; i < d.p.length; i++) this.s.push(this.s[i - 1] + Math.hypot(d.p[i][0] - d.p[i - 1][0], d.p[i][1] - d.p[i - 1][1])); this.half = (this.long * this.n + this.gap * (this.n - 1)) / 2; }
  at(s) { let i = 0; while (i < this.s.length - 2 && this.s[i + 1] < s) i++; const a = this.p[i], b = this.p[i + 1], k = (s - this.s[i]) / (this.s[i + 1] - this.s[i]); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; }
  // Voitures quand le milieu du train est en s : centre et direction.
  cars(s) { return Array.from({ length: this.n }, (_, i) => { const c = s + (i - (this.n - 1) / 2) * (this.long + this.gap), a = this.at(c - 3), b = this.at(c + 3), l = Math.hypot(b[0] - a[0], b[1] - a[1]); return { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, ux: (b[0] - a[0]) / l, uz: (b[1] - a[1]) / l }; }); }
}

// ---- modèles ------------------------------------------------------------------------------
const TEAL = '#1d5a60', CREAM = '#e6d9bd', BRASS = '#b88a3c', DARK = '#23282c', SEAT = '#7c3f2c';
function carGeometry() {
  const k = new Kit(), h = 4.5, w = 1.65;
  k.box('#5d4a38', 0, -.05, 0, h * 2 + .5, .1, w * 2).box(DARK, 0, -.2, 0, h * 2 + .3, .2, w * 2 - .1).box('#33393d', 0, -.4, 0, 7.6, .22, 1.5);
  for (const x of [-3, 3]) { k.box(DARK, x, -.5, 0, 2.3, .16, 1.9); for (const d of [-.72, .72]) for (const z of [-.78, .78]) k.cyl('#4a5055', x + d, -.59, z, .36, .1, 'z', .36, 18).cyl(BRASS, x + d, -.59, z * 1.07, .1, .06, 'z', .1, 10); }
  for (const e of [-1, 1]) for (const d of [-1, 1]) {
    k.box(TEAL, d * 2.8, .45, e * w, 3.4, .9, .1).box(CREAM, d * 2.8, .78, e * (w + .012), 3.4, .1, .1).box(BRASS, d * 2.8, .99, e * w, 3.44, .06, .16);
    for (const x of [1.13, 2.8, 4.44]) k.box(TEAL, d * x, 1.65, e * w, .1, 1.7, .1); k.box(BRASS, d * 1.06, 1.35, e * (w - .1), .04, 1.1, .04);
    k.box(SEAT, d * 2.75, .45, e * 1.36, 3.0, .1, .42).box(SEAT, d * 2.75, .74, e * 1.56, 3.0, .46, .07).box(DARK, d * 2.75, .2, e * 1.3, 2.9, .4, .06);
  }
  for (const e of [-1, 1]) k.box(TEAL, 0, 2.42, e * w, h * 2, .2, .12).box(CREAM, 0, 2.55, e * (w + .02), h * 2, .06, .14).box(DARK, 0, -.36, e * (w - .12), 1.9, .06, .4);
  k.box(CREAM, 0, 2.62, 0, h * 2 + .1, .1, w * 2 + .24).prof(CREAM, [[-1.45, 0], [-1.2, .13], [1.2, .13], [1.45, 0]], h * 2 - .1, 0, 2.66, 0, .02).box('#c9b48c', 0, 2.55, 0, h * 2 - .2, .04, w * 2 - .3);
  for (const x of [-3, 0, 3]) { k.box('#fff0cf', x, 2.5, 0, 1.3, .05, .16, 0, 0, 0, 1.1); k.box(DARK, x, 2.86, 0, .8, .14, 1.1); }
  k.rod(BRASS, [-4.3, 2.12, .75], [4.3, 2.12, .75], .02).rod(BRASS, [-4.3, 2.12, -.75], [4.3, 2.12, -.75], .02);
  for (const x of [-3.4, -2.2, -1, 1, 2.2, 3.4]) for (const z of [-.75, .75]) k.box(DARK, x, 1.98, z, .02, .26, .02).ring(BRASS, x, 1.8, z, .07, .012, 0, 0, 12);
  return k.build();
}
function noseGeometry() {
  const k = new Kit(), w = 1.65, x = 4.5; k.box(TEAL, x + .02, .5, 0, .22, 1.1, w * 2).box(CREAM, x + .14, .78, 0, .04, .12, w * 2 + .04).box(DARK, x + .1, -.22, 0, .5, .34, w * 2 - .2).prof(TEAL, [[-1.5, -.1], [-1.5, .7], [-1.1, .95], [1.1, .95], [1.5, .7], [1.5, -.1]], .3, x + .24, .02, 0, .08);
  for (const z of [-1.6, -.55, .55, 1.6]) k.box(TEAL, x + .02, 1.8, z, .12, 1.4, .1); k.box(TEAL, x + .02, 2.4, 0, .2, .26, w * 2 + .1).box(BRASS, x + .06, 1.08, 0, .2, .06, w * 2 + .06);
  for (const z of [-1.05, 1.05]) k.cyl(BRASS, x + .42, .48, z, .19, .08, 'x', .19, 18).cyl('#fff2cc', x + .47, .48, z, .14, .02, 'x', .14, 16, 1.6); k.cyl(BRASS, x + .42, .62, 0, .26, .05, 'x', .26, 22).cyl(CREAM, x + .45, .62, 0, .21, .03, 'x', .21, 22);
  for (const z of [-1.1, -.55, 0, .55, 1.1]) k.rod('#3a4146', [x + .3, -.25, z * .9], [x + .75, -.72, z * .55], .035); k.box('#fff0cf', x + .14, 2.42, 0, .03, .14, 1.7, 0, 0, 0, .9);
  return k.build();
}
// Gravats : gradins bas couverts de blocs, de dalles et de fers.
function rubble(heap, metal) {
  const k = new Kit(), C = ['#8d8a83', '#a09b90', '#77736d', '#b1a796', '#9a6a52'];
  for (const [i, [x, z, y0, y1, hw, hd]] of heap.entries()) {
    k.box(C[i % 3], x, (y0 + y1) / 2 - .02, z, hw * 2, y1 - y0, hd * 2); const n = Math.round(clamp(hw * hd * .9, 14, 60));
    for (let j = 0; j < n; j++) { const e = Math.random() < .62, a = rnd(-1, 1), b = Math.random() < .5 ? -1 : 1, s = Math.random() < .5, px = x + (e ? s ? a : b : a) * hw, pz = z + (e ? s ? b : a : rnd(-1, 1)) * hd, q = rnd(.18, e ? .95 : .5), y = (e ? y1 - rnd(.05, .4) : y1); k.box(C[Math.random() * 5 | 0], px, y - q * .12, pz, q * rnd(1, 2.4), q * rnd(.3, .7), q * rnd(.8, 1.6), rnd(-.45, .45), rnd(0, 3), rnd(-.45, .45)); }
    for (let j = 0; j < (metal ? 9 : 4); j++) { const px = x + rnd(-.9, .9) * hw, pz = z + rnd(-.9, .9) * hd; k.rod('#5b4a40', [px, y1 - .3, pz], [px + rnd(-.9, .9), y1 + rnd(.4, 1.5), pz + rnd(-.9, .9)], .025); }
  }
  const [x, z, , , hw, hd] = heap[0]; for (let i = 0; i < 26; i++) { const a = rnd(0, 6.28), q = rnd(.15, .6); k.box(C[i % 5], x + Math.cos(a) * hw * rnd(1.05, 1.4), heap[0][3] - .34 + q * .15, z + Math.sin(a) * hd * rnd(1.05, 1.4), q * 1.5, q * .6, q, rnd(-.3, .3), rnd(0, 3), rnd(-.3, .3)); }
  return k.build();
}

export class Sites {
  constructor(br) {
    this.br = br; this.g = br.g; this.a = br.a; const w = this.w = br.w, map = this.map = br.map; this.works = map.works || []; this.watch = map.watch || []; this.fogs = map.fogs || []; this.down = new Set(); this.falls = []; this.ruins = []; this.rows = new Map(); this.view = []; this.spots = null; this.fog = 0; this.cap = null;
    if (map.rail) { this.rail = new Rail(map.rail); this.leg = [map.rail.stops[0], map.rail.stops[0], 0, 0]; this.cars = br.inst(carGeometry(), br.imat, this.rail.n); this.nose = br.inst(noseGeometry(), br.imat, 2); this.lit = Array.from({ length: this.rail.n }, () => null); this.dyn = { x: 0, z: 0, r: 19, l: this.hull(this.rail.cars(this.rail.s.at(-1) / 2)) }; }
    this.signs(); this.beams(); this.haze();
  }

  // ---- début de manche, ou arrivée en cours de partie ---------------------------------------
  load(b) {
    const now = T(); let was = false; for (const m of this.w.land) for (const r of m.userData.works || []) if (r[3]) { m.geometry.index.array.set(r[3], r[1]); r[3] = null; m.geometry.index.needsUpdate = was = true; }
    for (const f of this.falls) this.drop(f); this.falls = []; for (const o of this.ruins) { o.removeFromParent(); o.geometry.dispose(); } this.ruins = []; this.down.clear(); this.w.physics.mend(); this.w.occ.mend(); for (const c of this.br.boxes) c.lost = false; for (const l of this.br.lifts) l.visible = true; for (const o of this.beam || []) o.visible = true;
    for (const [i, h] of b.dn || []) this.fell(i, h, true); if (was || this.down.size) this.w.bakeShadow(); if (b.tn) this.leg = b.tn; this.old = this.pose = null; this.view = this.watch.map(() => ({ till: 0, own: null })); for (const [i, d, own] of b.wo || []) this.view[i] = { till: now + d, own }; this.spots = this.cap = null;
  }

  // ---- effondrement -----------------------------------------------------------------------------
  fell(i, heap, quiet) {
    if (this.down.has(i)) return; const W = this.works[i], [a, b, c, d, e, f] = W.v, w = this.w, now = T(), g = this.g, bridge = W.k === 'bridge' || W.k === 'rail'; this.down.add(i);
    const high = e - b, N = this.a.q.low ? 2 : 4, lv = Math.max(1, Math.min(this.a.q.low ? 3 : 6, Math.round(high / 7))), long = d - a > f - c, parts = new Map(), pick = bridge ? (x, y, z) => Math.floor(clamp(long ? (x - a) / (d - a) : (z - c) / (f - c), 0, .999) * 6) : (x, y, z) => (Math.floor(clamp((y - b) / high, 0, .999) * lv)) * 4 + (N === 4 ? (x > (a + d) / 2) + 2 * (z > (c + f) / 2) : +(x > (a + d) / 2));
    for (const m of w.land) for (const r of m.userData.works || []) {
      if (r[0] !== i) continue; const I = m.geometry.index, n = r[2] - r[1], old = r[3] = I.array.slice(r[1], r[2]), P = m.geometry.attributes.position.array;
      if (!quiet) { const by = new Map(); for (let j = 0; j < n; j += 3) { const u = old[j] * 3, v = old[j + 1] * 3, q = old[j + 2] * 3, k = pick((P[u] + P[v] + P[q]) / 3, (P[u + 1] + P[v + 1] + P[q + 1]) / 3, (P[u + 2] + P[v + 2] + P[q + 2]) / 3); (by.get(k) || by.set(k, []).get(k)).push(old[j], old[j + 1], old[j + 2]); }
        for (const [k, l] of by) { const G = new THREE.BufferGeometry(); for (const [s, q] of Object.entries(m.geometry.attributes)) G.setAttribute(s, q); G.setIndex(l); const o = new THREE.Mesh(G, m.material); o.frustumCulled = false; o.receiveShadow = m.receiveShadow; (parts.get(k) || parts.set(k, new THREE.Group()).get(k)).add(o); } }
      I.array.fill(old[0], r[1], r[2]); I.needsUpdate = true;
    }
    w.physics.fell(W.b[0], W.b[1], heap); w.occ.fell(W.b[0], W.b[1]);
    for (const q of this.br.boxes) if (q.x > a && q.x < d && q.z > c && q.z < f && q.y > b - 1 && q.y < e + 1) q.lost = true; this.br.refAt = 0;
    for (const [k, l] of (this.map.lifts || []).entries()) if (this.dead(l)) this.br.lifts[k].visible = false; for (const o of this.beam || []) if (o.position.x > a && o.position.x < d && o.position.z > c && o.position.z < f) o.visible = false;
    if (heap.length) { const o = new THREE.Mesh(rubble(heap, W.k === 'tower'), this.stone ||= this.br.keep(kitMat(w, { gloss: .02 }))); this.br.root.add(o); this.ruins.push(o); if (!quiet) o.scale.y = .01; }
    if (quiet) return; w.bakeShadow();
    const root = new THREE.Group(), l = []; for (const [k, G] of parts) { const s = bridge ? k : k >> 2, x = bridge && long ? a + (k + .5) / 6 * (d - a) : (a + d) / 2 + (bridge ? 0 : (k & 1 ? 1 : -1) * (d - a) / 4), z = bridge && !long ? c + (k + .5) / 6 * (f - c) : (c + f) / 2 + (bridge || N < 4 ? 0 : (k & 2 ? 1 : -1) * (f - c) / 4), y = bridge ? e : b + (s + .5) / lv * high; const o = new THREE.Group(); G.position.set(-x, -y, -z); o.position.set(x, y, z); o.add(G); root.add(o); l.push({ o, y, d: bridge ? Math.abs(k - 2.5) * .12 : s * .07 + Math.random() * .12, r: new V3(rnd(-1, 1), rnd(-.3, .3), rnd(-1, 1)).multiplyScalar(bridge ? .5 : high > 12 ? .07 : .22), vx: bridge ? 0 : rnd(-.4, .4), vz: bridge ? 0 : rnd(-.4, .4) }); }
    this.br.root.add(root); this.falls.push({ i, root, l, t: 0, T: Math.sqrt(2 * (high + 4) / 8.5) + .8, v: W.v, bridge, ruin: heap.length ? this.ruins.at(-1) : null, dust: 0 });
    // joueur local : posé sur les gravats s'il y était
    const p = g.body.p; for (const [x, z, y0, y1, hw, hd] of heap) if (g.alive && Math.abs(p.x - x) < hw + .3 && Math.abs(p.z - z) < hd + .3 && p.y > y0 - .5 && p.y < y1) p.y = y1; g.body.mantle = null;
    const P = { x: (a + d) / 2, y: b + 2, z: (c + f) / 2 }, D = Math.hypot(this.a.cam.position.x - P.x, this.a.cam.position.z - P.z), au = this.a.audio, big = high > 12 ? 1 : .55; g.shake = Math.max(g.shake, clamp(7 * big - D * .06, 0, 7));
    for (let k = 0; k < 9; k++) au.tick({ f: rnd(70, 160), f1: 40, d: rnd(.5, 1.3), g: 1.5 * big, type: 'lowpass', pos: P, ref: 14, at: k * .17 * (.6 + big) }); for (let k = 0; k < 12; k++) au.tick({ f: rnd(500, 1900), d: rnd(.05, .16), g: .8 * big, q: 1.5, pos: P, ref: 9, at: .1 + k * .13 * (.7 + big) });
  }
  dead(l) { for (const i of this.down) { const v = this.works[i].v; if (l[0] > v[0] && l[0] < v[3] && l[1] > v[2] && l[1] < v[5]) return true; } return false; }
  drop(f) { f.root.traverse(o => { if (o.isMesh) { for (const k of Object.keys(o.geometry.attributes)) o.geometry.deleteAttribute(k); o.geometry.dispose(); } }); f.root.removeFromParent(); if (f.ruin) f.ruin.scale.y = 1; }
  falling(dt) {
    const fx = this.g.fx; this.falls = this.falls.filter(f => {
      f.t += dt; const [a, b, c, d, e, F] = f.v, W = d - a, L = F - c, X = (a + d) / 2, Z = (c + F) / 2, h = e - b;
      for (const q of f.l) { const t = Math.max(0, f.t - q.d), s = f.t < .5 ? (1 - f.t * 2) * .05 : 0; q.o.position.y = q.y - 4.25 * t * t; q.o.position.x += q.vx * dt + rnd(-s, s); q.o.position.z += q.vz * dt + rnd(-s, s); q.o.rotation.set(q.r.x * t * t, q.r.y * t * t, q.r.z * t * t); q.o.visible = q.o.position.y > b - h - 3; }
      if (f.ruin) f.ruin.scale.y = clamp((f.t - f.T * .3) / (f.T * .4), .01, 1), f.ruin.position.y = (1 - f.ruin.scale.y) * b;
      const rate = f.bridge ? 22 : this.a.q.low ? 40 : 80; f.dust += f.t < f.T + .5 ? rate * dt : 0; while (f.dust > 1) { f.dust--; const u = Math.random() * 4 | 0, k = rnd(-.5, .5), x = u < 2 ? X + k * W : X + (u - 2.5) * W, z = u < 2 ? Z + (u - .5) * L : Z + k * L, o = Math.hypot(x - X, z - Z) || 1, s = rnd(2, h > 12 ? 11 : 6), G = rnd(.34, .52); fx.puff.add(x, b + rnd(.2, Math.min(5, h * .3)), z, (x - X) / o * s, rnd(.4, 3), (z - Z) / o * s, rnd(2.2, h > 12 ? 6 : 4), rnd(1, 2.4), rnd(4, h > 12 ? 13 : 7), G, G * .95, G * .87, .62, -.1, 1.1); if (Math.random() < .5) fx.puff.add(rnd(a, d), b + Math.random() * h * Math.max(.1, 1 - f.t / f.T), rnd(c, F), rnd(-2, 2), rnd(-6, -1), rnd(-2, 2), rnd(1, 2.4), 1.5, rnd(3, 8), G, G * .95, G * .87, .5, 1, .6); }
      if (f.t < f.T) return true; this.drop(f); return false;
    });
  }

  // ---- train -------------------------------------------------------------------------------------
  s(t) { const [a, b, v0, t0] = this.leg; return a + Math.sign(b - a) * gone(Math.abs(b - a), t - t0, v0); }
  poseAt(t) { if (this.key !== t) { this.key = t; this.past = this.rail.cars(this.s(t)); } return this.past; }
  // Boîtes de collision, remises en place à chaque image.
  hull(cars, out = null) {
    const h = this.rail.long / 2, q = this.rail.wide / 2 + .3, y = this.rail.y, l = out || []; let n = 0; const put = (c, a, b, w, d, y0, y1) => { const o = l[n++] ||= { m: 'metal', q: 0, i: -1 }; o.x = c.x + c.ux * a - c.uz * b; o.z = c.z + c.uz * a + c.ux * b; o.y0 = y + y0; o.y1 = y + y1; o.hw = w; o.hd = d; o.c = c.ux; o.s = -c.uz; };
    for (const [i, c] of cars.entries()) { put(c, 0, 0, h + .28, q, -.3, 0); put(c, 0, 0, h, q, 2.5, 2.75); for (const d of [-1, 1]) { for (const e of [-1, 1]) put(c, d * (h + 1.1) / 2, e * q, (h - 1.1) / 2, .07, 0, 1); if (d < 0 ? !i : i === cars.length - 1) put(c, d * (h + .1), 0, .2, q, 0, 1.05); } } return l;
  }
  // Voiture sous un point, et position dans cette voiture.
  in(p, cars, top = 6) { const y = p.y - this.rail.y; if (y < -.6 || y > top) return null; for (const [i, c] of cars.entries()) { const x = p.x - c.x, z = p.z - c.z, a = x * c.ux + z * c.uz, b = z * c.ux - x * c.uz; if (Math.abs(a) < this.rail.long / 2 + .5 && Math.abs(b) < this.rail.wide / 2 + .45) return { i, a, b }; } return null; }
  step() { const t = T() + (this.g.off || 0), s = this.s0 = this.s(t), D = this.dyn; this.old = this.pose; this.v = (s - this.s(t - .1)) * 10; const cars = this.pose = this.rail.cars(s), m = cars[1]; D.x = m.x; D.z = m.z; this.hull(cars, D.l); this.w.physics.dyn = D; this.aboard = false; }
  // Le train emporte le joueur : appelé juste avant son déplacement.
  carry(b) {
    if (!this.rail || !this.old) return; const cars = this.pose, old = this.old, p = b.p, w = !this.br.gear.mine && !b.mantle && this.in(p, old);
    if (w) { const c = cars[w.i], o = old[w.i]; p.x = c.x + c.ux * w.a - c.uz * w.b; p.z = c.z + c.uz * w.a + c.ux * w.b; b.yaw -= wrap(Math.atan2(c.uz, c.ux) - Math.atan2(o.uz, o.ux)); this.last = { ux: c.ux * this.v, uz: c.uz * this.v }; } else if (this.last) { if (Math.hypot(p.x - cars[1].x, p.z - cars[1].z) < 20 && !this.br.gear.mine) { b.v.x += this.last.ux * .85; b.v.z += this.last.uz * .85; } this.last = null; }
    this.aboard = !!w;
  }
  tag(p) { const w = this.rail && this.aboard && this.pose && this.in(p, this.pose); return w ? { c: [w.i, +w.a.toFixed(3), +w.b.toFixed(3)] } : null; }
  // Autre joueur à bord : replacé dans le train tel qu'il est maintenant. Renvoie sa position précédente dans ce même repère.
  ride(e, t) {
    if (!this.rail || Math.abs(e.pos.y - this.rail.y - 2) > 4) { e.loc = null; return null; } const w = this.in(e.pos, this.poseAt(t)); if (!w) { e.loc = null; return null; } const now = this.pose || this.rail.cars(this.s(T() + (this.g.off || 0))), to = q => { const c = now[q.i]; return { x: c.x + c.ux * q.a - c.uz * q.b, z: c.z + c.uz * q.a + c.ux * q.b }; }, p = to(w), l = e.loc && to(e.loc); e.loc = w; e.pos.x = p.x; e.pos.z = p.z; return l || p;
  }
  train(now, cam) {
    const cars = this.pose, c0 = cam.position, n = cars.length; let near = 1e9, k = 0;
    for (const [i, c] of cars.entries()) {
      const d = Math.hypot(c.x - c0.x, c.z - c0.z); near = Math.min(near, d); M.set(c.ux, 0, -c.uz, c.x, 0, 1, 0, this.rail.y, c.uz, 0, c.ux, c.z, 0, 0, 0, 1); this.cars.setMatrixAt(i, M); if (!this.lit[i] || now > this.litAt) this.lit[i] = this.w.probe(c.x, this.rail.y + 1.6, c.z, this.lit[i] || new Float32Array(16)); const l = this.lit[i], th = this.g.therm ? .3 : 0, q = (o, j) => { th ? o.iL.setXYZW(j, th, th, th, 0) : o.iL.setXYZW(j, l[0], l[1], l[2], l[7]); o.iP.setXYZW(j, 0, 0, 1, 0); }; q(this.cars, i);
      if (!i || i === n - 1) { this.nose.setMatrixAt(k, i ? M : M2.multiplyMatrices(M, FLIP)); q(this.nose, k++); }
    }
    if (!(now < this.litAt)) this.litAt = now + .15; this.br.flush(this.cars, n); this.br.flush(this.nose, k); const v = Math.abs(this.v || 0), au = this.a.audio, g = near < 90 ? Math.exp(-near / 26) : 0; au.bed('train', g * Math.min(.3, v * .022), 120 + v * 16, 'lowpass', 1.2); au.bed('rail', g * Math.min(.09, v * .006), 1500 + v * 60, 'bandpass', 2.4);
    const j = Math.floor(this.s0 / 12); if (j !== this.joint) { this.joint = j; if (g > .03 && v > 1) for (const at of [0, .09]) au.tick({ f: 210, f1: 120, d: .06, g: .55, type: 'lowpass', pos: { x: cars[1].x, y: this.rail.y, z: cars[1].z }, ref: 6, at }); }
  }

  // ---- panneaux, phares, brume --------------------------------------------------------------------
  signs() {
    const l = this.map.props.filter(p => p.k === 'panneau'); if (!l.length) return; const names = [...new Set(l.map(p => p.txt))], cv = document.createElement('canvas'), H = 128; cv.width = 1024; cv.height = H * names.length; const x = cv.getContext('2d'); x.fillStyle = '#16202a'; x.fillRect(0, 0, cv.width, cv.height); x.fillStyle = '#ffe2a6'; x.textAlign = 'center'; x.textBaseline = 'middle';
    names.forEach((n, i) => { x.font = '700 92px "Big Shoulders Display", "Barlow Semi Condensed", sans-serif'; x.fillText(n.toUpperCase(), 512, (i + .54) * H, 960); }); const t = this.br.keep(new THREE.CanvasTexture(cv)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const g = new THREE.PlaneGeometry(4.4, .55), pos = [], uv = [], ix = []; for (const p of l) for (const f of [0, Math.PI]) { const i = names.indexOf(p.txt), G = g.clone(), n = pos.length / 3; G.translate(0, 0, .046); G.rotateY(p.r + f); G.translate(p.x, p.y, p.z); pos.push(...G.attributes.position.array); for (let k = 0; k < 4; k++) uv.push(G.attributes.uv.getX(k), 1 - (i + 1 - G.attributes.uv.getY(k)) / names.length); ix.push(...[...G.index.array].map(v => v + n)); }
    const G = this.br.keep(new THREE.BufferGeometry()); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setIndex(ix); this.br.root.add(new THREE.Mesh(G, this.br.keep(new THREE.MeshBasicMaterial({ map: t }))));
  }
  beams() {
    const l = this.map.props.filter(p => p.k === 'phare'); if (!l.length) return; const g = this.br.keep(new THREE.ConeGeometry(3.4, 46, 18, 1, true)); g.translate(0, -23, 0); g.rotateZ(Math.PI / 2); const m = this.br.keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float vX; varying vec3 vN, vW; void main() { vX = position.x / 46.; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'varying float vX; varying vec3 vN, vW; void main() { float f = abs(dot(normalize(vN), normalize(cameraPosition - vW))); gl_FragColor = vec4(vec3(1., .86, .58) * pow(1. - abs(vX), 2.2) * f * f * .3, 1.); }' }));
    this.beam = l.map(p => { const o = new THREE.Group(); for (const r of [0, Math.PI]) { const q = new THREE.Mesh(g, m); q.rotation.y = r; q.renderOrder = 6; o.add(q); } o.position.set(p.x, p.y + .95, p.z); this.br.root.add(o); return o; });
  }
  // Nappes de brume basses, visibles de l'extérieur des forêts.
  haze() {
    if (!this.fogs.length) return; const n = this.a.q.low ? 9 : 22, N = n * this.fogs.length, g = new THREE.InstancedBufferGeometry(), at = new Float32Array(N * 4), R = i => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5; return v - Math.floor(v); }; g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.fogs.forEach(([x, z, a, b], k) => { for (let i = 0; i < n; i++) { const r = Math.sqrt((i + .5) / n) * .85, u = i * 2.4, px = x + Math.cos(u) * r * a, pz = z + Math.sin(u) * r * b; at.set([px, this.w.physics.relief.h(px, pz) + 2.6, pz, 9 + R(i + k * 50) * 7], (k * n + i) * 4); } }); g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4)); g.instanceCount = N; const col = this.mistC = this.w.scene.fog.color.clone().multiplyScalar(.82);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: this.w.U.uTime, uC: { value: col }, uN: this.w.U.uNoise }, vertexShader: 'attribute vec4 at; varying vec2 vU; varying float vA, vS; uniform float uT; void main() { vU = position.xy; vS = at.x * .37; vec3 c = at.xyz; c.xz += vec2(sin(uT * .05 + at.z), cos(uT * .04 + at.x)) * 3.; vec4 p = viewMatrix * vec4(c, 1.); float d = -p.z; vA = smoothstep(6., 22., d) * smoothstep(230., 120., d); p.xy += position.xy * vec2(at.w, at.w * .33); gl_Position = projectionMatrix * p; }', fragmentShader: 'varying vec2 vU; varying float vA, vS; uniform vec3 uC; uniform sampler2D uN; uniform float uT; void main() { float r = dot(vU, vU), a = max(0., 1. - r); a *= a * (.45 + .9 * texture2D(uN, vU * vec2(.16, .07) + vec2(vS + uT * .004, vS)).r); gl_FragColor = vec4(uC, a * vA * .5);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 4; this.br.root.add(o); this.br.keep(g, m);
  }
  // Densité de brume à un endroit : 0 dehors, 1 au cœur.
  mist(p) { let v = 0; for (const [x, z, a, b] of this.fogs) { const r = Math.hypot((p.x - x) / a, (p.z - z) / b); v = Math.max(v, 1 - clamp((r - .72) / .3, 0, 1)); } return v; }

  // ---- messages, image, carte -----------------------------------------------------------------------
  on(m) {
    const g = this.g, au = this.a.audio, now = T(), hud = this.br.hud;
    switch (m.t) {
      case 'tn': { this.leg = m.l; const c = this.pose?.[1], d = c ? Math.hypot(c.x - this.a.cam.position.x, c.z - this.a.cam.position.z) : 999; if (d < 130 && !m.l[2]) for (const [f, at] of [[311, 0], [392, 0], [311, .55], [392, .55]]) au.tone(f, at ? .7 : .4, .22, { type: 'triangle', pos: { x: c.x, y: 10, z: c.z }, at }); if (m.l[2] && this.aboard) { hud.note('Freinage d’urgence : la voie est coupée'); g.shake = Math.max(g.shake, 2); au.tick({ f: 2600, f1: 1200, d: 1.6, g: .5, q: 6 }); } return true; }
      case 'cl': { const W = this.works[m.i], d = Math.hypot((W.v[0] + W.v[3]) / 2 - g.body.p.x, (W.v[2] + W.v[5]) / 2 - g.body.p.z); this.fell(m.i, m.h); if (m.by === g.you || d < 90) hud.note(`${W.n} : ${W.k === 'bridge' || W.k === 'rail' ? 'passage coupé' : 'effondrement'}`); return true; }
      case 'cr': { const W = this.works[m.i], v = W.v; for (let i = 0; i < 30; i++) { const G = rnd(.4, .55); g.fx.puff.add(rnd(v[0], v[3]), rnd(v[1], Math.min(v[4], v[1] + 9)), rnd(v[2], v[5]), rnd(-1, 1), rnd(-2, .4), rnd(-1, 1), rnd(1, 2.4), .6, rnd(2, 4), G, G * .95, G * .88, .5, .3, 1); } au.tick({ f: 120, f1: 50, d: .9, g: 1.2, type: 'lowpass', pos: { x: (v[0] + v[3]) / 2, y: v[1] + 3, z: (v[2] + v[5]) / 2 }, ref: 10 }); hud.note(`${W.n} : structure fragilisée (${Math.round(m.k * W.hp)}/${W.hp})`); return true; }
      case 'wc': this.cap = { i: m.i, k: m.k, at: now }; if (Math.round(m.k * 20) % 4 === 0) au.tone(420 + m.k * 380, .06, .07, { type: 'triangle' }); return true;
      case 'wo': { this.view[m.i] = { till: now + m.d, own: m.tm }; this.cap = null; const me = g.me?.tm === m.tm; if (me) { this.a.ui.say(`${this.watch[m.i][3]} : adversaires proches visibles sur la carte`, true); au.cap(true); } return true; }
      case 'rv': this.spots = { l: m.p, at: now }; return true;
    }
    return false;
  }
  update(dt, now, cam) {
    if (this.rail) { this.step(); this.train(now, cam); } if (this.falls.length) this.falling(dt); for (const o of this.beam || []) o.rotation.y = now * .5; this.fog += (this.mist(cam.position) - this.fog) * Math.min(1, dt * 2.5); if (this.cap && now - this.cap.at > .6) this.cap = null;
  }
  // Repères ajoutés à la carte : train, tours de guet, adversaires repérés.
  draw(x, X, Y, s, turn, now) {
    if (this.pose) { x.strokeStyle = 'rgba(6,10,14,.9)'; x.lineWidth = 7 * s; x.lineCap = 'round'; for (const c of [0, 1]) { x.beginPath(); x.moveTo(X(this.pose[0].x), Y(this.pose[0].z)); for (const p of this.pose) x.lineTo(X(p.x), Y(p.z)); x.stroke(); x.strokeStyle = '#7ad0c4'; x.lineWidth = 4 * s; void c; } x.lineCap = 'butt'; }
    for (const [i, w] of this.watch.entries()) { if (this.works.some((W, k) => W.n === w[3] && this.down.has(k))) continue; const v = this.view[i], on = v && now < v.till, me = on && v.own === this.g.me?.tm, r = 6.5 * s; x.save(); x.translate(X(w[0]), Y(w[2])); x.rotate(-turn); x.fillStyle = me ? '#6fd3f2' : on ? '#ff5a46' : '#f2ead2'; x.strokeStyle = 'rgba(6,10,14,.9)'; x.lineWidth = r * .4; x.beginPath(); for (const [k, [a, b]] of [[-.55, 1], [-.32, -.2], [-.62, -.2], [-.62, -.62], [0, -1.15], [.62, -.62], [.62, -.2], [.32, -.2], [.55, 1]].entries()) x[k ? 'lineTo' : 'moveTo'](a * r, b * r); x.closePath(); x.stroke(); x.fill(); x.restore(); }
    if (this.spots && now - this.spots.at < 3.4) { x.fillStyle = '#ff5a46'; x.strokeStyle = 'rgba(0,0,0,.7)'; x.lineWidth = 2 * s; x.globalAlpha = clamp((3.4 - now + this.spots.at) / .8, 0, 1); for (const [a, b] of this.spots.l) { x.beginPath(); x.arc(X(a), Y(b), 5 * s, 0, 6.3); x.stroke(); x.fill(); } x.globalAlpha = 1; }
  }
}
