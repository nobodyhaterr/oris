// Engins et équipement : moto, buggy, planche volante, grappin, jetpack, pièges à ours et bombes.
import * as THREE from 'three';
import { Kit, kitMat } from './kit.js';
import { gunMono } from './guns.js';

const V3 = THREE.Vector3, P = Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, T = () => performance.now() / 1000, rnd = (a, b) => a + Math.random() * (b - a), wrap = a => a - Math.round(a / (P * 2)) * P * 2;
const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(), A = new V3(), B = new V3(), C = new V3(), S1 = new V3(1, 1, 1), UP = new V3(0, 1, 0);
const BONE = '#e9e2d2', RED = '#c43324', INK = '#1a1d20', STEEL = '#8a9196', RUB = '#131416', TAN = '#9a6a3a', ARC = '#59ccff', LAMP = '#ffe2a0';
export const JET = 256, CAR = -100;

// Réglages de conduite (mêmes vitesses et mêmes places que engins.py). wb : demi-empattement, tr : demi-voie, wh : roue [rayon, x, z].
const KIND = {
  moto: { n: 'Moto', max: 24, acc: 12, turn: 2.1, grip: .74, hp: 320, wb: .7, tr: 0, r: .42, h: 1.2, step: .55, cam: [4.6, 1.5], seats: [[0, .28, .12], [0, .36, .78]], wh: [[.33, 0, -.74], [.33, 0, .7]] },
  buggy: { n: 'Buggy', max: 21, acc: 10, turn: 1.55, grip: .95, hp: 700, wb: 1.15, tr: .82, r: .85, h: 1.7, step: .6, cam: [6.4, 2.1], seats: [[-.42, .06, .1], [.42, .06, .1], [-.42, .2, 1.05], [.42, .2, 1.05]], wh: [[.42, -.92, -1.2], [.42, .92, -1.2], [.46, -.95, 1.18], [.46, .95, 1.18]] },
  planche: { n: 'Planche volante', max: 16, acc: 14, turn: 2.7, grip: 1, hp: 180, wb: .5, tr: .25, r: .34, h: .9, step: .7, cam: [4.2, 1.6], seats: [[0, .16, 0]], wh: [] },
};

function models() {
  const o = {}, k = new Kit();
  // moto tout-terrain
  k.prof(RED, [[-.36, .78], [-.1, .96], [.12, .92], [.16, .74], [-.2, .62]], .26, 0, 0, 0, .05).prof(INK, [[.06, .86], [.2, .94], [.82, .9], [.88, .84], [.2, .8]], .24, 0, 0, 0, .04).prof(BONE, [[.62, .88], [1.02, 1.0], [1.04, .96], [.66, .8]], .2, 0, 0, 0, .02).prof(BONE, [[-1.12, .74], [-.9, .82], [-.62, .82], [-.62, .78], [-.9, .77]], .17, 0, 0, 0, .02);
  k.box('#33383c', 0, .48, -.06, .26, .34, .42).cyl(STEEL, 0, .56, -.12, .1, .34, 'x', .1, 12).box(STEEL, 0, .29, -.02, .2, .05, .5); for (const s of [-1, 1]) { k.rod(STEEL, [s * .1, .33, -.74], [s * .1, 1.02, -.46], .024, .03).rod(INK, [s * .09, .33, .7], [s * .09, .5, .1], .028).rod(TAN, [s * .15, .62, .3], [s * .17, .72, .92], .035, .045).box(BONE, s * .15, .72, .5, .03, .2, .4).rod(INK, [s * .06, 1.06, -.44], [s * .37, 1.14, -.3], .014).cyl(RUB, s * .39, 1.145, -.295, .021, .13, 'x').box(STEEL, s * .22, .36, .08, .16, .025, .05); }
  k.box(BONE, 0, .98, -.6, .2, .24, .07, -.25).ball(LAMP, 0, .98, -.65, .062, [1, 1, .5], 1.5).box('#ff3b2e', 0, .93, 1.03, .1, .035, .02, 0, 0, 0, 1.2).rod(STEEL, [0, .62, .16], [0, .4, .42], .03); o.moto = k.build();
  // buggy des sables : arceaux, moteur arrière, roue de secours
  k.prof(BONE, [[-1.75, .42], [-1.6, .66], [-.72, .8], [-.5, .56], [1.5, .56], [1.7, .74], [1.72, .42], [1.4, .32], [-1.5, .32]], 1.1, 0, 0, 0, .06).box(RED, 0, .62, -1.2, 1.12, .07, .62, .13).box(INK, 0, .34, 0, 1.2, .05, 2.9);
  for (const s of [-1, 1]) {
    k.rod(INK, [s * .56, .5, -.7], [s * .62, 1.66, -.12], .034).rod(INK, [s * .62, 1.66, -.12], [s * .62, 1.7, .95], .034).rod(INK, [s * .62, 1.7, .95], [s * .58, .6, 1.62], .034).rod(INK, [s * .6, .5, .52], [s * .62, 1.68, .5], .03).rod(INK, [s * .62, .92, -.42], [s * .6, .92, 1.42], .026).rod(RED, [s * .5, .5, -1.2], [s * .84, .42, -1.2], .04).rod(RED, [s * .5, .5, 1.18], [s * .86, .46, 1.18], .045).rod(STEEL, [s * .55, .95, 1.2], [s * .8, .5, 1.18], .035);
    for (const z of [.18, 1.12]) k.prof(INK, [[-.24, .46], [.2, .44], [.36, 1.16], [.26, 1.2], [.1, .58], [-.24, .56]], .42, s * .42, 0, z, .04).prof(RED, [[.14, .7], [.28, 1.14], [.24, 1.15], [.1, .72]], .2, s * .42, 0, z, .01); k.ball(LAMP, s * .36, .68, -1.68, .095, [1, 1, .55], 1.4).box('#ff3b2e', s * .42, .66, 1.72, .14, .06, .03, 0, 0, 0, 1.1).cyl(INK, s * .26, 1.76, -.1, .085, .09, 'z', .085, 14).ball(LAMP, s * .26, 1.76, -.15, .07, [1, 1, .4], .9);
  }
  k.rod(INK, [-.62, 1.66, -.12], [.62, 1.66, -.12], .034).rod(INK, [-.62, 1.7, .95], [.62, 1.7, .95], .034).rod(INK, [-.62, 1.68, .5], [.62, 1.68, .5], .028).box('#3a4044', 0, .84, 1.5, .7, .42, .5).cyl(STEEL, 0, 1.1, 1.5, .13, .14).rod(TAN, [-.3, .7, 1.5], [-.42, .95, 1.95], .04).rod(TAN, [.3, .7, 1.5], [.42, .95, 1.95], .04).ring(INK, -.42, .98, -.36, .16, .018, .5).rod(INK, [-.42, .72, -.62], [-.42, .97, -.36], .018).cyl(RUB, 0, .74, -1.18, .34, .16, 'y', .34, 18).cyl(BONE, 0, .76, -1.18, .15, .165, 'y', .15, 14); o.buggy = k.build();
  // planche volante
  k.prof(INK, [[-.92, .2], [-.78, .115], [.72, .115], [.92, .19], [.74, .165], [-.76, .165]], .4, 0, 0, 0, .03).prof(BONE, [[-.88, .205], [-.76, .172], [.72, .172], [.88, .195], [.7, .18], [-.74, .185]], .34, 0, 0, 0, .01); for (const z of [-.42, .42]) k.box(RED, 0, .188, z, .26, .012, .16).cyl(STEEL, 0, .09, z, .17, .06, 'y', .13, 18).cyl(ARC, 0, .055, z, .11, .012, 'y', .11, 18, 2.4); for (const s of [-1, 1]) k.box(ARC, s * .205, .14, 0, .012, .018, 1.2, 0, 0, 0, 1.8); o.planche = k.build();
  // roues : crampons pour la moto, larges pour le buggy
  const wheel = (r, w, hub, spokes) => { k.cyl(RUB, 0, 0, 0, r * .96, w, 'x', r * .96, 22).cyl(hub, 0, 0, 0, r * .62, w * 1.04, 'x', r * .62, 18).cyl(INK, 0, 0, 0, r * .5, w * 1.06, 'x', r * .5, 18); for (let i = 0; i < spokes; i++) k.box(hub, 0, 0, 0, w * 1.08, r * 1.16, r * .09, i / spokes * P); k.cyl(STEEL, 0, 0, 0, r * .16, w * 1.2, 'x', r * .16, 10); for (let i = 0; i < 18; i++) { const a = i / 18 * P * 2; k.box(RUB, 0, Math.cos(a) * r * .975, Math.sin(a) * r * .975, w * .96, r * .09, r * .17, a); } return k.build(); };
  o.w1 = wheel(.33, .1, BONE, 4); o.w2 = wheel(.44, .3, BONE, 3); return o;
}
const flame = U => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime }, vertexShader: 'varying vec2 vU; uniform float uTime; void main() { vU = uv; vec3 p = position; p.y *= .85 + .3 * sin(uTime * 61. + float(gl_InstanceID) * 2.); gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(p, 1.); }', fragmentShader: 'varying vec2 vU; void main() { float a = pow(vU.y, 1.4); gl_FragColor = vec4(mix(vec3(2.4, .7, .12), vec3(.6, 1.6, 3.), smoothstep(.55, 1., vU.y)) * a, 1.); }' });

export class Gear {
  constructor(br) {
    this.br = br; this.g = br.g; this.a = br.a; this.w = br.w; this.cars = new Map(); this.traps = new Map(); this.bombs = new Map(); this.jets = new Set(); this.ropes = []; this.mine = null; this.fuel = 1; this.hook = null; this.snared = 0; this.look = { y: 0, p: -.14, t: 0 };
    const m = models(), I = br.imat; this.bodies = Object.fromEntries(['moto', 'buggy', 'planche'].map(k => [k, br.inst(m[k], I, 16)])); this.w1 = br.inst(m.w1, I, 32); this.w2 = br.inst(m.w2, I, 48);
    this.trapM = br.inst(gunMono('trap', 'iron', 0, 0, 0).g.clone(), I, 40); this.bombM = br.inst(gunMono('bomb', 'iron', 0, 0, 0).g.clone(), I, 24); this.jetM = br.inst(gunMono('jet', 'iron', 0, 0, 1).g.clone(), I, 24); const c = new THREE.ConeGeometry(.055, .5, 9, 1, true); c.rotateX(P); c.translate(0, -.25, 0); this.fireM = br.inst(c, br.keep(flame(br.w.U)), 48);
    const r = new Kit().cyl('#2a2d30', 0, 0, .5, .012, 1, 'z', .012, 5).build(); this.ropeM = br.inst(r, I, 12);
  }
  load(b) { this.cars.clear(); this.traps.clear(); this.bombs.clear(); this.jets.clear(); this.mine = null; this.fuel = 1; this.hook = null; this.snared = 0; this.ropes.length = 0; for (const q of b.vh || []) this.park(q); for (const q of b.tr || []) this.trap(q); for (const q of b.bm || []) this.bomb(q); }
  dispose() { for (const n of ['car', 'jet', 'roll']) this.a.audio.bed(n, 0, 90); }
  park([k, i, x, y, z, yaw, pt, rl, v, hp, r]) { this.cars.set(i, { i, k, K: KIND[k], x, y, z, yaw, pt, rl, v, hp, r, vy: 0, st: 0, spin: 0, air: 0, buf: [], at: 0, lit: null, litAt: 0, thr: 0 }); }
  trap([n, x, y, z, by]) { this.traps.set(n, { x, y, z, by, r: Math.random() * 6 }); }
  bomb([n, x, y, z, nx, ny, nz, t]) { this.bombs.set(n, { p: new V3(x, y, z), n: new V3(nx, ny, nz), end: T() + t, beep: 0 }); }

  get riding() { return this.mine; }
  get driver() { return this.mine && this.mine.n === 0; }

  // ---- messages ----------------------------------------------------------------
  on(m) {
    const g = this.g, au = this.a.audio, now = T();
    switch (m.t) {
      case 's': if (m.v) for (const q of m.v) { const c = this.cars.get(q[0]); if (c && !(this.driver && this.mine.c === c)) { if (now - c.at > .5) c.buf.length = 0; c.at = now; c.buf.push([m.n, ...q.slice(1)]); if (c.buf.length > 20) c.buf.shift(); } } return false;
      case 've': { const c = this.cars.get(m.i); if (!c) return true; c.r = m.r; const n = m.r.indexOf(g.you), had = this.mine?.c === c; if (n >= 0) { if (!had) this.board(c, n); this.mine.n = n; } else if (had) this.mine = null; return true; }
      case 'vo': { const b = g.body, c = this.last; this.mine = null; b.spawn(m.x, m.y, m.z, b.yaw); b.pitch = clamp(b.pitch, -.6, .5); if (c) { b.v.x = -Math.sin(c.yaw) * c.v * .5; b.v.z = -Math.cos(c.yaw) * c.v * .5; } g.orbit = null; this.br.actor?.dispose(); this.br.actor = null; au.step(g.floor(b.p), null, 1); return true; }
      case 'vp': case 'vt': { const q = m.q, c = this.cars.get(q[0]); if (c) { [, c.x, c.y, c.z, c.yaw, c.pt, c.rl, c.v] = q; c.buf.length = 0; c.vy = 0; } return true; }
      case 'vh': { const c = this.cars.get(m.i); if (c) { c.hp = m.h; c.flash = 1; } return true; }
      case 'vx': { const c = this.cars.get(m.i); if (this.mine?.c === c) this.mine = null; this.cars.delete(m.i); return true; }
      case 'jt': if (m.on) this.jets.add(m.id); else this.jets.delete(m.id); if (m.id === g.you) { this.fuel = 1; if (m.on) { this.br.hud.note('Jetpack enfilé : maintiens Espace en l’air'); au.click(1200, .3); } } return true;
      case 'tr': this.trap(m.q); return true;
      case 'tx': { const q = this.traps.get(m.n); this.traps.delete(m.n); if (q) { au.tone(2100, .2, .3, { pos: q, type: 'square' }); au.tick({ f: 2600, f1: 500, d: .12, g: 1.2, q: 2, pos: q }); } if (m.id === g.you) { this.snared = now + m.d; g.shake = Math.max(g.shake, 1); this.br.hud.note('Pris dans un piège'); } return true; }
      case 'bm': this.bomb(m.q); return true;
      case 'bx': this.bombs.delete(m.n); return true;
      case 'gr': this.ropes.push({ id: m.id, p: new V3(...m.p), end: now + (m.id === g.you ? 3 : 1.6) }); if (m.id !== g.you) { const e = g.ents.get(m.id); if (e) au.tick({ f: 1500, f1: 300, d: .25, g: .7, q: 1.5, pos: e.pos }); } return true;
    }
    return false;
  }
  board(c, n) { const b = this.g.body; this.mine = { c, n }; this.last = c; this.a.vm.reload = null; this.g.reload = 0; this.look = { y: 0, p: -.14, t: 0 }; this.g.orbit = null; this.rel = wrap(b.yaw - c.yaw); this.br.stopHeal(); this.a.audio.click(700, .4); this.hook = null; if (n) this.br.hud.note(`${c.K.n}, place de passager : tu peux tirer`); else this.br.hud.note(c.k === 'planche' ? 'E pour descendre, Espace pour sauter' : 'E pour descendre, Espace pour le frein à main'); }

  // Engin le plus proche du joueur, à portée.
  nearest(p) { if (this.mine) return null; let b = null, bd = 3.1; for (const c of this.cars.values()) { const d = Math.hypot(c.x - p.x, c.z - p.z) - (c.k === 'buggy' ? .7 : 0); if (d < bd && Math.abs(c.y - p.y) < 1.6 && c.r.includes(0) && c.r.every(i => !i || this.g.info(i)?.tm === this.g.me.tm)) { bd = d; b = c; } } return b; }

  // ---- objets tenus en main ------------------------------------------------------
  use(w) {
    const g = this.g, b = g.body, net = this.a.net, now = T(); if (this.mine || now < (this.useAt || 0)) return; this.useAt = now + .45; const c = b.cam, d = b.dir;
    if (w === 'grap') { const h = this.w.physics.ray(c.x, c.y, c.z, d.x, d.y, d.z, 44); if (!h.any || h.t < 3) return this.br.hud.note(h.any ? 'Trop près' : 'Trop loin'); const p = new V3(c.x + d.x * h.t, c.y + d.y * h.t, c.z + d.z * h.t); net.send({ t: 'gr', p: p.toArray().map(v => +v.toFixed(2)) }); this.hook = { p, at: now, flat: h.ny > .6 }; this.a.vm.fire({ kick: 2, rpm: 200 }); this.a.audio.tick({ f: 1500, f1: 300, d: .25, g: .7, q: 1.5 }); this.a.audio.bed('roll', .12, 900); return; }
    if (w === 'trap') { const l = Math.hypot(d.x, d.z) || 1, x = b.p.x + d.x / l * 1.6, z = b.p.z + d.z / l * 1.6, y = this.w.physics.ground(x, z, b.p.y + .7); if (Math.abs(y - b.p.y) > .8 || this.w.physics.blocked(x, z, y, .2, .6, .3)) return this.br.hud.note('Pas de place ici'); net.send({ t: 'pt', p: [x, y, z].map(v => +v.toFixed(2)) }); this.a.audio.tick({ f: 1800, d: .06, g: .6, q: 3 }); return; }
    if (w === 'bomb') { const h = this.w.physics.ray(c.x, c.y, c.z, d.x, d.y, d.z, 3.1); if (!h.any) return this.br.hud.note('Colle la bombe à un mur ou au sol'); net.send({ t: 'pb', p: [c.x + d.x * h.t, c.y + d.y * h.t, c.z + d.z * h.t].map(v => +v.toFixed(2)), n: [h.nx, h.ny, h.nz].map(v => +v.toFixed(2)) }); this.a.audio.pin(); }
  }

  // ---- déplacement à pied : grappin, jetpack, piège, place de passager ---------------
  help(o) {
    const now = T(); if (now < this.snared) o.slow = 0; if (!this.mine) this.bump(this.g.body.p); const h = this.hook; if (h) { o.hook = h; o.jump = () => this.unhook(); }
    if (this.mine) { const m = this.mine; o.hold = (b, dt, ph) => { const p = this.seat(m.c, m.n, A); b.p.x = p.x; b.p.y = p.y; b.p.z = p.z; b.v.x = b.v.y = b.v.z = 0; const y = m.c.yaw; if (this.y0 !== undefined) b.yaw += wrap(y - this.y0); this.y0 = y; b.ground = true; b.crouch = false; b.sprint = false; b.slide = 0; b.eyes(dt, ph, 0); b.eye = 1.22; b.speed = 0; b.landed = 0; b.jumped = false; }; } else this.y0 = undefined;
    if (this.jets.has(this.g.you)) o.jet = this; return o;
  }
  // Poussée du jetpack : appelée par le corps du joueur quand Espace est tenu en l'air.
  burn(dt, on, ground) { if (on && this.fuel > 0) { this.fuel = Math.max(0, this.fuel - dt * .3); this.burning = T(); return true; } if (ground) this.fuel = Math.min(1, this.fuel + dt * .3); return false; }
  unhook() { this.hook = null; this.a.audio.bed('roll', 0, 900); for (const r of this.ropes) if (r.id === this.g.you) r.end = 0; }

  // ---- conduite --------------------------------------------------------------------
  seat(c, n, out) { const [x, y, z] = c.K.seats[n]; return out.set(x, y, z).applyQuaternion(this.quat(c, Q2)).add(B.set(c.x, c.y, c.z)); }
  quat(c, q) { return q.setFromEuler(E.set(c.pt, c.yaw, c.rl, 'YXZ')); }
  drive(dt, cam, inp, now) {
    this.br.aimed = null; const c = this.mine.c, K = c.K, g = this.g, ph = this.w.physics, S = this.a.S, D = k => inp && inp.down(k), hov = c.k === 'planche', wl = this.w.map.water, sn0 = Math.sin(c.yaw), cs0 = Math.cos(c.yaw);
    if (inp) { const k = .0022 * S.sens; if (Math.abs(inp.dx) + Math.abs(inp.dy) > 1) this.look.t = 1.4; this.look.y -= inp.dx * k; this.look.p = clamp(this.look.p - inp.dy * k * (S.inv ? -1 : 1), -1.2, .45); if (inp.hit.has('KeyE') || !inp.pad && inp.hit.has('KeyF')) this.a.net.send({ t: 'ex' }); }
    const f = (D('KeyW') ? 1 : 0) - (D('KeyS') ? 1 : 0), st = (D('KeyA') ? 1 : 0) - (D('KeyD') ? 1 : 0), brake = !hov && D('Space'); c.thr = f; c.st += (st - c.st) * Math.min(1, dt * (st ? 5 : 8));
    const floor = (x, z) => { const y = ph.ground(x, z, c.y + K.step + Math.min(.5, Math.abs(c.v) * .02), .05); return hov ? Math.max(y, wl) : y; }, gy = ph.relief ? ph.relief.h(c.x, c.z) : 0, deep = !hov && c.y < wl - .35, mat = c.air > .1 ? 0 : g.surface(c.x, c.z), soft = !hov && (mat === 'sand' || mat === 'snow' || mat === 'grass') && c.y < gy + .1 ? K.grip : 1, max = K.max * soft * (deep ? .22 : 1);
    if (c.air < .1) { if (f > 0) c.v += (c.v < 0 ? 26 : K.acc * Math.max(0, 1 - Math.abs(c.v) / max) * 1.35) * dt; else if (f < 0) c.v += (c.v > 0 ? -24 : c.v > -7 ? -9 : 0) * dt; c.v *= Math.exp(-dt * (f ? .06 : hov ? .5 : .7)); if (brake) c.v *= Math.exp(-dt * 1.9); if (Math.abs(c.v) > max) c.v += (Math.sign(c.v) * max - c.v) * Math.min(1, dt * 2.5); c.v -= Math.sin(c.pt) * 7 * dt * (hov ? .4 : 1); if (!f && Math.abs(c.v) < .25) c.v = 0; }
    const grip = clamp(Math.abs(c.v) / 5, 0, 1) * Math.sign(c.v || 1); c.yaw += c.st * K.turn * grip * (1 - .42 * Math.min(1, Math.abs(c.v) / K.max)) * (brake ? 1.45 : 1) * (c.air > .1 ? .5 : 1) * dt; if (hov) c.yaw += c.st * 1.9 * clamp(1 - Math.abs(c.v) / 4, 0, 1) * dt;
    if (hov && inp?.hit.has('Space') && !c.air) { c.vy = 7.4; c.air = .01; this.a.audio.as('eng').tick({ f: 300, f1: 1100, d: .3, g: .5, q: .8 }); }
    // avance par petits pas ; deux cercles protègent l'avant et l'arrière
    const n = Math.max(1, Math.ceil(Math.abs(c.v) * dt / .3)); for (let i = 0; i < n; i++) {
      const sn = Math.sin(c.yaw), cs = Math.cos(c.yaw), s = c.v * dt / n; c.x -= sn * s; c.z -= cs * s;
      for (const e of [-K.wb, K.wb]) { const q = { x: c.x + sn * e, y: c.y, z: c.z + cs * e }, x0 = q.x, z0 = q.z; if (!ph.push(q, K.r, K.h, K.step)) continue; const ox = q.x - x0, oz = q.z - z0, o = Math.hypot(ox, oz); if (o < 1e-4) continue; c.x += ox; c.z += oz; const head = (ox * sn + oz * cs) / o * Math.sign(c.v), side = (ox * cs - oz * sn) / o; if (head > .35) { const hit = Math.abs(c.v) * head; if (hit > 6) { this.a.audio.as('eng').impact('metal', { x: c.x, y: c.y + .5, z: c.z }); this.a.audio.as('eng').tick({ f: 180, d: .2, g: .9, type: 'lowpass' }); g.shake = Math.max(g.shake, hit * .06); } c.v *= hit > 6 ? -.18 : 1 - head * .8; } c.yaw += side * Math.sign(e) * Math.min(.05, o * .6); }
    }
    // sol sous les roues : hauteur, tangage, roulis
    const sn = Math.sin(c.yaw), cs = Math.cos(c.yaw), F = floor(c.x - sn * K.wb, c.z - cs * K.wb), R = floor(c.x + sn * K.wb, c.z + cs * K.wb); let y = (F + R) / 2, pt = Math.atan2(F - R, K.wb * 2), rl = 0; if (K.tr) { const a = floor(c.x + cs * K.tr, c.z - sn * K.tr), b = floor(c.x - cs * K.tr, c.z + sn * K.tr); rl = Math.atan2(a - b, K.tr * 2); y = Math.max(y, (a + b) / 2); } y = Math.max(y, floor(c.x, c.z)); if (hov) y += .32 + Math.sin(now * 3) * .03; if (deep) y = Math.max(y, wl - .75);
    const lean = c.k === 'moto' ? c.st * Math.min(.62, Math.abs(c.v) * .045) : hov ? c.st * Math.min(.5, .1 + Math.abs(c.v) * .03) : -c.st * Math.min(.07, Math.abs(c.v) * .005);
    if (hov) {                                                          // coussin d'air : ressort amorti qui suit la pente sans trembler ni toucher le sol
      const h = c.y - y, vg = c.fy === undefined ? 0 : clamp((y - c.fy) / Math.max(dt, .004), -9, 9); c.vg = mix(c.vg || 0, vg, Math.min(1, dt * 12)); c.fy = y;
      if (c.air > 0 && c.vy > 0 || h > .55) { c.air += dt; c.vy -= 17 * dt; } else { if (c.air > .3) { this.a.audio.as('eng').tick({ f: 420, f1: 160, d: .25, g: Math.min(.6, -c.vy * .06), q: .8 }); g.shake = Math.max(g.shake, Math.min(.5, -c.vy * .04)); } c.vy += clamp(-h * 95 - (c.vy - c.vg) * 15, -40, 90) * dt; c.air = 0; }
      c.y += c.vy * dt; if (c.y < y - .24) { c.y = y - .24; c.vy = Math.max(c.vy, c.vg); } c.pt += ((c.air ? clamp(c.vy * .03, -.3, .25) : pt + clamp(c.thr * -.05, -.05, .05)) - c.pt) * Math.min(1, dt * (c.air ? 2 : 7));
    }
    else if (c.air < .1 && (c.vy <= 0 || y >= c.y - .02) && y > c.y - .16 - Math.abs(c.v) * dt * .7) { const up = (y - c.y) / Math.max(dt, .004); c.y += (y - c.y) * Math.min(1, dt * 24); c.vy = clamp(up, -6, Math.abs(c.v) * .55); c.pt += (pt - c.pt) * Math.min(1, dt * 13); c.air = 0; }
    else { if (!c.air) c.vy = Math.min(c.vy, 9); c.air += dt; c.vy -= 15 * dt; c.y += c.vy * dt; c.pt += (clamp(c.vy * .03, -.45, .3) - c.pt) * Math.min(1, dt * 1.6); if (c.y <= y) { const k = -c.vy; c.y = y; c.vy = 0; if (c.air > .25) { g.shake = Math.max(g.shake, Math.min(1.4, k * .09)); this.a.audio.as('eng').tick({ f: 130, d: .18, g: Math.min(1, k * .09), type: 'lowpass' }); this.dust(c, 8); } c.air = 0; } }
    c.rl += (rl + lean - c.rl) * Math.min(1, dt * 9); if (inp && Math.abs(c.v) > 12 && c.air < .1 && Math.random() < dt * 22) this.dust(c, 1); if (deep && Math.abs(c.v) > 2 && Math.random() < dt * 30) this.g.fx.puff.add(c.x, wl + .1, c.z, rnd(-2, 2), rnd(1, 3), rnd(-2, 2), .5, .1, .5, .8, .88, .92, .5, 5);
    const lx = this.w.map.hx - 3, lz = this.w.map.hz - 3; c.x = clamp(c.x, -lx, lx); c.z = clamp(c.z, -lz, lz); void sn0; void cs0;
    // corps du joueur, caméra, réseau
    const b = g.body, p = this.seat(c, 0, A); b.p.x = p.x; b.p.y = p.y; b.p.z = p.z; b.yaw = c.yaw; b.v.x = b.v.y = b.v.z = 0; b.ground = true; const s = this.br.body(); s.root.position.copy(p); this.quat(c, s.root.quaternion); if (!s.gun || s.gunId !== 'knife') { s.setGun('knife', 'iron', 0, 0); s.gunId = 'knife'; } s.pose(dt, { mx: 0, mz: 0, pitch: 0, ride: { k: c.k, drv: true }, steer: c.st }); if ((this.litAt = (this.litAt || 0) - dt) < 0) { this.litAt = .15; this.w.probe(p.x, p.y + 1, p.z, s.probe.value); }
    if ((this.look.t -= dt) < 0 && Math.abs(c.v) > 1.5) { this.look.y *= Math.exp(-dt * 3.2); this.look.p += (-.16 - this.look.p) * Math.min(1, dt * 1.6); } this.cy = this.cy === undefined || this.cd !== c ? c.yaw : this.cy + wrap(c.yaw - this.cy) * Math.min(1, dt * 6); this.cd = c; g.outside(cam, c.x, c.y + K.cam[1], c.z, this.cy + this.look.y, this.look.p, K.cam[0] + Math.abs(c.v) * .05, dt);
    if ((this.sendAt = (this.sendAt || 0) - dt) <= 0) { this.sendAt = .05; this.a.net.send({ t: 'vs', x: +c.x.toFixed(2), y: +c.y.toFixed(2), z: +c.z.toFixed(2), w: +c.yaw.toFixed(3), p: +c.pt.toFixed(3), r: +c.rl.toFixed(3), v: +c.v.toFixed(1) }); }
  }
  dust(c, n) { if (c.k === 'planche') return; const m = this.g.surface(c.x, c.z), k = { sand: [.62, .5, .34], snow: [.85, .88, .93], grass: [.36, .33, .22] }[m] || [.4, .39, .37]; for (let i = 0; i < n; i++) this.g.fx.puff.add(c.x + Math.sin(c.yaw) * c.K.wb + rnd(-.4, .4), c.y + .15, c.z + Math.cos(c.yaw) * c.K.wb + rnd(-.4, .4), rnd(-.6, .6), rnd(.3, 1.2), rnd(-.6, .6), rnd(.6, 1.2), .25, rnd(1, 1.8), ...k, .34, 0, 1.5); }

  // Tir contre un engin : boîte simple dans son repère.
  hit(o, d, max) {
    let best = null; for (const c of this.cars.values()) { if (this.mine?.c === c || Math.abs(c.x - o.x) > max + 3 || Math.abs(c.z - o.z) > max + 3) continue; const K = c.K, L = c.k === 'planche' ? .9 : K.wb + .5, W = c.k === 'buggy' ? .95 : .22, H = c.k === 'buggy' ? 1.1 : c.k === 'moto' ? .95 : .25, cs = Math.cos(c.yaw), s = Math.sin(c.yaw), px = o.x - c.x, pz = o.z - c.z; let t0 = 0, t1 = best ? best.t : max; for (const [p, q, a, b] of [[px * cs - pz * s, d.x * cs - d.z * s, -W, W], [px * s + pz * cs, d.x * s + d.z * cs, -L, L], [o.y - c.y, d.y, 0, H]]) { if (Math.abs(q) < 1e-7) { if (p < a || p > b) { t0 = 9e9; break; } continue; } let u = (a - p) / q, v = (b - p) / q; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) break; } if (t0 < t1 && t0 > 0) best = { t: t0, part: 'b', ent: { id: CAR - c.i, metal: 1, car: c } }; } return best;
  }

  // ---- chaque image -----------------------------------------------------------------
  update(dt, now, t, cam) {
    const g = this.g, br = this.br, n = { moto: 0, buggy: 0, planche: 0 }; let w1 = 0, w2 = 0, snd = null, sd = 60; if (this.hook && now - this.hook.at > 2.6) this.unhook();
    for (const c of this.cars.values()) {
      const K = c.K, b = c.buf, me = this.driver && this.mine.c === c; if (!me && b.length) { while (b.length > 2 && b[1][0] <= t) b.shift(); const [p, q = p] = b, k = p === q ? 1 : clamp((t - p[0]) / (q[0] - p[0] || 1), 0, 1.2); c.x = mix(p[1], q[1], k); c.y = mix(p[2], q[2], k); c.z = mix(p[3], q[3], k); c.yaw = p[4] + wrap(q[4] - p[4]) * k; c.pt = mix(p[5], q[5], k); c.rl = mix(p[6], q[6], k); c.v = now - c.at > .5 ? 0 : q[7]; if (now - c.at > .6) b.length = 0; }
      const d = Math.hypot(c.x - cam.position.x, c.z - cam.position.z); if (c.r[0] && d < sd) { sd = d; snd = c; } c.spin -= c.v * dt / .36; if (d > 190 || c.k !== 'buggy' && d > 130) continue;
      if (!c.lit || (c.v || !c.done) && now > c.litAt) { c.litAt = now + .2; c.done = 1; c.lit = this.w.probe(c.x, c.y + .9, c.z, c.lit || new Float32Array(16)); } const l = c.lit, th = g.therm ? (c.r[0] ? 9 : .3) : 0, lite = (o, i) => { th ? o.iL.setXYZW(i, th, th, th, 0) : o.iL.setXYZW(i, l[0], l[1], l[2], l[7]); o.iP.setXYZW(i, 0, 0, 1, 0); };
      const o = this.bodies[c.k], i = n[c.k]++; if (i >= 16) continue; this.quat(c, Q); M.compose(A.set(c.x, c.y, c.z), Q, S1); o.setMatrixAt(i, M); lite(o, i);
      for (const [j, [r, x, z]] of K.wh.entries()) { const big = c.k === 'buggy', W = big ? this.w2 : this.w1, k = big ? w2++ : w1++; M2.compose(A.set(x, r, z), Q2.setFromEuler(E.set(c.spin, (big ? j < 2 : j < 1) ? (c.st || 0) * .42 : 0, 0, 'YXZ')), S1).premultiply(M); W.setMatrixAt(k, M2); lite(W, k); }
      if (c.hp < K.hp * .35 && d < 80 && Math.random() < dt * 9) g.fx.puff.add(c.x, c.y + .8, c.z, rnd(-.2, .2), rnd(.8, 1.6), rnd(-.2, .2), 1.6, .2, 1.4, .08, .08, .08, .5, -.2, .5);
      if (!me && c.r[0] && Math.abs(c.v) > 12 && d < 70 && Math.random() < dt * 14) this.dust(c, 1);
    }
    for (const k in n) br.flush(this.bodies[k], Math.min(16, n[k])); br.flush(this.w1, w1); br.flush(this.w2, w2);
    { const c = snd, k = c ? Math.abs(c.v) / c.K.max : 0, near = c ? 1 / (1 + sd * .14) : 0, hov = c?.k === 'planche'; this.rev = mix(this.rev || 0, c ? k * .8 + (c.thr > 0 ? .25 : 0) : 0, Math.min(1, dt * 5)); this.a.audio.engine?.(c ? (hov ? .05 : .2) * near : 0, (c?.k === 'buggy' ? 46 : 62) + this.rev * (c?.k === 'buggy' ? 90 : 150), hov); this.a.audio.bed('car', c ? (hov ? .13 : .05) * near * (.35 + k) : 0, hov ? 320 + k * 700 : 700 + k * 900, 'bandpass', hov ? 1.4 : .5); }
    // pièges, bombes
    let i = 0; for (const q of this.traps.values()) { if (i >= 40 || Math.hypot(q.x - cam.position.x, q.z - cam.position.z) > 60) continue; this.trapM.setMatrixAt(i, M.compose(A.set(q.x, q.y + .015, q.z), Q.setFromAxisAngle(UP, q.r), C.setScalar(2.5))); this.light(this.trapM, i++, q); } br.flush(this.trapM, i);
    i = 0; for (const q of this.bombs.values()) { if (i >= 24) break; const left = q.end - now; if (left < -1) continue; if (now > q.beep) { q.beep = now + clamp(left * .16, .07, .8); this.a.audio.tone(1650, .07, .35, { pos: q.p, type: 'square' }); q.on = now; g.fx.flash(A.copy(q.p).addScaledVector(q.n, .1).clone(), .35, false); } this.bombM.setMatrixAt(i, M.compose(A.copy(q.p).addScaledVector(q.n, .04), Q.setFromUnitVectors(UP, q.n), C.setScalar(2))); this.light(this.bombM, i++, q.p); } br.flush(this.bombM, i);
    // jetpacks portés et flammes
    i = 0; let fl = 0; const put = (x, y, z, yaw, on, lean) => { if (i >= 24) return; Q.setFromEuler(E.set(lean, yaw, 0, 'YXZ')); M.compose(A.set(x, y, z), Q, S1); M2.makeTranslation(0, 1.2, .24).premultiply(M); this.jetM.setMatrixAt(i, M2); this.light(this.jetM, i++, A); if (on) for (const s of [-1, 1]) if (fl < 48) this.fireM.setMatrixAt(fl++, M2.makeTranslation(s * .085, 1.02, .24).premultiply(M)); };
    for (const id of this.jets) { if (id === g.you) { if (g.third && g.alive && this.br.actor) { const p = g.body.p; put(p.x, p.y, p.z, g.body.yaw, false, 0); } continue; } const e = g.ents.get(id); if (e?.alive && e.vis && !e.air) { const on = e.fl & JET; put(e.pos.x, e.pos.y, e.pos.z, e.yaw, on, 0); if (on && Math.random() < dt * 40) g.fx.puff.add(e.pos.x, e.pos.y + .6, e.pos.z, rnd(-.4, .4), -3, rnd(-.4, .4), .5, .1, .5, .5, .5, .5, .3); } } br.flush(this.jetM, i); br.flush(this.fireM, fl);
    const mineOn = now - (this.burning || -9) < .1; this.a.audio.bed('jet', mineOn ? .3 : 0, 520, 'bandpass', .5); if (mineOn && Math.random() < dt * 30) { const p = g.body.p; g.fx.puff.add(p.x + rnd(-.2, .2), p.y + .4, p.z + rnd(-.2, .2), rnd(-.4, .4), -4, rnd(-.4, .4), .5, .12, .6, .6, .6, .6, .25); }
    // câbles de grappin
    i = 0; this.ropes = this.ropes.filter(r => r.end > now); for (const r of this.ropes) { const e = g.ents.get(r.id); if (r.id === g.you) { if (!this.hook) continue; A.set(.16, -.2, -.5).applyQuaternion(g.body.quat).add(g.body.cam); } else if (e?.alive) A.copy(e.pos).setY(e.pos.y + 1.2); else continue; B.copy(r.p).sub(A); const L = B.length(); if (L < .4 || i >= 12) continue; this.ropeM.setMatrixAt(i, M.compose(A, Q.setFromUnitVectors(C.set(0, 0, 1), B.divideScalar(L)), C.set(1, 1, L))); this.light(this.ropeM, i++, A); } br.flush(this.ropeM, i);
  }
  light(o, i, p) { if (this.g.therm) o.iL.setXYZW(i, .3, .3, .3, 0); else { const v = this.w.probe(p.x, p.y + .4, p.z, this.pv ||= new Float32Array(16)); o.iL.setXYZW(i, v[0], v[1], v[2], v[7]); } o.iP.setXYZW(i, 0, 0, 1, 0); }

  // Passagers et conducteurs des autres : collés à leur place.
  place(e) { for (const c of this.cars.values()) { const n = c.r.indexOf(e.id); if (n >= 0) { this.seat(c, n, e.pos); return { c, n }; } } return null; }
  // Les engins sont solides : le marcheur est repoussé hors de leur boîte.
  bump(p) { for (const c of this.cars.values()) { const dx = p.x - c.x, dz = p.z - c.z; if (dx * dx + dz * dz > 9 || p.y > c.y + 1 || p.y < c.y - 1.5 || c.k === 'planche') continue; const s = Math.sin(c.yaw), k = Math.cos(c.yaw), x = dx * k - dz * s, z = dx * s + dz * k, W = (c.k === 'buggy' ? .95 : .2) + .32, L = c.K.wb + .8; if (Math.abs(x) >= W || Math.abs(z) >= L) continue; const ox = W - Math.abs(x), oz = L - Math.abs(z), a = ox < oz ? Math.sign(x || 1) * ox : 0, b = ox < oz ? 0 : Math.sign(z || 1) * oz; p.x += a * k + b * s; p.z += -a * s + b * k; } }
}
