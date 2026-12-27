// VOLTAR, gardien de l'orage : modèle articulé, éclairs et annonces de ses attaques. Le serveur décide de tout le reste.
import * as THREE from 'three';
import { Kit, kitMat } from './kit.js';

const V3 = THREE.Vector3, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), T = () => performance.now() / 1000, mix = (a, b, k) => a + (b - a) * k, rnd = (a, b) => a + Math.random() * (b - a), P = Math.PI;
const A = new V3(), B = new V3(), C = new V3(), D = new V3(), N = new V3(), UP = new V3(0, 1, 0);
export const BOSS = -7, SCALE = 1.45, DARK = '#2b323a', BONE = '#d8d2c2', ARC = '#59ccff', WIRE = '#b0703a';

// Pièces rigides, chacune autour de son articulation. L'avant regarde vers +z, comme la statue de la place.
function parts() {
  const k = new Kit(), out = {}, tube = (c, x, y, z, a, b, h, rx = 0, ry = 0, rz = 0, n = 8) => k.add(c, new THREE.CylinderGeometry(a, b, h, n), x, y, z, rx, ry, rz);
  for (const s of [-1, 1]) { tube(DARK, 0, -.17, 0, .10, .135, .36, 0, .39, 0, 6); tube(BONE, 0, -.37, .02, .1, .1, .09, 0, 0, 0, 6); tube(DARK, 0, -.62, 0, .115, .08, .42, 0, .39, 0, 6); k.box(BONE, 0, -.56, .1, .09, .26, .03, .06).box(DARK, 0, -.86, .06, .17, .12, .36).box(ARC, 0, -.46, .113, .016, .1, .012, 0, 0, 0, .8); out[s < 0 ? 'legL' : 'legR'] = k.build(); }
  // buste, bobines dorsales et lignes lumineuses
  tube(DARK, 0, .03, 0, .19, .17, .22, 0, .39); tube(DARK, 0, .29, 0, .17, .27, .38, P, .39); for (let i = 0; i < 4; i++) k.box(BONE, 0, .14 + i * .085, .195 + i * .017, .20 + i * .06, .05, .04, -.18);
  for (const x of [-1, 1]) { k.box(ARC, x * .10, .35, .268, .018, .24, .014, -.2, 0, x * .5, 1.3).box(BONE, x * .34, .48, 0, .30, .11, .34, 0, 0, x * -.3).box(DARK, x * .37, .39, 0, .24, .09, .30, 0, 0, x * -.36); tube(DARK, x * .19, .70, -.23, .055, .055, .74, -.16, 0, x * -.10, 10); for (let i = 0; i < 6; i++) k.ring(WIRE, x * (.17 + i * .008), .5 + i * .085, -.20 - i * .013, .082, .017, P / 2 - .16, 0, 16); k.ball(ARC, x * .235, 1.11, -.30, .072, 1, 2.2, 10); }
  tube(DARK, 0, .55, 0, .08, .07, .1); out.torso = k.build();
  // casque lisse sans visage : une seule fente verticale
  tube(DARK, 0, .1, 0, .14, .105, .19, 0, .52, 0, 6); tube(BONE, 0, .25, 0, .035, .14, .13, 0, .52, 0, 6); k.box(ARC, 0, .1, .128, .022, .20, .02, .12, 0, 0, 2.4); for (const x of [-1, 1]) k.box(BONE, x * .09, .10, .098, .10, .19, .03, .1, x * .5); out.head = k.build();
  for (const s of [-1, 1]) { tube(DARK, 0, -.16, 0, .06, .075, .32, 0, 0, 0, 7); tube(BONE, 0, -.42, .04, .075, .055, .3, -.2, 0, 0, 7); k.box(DARK, 0, -.61, .08, .11, .13, .12); out[s < 0 ? 'armL' : 'armR'] = k.build(); }
  // lance diapason, tenue en son milieu, pointe vers +y
  k.cyl('#8b949b', 0, 0, 0, .028, 2.0, 'y', .028, 8).box(BONE, 0, 1.02, 0, .30, .05, .06); for (const x of [-1, 1]) k.box(BONE, x * .13, 1.30, 0, .045, .58, .06).box(ARC, x * .103, 1.30, 0, .012, .50, .03, 0, 0, 0, 1.6); k.ball(ARC, 0, 1.12, 0, .045, 1, 2, 8); out.spear = k.build();
  // cape de plaques : une lame, répétée
  k.box('#323a43', 0, -.56, 0, .13, 1.12, .03).box(BONE, 0, -1.1, 0, .09, .05, .034); out.plate = k.build(); return out;
}

// Éclair : ruban brisé tourné vers la caméra.
class Bolts {
  constructor(scene, n = 14) {
    this.n = n; this.k = 16; this.l = []; const V = this.k * 2, X = []; for (let b = 0; b < n; b++) for (let i = 0; i < this.k - 1; i++) { const o = b * V + i * 2; X.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); }
    const g = this.g = new THREE.BufferGeometry(); this.p = new Float32Array(n * V * 3); this.c = new Float32Array(n * V * 2); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(this.c, 2)); g.setIndex(X); for (let i = 0; i < n * V; i++) this.c[i * 2] = i % 2;
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 vU; void main() { float d = abs(vU.x - .5) * 2.; gl_FragColor = vec4((vec3(.25, .9, 2.4) * pow(1. - d, 1.6) + vec3(2.6, 3.4, 4.) * smoothstep(.3, .05, d)) * vU.y, 1.); }' });
    this.o = new THREE.Mesh(g, this.m); this.o.frustumCulled = false; this.o.renderOrder = 9; this.o.visible = false; scene.add(this.o);
  }
  // S'arrête un peu avant la caméra : un éclair reçu de face ne remplit pas l'écran.
  add(a, b, w = .12, life = .22, rough = .06) { if (this.eye) { C.copy(b).sub(a); const L = C.length(), k = A.copy(this.eye).sub(a).dot(C) / (L || 1); if (k > 2 && k < L + 1.5 && A.lengthSq() - k * k < 2.6) b = C.multiplyScalar((k - 1.8) / L).add(a); } if (this.l.length >= this.n) this.l.shift(); this.l.push({ a: a.clone(), b: b.clone(), w, life, t: life, rough }); }
  update(dt, cam) {
    this.eye = cam; this.l = this.l.filter(q => (q.t -= dt) > 0); this.o.visible = this.l.length > 0; if (!this.o.visible) return; const K = this.k;
    for (let b = 0; b < this.n; b++) {
      const q = this.l[b]; for (let i = 0; i < K; i++) {
        const o = (b * K + i) * 2; if (!q) { for (let j = 0; j < 6; j++) this.p[o * 3 + j] = 0; continue; } const f = i / (K - 1), L = q.L ||= q.a.distanceTo(q.b), e = i && i < K - 1 ? L * q.rough * Math.sin(f * P) ** .6 : 0;
        A.lerpVectors(q.a, q.b, f); if (e) A.add(C.set(rnd(-e, e), rnd(-e, e), rnd(-e, e))); N.copy(q.b).sub(q.a).cross(B.copy(cam).sub(A)).normalize().multiplyScalar(q.w * (.6 + .4 * Math.random()));
        this.p.set([A.x - N.x, A.y - N.y, A.z - N.z, A.x + N.x, A.y + N.y, A.z + N.z], o * 3); this.c[o * 2 + 1] = this.c[o * 2 + 3] = Math.min(1, q.t / q.life * 1.6);
      }
    }
    this.g.attributes.position.needsUpdate = this.g.attributes.uv.needsUpdate = true;
  }
  dispose() { this.o.removeFromParent(); this.g.dispose(); this.m.dispose(); }
}

export class Voltar {
  constructor(br, v) {
    this.br = br; this.g = br.g; this.w = br.w; this.max = v[0]; this.hp = v[5]; this.buf = []; this.pos = new V3(v[1], v[2], v[3]); this.yaw = v[4]; this.st = 0; this.stK = [0, 0, 0, 0]; this.aim = new V3(); this.flash = 0; this.at = -99; this.seen = 0;
    const p = parts(), M = this.mat = kitMat(br.w, { gloss: .8 }), mesh = g => new THREE.Mesh(g, M), node = (par, x, y, z, ...l) => { const o = new THREE.Group(); o.position.set(x, y, z); for (const g of l) o.add(mesh(g)); par.add(o); return o; };
    this.geo = Object.values(p); const R = this.root = new THREE.Group(), I = this.in = new THREE.Group(); I.rotation.y = P; I.scale.setScalar(SCALE); R.add(I); br.root.add(R);
    this.hips = node(I, 0, .92, 0); this.torso = node(this.hips, 0, 0, 0, p.torso); this.head = node(this.torso, 0, .58, 0, p.head); this.legL = node(this.hips, -.14, -.02, 0, p.legL); this.legR = node(this.hips, .14, -.02, 0, p.legR); this.armL = node(this.torso, -.4, .42, 0, p.armL); this.armR = node(this.torso, .4, .42, 0, p.armR); this.spear = node(this.armR, 0, -.61, .08, p.spear);
    this.plates = Array.from({ length: 7 }, (_, i) => { const a = (i - 3) * .30, o = node(this.torso, Math.sin(a) * .28, .42, -.12 - Math.cos(a) * .12, p.plate); o.rotation.order = 'YXZ'; o.rotation.y = a; return o; });
    this.bolts = new Bolts(br.root); const rg = this.rg = new THREE.PlaneGeometry(2, 2); rg.rotateX(-P / 2);
    this.rings = Array.from({ length: 10 }, () => { const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 }, w: { value: 0 } }, vertexShader: 'varying vec2 vU; void main() { vU = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 vU; uniform float k, w; void main() { float r = length(vU), a = w > .5 ? smoothstep(.16, .0, abs(r - k * .95)) * (1. - k) * 1.6 : smoothstep(.06, .0, abs(r - .93)) + step(r, .93 * k) * (.18 + .25 * r * r); if (r > 1.) discard; gl_FragColor = vec4(vec3(.3, .85, 2.2) * a, 1.); }' }), o = new THREE.Mesh(rg, m); o.visible = false; o.renderOrder = 7; br.root.add(o); return o; }); this.marks = [];
    this.sparkAt = 0; this.gone = 0;
  }
  dispose() { this.root.removeFromParent(); for (const g of this.geo) g.dispose(); this.mat.dispose(); this.bolts.dispose(); this.rg.dispose(); for (const r of this.rings) { r.removeFromParent(); r.material.dispose(); } this.g.app.audio.bed('volt', 0, 90); }

  get alive() { return this.hp > 0; }
  // Pointe de la lance, d'où partent les éclairs.
  tip(v) { return this.spear.localToWorld(v.set(0, 1.55, 0)); }
  mark(x, y, z, r, d, wave) { const o = this.rings.find(q => !q.visible); if (!o) return; o.visible = true; o.position.set(x, y + .05, z); o.scale.setScalar(r); o.material.uniforms.w.value = wave ? 1 : 0; this.marks.push({ o, t: 0, d }); }

  on(m) {
    const A0 = this.g.app.audio, fx = this.g.fx, now = T();
    switch (m.t) {
      case 'vb': { const p = m.p; if (now - this.at > .8) this.buf.length = 0; this.at = now; this.buf.push([m.n, ...p]); if (this.buf.length > 20) this.buf.shift(); if (p[5] !== this.st) { this.st = p[5]; if (this.st) this.alert(); } if (p[4] < this.hp) this.seen = now; this.hp = p[4]; this.aim.set(p[6], p[7], p[8]); return true; }
      case 'vj': { const o = new V3(...m.o), p = new V3(...m.p); this.tip(o); this.bolts.add(o, p, .16, .28, .03); this.bolts.add(o, p, .07, .34, .07); fx.light(p, 120, 14); fx.flash(o, 1.4); for (let i = 0; i < 16; i++) fx.spark.add(p.x, p.y, p.z, rnd(-5, 5), rnd(0, 6), rnd(-5, 5), rnd(.2, .6), .05, .01, 1.2, 3, 6, 1, 9, .5); this.thunder(o, 1); this.near(p, .7); return true; }
      case 'vc': for (const [x, y, z, d] of m.l) this.mark(x, y, z, 2.4, d); A0.tick({ f: 140, f1: 900, d: .9, g: .5, q: 1.2, pos: this.pos }); return true;
      case 'vs': { const p = new V3(...m.p), a = p.clone(); a.y += 34; a.x += rnd(-5, 5); a.z += rnd(-5, 5); this.bolts.add(a, p, .3, .3, .035); this.bolts.add(a, p, .1, .36, .07); fx.light(p.clone().setY(p.y + 1), 300, 20); for (let i = 0; i < 22; i++) fx.spark.add(p.x, p.y + .1, p.z, rnd(-6, 6), rnd(1, 8), rnd(-6, 6), rnd(.2, .7), .06, .01, 1.2, 3, 6, 1, 11, .5); for (let i = 0; i < 6; i++) fx.puff.add(p.x, p.y + .2, p.z, rnd(-2, 2), rnd(.3, 1.6), rnd(-2, 2), rnd(.6, 1.2), .3, 1.4, .2, .2, .24, .5, 0, 2); this.thunder(p, 1.2); this.near(p, 1.2); return true; }
      case 'vw': { const p = new V3(...m.p); this.mark(p.x, p.y, p.z, 7.2, .5, true); for (let i = 0; i < 7; i++) { const a = i / 7 * P * 2; this.bolts.add(p.clone().setY(p.y + .2), new V3(p.x + Math.cos(a) * 6, p.y + .15, p.z + Math.sin(a) * 6), .08, .3, .08); } fx.light(p.clone().setY(p.y + 1), 300, 22); this.thunder(p, 1.4); this.near(p, 2); return true; }
    }
    return false;
  }
  near(p, k) { const d = p.distanceTo(this.g.app.cam.position); if (d < 26) this.g.shake = Math.max(this.g.shake, k * (1 - d / 26)); }
  alert() { if (this.st === 1) this.g.app.audio.tone(220, .7, .3, { pos: this.pos, type: 'sawtooth' }); if (this.st === 3) this.g.app.audio.tick({ f: 90, f1: 420, d: .6, g: 1, q: 2, pos: this.pos }); }
  thunder(p, g) { const a = this.g.app.audio, d = Math.min(.5, p.distanceTo(this.g.app.cam.position) / 340); a.tick({ f: 4200, f1: 600, d: .12, g: 1 * g, q: .5, pos: p, at: d, ref: 9 }); a.tick({ f: 900, f1: 90, d: .7, g: 1.3 * g, q: .4, type: 'lowpass', pos: p, at: d + .02, ref: 12, wet: 1.4 }); a.tick({ f: 240, f1: 45, d: 1.6, g: 1 * g, q: .3, type: 'lowpass', pos: p, at: d + .12, ref: 14, wet: 1.6 }); }
  die(p) {
    this.hp = 0; this.gone = T(); const fx = this.g.fx, q = this.pos.clone(); q.y += 1.6; for (let i = 0; i < 9; i++) { const a = q.clone(); this.bolts.add(a, a.clone().add(new V3(rnd(-9, 9), rnd(-1, 14), rnd(-9, 9))), .14, rnd(.3, .8), .08); } fx.explode(q); fx.light(q, 600, 30); this.thunder(q, 1.8); this.near(q, 3); void p; for (const r of this.marks) r.o.visible = false; this.marks.length = 0; this.g.app.audio.bed('volt', 0, 90);
  }

  // Tir du joueur contre le boss : tête, buste, jambes.
  hit(o, d, max) {
    if (!this.alive || now0(this)) return null; let best = null; for (const [y, r, part] of [[2.32, .3, 'h'], [1.5, .62, 'b'], [.75, .42, 'l']]) { A.set(this.pos.x, this.pos.y + y, this.pos.z).sub(o); const b = A.dot(d), q = A.lengthSq() - b * b; if (b > 0 && q < r * r) { const t = b - Math.sqrt(r * r - q); if (t < max && (!best || t < best.t)) best = { t, part }; } } return best;
  }

  update(dt, now, t, cam) {
    this.bolts.update(dt, cam.position); for (const m of this.marks) { m.t += dt; m.o.material.uniforms.k.value = Math.min(1, m.t / m.d); if (m.t > m.d + .05) m.o.visible = false; } this.marks = this.marks.filter(m => m.o.visible);
    if (!this.alive) { this.root.visible = false; return; }
    const b = this.buf, live = now - this.at < 1.2; while (b.length > 2 && b[1][0] <= t) b.shift(); if (b.length > 1 && live) { const [p, q] = b, k = clamp((t - p[0]) / (q[0] - p[0] || 1), 0, 1.2); this.pos.set(mix(p[1], q[1], k), mix(p[2], q[2], k), mix(p[3], q[3], k)); let d = q[4] - p[4]; d -= Math.round(d / (P * 2)) * P * 2; this.yaw = p[4] + d * k; }
    const D0 = this.pos.distanceTo(cam.position); this.root.visible = D0 < 230 && (live || D0 < 230); if (!this.root.visible) return; this.g.app.audio.bed('volt', D0 < 45 ? .11 * (1 - D0 / 45) : 0, 95, 'lowpass', 2);
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw; if ((this.probeAt = (this.probeAt || 0) - dt) <= 0) { this.probeAt = .2; const u = this.mat.uniforms.uL.value, v = this.w.probe(this.pos.x, this.pos.y + 1.5, this.pos.z, this.pv ||= new Float32Array(16)); u.set(v[0], v[1], v[2], v[7]); }
    if (this.g.therm) this.mat.uniforms.uL.value.set(14, 14, 14, 0); this.flash = Math.max(0, this.flash - dt * 5); this.mat.uniforms.uFlash.value = this.flash * .5;
    for (let i = 1; i < 4; i++) this.stK[i] += ((this.st === i ? 1 : 0) - this.stK[i]) * Math.min(1, dt * (i === 3 && this.st !== 3 ? 22 : 8)); const [, jav, ring, slam] = this.stK, s = Math.sin(now * 1.6), v = this.vel ||= new V3(), o = this.old ||= this.pos.clone(); C.copy(this.pos).sub(o).divideScalar(Math.max(dt, .001)); v.lerp(C, Math.min(1, dt * 4)); o.copy(this.pos); const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), fw = clamp((-sy * v.x - cy * v.z) * .05, -.4, .4), sd = clamp((cy * v.x - sy * v.z) * .05, -.4, .4);
    this.hips.position.y = .92 + s * .03; this.hips.rotation.set(fw * .9 + slam * -.15, 0, sd * .8); this.torso.rotation.set(jav * .05 - ring * .16 - slam * .25, jav * -.45, 0);
    B.copy(this.st === 1 ? this.aim : this.aim.lengthSq() ? this.aim : A.set(0, 0, 0)); const dx = B.x - this.pos.x, dz = B.z - this.pos.z, pt = B.lengthSq() ? clamp(Math.atan2(B.y - this.pos.y - 2, Math.hypot(dx, dz)), -1, .8) : 0; this.head.rotation.set(-pt * .7, jav * .45 + Math.sin(now * .7) * .12 * (1 - jav), 0);
    this.legL.rotation.set(.18 + s * .05 + fw * .6, 0, -.05); this.legR.rotation.set(.42 - s * .05 + fw * .6, 0, .05);
    this.armL.rotation.set(-.15 - ring * 2.5 - jav * .5 + s * .04 - slam * 2.4, 0, -.18 - ring * .35 - jav * .5); this.armR.rotation.set(-.55 - jav * (1.0 + pt) - ring * 2.2 - slam * 2.3, jav * -.1, .12 + ring * .2);
    this.spear.rotation.set(.55 + jav * (P / 2 + .0 - .0) + ring * 2.2 + slam * 1.1, 0, -.12); for (const [i, q] of this.plates.entries()) q.rotation.x = .16 + Math.sin(now * 2.1 + i * .9) * .05 + clamp(fw * 1.6, -.1, .7) + (ring + slam) * .35 + Math.abs(i - 3) * .02;
    // arcs entre les bobines, et ligne de visée du javelot
    if (now > this.sparkAt && D0 < 70) { const hot = this.st || this.hp < this.max * .5; this.sparkAt = now + rnd(.05, hot ? .22 : .9); const a = this.torso.localToWorld(new V3(-.235, 1.11, -.3)), c = this.torso.localToWorld(new V3(.235, 1.11, -.3)); this.bolts.add(a, c, .035, .1, .16); if (this.st === 2 || this.st === 3) this.bolts.add(c, this.tip(new V3()), .04, .1, .1); }
    if (this.st === 1 && D0 < 200) { this.tip(D); C.copy(this.aim).sub(D); const L = C.length(); C.divideScalar(L || 1); const h = this.w.physics.ray(D.x, D.y, D.z, C.x, C.y, C.z, 190); this.bolts.add(D, A.copy(D).addScaledVector(C, h.t).clone(), .022, .03, .001); }
  }
}
const now0 = v => T() - v.at > 1.2;
